// 端到端业务流图（SVG）：一句话想法 → 交底书发律师 → 意见回流 → 改稿 → 答辩
import fs from 'node:fs'
import path from 'node:path'

const W = 1480
const parts = []
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const C = {
  paper: '#F6F9FB', ink: '#153A52', ink2: '#547086', ink3: '#93A6B4', rule: '#D8E2E9',
  red: '#C8453A', amber: '#A87400', green: '#2F7D5B', surface: '#FFFFFF', sunk: '#EDF3F7', pan: '#F1F6F9',
}

const STEPS = [
  { n: '01', kind: 'human', title: '说一句话想法', who: '发明人',
    what: '「我做了个弱网退避对时方法，时钟漂移消失，续航稳定 19 个月，帮我拆特征树并写交底书」',
    tool: 'Launcher.start(goal) → POST /kernel/api/orchestrate/stream',
    data: 'cases（新建）', out: '—' },
  { n: '02', kind: 'agent', title: '立案评估', who: 'Agent',
    what: '给出结论、缺什么材料（每条带 2–4 个推荐选项）、建议方向、要追问的问题',
    tool: 'patent_assess_idea', data: 'artifacts · idea_assessment', out: '右侧评估卡' },
  { n: '03', kind: 'gate', title: '人填补充 + 确认立项', who: '发明人',
    what: '勾推荐选项 / 写自定义 / 选方向 / 答三问 → 两个按钮：保存补充信息 ｜ 确认并开工',
    tool: 'POST /fragments → POST /gates(IDEA_CONFIRM)', data: 'fragments · gate_log', out: '门通过' },
  { n: '04', kind: 'agent', title: '写执行计划', who: 'Agent',
    what: '把这一轮要做的事排成 3–6 步，界面用这份计划驱动流水线动画',
    tool: 'patent_plan_steps', data: 'artifacts · plan', out: '流水线站点' },
  { n: '05', kind: 'agent', title: '拆技术特征树', who: 'Agent',
    what: '必要 / 可选 / 实现细节三层，每层给上位表述与等效替代；节点绑定素材锚点',
    tool: 'patent_build_feature_tree', data: 'artifacts · feature_tree', out: '特征树' },
  { n: '06', kind: 'agent', title: '出检索策略', who: 'Agent',
    what: '关键词组、IPC/CPC、非专利来源、特征映射模板（不编造公开号）',
    tool: 'patent_plan_search', data: 'artifacts · search_plan', out: '检索计划' },
  { n: '07', kind: 'agent', title: '检索召回', who: 'Agent / 人',
    what: '有 EPO 凭据就自动召回；否则人工检索后粘贴导入（当前国内主路径）',
    tool: 'patent_run_search ｜ patent_import_search', data: 'search_hits', out: '对比文件' },
  { n: '08', kind: 'agent', title: '出检索报告', who: 'Agent',
    what: '特征 × 对比文件矩阵、风险提示、结论与补充检索式',
    tool: 'patent_build_search_report', data: 'artifacts · research_report', out: '检索报告' },
  { n: '09', kind: 'agent', title: '写交底书', who: 'Agent',
    what: '九步成文 + 权利要求建议稿；每个数字要么有素材依据，要么标 ※ 推断',
    tool: 'patent_draft_disclosure', data: 'artifacts · disclosure（版本化）', out: '交底书 tab' },
  { n: '10', kind: 'agent', title: '审核与溯源', who: 'Agent',
    what: '双角色（审查员 / 竞争对手）挑错；特征节点反查素材与写入的权项',
    tool: 'review_draft ｜ audit_traceability', data: 'review_report · tree_anchors', out: '问题清单' },
  { n: '11', kind: 'gate', title: '签交底书', who: '发明人 + IPR',
    what: '编辑章节后签署；未签时状态推进返回 409',
    tool: 'POST /gates(DISCLOSURE_SIGN) → transition', data: 'gate_log · cases.state=AGENCY', out: '锁定版本' },
  { n: '12', kind: 'agent', title: '组交接包', who: 'Agent',
    what: '交底书 docx + 概览 md + 待确认清单；选代理所并登记送达',
    tool: 'POST /handoff → /handoff/:id/route', data: 'handoff_packages · agency_routes', out: '交接包' },
  { n: '13', kind: 'out', title: '发邮件给律师', who: '系统',
    what: 'SMTP 真投递（授权码存密码箱）；失败落 outbox/*.eml 可重发',
    tool: 'POST /handoff/:id/send', data: 'mail_accounts（引用凭据）', out: '邮件 + 附件 docx' },
  { n: '14', kind: 'agent', title: '律师意见回流', who: '代理人 → Agent',
    what: '邮件或批注原文拆成可追踪修改项：严重度 / 改哪里 / 要做什么 / 原话',
    tool: 'patent_ingest_feedback', data: 'artifacts · attorney_feedback', out: '意见清单' },
  { n: '15', kind: 'agent', title: '提修改待办', who: 'Agent',
    what: '按严重度排序，给建议与依据；人逐条「采纳 / 我来改 / 忽略」',
    tool: 'patent_propose_revisions', data: 'revision_plan · revision_decisions', out: '待办卡' },
  { n: '16', kind: 'human', title: '改稿与复看', who: '发明人',
    what: '采纳项落进交底书新版本，行级 diff 看清改了哪里',
    tool: 'POST /revisions/build → artifacts', data: 'disclosure v+1', out: '版本对比' },
  { n: '17', kind: 'agent', title: '答辩阶段', who: 'Agent',
    what: '解读 OA（自动记答复期限）→ 起草答复意见书：修改对照表 + 意见陈述',
    tool: 'analyze_oa ｜ draft_response', data: 'oa_report · deadlines · response_draft', out: '答复稿 docx' },
  { n: '18', kind: 'gate', title: '终审签署与归档', who: 'IPR / 代理人',
    what: 'RESPONSE_SIGN 通过后可提交；结案需 ARCHIVE_CONFIRM（署名与奖励确认）',
    tool: 'POST /gates(RESPONSE_SIGN / ARCHIVE_CONFIRM)', data: 'gate_log · cases.state=CLOSED', out: '归档' },
]

