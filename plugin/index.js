import fs from 'node:fs'
import path from 'node:path'
import nodePath from 'node:path'
import { read, update, newId, publicProvider, saveSource } from './lib/store.js'
import { normalizeBaseURL, probeProvider } from './lib/llm.js'
import * as db from './lib/db.js'
import * as agents from './lib/agents.js'
import * as orchestrator from './lib/orchestrator.js'
import * as handoff from './lib/handoff.js'
import * as review from './lib/review.js'
import * as priorart from './lib/priorart.js'
import * as epo from './lib/priorart-epo.js'
import * as bulk from './lib/bulk.js'
import * as diff from './lib/diff.js'
import * as ambient from './lib/ambient.js'
import * as vectorstore from './lib/vectorstore.js'
import * as vault from './lib/vault.js'
import { triage } from './lib/mail-triage.js'
import * as title from './lib/title.js'
import { buildToolDefinitions } from './lib/toolkit.js'
import { runViaDsh, available as dshAvailable, resolveModelSelection } from './lib/dsh-agent.js'
import * as smtp from './lib/smtp.js'
import * as imap from './lib/imap.js'
import { startIdleWatcher } from './lib/imap-idle.js'
import * as mime from './lib/mime.js'
import { extractAttachments, buildIngestText } from './lib/mail-attachments.js'
import { disclosureDocx, docxText, responseDocx, searchReportDocx } from './lib/docx.js'

/**
 * Single-process shell + kernel.
 *
 * Everything that used to live in the Python V1.2 backend now runs here:
 * SQLite state machine, five human gates, provenance-checked capabilities,
 * the function-calling orchestrator and the handoff pack. The HTTP surface
 * keeps the `/kernel/api/*` prefix so the client needs no change.
 */

const PREFIX = '/api/patent-agent'

/** Plugin context, kept so HTTP handlers can reach DSH services. */
const runtime = { ctx: null }

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8') || '{}'
}

function statusOf(error) {
  if (error?.name === 'GateBlocked') return 409
  if (error?.name === 'AgentError') return 400
  if (typeof error?.status === 'number' && error.status >= 400) return error.status
  return 500
}

async function handleMailRoute(path, method, input) {
  const parts = path.split('/').filter(Boolean)
  if (parts[0] === 'mail') {
    if (parts[1] === 'account' && method === 'GET') {
      const account = db.getMailAccount()
      if (!account) return json({ configured: false })
      let hasPassword = false
      if (account.vault_entry_id) {
        const entry = db.getVaultEntry(account.vault_entry_id)
        if (entry) {
          const info = await vault.describeEntry(entry)
          hasPassword = Boolean(info.configured)
        }
      }
      return json({
        configured: true,
        host: account.host,
        port: account.port,
        secure: account.secure,
        user: account.user,
        from_name: account.from_name,
        default_to: account.default_to,
        cc: account.cc,
        hasPassword,
      })
    }
    if (parts[1] === 'account' && method === 'POST') {
      const host = String(input.host ?? '').trim()
      const user = String(input.user ?? '').trim()
      if (!host) return json({ error: '请填写 SMTP 服务器，例如 smtp.qq.com' }, 400)
      if (!user) return json({ error: '请填写邮箱账号' }, 400)

      // 授权码：新填了就写密码箱；没填就沿用已有条目
      let vaultEntryId = null
      const existing = db.getMailAccount()
      if (input.password) {
        if (!vault.available()) return json({ error: '密码箱不可用，无法保存授权码' }, 503)
        const entry = existing?.vault_entry_id
          ? { id: existing.vault_entry_id, ref: db.getVaultEntry(existing.vault_entry_id)?.ref }
          : vault.createEntry({ label: 'SMTP 发信授权码', kind: 'mail', purpose: '发送交接包给代理所' })
        await vault.put(entry.id, String(input.password))
        vaultEntryId = entry.id
      } else if (existing?.vault_entry_id) {
        vaultEntryId = existing.vault_entry_id
      } else {
        return json({ error: '请填写邮箱授权码（QQ 邮箱是 16 位授权码，不是登录密码）' }, 400)
      }

      const account = db.saveMailAccount({
        host,
        port: Number(input.port) || 465,
        secure: input.secure !== false,
        user,
        from_name: input.from_name ?? '',
        default_to: input.default_to ?? '',
        cc: input.cc ?? '',
        vault_entry_id: vaultEntryId,
      })
      return json({ ok: true, account: { ...account, vault_entry_id: undefined } })
    }
    if (parts[1] === 'test' && method === 'POST') {
      const account = db.getMailAccount()
      if (!account) return json({ error: '还没有配置邮件账户' }, 400)
      if (!account.vault_entry_id) return json({ error: '账户缺少授权码' }, 400)
      const hit = await vault.resolveValue(account.vault_entry_id, { tool: 'mail.test', purpose: '测试 SMTP 登录' })
      if (!hit?.value) return json({ error: '密码箱里没有授权码' }, 400)
      try {
        const result = await smtp.verifyAccount({
          host: account.host, port: account.port, secure: account.secure !== false,
          user: account.user, pass: hit.value,
        })
        return json({ ok: true, ...result })
      } catch (error) {
        return json({ ok: false, error: String(error?.message ?? error) }, 200)
      }
    }
    if (parts[1] === 'send-test' && method === 'POST') {
      const account = db.getMailAccount()
      const to = String(input.to ?? account?.user ?? '').trim()
      if (!account) return json({ error: '还没有配置邮件账户' }, 400)
      if (!to) return json({ error: '请给出测试收件人' }, 400)
      const hit = account.vault_entry_id
        ? await vault.resolveValue(account.vault_entry_id, { tool: 'mail.test', purpose: '发送测试信' })
        : null
      if (!hit?.value) return json({ error: '密码箱里没有授权码' }, 400)
      try {
        await smtp.sendMail({
          host: account.host, port: account.port, secure: account.secure !== false,
          user: account.user, pass: hit.value, to,
          subject: '[专利智能体] 测试信',
          text: '如果你看到这封信，说明发信通道已经通了。\n\n—— 专利智能体插件',
        })
        return json({ ok: true, to })
      } catch (error) {
        return json({ ok: false, error: String(error?.message ?? error) }, 200)
      }
    }
    return json({ error: '未知邮件接口' }, 404)
  }
  return json({ error: `未知邮件接口 ${path}` }, 404)
}

/* ------------------------------------------------------------- providers */

/* ------------------------------------------------------------------ vault */

async function handleVaultRoute(path, method, input) {
  if (path === '/vault/status') {
    let credentials = null
    try { credentials = runtime.ctx?.get?.('credentials') ?? runtime.ctx?.credentials ?? null } catch { credentials = null }
    return json({
      available: vault.available(),
      hasContext: Boolean(runtime.ctx),
      credentialsService: Boolean(credentials),
      methods: credentials
        ? ['resolve', 'describe', 'set', 'unset'].filter(name => typeof credentials[name] === 'function')
        : [],
    })
  }
  if (path === '/vault') {
    if (method === 'GET') {
      const entries = await vault.listEntries()
      return json({ available: vault.available(), kinds: vault.KINDS, entries })
    }
    const entry = vault.createEntry({ label: input.label, kind: input.kind, purpose: input.purpose })
    if (input.value) await vault.put(entry.id, input.value)
    return json({ ok: true, entry, available: vault.available() })
  }
  if (path === '/vault/rotate') {
    const id = Number(input.id)
    if (!Number.isInteger(id)) return json({ error: '缺少条目 id' }, 400)
    await vault.put(id, input.value)
    return json({ ok: true, id })
  }
  if (path === '/vault/delete') {
    const id = Number(input.id)
    if (!Number.isInteger(id)) return json({ error: '缺少条目 id' }, 400)
    return json(await vault.remove(id))
  }
  if (path === '/vault/audit') {
    return json({ access: db.listVaultAccess(Number(input.limit) || 50) })
  }
  if (path === '/vault/migrate') {
    if (!vault.available()) return json({ error: '密码箱不可用：运行时未提供凭据服务' }, 503)
    const moved = []
    const state = await read()
    for (const provider of state.providers) {
      if (!provider.apiKey || provider.apiKeyRef) continue
      const entry = vault.createEntry({
        label: `模型 API · ${provider.name}`,
        kind: 'api',
        purpose: '模型调用',
      })
      await vault.put(entry.id, provider.apiKey)
      await update(draft => {
        const target = draft.providers.find(item => item.id === provider.id)
        if (!target) return
        target.apiKeyRef = entry.ref
        delete target.apiKey
      })
      moved.push({ providerId: provider.id, entryId: entry.id })
    }
    return json({ ok: true, moved })
  }
  return json({ error: `未知密码箱接口 ${path}` }, 404)
}



