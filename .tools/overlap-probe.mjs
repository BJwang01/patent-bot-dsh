// 检查输入框是否盖住发送卡（真实 WorkbenchPage 渲染）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'overlap.html')
const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const detail = {
  id: 23, title: '我想设计一台桌面级的贴标机', state: 'DISCLOSURE', created_at: '2026-12-01 10:00',
  tech_domain: '贴标', inventors: '张工',
  gates: { IDEA_CONFIRM: { decision: 'PASS', label: '立项确认' }, DISCLOSURE_SIGN: { decision: 'PASS', label: '交底书签署' } },
  artifacts: [{ id: 1, kind: 'disclosure', version: 1, current: 1, content: { title: '一种桌面级贴标机', technical_field: '标签贴装', background: '现有设备体积大。' } }],
  fragments: [{ id: 'FR-0001', source: '想法原文', text: '我想设计一台桌面级的贴标机' }],
  runs: [], disclosure_check: null, deadlines: [],
}
const pkg = { id: 7, completeness: 2, sent_at: null, components: { components: {
  background: { label: '技术交底书', ready: true }, tree: { label: '技术特征树', ready: true },
  search: { label: '检索报告与对比文件清单', ready: false }, figures: { label: '关键附图', ready: false },
  questions: { label: '希望代理人重点确认的 3 个问题', ready: false },
} } }
const responses = {
  '/kernel/status': { connected: true, mode: 'native', meta: {} },
  '/kernel/api/cases/23/handoff': { package: pkg },
  '/kernel/api/cases/23/disclosure': { artifact: detail.artifacts[0] },
  '/kernel/api/cases/23': detail,
  '/kernel/api/cases': { cases: [{ id: 23, title: detail.title, state: 'DISCLOSURE', created_at: detail.created_at }] },
  '/inbox': { messages: [] },
  '/vault': { available: true, kinds: [], entries: [] },
  '/messages': { messages: [] },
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

let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
for (let i = 0; i < 8; i += 1) tree = await tiny.flushAsync()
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
const composer = document.querySelector('.pa-composer');
const cs = composer ? getComputedStyle(composer) : null;
const items = [...document.querySelectorAll('.pa-flow-item')];
const last = items[items.length - 1];
const cr = composer?.getBoundingClientRect();
const lr = last?.getBoundingClientRect();
const send = document.querySelector('section.pa-send');
const sr = send?.getBoundingClientRect();
const info = [
  'composerPos=' + (cs ? cs.position : 'none'),
  'composerTop=' + (cr ? Math.round(cr.top) : '-'),
  'lastItemBottom=' + (lr ? Math.round(lr.bottom) : '-'),
  'overlap=' + (cr && lr ? Math.round(lr.bottom - cr.top) : '-'),
  'sendOpacity=' + (send ? getComputedStyle(send).opacity : '-'),
  'sendTop=' + (sr ? Math.round(sr.top) : '-'),
  'sendBottom=' + (sr ? Math.round(sr.bottom) : '-'),
  'flowItemOpacity=' + (last ? getComputedStyle(last).opacity : '-'),
  'sendH=' + (sr ? Math.round(sr.height) : '-'),
  'sendTextLen=' + (send ? (send.textContent || '').length : '-'),
  'sendKids=' + (send ? [...send.children].map(c => c.className || c.tagName).join(',') : '-'),
  'sheetPos=' + (document.querySelector('.pa-bp .sheet') ? getComputedStyle(document.querySelector('.pa-bp .sheet')).position + '/' + getComputedStyle(document.querySelector('.pa-bp .sheet')).overflowY : '-'),
  'stageTextLen=' + (document.querySelector('.pa-stage') ? (document.querySelector('.pa-stage').textContent || '').length : '-'),
];
const main = document.querySelector('.v3-main');
const mr = main ? main.getBoundingClientRect() : null;
const mainInfo = [
  'mainScroll=' + (main ? main.scrollHeight + '/' + main.clientHeight : '-'),
  'mainOverflow=' + (main ? getComputedStyle(main).overflowY : '-'),
  'composerBottom=' + (cr ? Math.round(cr.bottom) : '-'),
  'mainBottom=' + (mr ? Math.round(mr.bottom) : '-'),
  'composerSticky=' + (cs ? cs.position + '/' + cs.bottom : '-'),
];
document.title = 'OVERLAP ' + info.join(' ') + ' ' + mainInfo.join(' ');
</script>`

const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>html,body{height:100%;overflow:hidden}.v3-root{height:100%}</style></head><body>' + body + probe + '</body></html>'
fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
const dom = execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1722,998', '--dump-dom', 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { encoding: 'utf8', timeout: 90000 })
console.log((dom.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? 'no title')
execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1722,998', '--screenshot=' + path.join(root, 'docs', 'overlap-check.png'), 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore' })
