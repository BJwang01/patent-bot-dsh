// DSH 编排路径：事件映射（纯）、可用性探测、开关路由与 SSE 错误路径
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-dsh-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'dsh.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const ev = await import(new URL('../plugin/lib/dsh-events.js', import.meta.url).href)
const agent = await import(new URL('../plugin/lib/dsh-agent.js', import.meta.url).href)
const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const { apply } = await import(new URL('../plugin/index.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ------------------------------------------------------------- mapper */

const state = ev.createMapper()

const started = ev.mapSessionEvent({ type: 'turn/start', data: { turn: 2 } }, state)
check('turn/start → stage(planning) 且记录轮次', started[0]?.type === 'stage' && started[0].turn === 2 && state.turns === 2, started)

const call = ev.mapSessionEvent({ type: 'tool/call', data: { turn: 2, step: 1, callId: 'c1', name: 'patent_add_fragment', arguments: '{"case_id":1,"text":"x"}' } }, state)
check('tool/call → tool_start 并解析参数', call[0]?.type === 'tool_start' && call[0].args.case_id === 1, call)

const badCall = ev.mapSessionEvent({ type: 'tool/call', data: { callId: 'c2', name: 'x', arguments: '{oops' } }, state)
check('畸形参数不抛错，保留原文', badCall[0]?.args?._raw === '{oops', badCall)

const result = ev.mapSessionEvent({ type: 'tool/result', data: { turn: 2, callId: 'c1', message: { toolCallId: 'c1' } } }, state)
check('tool/result → tool_end 用 callId 还原工具名', result[0]?.type === 'tool_end' && result[0].name === 'patent_add_fragment' && result[0].ok === true, result)

const failed = ev.mapSessionEvent({ type: 'tool/result', data: { turn: 2, message: { toolCallId: 'c2' }, error: { name: 'ToolError', code: 'x', reason: '人工 Gate 未通过' } } }, state)
check('失败结果 → ok=false 且带原因', failed[0]?.ok === false && failed[0].detail.includes('人工 Gate'), failed)

const assistant = ev.mapSessionEvent({ type: 'assistant/message', data: { turn: 2, message: { content: [{ type: 'text', text: '已完成' }, { type: 'reasoning', text: '思考' }] } } }, state)
check('assistant/message 只取 text 块', assistant[0]?.text === '已完成' && ev.replyOf(state) === '已完成', assistant)

const ended = ev.mapSessionEvent({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } }, state)
check('turn/end → turn_end', ended[0]?.type === 'turn_end' && ended[0].reason === 'completed', ended)

check('无关事件返回空数组', ev.mapSessionEvent({ type: 'request/header', data: {} }, state).length === 0)

const failedTurn = ev.mapSessionEvent({
  type: 'turn/end',
  data: { turn: 2, reason: { kind: 'error', error: { message: 'has no provider/model' } } },
}, state)
check('turn/end 失败时带上错误原因', failedTurn[0]?.reason === 'error' && failedTurn[0].error.includes('provider/model'), failedTurn)

/* --------------------------------------------------------- availability */

check('available: 无 ctx → false', agent.available(null) === false)
check('available: 缺服务 → false', agent.available({ get: () => undefined }) === false)
check('available: 只有 agents → false', agent.available({ get: name => (name === 'agents' ? {} : undefined) }) === false)
check('available: 两者都在 → true', agent.available({ get: () => ({}) }) === true)

/* ------------------------------------------------------- model selection */

const withDefault = { get: name => (name === 'agentDefaultModel'
  ? { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' }) }
  : undefined) }
const selA = await agent.resolveModelSelection(withDefault)
check('优先使用运行时默认模型选择',
  selA?.provider === 'deepseek-account' && selA.model === 'deepseek-flash' && selA.reasoningEffort === 'high' && selA.source === 'agentDefaultModel', selA)

const withCatalog = { get: name => (name === 'sessionController'
  ? { modelCatalog: async () => ({ default: { provider: 'p2', model: 'm2' } }) }
  : undefined) }
const selB = await agent.resolveModelSelection(withCatalog)
check('默认选择缺失时回落到 modelCatalog', selB?.provider === 'p2' && selB.model === 'm2' && selB.source === 'modelCatalog', selB)

const none = { get: () => undefined }
check('两者都没有时返回 null', (await agent.resolveModelSelection(none)) === null)


/* ------------------------------------------------ per-case session binding */

function makeFakeCtx(log) {
  log.registered = []
  log.restrictions = []
  const agentTools = {
    register(definition) { log.registered.push(definition.name); return () => {} },
    restrict(filter) { log.restrictions.push(filter); return () => {} },
  }
  const agentCtx = { get: name => (name === 'tools' ? agentTools : undefined), effect(callback) { callback() } }
  const globalTools = {
    definitions: () => [
      { name: 'patent_idea' },
      { name: 'patent_get_case_state' },
      { name: 'ask_user_question' },
      { name: 'pwsh' },
      { name: 'read' },
      { name: 'write' },
    ],
  }
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, data: { turn: 1, step: 1, callId: 'c1', name: 'patent_idea', arguments: '{"action":"list"}' } },
    { type: 'tool/result', seq: 3, data: { turn: 1, step: 1, message: { toolCallId: 'c1' } } },
    { type: 'assistant/message', seq: 4, data: { turn: 1, message: { content: [{ type: 'text', text: '好的' }] } } },
    { type: 'turn/end', seq: 5, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const agents = {
    async create(options) {
      log.create += 1
      log.createdIds.push(options.sessionId)
      options.setup?.(agentCtx)
      return { agent: { id: options.sessionId }, dispose: async () => { log.disposed += 1 } }
    },
    async resume(options) {
      log.resume += 1
      log.resumedIds.push(options.resumeSessionId)
      if (log.failResume) throw new Error('session not found')
      options.setup?.(agentCtx)
      return { agent: { id: options.resumeSessionId }, dispose: async () => { log.disposed += 1 } }
    },
  }
  const sessions = {
    async prompt(request) { log.prompts.push(request.content?.[0]?.text ?? '') },
    observeEvent() {
      return (async function* () {
        yield { type: 'ready' }
        for (const event of events) yield { type: 'event', event }
      })()
    },
  }
  return {
    get: name => ({ agents, sessionController: sessions, agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) }, tools: globalTools })[name],
  }
}