async function handleProviderRoute(path, input) {
  switch (path) {
    case '/providers': {
      const name = String(input.name ?? '').trim()
      const model = String(input.model ?? '').trim()
      const apiKey = String(input.apiKey ?? '').trim()
      if (!name) return json({ error: '请填写名称' }, 400)
      if (!model) return json({ error: '请填写模型名，例如 deepseek-chat' }, 400)
      if (!apiKey) return json({ error: '请填写 API Key' }, 400)
      let baseURL
      try {
        baseURL = normalizeBaseURL(input.baseURL)
      } catch (error) {
        return json({ error: error.message }, 400)
      }
      const provider = {
        id: newId('prov'), name, baseURL, model,
        createdAt: new Date().toISOString(), lastTest: null,
      }
      // Keep the secret out of config.json whenever the credential service exists.
      if (vault.available()) {
        const entry = vault.createEntry({ label: `模型 API · ${name}`, kind: 'api', purpose: '模型调用' })
        await vault.put(entry.id, apiKey)
        provider.apiKeyRef = entry.ref
      } else {
        provider.apiKey = apiKey
      }
      await update(state => {
        state.providers.push(provider)
        state.activeProviderId = provider.id
      })
      return json({ provider: publicProvider(provider) })
    }
    case '/providers/activate': {
      const id = String(input.id ?? '')
      await update(state => {
        if (!state.providers.some(item => item.id === id)) throw new Error('模型 API 不存在')
        state.activeProviderId = id
      })
      return json({ ok: true })
    }
    case '/providers/delete': {
      const id = String(input.id ?? '')
      await update(state => {
        state.providers = state.providers.filter(item => item.id !== id)
        if (state.activeProviderId === id) state.activeProviderId = state.providers[0]?.id ?? null
      })
      return json({ ok: true })
    }
    case '/providers/test': {
      const state = await read()
      const provider = state.providers.find(item => item.id === String(input.id ?? ''))
      if (!provider) return json({ error: '模型 API 不存在' }, 404)
      try {
        const result = await probeProvider(provider, await vault.providerKey(provider))
        await update(draft => {
          const target = draft.providers.find(item => item.id === provider.id)
          if (target) target.lastTest = { at: new Date().toISOString(), ...result }
        })
        return json(result)
      } catch (error) {
        return json({ ok: false, error: error.message }, 200)
      }
    }
    case '/orchestrator': {
      const mode = String(input.mode ?? '')
      if (!['native', 'dsh'].includes(mode)) return json({ error: 'mode 只能是 native 或 dsh' }, 400)
      if (mode === 'dsh' && !dshAvailable(runtime.ctx)) {
        return json({ error: '当前运行时未提供 agents / sessionController，不能切到 DSH 编排' }, 503)
      }
      await update(state => { state.orchestrator = mode })
      return json({ ok: true, orchestrator: mode })
    }
    case '/stages': {
      const state = await read()
      return json({
        defaults: agents.STAGE_DEFAULTS,
        labels: agents.STAGE_LABELS,
        overrides: state.stageModels ?? {},
        activeProviderId: state.activeProviderId,
      })
    }
    case '/stages/save': {
      const stage = String(input.stage ?? '')
      if (!agents.STAGE_DEFAULTS[stage]) return json({ error: '未知环节' }, 400)
      await update(state => {
        state.stageModels = state.stageModels ?? {}
        const next = { ...(state.stageModels[stage] ?? {}) }
        if (input.providerId !== undefined) next.providerId = String(input.providerId)
        if (input.model !== undefined) next.model = String(input.model)
        if (input.maxTokens !== undefined) next.maxTokens = Number(input.maxTokens) || undefined
        if (input.temperature !== undefined) next.temperature = Number(input.temperature)
        for (const key of Object.keys(next)) if (next[key] === undefined || next[key] === '') delete next[key]
        state.stageModels[stage] = next
      })
      return json({ ok: true })
    }
    default:
      return json({ error: `未知接口 ${path}` }, 404)
  }
}

/* ---------------------------------------------------------------- kernel */

async function metaPayload() {
  const state = await read()
  const provider = state.providers.find(item => item.id === state.activeProviderId) ?? null
  return {
    states: db.STATES,
    gates: db.GATE_LABELS,
    state_gates: db.STATE_GATES,
    agents: agents.AGENTS,
    model: provider?.model ?? (agents.hostLlmAvailable() ? 'host' : ''),
    // 明文 Key、密码箱引用、或已绑定的 DSH 宿主模型，任一即可
    llm_ready: Boolean(provider?.apiKey || provider?.apiKeyRef) || agents.hostLlmAvailable(),
    stages: agents.STAGE_DEFAULTS,
    stage_labels: agents.STAGE_LABELS,
    sandbox: {
      external_model: true,
      sanitization: true,
      note: '核心撰写环节调用外部模型，调用前执行脱敏；涉密方案请改用私有化端点。',
    },
  }
}

async function kernelStatus() {
  const meta = await metaPayload()
  return {
    connected: true,
    mode: 'native',
    baseURL: 'in-process',
    kernelDir: '',
    health: { status: 'ok', llm_ready: meta.llm_ready, model: meta.model, db: db.dbPath() },
    meta,
    log: [],
  }
}

/** 正在运行的编排：run_id → { caseId, cancelled } */
const orchestrationRuns = new Map()

/** Streams orchestration events as SSE while the loop runs. */
async function orchestrateStream(input, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    'x-accel-buffering': 'no',
  })
  const send = event => {
    try { res.write(`data: ${JSON.stringify(event)}\n\n`) } catch { /* client gone */ }
  }
  let caseId = input.case_id ? Number(input.case_id) : null
  const runId = String(input.run_id ?? '') || `case-${caseId ?? 'new'}-${Date.now()}`
  const runToken = { caseId, cancelled: false }
  orchestrationRuns.set(runId, runToken)
  try {
    if (caseId && !db.getCase(caseId)) {
      send({ type: 'error', case_id: caseId, message: `案件 #${caseId} 不存在（可能已被删除），请刷新案件下拉后重试` })
      res.end()
      return
    }
    if (!caseId) {
      const rawTitle = String(input.case_title || input.goal || '').trim()
      const title = await caseTitleFrom(rawTitle)
      caseId = db.createCase(title, '', '', rawTitle)
    }
    // 用户那句话本身就是素材：新案先把原话落库，否则下游会报"素材池为空"
    if (!db.listFragments(caseId).length && String(input.goal ?? '').trim()) {
      try {
        db.addFragment(caseId, '想法原文', String(input.goal).trim())
      } catch (error) {
        send({ type: 'stage', label: `写入想法原文失败：${error?.message ?? error}` })
      }
    }
    const result = await orchestrator.run(caseId, String(input.goal ?? ''), {
      onEvent: send,
      shouldStop: () => runToken.cancelled,
    })
    send({ type: 'done', case_id: caseId, reply: result.reply, turns: result.turns, landing: result.landing, cancelled: Boolean(result.cancelled) })
  } catch (error) {
    send({ type: 'error', case_id: caseId, message: `${error?.name ?? 'Error'}: ${String(error?.message ?? error).slice(0, 200)}` })
  } finally {
    orchestrationRuns.delete(runId)
  }
  res.end()
}


