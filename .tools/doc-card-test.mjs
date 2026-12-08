// 交底书文档卡（P2）：会话里渲染章节、可编辑入口、定稿按钮
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTinyReact, treeText } from './lib/tiny-react.mjs'

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 260)}`)
}

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const disclosure = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'disclosure-response.json'), 'utf8'))

const source = fs.readFileSync(path.join(process.cwd(), 'plugin', 'client.js'), 'utf8')
const tiny = createTinyReact()

let moduleObject = null
const windowStub = { __PA_TEST__: true, __ModuleLoader__: { load: mod => { moduleObject = mod } } }
const fetchCalls = []
const fetchStub = async url => {
  fetchCalls.push(url)
  const body = url.includes('kind=disclosure') ? disclosure : { error: 'no fixture' }
  return { ok: !body.error, status: body.error ? 404 : 200, async text() { return JSON.stringify(body) } }
}

const sandbox = {
  window: windowStub, console, fetch: fetchStub,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  queueMicrotask, navigator: { clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
const instance = moduleObject.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(`未知依赖：${name}`)
})
check('bundle 与 factory 可用', Boolean(instance?.apply), '')

const C = sandbox.window.__PA_COMPONENTS__
check('测试钩子包含 DocumentCard', Boolean(C?.DocumentCard), Object.keys(C ?? {}))

{
  let tree = tiny.mount(tiny.React.createElement(C.DocumentCard, { caseId: 23, canSign: true, onReload: () => {} }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('文档卡显示标题与版本', /v\d+/.test(text) && text.includes('传感节点'), text.slice(0, 160))
  check('五个章节标签齐全',
    ['技术领域', '背景技术', '发明内容', '具体实施方式', '附图说明'].every(label => text.includes(label)), text.slice(0, 240))
  check('默认展示技术领域正文', text.includes(String(disclosure.artifact.content.technical_field).slice(0, 8)), text.slice(0, 240))
  check('有编辑与定稿入口', text.includes('只重写这一章') && text.includes('定稿并签署'), text.slice(0, 240))
  check('已签署时不再显示定稿', (() => {
    const t2 = tiny.mount(tiny.React.createElement(C.DocumentCard, { caseId: 23, canSign: false, signed: true, onReload: () => {} }))
    const txt = treeText(t2)
    return !txt.includes('定稿并签署') && txt.includes('已签署')
  })(), '')
  check('不满足签署条件时给出说明而不是死按钮', (() => {
    const t3 = tiny.mount(tiny.React.createElement(C.DocumentCard, {
      caseId: 23, canSign: false, signed: false, signHint: '当前是 IDEA 阶段', onReload: () => {},
    }))
    const txt = treeText(t3)
    return txt.includes('当前是 IDEA 阶段') && !txt.includes('定稿并签署')
  })(), '')
  tiny.unmount()
}

{
  // 没有交底书时给出可读空态，而不是白屏
  const saved = disclosure
  const emptyStub = async () => ({ ok: true, status: 200, async text() { return JSON.stringify({ artifact: null }) } })
  sandbox.fetch = emptyStub
  let tree = tiny.mount(tiny.React.createElement(C.DocumentCard, { caseId: 99, canSign: true, onReload: () => {} }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('无交底书时显示空态文案', text.includes('还没有交底书'), text.slice(0, 160))
  sandbox.fetch = fetchStub
  void saved
  tiny.unmount()
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