const log = { create: 0, resume: 0, createdIds: [], resumedIds: [], prompts: [], disposed: 0, failResume: false }
const fakeCtx = makeFakeCtx(log)
const sessionCase = db.createCase('会话绑定测试', '封装', '张工')

const first = await agent.runViaDsh(fakeCtx, sessionCase, '第一个目标')
check('首次运行创建会话', log.create === 1 && log.resume === 0, log)
check('会话 id 落库绑定到案件', db.getCaseSession(sessionCase) === first.sessionId, { stored: db.getCaseSession(sessionCase), got: first.sessionId })
check('提示词带上案件与目标', log.prompts[0]?.includes(String(sessionCase)) && log.prompts[0].includes('第一个目标'), log.prompts[0])
check('轨迹包含工具调用与回复',
  first.trace.some(item => item.name === 'patent_idea') && first.reply === '好的', { trace: first.trace, reply: first.reply })

const denyList = log.restrictions[0]?.deny ?? []
check('agent 作用域注册了 30 个领域工具',
  log.registered.length === 30 && log.registered.every(name => name.startsWith('patent_')), log.registered)
check('全局工具被收紧：无 shell / 文件 / 网络',
  denyList.includes('pwsh') && denyList.includes('read') && denyList.includes('write'), denyList)
check('保留 patent_* 与提问工具',
  !denyList.some(name => name.startsWith('patent_')) && !denyList.includes('ask_user_question'), denyList)

const transcript = db.listCaseMessages(sessionCase)
check('对话写入案件（用户 + 助手）',
  transcript.length === 2 && transcript[0].role === 'user' && transcript[0].content === '第一个目标'
  && transcript[1].role === 'assistant' && transcript[1].content === '好的', transcript)

const second = await agent.runViaDsh(fakeCtx, sessionCase, '第二个目标')
check('再次运行复用同一会话（resume）', log.resume === 1 && log.resumedIds[0] === first.sessionId, log)
check('复用后 sessionId 不变', second.sessionId === first.sessionId, { first: first.sessionId, second: second.sessionId })

log.failResume = true
const third = await agent.runViaDsh(fakeCtx, sessionCase, '第三个目标')
check('会话失效时回退为新会话', third.sessionId !== first.sessionId && db.getCaseSession(sessionCase) === third.sessionId,
  { third: third.sessionId, stored: db.getCaseSession(sessionCase) })
check('agent 用完即释放', log.disposed >= 3, log.disposed)

/* --------------------------------------------------------------- http */

let route = null
apply({
  effect(callback) { return callback() },
  get(name) {
    if (name === 'webServer') return { register(spec) { route = spec; return () => {} } }
    if (name === 'tools') return { register() { return () => {} } }
    return undefined
  },
})

function invoke(method, pathName, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8')
    const req = {
      method,
      url: '/api/patent-agent' + pathName,
      headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() { if (payload.length) yield payload },
    }
    const chunks = []
    const res = {
      statusCode: 0,
      headers: {},
      writeHead(status, headers) { this.statusCode = status; this.headers = headers ?? {} },
      write(chunk) { chunks.push(String(chunk)); return true },
      end(chunk) {
        if (chunk) chunks.push(String(chunk))
        const text = chunks.join('')
        let data = null
        try { data = JSON.parse(text) } catch { data = text }
        resolve({ status: this.statusCode, data, raw: text })
      },
      on() {},
    }
    Promise.resolve(route.handler(req, res)).catch(reject)
  })
}

const stateView = await invoke('GET', '/state')
check('/state 默认编排为 native（DSH 会话为可选路径）',
  stateView.data.orchestrator === 'native' && stateView.data.dshAgentAvailable === false, stateView.data)

const denied = await invoke('POST', '/orchestrator', { mode: 'dsh' })
check('无 DSH 服务时拒绝切到 dsh', denied.status === 503 && /sessionController/.test(denied.data.error), denied.data)

const kept = await invoke('POST', '/orchestrator', { mode: 'native' })
check('可显式切回 native', kept.status === 200 && kept.data.orchestrator === 'native', kept.data)

const stream = await invoke('POST', '/kernel/api/orchestrate/dsh', { goal: '测试目标' })
check('DSH 路径在缺服务时以 SSE error 结束（不挂起）',
  stream.status === 200 && stream.raw.includes('"type":"error"') && stream.raw.includes('sessionController'), stream.raw.slice(0, 200))

const cases = db.listCases()
check('SSE 路径仍会建案（未提前失败）', cases.length >= 1 && stream.raw.includes('"case_id"'), { cases: cases.length, raw: stream.raw.slice(0, 120) })

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failedCount = results.filter(ok => !ok).length
console.log(`\n${results.length - failedCount}/${results.length} passed`)
process.exit(failedCount ? 1 : 0)
