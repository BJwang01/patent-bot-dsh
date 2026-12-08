// 右卡新样式预览：回复卡 + 编排进度（docs/v3-chat.png）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'v3-chat.html')
const outPng = path.join(root, 'docs', 'v3-chat.png')

const source = fs.readFileSync(path.join(root, 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()
let mod = null

const responses = {
  '/kernel/api/cases': { cases: [{ id: 24, title: '我想设计一台桌面级的贴标机', state: 'SCREEN', created_at: '2026-11-30', tech_domain: '贴标' }] },
  '/kernel/status': { connected: true, mode: 'native', baseURL: 'https://api.deepseek.com', health: { model: 'deepseek-chat', db: 'ok' }, meta: { states: ['IDEA'], gates: {} } },
  '/vault': { available: true, kinds: ['api'], entries: [] },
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

/* 样式：从 WorkbenchPage 抓 */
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

const greeting = '我在。说一句专利工作，我就开工：拆特征树 · 写交底书 · 查案件缺什么 · 处理修改意见。'
let tree = tiny.mount(tiny.React.createElement(C.ChatBubbles, {
  messages: [
    { id: 1, role: 'user', content: '我想设计一台桌面级的贴标机' },
    {
      id: 2,
      role: 'assistant',
      content: '**1. 现状**\n\n案件 #24 处于 IDEA 阶段，素材池只有 1 条（FR-0001，来源「想法原文」），没有结构、参数、图纸类素材。\n\n**2. 想法评估（assess_idea）**\n\n结论：**需要补充后再进流程**。现在只有整机概念，缺技术特征。\n\n- 建议的三个保护方向：贴标头与基材输送结构（装置）、贴标间隙/走料速度/张力协同控制方法（方法）、贴标+压合一体化的桌面集成系统（系统）。\n- 要追问你的三个问题：现有素材是什么形态？目标标签料体系与厚度/幅宽是多少？台式定位是实验室打样还是小批量？\n\n**3. 九点候选值（suggest_form）**\n\n已生成发明名称、技术领域、现有缺点、技术问题、技术方案等候选值。\n\n**4. 下一步**\n\n勾选九点后我可以直接起草交底书；这段默认折叠，点开才显示。',
    },
  ],
  greeting,
  replyMeta: null,
}))
tree = await tiny.flushAsync()
const chatHtml = serialize(tree)
tiny.unmount()

tree = tiny.mount(tiny.React.createElement(C.RunProgress, {
  elapsed: 42,
  nowLabel: '生成九点候选',
  cancelling: false,
  onCancel: () => {},
  steps: [
    { kind: 'tool', name: 'patent_plan_steps', label: '生成执行计划', ok: true },
    { kind: 'tool', name: 'patent_get_case_state', label: '读取案件状态', ok: true },
    { kind: 'tool', name: 'patent_suggest_form', label: '生成九点候选', ok: null },
  ],
}))
tree = await tiny.flushAsync()
const runHtml = serialize(tree)
tiny.unmount()

const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>' + styleCss + '</style>' +
  '<style>html,body{margin:0;height:100%;background:#EDEDE8}.v3-root{height:100vh}.v3-pane{grid-template-columns:minmax(0,1fr);padding:0}.wrap{height:100vh;display:flex;flex-direction:column;padding:22px 22px 18px;gap:14px;max-width:804px;margin:0 auto}.spacer{flex:1}</style>' +
  '</head><body><div class="v3-root"><div class="v3-pane"><section class="v3-main"><div class="pa-bp wrap">' +
  '<div class="pa-chat-wrap">' + chatHtml + '</div><div class="spacer"></div>' + runHtml + '</div></section></div></div></body></html>'

fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
if (edge) {
  try { fs.rmSync(outPng, { force: true }) } catch { /* ignore */ }
  execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1812,1242',
    '--screenshot=' + outPng, 'file:///' + outHtml.replace(/\\/g, '/').replace(/^\//, '')], { stdio: 'ignore', timeout: 90_000 })
  console.log('screenshot:', outPng, fs.statSync(outPng).size)
} else console.log('no edge')
