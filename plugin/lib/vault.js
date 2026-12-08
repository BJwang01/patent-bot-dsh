import crypto from 'node:crypto'
import * as store from './db.js'

/**
 * 密码箱（业务层）——值的存放交给 DSH 的 `ctx.credentials`，本模块只做四件事：
 *
 * 1. 命名与元数据：别名、类型、用途、最后使用时间（存 SQLite；值永不落库）
 * 2. 取值：只在 Host 代码里 resolve，工具只拿到结果
 * 3. 净化：本进程 resolve 过的值，出现在任何输出/日志里都被替换成 «secret»
 * 4. 审计：谁、何时、用哪个条目、为什么、成功与否（不记值）
 *
 * 边界说明（务必如实告知用户）：DSH 的凭据文件是 0600 明文，只挡其他 OS 用户、
 * 不挡模型。因此本模块提供的是「防误传 + 可追溯」，不是对恶意提示注入的硬隔离。
 */

let backend = null
/** 惰性取服务：apply 时服务可能还没挂载，不能只取一次。 */
let resolver = null

export function setResolver(fn) {
  resolver = typeof fn === 'function' ? fn : null
  return available()
}

function backendOrNull() {
  if (backend) return backend
  if (!resolver) return null
  let found = null
  try { found = resolver() } catch { found = null }
  return found && typeof found.resolve === 'function' ? found : null
}
/** Values resolved in this process, kept only for output redaction. Never persisted. */
const seen = new Set()

export function bind(credentials) {
  backend = credentials && typeof credentials.resolve === 'function' ? credentials : null
  return available()
}

export function available() {
  return Boolean(backendOrNull())
}

export const KINDS = ['api', 'mail', 'account', 'other']

function refFor(slug) {
  return `PATENT_AGENT_${slug}`
}

function requireBackend() {
  const active = backendOrNull()
  if (!active) {
    const error = new Error('密码箱不可用：当前运行时未提供凭据服务（ctx.credentials）')
    error.name = 'VaultUnavailable'
    error.status = 503
    throw error
  }
  return active
}

/** Create metadata first; the value is written separately with put(). */
export function createEntry({ label, kind = 'secret', purpose = '' }) {
  // Without a credential store an entry could never hold a value — fail loudly.
  requireBackend()
  const name = String(label ?? '').trim()
  if (!name) {
    const error = new Error('条目名称不能为空')
    error.name = 'AgentError'
    error.status = 400
    throw error
  }
  const slug = `ENT_${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  const id = store.createVaultEntry({
    ref: refFor(slug),
    label: name,
    kind: KINDS.includes(kind) ? kind : 'other',
    purpose: String(purpose ?? ''),
  })
  return { id, ref: refFor(slug), label: name }
}

/** Write or rotate the value behind one entry. */
export async function put(id, value) {
  const entry = store.getVaultEntry(id)
  if (!entry) {
    const error = new Error('条目不存在')
    error.name = 'AgentError'
    error.status = 404
    throw error
  }
  const text = String(value ?? '')
  if (!text) {
    const error = new Error('值不能为空；如需清除请删除条目')
    error.name = 'AgentError'
    error.status = 400
    throw error
  }
  await requireBackend().set(entry.ref, text)
  seen.add(text)
  store.logVaultAccess({ entryId: entry.id, ref: entry.ref, action: 'set', tool: 'settings', outcome: 'OK' })
  return { ok: true, id: entry.id }
}

/**
 * Resolve one entry for a Host-side operation. Callers must not echo the value
 * into tool results; the `tool` field exists so the audit log names the caller.
 */
export async function resolveValue(id, { tool = 'host', purpose = '' } = {}) {
  const entry = store.getVaultEntry(id)
  if (!entry) {
    store.logVaultAccess({ action: 'resolve', tool, purpose, outcome: 'NOT_FOUND' })
    return null
  }
  const hit = await requireBackend().resolve(entry.ref)
  if (!hit || !hit.value) {
    store.logVaultAccess({ entryId: entry.id, ref: entry.ref, action: 'resolve', tool, purpose, outcome: 'MISSING' })
    return null
  }
  seen.add(hit.value)
  store.touchVaultEntry(entry.id)
  store.logVaultAccess({ entryId: entry.id, ref: entry.ref, action: 'resolve', tool, purpose, outcome: 'OK' })
  return { id: entry.id, label: entry.label, value: hit.value }
}

/** Resolve by label, which is what tool arguments carry (never the value). */
export async function resolveByLabel(label, context) {
  const target = String(label ?? '').trim()
  if (!target) return null
  const entry = store.listVaultEntries().find(item => item.label === target)
  if (!entry) return null
  return resolveValue(entry.id, context)
}

export async function describeEntry(entry) {
  const active = backendOrNull()
  if (!active) {
    return { ...entry, configured: false, masked: '', writable: false, available: false }
  }
  const info = await active.describe(entry.ref)
  return {
    ...entry,
    configured: Boolean(info?.configured),
    masked: info?.masked ?? '',
    source: info?.source ?? '',
    writable: Boolean(info?.writable),
    available: true,
  }
}

export async function listEntries() {
  const rows = store.listVaultEntries()
  return Promise.all(rows.map(row => describeEntry(row)))
}

export async function remove(id) {
  const entry = store.getVaultEntry(id)
  if (!entry) return { ok: true, removed: false }
  const active = backendOrNull()
  if (active) {
    try { await active.unset(entry.ref) } catch { /* removal of an absent ref is a no-op */ }
  }
  store.removeVaultEntry(id)
  store.logVaultAccess({ entryId: entry.id, ref: entry.ref, action: 'delete', tool: 'settings', outcome: 'OK' })
  return { ok: true, removed: true }
}

/**
 * Provider API keys live in the vault once migrated; `apiKey` stays supported so
 * an existing config.json keeps working until the user migrates.
 */
export async function providerKey(provider) {
  if (!provider) return null
  const active = backendOrNull()
  if (provider.apiKeyRef && active) {
    const hit = await active.resolve(provider.apiKeyRef)
    if (hit?.value) {
      seen.add(hit.value)
      return hit.value
    }
  }
  if (provider.apiKey) {
    seen.add(provider.apiKey)
    return provider.apiKey
  }
  return null
}

/** Mask a value for display: first 3 and last 4 characters at most. */
export function mask(value) {
  const text = String(value ?? '')
  if (text.length <= 8) return '•'.repeat(Math.max(4, text.length))
  return `${text.slice(0, 3)}${'•'.repeat(Math.min(8, text.length - 7))}${text.slice(-4)}`
}

/**
 * Replace any value this process has resolved with «secret». Applied to tool
 * results, HTTP response bodies and audit details — defence in depth, not a
 * guarantee: nothing can scrub a secret the model was never given, which is why
 * no tool returns values in the first place.
 */
export function redact(input) {
  if (input === null || input === undefined) return input
  if (typeof input === 'string') {
    let text = input
    for (const value of seen) {
      if (!value || value.length < 6) continue
      if (text.includes(value)) text = text.split(value).join('«secret»')
    }
    return text
  }
  if (Array.isArray(input)) return input.map(item => redact(item))
  if (typeof input === 'object') {
    const out = {}
    for (const [key, value] of Object.entries(input)) out[key] = redact(value)
    return out
  }
  return input
}

/** Test helper: forget remembered values. */
export function forget() {
  seen.clear()
}
