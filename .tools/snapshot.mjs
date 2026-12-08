// 真实组件快照：用 tiny-react 挂载客户端组件 → 序列化成 HTML → Edge 截图
// 用途：改完界面后自己看真实渲染，而不是手写近似 HTML。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const clientPath = path.join(root, 'plugin', 'client.js')
const outHtml = path.join(here, 'snapshot.html')
const outPng = path.join(root, 'docs', 'snapshot.png')

const source = fs.readFileSync(clientPath, 'utf8')
const tiny = createTinyReact()

let mod = null
const windowStub = { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } }
let currentCaseId = 23

/* ---------------- 假数据：从真实 fixture 读，缺的用最小结构 ---------------- */
const fixture = name => {
  try { return JSON.parse(fs.readFileSync(path.join(here, 'fixtures', name), 'utf8')) } catch { return null }
}
const formSuggestions = fixture('form-suggestions-response.json')
const disclosure = fixture('disclosure-response.json')

const caseSummary = {
  id: 23,
  title: '我想让低功耗传感节点在弱网下自动对时',
  state: 'DISCLOSURE',
  tech_domain: '传感节点物联网',
  created_at: '2026-11-28 10:00',
  gates: [{
    gate: 'IDEA_CONFIRM', label: '立项确认', status: 'SIGNED', decision: 'PASS',
  }, { gate: 'DISCLOSURE_SIGN', label: '交底书签署', status: 'PENDING' }],
  artifacts: [
    { kind: 'idea_assessment', version: 1, current: 1 },
    { kind: 'form_suggestions', version: 11, current: 1 },
    { kind: 'disclosure', version: 1, current: 1 },
  ],
  fragments: [
    { id: 'FR-0001', source: '想法原文', text: '我想让低功耗传感节点在弱网下自动对时' },
    { id: 'FR-0002', source: '九点表单·发明名称', text: '一种低功耗传感节点在弱网环境下的自动对时方法' },
  ],
}
const assessment = {
  prompt_version: 2,
  verdict: '需要补充后进入',
  one_line: '保护方案缺失，需补齐材料与工艺再评估',
  missing_materials: [], directions: [],
  questions: [
    { text: '贴标方式是哪一类？', options: ['压辊式', '狭缝挤出式', '微凹版式'], recommended: '压辊式' },
    { text: '重试调度方式与定时精度？', options: ['定时器 + 随机抖动', '硬件看门狗 + 退避', '手动触发'], recommended: '定时器 + 随机抖动' },
    { text: '重试触发方式？', options: ['定时器', '事件触发 + 定时器', '看门狗'], recommended: '' },
  ],
}
const handoff = { package: null }

const responses = {
  '/kernel/status': { mode: 'native', connected: true, meta: {} },
  '/kernel/api/cases': { cases: [caseSummary] },
  '/state': { providers: [], orchestrator: 'native', stageModels: {}, kernel: { connected: true } },
  '/messages': { messages: [
    { id: 1, role: 'user', content: '我想让低功耗传感节点在弱网下自动对时' },
    { id: 2, role: 'assistant', content: '方向成立，我先补了九点候选，你勾选后我起草交底书。' },
  ] },
  '/inbox': { messages: [] },
  '/mail/fetch': { ok: true, added: 0 },
  '/mail/imap': { configured: false },
  '/handoff': handoff,
  '/plan': { plan: null },
}

const fetchStub = async (url, options) => {
  const pathname = String(url)
  let body = {}
  if (pathname.includes('/artifacts?kind=idea_assessment')) body = { artifact: { content: assessment, version: 1 } }
  else if (pathname.includes('/artifacts?kind=form_suggestions')) body = formSuggestions ?? { artifact: null }
  else if (pathname.includes('/artifacts?kind=disclosure')) body = disclosure ?? { artifact: null }
  else if (/\/cases\/\d+$/.test(pathname)) body = caseSummary
  else {
    const key = Object.keys(responses).find(suffix => pathname.includes(suffix))
    body = key ? responses[key] : {}
  }
  return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
}