/** SSE bridge for the DSH-agent orchestration path (experimental, opt-in). */
async function orchestrateDshStream(input, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    'x-accel-buffering': 'no',
  })
  const send = event => {
    try { res.write(`data: ${JSON.stringify(event)}\n\n`) } catch { /* client gone */ }
  }
  let caseId = input.case_id ? Number(input.case_id) : null
  try {
    if (caseId && !db.getCase(caseId)) {
      send({ type: 'error', case_id: caseId, message: `案件 #${caseId} 不存在（可能已被删除），请刷新案件下拉后重试` })
      res.end()
      return
    }
    if (!caseId) {
      const rawTitle = String(input.case_title || input.goal || '').trim()
      const title = await caseTitleFrom(rawTitle)
      caseId = db.createCase(title, '', '', rawTitle)
    }
    // 用户那句话本身就是素材：新案先把原话落库，否则下游会报"素材池为空"
    if (!db.listFragments(caseId).length && String(input.goal ?? '').trim()) {
      try {
        db.addFragment(caseId, '想法原文', String(input.goal).trim())
      } catch { /* 交给后续工具报错 */ }
    }
    if (!dshAvailable(runtime.ctx)) {
      send({ type: 'error', case_id: caseId, message: '当前运行时未提供 agents / sessionController，DSH 编排不可用' })
    } else {
      const result = await runViaDsh(runtime.ctx, caseId, String(input.goal ?? ''), { onEvent: send })
      send({ type: 'done', case_id: caseId, reply: result.reply, turns: result.turns, landing: result.landing, session_id: result.sessionId })
    }
  } catch (error) {
    const message = `${error?.name ?? 'Error'}: ${String(error?.message ?? error).slice(0, 240)}`
    try { db.addCaseMessage(caseId, 'error', message, {}) } catch { /* ignore */ }
    send({ type: 'error', case_id: caseId, message })
  }
  res.end()
}

