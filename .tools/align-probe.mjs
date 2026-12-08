// 量右卡各块的左右边界，定位不对齐
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'align-probe.html')
const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const caseSummary = {
  id: 24,
  title: '我想设计一台桌面级的贴标机',
  state: 'DISCLOSURE',
  tech_domain: '贴标',
  created_at: '2026-11-30 10:00',
  gates: [{ gate: 'IDEA_CONFIRM', label: '立项确认', status: 'SIGNED', decision: 'PASS' }],
  artifacts: [
    { kind: 'idea_assessment', version: 1, current: 1 },
    { kind: 'form_suggestions', version: 1, current: 1 },
    { kind: 'disclosure', version: 1, current: 1 },
  ],
  fragments: [{ id: 'FR-0001', source: '想法原文', text: '我想设计一台桌面级的贴标机' }],
}
const assessment = { prompt_version: 2, verdict: '需要补充后进入', one_line: '仅有整机概念', missing_materials: [], directions: [], questions: [] }
const formArtifact = {
  artifact: {
    version: 1,
    content: {
      title: ['一种桌面级贴标机', '一种桌面级贴标机的贴标方法'],
      gaps: ['prior_art: 缺检索结果'],
      questions: ['目标节点与链路类型是什么？', '期望的贴标幅宽与厚度范围是多少？'],
      fields: [
        { key: 'title', label: '发明名称', options: ['一种桌面级贴标机', '一种桌面级贴标机的贴标方法'], recommended: '一种桌面级贴标机' },
        { key: 'field', label: '技术领域', options: ['标签贴装设备技术领域', '实验室小型桌面贴标设备领域'] },
      ],
    },
  },
}
const longReply = Array.from({ length: 26 }, (_, i) => `**${i + 1}. 第 ${i + 1} 段**\n\n这是第 ${i + 1} 段的说明文字，用来撑出多段内容。`).join('\n\n')

const responses = {
  '/kernel/status': { mode: 'native', connected: true, meta: {} },
  '/kernel/api/cases': { cases: [caseSummary] },
  '/state': { providers: [], orchestrator: 'native', stageModels: {}, kernel: { connected: true } },
  '/messages': { messages: [
    { id: 1, role: 'user', content: '我想设计一台桌面级的贴标机' },
    { id: 2, role: 'assistant', content: longReply },
    { id: 3, role: 'user', content: '再补三条，帮我撑高会话区好看滚动条位置' },
    { id: 4, role: 'assistant', content: longReply },
    { id: 5, role: 'assistant', content: longReply },
    { id: 6, role: 'assistant', content: longReply },
  ] },
  '/inbox': { messages: [] },
  '/mail/imap': { configured: false },
  '/handoff': { package: null },
  '/kernel/api/cases/24/handoff': { package: { id: 7, completeness: 2, sent_at: null, components: { components: { background: { label: '技术交底书', ready: true }, tree: { label: '技术特征树', ready: true }, search: { label: '检索报告与对比文件清单', ready: false }, figures: { label: '关键附图', ready: false }, questions: { label: '希望代理人重点确认的 3 个问题', ready: false } } } } } },
  '/plan': { plan: null },
}
const fetchStub = async url => {
  const pathname = String(url)
  let body
  if (pathname.includes('/artifacts?kind=idea_assessment')) body = { artifact: { content: assessment, version: 1 } }
  else if (pathname.includes('/artifacts?kind=form_suggestions')) body = formArtifact
  else if (/\/cases\/\d+$/.test(pathname)) body = caseSummary
  else {
    const key = Object.keys(responses).find(suffix => pathname.includes(suffix))
    body = key ? responses[key] : {}
  }
  return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
}
const sandbox = {
  window: { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } },
  console: { log() {}, warn() {}, error() {} },
  fetch: fetchStub, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  queueMicrotask, navigator: { clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
mod.factory(name => { if (name === 'react') return tiny.React; throw new Error(name) })
const C = sandbox.window.__PA_COMPONENTS__

const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const styleToCss = style => Object.entries(style ?? {})
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([key, value]) => key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase()) + ':' + value).join(';')
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])
const HTML_TAGS = new Set(['div', 'span', 'section', 'header', 'footer', 'main', 'aside', 'nav', 'article', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'button', 'input', 'textarea', 'select', 'option', 'label', 'form', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'svg', 'path', 'g', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'br', 'hr', 'style', 'strong', 'em', 'small', 'code', 'pre', 'i', 'b'])
function serialize(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node)
  if (Array.isArray(node)) return node.map(serialize).join('')
  const tag = node.type
  const props = node.props ?? {}
  const isComponent = typeof tag !== 'string' || /^[A-Z]/.test(tag) || !HTML_TAGS.has(String(tag).toLowerCase())
  if (isComponent) return serialize(node.rendered ?? props.children)
  if (tag === 'style') return ''
  const attrs = []
  if (props.className) attrs.push('class="' + escapeHtml(props.className) + '"')
  const inline = styleToCss(props.style)
  if (inline) attrs.push('style="' + escapeHtml(inline) + '"')
  for (const [key, value] of Object.entries(props)) {
    if (['children', 'className', 'style'].includes(key) || /^on[A-Z]/.test(key)) continue
    if (value === undefined || value === null || value === false) continue
    if (typeof value === 'string' || typeof value === 'number') attrs.push(key + '="' + escapeHtml(value) + '"')
  }
  const open = '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '')
  if (VOID.has(tag)) return open + ' />'
  return open + '>' + serialize(node.rendered ?? props.children) + '</' + tag + '>'
}