const sandbox = {
  window: windowStub,
  console: { log() {}, warn() {}, error() {} },
  fetch: fetchStub,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  queueMicrotask,
  navigator: { clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
mod.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(`未知依赖 ${name}`)
})
const C = sandbox.window.__PA_COMPONENTS__

/* ---------------- 序列化树 → HTML ---------------- */
const escapeHtml = value => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function styleToCss(style) {
  if (!style || typeof style !== 'object') return ''
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`)}:${value}`)
    .join(';')
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])

function serialize(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node)
  if (Array.isArray(node)) return node.map(serialize).join('')
  const tag = node.type
  const props = node.props ?? {}
  // 组件（函数 / 非标准标签名）不产生真实 DOM：只输出它的渲染结果，
  // 否则会在快照里插入 <ComposerBar> 这类假标签，破坏 `父 > 子` 选择器
  const HTML_TAGS = new Set([
    'div', 'span', 'section', 'header', 'footer', 'main', 'aside', 'nav', 'article',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'button', 'input', 'textarea', 'select',
    'option', 'label', 'form', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
    'img', 'svg', 'path', 'g', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'br', 'hr', 'style', 'strong', 'em', 'small', 'code', 'pre', 'i', 'b',
  ])
  const isComponent = typeof tag !== 'string'
    || (typeof tag === 'string' && /^[A-Z]/.test(tag))
    || (typeof tag === 'string' && !HTML_TAGS.has(tag.toLowerCase()))
  if (isComponent) {
    return serialize(node.rendered ?? props.children)
  }
  if (tag === 'style') {
    const css = typeof props.children === 'string' ? props.children : ''
    return `<style>${css}</style>`
  }
  const attrs = []
  if (props.className) attrs.push(`class="${escapeHtml(props.className)}"`)
  const inline = styleToCss(props.style)
  if (inline) attrs.push(`style="${escapeHtml(inline)}"`)
  for (const [key, value] of Object.entries(props)) {
    if (['children', 'className', 'style'].includes(key)) continue
    if (/^on[A-Z]/.test(key)) continue
    if (value === undefined || value === null || value === false) continue
    if (typeof value === 'string' || typeof value === 'number') attrs.push(`${key}="${escapeHtml(value)}"`)
  }
  const open = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}`
  if (VOID.has(tag)) return `${open} />`
  return `${open}>${serialize(node.rendered ?? props.children)}</${tag}>`
}

/* ---------------- 挂载整页并等待数据 ---------------- */
let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
tree = await tiny.flushAsync()

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>真实组件快照</title>
<style>html,body{margin:0;padding:0;background:#F4F6F9}
body{font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif}
#stage{padding:0;height:100vh;box-sizing:border-box;overflow:hidden}
</style></head>
<body><div id="stage">${serialize(tree)}</div>
<script>
  // 让固定定位元素不要飞出截图：把所有 position:fixed 改成 absolute
  document.querySelectorAll('[style*="position: fixed"]').forEach(el => {
    el.style.position = 'absolute'
  })
</script>
</body></html>`

fs.writeFileSync(outHtml, html, 'utf8')
console.log('snapshot html:', outHtml, html.length, 'bytes')

/* ---------------- Edge 截图 ---------------- */
const edgeCandidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]
const edge = edgeCandidates.find(candidate => fs.existsSync(candidate))
if (!edge) {
  console.log('未找到 Edge，跳过截图（HTML 已生成）')
  process.exit(0)
}
const height = Number(process.env.PA_SHOT_HEIGHT ?? 2000)
const width = Number(process.env.PA_SHOT_WIDTH ?? 1500)
try {
  fs.rmSync(outPng, { force: true })
  execFileSync(edge, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--force-prefers-reduced-motion',
    `--window-size=${width},${height}`,
    `--screenshot=${outPng}`,
    `file:///${outHtml.replace(/\\/g, '/').replace(/^\//, '')}`,
  ], { stdio: 'ignore', timeout: 90_000 })
  console.log('screenshot:', outPng, fs.statSync(outPng).size, 'bytes')
} catch (error) {
  console.log('截图失败:', error.message)
}
