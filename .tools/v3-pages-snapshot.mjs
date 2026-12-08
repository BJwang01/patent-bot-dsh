// 生成 P2 页面 v3 皮肤对照图：docs/v3-pages.png
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'v3-pages.html')
const outPng = path.join(root, 'docs', 'v3-pages.png')

const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const caseDetail = {
  id: 23, title: '我想让低功耗传感节点在弱网下自动对时', state: 'DISCLOSURE',
  created_at: '2026-11-28 10:00', tech_domain: '传感节点物联网', inventors: '张工',
  gates: { IDEA_CONFIRM: { decision: 'PASS', label: '立项确认', at: '2026-11-28 10:30' }, DISCLOSURE_SIGN: { decision: 'PENDING', label: '交底书签署' } },
  artifacts: [
    { id: 1, kind: 'idea_assessment', version: 1, current: 1, content: { verdict: '需要补充后进入', one_line: '保护方案缺失' } },
    { id: 2, kind: 'disclosure', version: 2, current: 1, content: { title: '一种弱网对时方法', technical_field: '物联网传感与时间同步技术' } },
  ],
  fragments: [{ id: 'FR-0001', source: '想法原文', text: '我想让低功耗传感节点在弱网下自动对时' }],
  runs: [], disclosure_check: null, deadlines: [],
}
const cases = [
  { id: 23, title: '弱网对时保护', state: 'DISCLOSURE', created_at: '2026-11-28', tech_domain: '传感节点' },
  { id: 24, title: '弱网退避对时', state: 'SCREEN', created_at: '2026-11-27', tech_domain: '封装' },
]
const responses = {
  '/kernel/api/bulk/stats': { total: 128456, first: '2024-01', last: '2026-11', last_import: { docs: 8421 } },
  '/vault/audit': { access: [] },
  '/vault': { available: true, kinds: ['api', 'mail', 'account', 'other'], entries: [{ id: 1, label: 'SMTP 授权码', kind: 'api', purpose: '发信' }] },
  '/mail/account': { configured: true, host: 'smtp.qq.com', port: 465, secure: true, user: 'me@qq.com', default_to: 'ip@lawfirm.com' },
  '/mail/imap': { configured: true, host: 'imap.qq.com', port: 993, user: 'me@qq.com', hasSecret: true },
  '/scan-roots': { roots: [{ path: 'C:/docs', added_at: '2026-11-27' }] },
  '/ideas': { ideas: [{ id: 1, title: '重试间隔自适应', summary: '一个可选方向', status: 'PENDING', confidence: 0.7, why_relevant: '与案件相关' }], mute: { muted: false, noise_rate: 0.1, sample: 10 } },
  '/blind-spots': { blind_spots: [{ domain: '封装' }] },
  '/traceability': { nodes: [] },
  '/inbox': { messages: [{ id: 1, subject: '交底书修改意见（3 条）', from_addr: 'ip@lawfirm.com', received_at: '2026-11-29 10:00', processed: 0, body: '请补充温度区间实验。' }] },
  '/kernel/api/cases': { cases },
  '/kernel/status': { connected: true, mode: 'native', baseURL: 'https://api.deepseek.com', health: { model: 'deepseek-chat', db: 'ok' }, meta: { states: ['IDEA', 'DISCLOSURE'], gates: { IDEA_CONFIRM: '立项确认' } } },
}
const fetchStub = async url => {
  const key = Object.keys(responses).find(item => String(url).includes(item))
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

/* 序列化 */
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

/* 取样式：挂一次 WorkbenchPage，抓 <style> 文本 */
let styleCss = ''
{
  const tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
  await tiny.flushAsync()
  const walk = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node.type === 'style' && typeof node.rendered === 'string') styleCss += node.rendered
    walk(node.rendered)
    const children = node.props?.children
    if (Array.isArray(children)) children.forEach(walk)
  }
  walk(tree)
  tiny.unmount()
}

const panes = [
  ['案件台账 · 概览', () => tiny.React.createElement(C.CasePane, {
    detail: caseDetail, busy: false, notice: '', error: '',
    onReload() {}, onAgent() {}, onGate() {}, onTransition() {}, onFragment() {},
    onHandoffCheck() {}, onHandoffAssemble() {}, onError() {}, onNotice() {},
  })],
  ['数据 · 国知局批量库', () => tiny.React.createElement(C.BulkPane, { cases, selectedId: 24 })],
  ['案件看板', () => tiny.React.createElement(C.BoardPane, { cases, detailById: {}, reload() {}, onOpenCase() {} })],
  ['密码箱', () => tiny.React.createElement(C.VaultPanel, {})],
  ['收件箱', () => tiny.React.createElement(C.MailInboxPane, { cases, onOpenCase() {} })],
  ['内核', () => tiny.React.createElement(C.KernelPane, { kernel: responses['/kernel/status'], busy: false, onRestart() {} })],
]

const sections = []
for (const [label, factory] of panes) {
  let tree = tiny.mount(factory())
  tree = await tiny.flushAsync()
  const body = serialize(tree)
  tiny.unmount()
  sections.push('<div class="sheet-label">' + escapeHtml(label) + '</div>' +
    '<div class="v3-root" style="height:auto"><div class="v3-pane" style="grid-template-columns:minmax(0,1fr);padding:0;gap:0">' +
    '<section class="v3-main" style="max-height:none;min-height:0">' +
    '<div class="pa-body v3-page"><div class="pa-main">' + body + '</div></div>' +
    '</section></div></div>')
}

const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
  '<style>' + styleCss + '</style>' +
  '<style>body{margin:0;background:#EDEDE8;font-family:"Microsoft YaHei",system-ui,sans-serif}' +
  '.wrap{padding:20px;max-width:1280px;margin:0 auto}' +
  '.sheet-label{font:600 12px/1.4 ui-monospace,monospace;letter-spacing:1px;color:#6B6862;margin:18px 0 8px}' +
  '.v3-root{height:auto!important}.v3-pane{max-height:none!important}.v3-main{max-height:none!important}' +
  '</style></head><body><div class="wrap">' + sections.join('') + '</div></body></html>'

fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .find(candidate => fs.existsSync(candidate))
if (edge) {
  const height = Number(process.env.PA_SHOT_HEIGHT ?? 2600)
  try { fs.rmSync(outPng, { force: true }) } catch { /* ignore */ }
  execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1320,' + height,
    '--screenshot=' + outPng, 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore', timeout: 90_000 })
  console.log('screenshot:', outPng, fs.statSync(outPng).size)
} else {
  console.log('no edge')
}
