// 草稿态截图：点「新想法」后的左卡 / 右卡布局（docs/v3-draft.png）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'v3-draft.html')
const outPng = path.join(root, 'docs', 'v3-draft.png')

const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const caseDetail = {
  id: 23, title: '我想让低功耗传感节点在弱网下自动对时', state: 'DISCLOSURE',
  created_at: '2026-11-28 10:00', tech_domain: '传感节点物联网', inventors: '张工',
  gates: { IDEA_CONFIRM: { decision: 'PASS', label: '立项确认' }, DISCLOSURE_SIGN: { decision: 'PENDING', label: '交底书签署' } },
  artifacts: [{ id: 2, kind: 'disclosure', version: 2, current: 1, content: { title: '一种弱网对时方法', technical_field: '物联网传感与时间同步技术' } }],
  fragments: [{ id: 'FR-0001', source: '想法原文', text: '我想让低功耗传感节点在弱网下自动对时' }],
  runs: [], disclosure_check: null, deadlines: [],
}
const cases = [
  { id: 23, title: '我想让低功耗传感节点在弱网下自动对时', state: 'DISCLOSURE', created_at: '2026-11-28', tech_domain: '传感节点' },
  { id: 24, title: '弱网退避对时', state: 'SCREEN', created_at: '2026-11-27', tech_domain: '封装' },
]
const responses = {
  '/kernel/status': { connected: true, mode: 'native', baseURL: 'https://api.deepseek.com', health: { model: 'deepseek-chat', db: 'ok' }, meta: { states: ['IDEA'], gates: {} } },
  '/kernel/api/cases/23': caseDetail,
  '/kernel/api/cases': { cases },
  '/vault': { available: true, kinds: ['api'], entries: [{ id: 1, label: 'SMTP', kind: 'api', purpose: '发信' }] },
  '/inbox': { messages: [] },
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

const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const styleToCss = style => Object.entries(style ?? {})
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([key, value]) => key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase()) + ':' + value).join(';')
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link'])
function serialize(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node)
  if (Array.isArray(node)) return node.map(serialize).join('')
  const tag = node.type
  const props = node.props ?? {}
  if (typeof tag !== 'string' || /^[A-Z]/.test(tag)) return serialize(node.rendered ?? props.children)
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
tree = await tiny.flushAsync()
const collect = node => {
  const nodes = []
  const seen = new Set()
  const walk = item => {
    if (!item || typeof item !== 'object') return
    if (Array.isArray(item)) { item.forEach(walk); return }
    if (seen.has(item)) return
    seen.add(item)
    nodes.push(item)
    walk(item.rendered)
    const kids = item.props?.children
    if (kids !== item.rendered) walk(kids)
  }
  walk(node)
  return nodes
}
const label = node => {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(label).join('')
  return label(node.rendered ?? node.props?.children)
}
const newBtn = collect(tree).find(node => node.type === 'button' && label(node).includes('新想法'))
if (newBtn) {
  newBtn.props.onClick()
  tree = await tiny.flushAsync()
}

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

const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
  '<style>' + styleCss + '</style>' +
  '<style>html,body{margin:0;height:100%;background:#EDEDE8}.v3-root{height:100vh}</style>' +
  '</head><body>' + body + '</body></html>'
fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
if (edge) {
  try { fs.rmSync(outPng, { force: true }) } catch { /* ignore */ }
  execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1812,1242',
    '--screenshot=' + outPng, 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore', timeout: 90_000 })
  console.log('screenshot:', outPng, fs.statSync(outPng).size)
} else console.log('no edge')
