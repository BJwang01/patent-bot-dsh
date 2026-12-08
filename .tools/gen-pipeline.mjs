// 按代码事实生成管线图（SVG）：数量与名称来自源码抽取结果
import fs from 'node:fs'
import path from 'node:path'

const W = 1560
const H = 1120
const parts = []
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const C = {
  paper: '#F6F9FB', ink: '#153A52', ink2: '#547086', ink3: '#93A6B4',
  rule: '#D8E2E9', red: '#C8453A', amber: '#A87400', green: '#2F7D5B',
  surface: '#FFFFFF', sunk: '#EDF3F7', pan: '#F1F6F9',
}

/* 布局常量：内容区 180..1180，右侧外部依赖 1200..1380 */
const X0 = 180
const X1 = 1180
const GUT = 172

function rect(x, y, w, h, o = {}) {
  parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 9}" fill="${o.fill ?? C.surface}" stroke="${o.stroke ?? C.rule}" stroke-width="${o.sw ?? 1.1}"${o.dash ? ' stroke-dasharray="5 4"' : ''}/>`)
}
function text(x, y, v, o = {}) {
  parts.push(`<text x="${x}" y="${y}" font-family="${o.mono ? 'ui-monospace,Consolas,monospace' : 'Arial,Helvetica,sans-serif'}" font-size="${o.size ?? 12.5}" font-weight="${o.weight ?? 400}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? 'start'}" letter-spacing="${o.ls ?? 0}">${esc(v)}</text>`)
}
function laneY(y) {
  parts.push(`<line x1="${X0 - 8}" y1="${y}" x2="${X1 + 8}" y2="${y}" stroke="${C.rule}" stroke-width="1" stroke-dasharray="2 4"/>`)
}
function laneLabel(y, num, title, hint) {
  text(36, y + 6, num, { size: 12, weight: 700, fill: C.red, mono: true })
  text(58, y + 6, title, { size: 13.5, weight: 700 })
  hint.split('|').forEach((line, i) => text(58, y + 22 + i * 13, line, { size: 10, fill: C.ink3 }))
}
function box(x, y, w, h, title, lines = [], o = {}) {
  rect(x, y, w, h, o)
  text(x + 11, y + 19, title, { size: o.titleSize ?? 12.5, weight: 660, fill: o.titleFill ?? C.ink })
  lines.forEach((l, i) => text(x + 11, y + 37 + i * 14.5, l, { size: o.lineSize ?? 10.8, fill: o.lineFill ?? C.ink2 }))
}
function arrow(x1, y1, x2, y2, o = {}) {
  parts.push(`<path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="${o.color ?? C.ink3}" stroke-width="${o.sw ?? 1.3}" fill="none" marker-end="url(#ar)"${o.dash ? ' stroke-dasharray="6 4"' : ''}/>`)
}

parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`)
parts.push(`<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${C.ink3}"/></marker></defs>`)
parts.push(`<rect width="${W}" height="${H}" fill="${C.paper}"/>`)

text(36, 44, '专利智能体 · 全功能管线（按插件代码事实）', { size: 19, weight: 700 })
text(36, 64, '44 内核路由 · 29 工具 · 13 能力 · 8 状态 / 6 Gate · 13 种产物 · 22 张表 · 8 个工作台标签', { size: 11, fill: C.ink2, mono: true })
parts.push(`<line x1="36" y1="76" x2="${W - 36}" y2="76" stroke="${C.ink}" stroke-width="1.6"/>`)

/* L1 */
laneLabel(104, 'L1', '入口与视图', 'Web 面板|main 槽')
const l1y = 96
box(X0, l1y, 400, 84, '入口（Launcher）', [
  '目标输入 · 案件下拉 · 立案评估卡（勾选/推荐选项/自定义）',
  '保存补充信息 ｜ 确认并开工',
  '流水线：解析→规划→读取→执行→校验→落地',
])
box(592, l1y, 300, 84, '工作台（8 tab）', [
  '对话 / 概览 / 交底书 / 素材',
  '产物 / Gate / 溯源 / 交接包',
])
box(904, l1y, 130, 84, '密码箱', ['掩码 · 审计'])
box(1042, l1y, 138, 84, '收件箱·看板', ['Idea · 案件'])
laneY(192)

