// 控制台采集：console.error / warn / window.error 必须自动上报，无需用户打开 DevTools
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTinyReact } from './lib/tiny-react.mjs'

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

const clientPath = fileURLToPath(new URL('../plugin/client.js', import.meta.url))
const source = fs.readFileSync(clientPath, 'utf8')

const reports = []
const fetchStub = async (url, options) => {
  if (url.includes('/client-error')) {
    try { reports.push(JSON.parse(options?.body ?? '{}')) } catch { reports.push({ raw: options?.body }) }
  }
  return { ok: true, status: 200, async text() { return '{}' } }
}

const listeners = {}
let mod = null
const windowStub = {
  __ModuleLoader__: { load: m => { mod = m } },
  addEventListener: (name, handler) => { (listeners[name] ??= []).push(handler) },
}
// 测试环境故意不带 __PA_TEST__：模拟生产

const sandbox = {
  window: windowStub,
  console: { log() {}, warn() {}, error() {} },
  fetch: fetchStub,
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  queueMicrotask,
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
// 钩子装在 factory 里：必须真正展开工厂才会安装
const tiny = createTinyReact()
mod.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(`未知依赖 ${name}`)
})
check('采集钩子已安装', Boolean(windowStub.__PA_ERROR_HOOK__), Object.keys(windowStub))
check('注册了 error 与 unhandledrejection',
  (listeners.error ?? []).length > 0 && (listeners.unhandledrejection ?? []).length > 0, Object.keys(listeners))

/* console.error 会被转发（React 的报错走这里） */
sandbox.console.error('boom: something failed', 'extra detail')
sandbox.console.warn('a warning')
const consoleReports = reports.filter(item => String(item.where ?? '').startsWith('console.'))
check('console.error / warn 自动上报', consoleReports.length >= 2, consoleReports)
check('上报里带消息正文', consoleReports.some(item => String(item.message).includes('boom')), consoleReports)

/* 同一个错误只上报一次（节流） */
const before = reports.length
sandbox.console.error('boom: something failed', 'extra detail')
check('重复错误不重复上报', reports.length === before, reports.length - before)

/* window.error → 上报 */
const err = vm.runInContext('new Error("render failed")', sandbox)
for (const handler of listeners.error ?? []) handler({ error: err, message: err.message, target: windowStub })
check('window.error 上报带堆栈', reports.some(item => item.where === 'window.error' && String(item.message).includes('render failed')), reports)

/* 资源 404 → 单独归类 */
for (const handler of listeners.error ?? []) {
  handler({ target: { tagName: 'SCRIPT', src: 'https://x/chunk-404.js' } })
}
check('脚本加载失败归类为 resource', reports.some(item => item.where === 'resource' && String(item.message).includes('chunk-404')), reports.at(-1))

/* 未处理的 Promise → 上报 */
for (const handler of listeners.unhandledrejection ?? []) handler({ reason: new Error('promise rejected') })
check('unhandledrejection 上报', reports.some(item => item.where === 'unhandledrejection'), reports.at(-1))

void fs; void path
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
