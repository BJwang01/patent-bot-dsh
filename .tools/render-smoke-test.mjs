// 客户端冒烟：用极简 React 替身把组件实际调用一次，抓渲染期异常（不用浏览器）
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../plugin/client.js', import.meta.url), 'utf8')

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 400)}`)
}

/* ---------- 极简 React 替身 ---------- */
const createElement = (type, props, ...children) => ({
  type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children },
})
const React = {
  createElement,
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useMemo: factory => factory(),
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
  useLayoutEffect: () => {},
  useReducer: (reducer, initial) => [initial, () => {}],
  useId: () => 'id',
  Fragment: 'Fragment',
  memo: component => component,
  forwardRef: component => component,
  createContext: () => ({ Provider: 'Provider', Consumer: 'Consumer' }),
  useContext: () => ({}),
}

/* ---------- 捕获模块注册 ---------- */
let moduleObject = null
const windowStub = { __ModuleLoader__: { load: mod => { moduleObject = mod } } }
const sandbox = { window: windowStub, console, fetch: async () => ({ ok: true, text: async () => '{}' }), setTimeout, clearTimeout, Date, Math, JSON }
sandbox.globalThis = sandbox
vm.createContext(sandbox)
try {
  vm.runInContext(source, sandbox, { filename: 'client.js' })
} catch (error) {
  console.log('FAIL 模块求值抛错:', error.message)
  process.exit(1)
}
check('模块可求值并注册', Boolean(moduleObject), 'window.__ModuleLoader__.load 未被调用')
if (!moduleObject) process.exit(1)

/* ---------- 用替身 require 展开工厂 ---------- */
let instance = null
try {
  instance = moduleObject.factory(name => {
    if (name === 'react') return React
    throw new Error(`未知依赖：${name}`)
  })
  check('factory 可执行', Boolean(instance && instance.apply), 'factory 没有返回带 apply 的对象')
} catch (error) {
  check('factory 可执行', false, error.message)
  process.exit(1)
}

/* ---------- 收集注册的组件 ---------- */
const components = new Map()
const ctx = {
  slots: {
    inject: (slot, fn) => { try { fn() } catch (error) { console.log('inject 抛错', slot, error.message) } return () => {} },
    register: (spec, component) => { components.set(spec.name ?? spec.id ?? 'unknown', component); return () => {} },
  },
  effect: fn => { try { fn() } catch (error) { console.log('effect 抛错', error.message) } return () => {} },
  get: () => null,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
}
try {
  const api = instance.apply(ctx)
  if (api && typeof api.then === 'function') {
    console.log('（apply 返回 Promise，跳过等待）')
  }
  check('apply 可执行', true, '')
} catch (error) {
  check('apply 可执行', false, `${error.message}\n${String(error.stack ?? '').split('\n').slice(0, 4).join('\n')}`)
}

check('注册到了面板组件', components.size > 0, [...components.keys()])

/* ---------- 逐个调用组件，抓渲染期异常 ---------- */
const propsFor = {
  WorkbenchPage: { cases: [], selectedId: null, detailById: {}, onDone: () => {}, onOpenCase: () => {}, onNewIdea: () => {} },
  LauncherPane: { cases: [], selectedId: null, onDone: () => {}, onOpenCase: () => {}, onNewIdea: () => {} },
  ChatPane: { caseId: 1 },
  Section: {},
  PatentIcon: {},
}

const MAX_DEPTH = 24
const visited = new Set()
let renderErrors = 0

function renderTree(node, depth, path) {
  if (node == null || depth > MAX_DEPTH) return
  if (Array.isArray(node)) {
    node.forEach((child, index) => renderTree(child, depth, path + '[' + index + ']'))
    return
  }
  if (typeof node !== 'object') return
  const type = node.type
  if (typeof type === 'function') {
    const name = type.name || 'Anonymous'
    const label = path + ' -> ' + name
    if (visited.has(label)) return
    visited.add(label)
    let child
    try {
      child = type(node.props ?? {})
    } catch (error) {
      renderErrors += 1
      check('渲染 ' + name + ' 不抛错', false, error.name + ': ' + error.message + '\n' + String(error.stack ?? '').split('\n').slice(1, 4).join('\n'))
      return
    }
    check('渲染 ' + name + ' 不抛错', true, '')
    renderTree(child, depth + 1, label)
    return
  }
  if (node.props && node.props.children) renderTree(node.props.children, depth, path)
}

for (const [slot, component] of components) {
  const name = component?.name ?? slot
  const props = propsFor[name] ?? {}
  renderTree({ type: component, props }, 0, name)
}
check('整棵组件树没有抛出异常', renderErrors === 0, renderErrors + ' 处异常')

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
