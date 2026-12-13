// 模型路径的确定性回放：用录制的 JSON 响应跑能力层，不联网、不花钱、可进 CI
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-replay-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'replay.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

// 一个假 provider：只要配置存在，resolveStage 就会用 provider.apiKey
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  version: 3,
  providers: [{ id: 'prov_replay', name: 'Replay', baseURL: 'https://replay.local/v1', model: 'replay-model', apiKey: 'test-key' }],
  activeProviderId: 'prov_replay',
  stageModels: {},
  orchestrator: 'native',
  sources: {},
}, null, 2), 'utf8')

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* --------------- 0 命中：一键检索仍然产出可交付的「0 命中」报告 --------------- */
{
  const noHitCase = db.createCase('无命中检索', '软件', '张工')
  db.decideGate(noHitCase, 'IDEA_CONFIRM', 'PASS', '测试确认')
  db.saveArtifact(noHitCase, 'feature_tree', {
    necessary_features: [{ id: 'F1', name: '退避对时', detail: '30→300 s' }],
  })
  db.saveArtifact(noHitCase, 'search_plan', {
    query_groups: [{ queries: ['退避 对时 弱网', '时钟漂移 补偿'] }],
  })
  const result = await agents.autoSearch(noHitCase)
  check('一键检索 0 命中不再报错', result.ok === true && result.no_hits === true, result)
  check('0 命中仍生成 research_report', Boolean(db.getArtifact(noHitCase, 'research_report')), '')
  const content = db.getArtifact(noHitCase, 'research_report')?.content ?? {}
  check('0 命中报告记录检索式与原因',
    content.no_hits === true && Array.isArray(content.next_queries) && content.next_queries.length === 2,
    content.next_queries)
}