/** Native replacement for the Python kernel's REST surface. */
async function nativeKernel(path, method, input, req, res) {
  const parts = path.split('/').filter(Boolean)
  if (!parts.length) return json({ error: '未知接口' }, 404)

  if (parts[0] === 'bulk') {
    if (parts[1] === 'stats') return json(bulk.stats())
    if (parts[1] === 'search') return json(bulk.search(String(input.q ?? ''), { limit: Number(input.limit) || 30 }))
    if (parts[1] === 'import' && method === 'POST') {
      return json(await bulk.importPath(String(input.path ?? ''), { limit: Number(input.limit) || 0 }))
    }
    if (parts[1] === 'attach' && method === 'POST') {
      return json(bulk.attach(Number(input.case_id), input.pub_nos ?? [], { query: input.query ?? '' }))
    }
    return json({ error: '未知接口' }, 404)
  }
  if (parts[0] === 'meta') return json(await metaPayload())
  if (parts[0] === 'orchestrate' && parts[1] === 'stream') {
    // 面板默认使用内嵌 agent（与 DSH 同一套循环）；native 仍可显式指定。
    const state = await read()
    let mode = String(input.mode ?? state.orchestrator ?? 'native')
    // 没配模型 API 时，内嵌循环没有 provider 可用（能力层已跟随 DSH 模型）；
    // 编排本身要 tools，必须交给 DSH 的 agent 循环，不能走 null provider。
    mode = chooseOrchestrator(mode, state.providers, dshAvailable(runtime.ctx))
    if (mode === 'dsh' && dshAvailable(runtime.ctx)) {
      await orchestrateDshStream(input, res)
    } else {
      await orchestrateStream(input, res)
    }
    return null
  }
  // 连通性探针：用当前配置（自定义接口或 DSH 模型）做一次最小补全，返回结果或原始错误
  if (parts[0] === 'llm' && parts[1] === 'probe') {
    let transport = 'unknown'
    try {
      transport = (await agents.resolveStage('capture')).transport
    } catch (error) {
      return json({ ok: false, transport, error: `配置阶段失败：${error.message}` }, 200)
    }
    try {
      const out = await agents.callLlm(
        '你是连通性测试助手。只输出一个 JSON 对象。',
        '只输出 {"ok":true,"note":"一句中文"}',
        { stage: 'capture', maxTokens: 200 },
      )
      return json({ ok: true, transport, parsed: out.parsed, meta: out.meta }, 200)
    } catch (error) {
      return json({ ok: false, transport, error: `${error?.name ?? 'Error'}: ${error?.message ?? error}` }, 200)
    }
  }
  if (parts[0] === 'orchestrate' && parts[1] === 'cancel') {
    const runId = String(input.run_id ?? '')
    const caseId = Number(input.case_id) || 0
    let hit = runId ? orchestrationRuns.get(runId) : null
    if (!hit && caseId) {
      for (const token of orchestrationRuns.values()) {
        if (token.caseId === caseId) { hit = token; break }
      }
    }
    if (hit) hit.cancelled = true
    return json({ ok: true, cancelled: Boolean(hit), running: orchestrationRuns.size })
  }
  if (parts[0] === 'orchestrate' && parts[1] === 'dsh') {
    await orchestrateDshStream(input, res)
    return null
  }
  if (parts[0] === 'agencies') {
    if (method === 'GET') return json({ agencies: handoff.loadAgencies() })
    handoff.registerAgency({
      name: input.name, agent: input.agent,
      specialties: input.specialties ?? [], load: input.load, email: input.email,
    })
    return json({ ok: true, agencies: handoff.loadAgencies() })
  }
  if (parts[0] === 'scan-roots') {
    if (method === 'GET') return json({ roots: ambient.loadRoots(), note: '只有显式授权的目录才会被扫描；未登记则 Ambient 不工作' })
    if (method === 'DELETE') return json({ ok: true, roots: ambient.removeRoot(input.path) })
    return json({ ok: true, roots: ambient.addRoot(input.path) })
  }
  if (parts[0] === 'ideas') {
    if (method === 'GET' && parts.length === 1) {
      return json({ ideas: db.listIdeas(input.status ?? null), mute: ambient.isMuted(), noise_rate: db.ideaNoiseRate(50) })
    }
    if (method === 'POST' && parts[1] === 'scan') {
      return json({ ...ambient.scan(), ...ambient.generateIdeas(input.max_new) })
    }
    const triageMatch = parts[1] === 'scan' ? null : String(parts[1] ?? '').match(/^(\d+)$/)
    if (method === 'POST' && triageMatch && parts[2] === 'triage') {
      return json(db.triageIdea(Number(triageMatch[1]), String(input.verdict ?? ''), input.note ?? ''))
    }
    if (method === 'POST' && triageMatch && parts[2] === 'adopt') {
      const idea = db.getIdea(Number(triageMatch[1]))
      if (!idea) return json({ detail: 'Idea 不存在' }, 404)
      const caseId = db.createCase(input.title || idea.title, input.tech_domain ?? '', input.inventors ?? '')
      db.linkIdeaToCase(idea.id, caseId)
      db.triageIdea(idea.id, 'ADOPTED', '立项为案件')
      return json({ ok: true, case_id: caseId, risk_check_required: true })
    }
    return json({ error: '未知 Idea 接口' }, 404)
  }
  if (parts[0] === 'blind-spots') {
    const spots = ambient.blindSpots()
    return json({ blind_spots: spots, count: spots.length })
  }
  if (parts[0] === 'disclosures') {
    return json({ disclosures: db.listDisclosures() })
  }
  // 来信：外层 /inbox、/mail/fetch 与内核层 /kernel/api/inbox 必须是同一份数据，
  // 否则会话内的「来信」卡会永远 404 而静默为空
  if (parts[0] === 'inbox' && parts.length === 1) {
    const unprocessedOnly = input.unprocessed === '1' || input.unprocessed === 1 || input.unprocessed === true
    return json({ messages: db.listInboxMessages({ unprocessedOnly, limit: Number(input.limit) || 20 }) })
  }
  if (parts[0] === 'mail' && parts[1] === 'fetch' && method === 'POST') {
    const cfg = await imapConfig()
    if (!cfg) return json({ error: '还没有配置 IMAP（宿主 → 邮箱 → IMAP）' }, 400)
    return json({ ok: true, ...(await pullInboxOnce(cfg, 'manual')) })
  }
  if (parts[0] !== 'cases') return json({ error: `未知接口 ${path}` }, 404)

  if (parts.length === 1) {
    if (method === 'GET') {
      const includeArchived = input.include_archived === true || input.include_archived === '1' || input.include_archived === 1
      return json({ cases: db.listCases({ includeArchived }) })
    }
    const rawTitle = String(input.title ?? '').trim()
    if (!rawTitle) return json({ error: '标题不能为空' }, 400)
    const title = input.short_title === false ? rawTitle : await caseTitleFrom(rawTitle)
    const id = db.createCase(title, input.tech_domain ?? '', input.inventors ?? '', rawTitle)
    return json({
      id,
      case: db.getCase(id),
      risk_check_required: true,
      risk_warning: '新建案件必须完成公开风险检查：是否已投稿/发布产品/开源/参展。这是唯一错过就永久损失的项目。',
    })
  }

  const caseId = Number(parts[1])
  if (!Number.isInteger(caseId) || !db.getCase(caseId)) return json({ detail: 'Case 不存在' }, 404)
  const rest = parts.slice(2).join('/')

  switch (rest) {
    case '': {
      if (method === 'DELETE') {
        if (input.confirm !== true) return json({ error: '删除案件需要确认：请求体带 {"confirm": true}' }, 400)
        const result = db.deleteCase(caseId)
        return json(result, result.deleted ? 200 : 404)
      }
      return json(db.caseSummary(caseId))
    }
    case 'title': {
      if (method !== 'POST') return json({ error: '重写标题需要 POST' }, 405)
      const item = db.getCase(caseId)
      if (!item) return json({ error: '案件不存在' }, 404)
      const source = String(input.raw ?? item.raw_title ?? '').trim() || String(item.title ?? '')
      const next = await caseTitleFrom(source)
      db.setCaseTitle(caseId, next)
      return json({ ok: true, title: next, raw_title: source, case: db.getCase(caseId) })
    }
    case 'archive': {
      if (method !== 'POST') return json({ error: '归档需要 POST' }, 405)
      const result = db.setCaseArchived(caseId, true)
      return json({ ...result, message: '已归档；可在案件看板恢复' }, result.ok ? 200 : 404)
    }
    case 'unarchive': {
      if (method !== 'POST') return json({ error: '恢复归档需要 POST' }, 405)
      const result = db.setCaseArchived(caseId, false)
      return json({ ...result, message: '已从归档恢复' }, result.ok ? 200 : 404)
    }
    case 'artifacts/versions':
      return json({ kind: String(input.kind ?? ''), versions: diff.listVersions(caseId, String(input.kind ?? '')) })
    case 'artifacts/diff': {
      const kind = String(input.kind ?? 'disclosure')
      const result = diff.diffVersions(
        caseId, kind,
        input.from === undefined ? null : Number(input.from),
        input.to === undefined ? null : Number(input.to),
      )
      return json(result, result.ok ? 200 : 400)
    }
    case 'artifacts/prune': {
      const result = db.pruneArtifacts(caseId, input.kind ? String(input.kind) : null, input.keep ?? 3)
      return json({ ok: true, ...result, artifacts: db.listArtifacts(caseId) })
    }
    case 'artifacts': {
      if (method === 'GET' && input.kind) return json({ artifact: db.getArtifact(caseId, String(input.kind), input.version) })
      if (method === 'POST') {
        const kind = String(input.kind ?? '').trim()
        if (!kind) return json({ error: '缺少产物类型' }, 400)
        if (!input.content || typeof input.content !== 'object') return json({ error: '缺少产物内容' }, 400)
        db.saveArtifact(caseId, kind, input.content, [], true)
        return json({ ok: true, artifact: db.getArtifact(caseId, kind) })
      }
      return json({ artifacts: db.listArtifacts(caseId) })
    }
    case 'transition':
      return json({ ok: true, ...db.transition(caseId, String(input.state ?? '')), case: db.getCase(caseId) })
    case 'gates':
      if (method === 'GET') return json({ gates: db.gateStatus(caseId) })
      db.decideGate(caseId, String(input.gate ?? ''), String(input.decision ?? ''), input.note ?? '', input.decided_by ?? '用户')
      return json({ ok: true, gates: db.gateStatus(caseId) })
    case 'fragments': {
      if (method === 'GET') return json({ fragments: db.listFragments(caseId) })
      const id = db.addFragment(caseId, String(input.source ?? '手动录入'), String(input.text ?? ''))
      return json({ id, fragments: db.listFragments(caseId) })
    }
    case 'risk': {
      db.saveDisclosureCheck(caseId, input)
      const record = db.getDisclosureCheck(caseId)
      const flagged = Boolean(record && (record.paper || record.product || record.opensource || record.exhibition))
      return json({
        ok: true,
        risk_flagged: flagged,
        warning: flagged ? '已公开：新颖性可能丧失，宽限期条件严格，须立即由 IPR 判断' : null,
        record,
      })
    }
    case 'agents': {
      const agentId = String(input.agent ?? '')
      const result = await agents.runAgent(caseId, agentId, input.payload ?? {})
      return json({ ok: true, agent: agentId, result })
    }
    case 'handoff/check':
      return json(handoff.checkComponents(caseId))
    case 'revisions': {
      const plan = db.getArtifact(caseId, 'revision_plan')
      return json({ plan: plan?.content ?? null, decisions: db.listRevisionDecisions(caseId) })
    }
    case 'revisions/decide': {
      db.decideRevision(caseId, String(input.item_id ?? ''), String(input.decision ?? ''), input.note ?? '')
      return json({ ok: true, decisions: db.listRevisionDecisions(caseId) })
    }
    case 'revisions/build': {
      const plan = db.getArtifact(caseId, 'revision_plan')?.content
      if (!plan || !Array.isArray(plan.items) || !plan.items.length) {
        return json({ error: '还没有修改意见：先让 Agent 提一次意见' }, 400)
      }
      const decisions = new Map(db.listRevisionDecisions(caseId).map(row => [row.item_id, row.decision]))
      const wanted = Array.isArray(input.ids) && input.ids.length
        ? input.ids.map(String)
        : plan.items.filter(item => decisions.get(item.id) === 'ADOPTED').map(item => item.id)
      const items = plan.items.filter(item => wanted.includes(item.id))
      if (!items.length) return json({ error: '没有选中要采纳的意见' }, 400)
      const lines = items.map((item, index) => {
        const target = item.target ? `（改：${item.target}）` : ''
        const why = item.why ? `\n   依据：${item.why}` : ''
        return `${index + 1}. [${item.severity}] ${item.title}${target}\n   建议：${item.suggestion}${why}`
      })
      const goal = `按以下修改意见更新案件 #${caseId}，逐条落实并保存新的产物版本；无法落实的说明原因，不要编造：\n\n${lines.join('\n')}`
      return json({ ok: true, goal, items: items.map(item => item.id) })
    }
    case 'drawings': {
      if (method !== 'POST') return json({ error: '上传附图需要 POST' }, 405)
      const files = Array.isArray(input.files) ? input.files.slice(0, 10) : []
      if (!files.length) return json({ error: '没有收到文件' }, 400)
      const dir = nodePath.join(nodePath.dirname(db.dbPath()), 'cases', String(caseId), 'drawings')
      fs.mkdirSync(dir, { recursive: true })
      const saved = []
      for (const file of files) {
        const raw = String(file.data ?? '').replace(/^data:[^;]+;base64,/, '')
        const buffer = Buffer.from(raw, 'base64')
        if (!buffer.length || buffer.length > 8 * 1024 * 1024) continue
        const safe = String(file.name ?? 'figure.png').replace(/[^\w.-]+/g, '_').slice(0, 80)
        const target = nodePath.join(dir, safe)
        fs.writeFileSync(target, buffer)
        saved.push({ name: safe, mime: String(file.mime ?? 'image/png'), size: buffer.length, path: target })
      }
      if (!saved.length) return json({ error: '文件为空或超过 8MB' }, 400)
      db.saveArtifact(caseId, 'drawings', { files: saved, uploaded_at: db.now() })
      const disclosure = db.getArtifact(caseId, 'disclosure')
      if (disclosure) {
        const lines = saved.map((file, index) => `图 ${index + 1}：${file.name}`).join('；')
        const prev = String(disclosure.content?.drawings ?? '').trim()
        db.saveArtifact(caseId, 'disclosure', { ...disclosure.content, drawings: (prev ? prev + '；' : '') + lines })
      }
      return json({ ok: true, saved: saved.map(item => ({ name: item.name, size: item.size })), count: saved.length })
    }
    case 'export/disclosure.docx': {
      const disclosure = db.getArtifact(caseId, 'disclosure')
      if (!disclosure) return json({ error: '还没有交底书：先生成交底书草案' }, 404)
      const item = db.getCase(caseId)
      const buffer = disclosureDocx({
        title: `技术交底书 · ${item?.title ?? ''}`,
        version: disclosure.version,
        classification: '秘密',
        content: disclosure.content,
      })
      return new Response(buffer, {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'content-disposition': `attachment; filename="disclosure-${caseId}-v${disclosure.version}.docx"`,
        },
      })
    }
    case 'export/search-report.docx': {
      const report = db.getArtifact(caseId, 'research_report')
      if (!report) return json({ error: '还没有检索报告：先在检索卡片生成' }, 404)
      const item = db.getCase(caseId)
      const buffer = searchReportDocx({
        title: `检索报告 · ${item?.title ?? ''}`,
        version: report.version,
        classification: '秘密',
        content: report.content,
      })
      return new Response(buffer, {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'content-disposition': `attachment; filename="search-report-${caseId}-v${report.version}.docx"`,
        },
      })
    }
    case 'search/sources':
      return json({ sources: priorart.listSources(), note: 'manual 为兜底导入；已注册的 API 数据源需先在检索卡片里配置凭据' })
    case 'search/hits':
      return json({ hits: db.listSearchHits(caseId), count: db.countSearchHits(caseId) })
    case 'search/source': {
      if (method === 'GET') {
        const state = await read()
        const cfg = state.sources?.epoOps ?? {}
        return json({
          name: 'epo-ops',
          configured: Boolean(cfg.key && cfg.secretRef),
          key: cfg.key ? `${String(cfg.key).slice(0, 4)}…${String(cfg.key).slice(-4)}` : '',
          hasSecret: Boolean(cfg.secretRef),
          limit: cfg.limit ?? 25,
        })
      }
      const key = String(input.key ?? '').trim()
      if (!key) return json({ error: '请填写 Consumer Key' }, 400)
      let secretRef = Number(input.secretRef ?? 0) || 0
      if (input.secret) {
        if (!vault.available()) return json({ error: '密码箱不可用，无法保存 Secret' }, 503)
        const label = 'EPO OPS Secret'
        const existing = secretRef
          ? db.getVaultEntry(secretRef)
          : db.listVaultEntries().find(entry => entry.label === label)
        const entry = existing ?? vault.createEntry({ label, kind: 'api', purpose: 'EPO OPS 检索' })
        await vault.put(entry.id, String(input.secret))
        secretRef = entry.id
      }
      if (!secretRef) return json({ error: '请填写 Consumer Secret' }, 400)
      await saveSource('epoOps', { key, secretRef, limit: Number(input.limit) || 25 })
      return json({ ok: true, configured: true })
    }
    case 'search/run':
      return json(await agents.runSearch(caseId, input))
    case 'search/auto':
      return json(await agents.autoSearch(caseId, input))
    case 'search/import':
      return json(agents.importSearchResults(caseId, String(input.text ?? ''), String(input.source ?? 'manual')))
    case 'search/report':
      return json(await agents.buildResearchReport(caseId))
    case 'deadlines':
      if (method === 'POST') {
        const due = String(input.due_date ?? '').trim()
        if (!/^\d{4}-\d{2}-\d{2}/.test(due)) return json({ error: '请给出到期日（YYYY-MM-DD）' }, 400)
        return json({ ok: true, deadline: db.addDeadline(caseId, { ...input, due_date: due }) })
      }
      return json({ deadlines: db.listDeadlines(caseId).map(row => ({ ...row, days_left: db.daysLeft(row) })) })
    case 'deadlines/complete':
      return json({ ok: true, deadline: db.completeDeadline(Number(input.id)) })
    case 'response/draft':
      return json(await agents.draftResponse(caseId))
    case 'response':
      return json({ plan: db.getArtifact(caseId, 'response_draft')?.content ?? null })
    case 'feedback': {
      const artifact = db.getArtifact(caseId, 'attorney_feedback')
      return json({ plan: artifact?.content ?? null, decisions: db.listRevisionDecisions(caseId) })
    }
    case 'feedback/ingest': {
      const text = String(input.text ?? '').trim()
      if (!text) return json({ error: '请粘贴律师意见，或上传 .docx' }, 400)
      return json(await agents.ingestAttorneyFeedback(caseId, text))
    }
    case 'feedback/upload': {
      const base64 = String(input.base64 ?? '').replace(/^data:[^;]+;base64,/, '')
      if (!base64) return json({ error: '缺少文件内容' }, 400)
      let text = ''
      try {
        text = docxText(Buffer.from(base64, 'base64'))
      } catch (error) {
        return json({ error: `读取 .docx 失败：${error?.message ?? error}` }, 400)
      }
      if (!text.trim()) return json({ error: '.docx 里没有可读文本' }, 400)
      return json({ ...(await agents.ingestAttorneyFeedback(caseId, text)), filename: input.filename ?? '' })
    }
    case 'feedback/build': {
      const artifact = db.getArtifact(caseId, 'attorney_feedback')?.content
      if (!artifact || !Array.isArray(artifact.items) || !artifact.items.length) {
        return json({ error: '还没有律师意见：先导入意见原文' }, 400)
      }
      const decisions = new Map(db.listRevisionDecisions(caseId).map(row => [row.item_id, row.decision]))
      const wanted = Array.isArray(input.ids) && input.ids.length
        ? input.ids.map(String)
        : artifact.items.filter(item => decisions.get(item.id) === 'ADOPTED').map(item => item.id)
      const items = artifact.items.filter(item => wanted.includes(item.id))
      if (!items.length) return json({ error: '没有选中要采纳的意见' }, 400)
      const lines = items.map((item, index) => {
        const quote = item.source_quote ? `\n   代理人原话：${item.source_quote}` : ''
        return `${index + 1}. [${item.severity}] ${item.title}（改：${item.target || '未指定'}）\n   要求：${item.suggestion}${quote}`
      })
      const goal = `按代理人的意见修改案件 #${caseId}，逐条落实并保存新的产物版本；无法落实的说明原因，不要编造：\n\n${lines.join('\n')}`
      return json({ ok: true, goal, items: items.map(item => item.id) })
    }
    case 'export/response.docx': {
      const plan = db.getArtifact(caseId, 'response_draft')
      if (!plan) return json({ error: '还没有答复意见书：先生成草案' }, 404)
      const item = db.getCase(caseId)
      const buffer = responseDocx({
        title: item?.title ?? '',
        caseNo: String(caseId),
        version: plan.version,
        content: plan.content,
      })
      return new Response(buffer, {
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'content-disposition': `attachment; filename="response-${caseId}-v${plan.version}.docx"`,
        },
      })
    }
    case 'plan':
      return json({ plan: db.getArtifact(caseId, 'plan')?.content ?? null })
    case 'client-error': {
      const message = String(input.message ?? '').slice(0, 500)
      const stack = String(input.stack ?? '').slice(0, 2000)
      logRouteError(`client:${String(input.where ?? 'unknown')}`, 'CLIENT', { name: 'ClientError', message, stack })
      return json({ ok: true })
    }
    case 'messages':
      if (method === 'DELETE') {
        db.clearCaseMessages(caseId)
        return json({ ok: true, messages: [] })
      }
      return json({ messages: db.listCaseMessages(caseId) })
    case 'traceability':
      if (method === 'GET') {
        const stored = db.getArtifact(caseId, 'tree_anchors')
        return json(stored?.content ?? null)
      }
      return json(review.auditTreeAnchors(caseId))
    case 'traceability/review':
      return json(await review.reviewGaps(caseId))
    case 'diff-agency':
      return json(await review.diffAgencyDraft(caseId, String(input.draft ?? '')))
    case 'amendments':
      if (method === 'GET') return json({ amendments: db.listAmendments(caseId) })
      return json(review.recordAmendment(caseId, input.claim_no, input.after_text, input.reason, input.before_text ?? '', input.source_para ?? ''))
    case 'clarifications':
      if (method === 'GET') return json({ clarifications: db.listClarifications(caseId) })
      return json(review.answerClarification(caseId, String(input.question ?? '')))
    case 'dedup': {
      const text = String(input.text ?? '').trim()
        || db.listFragments(caseId).map(item => item.text).join('\n')
      return json({
        hits: vectorstore.dedup(text, Number(input.top_k) || 10, input.threshold === undefined ? 0.15 : Number(input.threshold)),
        note: '本地 TF-IDF 查重；标注集不足时只作候选，不作自动判定',
      })
    }
    case 'handoff':
      if (method === 'GET') return json({ package: db.getHandoff(caseId, input.version ?? null) })
      return json(handoff.assemble(caseId, input.questions ?? null, input.classification ?? '秘密', input.lock_previous !== false, {
        allowMissingDrawings: input.allow_missing_drawings === true,
        allowMissingQuestions: input.allow_missing_questions === true,
      }))
    default: {
      const inboxMatch = rest.match(/^inbox\/(\d+)\/ingest$/)
      if (inboxMatch) {
        const id = Number(inboxMatch[1])
        const row = db.getInboxMessage(id)
        if (!row) return json({ error: '消息不存在' }, 404)
        const cfg = await imapConfig()
        let body = row.body || ''
        let attachments = []
        let fetchNote = ''
        if (cfg) {
          const fetched = await imap.fetchRawMessage({ ...cfg, uid: row.uid })
          if (fetched.ok) {
            const parsed = mime.parseMail(fetched.raw)
            if (!body) body = parsed.text
            attachments = extractAttachments(fetched.raw)
          } else {
            fetchNote = fetched.error
          }
        }
        const packed = buildIngestText({ body, attachments })
        if (!packed.text) {
          return json({ error: fetchNote || '这封邮件没有可用正文或可读附件' }, 400)
        }
        const result = await agents.ingestAttorneyFeedback(caseId, packed.text)
        db.markInboxProcessed(id, { caseId })
        return json({
          ok: true,
          result,
          attachments: { used: packed.used, skipped: packed.skipped },
          note: fetchNote || undefined,
        })
      }
      const refMatch = rest.match(/^refs\/(.+)$/)
      if (refMatch) {
        const ref = db.resolveRef(caseId, decodeURIComponent(refMatch[1]))
        if (!ref) return json({ detail: '引用不存在——这可能是一次幻觉引用，已被系统拦截' }, 404)
        return json(ref)
      }
      const routeMatch = rest.match(/^handoff\/(\d+)\/route$/)
      if (routeMatch) {
        return json(handoff.route(caseId, Number(routeMatch[1]), input.tech_domain ?? null, input.classification ?? '秘密'))
      }
      const sendMatch = rest.match(/^handoff\/(\d+)\/send$/)
      if (sendMatch) {
        const sent = await handoff.send(caseId, Number(sendMatch[1]), input.route_id ?? null, input)
        // 真正发出去之后，案件进入「已交代理所」；状态机不允许时静默跳过（例如已推进过）
        let advanced = null
        try {
          // 只有真正投递成功（SENT）才推进；DRAFT 是"没账户/没授权码"的草稿，不算发给代理所
          if (sent?.ok && sent.mode === 'SENT') {
            const moved = db.transition(caseId, 'AGENCY')
            advanced = moved?.to ?? null
          }
        } catch { advanced = null }
        return json({ ...sent, advanced_to: advanced })
      }
      return json({ error: `未知接口 ${rest}` }, 404)
    }
  }
}

