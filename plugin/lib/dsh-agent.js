import crypto from 'node:crypto'
import { buildToolDefinitions } from './toolkit.js'
import { createMapper, mapSessionEvent, replyOf } from './dsh-events.js'
import { landing } from './orchestrator.js'
import * as store from './db.js'

/**
 * 用 DSH 自己的 agent 循环跑「入口」的一次性流程。
 *
 * 为什么这样做：多轮循环、工具结果裁剪、上下文压缩、会话持久化都由 DSH 提供，
 * 插件只剩领域工具。这一步的开关默认关闭（config.orchestrator = 'native'），
 * 因为模型路由会从插件的 config.json 切到 DSH 的 provider 注册表。
 *
 * 每个 agent 的工具注册在它自己的 agentCtx 上（practices: 注册属于某个上下文），
 * agent dispose 时自动移除。
 */


/**
 * An agent created without a model fails its first turn with
 * "has no provider/model". Resolve the runtime's current selection so the
 * created agent always has one: explicit default first, then the catalog default.
 */
export async function resolveModelSelection(ctx) {
  const pick = value => (value && value.provider && value.model
    ? { provider: String(value.provider), model: String(value.model), ...(value.reasoningEffort ? { reasoningEffort: value.reasoningEffort } : {}) }
    : null)

  try {
    const direct = ctx.get('agentDefaultModel')
    const selection = await direct?.currentSelection?.()
    const chosen = pick(selection)
    if (chosen) return { ...chosen, source: 'agentDefaultModel' }
  } catch { /* fall through */ }

  try {
    const sessions = ctx.get('sessionController')
    const catalog = await sessions?.modelCatalog?.()
    const chosen = pick(catalog?.default)
    if (chosen) return { ...chosen, source: 'modelCatalog' }
  } catch { /* fall through */ }

  return null
}

export function available(ctx) {
  if (!ctx || typeof ctx.get !== 'function') return false
  return Boolean(ctx.get('agents') && ctx.get('sessionController'))
}

function signalWithTimeout(ms) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { controller, clear: () => { clearTimeout(timer); controller.abort() } }
}

/** Global tools the domain agent may still use (it must be able to ask a question). */
const ALLOWED_GLOBAL = new Set(['ask_user_question'])

/**
 * Give one agent exactly our domain tools:
 * 1. register the 21 patent tools in that agent's scope (removed with the agent)
 * 2. deny every other *global* tool — no shell, no file IO, no web
 *
 * Scope-local registrations stay visible under a restriction, so step 1 survives
 * step 2. That is what makes the vault boundary structural rather than polite.
 */
function registerScopedTools(agentCtx, globalTools) {
  const tools = agentCtx.get('tools')
  if (!tools || typeof tools.register !== 'function') return
  for (const definition of buildToolDefinitions()) {
    try {
      const dispose = tools.register(definition)
      if (typeof dispose === 'function') agentCtx.effect(() => () => { try { dispose() } catch { /* ignore */ } })
    } catch { /* one bad schema must not break the run */ }
  }
  if (typeof globalTools?.definitions !== 'function' || typeof tools.restrict !== 'function') return
  try {
    const deny = globalTools.definitions()
      .map(definition => definition.name)
      .filter(name => !name.startsWith('patent_') && !ALLOWED_GLOBAL.has(name))
    if (deny.length) {
      const lift = tools.restrict({ deny })
      if (typeof lift === 'function') agentCtx.effect(() => () => { try { lift() } catch { /* ignore */ } })
    }
  } catch { /* a restriction failure must not block the run */ }
}

/**
 * Run one goal through a DSH agent and stream panel events.
 * Resolves to { reply, trace, turns, landing, sessionId }.
 */
