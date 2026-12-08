// 案件台账「交底书」页排版预览
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'doc-pane.html')
const outPng = path.join(root, 'docs', 'doc-pane.png')
const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const content = {
  title: '一种桌面级贴标机',
  technical_field: '本发明属于标签贴装设备技术领域，具体涉及一种桌面级贴标机，适用于实验室研发、配方筛选及小批量标签贴装等场景。',
  background: '现有贴标设备通常为落地式整机，整机体积大，需要专用场地并配套气路与电路（见[FR-0004]）；放卷、贴标、压合、收卷往往分散在独立工位或不同设备上，开展一次贴标试验，需要先申请并腾出专用实验间、接通配套气路电源，再把基材依次装夹到各工位；设备安装后难以迁移，换配方或换基材时，需要重新穿带、重新对位，试验准备与切换耗时较长。',
  invention_content: '一种桌面级贴标机，包括桌面级集成机架，以及集成于该机架的放卷单元、贴标头、压合单元和收卷单元；沿基材行进路径依次布置放卷单元、贴标头、压合单元和收卷单元，形成桌面上的放卷—贴标—压合—收卷一体化机架布局。',
  drawings: '图 1 整体结构示意图；图 2 贴标头剖面示意图。',
  embodiments: '包括机架、放卷单元、贴标头、压合单元、收卷单元。',
  drawbacks: [{ a: '整机体积大，需要专用场地与配套气路电路', b: '设备为落地式整机，安装时占用独立实验室' }, { a: '设备安装后难以迁移', b: '换配方或换基材需要重新穿带、重新对位' }, { a: '试验准备与切换耗时较长', b: '单次试验的有效作业时间占比低' }],
  problems: [{ a: '如何在不占用专用场地的条件下完成贴标试验？' }, { a: '如何将放卷、贴标、压合与收卷功能单元集成于同一桌面机架？' }],
  steps: [{ a: 'S1 桌面级一体化集成', b: '将放卷单元、贴标头、压合单元和收卷单元均安装于同一桌面级机架上。', c: '机架台面尺寸、整机高度、整机重量：待补充（※1）' }],
  benefits: [{ a: '整机桌面化集成', b: '无需专用场地即可完成贴标试验' }],
  keypoints: [{ a: '桌面级集成机架与各功能单元的布局关系' }],
  pending: ['机架台面尺寸', '走带速度与张力范围'],
}
const responses = {
  '/artifacts?kind=disclosure': { artifact: { id: 1, kind: 'disclosure', version: 1, current: 1, content } },
  '/kernel/api/cases/24': { id: 24, title: content.title, state: 'DISCLOSURE' },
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

/* 先取全局样式：DisclosurePane 单独挂载时不带 <style> */
let styleCss = ''
const collectStyle = node => {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(collectStyle); return }
  if (node.type === 'style' && typeof node.rendered === 'string') styleCss += node.rendered
  collectStyle(node.rendered)
  const kids = node.props?.children
  if (kids !== node.rendered) collectStyle(kids)
}
try {
  let shell = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
  for (let i = 0; i < 6; i += 1) shell = await tiny.flushAsync()
  collectStyle(shell)
  tiny.unmount()
} catch { /* 样式拿不到时退回空 */ }

let tree = tiny.mount(tiny.React.createElement(C.DisclosurePane, { caseId: 24, fallbackTitle: content.title, onReload() {} }))
for (let i = 0; i < 6; i += 1) tree = await tiny.flushAsync()
collectStyle(tree)
const body = serialize(tree)
tiny.unmount()

const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>body{margin:0;background:#EDEDE8;font-family:"Microsoft YaHei",system-ui,sans-serif}' +
  '.wrap{padding:20px;max-width:1180px;margin:0 auto}</style></head><body><div class="wrap">' +
  '<div class="v3-root" style="height:800px"><div class="v3-pane" style="grid-template-columns:minmax(0,1fr);padding:0;gap:0;height:100%">' +
  '<section class="v3-main" style="min-height:0"><div class="pa-body v3-page"><div class="pa-main">' + body + '</div></div></section>' +
  '</div></div></div></body></html>'
fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1220,1500', '--screenshot=' + outPng, 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore' })
console.log('screenshot:', outPng, fs.statSync(outPng).size)