/* ------------------------------------------------------------------ main */


/** 把路由异常写进 ~/.dsh/patent-agent/error.log（超过 200KB 截断），便于用户回传现场。 */
function logRouteError(url, method, error) {
  try {
    const target = path.join(path.dirname(db.dbPath()), 'error.log')
    const line = `${new Date().toISOString()} ${method} ${url} :: ${error?.name ?? 'Error'}: ${error?.message ?? error}\n${String(error?.stack ?? '').split('\n').slice(0, 6).join('\n')}\n\n`
    let existing = ''
    try { existing = fs.readFileSync(target, 'utf8') } catch { existing = '' }
    const next = (existing + line).slice(-200_000)
    fs.writeFileSync(target, next, 'utf8')
  } catch { /* 日志失败不能影响响应 */ }
}


/** 读取 IMAP 配置并从密码箱解析授权码 */
let inboxWatcher = null
const inboxStreams = new Set()

/** 把来信事件推给所有已连接的 SSE 客户端 */
function broadcastInbox(event) {
  const payload = 'data: ' + JSON.stringify(event) + '\n\n'
  for (const res of inboxStreams) {
    try { res.write(payload) } catch { inboxStreams.delete(res) }
  }
}

/**
 * 新案标题：让模型把"我想……"压成一条短标题，失败退回确定性兜底。
 * 原话另存 cases.raw_title，不丢用户原话。
 */