/* L2 */
laneLabel(232, 'L2', '编排（Agent）', 'DSH loop|native 回退')
const l2y = 200
box(X0, l2y, 470, 116, 'DSH Agent（默认路径）', [
  'agents.create/resume → prompt → observeEvent',
  '工具由 DSH 注入：patent_* 前缀 + 案件 ID 解析',
  '面板通过 SSE 看到 turn / tool / 产物落地',
  'patent_plan_steps 写编排计划，驱动流水线动画',
], { stroke: C.ink2 })
box(662, l2y, 250, 116, '工具注册表（29）', [
  '读取类：case_state / gate_status',
  '生成类：assess / capture / tree / draft',
  '检索类：plan / run / import / report',
  '意见类：feedback / revisions / response',
], { fill: C.sunk, lineSize: 10.4 })
box(924, l2y, 256, 116, 'native 回退（调试）', [
  'POST /orchestrator {mode:"native"}',
  'SYSTEM + function calling（≤8 轮）',
  '共用同一批能力与产物',
], { dash: true })
laneY(330)

/* L3 */
laneLabel(368, 'L3', '能力层（13）', '1~N 次调用|产物版本化')
const g1 = 352
const gw = 246
const ggap = 14
const c1 = [
  ['立案与想法（6）', ['assess_idea 立案评估', 'capture_idea Idea 卡', 'add_fragment 素材入库', 'risk 公开风险', 'dedup 内部查重', 'ideas 收件箱 / 盲区']],
  ['检索（4）', ['plan_search 检索策略', 'run_search(EPO) 自动召回', 'import_search 手动导入', 'build_report 检索报告']],
  ['撰写与审核（4）', ['draft_tree 特征树', 'draft_disclosure 九步交底书', 'review_draft 双角色审核', 'audit_traceability 锚定溯源']],
  ['人机协作', ['self_check 自评+规则', 'inferences ※n 推断值', 'pending 待补充', '版本对比']],
]
c1.forEach(([t, ls], i) => box(X0 + i * (gw + ggap), g1, gw, 126, t, ls, { titleSize: 12 }))
const c2y = g1 + 142
const c2 = [
  ['意见与答复（5）', ['ingest_feedback 律师意见', 'propose_revisions 修改待办', 'analyze_oa OA 解读（含期限）', 'draft_response 答复意见书', 'answer_clarification 澄清']],
  ['防守与质量（4）', ['scan_signals 变更信号', 'add_scan_root 授权目录', 'diff_agency_draft 漏项比对', 'resolve_source_ref 溯源引用']],
]
c2.forEach(([t, ls], i) => box(X0 + i * (gw + ggap), c2y, gw, 108, t, ls, { titleSize: 12 }))
box(X0 + 2 * (gw + ggap), c2y, gw, 108, '导出（2）', ['export/disclosure.docx 交底书', 'export/response.docx 答复稿'], { titleSize: 12, fill: C.sunk })
box(X0 + 3 * (gw + ggap), c2y, gw, 108, '流水线状态（6 段）', ['解析 · 规划 · 读取', '执行 · 校验 · 落地'], { titleSize: 12, fill: C.sunk })
laneY(634)

/* L4 */
laneLabel(672, 'L4', '数据（SQLite）', '22 张表|案件唯一源')
const t4y = 648
const tw = 156
const tgap = 6
const t4 = [
  ['cases', '状态 · 事实'],
  ['artifacts', '13 种 · 版本化'],
  ['fragments', '素材 FR-xxxx'],
  ['search_hits', '对比文件'],
  ['gate_log', '签署留痕'],
  ['deadlines', '期限与剩余天'],
]
t4.forEach(([t, l], i) => box(X0 + i * (tw + tgap), t4y, tw, 54, t, [l], { titleSize: 11, lineSize: 10 }))
laneY(716)

