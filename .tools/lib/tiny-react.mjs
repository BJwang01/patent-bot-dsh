// 极简 React 渲染器：支持 useState / useEffect / useMemo / useCallback / useRef，
// 能在 Node 里真实执行"挂载 → 跑 effect → setState → 再渲染"的循环。
// 目的：让组件级测试能覆盖"异步取数 + 状态更新"这类最容易出错的地方。

export function createTinyReact() {
  let rootElement = null
  let dirty = false
  let rendering = false
  let instanceSeq = 0
  const instances = new Map()          // path -> { hooks, cleanups }
  const pendingEffects = []            // { instance, index }
  let currentPath = ''
  let hookIndex = 0
  let currentInstance = null

  function createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } }
  }

  function getInstance(path) {
    if (!instances.has(path)) instances.set(path, { hooks: [], cleanups: [] })
    return instances.get(path)
  }

  function useState(initial) {
    const instance = currentInstance
    const index = hookIndex
    hookIndex += 1
    if (instance.hooks[index] === undefined) {
      instance.hooks[index] = { value: typeof initial === 'function' ? initial() : initial }
    }
    const slot = instance.hooks[index]
    const setState = next => {
      const value = typeof next === 'function' ? next(slot.value) : next
      if (Object.is(value, slot.value)) return
      slot.value = value
      dirty = true
      // 微任务后尝试重渲染，避免在同一次渲染中递归
      queueMicrotask(() => { if (!rendering) flush() })
    }
    return [slot.value, setState]
  }

  function useEffect(effect, deps) {
    const instance = currentInstance
    const index = hookIndex
    hookIndex += 1
    const previous = instance.hooks[index]
    const same = previous && Array.isArray(deps) && Array.isArray(previous.deps)
      && deps.length === previous.deps.length
      && deps.every((dep, i) => Object.is(dep, previous.deps[i]))
    if (same) return
    instance.hooks[index] = { deps }
    pendingEffects.push({ instance, index, effect })
  }

  function useMemo(factory, deps) {
    const instance = currentInstance
    const index = hookIndex
    hookIndex += 1
    const previous = instance.hooks[index]
    const same = previous && Array.isArray(deps) && Array.isArray(previous.deps)
      && deps.length === previous.deps.length
      && deps.every((dep, i) => Object.is(dep, previous.deps[i]))
    if (same) return previous.value
    const value = factory()
    instance.hooks[index] = { value, deps }
    return value
  }

  const useCallback = (fn, deps) => useMemo(() => fn, deps)
  const useRef = value => {
    const instance = currentInstance
    const index = hookIndex
    hookIndex += 1
    if (!instance.hooks[index]) instance.hooks[index] = { value: { current: value } }
    return instance.hooks[index].value
  }

  function renderNode(node, path, key) {
    if (node === null || node === undefined || node === false) return null
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) {
      return node.map((child, index) => renderNode(child, `${path}.${index}`, index)).filter(item => item !== null)
    }
    if (typeof node.type === 'function') {
      const nextPath = `${path}/${key ?? ''}:${node.type.name || 'anon'}`
      currentPath = nextPath
      currentInstance = getInstance(nextPath)
      hookIndex = 0
      const props = { ...(node.props ?? {}) }
      const output = node.type(props)
      const saved = currentInstance
      const children = renderNode(output, nextPath, 0)
      currentInstance = saved
      return { type: node.type.name || 'Component', props, rendered: children }
    }
    const children = renderNode(node.props?.children, `${path}/${node.type}`, 0)
    return { type: node.type, props: node.props, rendered: children }
  }

  function runPendingEffects() {
    const queue = pendingEffects.splice(0)
    for (const { instance, index, effect } of queue) {
      const cleanup = effect()
      if (typeof cleanup === 'function') instance.cleanups[index] = cleanup
    }
  }

  function renderOnce() {
    rendering = true
    dirty = false
    const tree = renderNode(rootElement, 'root', 0)
    rendering = false
    return tree
  }

  function flush(maxPasses = 12) {
    let tree = renderOnce()
    runPendingEffects()
    // 等待微任务里的 setState（例如 fetch 解析后的 setSug）
    for (let pass = 0; pass < maxPasses; pass += 1) {
      if (!dirty) break
      tree = renderOnce()
      runPendingEffects()
    }
    return tree
  }

  async function flushAsync(maxPasses = 20) {
    let tree = flush()
    for (let pass = 0; pass < maxPasses; pass += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
      if (!dirty) {
        // 让已排队的 promise 先完成，再判断是否有新状态
      }
      tree = flush()
      if (!dirty) break
    }
    return tree
  }

  const React = {
    createElement,
    useState,
    useEffect,
    useMemo,
    useCallback,
    useRef,
    useLayoutEffect: useEffect,
    useReducer: (reducer, initial) => [initial, () => {}],
    useId: () => 'id',
    Fragment: 'Fragment',
    memo: component => component,
    forwardRef: component => component,
    createContext: () => ({ Provider: 'Provider', Consumer: 'Consumer' }),
    useContext: () => ({}),
  }

  return {
    React,
    mount(element) {
      rootElement = element
      return flush()
    },
    flush,
    flushAsync,
    unmount() {
      for (const instance of instances.values()) {
        for (const cleanup of Object.values(instance.cleanups)) {
          if (typeof cleanup === 'function') cleanup()
        }
      }
      instances.clear()
    },
  }
}

/** 把渲染树展平成文本，便于断言"界面上有没有这段内容"。 */
export function treeText(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(item => treeText(item)).join(' ')
  const parts = []
  const props = node.props ?? {}
  for (const key of ['value', 'placeholder', 'title']) {
    if (typeof props[key] === 'string' && props[key]) parts.push(props[key])
  }
  parts.push(treeText(node.rendered ?? props.children))
  return parts.join(' ')
}