async function caseTitleFrom(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return '未命名案件'
  return title.summarizeTitle(text, {
    call: async (system, user) => {
      const { parsed } = await agents.callLlm(system, user, { stage: 'capture', maxTokens: 1000, temperature: 0.2 })
      return parsed?.title
    },
  })
}

/**
 * 一封来信属于谁：线程（最强）> 白名单发件人。都不命中就丢弃。
 * 规则本身在 lib/mail-triage.js（可单测），这里只做编排。
 */
async function pullInboxOnce(cfg, source) {
  const allowlist = db.listAllowlist()
  const threads = db.listThreads(50)
  if (!allowlist.length && !threads.length) {
    return {
      added: 0, scanned: 0, ignored: 0, source,
      note: '还没有可追踪的对象：给代理所发过一次信，或手动加一个发件人白名单',
    }
  }
  const result = await imap.fetchFrom({
    ...cfg,
    patterns: allowlist.map(row => row.pattern),
    messageIds: threads.map(row => row.message_id),
    sinceDays: 90,
    limit: 40,
  })
  if (!result.ok) throw new Error(result.error)
  const fresh = result.items.filter(item => !db.hasInboxMessage(cfg.user, item.uid))
  const { kept, ignored } = triage(fresh)
  let added = 0
  for (const item of kept) {
    const inserted = db.addInboxMessage(cfg.user, {
      uid: item.uid,
      from: item.from,
      subject: item.subject,
      date: item.date,
      caseId: item.caseId,
      reason: item.reason,
    })
    if (inserted.added) added += 1
  }
  if (added) broadcastInbox({ type: 'new', added, source })
  return { added, scanned: fresh.length, ignored, source }
}

/** 有配置就启动 IDLE；配置变了先停旧的 */
async function ensureInboxWatcher() {
  if (inboxWatcher) { try { inboxWatcher.stop() } catch { /* ignore */ } inboxWatcher = null }
  const cfg = await imapConfig()
  if (!cfg) {
    broadcastInbox({ type: 'status', state: 'off' })
    return { state: 'off' }
  }
  inboxWatcher = startIdleWatcher(cfg, {
    onNew: source => pullInboxOnce(cfg, source),
    onState: state => broadcastInbox({ type: 'status', state }),
    onError: error => logRouteError('inbox-watcher', 'IDLE', error),
  })
  return { state: 'starting' }
}

async function imapConfig() {
  const state = await read()
  const cfg = state.sources?.imap ?? {}
  if (!cfg.host || !cfg.user || !cfg.secretRef) return null
  const hit = await vault.resolveValue(cfg.secretRef, { tool: 'imap.fetch', purpose: 'IMAP 收信' })
  if (!hit?.value) return null
  return { host: cfg.host, port: cfg.port ?? 993, user: cfg.user, pass: hit.value }
}

