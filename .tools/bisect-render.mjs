// 用 git 历史里的 client.js 逐个渲染，找出从哪一版开始白屏
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { createTinyReact, treeText } from './lib/tiny-react.mjs'

const root = 'C:/deepseekwork/专利智能体'
const git = 'C:/Program Files/Git/cmd/git.exe'
const commits = [
  ['b39', '0b7ea94'],
  ['b40-P1', 'e2a62eb'],
  ['b41-P2', 'bd58b47'],
  ['b42-P3', '220fd8c'],
  ['b43-diag', 'aa57669'],
]

const responses = {
  '/kernel/status': { mode: 'native', connected: true, meta: {} },
  '/kernel/api/cases': { cases: [{ id: 1, title: '测试案件', state: 'IDEA', created_at: '2026-11-28' }] },
  '/state': { providers: [], orchestrator: 'native', stageModels: {}, kernel: { connected: true } },
  '/kernel/api/cases/1': { id: 1, title: '测试案件', state: 'IDEA', gates: {}, artifacts: [], fragments: [] },
  '/messages': { messages: [] },
}

async function tryRender(label, commit) {
  let source = ''
  try {
    source = execFileSync(git, ['-C', root, 'show', `${commit}:plugin/client.js`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  } catch (error) {
    console.log(`${label}: 取文件失败`, error.message)
    return
  }
  const tiny = createTinyReact()
  let mod = null
  const windowStub = { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } }
  const fetchStub = async url => {
    const key = Object.keys(responses).find(suffix => url.includes(suffix))
    return { ok: true, status: 200, async text() { return JSON.stringify(key ? responses[key] : {}) } }
  }
  const sandbox = {
    window: windowStub, console: { log() {}, warn() {}, error() {} }, fetch: fetchStub,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, queueMicrotask,
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  try {
    vm.runInContext(source, sandbox, { filename: `${label}-client.js` })
  } catch (error) {
    console.log(`${label}: 模块求值失败 → ${error.name}: ${error.message}`)
    return
  }
  const inst = mod.factory(name => {
    if (name === 'react') return tiny.React
    throw new Error(`未知依赖 ${name}`)
  })
  // 取第一个注册组件（面板）
  const components = sandbox.window.__PA_COMPONENTS__ ?? {}
  const target = components.WorkbenchPage ?? Object.values(components)[0]
  if (!target) {
    // 老版本没有测试钩子：直接渲染 LauncherPane 也不可用，标记为未知
    console.log(`${label}: 无测试钩子（老版本），跳过渲染`)
    return
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(target, {}))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    console.log(`${label}: 渲染 OK，长度 ${text.length}`)
  } catch (error) {
    console.log(`${label}: 渲染抛错 → ${error.name}: ${error.message}`)
    console.log((error.stack || '').split('\n').slice(1, 4).map(line => `    ${line.trim()}`).join('\n'))
  }
}

for (const [label, commit] of commits) await tryRender(label, commit)
void fs; void os; void path; void inst
