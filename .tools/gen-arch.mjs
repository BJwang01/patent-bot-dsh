import fs from 'node:fs'
import path from 'node:path'

const W = 1520
const H = 1050
const C = {
  bg: '#0a0e1a', lane: '#0e1424', laneLine: '#1e2942', box: '#151d2e',
  text: '#e8edf7', dim: '#98a4bd', dim2: '#6b7a99',
  violet: '#8b6cff', blue: '#5b8cff', cyan: '#22d3ee', green: '#34d399', amber: '#fbbf24', red: '#f87171', pink: '#ec4899',
}

const parts = []
const add = (...xs) => parts.push(...xs)
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function text(x, y, value, opts = {}) {
  const { size = 12, fill = C.text, weight = 400, anchor = 'start', mono = false, spacing } = opts
  add(`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}"`
    + `${mono ? ' font-family="ui-monospace, Consolas, monospace"' : ''}`
    + `${spacing ? ` letter-spacing="${spacing}"` : ''}>${esc(value)}</text>`)
}

function lane(x, y, w, h, label) {
  add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${C.lane}" stroke="${C.laneLine}" />`)
  text(x + 20, y + 24, label, { size: 12, weight: 800, fill: C.dim, spacing: '1.2' })
}

function box(x, y, w, h, title, subs = [], color = C.violet, opts = {}) {
  add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${C.box}" stroke="${color}55" />`)
  add(`<rect x="${x}" y="${y}" width="${w}" height="3" rx="1.5" fill="${color}" opacity="0.9" />`)
  text(x + 16, y + 26, title, { size: opts.titleSize ?? 14, weight: 700 })
  subs.forEach((line, index) => text(x + 16, y + 48 + index * 18, line, { size: 11.5, fill: C.dim }))
  if (opts.badge) {
    const bw = 16 + opts.badge.length * 9
    add(`<rect x="${x + w - bw - 10}" y="${y + 11}" width="${bw}" height="18" rx="9" fill="${color}22" stroke="${color}66" />`)
    text(x + w - bw / 2 - 10, y + 24, opts.badge, { size: 10, fill: color, anchor: 'middle', weight: 600 })
  }
}

function chevron(x, y, w, h, index, label, endpoint, color, kind) {
  const notch = 14
  const d = `M ${x} ${y} H ${x + w - notch} L ${x + w} ${y + h / 2} L ${x + w - notch} ${y + h} H ${x} L ${x + notch} ${y + h / 2} Z`
  add(`<path d="${d}" fill="${color}1f" stroke="${color}88" />`)
  text(x + 24, y + 28, String(index), { size: 11, fill: color, weight: 800, mono: true })
  text(x + 40, y + 28, label, { size: 13, weight: 700 })
  const dot = kind === 'model' ? C.violet : kind === 'local' ? C.green : C.dim2
  add(`<circle cx="${x + 33}" cy="${y + 53}" r="3" fill="${dot}" />`)
  text(x + 43, y + 57, endpoint, { size: 10, fill: C.dim2, mono: true })
}