let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
for (let i = 0; i < 6; i += 1) tree = await tiny.flushAsync()
let styleCss = ''
const walkStyle = node => {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(walkStyle); return }
  if (node.type === 'style' && typeof node.rendered === 'string') styleCss += node.rendered
  walkStyle(node.rendered)
  const kids = node.props?.children
  if (kids !== node.rendered) walkStyle(kids)
}
walkStyle(tree)
const body = serialize(tree)
tiny.unmount()

const probe = `<script>
const sel = ['.v3-main','.pa-bp','.pa-chat','.pa-chat .pa-msg.user .pa-msg-body','.pa-chat .pa-msg.assistant .pa-msg-body','.v3-folds','.pa-stage','.pa-stage-side','.pa-flow','.pa-flow-item','.pa-flow-item > section','.pa-composer'];
const boxes = ['.v3-root','.v3-pane','.v3-side','.v3-main'].map(s => { const el = document.querySelector(s); if (!el) return s + ':none'; const r = el.getBoundingClientRect(); return s + ' T' + Math.round(r.top) + ' B' + Math.round(r.bottom) + ' H' + Math.round(r.height); }).join(' ;; ');
const out = sel.map(s => {
  const el = document.querySelector(s);
  if (!el) return s + ': none';
  const r = el.getBoundingClientRect();
  const c = getComputedStyle(el);
  return s + ' gap' + (c.rowGap || c.gap) + ' L' + Math.round(r.left) + ' R' + Math.round(r.right) + ' W' + Math.round(r.width) + ' pad ' + c.paddingLeft + '/' + c.paddingRight;
});
const kids = [...document.querySelector('.pa-bp').children].map(el => (el.className || el.tagName) + '#' + el.childElementCount);
const composerEl = document.querySelector('.pa-composer');
const mainEl = document.querySelector('.v3-main');
const composerRect = composerEl ? composerEl.getBoundingClientRect() : null;
const mainRect = mainEl.getBoundingClientRect();
const gaps = composerRect ? 'composerBottomToCard=' + Math.round(mainRect.bottom - composerRect.bottom) : 'nocomposer';
const composerStyle = composerEl ? getComputedStyle(composerEl) : null;
const composerPos = composerStyle ? 'POS ' + composerStyle.position + ' bottom=' + composerStyle.bottom + ' z=' + composerStyle.zIndex + ' bg=' + composerStyle.backgroundColor : 'POS none';
const parentChain = composerEl ? (() => { const names = []; let el = composerEl.parentElement; while (el && names.length < 5) { names.push(el.className || el.tagName); el = el.parentElement } return names.join(' < ') })() : '';
const sheet = document.querySelector('.pa-bp .sheet');
const meta = sheet ? 'sheet cw' + sheet.clientWidth + ' ow' + sheet.offsetWidth + ' sh' + sheet.scrollHeight + ' ch' + sheet.clientHeight : 'nosheet';
const scrollers = [...document.querySelectorAll('*')].filter(el => {
  const c = getComputedStyle(el);
  return (c.overflowY === 'auto' || c.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
}).map(el => {
  const r = el.getBoundingClientRect();
  const c = getComputedStyle(el);
  return (el.className || el.tagName) + ' R' + Math.round(r.right) + ' cw' + el.clientWidth + ' ow' + el.offsetWidth + ' sbw' + (el.offsetWidth - el.clientWidth) + ' ' + c.scrollbarWidth;
});
document.title = composerPos + ' || PARENTS ' + parentChain + ' || BOXES ' + boxes + ' || ALIGN ' + out.join(' || ') + ' || ' + meta + ' || KIDS ' + kids.join(',') + ' || ' + gaps + ' || SCROLLERS ' + scrollers.join(' ;; ');
</script>`

const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>html,body{height:100%;overflow:hidden}#stage{height:1242px}.v3-root{height:100%}</style></head><body>' +
  '<div id="stage">' + body + '</div>' + probe + '</body></html>'
fs.writeFileSync(outHtml, html, 'utf8')

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
const dom = execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1722,998', '--dump-dom', 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { encoding: 'utf8', timeout: 90_000 })
const title = (dom.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? 'no title'
console.log(title.replace(/ \|\| /g, '\n'))
