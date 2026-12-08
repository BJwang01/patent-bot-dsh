// 发送卡单独渲染预览（docs/send-card.png）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'send-card.html')
const outPng = path.join(root, 'docs', 'send-card.png')

const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null
const pkg = {
  id: 7, completeness: 2, sent_at: null,
  components: { components: {
    background: { label: '技术交底书', ready: true },
    tree: { label: '技术特征树', ready: true },
    search: { label: '检索报告与对比文件清单', ready: false },
    figures: { label: '关键附图', ready: false },
    questions: { label: '希望代理人重点确认的 3 个问题', ready: false },
  } },
}
const responses = {
  '/kernel/api/cases/24/handoff': { package: pkg },
  '/kernel/status': { connected: true, mode: 'native', meta: {} },
  '/kernel/api/cases': { cases: [{ id: 24, title: '我想设计一台桌面级的贴标机', state: 'DISCLOSURE', created_at: '2026-12-01' }] },
  '/inbox': { messages: [] },
  '/vault': { available: true, kinds: [], entries: [] },
}
const fetchStub = async url => {
  const key = Object.keys(responses).filter(item => String(url).includes(item)).sort((a, b) => b.length - a.length)[0]
  return { ok: true, status: 200, async text() { return JSON.stringify(key ? responses[key] : {}) } }
}
const sandbox = {
  window: { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } },
  console, fetch: fetchStub, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  queueMicrotask, navigator: { clipboard: { writeText: async () => {} } }, confirm: () => false,
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
mod.factory(name => { if (name === 'react') return tiny.React; throw new Error(name) })
const C = sandbox.window.__PA_COMPONENTS__

const escapeHtml = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const styleToCss = style => Object.entries(style ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ':' + v).join(';')
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])
const TAGS = new Set(['div', 'span', 'section', 'header', 'footer', 'main', 'aside', 'nav', 'article', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'button', 'input', 'textarea', 'select', 'option', 'label', 'form', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'svg', 'path', 'g', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'br', 'hr', 'style', 'strong', 'em', 'small', 'code', 'pre', 'i', 'b'])
function serialize(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node)
  if (Array.isArray(node)) return node.map(serialize).join('')
  const tag = node.type
  const props = node.props ?? {}
  if (typeof tag !== 'string' || /^[A-Z]/.test(tag) || !TAGS.has(String(tag).toLowerCase())) return serialize(node.rendered ?? props.children)
  if (tag === 'style') return ''
  const attrs = []
  if (props.className) attrs.push('class="' + escapeHtml(props.className) + '"')
  const inline = styleToCss(props.style)
  if (inline) attrs.push('style="' + escapeHtml(inline) + '"')
  for (const [k, v] of Object.entries(props)) {
    if (['children', 'className', 'style'].includes(k) || /^on[A-Z]/.test(k)) continue
    if (v === undefined || v === null || v === false) continue
    if (typeof v === 'string' || typeof v === 'number') attrs.push(k + '="' + escapeHtml(v) + '"')
  }
  const open = '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '')
  if (VOID.has(tag)) return open + ' />'
  return open + '>' + serialize(node.rendered ?? props.children) + '</' + tag + '>'
}

/* 样式从 WorkbenchPage 里抓 */
let styleCss = ''
{
  const tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
  await tiny.flushAsync()
  const walk = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node.type === 'style' && typeof node.rendered === 'string') styleCss += node.rendered
    walk(node.rendered)
    const kids = node.props?.children
    if (kids !== node.rendered) walk(kids)
  }
  walk(tree)
  tiny.unmount()
}

let tree = tiny.mount(tiny.React.createElement(C.SendCard, { caseId: 24, onReload: () => {} }))
for (let i = 0; i < 6; i += 1) tree = await tiny.flushAsync()
const body = serialize(tree)
tiny.unmount()

const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>html,body{margin:0;background:#EDEDE8}.v3-root{height:100vh;padding:24px}.v3-main{padding:24px;overflow:visible}.holder{max-width:760px;margin:0 auto}</style>' +
  '</head><body><div class="v3-root" data-theme="light"><div class="v3-main"><div class="holder"><div class="pa-bp"><div class="pa-flow-item">' + body + '</div></div></div></div></div></body></html>'
fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=900,700', '--screenshot=' + outPng, 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore' })
console.log('screenshot:', outPng, fs.statSync(outPng).size)