const COL = { n: 36, title: 96, tool: 470, data: 980, out: 1260 }
const CARD_H = 84
const GAP = 18
const TOP = 118
const H = TOP + STEPS.length * (CARD_H + GAP) + 150

const kindStyle = {
  human: { fill: '#FFFFFF', stroke: '#B9CBD8', tag: '人', color: C.ink },
  agent: { fill: '#FFFFFF', stroke: C.rule, tag: 'Agent', color: C.ink },
  gate: { fill: '#FFF6F5', stroke: '#E3B4AE', tag: 'Gate', color: C.red },
  out: { fill: '#F3F9F5', stroke: '#B6D3C3', tag: '出口', color: C.green },
}

function text(x, y, v, o = {}) {
  parts.push(`<text x="${x}" y="${y}" font-family="${o.mono ? 'ui-monospace,Consolas,monospace' : 'Arial,Helvetica,sans-serif'}" font-size="${o.size ?? 12}" font-weight="${o.weight ?? 400}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? 'start'}">${esc(v)}</text>`)
}

parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`)
parts.push(`<defs><marker id="f" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${C.ink3}"/></marker></defs>`)
parts.push(`<rect width="${W}" height="${H}" fill="${C.paper}"/>`)

text(36, 42, '一次完整业务流：一句话 → 交底书发给律师 → 意见回流 → 改稿 → 答辩', { size: 19, weight: 700 })
text(36, 64, '18 步 · 每步都写进同一个 SQLite；红色为人工 Gate，绿色为对外出口', { size: 11, fill: C.ink2, mono: true })
parts.push(`<line x1="36" y1="78" x2="${W - 36}" y2="78" stroke="${C.ink}" stroke-width="1.6"/>`)

text(COL.n, 100, 'STEP', { size: 10, weight: 700, fill: C.red, mono: true })
text(COL.title, 100, '做什么', { size: 10, weight: 700, fill: C.ink3, mono: true })
text(COL.tool, 100, '用什么（工具 / 接口）', { size: 10, weight: 700, fill: C.ink3, mono: true })
text(COL.data, 100, '落到哪（表 / 产物）', { size: 10, weight: 700, fill: C.ink3, mono: true })
text(COL.out, 100, '产出', { size: 10, weight: 700, fill: C.ink3, mono: true })

STEPS.forEach((step, index) => {
  const y = TOP + index * (CARD_H + GAP)
  const style = kindStyle[step.kind]
  parts.push(`<rect x="28" y="${y}" width="${W - 56}" height="${CARD_H}" rx="10" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.2"/>`)

  text(COL.n, y + 26, step.n, { size: 13, weight: 700, fill: style.color, mono: true })
  text(COL.n, y + 46, step.who, { size: 9.5, fill: C.ink3 })

  text(COL.title, y + 26, step.title, { size: 14, weight: 660, fill: style.color })
  text(COL.title, y + 46, step.what.length > 62 ? `${step.what.slice(0, 62)}…` : step.what, { size: 10.5, fill: C.ink2 })
  text(COL.title, y + 64, step.what.length > 62 ? `${step.what.slice(62)}` : '', { size: 10.5, fill: C.ink2 })

  text(COL.tool, y + 26, step.tool, { size: 10.8, fill: C.ink, mono: true })
  text(COL.data, y + 26, step.data, { size: 10.8, fill: C.ink2, mono: true })
  text(COL.out, y + 26, step.out, { size: 10.8, fill: step.kind === 'gate' ? C.red : step.kind === 'out' ? C.green : C.ink2 })

  // 竖向连接
  if (index < STEPS.length - 1) {
    const x = COL.n + 6
    parts.push(`<path d="M ${x} ${y + CARD_H} L ${x} ${y + CARD_H + GAP - 2}" stroke="${C.ink3}" stroke-width="1.2" marker-end="url(#f)"/>`)
  }

  // 类别小标
  if (step.kind === 'gate' || step.kind === 'out') {
    const label = style.tag
    const w = label.length * 6 + 14
    parts.push(`<rect x="${W - 56 - w - 10}" y="${y + 10}" width="${w}" height="16" rx="8" fill="${step.kind === 'gate' ? 'rgba(200,69,58,.10)' : 'rgba(47,125,91,.10)'}" stroke="none"/>`)
    text(W - 56 - w - 3, y + 22, label, { size: 9.5, fill: style.color, anchor: 'middle', weight: 700 })
  }
})

const footerY = TOP + STEPS.length * (CARD_H + GAP) + 16
text(36, footerY + 20, '关键约束', { size: 12, weight: 700, fill: C.red })
text(36, footerY + 40, '① 只有一个人工签署能推进状态：db.transition 查 gate_log，未签返回 409 ② 产物每次保存都递增版本，可 diff', { size: 10.8, fill: C.ink2 })
text(36, footerY + 58, '③ 素材、检索命中、期限、门、会话全部同库；config.json 只放非敏感配置 ④ 邮件里的附件是生成时的 docx，发送后锁定版本', { size: 10.8, fill: C.ink2 })

parts.push('</svg>')
const out = path.join(process.cwd(), 'docs', 'flow-e2e.svg')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, parts.join('\n'), 'utf8')
console.log('written', out, STEPS.length, 'steps')
