// 评估问题卡的真实渲染（tiny-react 挂载 → HTML → Edge 截图）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()

let mod = null
const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  fetch: async () => ({ ok: true, status: 200, async text() { return '{"artifacts":[]}' } }),
  window: { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } }, addEventListener() {}, removeEventListener() {} },
  document: { addEventListener() {}, removeEventListener() {}, querySelector: () => null, createElement: () => ({ style: {} }) },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { userAgent: 'node' },
  crypto: { randomUUID: () => 'x' },
  React: tiny.React,
  requestAnimationFrame: cb => setTimeout(cb, 0),
  cancelAnimationFrame: id => clearTimeout(id),
  URL, TextDecoder, TextEncoder, AbortController, performance, structuredClone,
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
if (!mod || typeof mod.factory !== 'function') throw new Error('模块未通过 __ModuleLoader__ 注册')
mod.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(`未知依赖：${name}`)
})

const C = sandbox.window.__PA_COMPONENTS__
if (!C?.QuestionsCard) throw new Error('测试钩子没有暴露 QuestionsCard')
const assessment = {
  verdict: '需要补充后进入',
  one_line: '方向成立，缺关键参数与区别点',
  questions: [
    { text: '贴标头采用哪种贴标方式？', options: ['压辊式', '狭缝挤出式', '微凹版式'], recommended: '压辊式' },
    { text: '重试调度方式与定时精度？', options: ['定时器 + 随机抖动', '硬件看门狗 + 退避', '手动触发'], recommended: '定时器 + 随机抖动' },
    { text: '重试触发方式？', options: ['定时器', '事件触发 + 定时器', '看门狗'], recommended: '' },
  ],
}

let tree = tiny.mount(tiny.React.createElement(C.QuestionsCard, {
  caseId: 34, assessment, busy: '', setBusy() {}, onReload() {}, onError() {},
}))
for (let i = 0; i < 5; i += 1) tree = await tiny.flushAsync()

const escapeHtml = value => String(value).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
const VOID = new Set(['input', 'br', 'img', 'hr'])
const serialize = node => {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node)
  if (Array.isArray(node)) return node.map(serialize).join('')
  const tag = typeof node.type === 'string' && /^[a-z]/.test(node.type) ? node.type : null
  if (!tag) return serialize(node.rendered ?? node.props?.children)
  const props = node.props ?? {}
  const attrs = []
  if (props.className) attrs.push(`class="${escapeHtml(props.className)}"`)
  for (const [key, value] of Object.entries(props)) {
    if (['children', 'className', 'style'].includes(key) || /^on[A-Z]/.test(key)) continue
    if (value === undefined || value === null || value === false) continue
    if (typeof value === 'string' || typeof value === 'number') attrs.push(`${key}="${escapeHtml(value)}"`)
  }
  const open = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}`
  if (VOID.has(tag)) return `${open} />`
  return `${open}>${serialize(node.rendered ?? props.children)}</${tag}>`
}

// 从客户端源码里取出问题卡的 CSS（保证截图用的是真实样式）
const cssRules = [...source.matchAll(/\.pa-bp \.pa-q[a-z-]*[^{]*\{[^}]*\}/g)].map(m => m[0]).join('\n')
const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
:root{--surface:#fff;--rule:rgba(28,24,16,.13);--accent:#0071E3;--ink:#1C1B19;--ink-3:#8A8580;
--bp-fs:13.5px;--bp-sm:12.5px;--bp-xs:11px;--mono:ui-monospace,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;padding:26px;background:#F3F2EF;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink)}
.pa-bp{width:660px}
.pa-bp .pa-primary{font:inherit;font-size:12.5px;padding:7px 14px;border-radius:8px;border:0;background:var(--accent);color:#fff;cursor:pointer}
.pa-bp .pa-banner.err{border:1px solid rgba(220,38,38,.35);background:#FEF2F2;color:#B91C1C;padding:8px 10px;border-radius:8px;font-size:12px}
${cssRules}
</style></head><body><div class="pa-bp">${serialize(tree)}</div></body></html>`

const outHtml = path.join(here, 'questions-mockup.html')
const outPng = path.join(root, 'docs', 'questions-card.png')
fs.writeFileSync(outHtml, html, 'utf8')

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .find(candidate => fs.existsSync(candidate))
if (!edge) { console.log('未找到 Edge'); process.exit(0) }
fs.rmSync(outPng, { force: true })
execFileSync(edge, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion',
  '--force-device-scale-factor=2', '--window-size=712,460',
  `--screenshot=${outPng}`, 'file:///' + outHtml.replace(/\\/g, '/'),
], { stdio: 'pipe' })
console.log('png:', outPng, fs.statSync(outPng).size, 'bytes')
