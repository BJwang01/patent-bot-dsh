import * as store from './db.js'
import * as agents from './agents.js'
import * as review from './review.js'
import * as ambient from './ambient.js'
import * as vectorstore from './vectorstore.js'

/**
 * Port of the kernel's orchestrator.py (L3 function-calling loop).
 *
 * Two things never move into the model's discretion, exactly as in Python:
 * 1. Human gates — transition() goes through store.transition and returns 409.
 * 2. Provenance — domain tools verify citations internally before returning.
 *
 * Schema lists the tools Node can actually run (currently 30). Do not claim a smaller number in comments.
 */

const MAX_TURNS = 12

export const TOOLS = [
  { type: 'function', function: {
    name: 'plan_steps',
    description: '写下本轮的执行计划（3-6 步），每个步骤列出将调用的 patent_* 工具名。开工前先调用它，让用户看到你打算怎么做；界面会用这份计划渲染流水线。',
    parameters: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: '这一步做什么（6 字以内最好）' },
              tools: { type: 'array', items: { type: 'string' }, description: '这一步会调用的工具名' },
            },
            required: ['title'],
          },
        },
        note: { type: 'string', description: '一句话说明整体思路' },
      },
      required: ['steps'],
    },
  } },
  { type: 'function', function: {
    name: 'get_case_state',
    description: '查询案件当前状态、已有产物清单、素材数量。规划前先调用它了解现状。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'add_fragment',
    description: '向素材池加入一条可溯源素材，返回真实引用 ID（FR-xxxx）。任何结论必须引用库中素材，不能无源生成。',
    parameters: { type: 'object', properties: {
      source: { type: 'string', description: '素材来源，如 实验数据/设计文档/代码diff' },
      text: { type: 'string', description: '素材正文，含技术事实与数据' },
    }, required: ['source', 'text'] },
  } },
  { type: 'function', function: {
    name: 'assess_idea',
    description: '立案前评估：判断这个想法值不值得进专利流程、缺哪些材料、建议的保护方向与需要追问的问题。只凭一句想法就能跑。',
    parameters: { type: 'object', properties: { raw_text: { type: 'string', description: '研发原始描述；留空则用案件已有素材' } }, required: [] },
  } },
  { type: 'function', function: {
    name: 'capture_idea',
    description: '把研发的一句话描述补全成结构化 Idea Card，含创新点、效果、公开风险与追问。效果必须有素材支撑。',
    parameters: { type: 'object', properties: { raw_text: { type: 'string', description: '研发原始描述' } }, required: ['raw_text'] },
  } },
  { type: 'function', function: {
    name: 'draft_response',
    description: '基于 OA 解读起草答复意见书骨架：修改对照表（含修改依据）+ 意见陈述 + 风险点。只出草案，不承诺结果。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'ingest_feedback',
    description: '把代理人/律师的意见原文（邮件、批注）拆成可追踪的修改项：严重度、改哪里、要做什么、对方原话。只解析，不改稿。',
    parameters: { type: 'object', properties: {
      text: { type: 'string', description: '代理人/律师意见原文' },
    }, required: ['text'] },
  } },
  { type: 'function', function: {
    name: 'suggest_form',
    description: '为九点交底书表格生成可勾选的候选值（发明名称/技术领域/现有技术/缺点/问题/方案/优点/保护点/附图）。可传 fields 只重算部分。',
    parameters: { type: 'object', properties: {
      fields: { type: 'array', items: { type: 'string' }, description: '只重算这些 key（可选）' },
      tech_desc: { type: 'string', description: '技术描述（可选，默认取想法卡/素材）' },
    }, required: [] },
  } },
  { type: 'function', function: {
    name: 'run_search',
    description: '自动检索：按检索计划在本地国知局库与 EPO OPS 上执行，结果直接入库。本地库需用户先在「数据 → 国知局批量数据」导入日包；两者都没有时改用 import_search 手动导入。',
    parameters: { type: 'object', properties: {
      keywords: { type: 'array', items: { type: 'string' }, description: '中文关键词（可省略，默认取检索计划）' },
      keywordsEn: { type: 'array', items: { type: 'string' }, description: '英文关键词' },
      limit: { type: 'integer', description: '最多取多少条，默认 25' },
    }, required: [] },
  } },
  { type: 'function', function: {
    name: 'import_search',
    description: '导入专利检索结果（公开号+标题+摘要），支持 CSV/TSV/竖线分隔或纯公开号清单。本系统未接入专利库，检索由人在国知局/EPO 执行后导入。',
    parameters: { type: 'object', properties: {
      text: { type: 'string', description: '粘贴的检索结果文本；每行至少含公开号' },
    }, required: ['text'] },
  } },
  { type: 'function', function: {
    name: 'build_search_report',
    description: '基于已导入的对比文件与特征树，生成检索报告：特征×文件矩阵、风险提示、结论与补充检索式。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'build_feature_tree',
    description: '从素材与 Idea Card 拆解三层技术特征树（必要/可选/实现细节）+ 上位化变体。这是全系统中间表示。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'plan_search',
    description: '基于特征树生成多轮检索计划：关键词组、IPC/CPC 分类号、非专利来源、特征映射模板。不编造公开号。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'draft_disclosure',
    description: '基于特征树生成技术交底书草案：技术领域/背景/发明内容成文、权利要求草稿、自检清单与待补充项。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'review_draft',
    description: '双角色对抗审核代理稿：Reviewer 扮审查员挑错，Infringer 扮竞争对手找规避路径，输出问题清单。',
    parameters: { type: 'object', properties: {
      draft: { type: 'string', description: '代理稿全文；留空则用已生成的交底书草案' },
    }, required: [] },
  } },
  { type: 'function', function: {
    name: 'analyze_oa',
    description: '解读 OA 审查意见通知书：还原审查逻辑链、逐格核对特征映射、输出可争辩点。必须提供通知书发文日以计算答复期限（一通+4个月，再通+2个月）。',
    parameters: { type: 'object', properties: {
      oa_text: { type: 'string', description: 'OA 通知书全文' },
      notice_date: { type: 'string', description: '通知书发文日，YYYY-MM-DD；期限以通知书为准' },
    }, required: ['oa_text', 'notice_date'] },
  } },
  { type: 'function', function: {
    name: 'check_disclosure_risk',
    description: '记录公开风险检查：是否已投稿/发布产品/开源/参展。这是唯一错过就永久损失的项目，必须前置。',
    parameters: { type: 'object', properties: {
      paper: { type: 'boolean', description: '是否已投稿论文' },
      product: { type: 'boolean', description: '是否已发布产品' },
      opensource: { type: 'boolean', description: '是否已开源' },
      exhibition: { type: 'boolean', description: '是否已参展或演示' },
      note: { type: 'string', description: '备注' },
    }, required: [] },
  } },
  { type: 'function', function: {
    name: 'propose_revisions',
    description: '基于现有产物列出结构化修改意见（可追踪的待办）：严重度、目标、建议、依据。提出建议，不替人改稿。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'transition_state',
    description: '推进 Case 状态。若目标状态需要人工 Gate 且未通过，服务端会拒绝并返回 409；你不得也无法代用户签署。',
    parameters: { type: 'object', properties: {
      state: { type: 'string', enum: store.STATES, description: '目标状态' },
    }, required: ['state'] },
  } },
  { type: 'function', function: {
    name: 'get_gate_status',
    description: '查询 6 个人工 Gate 的签署状态。用户询问能否提交/推进时先查这里。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'resolve_source_ref',
    description: '打开溯源引用，查看素材原文。用于回答「这个结论依据是什么」。引用不存在说明是幻觉，系统已拦截。',
    parameters: { type: 'object', properties: {
      ref_id: { type: 'string', description: '引用 ID，如 FR-0001' },
    }, required: ['ref_id'] },
  } },
  { type: 'function', function: {
    name: 'audit_traceability',
    description: '特征树锚定溯源：以树节点为轴心绑定素材锚点（GROUNDED/INFERRED/MISSING），反查写进了哪一权项，输出缺口登记。权利要求不自我支撑。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'diff_agency_draft',
    description: '比对交底书/特征树与代理稿，找漏掉的必要特征、误入独权的非必要特征。输出问题清单，不替人改稿。',
    parameters: { type: 'object', properties: {
      draft: { type: 'string', description: '代理稿全文' },
    }, required: ['draft'] },
  } },
  { type: 'function', function: {
    name: 'answer_clarification',
    description: '回答代理人技术澄清，基于特征树与素材；无依据转发明人，不编造。',
    parameters: { type: 'object', properties: {
      question: { type: 'string', description: '代理人问题' },
    }, required: ['question'] },
  } },
  { type: 'function', function: {
    name: 'add_scan_root',
    description: '登记一个本地目录供 Ambient 后台扫描（需用户明确授权）。不登记则不扫描任何目录。',
    parameters: { type: 'object', properties: {
      path: { type: 'string', description: '要授权的本地目录绝对路径' },
    }, required: ['path'] },
  } },
  { type: 'function', function: {
    name: 'scan_signals',
    description: '扫描已授权目录的文件变更，识别候选创新信号（指纹去重）。不做内容监控，只识别变更。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
  { type: 'function', function: {
    name: 'list_ideas',
    description: '查看 Idea 收件箱的候选创新点；可指定状态 PENDING/ADOPTED/DISCARDED/NOISE。',
    parameters: { type: 'object', properties: {
      status: { type: 'string', enum: ['PENDING', 'ADOPTED', 'DISCARDED', 'NOISE'] },
    }, required: [] },
  } },
  { type: 'function', function: {
    name: 'triage_idea',
    description: '处理 Idea 候选：立项 ADOPTED / 丢弃 DISCARDED / 标记没价值 NOISE。反馈用于调阈值，误报率超 30% 自动静音。',
    parameters: { type: 'object', properties: {
      idea_id: { type: 'integer', description: 'Idea ID' },
      verdict: { type: 'string', enum: ['ADOPTED', 'DISCARDED', 'NOISE'] },
      note: { type: 'string', description: '备注' },
    }, required: ['idea_id', 'verdict'] },
  } },
  { type: 'function', function: {
    name: 'vector_dedup',
    description: '内部查重：本地 TF-IDF 在历史案件素材与 Idea 中找相似项，返回相似度与出处。数据不出本机。',
    parameters: { type: 'object', properties: {
      text: { type: 'string', description: '待查重的文本' },
    }, required: ['text'] },
  } },
  { type: 'function', function: {
    name: 'find_blind_spots',
    description: '找案件盲区：有研发/公开痕迹但零专利的技术栈。',
    parameters: { type: 'object', properties: {}, required: [] },
  } },
]

export const SYSTEM = `你是研发专利 Agent 的编排器。用户会给你一个目标，你通过调用工具完成它。

工作原则：
1. 先调用 get_case_state 了解案件现状，避免重复执行已完成的任务。
2. 自己决定调用哪些工具、以什么顺序、调用几次。前置依赖必须满足：拆特征树前要有素材；写交底书前要有特征树。工具报错时读错误信息，换策略或如实告知用户缺什么。
3. 一轮可以调用多个无依赖的工具；有依赖的工具要分批调用。
4. 输出简洁：告诉用户你做了什么、产出了什么、还缺什么。不要复述工具返回的全文。
5. Gate 只能由人在界面签：不要主动调用 transition_state，除非用户明确说「推进状态 / 进入下一阶段」。
   若 transition_state 返回 Gate 未通过：不要重试、不要绕过，继续把这一轮能做的产物做完（例如交底书草案），最后一次性告诉用户需要签哪个门。
6. 溯源：任何结论都要能追到素材。若工具报告丢弃了幻觉引用，如实告诉用户。
7. 这是专利辅助工具，不构成法律意见。不要给授权概率或胜负判断。
8. 全程用中文。
9. 公开风险检查（check_disclosure_risk）是唯一错过就永久损失的项目，用户提到论文/产品/开源/参展时主动记录。
10. 防守能力：用户说「扫一下有没有新想法」先 add_scan_root 授权目录（必须用户明确给出路径）再 scan_signals；
    「看收件箱」用 list_ideas；「这个没用」用 triage_idea 记 NOISE；「查重」用 vector_dedup；「盲区」用 find_blind_spots。
    误报率超过 30% 会自动静音，如实告知用户。
11. 交接能力：用户说「交接包」先说明需要 5 组件齐全，3 个重点问题必须用户提供，不得编造。
12. 新想法流程：若案件还没有立项确认（Gate: IDEA_CONFIRM 未签），先 assess_idea 给出评估，
    然后**结束本轮**：把评估结论和它列出的 3 个待确认问题交给用户，请他回答。
    界面会把这 3 个问题渲染成"勾选 + 填空"卡片，用户回答后界面自动生成九点候选——
    你不要自己调 suggest_form（会被拒），也不要在评估同一轮里调 build_feature_tree /
    plan_search / draft_disclosure（Gate 未签时会被拦）。`

function summarize(result) {
  const text = JSON.stringify(result ?? {})
  return text.length > 1800 ? `${text.slice(0, 1800)}…（已截断）` : text
}

/** Server-side tool execution; gates and provenance are enforced in here. */
export async function execTool(caseId, name, args = {}) {
  try {
    switch (name) {
      case 'plan_steps': {
        const steps = (Array.isArray(args.steps) ? args.steps : [])
          .map(step => ({
            title: String(step?.title ?? '').trim().slice(0, 30),
            tools: (Array.isArray(step?.tools) ? step.tools : []).map(String).slice(0, 8),
          }))
          .filter(step => step.title)
          .slice(0, 8)
        if (!steps.length) throw new Error('计划至少要有一步，每步需要 title')
        const plan = { steps, note: String(args.note ?? '').slice(0, 120), at: new Date().toISOString() }
        store.saveArtifact(caseId, 'plan', plan, [], true)
        return { ok: true, steps: steps.map(step => step.title), note: '计划已记录，界面会用这份计划渲染流水线' }
      }
      case 'get_case_state': {
        const item = store.getCase(caseId)
        const artifacts = store.listArtifacts(caseId)
        return {
          state: item?.state,
          artifacts: [...new Set(artifacts.map(row => row.kind))].sort(),
          fragments: store.listFragments(caseId).length,
          title: item?.title,
        }
      }
      case 'get_gate_status':
        return store.gateStatus(caseId)
      case 'add_fragment': {
        const refId = store.addFragment(caseId, args.source || 'Agent 加入', args.text || '')
        return { ok: true, ref_id: refId }
      }
      case 'draft_response':
        return await agents.draftResponse(caseId)
      case 'ingest_feedback':
        return await agents.ingestAttorneyFeedback(caseId, args.text || '')
      case 'suggest_form': {
        // 评估之后还有待确认问题时不生成九点：先把问题交给用户，等回答
        const pending = store.assessmentPending(caseId)
        if (pending) {
          return {
            ok: false,
            action_required: '先让用户回答评估问题',
            pending_questions: pending.questions,
            error: `评估里还有 ${pending.questions.length} 个待确认问题；请先把这些问题交给用户并结束本轮，`
              + `用户回答（或明确说"按推荐方向继续"）后再生成九点候选。`,
          }
        }
        return await agents.suggestForm(caseId, args)
      }
      case 'run_search':
        return await agents.runSearch(caseId, args)
      case 'import_search':
        return await agents.importSearchResults(caseId, args.text || '', 'manual')
      case 'build_search_report':
        return await agents.buildResearchReport(caseId)
      case 'assess_idea':
        return await agents.assessIdea(caseId, args.raw_text || '')
      case 'capture_idea':
        return await agents.captureIdea(caseId, args.raw_text || '')
      case 'build_feature_tree':
        return await agents.buildFeatureTree(caseId)
      case 'plan_search':
        return await agents.planSearch(caseId)
      case 'draft_disclosure':
        return await agents.draftDisclosure(caseId)
      case 'review_draft':
        return await agents.reviewDraft(caseId, args.draft || '')
      case 'analyze_oa':
        return await agents.analyzeOa(caseId, args.oa_text || '', { notice_date: args.notice_date || args.noticeDate || '' })
      case 'check_disclosure_risk':
        store.saveDisclosureCheck(caseId, {
          paper: args.paper, product: args.product, opensource: args.opensource, exhibition: args.exhibition, note: args.note || '',
        })
        return { ok: true, warning: '若存在公开行为，新颖性可能丧失，须由 IPR 判断' }
      case 'transition_state': {
        try {
          const result = store.transition(caseId, args.state || '')
          return { ok: true, state: result.to }
        } catch (error) {
          if (error?.name === 'GateBlocked') {
            return { ok: false, error: error.message, action_required: '请用户在「Gate」页人工签署，Agent 不能代签' }
          }
          return { ok: false, error: error?.message ?? String(error) }
        }
      }
      case 'resolve_source_ref': {
        const ref = store.resolveRef(caseId, args.ref_id || '')
        if (!ref) return { ok: false, error: '引用不存在，这可能是一次幻觉引用，已被系统拦截' }
        return { ok: true, source: ref.source, text: ref.text }
      }
      case 'propose_revisions':
        return await agents.proposeRevisions(caseId)
      case 'audit_traceability':
        return await review.auditClaims(caseId)
      case 'diff_agency_draft':
        return await review.diffAgencyDraft(caseId, args.draft || '')
      case 'answer_clarification':
        return await review.answerClarification(caseId, args.question || '')
      case 'add_scan_root':
        return { ok: true, roots: ambient.addRoot(args.path || ''), note: '已授权目录，后续 scan_signals 只扫描这些路径' }
      case 'scan_signals':
        return { ...ambient.scan(), ...ambient.generateIdeas() }
      case 'list_ideas':
        return { ideas: store.listIdeas(args.status ?? null, 30), mute_status: ambient.isMuted() }
      case 'triage_idea':
        return store.triageIdea(Number(args.idea_id), String(args.verdict), args.note || '')
      case 'vector_dedup':
        return {
          hits: vectorstore.dedup(args.text || '', 10, 0.10),
          note: '本地 TF-IDF 查重；标注集不足时只作候选，不作自动判定',
        }
      case 'find_blind_spots': {
        const spots = ambient.blindSpots()
        return { blind_spots: spots, count: spots.length }
      }
      default:
        return { ok: false, error: `未知工具：${name}` }
    }
  } catch (error) {
    // Tool failures are reported back so the model can change strategy.
    return { ok: false, error: `${error?.name ?? 'Error'}: ${String(error?.message ?? error).slice(0, 200)}` }
  }
}

/** Landing section is decided by the tools actually used in THIS run. */
export function landing(caseId, trace) {
  const toolToKind = {
    analyze_oa: 'oa_report',
    review_draft: 'review_report',
    draft_disclosure: 'disclosure',
    build_feature_tree: 'feature_tree',
    plan_search: 'search_plan',
    capture_idea: 'idea_card',
  }
  const mapping = {
    oa_report: ['review', '审稿台 · OA 解读'],
    review_report: ['review', '审稿台 · 代理稿审核'],
    disclosure: ['doc', '交底书'],
    feature_tree: ['tree', '特征树 IR'],
    search_plan: ['tree', '特征树 IR · 检索策略'],
    idea_card: ['intake', '素材与捕获 · Idea Card'],
  }
  const produced = []
  for (const entry of trace) {
    if (entry.type !== 'tool') continue
    const kind = toolToKind[entry.name]
    if (!kind || produced.includes(kind)) continue
    if (entry.result && entry.result.error) continue
    produced.push(kind)
  }
  const allKinds = [...new Set(store.listArtifacts(caseId).map(row => row.kind))].sort()
  // Prefer the LAST artifact produced in this run: if the agent built both an
  // Idea card and a feature tree, landing on the card would understate the work.
  // (The Python version returned the first one; this is a deliberate deviation.)
  for (const kind of [...produced].reverse()) {
    const [tab, section] = mapping[kind]
    return { case_id: caseId, tab, section, artifacts: produced, all_artifacts: allKinds }
  }
  return { case_id: caseId, tab: 'intake', section: '素材与捕获', artifacts: [], all_artifacts: allKinds }
}

/** Tool-calling loop; emits stage/tool events for the SSE bridge. */

/**
 * 组装一次编排的对话上下文：系统提示 + 案件状态快照 + 最近若干轮历史 + 本轮目标。
 * 历史默认取 case_messages（跨天重开也能接着聊），可由调用方覆盖。
 */
export function contextMessages(caseId, userGoal, history = null, limit = 10) {
  const item = store.getCase(caseId)
  const gates = store.gateStatus(caseId)
  const artifactKinds = [...new Set(store.listArtifacts(caseId).filter(row => row.current).map(row => row.kind))]
  const fragments = store.listFragments(caseId)
  const signed = Object.entries(gates).filter(([, gate]) => gate.status === 'SIGNED').map(([key]) => key)
  const pending = Object.entries(gates).filter(([, gate]) => gate.status !== 'SIGNED').map(([key]) => key)

  const snapshot = [
    `[案件状态] #${caseId} ${item?.title ?? ''}｜阶段 ${item?.state ?? 'IDEA'}`,
    `[素材] ${fragments.length} 条｜[已出产物] ${artifactKinds.join(', ') || '无'}`,
    `[已签门] ${signed.join(', ') || '无'}｜[待签门] ${pending.join(', ') || '无'}`,
  ].join('\n')

  const prior = Array.isArray(history) ? history : store.listCaseMessages(caseId, 60)
  const turns = prior
    .filter(entry => entry && (entry.role === 'user' || entry.role === 'assistant'))
    .slice(-limit)
    .map(entry => ({ role: entry.role, content: String(entry.content ?? '').slice(0, 2000) }))

  // 去掉与本轮目标重复的那条（上一次存进 case_messages 的同一句）
  const trimmed = turns.length && turns[turns.length - 1].role === 'user'
    && turns[turns.length - 1].content.trim() === String(userGoal).trim()
    ? turns.slice(0, -1)
    : turns

  return [
    { role: 'system', content: `${SYSTEM}\n\n${snapshot}` },
    ...trimmed,
    { role: 'user', content: String(userGoal) },
  ]
}

export async function run(caseId, userGoal, { history = [], onEvent = null, shouldStop = null } = {}) {
  if (typeof shouldStop === 'function' && shouldStop()) {
    const cancelledLanding = landing(caseId, [])
    if (onEvent) { try { onEvent({ type: 'landing', ...cancelledLanding }) } catch { /* ignore */ } }
    return { reply: '已取消本轮编排，没有推进任何门。', trace: [], turns: 0, landing: cancelledLanding, cancelled: true }
  }

  const stage = await agents.resolveStage('orchestrator')
  // 内嵌循环需要 OpenAI 兼容接口；跟随 DSH 模型时由宿主 agent 循环接管（见 index.js 路由）
  if (stage.transport === 'host') {
    throw new Error('当前没有配置模型 API：内嵌编排需要 OpenAI 兼容接口，请改用 DSH 编排或到设置里添加接口')
  }
  const emit = (type, payload = {}) => {
    const event = { type, ...payload }
    if (onEvent) {
      try { onEvent(event) } catch { /* client gone */ }
    }
    return event
  }

  emit('stage', { stage: 'understand', label: '理解目标' })

  const messages = contextMessages(caseId, userGoal, history)
  try { store.addCaseMessage(caseId, 'user', userGoal, { source: 'orchestrator' }) } catch { /* 不阻断 */ }

  const trace = []
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    if (typeof shouldStop === 'function' && shouldStop()) {
      emit('cancelled', { turn })
      store.logRun(caseId, 'orchestrator', stage.model, 0, 0, 'CANCELLED', '用户取消')
      const partialLanding = landing(caseId, trace)
      emit('landing', partialLanding)
      return { reply: '已取消本轮编排；已完成的部分保留在案件里。', trace, turns: turn, landing: partialLanding, cancelled: true }
    }
    agents.assertCaseTokenBudget(caseId)
    emit('stage', { stage: 'planning', label: `规划工具 · 第 ${turn + 1} 轮`, turn: turn + 1 })
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 180_000)
    let payload
    try {
      const response = await fetch(
        agents.endpoint(stage.provider.baseURL),
        {
          method: 'POST',
          headers: { authorization: `Bearer ${stage.key || stage.provider.apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            model: stage.model,
            messages,
            tools: TOOLS,
            tool_choice: 'auto',
            max_tokens: stage.maxTokens,
            temperature: stage.temperature,
          }),
          signal: controller.signal,
        },
      )
      const text = await response.text()
      if (!response.ok) throw new agents.AgentError(`编排 HTTP ${response.status}：${text.slice(0, 160)}`)
      payload = JSON.parse(text)
    } catch (error) {
      if (error?.name === 'AbortError') throw new agents.AgentError('编排请求超时（180s）')
      throw error instanceof agents.AgentError ? error : new agents.AgentError(`编排请求失败：${error?.message ?? error}`)
    } finally {
      clearTimeout(timer)
    }

    const message = payload?.choices?.[0]?.message ?? {}
    const calls = message.tool_calls ?? []

    if (!calls.length) {
      const reply = message.content || '（未产生文本回复）'
      store.logRun(caseId, 'orchestrator', stage.model, payload?.usage?.prompt_tokens ?? 0, payload?.usage?.completion_tokens ?? 0, 'OK',
        `完成，共 ${turn + 1} 轮，调用 ${trace.filter(item => item.type === 'tool').length} 次工具`)
      emit('stage', { stage: 'synthesize', label: '汇总结果' })
      const section = landing(caseId, trace)
      emit('landing', section)
      try {
        store.addCaseMessage(caseId, 'assistant', reply, {
          turns: turn + 1,
          tools: trace.filter(item => item.type === 'tool').map(item => item.name),
        })
      } catch { /* 不阻断 */ }
      return { reply, trace, turns: turn + 1, landing: section }
    }

    messages.push({ role: 'assistant', content: message.content ?? '', tool_calls: calls })
    emit('stage', { stage: 'acting', label: `执行 ${calls.length} 个工具`, count: calls.length })

    for (const call of calls) {
      if (typeof shouldStop === 'function' && shouldStop()) {
        emit('cancelled', { turn })
        store.logRun(caseId, 'orchestrator', stage.model, 0, 0, 'CANCELLED', '用户取消')
        const partialLanding = landing(caseId, trace)
        emit('landing', partialLanding)
        return { reply: '已取消本轮编排；已完成的部分保留在案件里。', trace, turns: turn, landing: partialLanding, cancelled: true }
      }
      const name = call?.function?.name ?? ''
      let args = null
      let parseError = null
      try {
        const rawArgs = call?.function?.arguments
        if (rawArgs === undefined || rawArgs === null || rawArgs === '') args = {}
        else args = JSON.parse(rawArgs)
        if (!args || typeof args !== 'object' || Array.isArray(args)) {
          parseError = '工具参数必须是 JSON 对象'
          args = null
        }
      } catch (error) {
        parseError = `工具参数不是合法 JSON：${String(error?.message ?? error).slice(0, 120)}`
        args = null
      }
      if (parseError) {
        const result = { ok: false, error: parseError }
        const summary = summarize(result)
        store.logRun(caseId, `tool:${name}`, stage.model, payload?.usage?.prompt_tokens ?? 0, payload?.usage?.completion_tokens ?? 0, 'ERROR', summary.slice(0, 120))
        const item = { type: 'tool', turn: turn + 1, name, args: null, result }
        trace.push(item)
        emit('tool_end', { name, turn: turn + 1, ok: false, detail: parseError.slice(0, 80) })
        messages.push({ role: 'tool', tool_call_id: call?.id ?? '', content: summary })
        continue
      }
      emit('tool_start', { name, turn: turn + 1, args })
      const result = await execTool(caseId, name, args)
      const summary = summarize(result)
      store.logRun(caseId, `tool:${name}`, stage.model, payload?.usage?.prompt_tokens ?? 0, payload?.usage?.completion_tokens ?? 0, result?.error ? 'ERROR' : 'OK', summary.slice(0, 120))
      const item = { type: 'tool', turn: turn + 1, name, args, result }
      trace.push(item)
      emit('tool_end', {
        name,
        turn: turn + 1,
        ok: !result?.error,
        detail: String(result?.error ?? result?.ref_id ?? '完成').slice(0, 80),
      })
      messages.push({ role: 'tool', tool_call_id: call?.id ?? '', content: summary })
    }
  }

  store.logRun(caseId, 'orchestrator', stage.model, 0, 0, 'REJECTED', '超过最大轮次')
  const section = landing(caseId, trace)
  emit('landing', section)
  return {
    reply: `已达到最大执行轮次（${MAX_TURNS} 轮），任务未完全完成。请查看编排轨迹，或把目标拆得更具体后重试。`,
    trace,
    turns: MAX_TURNS,
    landing: section,
  }
}