/* L5 */
laneLabel(754, 'L5', 'Gate（6）/状态（8）', '人工签署|409 拦截')
const l5y = 730
box(X0, l5y, 470, 92, '状态机（db.transition 校验）', [
  'IDEA → SCREEN → DISCLOSURE → AGENCY → FILING → EXAM → RESPONSE → CLOSED',
  'IDEA_CONFIRM 是独立产品门（不在状态映射内）',
], { fill: C.pan, titleSize: 12 })
box(664, l5y, 516, 92, 'Gate（全部由人签署）', [
  '立项确认 · 申请决策 · 交底书签署',
  '定稿提交 · 答辩终审 · 归档确认',
  '期限：OA / 提交 / 优先权 / 代理所回复（≤14 天红色）',
], { titleSize: 12 })
laneY(842)

/* L6 */
laneLabel(880, 'L6', '产物与出口', '导出/邮件|锁定版本')
const l6y = 856
const ow = 246
const outs = [
  ['交底书 .docx', '九步章节 · 页码 · ※ 上标 · 附录'],
  ['检索报告', '特征 × 对比文件矩阵 · 风险'],
  ['交接包邮件', 'docx + 概览 md（SMTP 真投递）'],
  ['答复意见书 .docx', '修改对照表 + 陈述 + 风险'],
]
outs.forEach(([t, l], i) => box(X0 + i * (ow + 14), l6y, ow, 62, t, [l], { titleSize: 12, lineSize: 10.4 }))

/* 外部依赖 */
rect(1200, 200, 172, 718, { fill: C.pan, dash: true, rx: 12 })
text(1214, 222, '外部依赖', { size: 12.5, weight: 700 })
const exts = [
  ['LLM（按环节）', ['阶段模型路由', '截断自动升额']],
  ['EPO OPS', ['OAuth2 · 免费额度', 'Secret 存密码箱']],
  ['SMTP', ['QQ 465 SSL', '授权码存密码箱']],
  ['DSH 凭据', ['resolve / set / unset', '访问审计']],
  ['本地文件', ['outbox/*.eml', 'docx 导出']],
]
exts.forEach(([t, ls], i) => box(1212, 236 + i * 134, 148, 100, t, ls, { fill: C.surface, titleSize: 11, lineSize: 9.8 }))

/* 连接：主干竖线 + 分支 */
arrow(380, 180, 380, 200)                       // 入口 → 编排
arrow(560, 316, 480, 352)                       // 编排 → 能力
arrow(700, 316, 800, 352)
parts.push(`<line x1="166" y1="352" x2="166" y2="886" stroke="${C.ink3}" stroke-width="1.3"/>`)
arrow(166, 470, 178, 470)
arrow(166, 660, 178, 660)
arrow(166, 742, 178, 742)
arrow(166, 858, 178, 858)
arrow(1160, 500, 1212, 460, { dash: true })     // 能力 → LLM
arrow(1160, 520, 1212, 620, { dash: true })     // 能力 → EPO
arrow(1108, 856, 1200, 760, { dash: true })     // 产物 → SMTP
arrow(1080, 675, 1200, 700, { dash: true })     // 数据 → 凭据

/* 读法 */
text(36, 962, '读法', { size: 11.5, weight: 700, fill: C.red })
text(36, 982, '① 入口收集目标与补充信息 → ② Agent 选工具调能力 → ③ 能力落产物/素材（版本化）', { size: 11, fill: C.ink2 })
text(36, 1000, '④ 人工 Gate 签署后状态才推进 → ⑤ 产物导出 docx / 邮件 / 报告；所有门与期限在 SQLite 留痕', { size: 11, fill: C.ink2 })
text(36, 1024, '数字来源：index.js 44 条路由 · toolkit 29 工具 · agents 13 能力 · db 8 状态 6 Gate 13 产物 22 表', { size: 10, fill: C.ink3, mono: true })

parts.push('</svg>')
const out = path.join(process.cwd(), 'docs', 'pipeline-v2.svg')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, parts.join('\n'), 'utf8')
console.log('written', out)