async function handleHttp(req, res) {
  let url
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1')
  } catch {
    res.writeHead(400)
    res.end('bad request')
    return
  }
  if (!url.pathname.startsWith(PREFIX)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('not found')
    return
  }
  const path = url.pathname.slice(PREFIX.length) || '/'
  let input = {}
  if (req.method === 'GET' || req.method === 'HEAD') {
    for (const [key, value] of url.searchParams.entries()) input[key] = value
  } else {
    const raw = await readBody(req)
    try {
      input = JSON.parse(raw)
    } catch {
      input = {}
    }
  }

  /** 顶层路由：返回即发送（nativeKernel 里的 case 是返回值由调用方发送，这里不同） */
  const reply = (body, status) => send(res, json(body, status))

  try {
    if (path === '/kernel/status') return await send(res, json(await kernelStatus()))
    if (path === '/kernel/restart') {
      db.close()
      db.open()
      return await send(res, json(await kernelStatus()))
    }
    if (path.startsWith('/kernel/api/')) {
      const answer = await nativeKernel(path.slice('/kernel/api'.length), req.method ?? 'GET', input, req, res)
      if (answer) await send(res, answer)
      return
    }
    if (path === '/state') {
      const state = await read()
      return await send(res, json({
        providers: state.providers.map(publicProvider),
        activeProviderId: state.activeProviderId,
        stageModels: state.stageModels ?? {},
        orchestrator: state.orchestrator ?? 'native',
        dshAgentAvailable: dshAvailable(runtime.ctx),
        kernel: { connected: true, mode: 'native', baseURL: 'in-process', error: null },
      }))
    }
    if (path === '/mail/imap') {
      const method = req.method ?? 'GET'
      if (method === 'GET') {
        const state = await read()
        const cfg = state.sources?.imap ?? {}
        return reply({
          configured: Boolean(cfg.host && cfg.user && cfg.secretRef),
          host: cfg.host ?? '',
          port: cfg.port ?? 993,
          user: cfg.user ? `${String(cfg.user).slice(0, 2)}…` : '',
          hasSecret: Boolean(cfg.secretRef),
        })
      }
      const host = String(input.host ?? '').trim()
      const user = String(input.user ?? '').trim()
      if (!host || !user) return reply({ error: '请填写 IMAP 服务器与账号' }, 400)
      let secretRef = Number(input.secretRef ?? 0) || 0
      if (input.secret) {
        if (!vault.available()) return reply({ error: '密码箱不可用，无法保存授权码' }, 503)
        const label = 'IMAP Secret'
        const existing = secretRef ? db.getVaultEntry(secretRef) : db.listVaultEntries().find(entry => entry.label === label)
        const entry = existing ?? vault.createEntry({ label, kind: 'api', purpose: 'IMAP 收信' })
        await vault.put(entry.id, String(input.secret))
        secretRef = entry.id
      }
      if (!secretRef) return reply({ error: '请填写 IMAP 授权码' }, 400)
      await saveSource('imap', { host, port: Number(input.port) || 993, user, secretRef })
      ensureInboxWatcher().catch(error => logRouteError('inbox-watcher', 'START', error))
      return reply({ ok: true, configured: true })
    }
    if (path === '/mail/imap/test') {
      const method = req.method ?? 'GET'
      const cfg = await imapConfig()
      if (!cfg) return reply({ error: '还没有配置 IMAP' }, 400)
      return reply(await imap.verify(cfg))
    }
    if (path === '/mail/fetch') {
      const method = req.method ?? 'GET'
      const cfg = await imapConfig()
      if (!cfg) return reply({ error: '还没有配置 IMAP（宿主 → 邮箱 → IMAP）' }, 400)
      const result = await pullInboxOnce(cfg, 'manual')
      return reply({ ok: true, ...result })
    }
    if (path === '/mail/allowlist') {
      const method = req.method ?? 'GET'
      if (method === 'GET') {
        return reply({
          patterns: db.listAllowlist(),
          threads: db.listThreads(20).map(row => ({
            message_id: row.message_id, case_id: row.case_id, to_addr: row.to_addr, created_at: row.created_at,
          })),
        })
      }
      if (method === 'DELETE') {
        db.removeAllowlist(input.pattern)
        return reply({ ok: true, patterns: db.listAllowlist() })
      }
      const pattern = String(input.pattern ?? '').trim()
      if (!pattern) return reply({ error: '请填写发件人地址或 @域名' }, 400)
      db.addAllowlist(pattern, { caseId: Number(input.case_id) || null, note: String(input.note ?? '手动添加') })
      return reply({ ok: true, patterns: db.listAllowlist() })
    }
    if (path === '/inbox/clear') {
      const removed = db.clearInboxMessages()
      return reply({ ok: true, removed })
    }
    if (path === '/inbox/status') {
      return reply({
        state: inboxWatcher?.state?.mode ?? 'off',
        connected: Boolean(inboxWatcher?.state?.connected),
        lastPushAt: inboxWatcher?.state?.lastPushAt ?? null,
        clients: inboxStreams.size,
      })
    }
    if (path === '/inbox/stream') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      })
      res.write('data: ' + JSON.stringify({ type: 'status', state: inboxWatcher?.state?.mode ?? 'off' }) + '\n\n')
      inboxStreams.add(res)
      const keepAlive = setInterval(() => {
        try { res.write(': ping\n\n') } catch { /* ignore */ }
      }, 25_000)
      req.on('close', () => {
        clearInterval(keepAlive)
        inboxStreams.delete(res)
      })
      return
    }

    if (path === '/inbox') {
      const method = req.method ?? 'GET'
      const rows = db.listInboxMessages({ unprocessedOnly: Boolean(input.unprocessed), limit: input.limit ?? 20 })
      return reply({ messages: rows })
    }
    if (path === '/mail' || path.startsWith('/mail/')) {
      return await send(res, await handleMailRoute(path, req.method ?? 'GET', input))
    }
    if (path === '/vault' || path.startsWith('/vault/')) {
      return await send(res, await handleVaultRoute(path, req.method ?? 'GET', input))
    }
    const providerAnswer = path.startsWith('/providers') || path.startsWith('/stages') || path === '/orchestrator'
      ? await handleProviderRoute(path, input)
      : null
    if (providerAnswer) return await send(res, providerAnswer)
    return await send(res, json({ error: `未知接口 ${path}` }, 404))
  } catch (error) {
    logRouteError(url?.pathname ?? req.url ?? '?', req.method ?? 'GET', error)
    const status = statusOf(error)
    const body = error?.name === 'GateBlocked'
      ? { detail: error.message, gate: error.gate, label: error.label }
      : { error: error?.message ?? String(error) }
    await send(res, json(body, status))
  }
}

async function send(res, response) {
  const raw = Buffer.from(await response.arrayBuffer())
  const isJson = String(response.headers.get('content-type') ?? '').includes('json')
  const buffer = isJson ? Buffer.from(vault.redact(raw.toString('utf8')), 'utf8') : raw
  const headers = {}
  response.headers.forEach((value, key) => { headers[key] = value })
  headers['content-length'] = String(buffer.length)
  res.writeHead(response.status, headers)
  res.end(buffer)
  return true
}

/* ------------------------------------------------------------------ tool */

const IDEA_TOOL = {
  name: 'patent_idea',
  description:
    'Create a patent case in the patent-agent kernel (single source of truth) from one sentence, or list existing cases.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['create', 'list'] },
      raw: { type: 'string', description: 'The idea in the inventor\'s own words. Required for create.' },
      title: { type: 'string', description: 'Optional short title.' },
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: { ok: { type: 'boolean' }, id: { type: 'string' }, text: { type: 'string' } },
      additionalProperties: true,
    },
    render(args, value) {
      const text = value && typeof value === 'object' && typeof value.text === 'string' ? value.text : JSON.stringify(value)
      return [{ type: 'text', text }]
    },
  },
  async execute(args) {
    const action = String(args?.action ?? '')
    if (action === 'create') {
      const raw = String(args?.raw ?? '').trim()
      if (!raw) throw new Error('create 需要 raw：用一句话描述这个技术想法')
      const explicit = String(args?.title ?? '').trim()
      const title = explicit || await caseTitleFrom(raw)
      const id = db.createCase(title, '', '', raw)
      return { ok: true, id: String(id), text: `已立项「${title}」（#${id}）。打开 DSH 左侧「专利智能体」继续。` }
    }
    if (action === 'list') {
      const cases = db.listCases()
      if (!cases.length) return { ok: true, text: '还没有案件。' }
      return {
        ok: true,
        text: `共 ${cases.length} 个案件：\n${cases.slice(0, 20).map(item => `· #${item.id} [${item.state}] ${item.title}`).join('\n')}`,
      }
    }
    throw new Error(`未知 action：${action}`)
  },
}

/* ---------------------------------------------------------------- plugin */

export const inject = ['webServer']

/**
 * 把 DSH 的 LLM 服务接给能力层（ctx.llm.stream）。
 * 只在插件没配自定义接口时才会被用到——那时能力层跟随 DSH 的模型，不用第二把 Key。
 * chunk 协议：text-delta 累积文本；error/abort 终止；带 usage 的 chunk 记用量。
 */