function arrow(x1, y1, x2, y2, color = C.dim2) {
  const id = `a${Math.random().toString(36).slice(2, 8)}`
  add(`<defs><marker id="${id}" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">`
    + `<path d="M0,0 L9,4.5 L0,9 z" fill="${color}" /></marker></defs>`)
  add(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.6" marker-end="url(#${id})" opacity="0.85" />`)
}

function chip(x, y, label, color) {
  const w = 16 + [...label].length * 11
  add(`<rect x="${x}" y="${y}" width="${w}" height="22" rx="11" fill="${color}1c" stroke="${color}66" />`)
  text(x + w / 2, y + 15, label, { size: 10.5, fill: color, anchor: 'middle', weight: 600 })
  return w
}

add(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" `
  + `font-family="'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif">`)
add(`<rect width="${W}" height="${H}" fill="${C.bg}" />`)
add('<defs><pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">'
  + '<circle cx="1" cy="1" r="1" fill="#ffffff" opacity="0.045" /></pattern></defs>')
add(`<rect width="${W}" height="${H}" fill="url(#dots)" />`)

add(`<rect x="40" y="24" width="4" height="36" rx="2" fill="${C.violet}" />`)
text(56, 52, '专利智能体 · 单进程架构', { size: 25, weight: 800 })
text(56, 76, 'DSH 插件 = 外壳 + 内核 ｜ index.js + lib/{db,agents,review,handoff,ambient,vectorstore,orchestrator}.js', { size: 11.5, fill: C.dim2, mono: true })
add(`<rect x="1200" y="30" width="118" height="24" rx="12" fill="${C.green}1c" stroke="${C.green}55" />`)
text(1259, 46, '无 Python 进程', { size: 11, fill: C.green, anchor: 'middle', weight: 600 })
add(`<rect x="1330" y="30" width="150" height="24" rx="12" fill="${C.violet}1c" stroke="${C.violet}55" />`)
text(1405, 46, 'node:sqlite 内置', { size: 11, fill: C.violet, anchor: 'middle', weight: 600 })

/* 1 entry */
lane(40, 104, 1440, 96, '① 入口 ENTRY')
box(40, 138, 700, 52, '左侧导航 · 专利智能体', ['main 面板（key = patent-agent）+ sidebar.panellist 图标'], C.violet)
box(780, 138, 700, 52, '设置 → 专利智能体', ['模型 API 增删测 · 每环节模型路由 · settings.section'], C.blue)

/* 2 client */
lane(40, 208, 1440, 196, '② 界面 CLIENT　五个视图：入口 / 工作台 / 收件箱 / 看板 / 内核')
box(40, 242, 348, 148, '入口 · 统一目标输入', [
  '一句话目标 → 真 SSE 编排轨迹',
  '上下文条：新想法 / 继续案件 #N',
  '落地卡：进入案件 / 继续 / 新想法',
  '快捷指令 + 能力标签',
], C.violet, { badge: 'Launcher' })
box(404, 242, 348, 148, '工作台 · 六页', [
  '概览：状态推进 / 调用记录 / 风险',
  '素材：FR-xxxx 引用',
  '产物：Markdown / JSON',
  'Gate：PASS·REJECT（未过 409）',
  '溯源：特征树锚定 + 缺口登记',
], C.amber, { badge: 'Workbench' })
box(768, 242, 348, 148, '收件箱 · 防守捕获', [
  '授权目录 → 扫描 → 候选',
  '立项 / 丢弃 / 没价值（调阈值）',
  '误报率 >30% 自动静音',
  '案件盲区清单',
], C.green, { badge: 'Inbox' })
box(1132, 242, 348, 148, '看板 / 内核状态', [
  '状态分布 · 已签 Gate 数',
  '8 状态 + 5 Gate 清单',
  '模型就绪 / 数据库路径',
  '原生模式：无子进程',
], C.cyan, { badge: 'Board' })

/* 3 orchestrator */
lane(40, 418, 1440, 132, '③ 编排 ORCHESTRATOR　function calling · 最多 8 轮 · SSE 事件 · 22 个工具（13 领域 + 3 溯源 + 6 防守）')
const steps = [
  ['理解目标', 'stage: understand', C.violet, 'none'],
  ['规划工具', 'stage: planning', C.blue, 'model'],
  ['执行工具', 'stage: acting', C.cyan, 'local'],
  ['汇总结果', 'stage: synthesize', C.green, 'model'],
  ['落地判定', 'landing(tab)', C.amber, 'local'],
]
steps.forEach(([label, endpoint, color, kind], index) => {
  chevron(40 + index * 288, 462, 272, 76, index + 1, label, endpoint, color, kind)
})
arrow(212, 390, 212, 458, C.violet)

/* 4 capability */
lane(40, 560, 1440, 196, '④ 能力 CAPABILITY　业务实现，约束写死在这里而不是交给模型')
box(40, 594, 272, 148, 'agents · 6 能力', [
  'capture / draft_tree / search',
  'draft / review / prosecute / revisions',
  '脱敏后调用 · 引用校验',
  '无源不生成效果数值',
], C.violet, { badge: 'L2' })
box(328, 594, 272, 148, 'review · 特征树锚定溯源', [
  '树节点 anchor_ref(ref+offset)',
  'GROUNDED / INFERRED / MISSING',
  '反查写进哪一权项',
  'gap_register 缺口登记',
], C.pink, { badge: 'V1.3' })
box(616, 594, 272, 148, 'handoff · 交接包', [
  '5 组件校验 · 缺一不发',
  '版本锁定防发旧版',
  '领域×专长×负载路由',
  '.eml 草稿 · 3 工作日催办',
], C.green, { badge: 'V1.2' })
box(904, 594, 272, 148, 'ambient · 防守捕获', [
  '只扫显式授权目录',
  '指纹去重 · 5 类变更信号',
  '每周 ≤5 条 · 误报>30% 静音',
  '每条候选必须给理由',
], C.amber, { badge: 'V1.1' })
box(1192, 594, 288, 148, 'vectorstore · 本地查重', [
  'TF-IDF + 中文 bigram（纯 JS）',
  '余弦相似度召回',
  '零依赖 · 不出本机',
  '标注集<50 案只作候选',
], C.cyan, { badge: 'V1.1' })

/* 5 state */
lane(40, 770, 1440, 152, '⑤ 约束与数据 STATE　硬约束在这里，任何路径都绕不过')
box(40, 812, 460, 104, 'db · 状态机与 Gate', [
  '8 状态 IDEA→CLOSED',
  '5 个人工 Gate：未 PASS 推进返回 409',
  '版本化产物 · FR-xxxx 溯源 · agent_runs 审计',
], C.violet, { badge: '硬约束' })
box(520, 812, 460, 104, 'SQLite 单文件', [
  '~/.dsh/patent-agent/patent_agent.db',
  '14 张表：cases / artifacts / fragments / gate_log …',
  'node:sqlite 内置，无原生编译',
], C.blue)
box(1000, 812, 480, 104, 'config.json · 模型路由', [
  'providers：Base URL / Key / 默认模型',
  'stageModels：每环节可覆盖 model 与 max_tokens',
  '推理模型截断 → 指数升额重试（≤16k）',
], C.cyan)

/* 6 external */
lane(40, 928, 1440, 78, '⑥ 外部 EXTERNAL')
box(40, 962, 460, 32, '', [], C.violet)
text(56, 983, '模型 API（OpenAI 兼容，可每环节不同）', { size: 11.5, fill: C.dim })
box(520, 962, 460, 32, '', [], C.green)
text(536, 983, 'outbox/*.eml（SMTP 未配时的真实草稿）', { size: 11.5, fill: C.dim })
box(1000, 962, 480, 32, '', [], C.dim2)
text(1016, 983, '未来：商用专利库 · IM/IDE 触点 · 私有化端点', { size: 11.5, fill: C.dim })

arrow(760, 404, 760, 446, C.dim)
arrow(760, 550, 760, 590, C.dim)
arrow(180, 742, 180, 808, C.violet)

/* legend */
text(40, 1036, '图例', { size: 11, fill: C.dim2, weight: 700 })
let lx = 84
lx += chip(lx, 1020, '调用模型', C.violet) + 10
lx += chip(lx, 1020, '确定性代码', C.green) + 10
lx += chip(lx, 1020, '人工操作', C.amber) + 10
chip(lx, 1020, '数据落库', C.blue)
text(1200, 1036, '一个案件 = 一份结构化数据，不是一段聊天记录', { size: 11, fill: C.dim2 })

add('</svg>')

const outDir = 'C:/deepseekwork/专利智能体/docs'
fs.mkdirSync(outDir, { recursive: true })
const svg = parts.join('\n')
fs.writeFileSync(path.join(outDir, 'architecture.svg'), svg, 'utf8')
fs.writeFileSync(path.join(outDir, 'architecture.html'), `<!doctype html><meta charset="utf-8">`
  + `<style>html,body{margin:0;background:${C.bg}}</style>${svg}`, 'utf8')
console.log('svg bytes', svg.length, 'H', H)
