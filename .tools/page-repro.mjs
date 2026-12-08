import fs from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact, treeText } from './lib/tiny-react.mjs'

const clientPath = fileURLToPath(new URL('../plugin/client.js', import.meta.url))
const source = fs.readFileSync(clientPath, 'utf8')
const tiny = createTinyReact()

let mod = null
const calls = []
const windowStub = { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } }
const responses = {
  '/kernel/status': { mode: 'native', connected: true, meta: {} },
  '/kernel/api/cases': { cases: [{ id: 1, title: '测试案件', state: 'IDEA', created_at: '2026-11-28' }] },
  '/state': { providers: [], orchestrator: 'native', stageModels: {}, kernel: { connected: true, mode: 'native' } },
  '/kernel/api/cases/1': {
    id: 1, title: '测试案件', state: 'IDEA', gates: {}, artifacts: [], fragments: [],
  },
  '/messages': { messages: [] },
  '/plan': { plan: null },
}
const fetchStub = async url => {
  calls.push(url)
  const key = Object.keys(responses).find(suffix => url.includes(suffix))
  const body = key ? responses[key] : {}
  return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
}
const sandbox = {
  window: windowStub, console, fetch: fetchStub, setTimeout, clearTimeout,
  setInterval: () => 0, clearInterval: () => {}, queueMicrotask,
  navigator: { clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
const instance = mod.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(name)
})
const C = sandbox.window.__PA_COMPONENTS__
try {
  let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage ?? C.LauncherPane, C.WorkbenchPage ? {} : {
    cases: [{ id: 1, title: 'x', state: 'IDEA' }], selectedId: 1, onDone: () => {}, onOpenCase: () => {}, onNewIdea: () => {},
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  console.log('RENDER OK len', text.length)
  console.log(text.slice(0, 120))
} catch (error) {
  console.log('RENDER FAILED:', error.name, error.message)
  console.log((error.stack || '').split('\n').slice(0, 8).join('\n'))
}
console.log('fetch calls:', calls.length)