/* ------------------------------------------------------ 录制式 fetch stub */
let queue = []
let calls = 0
globalThis.fetch = async () => {
  calls += 1
  const next = queue.shift()
  const content = typeof next === 'string' ? next : JSON.stringify(next ?? {})
  return {
    ok: true,
    status: 200,
    async text() {
      return JSON.stringify({
        model: 'replay-model',
        choices: [{ message: { content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 20 },
      })
    },
  }
}

const caseId = db.createCase('回放测试', '封装工艺', '张工')
const f1 = db.addFragment(caseId, '实验', '退避对时：30 s → 300 s / 20 min，时钟漂移 12 ms→1 ms')

/* ------------------------------------------- 1) Idea 捕获：引用过滤生效 */
queue = [{
  technical_problem: '定时对时时钟漂移',
  prior_solution: '固定周期 600 s 对时',
  our_solution: '退避重试',
  key_innovations: [
    { text: '有引用', source_refs: [f1] },
    { text: '无引用', source_refs: [] },
    { text: '编造引用', source_refs: ['FR-9999'] },
  ],
  effect: [{ text: '漂移降到 1 ms', source_refs: [f1] }],
  alternatives: [],
  open_risk: { paper: false, product: false, opensource: false, exhibition: false, reason: '' },
  follow_up_questions: ['温度区间怎么定？'],
}]
const card = await agents.captureIdea(caseId, '弱网退避对时')
check('回放：Idea 卡保留有引用条目、丢弃无引用与编造引用',
  card.key_innovations.length === 1 && card.key_innovations[0].text === '有引用'
  && card.trace_unsourced === 1 && card.trace_dropped === 1,
  { kept: card.key_innovations.length, unsourced: card.trace_unsourced, dropped: card.trace_dropped })
check('回放：Idea 卡落库为 current 产物', db.getArtifact(caseId, 'idea_card')?.content?.our_solution === '退避重试', '')

/* ------------------------------------------------- 2) 特征树：结构性字段落地 */
queue = [{
  necessary_features: [{ id: 'F1', name: '退避对时', detail: '30→300 s', source_refs: [f1], confidence: 'high' }],
  optional_features: [],
  implementation_details: [],
  upside_variants: [],
}]
const tree = await agents.buildFeatureTree(caseId)
check('回放：特征树落库且必要特征带引用',
  tree.necessary_features.length === 1 && tree.necessary_features[0].source_refs[0] === f1, tree.necessary_features)

/* ------------------------------------------ 3) OA 解读：编造位置被清空 */
const oaText = '审查意见：对比文件1公开了重试调度层，参见第[0005]段。对比文件2公开了退避调度层。'
queue = [{
  notice_type: '第一次审查意见',
  statutes: ['创造性'],
  logic_chains: [],
  feature_matrix: [
    { feature_id: 'F1', feature_name: '退避对时', d1: '公开', d1_location: '第[0005]段' },
    { feature_id: 'F2', feature_name: '退避调度层', d1: '未公开', d1_location: '第[0088]段' },
  ],
  arguable_points: [],
}]
const oa = await agents.analyzeOa(caseId, oaText, { notice_date: '2026-01-15' })
check('回放：原文里有的位置保留', oa.feature_matrix[0].d1_location === '第[0005]段', oa.feature_matrix[0])
check('回放：编造的位置被清空并计数',
  oa.feature_matrix[1].d1_location === '' && oa.location_dropped === 1, oa.feature_matrix[1])
check('回放：期限按发文日+4个月',
  oa.deadline_created === '2026-05-15' && oa.deadline_months === 4 && oa.notice_date === '2026-01-15', oa)

/* -------------------------------------------- 4) 非法 JSON：修复重试生效 */
queue = ['这不是 JSON', {
  technical_problem: 'x', prior_solution: 'y', our_solution: 'z',
  key_innovations: [{ text: '重试后成功', source_refs: [f1] }],
  effect: [], alternatives: [], open_risk: {}, follow_up_questions: [],
}]
const beforeCalls = calls
const retried = await agents.captureIdea(caseId, '再捕获一次')
check('回放：非法 JSON 触发一次修复重试后成功',
  calls - beforeCalls === 2 && retried.key_innovations.length === 1, { calls: calls - beforeCalls, kept: retried.key_innovations.length })

/* --------------------------------------- 5) 引用跨案：能力层会整条丢弃 */
const otherCase = db.createCase('另一个案件', '', '')
queue = [{
  technical_problem: '', prior_solution: '', our_solution: '',
  key_innovations: [{ text: '拿别的案件的编号', source_refs: [f1] }],
  effect: [], alternatives: [], open_risk: {}, follow_up_questions: [],
}]
const foreign = await agents.captureIdea(otherCase, '跨案引用')
check('回放：跨案编号在能力层被丢弃',
  foreign.key_innovations.length === 0 && foreign.trace_dropped === 1, foreign)

/* ---------------------------- 6) 畸形输出：归一而不崩（结构化输出协议） */
queue = [{
  technical_problem: 'x', prior_solution: 'y', our_solution: 'z',
  key_innovations: '模型偷懒写成了一段话',
  effect: { text: '对象当数组' },
  alternatives: null,
  follow_up_questions: 42,
  open_risk: '不是对象',
}]
const malformed = await agents.captureIdea(caseId, '畸形输出')
check('畸形输出：数组字段被归一，不抛错',
  Array.isArray(malformed.key_innovations) && Array.isArray(malformed.effect)
  && Array.isArray(malformed.follow_up_questions), {
    ki: malformed.key_innovations, ef: malformed.effect, fq: malformed.follow_up_questions,
  })
check('畸形输出：逐条记录 shape_warnings',
  Array.isArray(malformed.shape_warnings) && malformed.shape_warnings.length >= 3, malformed.shape_warnings)

queue = [{
  verdict: '这不该是枚举值',
  one_line: '一句话',
  subject_matter: '不是对象',
  missing_materials: '一条字符串',
  directions: { title: '对象当数组' },
  questions: '只写了一个问题',
  risk: null,
}]
const malformedAssess = await agents.assessIdea(caseId, '评估一下')
check('评估：字符串问题被包成数组',
  Array.isArray(malformedAssess.questions) && malformedAssess.questions.length === 1, malformedAssess.questions)
check('评估：非法 verdict 回退默认值',
  malformedAssess.verdict === '需要补充后进入', malformedAssess.verdict)
check('评估：shape_warnings 有记录',
  Array.isArray(malformedAssess.shape_warnings) && malformedAssess.shape_warnings.length >= 2, malformedAssess.shape_warnings)

queue = [{ notice_type: 1, statutes: '创造性', logic_chains: '不是数组', feature_matrix: {}, arguable_points: null }]
const malformedOa = await agents.analyzeOa(caseId, '审查意见：第[0005]段。', { notice_date: '2026-01-15' })
check('OA：对象字段被置空，不抛错',
  Array.isArray(malformedOa.logic_chains) && malformedOa.logic_chains.length === 0
  && Array.isArray(malformedOa.feature_matrix), { lc: malformedOa.logic_chains, fm: malformedOa.feature_matrix })
check('OA：字符串 statutes 被包成数组',
  Array.isArray(malformedOa.statutes) && malformedOa.statutes[0] === '创造性', malformedOa.statutes)

/* ------------------------------------- 7) 宿主通道：没配 provider 时跟随 DSH */
{
  const store = await import(new URL('../plugin/lib/store.js', import.meta.url).href)
  const hadHost = agents.hostLlmAvailable()
  check('默认没有宿主通道（测试环境）', hadHost === false, hadHost)

  const hostCalls = []
  agents.useHostLlm({
    selection: async () => ({ provider: 'dsh-provider', model: 'dsh-model' }),
    complete: async ({ messages, model, temperature, maxTokens }) => {
      hostCalls.push({ model, temperature, maxTokens, system: messages?.[0]?.content?.slice(0, 10) })
      return {
        text: JSON.stringify({
          technical_problem: '宿主通道', prior_solution: 'p', our_solution: '宿主模型生成',
          key_innovations: [{ text: '来自宿主', source_refs: [f1] }],
          effect: [], alternatives: [], open_risk: {}, follow_up_questions: [],
        }),
        usage: { prompt_tokens: 5, completion_tokens: 6 },
      }
    },
  })
  check('注入后宿主通道可用', agents.hostLlmAvailable() === true, '')

  // 清空 provider → 能力层应当回落到宿主
  await store.update(state => { state.providers = []; state.activeProviderId = null })
  const beforeFetch = calls
  const viaHost = await agents.captureIdea(caseId, '宿主通道测试')
  check('没配 provider 时走宿主通道（不碰 fetch）', calls === beforeFetch && hostCalls.length === 1, { fetch: calls - beforeFetch, host: hostCalls })
  check('宿主通道产出正常入库', viaHost.our_solution === '宿主模型生成', viaHost.our_solution)
  check('宿主通道收到模型与预算',
    hostCalls[0]?.model === 'dsh-model' && hostCalls[0]?.maxTokens > 0 && typeof hostCalls[0]?.temperature === 'number', hostCalls[0])

  // 推理型模型把预算花在思考上：第一次只回推理，应当放大预算重试并成功
  const budgets = []
  agents.useHostLlm({
    selection: async () => ({ provider: 'dsh-provider', model: 'dsh-model' }),
    complete: async ({ maxTokens }) => {
      budgets.push(maxTokens)
      if (budgets.length === 1) {
        const error = new Error('DSH 模型只返回了推理内容、没有正文（10475 字推理）')
        error.code = 'REASONING_ONLY'
        throw error
      }
      return {
        text: JSON.stringify({
          technical_problem: 't', prior_solution: '', our_solution: '推理后成功',
          key_innovations: [{ text: 'k', source_refs: [f1] }],
          effect: [], alternatives: [], open_risk: {}, follow_up_questions: [],
        }),
        usage: {},
      }
    },
  })
  const recovered = await agents.captureIdea(caseId, '推理型模型')
  check('只返回推理 → 自动放大预算重试并成功',
    recovered.our_solution === '推理后成功' && budgets.length === 2 && budgets[1] > budgets[0],
    { result: recovered.our_solution, budgets })

  // 恢复自定义 provider → 应当优先用它（不再走宿主）
  await store.update(state => {
    state.providers = [{ id: 'prov_replay', name: 'Replay', baseURL: 'https://replay.local/v1', model: 'replay-model', apiKey: 'test-key' }]
    state.activeProviderId = 'prov_replay'
  })
  queue = [{
    technical_problem: 'http', prior_solution: 'p', our_solution: '自定义接口生成',
    key_innovations: [{ text: '来自 http', source_refs: [f1] }],
    effect: [], alternatives: [], open_risk: {}, follow_up_questions: [],
  }]
  const beforeHost = hostCalls.length
  const viaHttp = await agents.captureIdea(caseId, '自定义接口测试')
  check('配了 provider 时优先走自定义接口', viaHttp.our_solution === '自定义接口生成' && hostCalls.length === beforeHost, {
    result: viaHttp.our_solution, hostCalls: hostCalls.length - beforeHost,
  })

  agents.useHostLlm(null)
  check('可以撤销宿主通道', agents.hostLlmAvailable() === false, '')
}

/* --------------------- 7) 评估问题归一 + 回答落成素材 --------------------- */
{
  queue = [{
    verdict: '可进入流程',
    one_line: '方向清楚',
    subject_matter: { kind: '装置' },
    missing_materials: [],
    directions: [],
    questions: [
      { text: '贴标方式？', options: ['压辊式', '吸附式'], recommended: '压辊式' },
      { text: '重试调度？', options: ['定时器', '看门狗'], recommended: '定时器' },
      { text: '推荐值不在选项里', options: ['A', 'B'], recommended: 'Z' },
    ],
    risk: {},
  }]
  const shaped = await agents.assessIdea(caseId, '贴标机')
  check('评估问题归一成对象（含选项与推荐）',
    shaped.questions.length === 3 && shaped.questions[0].options.length === 2
    && shaped.questions[0].recommended === '压辊式', shaped.questions)
  check('推荐值不在选项里时清空推荐',
    shaped.questions[2].recommended === '', shaped.questions[2])

  const answers = [
    { question: '贴标方式？', answer: '压辊式' },
    { question: '重试调度？', answer: '定时器，定时精度 ±5 ms' },
    { question: '空答案', answer: '' },
  ]
  queue = ['不是 JSON']
  await agents.suggestForm(caseId, { answers }).catch(() => null)
  const added = db.listFragments(caseId).filter(row => row.source === '九点前置问答')
  check('九点前置回答落成素材（空答案被跳过）',
    added.length === 2 && added.some(row => row.text.includes('±5 ms')), added.map(row => row.text))

  const afterFirst = db.listFragments(caseId).length
  queue = ['不是 JSON']
  await agents.suggestForm(caseId, { answers }).catch(() => null)
  check('重复提交不重复写素材', db.listFragments(caseId).length === afterFirst,
    { afterFirst, afterSecond: db.listFragments(caseId).length })
}

/* ------------------- 9) 评估阶段本地预检索（不出报告，只给参考） ------------------- */
{
  const bulk = await import(new URL('../plugin/lib/bulk.js', import.meta.url).href)
  bulk.stats() // 建表
  const conn = db.open()
  const insert = conn.prepare('INSERT INTO patents (pub_no,kind,title,abstract,claims,description,applicant,ipc,pub_date,source_file,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  insert.run('CN900000001A', 'A', '低功耗传感节点弱网对时保护方法', '时钟校准后形成保护窗口', '', '', '某公司', 'H04J', '2023-01-01', 'test', '2026-01-01 00:00:00')

  queue = [{
    verdict: '需要补充后进入',
    one_line: '方向成立',
    subject_matter: { kind: '方法' },
    missing_materials: [],
    directions: [],
    questions: ['退避间隔的取值？'],
    prior_art_keywords: ['传感节点', '弱网对时'],
    risk: {},
  }]
  const withPreview = await agents.assessIdea(caseId, '弱网对时保护')
  check('评估阶段做本地预检索并给参考',
    withPreview.local_preview?.hits?.length >= 1
    && withPreview.local_preview.hits[0].doc_id === 'CN900000001A', withPreview.local_preview)
  check('预检索不产生检索报告产物', db.getArtifact(caseId, 'research_report') === null, db.listArtifacts(caseId).map(item => item.kind))

  queue = [{ verdict: '可进入流程', one_line: 'x', subject_matter: {}, missing_materials: [], directions: [], questions: [] }]
  const withoutKeywords = await agents.assessIdea(caseId, '没有给关键词')
  check('模型没给关键词时不做预检索', withoutKeywords.local_preview === undefined, withoutKeywords.local_preview)
}

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
