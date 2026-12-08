// 用运行中的 DSH 真实数据渲染，量发送卡被谁裁切
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const API = process.env.PA_API ?? 'http://127.0.0.1:54092/api/patent-agent'
const outHtml = path.join(here, 'live-probe.html')
const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const fetchStub = async (url, options) => {
  const target = API + String(url).replace('/api/patent-agent', '')
  const response = await fetch(target, options)
  const text = await response.text()
  return { ok: response.ok, status: response.status, async text() { return text } }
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

let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
for (let i = 0; i < 24; i += 1) {
  tree = await tiny.flushAsync()
  await new Promise(resolve => setTimeout(resolve, 120))
}
let styleCss = ''
const walk = node => {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (node.type === 'style' && typeof node.rendered === 'string') styleCss += node.rendered
  walk(node.rendered)
  const kids = node.props?.children
  if (kids !== node.rendered) walk(kids)
}
walk(tree)
const body = serialize(tree)
tiny.unmount()

const probe = `<script>
const send = document.querySelector('section.pa-send');
const parts = document.querySelector('.pa-send-parts');
const composer = document.querySelector('.pa-composer');
const sheet = document.querySelector('.pa-bp .sheet');
const item = send ? send.closest('.pa-flow-item') : null;
const stage = document.querySelector('.pa-stage');
const rect = el => el ? el.getBoundingClientRect() : null;
const fmt = (name, el) => {
  if (!el) return name + '=none';
  const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
  return name + ' L' + Math.round(r.left) + ' R' + Math.round(r.right) + ' T' + Math.round(r.top) + ' B' + Math.round(r.bottom) + ' H' + Math.round(r.height)
    + ' of=' + c.overflow + ' maxH=' + c.maxHeight + ' pos=' + c.position + ' op=' + c.opacity
    + ' disp=' + c.display + ' h=' + c.height + ' minH=' + c.minHeight + ' fl=' + c.float + ' gridRows=' + c.gridTemplateRows;
};
const chain = [];
let el = send;
while (el && chain.length < 6) { chain.push(el.className || el.tagName); el = el.parentElement }
document.title = 'LIVE ' + [fmt('send', send), fmt('parts', parts), fmt('item', item), fmt('stage', stage), fmt('sheet', sheet), fmt('composer', composer), 'chain=' + chain.join(' < ')].join(' || ');
</script>`

const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>html,body{height:100%;overflow:hidden}.v3-root{height:100%}</style></head><body>' + body + probe + '</body></html>'
fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
const dom = execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1722,998', '--dump-dom', 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { encoding: 'utf8', timeout: 120000 })
console.log(((dom.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? 'no title').replace(/ \|\| /g, '\n'))
execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1722,998', '--screenshot=' + path.join(root, 'docs', 'live-probe.png'), 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore' })