export async function runViaDsh(ctx, caseId, goal, { onEvent = null, timeoutMs = 240_000 } = {}) {
  const agents = ctx.get('agents')
  const sessions = ctx.get('sessionController')
  if (!agents || !sessions) {
    const error = new Error('当前运行时未提供 agents / sessionController，无法用 DSH 编排')
    error.status = 503
    throw error
  }

  const emit = event => {
    try { onEvent?.(event) } catch { /* client gone */ }
  }
  const existingSession = store.getCaseSession(caseId)
  emit({ type: 'stage', stage: 'understand', label: existingSession ? '继续已有会话' : '创建会话' })

  const selection = await resolveModelSelection(ctx)
  if (!selection) {
    const error = new Error('DSH 还没有可用的模型：先在对话里选一个模型，或到 DSH 设置里配置 provider')
    error.status = 503
    throw error
  }
  emit({ type: 'stage', stage: 'understand', label: `模型 ${selection.provider}/${selection.model}` })

  // agents.create() 连会话一起建，所以不能再先调 sessionController.create()：
  // 那会留下同 id 的会话，create 随即报 "session already exists"。
  const globalTools = ctx.get('tools')
  const definitionDisposers = []
  let handle = null
  let sessionId = existingSession ?? ''
  let lastError = null

  // Reopening a case resumes its session; a missing/broken session falls back to a new one.
  if (sessionId) {
    try {
      handle = await agents.resume({
        resumeSessionId: sessionId,
        agentOptions: {
          provider: selection.provider,
          model: selection.model,
          ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
        },
        setup(agentCtx) { registerScopedTools(agentCtx, globalTools) },
      })
    } catch {
      handle = null
      sessionId = ''
    }
  }

  for (let attempt = 0; attempt < 2 && !handle; attempt += 1) {
    sessionId = `session-${crypto.randomUUID()}`
    try {
      handle = await agents.create({
        sessionId,
        agentOptions: {
          provider: selection.provider,
          model: selection.model,
          ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
        },
        setup(agentCtx) { registerScopedTools(agentCtx, globalTools) },
      })
    } catch (error) {
      lastError = error
      if (!/already exists/i.test(String(error?.message ?? ''))) throw error
    }
  }
  if (!handle) throw lastError ?? new Error('DSH 未能创建 agent')
  store.setCaseSession(caseId, sessionId)
  try {
    emit({ type: 'stage', stage: 'planning', label: 'DSH agent 已就绪' })

    store.addCaseMessage(caseId, 'user', goal, { sessionId })
    const planHint = store.getArtifact(caseId, 'plan')
      ? ''
      : '\n\n（开工前先调用 patent_plan_steps 写下 3-6 步计划，每步列出将调用的专利工具名；界面会用这份计划渲染流水线。）'
    const hint = store.getArtifact(caseId, 'idea_assessment')
      ? '\n\n（已评估过：这次按用户的新回答继续。若用户明确回答或说「按推荐继续」，再调用 patent_suggest_form 生成九点；否则先追问。）'
      : '\n\n（这是新想法：先调用 patent_assess_idea 给出评估；评估后**结束本轮**，把评估里的待确认问题交给用户，禁止在同一次回复里继续生成九点。等用户回答或明确说继续，下一轮再调用 patent_suggest_form。）'
    await sessions.prompt({
      requestId: crypto.randomUUID(),
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: `案件 ID=${caseId}。用户目标：${goal}${planHint}${hint}` }],
    }, new AbortController().signal)

    const watch = signalWithTimeout(timeoutMs)
    let sawTurnEnd = false
    const state = createMapper()
    const trace = []
    const seenTurns = new Set()
    try {
      for await (const frame of sessions.observeEvent({ address: { kind: 'session', sessionId } }, watch.controller.signal)) {
        if (!frame || frame.type !== 'event') continue
        const event = frame.event
        if (!event || seenTurns.has(event.seq)) continue
        seenTurns.add(event.seq)
        for (const mapped of mapSessionEvent(event, state)) {
          emit(mapped)
          if (mapped.type === 'tool_end') {
            trace.push({ type: 'tool', turn: mapped.turn, name: mapped.name, args: {}, result: mapped.ok ? { ok: true } : { ok: false, error: mapped.detail } })
          }
        }
        if (event.type === 'turn/end') {
          sawTurnEnd = true
          const failure = event.data?.reason?.error?.message
          if (failure) throw new Error(String(failure))
          break
        }
      }
    } finally {
      watch.clear()
    }

    if (!sawTurnEnd) throw new Error('agent 未在超时内结束本轮：可能未开始执行，检查模型配置')
    const section = landing(caseId, trace)
    const reply = replyOf(state) || '（DSH agent 未返回文本）'
    store.addCaseMessage(caseId, 'assistant', reply, {
      sessionId,
      turns: state.turns || 1,
      tools: trace.map(item => item.name),
    })
    emit({ type: 'landing', ...section })
    return {
      reply,
      trace,
      turns: state.turns || 1,
      landing: section,
      sessionId,
    }
  } finally {
    try { await handle?.dispose?.() } catch { /* ignore */ }
  }
}
