import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

/**
 * Plugin-owned configuration only: model API providers and the active one.
 * Case data lives in the Python kernel's SQLite database — never here.
 */

const EMPTY = { version: 3, providers: [], activeProviderId: null, stageModels: {}, orchestrator: 'native', sources: {} }

export function configPath() {
  const override = process.env.PATENT_AGENT_CONFIG_DIR
  const dir = override && override.trim()
    ? path.resolve(override.trim())
    : path.join(os.homedir(), '.dsh', 'patent-agent')
  return path.join(dir, 'config.json')
}

let cache = null
let chain = Promise.resolve()

export function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

async function loadState() {
  if (cache) return cache
  try {
    const raw = await fsp.readFile(configPath(), 'utf8')
    const parsed = JSON.parse(raw)
    cache = { ...clone(EMPTY), ...parsed }
    if (!Array.isArray(cache.providers)) cache.providers = []
  } catch {
    cache = clone(EMPTY)
  }
  return cache
}

async function writeState(state) {
  const target = configPath()
  await fsp.mkdir(path.dirname(target), { recursive: true })
  const tmp = `${target}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8')
  try {
    await fsp.rename(tmp, target)
  } catch {
    await fsp.writeFile(target, JSON.stringify(state, null, 2), 'utf8')
    await fsp.rm(tmp, { force: true })
  }
  try {
    await fsp.chmod(target, 0o600)
  } catch {
    /* Windows best effort */
  }
}

export async function read() {
  return clone(await loadState())
}

export function update(mutator) {
  const run = chain.then(async () => {
    const state = await loadState()
    const draft = clone(state)
    const result = await mutator(draft)
    await writeState(draft)
    cache = draft
    return result
  })
  chain = run.catch(() => {})
  return run
}

/** 外部数据源配置（不含密钥；secret 存密码箱）。 */
export async function getSources() {
  const state = await read()
  return state.sources ?? {}
}

/** 更新某个数据源的非敏感配置。 */
export function saveSource(name, patch = {}) {
  const key = String(name ?? '').trim()
  if (!key) throw new Error('缺少数据源名称')
  return update(state => {
    state.sources = state.sources ?? {}
    state.sources[key] = { ...(state.sources[key] ?? {}), ...patch }
  })
}

export function publicProvider(provider) {
  return {
    id: provider.id,
    name: provider.name,
    baseURL: provider.baseURL,
    model: provider.model,
    hasKey: Boolean(provider.apiKey || provider.apiKeyRef),
    keyHint: provider.apiKey
      ? `${provider.apiKey.slice(0, 3)}••••${provider.apiKey.slice(-4)}`
      : (provider.apiKeyRef ? '已存入密码箱' : ''),
    keyInVault: Boolean(provider.apiKeyRef),
    createdAt: provider.createdAt,
    lastTest: provider.lastTest ?? null,
  }
}


export function exists() {
  return fs.existsSync(configPath())
}