function bindHostLlm(ctx) {
  let llm = null
  try { llm = ctx.get?.('llm') ?? null } catch { llm = null }
  if (!llm || typeof llm.stream !== 'function') {
    agents.useHostLlm(null)
    return false
  }
  return agents.useHostLlm({
    selection: async () => {
      const picked = await resolveModelSelection(ctx)
      return picked ? { provider: picked.provider, model: picked.model, reasoningEffort: picked.reasoningEffort } : null
    },
    complete: async ({ messages, model, provider, reasoningEffort, temperature, maxTokens }) => {
      // DSH 的消息格式是内容块数组，不是裸字符串（传字符串会导致提示为空）
      const parts = messages.map(item => ({
        role: item.role,
        content: typeof item.content === 'string' ? [{ type: 'text', text: item.content }] : item.content,
      }))

      // 能力层要的是"直接给 JSON"，不需要长篇思考：默认关掉推理（off），
      // 若当前模型/适配器不接受 off，再退回 DSH 的默认推理设置。
      const run = async effort => {
        const stream = llm.stream({ provider, model, reasoningEffort: effort, messages: parts, temperature, maxTokens })
        let text = ''
        let reasoning = ''
        let usage = null
        let chunks = 0
        const types = new Set()
        const samples = []

        // chunk 形状在不同版本/包装层下不一致（{type:'chunk',chunk:{…}} 或已展开的 delta），
        // 这里做容错提取；拿不到正文时把"见过的类型 + 样例"带进错误，便于定位。
        const unwrap = raw => (raw && typeof raw === 'object' && raw.type === 'chunk' && raw.chunk ? raw.chunk : raw)
        const textOf = node => {
          if (typeof node.text === 'string') return node.text
          if (typeof node.delta === 'string') return node.delta
          if (typeof node.content === 'string') return node.content
          return ''
        }

        for await (const raw of stream) {
          chunks += 1
          const node = unwrap(raw)
          if (!node || typeof node !== 'object') continue
          const type = String(node.type ?? '')
          if (types.size < 8 && type) types.add(type)
          if (samples.length < 2) samples.push(JSON.stringify(raw).slice(0, 180))
          if (type === 'text-delta' || type === 'text' || type === 'text-start') text += textOf(node)
          else if (type === 'reasoning-delta' || type === 'reasoning') reasoning += textOf(node)
          if (node.error) {
            const detail = node.error?.message ?? node.error
            throw new Error(String(detail).slice(0, 300))
          }
          if (type === 'error' || type === 'abort') {
            const detail = node?.message ?? 'DSH 模型调用失败'
            throw new Error(String(detail))
          }
          if (node.usage && typeof node.usage === 'object') usage = node.usage
        }

        if (!text && reasoning) {
          const error = new Error(`DSH 模型只返回了推理内容、没有正文（${reasoning.length} 字推理；预算 ${maxTokens} tokens 可能被思考吃光）`)
          error.code = 'REASONING_ONLY'
          throw error
        }
        if (!text) {
          throw new Error(`DSH 模型返回空文本（${chunks} 个 chunk；类型：${[...types].join('/') || '无'}；样例：${samples.join(' | ') || '无'}）`)
        }
        return { text, usage }
      }

      try {
        return await run('off')
      } catch (error) {
        const message = String(error?.message ?? '')
        // off 不被接受（模型强制思考）→ 用 DSH 的设置重来一次
        if (reasoningEffort && /reasoning|thinking|effort/i.test(message)) {
          return await run(reasoningEffort)
        }
        throw error
      }
    },
  })
}

/**
 * 选了哪种编排循环。
 * 内嵌循环（native）需要 OpenAI 兼容 provider；没配 provider 时能力层已跟随 DSH 模型，
 * 但编排要 tools、要 null-provider-free，只能交给 DSH 的 agent 循环。
 */
export function chooseOrchestrator(mode, providers, hostAvailable) {
  const wanted = String(mode ?? 'native')
  if (wanted === 'native' && !(providers ?? []).length && hostAvailable) return 'dsh'
  if (wanted === 'dsh' && !hostAvailable) return 'native'
  return wanted
}

export function apply(ctx) {
  runtime.ctx = ctx
  db.open()
  // 密码箱服务可能在本插件之后挂载：每次用时再取，并在可用时补一次绑定
  vault.setResolver(() => {
    const scope = runtime.ctx
    if (!scope) return null
    try {
      return scope.get?.('credentials') ?? scope.credentials ?? null
    } catch {
      return null
    }
  })
  priorart.registerSource('epo-ops', {
    search: async query => {
      const state = await read()
      const cfg = state.sources?.epoOps ?? {}
      if (!cfg.key || !cfg.secretRef) throw new Error('还没配置 EPO OPS：请在检索卡片里填写 Consumer Key / Secret')
      const hit = await vault.resolveValue(cfg.secretRef, { tool: 'priorart.epo', purpose: 'EPO OPS 检索' })
      if (!hit?.value) throw new Error('密码箱里没有 EPO OPS Secret')
      const result = await epo.search(query, { key: cfg.key, secret: hit.value, limit: cfg.limit ?? 25 })
      if (!result.ok) throw new Error(result.note ?? 'EPO 检索失败')
      return result.hits
    },
  })

  // 本地国知局库：用户在「数据 → 批量导入」导入 CNIPA 日包后，Agent 可以直接本地检索
  priorart.registerSource('cnipa-bulk', {
    search: async query => {
      const terms = [...(query.keywords ?? []), ...(query.keywordsEn ?? [])]
      const ipc = (query.ipc ?? []).map(item => String(item).toUpperCase()).filter(Boolean)
      const result = bulk.searchAny(terms, { limit: Number(query.limit) || 40 })
      const hits = result.hits.map(hit => ({ ...hit, url: '' }))
      if (!ipc.length) return hits
      // IPC 只做加权：命中 IPC 前缀的排前面，而不是硬过滤（本地库很多条目 ipc 为空）
      const score = doc => ipc.some(code => String(doc.ipc ?? '').toUpperCase().startsWith(code.slice(0, 4))) ? 1 : 0
      return hits.slice().sort((a, b) => score(b) - score(a))
    },
  })

  vault.bind(ctx.get('credentials'))

  // 能力层的模型通道：优先用插件自己配的接口；没配时跟随 DSH 当前模型（ctx.llm）
  bindHostLlm(ctx)

  const mountRoutes = scope => scope.effect(() => {
    const webServer = scope.get?.('webServer') ?? scope.webServer
    if (!webServer || typeof webServer.register !== 'function') {
      if (typeof console !== 'undefined') console.warn('[patent-agent] webServer missing; routes not registered')
      return () => {}
    }
    const dispose = webServer.register({ kind: 'prefix', path: PREFIX, handler: handleHttp })
    return () => dispose()
  }, 'patent-agent routes')

  if (ctx.get('webServer')) {
    mountRoutes(ctx)
    // 启动来信监听（未配置 IMAP 时为空操作）
    setTimeout(() => { ensureInboxWatcher().catch(error => logRouteError('inbox-watcher', 'BOOT', error)) }, 1500)
  } else if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], mountRoutes)
  }

  ctx.effect(() => {
    const tools = ctx.get('tools')
    if (!tools || typeof tools.register !== 'function') return () => {}
    // One bad schema must not take the rest down: register each tool defensively.
    const definitions = [IDEA_TOOL, ...buildToolDefinitions()]
    const disposers = []
    for (const definition of definitions) {
      try {
        const dispose = tools.register(definition)
        if (typeof dispose === 'function') disposers.push(dispose)
      } catch (error) {
        if (typeof console !== 'undefined') {
          console.error(`[patent-agent] tool "${definition.name}" registration failed:`, error?.message ?? error)
        }
      }
    }
    return () => { for (const dispose of disposers) { try { dispose() } catch { /* ignore */ } } }
  }, 'patent-agent tools')

  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['credentials'], () => {
        try { vault.bind(ctx.get('credentials')) } catch { /* 服务不可用就继续用惰性解析 */ }
      })
    } catch { /* 没有 inject 能力时靠惰性解析 */ }
  }

  ctx.effect(() => () => db.close(), 'patent-agent db')
}
