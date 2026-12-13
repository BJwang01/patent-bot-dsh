import * as store from './db.js'
import * as priorart from './priorart.js'
import * as bulk from './bulk.js'
import * as review from './review.js'
import { auditStyle, toSelfCheckItems } from './style.js'
import { PROMPT as FORM_PROMPT, buildUserMessage, normalizeForm, validateForm, FIELD_KEYS, splitNineFields } from './form-suggest.js'
import * as vault from './vault.js'
import { read as readConfig } from './store.js'
import { endpoint } from './llm.js'
import { asArrayOfObjects, asStringArray, asString, asObject, asEnum } from './shape.js'

/**
 * Port of the kernel's agents.py (L2 capability layer).
 *
 * Red lines preserved verbatim:
 * 1. Provenance is mandatory: every factual claim cites a real fragment id; a
 *    claim with any invalid ref is dropped whole.
 * 2. No unsourced technical effects — missing data goes to `pending`.
 * 3. Sanitize before any external model call (L0).
 * 4. Agents only draft; signatures belong to humans.
 */

export class AgentError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AgentError'
    this.status = 400
  }
}

/**
 * 外发脱敏：只处理真正的绝对路径 / 邮箱 / IP /「客户|甲方：姓名」。
 * 不对层级/链路写法（Sensor/Gateway/...）误伤；也不把「申请人项目：…」当成客户名。
 * 只应加在送出模型的输入上；模型写回的产物不要再跑一遍。
 */
const SENSITIZE = [
  // Windows 绝对路径：至少含一层反斜杠目录（C:\Users\x\a.xlsx）
  [/[A-Za-z]:\\(?:[^\s\\/，。；,;）)]+\\)+[^\s\\/，。；,;）)]+/g, '<路径>'],
  // POSIX 绝对路径：必须以常见根开头，避免匹配 Sensor/Gateway/NTP 这类分层写法
  [/(?:^|[\s"'「『（(\[，,;；：:])(\/(?:home|Users|usr|var|tmp|opt|data|mnt|root|Volumes|private|etc)(?:\/[\w.\-]+){1,})/g,
    (match, path) => match.replace(path, '<路径>')],
  [/[\w.\-]+@[\w.\-]+\.\w+/g, '<邮箱>'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '<地址>'],
  // 仅「客户/甲方：名称」；不含「项目」「申请人」，避免技术标题被吞
  [/(?:客户|甲方)[：:]\s*[^\s，。；,;]{1,40}/g, match => `${match.split(/[：:]/)[0]}：<已隐去>`],
]

export function sanitize(text) {
  if (text === null || text === undefined) return text
  let out = String(text)
  for (const [pattern, replacement] of SENSITIZE) out = out.replace(pattern, replacement)
  return out
}

/** 模型输出字段：只做字符串化，不再做脱敏（避免二次改写技术内容）。 */
export function asText(value, limit) {
  let out = String(value ?? '')
  if (Number(limit) > 0 && out.length > Number(limit)) out = out.slice(0, Number(limit))
  return out
}

function shrinkForPrompt(value, softLimit) {
  if (typeof value === 'string') {
    return value.length > softLimit ? `${value.slice(0, Math.max(0, softLimit - 1))}…` : value
  }
  if (Array.isArray(value)) {
    const out = []
    for (const item of value) {
      out.push(shrinkForPrompt(item, Math.max(32, Math.floor(softLimit / Math.max(1, value.length)))))
      if (JSON.stringify(out).length > softLimit) {
        out.pop()
        break
      }
    }
    return out
  }
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      out[key] = shrinkForPrompt(item, Math.max(32, Math.floor(softLimit / 2)))
      if (JSON.stringify(out).length > softLimit) {
        delete out[key]
        break
      }
    }
    return out
  }
  return value
}

/** 安全截断 JSON：按条目缩短，始终返回可解析的 JSON，避免从字符串中间切开。 */
export function safeJsonForPrompt(value, limit = 5000) {
  const budget = Math.max(32, Number(limit) || 5000)
  const full = JSON.stringify(value ?? null)
  if (full.length <= budget) return full
  if (value && typeof value === 'object') {
    let candidate = shrinkForPrompt(value, Math.max(32, budget - 24))
    let text = JSON.stringify({ ...(Array.isArray(candidate) ? { items: candidate } : candidate), _truncated: true })
    if (text.length <= budget) return text
    // 再收一轮
    candidate = shrinkForPrompt(value, Math.max(32, Math.floor(budget / 2)))
    text = JSON.stringify({ ...(Array.isArray(candidate) ? { items: candidate } : candidate), _truncated: true })
    if (text.length <= budget) return text
    return JSON.stringify({ _truncated: true, note: 'context truncated' })
  }
  if (typeof value === 'string') {
    return JSON.stringify(`${value.slice(0, Math.max(0, budget - 12))}…`)
  }
  return JSON.stringify({ _truncated: true })
}

/**
 * Per-stage defaults. Structured extraction is short and cheap; long legal
 * drafts need a bigger budget. Each stage can be overridden in config.json's
 * `stageModels` with {providerId, model, maxTokens, temperature}.
 */
export const STAGE_DEFAULTS = {
  assess: { maxTokens: 2600, temperature: 0.2 },
  capture: { maxTokens: 2600, temperature: 0.2 },
  draft_tree: { maxTokens: 4200, temperature: 0.2 },
  search: { maxTokens: 2600, temperature: 0.2 },
  draft: { maxTokens: 6000, temperature: 0.2 },
  review: { maxTokens: 5000, temperature: 0.2 },
  prosecute: { maxTokens: 6000, temperature: 0.2 },
  orchestrator: { maxTokens: 3000, temperature: 0 },
}

export const STAGE_LABELS = {
  assess: '立案评估',
  capture: 'Idea 捕获',
  draft_tree: '特征树拆解',
  search: '检索策略',
  draft: '交底书成文',
  review: '代理稿审核',
  prosecute: 'OA 解读',
  orchestrator: '编排器',
}

/** Reusable JSON completion with stage routing + truncation retry. */
export async function callStageJson(system, user, options = {}) {
  return callLlmWithRetry(system, user, options)
}

/** Resolve provider + model + budget for one stage. */
export async function resolveStage(stage) {
  const config = await readConfig()
  const override = (config.stageModels ?? {})[stage] ?? {}
  const providerId = override.providerId || config.activeProviderId
  const provider = config.providers.find(item => item.id === providerId)
    ?? config.providers.find(item => item.id === config.activeProviderId)
  const base = STAGE_DEFAULTS[stage] ?? { maxTokens: 2400, temperature: 0.2 }

  // 没配自定义接口 → 跟随 DSH 当前模型（宿主通道），不用第二把 Key
  if (!provider) {
    const selection = hostLlm ? await hostLlm.selection().catch(() => null) : null
    if (selection?.model) {
      return {
        transport: 'host',
        provider: null,
        key: null,
        hostProvider: selection.provider ?? undefined,
        reasoningEffort: selection.reasoningEffort,
        model: String(override.model ?? '').trim() || selection.model,
        maxTokens: Number(override.maxTokens) > 0 ? Number(override.maxTokens) : base.maxTokens,
        temperature: override.temperature === undefined ? base.temperature : Number(override.temperature),
      }
    }
    throw new AgentError('未配置模型：请先在 DSH 选好默认模型（本预览无宿主时也会出现）。也可在宿主设置里为专利智能体配置接口。')
  }

  const key = await vault.providerKey(provider)
  if (!key) {
    throw new AgentError('未配置模型 API Key：请在 DSH / 宿主里选好默认模型，或把 Key 放进密码箱后引用。')
  }
  return {
    transport: 'http',
    provider,
    key,
    model: String(override.model ?? '').trim() || provider.model,
    maxTokens: Number(override.maxTokens) > 0 ? Number(override.maxTokens) : base.maxTokens,
    temperature: override.temperature === undefined ? base.temperature : Number(override.temperature),
  }
}

export { endpoint }

/** Recover the first balanced JSON object from model prose/fences. */
function extractJson(text) {
  const body = String(text ?? '').trim()
  const fenced = body.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : body
  try {
    return JSON.parse(candidate)
  } catch { /* fall through to brace scan */ }
  const start = candidate.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; continue }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

/**
 * 宿主注入的 LLM 通道（DSH 的 ctx.llm）。
 * 由 index.js 在插件启动时调用 useHostLlm；没有宿主（测试/脚本）时保持 null。
 * 契约只有两个方法：selection() 拿当前模型；complete() 做一次补全并返回文本。
 */
let hostLlm = null

export function useHostLlm(adapter) {
  hostLlm = adapter && typeof adapter.complete === 'function' ? adapter : null
  return Boolean(hostLlm)
}

export function hostLlmAvailable() {
  return Boolean(hostLlm)
}

/** 单案 token 熔断：防止编排/重试把成本堆上天。可用环境变量 PATENT_AGENT_CASE_TOKEN_BUDGET 覆盖。 */
export const DEFAULT_CASE_TOKEN_BUDGET = 200000

export function caseTokenUsage(caseId) {
  try {
    const runs = store.listRuns(caseId, 500)
    return runs.reduce((sum, row) => sum + Number(row.prompt_tokens || 0) + Number(row.completion_tokens || 0), 0)
  } catch {
    return 0
  }
}

export function assertCaseTokenBudget(caseId) {
  if (caseId === null || caseId === undefined || caseId === '') return
  const budget = Number(process.env.PATENT_AGENT_CASE_TOKEN_BUDGET) > 0
    ? Number(process.env.PATENT_AGENT_CASE_TOKEN_BUDGET)
    : DEFAULT_CASE_TOKEN_BUDGET
  const used = caseTokenUsage(caseId)
  if (used >= budget) {
    throw new AgentError(`本案已累计约 ${used} tokens，达到单案预算 ${budget}，已熔断。可清理后重试或提高 PATENT_AGENT_CASE_TOKEN_BUDGET`)
  }
}

/** OA 答复期限：以通知书发文日为起点；一通 +4 个月，再通 +2 个月。 */
export function computeOaDueDate(noticeDate, noticeType = '') {
  const raw = String(noticeDate ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new AgentError('缺少有效的通知书发文日（notice_date，格式 YYYY-MM-DD）。期限以通知书为准，不能从今天起算。')
  }
  const parts = raw.split('-').map(Number)
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) throw new AgentError('通知书发文日无法解析')
  let [year, month, day] = parts
  const label = String(noticeType ?? '')
  const subsequent = /二次|再通|第\s*[2-9二三四五六七八九十]|N\s*次/i.test(label)
  const months = subsequent ? 2 : 4
  month += months
  while (month > 12) { month -= 12; year += 1 }
  // 简单夹日：避免 1/31 + 1 月溢出；用 UTC 日毫秒回退到合法日
  const stamp = Date.UTC(year, month - 1, day)
  const due = new Date(stamp)
  if (due.getUTCMonth() !== month - 1) {
    // 日溢出到下月：退到当月最后一天
    const last = new Date(Date.UTC(year, month, 0))
    year = last.getUTCFullYear(); month = last.getUTCMonth() + 1; day = last.getUTCDate()
  }
  const due_date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return {
    due_date,
    months,
    subsequent,
    note: '期限按通知书发文日起算；最终以通知书/代理所确认的实际期限为准',
  }
}

/** 第 33 条辅助：修改依据/修改后文本须能在原申请文件中定位，否则丢弃。 */
export function locateInOriginal(needle, haystack, { minLen = 6 } = {}) {
  const clean = String(needle ?? '').replace(/[，。；、（）()\s'"“”‘’《》【】\[\]]/g, '')
  const pool = String(haystack ?? '').replace(/[，。；、（）()\s'"“”‘’《》【】\[\]]/g, '')
  if (clean.length < minLen || !pool) return false
  if (pool.includes(clean)) return true
  // 长句：连续 12 字窗口命中也算有依据
  if (clean.length >= 12) {
    for (let i = 0; i <= clean.length - 12; i += 6) {
      if (pool.includes(clean.slice(i, i + 12))) return true
    }
  }
  return false
}

export function originalFilingText(disclosure = {}, claims = {}) {
  const parts = []
  for (const key of ['technical_field', 'background', 'invention_content', 'drawings', 'embodiments', 'title']) {
    if (disclosure?.[key]) parts.push(String(disclosure[key]))
  }
  for (const item of [...(claims.independent ?? []), ...(claims.dependent ?? [])]) parts.push(String(item))
  return parts.join('\n')
}

/** 把一次补全的文本收尾成 { parsed, meta }（HTTP 与宿主通道共用） */
function finishCompletion({ content, usage, model, budget }) {
  let text = String(content ?? '').trim()
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')
  }
  const parsed = extractJson(text)
  if (parsed === null) {
    const reason = /^(length|max_tokens)$/i.test(String(usage?.finishReason ?? ''))
      ? `模型输出被 max_tokens（${budget}）截断，JSON 不完整`
      : '模型输出不是合法 JSON'
    throw new AgentError(`${reason}，已丢弃（防止脏数据进入产物）：${text.slice(0, 120)}`)
  }
  return {
    parsed,
    meta: { model, pt: usage?.prompt_tokens ?? 0, ct: usage?.completion_tokens ?? 0 },
  }
}

/** One JSON-mode completion; returns { parsed, meta }. */
export async function callLlm(system, user, { stage = 'capture', maxTokens, temperature } = {}) {
  const resolved = await resolveStage(stage)
  const budget = Number(maxTokens) > 0 ? Number(maxTokens) : resolved.maxTokens
  const heat = temperature === undefined ? resolved.temperature : Number(temperature)

  // 宿主通道：没有自定义 provider 时跟随 DSH 的模型（不用第二把 Key）
  if (resolved.transport === 'host') {
    let result
    try {
      result = await hostLlm.complete({
        provider: resolved.hostProvider,
        model: resolved.model,
        reasoningEffort: resolved.reasoningEffort,
        temperature: heat,
        maxTokens: budget,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      })
    } catch (error) {
      const wrapped = new AgentError(`DSH 模型调用失败：${String(error?.message ?? error).slice(0, 200)}`)
      if (error?.code) wrapped.code = error.code
      throw wrapped
    }
    return finishCompletion({ content: result?.text, usage: result?.usage, model: resolved.model, budget })
  }

  const provider = resolved.provider
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120_000)
  let response
  try {
    response = await fetch(endpoint(provider.baseURL), {
      method: 'POST',
      headers: { authorization: `Bearer ${resolved.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: resolved.model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        temperature: heat,
        max_tokens: budget,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw new AgentError('模型请求超时（120s）')
    const err = new AgentError(`模型请求失败：${error?.name ?? error}`)
    err.retryable = true
    throw err
  } finally {
    clearTimeout(timer)
  }
  const text = await response.text()
  if (!response.ok) {
    const err = new AgentError(`模型返回 HTTP ${response.status}：${text.slice(0, 160)}`)
    err.httpStatus = response.status
    err.retryable = response.status === 429 || response.status >= 500
    throw err
  }
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new AgentError('模型返回的不是 JSON')
  }
  return finishCompletion({
    content: payload?.choices?.[0]?.message?.content,
    usage: { ...(payload?.usage ?? {}), finishReason: payload?.choices?.[0]?.finish_reason },
    model: resolved.model,
    budget,
  })
}

const MAX_TOKENS_CAP = 16000

/**
 * Reasoning models spend `max_tokens` on thinking too, so long JSON drafts get
 * cut off. Escalate the budget up to three times before giving up.
 */
async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

async function callLlmWithRetry(system, user, options = {}) {
  if (options.caseId !== undefined && options.caseId !== null && options.caseId !== '') {
    assertCaseTokenBudget(options.caseId)
  }
  const resolved = await resolveStage(options.stage ?? 'capture')
  let budget = Number(options.maxTokens) > 0 ? Number(options.maxTokens) : resolved.maxTokens
  let prompt = user
  let lastError = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await callLlm(system, prompt, { ...options, maxTokens: budget })
    } catch (error) {
      lastError = error
      const message = String(error?.message ?? '')
      // 429 / 5xx / 网络错误：指数退避后重试
      if (error?.retryable || error?.httpStatus === 429 || Number(error?.httpStatus) >= 500) {
        if (attempt >= 3) break
        await sleep(Math.min(8000, 500 * (2 ** attempt)))
        continue
      }
      // JSON 不合法多半是被截断或少了尾部：加一句修复指令 + 放大预算再试一次
      if (/不是合法 JSON/.test(message)) {
        const next = Math.min(MAX_TOKENS_CAP, Math.ceil(budget * 1.5))
        prompt = `${prompt}\n\n<repair>上一次输出不是完整合法的 JSON（可能被截断或缺少结尾括号）。请重新输出：只输出一个完整的 JSON 对象，不要代码围栏，不要省略任何尾部字段。</repair>`
        if (next > budget) budget = next
        continue
      }
      if (error?.code === 'REASONING_ONLY' || /只返回了推理/.test(message)) {
        const next = Math.min(MAX_TOKENS_CAP, Math.max(Math.ceil(budget * 2), 8000))
        if (next <= budget) break
        budget = next
        prompt = `${prompt}\n\n<repair>请先给出最终结果、再考虑是否需要思考；输出必须是完整的 JSON 对象，不要输出推理过程或解释。</repair>`
        continue
      }
      if (!/截断/.test(message)) throw error
      const next = Math.min(MAX_TOKENS_CAP, budget * 2)
      if (next <= budget) break
      budget = next
    }
  }
  throw lastError ?? new AgentError('模型调用失败')
}

function audit(caseId, agent, meta, status = 'OK', detail = '') {
  try {
    store.logRun(caseId, agent, meta?.model ?? '', meta?.pt ?? 0, meta?.ct ?? 0, status, detail)
  } catch {
    /* 审计不该让主流程失败；案件被删时外键会拦，直接忽略 */
  }
}

/** Assemble the fragment pool as citable context; empty pool refuses to generate. */
const MATERIALS_CHAR_BUDGET = 24000
const MATERIALS_PER_FRAGMENT = 1800

function materials(caseId) {
  const fragments = store.listFragments(caseId)
  if (!fragments.length) {
    throw new AgentError('素材池为空：请先添加代码/文档/实验数据等素材，Agent 不能无源生成')
  }
  const parts = []
  let used = 0
  let omitted = 0
  for (const fragment of fragments) {
    const body = sanitize(String(fragment.text ?? '')).slice(0, MATERIALS_PER_FRAGMENT)
    const block = `[${fragment.id}] 来源=${sanitize(fragment.source)}\n${body}`
    if (used + block.length > MATERIALS_CHAR_BUDGET && parts.length) {
      omitted += 1
      continue
    }
    parts.push(block)
    used += block.length + 2
  }
  if (omitted) parts.push(`[…] 另有 ${omitted} 条素材因上下文预算未纳入本轮提示`)
  return { ctx: parts.join('\n\n'), fragments }
}

/** Drop every item holding an invalid citation, and report how many were dropped. */
/**
 * 「引用即事实」的执行者：每条结论必须带至少一个**本案存在**的 FR 引用。
 * - 引用不存在 → 丢弃（幻觉引用）
 * - 引用为空/缺失 → 也算不合格，丢弃并单独计数（unsourced）
 *   否则模型只要"不给引用"就能绕过整条防线
 * 返回 [kept, dropped, unsourced]
 */
export function validateAndFilter(caseId, items, idKey = 'source_refs') {
  const kept = []
  let dropped = 0
  let unsourced = 0
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') {
      dropped += 1
      continue
    }
    let refs = item[idKey] ?? []
    if (typeof refs === 'string') refs = [refs]
    if (!Array.isArray(refs)) refs = []
    const [valid, invalid] = store.verifyRefs(caseId, refs)
    item[idKey] = valid
    if (invalid.length) {
      dropped += 1
      continue
    }
    if (!valid.length) {
      unsourced += 1
      continue
    }
    if (item.confidence === undefined) item.confidence = 'medium'
    kept.push(item)
  }
  return [kept, dropped, unsourced]
}

/**
 * OA 特征映射的位置校验：`d1_location`/`d2_location` 必须能在通知书原文里找到。
 * 找不到就清空并留档到 `*_unverified`，同时计数——宁可显示"未注明位置"，
 * 也不要给一个看起来精确、实则编造的段落号。
 */
export function verifyOaLocations(matrix, oaText) {
  const normalize = text => String(text ?? '').replace(/[\s　]+/g, '')
  const noticeText = normalize(oaText)
  let dropped = 0
  const checked = (Array.isArray(matrix) ? matrix : []).map(row => {
    if (!row || typeof row !== 'object') return row
    const next = { ...row }
    for (const key of ['d1_location', 'd2_location']) {
      const value = String(next[key] ?? '').trim()
      if (!value) continue
      if (!noticeText.includes(normalize(value))) {
        next[key] = ''
        next[`${key}_unverified`] = value
        dropped += 1
      }
    }
    return next
  })
  return { matrix: checked, dropped }
}

function collectRefs(groups) {
  const all = new Set()
  for (const group of groups) {
    for (const item of group) {
      for (const ref of item?.source_refs ?? []) all.add(ref)
    }
  }
  return [...all].sort()
}

const DISCLAIMER = '本结果为检索辅助草案，不构成法律意见；技术事实须由发明人确认。'

/* ---------------------------------------------------------- capability 1 */

export async function captureIdea(caseId, rawText) {
  const raw = String(rawText ?? '').trim()
  if (!store.listFragments(caseId).length) {
    if (!raw) {
      throw new AgentError('素材池为空：先添加素材，或把用户原话作为 raw_text 传进来（会自动记为「想法原文」）')
    }
    store.addFragment(caseId, '想法原文', raw.slice(0, 4000))
  }
  const { ctx } = materials(caseId)
  const system = `你是专利发明点结构化助手。把研发的一句话描述补全成 Idea Card。
只输出 JSON：{
 "technical_problem": "要解决的技术问题",
 "prior_solution": "现有方案及缺陷",
 "our_solution": "我的方案",
 "key_innovations": [{"text":"创新点","source_refs":["FR-<案件号>-0001"]}],
 "alternatives": [{"text":"替代方案","source_refs":[]}],
 "effect": [{"text":"效果描述","source_refs":["FR-<案件号>-0001"]}],
 "open_risk": {"paper":false,"product":false,"opensource":false,"exhibition":false,"reason":""},
 "follow_up_questions": ["需要追问的问题，最多3条"]
}
硬性规则：
- key_innovations 和 effect 中的每一条都必须带 source_refs，引用素材池中的真实 id；无法引用就放进 follow_up_questions，不要编造。
- effect 中禁止编造数值；素材里没有的数据一律不写。
- open_risk 是公开风险检查：是否投稿论文/发布产品/开源/参展，根据描述判断，不确定填 false 并在 reason 说明需人工确认。
- 这是草案，不是法律意见。`
  const user = `素材池（每条[]内是可引用的真实id）：\n${ctx}\n\n研发描述（已脱敏）：\n${sanitize(rawText)}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'capture' }))
  } catch (error) {
    audit(caseId, 'capture', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  // 形状归一：把"字符串当数组""对象当数组"这类输出纠正或丢弃，避免下游 .map 崩
  const shapeErrors = []
  const [innovation, d1, u1] = validateAndFilter(caseId, asArrayOfObjects(out.key_innovations, 'key_innovations', shapeErrors))
  const [effect, d2, u2] = validateAndFilter(caseId, asArrayOfObjects(out.effect, 'effect', shapeErrors))
  const [alternatives, d3, u3] = validateAndFilter(caseId, asArrayOfObjects(out.alternatives, 'alternatives', shapeErrors))
  const dropped = d1 + d2 + d3
  const unsourced = u1 + u2 + u3
  const result = {
    technical_problem: sanitize(out.technical_problem ?? ''),
    prior_solution: sanitize(out.prior_solution ?? ''),
    our_solution: sanitize(out.our_solution ?? ''),
    key_innovations: innovation,
    alternatives,
    effect,
    follow_up_questions: asStringArray(out.follow_up_questions, 'follow_up_questions', shapeErrors).slice(0, 3),
    open_risk: asObject(out.open_risk, 'open_risk', shapeErrors),
    trace_dropped: dropped,
    trace_unsourced: unsourced,
    shape_warnings: shapeErrors,
    disclaimer: DISCLAIMER,
  }
  store.saveArtifact(caseId, 'idea_card', result, collectRefs([innovation, effect, alternatives]))
  audit(caseId, 'capture', meta, 'OK',
    `保留${innovation.length + effect.length}条/丢弃${dropped}条幻觉引用/${unsourced}条无引用`)
  return result
}


/** 有立案评估但没通过确认门时，拒绝进入实质工作（产品级硬约束）。 */
function requireIdeaConfirmed(caseId) {
  const assessment = store.getArtifact(caseId, 'idea_assessment')
  if (!assessment) return
  const gates = store.gateStatus(caseId)
  if (gates.IDEA_CONFIRM?.decision !== 'PASS') {
    throw new AgentError('这个案件已有立案评估，但还没确认立项：请让用户点「确认立项，开始工作」（Gate: IDEA_CONFIRM）后再继续')
  }
}

/** 立案评估：只凭一句想法也能跑，不要求素材池。 */
/** 评估里的 3 个问题：统一成 {text, options[], recommended}，兼容旧数据的纯字符串 */
function normalizeQuestions(value, shapeErrors) {
  const list = Array.isArray(value) ? value : (value ? [value] : [])
  const out = []
  for (const item of list) {
    if (typeof item === 'string') {
      const text = item.trim()
      if (text) out.push({ text, options: [], recommended: '' })
      continue
    }
    if (!item || typeof item !== 'object') {
      shapeErrors?.push('questions 里有非对象条目（已丢弃）')
      continue
    }
    const text = String(item.text ?? item.question ?? '').trim()
    if (!text) {
      shapeErrors?.push('questions 有条目缺少 text（已丢弃）')
      continue
    }
    const options = asStringArray(item.options, 'questions.options', shapeErrors).slice(0, 5)
    const recommended = String(item.recommended ?? '').trim()
    out.push({
      text,
      options,
      // recommended 必须在 options 里，否则清空（避免界面上出现"推荐项不在选项里"）
      recommended: options.includes(recommended) ? recommended : '',
    })
    if (out.length >= 3) break
  }
  return out
}

export async function assessIdea(caseId, rawText = '') {
  const ideaCard = store.getArtifact(caseId, 'idea_card')?.content
  const fragments = store.listFragments(caseId)
  const description = String(rawText || ideaCard?.our_solution || ideaCard?.technical_problem
    || fragments.map(item => item.text).join('\n') || '').trim()
  if (!description) {
    throw new AgentError('还没有想法内容：先告诉我要做什么（一句话即可），或先添加素材')
  }

  const system = `你是专利立项顾问。用户可能只给了一句话想法，你要判断这件事值不值得进入专利流程，并给出可执行的下一步。
只输出 JSON：
{
 "verdict": "可进入流程 / 需要补充后进入 / 建议重新定义",
 "one_line": "一句话判断（20 字内）",
 "subject_matter": {"kind":"装置/方法/系统/材料/其他","note":"为什么归到这里"},
 "missing_materials": [
   {"text":"缺什么（≤30 字，只写技术信息：材料/参数/结构/数据）","options":["可直接勾选的具体取值（≤20 字）","另一个取值"]}
 ],
 "directions": [{"type":"装置/方法/系统","title":"建议的保护方向","why":"为什么这么建议"}],
 "questions": [{"text":"需要发明人回答的问题（≤30字）","options":["可直接勾选的回答（≤20字）","另一个取值"],"recommended":"推荐取值，必须是 options 里的一个"}],
 "prior_art_keywords": ["3-6 个用于本地库检索的中文关键词（名词，≤6字，如 传感节点/弱网对时/退避重试）"],
 "risk": {"public_disclosure":"未发现/存在（说明）","prior_art":"未检索（本系统未接入专利库）"},
 "disclaimer": "本评估是流程辅助，不构成法律意见；可专利性结论须由 IPR/代理人判断"
}
规则：
- 只依据用户提供的描述判断，缺信息就放进 missing_materials，不要脑补技术细节
- missing_materials 的 text：≤30 字，只写缺的技术信息本身（材料体系 / 工艺参数 / 结构尺寸 / 对照数据），不要写"用于确定…""以便撰写…"这类目的说明
- 每条 missing_materials 给 2–4 个 options：名词短语或参数写法，≤20 字，可直接勾选
  （好："NTP 校时""重试间隔 30–300 s""漂移上限 5 ms"；坏："建议补充具体的材料体系"、整句描述、重复 text）
- 不要出现"权利要求""独权""从权"这类词：权利要求书由代理律师撰写，评估只到技术方案与保护点
- 至少给 1 条、最多 3 条保护方向；每条要能落地（装置/方法/系统其一）
- questions 最多 3 条，问最影响技术方案完整性的问题；每条给 2–4 个 options 和一个 recommended（必须是 options 之一）
- 这 3 个问题会直接渲染成"勾选 + 填空"卡片，所以 options 要具体可勾选，不要写成开放式提问
- prior_art_keywords 用来查本地国知局库：给 3-6 个名词短语，不要整句，不要编造公开号
- 不要给出授权概率或法律结论`

  const user = `案件 #${caseId}\n研发描述（已脱敏）：\n${sanitize(description.slice(0, 3000))}\n\n现有素材：${fragments.length} 条`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'assess' }))
  } catch (error) {
    audit(caseId, 'assess', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  const directions = (Array.isArray(out.directions) ? out.directions : [])
    .slice(0, 3)
    .map((item, index) => ({
      type: ['装置', '方法', '系统'].includes(item?.type) ? item.type : '方法',
      title: sanitize(item?.title ?? `方向 ${index + 1}`),
      why: sanitize(item?.why ?? ''),
    }))

  const shapeErrors = []
  const missingMaterials = Array.isArray(out.missing_materials)
    ? out.missing_materials
    : (out.missing_materials === undefined || out.missing_materials === null || out.missing_materials === ''
      ? []
      : (shapeErrors.push('missing_materials 应为数组（已包成单元素）'), [out.missing_materials]))
  const result = {
    prompt_version: 2,
    // 评估基于"截至这条消息"的用户输入；之后出现新的用户消息才允许生成九点
    based_on_message_id: store.lastUserMessageId(caseId),
    verdict: asEnum(out.verdict, ['可进入流程', '需要补充后进入', '建议重新定义'], '需要补充后进入', 'verdict', shapeErrors),
    one_line: sanitize(out.one_line ?? ''),
    subject_matter: asObject(out.subject_matter, 'subject_matter', shapeErrors),
    missing_materials: missingMaterials.slice(0, 6).map(item => {
      if (item && typeof item === 'object') {
        return {
          text: sanitize(String(item.text ?? '')).slice(0, 200),
          options: (Array.isArray(item.options) ? item.options : []).map(value => sanitize(String(value)).slice(0, 40)).filter(Boolean).slice(0, 4),
        }
      }
      return { text: sanitize(String(item ?? '')).slice(0, 200), options: [] }
    }).filter(item => item.text),
    directions,
    questions: normalizeQuestions(out.questions, shapeErrors),
    risk: asObject(out.risk, 'risk', shapeErrors),
    shape_warnings: shapeErrors,
    disclaimer: '本评估是流程辅助，不构成法律意见；可专利性结论须由 IPR/代理人判断',
  }

  // 本地库预检索：只查已导入的国知局数据，不调模型、不出报告，给立项判断一个参考
  try {
    const library = bulk.stats()
    const keywords = asStringArray(out.prior_art_keywords, 'prior_art_keywords', []).slice(0, 6)
    if (library.total > 0 && keywords.length) {
      const found = bulk.searchAny(keywords, { limit: 3 })
      result.local_preview = {
        library_total: library.total,
        keywords,
        hits: found.hits.map(hit => ({ doc_id: hit.doc_id, title: hit.title, pub_date: hit.pub_date })),
      }
    }
  } catch { /* 本地库不可用时不影响评估 */ }
  store.saveArtifact(caseId, 'idea_assessment', result)
  audit(caseId, 'assess', meta, 'OK', `${result.verdict}；方向 ${directions.length} 条；缺口 ${result.missing_materials.length} 条`)
  return result
}

/* ---------------------------------------------------------- capability 2 */

export async function buildFeatureTree(caseId, ideaText = null) {

  const { ctx } = materials(caseId)
  const ideaArtifact = store.getArtifact(caseId, 'idea_card')
  const ideaString = ideaArtifact
    ? JSON.stringify(ideaArtifact.content)
    : (ideaText ?? '')
  const system = `你是专利技术特征分析专家。把技术方案拆成一棵三层特征树。这是全系统的中间表示，后续检索/撰写/审核都复用它。
只输出 JSON：
{
 "necessary_features": [
   {"id":"F1","name":"必要特征名","detail":"具体描述","source_refs":["FR-<案件号>-0001"],"confidence":"high"}
 ],
 "optional_features": [
   {"id":"O1","name":"可选特征名","detail":"描述","fallback_for":"可作为哪条必要特征退路","source_refs":[]}
 ],
 "implementation_details": [
   {"id":"D1","name":"实现细节","detail":"具体参数/材料/步骤","source_refs":["FR-<案件号>-0002"]}
 ],
 "upside_variants": [
   {"based_on":"F1","variant":"上位化表述","equivalent":"等效替代方案","avoidance":"竞争者可能规避路径","source_refs":[]}
 ]
}
规则：
- 必要特征 = 缺一不可、决定独权范围；必须可追溯到素材，无法追溯的放进 follow_up。
- 可选特征是答辩退路；实现细节不单独主张保护。
- upside_variants 是上位化扩展，是扩宽保护圈的关键；但不能上位过头导致说明书不支持。
- 每个 source_refs 必须是素材池真实 id。禁止编造数据。`
  const user = `素材池（[]内为真实可引用id）：\n${ctx}\n\nIdea Card：\n${sanitize(ideaString.slice(0, 4000))}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'draft_tree' }))
  } catch (error) {
    audit(caseId, 'draft_tree', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  const shapeErrors = []
  const [necessary, d1, u1] = validateAndFilter(caseId, asArrayOfObjects(out.necessary_features, 'necessary_features', shapeErrors))
  const [optional, d2, u2] = validateAndFilter(caseId, asArrayOfObjects(out.optional_features, 'optional_features', shapeErrors))
  const [details, d3, u3] = validateAndFilter(caseId, asArrayOfObjects(out.implementation_details, 'implementation_details', shapeErrors))
  const [variants, d4, u4] = validateAndFilter(caseId, asArrayOfObjects(out.upside_variants, 'upside_variants', shapeErrors))
  const dropped = d1 + d2 + d3 + d4
  const unsourced = u1 + u2 + u3 + u4
  const result = {
    necessary_features: necessary,
    optional_features: optional,
    implementation_details: details,
    upside_variants: variants,
    trace_dropped: dropped,
    trace_unsourced: unsourced,
    shape_warnings: shapeErrors,
    note: '必要特征→独立权利要求；可选特征→从属梯度与答辩退路；实现细节→实施例。',
  }
  store.saveArtifact(caseId, 'feature_tree', result, collectRefs([necessary, optional, details, variants]))
  audit(caseId, 'draft_tree', meta, 'OK', `必要${necessary.length}/可选${optional.length}/细节${details.length}，丢弃${dropped}条`)
  return result
}


const NUM_UNIT_RE = /(\d+(?:\.\d+)?)\s*(℃|°C|%|min|分钟|小时|秒|nm|μm|um|mm|cm|kPa|MPa|Pa|mL|L|rpm|s\b|h\b)/g

/** 把模型给的 inferences 归一化，并按「输入里没有 + 后面没标 ※」自动补标。 */
export function annotateInferences(result, sourceText) {
  const inferences = []
  const seen = new Map()
  for (const item of Array.isArray(result.inferences) ? result.inferences : []) {
    const id = String(item?.id ?? '').trim()
    const value = String(item?.value ?? '').trim()
    if (!/^※\d+$/.test(id) || !value) continue
    if (seen.has(id)) continue
    seen.set(id, true)
    inferences.push({
      id,
      field: String(item?.field ?? ''),
      value,
      basis: sanitize(item?.basis ?? '模型未说明依据'),
      auto: false,
    })
  }

  const source = String(sourceText ?? '')
  // 用「最大编号 + 1」，否则删掉中间项后会与存活项撞号
  let next = inferences.reduce((max, item) => Math.max(max, Number(item.id.slice(1)) || 0), 0) + 1
  const fields = ['background', 'invention_content', 'embodiments', 'drawings']
  for (const field of fields) {
    const text = String(result[field] ?? '')
    if (!text) continue
    let patched = text
    // 从后往前替换，避免位置偏移
    const matches = [...patched.matchAll(NUM_UNIT_RE)]
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index]
      const token = match[0]
      const end = match.index + token.length
      const tail = patched.slice(end, end + 12)
      if (tail.replace(/^\s+/, '').startsWith('※')) continue
      if (source.includes(token)) continue
      const id = `※${next}`
      next += 1
      patched = `${patched.slice(0, end)}${id}${patched.slice(end)}`
      inferences.push({ id, field, value: token.trim(), basis: '模型未说明依据，系统自动补标', auto: true })
    }
    result[field] = patched
  }
  result.inferences = inferences
  return result
}

/* ---------------------------------------------------------- capability 3 */

export async function draftDisclosure(caseId) {

  const treeArtifact = store.getArtifact(caseId, 'feature_tree')
  if (!treeArtifact) throw new AgentError('尚未生成特征树：请先执行特征树拆解')
  const { ctx } = materials(caseId)
  const ideaArtifact = store.getArtifact(caseId, 'idea_card')
  const tree = safeJsonForPrompt(treeArtifact.content, 5000)
  const idea = ideaArtifact ? JSON.stringify(ideaArtifact.content) : ''
  const system = `你是专利交底书撰写助手。基于特征树生成交底书草案。
只输出 JSON：
{
 "technical_field":"技术领域",
 "background":"背景技术（现有方案缺陷）",
 "invention_content":"发明内容（技术问题+技术方案+有益效果）",
 "drawings":"附图说明",
 "embodiments":"具体实施方式",
 "title":"发明名称（一种基于X的Y方法/结构）",
 "drawbacks":[{"a":"缺点","b":"具体表现（带数字/现象）"}],
 "problems":[{"a":"如何……？（疑问句）"}],
 "steps":[{"a":"步骤名","b":"怎么做（整段，带条件）","c":"公式或关键参数（可空）"}],
 "benefits":[{"a":"优点（带对比数据）","b":"为什么能这样（机理）"}],
 "keypoints":[{"a":"保护点（参数区间/结构/材料组合）"}],
 "figures":[{"a":"图 1","b":"图名与内容"}],
 "self_check":[
   {"item":"检查项","status":"PASS/WARN/FAIL","detail":"说明","source_refs":[]}
 ],
 "pending":["需要发明人补充的内容，不要编造"],
 "inferences":[{"id":"※1","field":"embodiments","value":"30–300 s","basis":"同类对时方案常见间隔区间"}]
}
铁律：
- 按「九步」填写：发明名称 / 技术领域 / 现有技术缺点（≥3 条，写具体现象）/ 要解决的技术问题（3 条疑问句）/ 技术方案步骤（≥3 步，带参数）/ 与现有技术相比的优点（3–5 点，尽量有对比数据）/ 关键点与保护点（≥2 条）/ 附图。
- 每条缺点与每条优点尽量对应，形成闭环。
- 不写权利要求：权利要求书由代理律师撰写，交底书只写到「技术关键点与保护点」。
- 每个有益效果必须有素材支撑（source_refs），没有就写进 pending，禁止编造实验数值。
- 自检必须检查：独权特征是否都有说明书支撑、是否把非必要特征写进独权、术语是否一致。
- 这是草案，签署权在发明人+IPR。`
  const user = `素材池（[]内为真实可引用id）：\n${ctx}\n\n特征树 IR：\n${tree}\n\nIdea Card：\n${sanitize(idea.slice(0, 2500))}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'draft' }))
  } catch (error) {
    audit(caseId, 'draft', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  const [checks, dropped] = validateAndFilter(caseId, out.self_check ?? [])
  const rows = (value, keys) => (Array.isArray(value) ? value : []).map(item => {
    const row = {}
    for (const key of keys) row[key] = sanitize(String(item?.[key] ?? '').slice(0, 600))
    return row
  }).filter(row => Object.values(row).some(Boolean))

  const result = {
    title: sanitize(out.title ?? ''),
    drawbacks: rows(out.drawbacks, ['a', 'b']),
    problems: rows(out.problems, ['a']),
    steps: rows(out.steps, ['a', 'b', 'c']),
    benefits: rows(out.benefits, ['a', 'b']),
    keypoints: rows(out.keypoints, ['a']),
    figures: rows(out.figures, ['a', 'b']),
    technical_field: sanitize(out.technical_field ?? ''),
    background: sanitize(out.background ?? ''),
    invention_content: sanitize(out.invention_content ?? ''),
    drawings: sanitize(out.drawings ?? ''),
    embodiments: sanitize(out.embodiments ?? ''),
    claims: out.claims ?? { independent: [], dependent: [] },
    self_check: checks,
    pending: out.pending ?? [],
    trace_dropped: dropped,
    disclaimer: '草案仅供发明人确认，不构成法律意见；技术事实与效果数据须由发明人核实。',
  }
  // 数字申报：与素材比对，给未标注的推断值补 ※n
  const sourceText = `${ctx}\n${tree}`
  annotateInferences(result, sourceText)

  // 规则自检（离线、确定性）：与模型自评并列，标注来源
  const styleAudit = auditStyle(result)
  result.style_check = styleAudit
  result.self_check = [...(Array.isArray(result.self_check) ? result.self_check : []), ...toSelfCheckItems(styleAudit)]

  store.saveArtifact(caseId, 'disclosure', result, treeArtifact.source_refs ?? [])
  audit(caseId, 'draft', meta, 'OK', `交底书生成，自检${checks.length}项，pending ${result.pending.length}`)
  return result
}

/* ---------------------------------------------------------- capability 4 */

export async function reviewDraft(caseId, agencyDraft) {
  const treeArtifact = store.getArtifact(caseId, 'feature_tree')
  if (!treeArtifact) throw new AgentError('缺少特征树，无法做漏项比对')
  const { ctx } = materials(caseId)
  const tree = safeJsonForPrompt(treeArtifact.content, 5000)
  const system = `你同时扮演两个角色审核代理人起草的申请文件：
角色A Reviewer（模拟审查员）：挑新颖性/创造性/清楚性/支持性/单一性/必要特征缺失。
角色B Infringer（模拟竞争对手）：找最省事的规避路径。

只输出 JSON：
{
 "issues":[
   {"severity":"高/中/低","role":"Reviewer/Infringer","category":"必要特征缺失/支持性/单一性/规避风险等",
    "description":"问题描述","law_basis":"可能涉及的法条（仅作提示）",
    "suggestion":"建议修改","reason":"理由","confidence":"high/medium/low"}
 ],
 "missing_from_tree":["交底书/特征树里有但代理稿没写的内容"],
 "summary":"总体判断"
}
规则：
- 输出「问题清单」而不是改好的稿子；让人做判断。
- 每个法律判断标注 confidence，不得直接下法律结论。
- 必查三项：①独权是否漏交底书关键特征 ②说明书是否覆盖所有权利要求特征 ③非必要特征是否误入独权。`
  const user = `特征树 IR：\n${tree}\n\n素材池摘要：\n${sanitize(ctx.slice(0, 3000))}\n\n待审核的代理稿：\n${sanitize(String(agencyDraft).slice(0, 8000))}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'review' }))
  } catch (error) {
    audit(caseId, 'review', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  const shapeErrors = []
  // 模型可能把 issues 写成一段话：归一成对象数组，下游 .map 不会再崩
  const issues = asArrayOfObjects(out.issues, 'issues', shapeErrors).map(item => ({
    ...item,
    law_basis: `${item.law_basis ?? ''}（待 IPR/代理人确认）`,
  }))
  const result = {
    issues,
    missing_from_tree: asStringArray(out.missing_from_tree, 'missing_from_tree', shapeErrors),
    summary: sanitize(out.summary ?? ''),
    shape_warnings: shapeErrors,
    disclaimer: '所有法律判断均待 IPR/代理人确认，本系统不提供法律意见。',
  }
  store.saveArtifact(caseId, 'review_report', result)
  audit(caseId, 'review', meta, 'OK', `问题${issues.length}条`)
  return result
}

/* ---------------------------------------------------------- capability 5 */

export async function analyzeOa(caseId, oaText, options = {}) {
  const treeArtifact = store.getArtifact(caseId, 'feature_tree')
  if (!treeArtifact) throw new AgentError('缺少特征树，无法做特征映射')
  const noticeDate = String(options.notice_date ?? options.noticeDate ?? '').trim()
  if (!noticeDate) {
    throw new AgentError('缺少通知书发文日 notice_date（YYYY-MM-DD）。期限必须以通知书为准，系统不会用“今天+4个月”代替。')
  }
  const { ctx } = materials(caseId)
  const tree = safeJsonForPrompt(treeArtifact.content, 5000)
  const disclosure = store.getArtifact(caseId, 'disclosure')?.content
  const claims = disclosure?.claims ?? {}
  const filing = originalFilingText(disclosure, claims)
  const hits = store.listSearchHits(caseId)
  const prior = priorart.formatHitsForPrompt(hits, 16)
  const system = `你是 OA（审查意见通知书）解读专家。研发看不懂、IPR 没时间，你需要把审查员的论证结构显式还原。
只输出 JSON：
{
 "notice_type":"一次/二次/N次通知书",
 "statutes":["22.2 新颖性","22.3 创造性","26.4 支持性","33 超范围等，逐条列出"],
 "logic_chains":[
   {"claim":"被质疑的权利要求",
    "chain":["对比文件1公开A+B","对比文件2公开C","本领域技术人员有动机结合","因此权1不具创造性"],
    "weak_point":"逻辑链最薄弱处（通常是结合动机）"}
 ],
 "feature_matrix":[
   {"feature_id":"F1","feature_name":"","d1":"公开/未公开/部分公开","d1_location":"原文位置或空",
    "d2":"","d2_location":"","note":""}
 ],
 "arguable_points":[
   {"examiner_claim":"审查员主张","our_angle":"反驳角度","evidence_needed":"需要什么证据"}
 ],
 "disclaimer":"这是审查辅助分析，不构成法律意见"
}
规则：
- 绝不把「审查员说有」当成「确实有」：feature_matrix 的 location 必须来自通知书原文，不得脑补。
- 不得给出授权概率、胜诉概率或 win_estimate 一类伪装把握度的字段。
- 修改建议必须能在原申请文件中找到依据（专利法第三十三条）。`
  const user = [
    `特征树 IR：\n${tree}`,
    filing ? `原申请文件（权利要求+说明书摘要，已脱敏）：\n${sanitize(filing.slice(0, 6000))}` : '',
    prior ? `已导入对比文件：\n${sanitize(prior)}` : '',
    `素材池：\n${sanitize(ctx.slice(0, 2500))}`,
    `OA 通知书全文：\n${sanitize(String(oaText).slice(0, 12000))}`,
  ].filter(Boolean).join('\n\n')
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'prosecute', caseId }))
  } catch (error) {
    audit(caseId, 'prosecute', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  const shapeErrors = []
  const located = verifyOaLocations(asArrayOfObjects(out.feature_matrix, 'feature_matrix', shapeErrors), oaText)
  const arguable = asArrayOfObjects(out.arguable_points, 'arguable_points', shapeErrors).map(item => {
    const row = { ...item }
    delete row.win_estimate
    delete row.winEstimate
    delete row.grant_probability
    return {
      examiner_claim: asText(row.examiner_claim),
      our_angle: asText(row.our_angle),
      evidence_needed: asText(row.evidence_needed),
    }
  })
  const result = {
    notice_type: asString(out.notice_type, 'notice_type', shapeErrors),
    notice_date: noticeDate,
    statutes: asStringArray(out.statutes, 'statutes', shapeErrors),
    logic_chains: asArrayOfObjects(out.logic_chains, 'logic_chains', shapeErrors),
    feature_matrix: located.matrix,
    arguable_points: arguable,
    location_dropped: located.dropped,
    shape_warnings: shapeErrors,
    disclaimer: '本分析为审查辅助，不构成法律意见；须由 IPR/代理人核对原文后决策。',
  }
  store.saveArtifact(caseId, 'oa_report', result)

  const noticeType = String(options.notice_type ?? options.noticeType ?? '').trim() || result.notice_type
  result.notice_type = noticeType || result.notice_type
  const dueInfo = computeOaDueDate(noticeDate, result.notice_type)
  if (!store.listDeadlines(caseId).some(row => row.kind === 'OA_REPLY' && !row.completed_at)) {
    store.addDeadline(caseId, {
      kind: 'OA_REPLY',
      label: `答复第${result.notice_type || ''}通知书（按发文日+${dueInfo.months}个月）`,
      due_date: dueInfo.due_date,
      note: dueInfo.note,
      source: 'auto',
    })
    result.deadline_created = dueInfo.due_date
    result.deadline_months = dueInfo.months
  }
  audit(caseId, 'prosecute', meta, 'OK', `逻辑链${result.logic_chains.length}，可争辩点${result.arguable_points.length}`)
  return result
}

export async function planSearch(caseId) {
  requireIdeaConfirmed(caseId)
  const treeArtifact = store.getArtifact(caseId, 'feature_tree')
  if (!treeArtifact) throw new AgentError('缺少特征树，无法生成检索策略')
  const tree = safeJsonForPrompt(treeArtifact.content, 5000)
  const system = `你是专利检索策略助手。基于特征树生成多轮检索计划。
只输出 JSON：
{
 "query_groups":[{"features":["F1","F2"],"keywords_cn":[],"keywords_en":[],"ipc_cpc":[]}],
 "non_patent_sources":[],
 "feature_mapping_template":{"rows":["F1"],"cols":["D1","D2"],"note":"逐格填写是否公开+原文段落号"}
}
规则：
- 每个必要特征都要生成关键词组和 IPC/CPC 分类号建议。
- 必须包含非专利文献检索维度（论文/标准/产品手册）。
- 不要编造具体公开号；本系统未接入专利库，只输出检索计划，由人去执行检索。`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, `特征树：\n${tree}`, { stage: 'search' }))
  } catch (error) {
    audit(caseId, 'search', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }
  const result = {
    query_groups: out.query_groups ?? [],
    non_patent_sources: out.non_patent_sources ?? [],
    feature_mapping_template: out.feature_mapping_template ?? {},
    note: '本系统未接入商用专利库；检索计划由人执行，禁止编造对比文件公开号。',
  }
  store.saveArtifact(caseId, 'search_plan', result)
  audit(caseId, 'search', meta, 'OK', `查询组${result.query_groups.length}`)
  return result
}


/* ---------------------------------------------------------- capability 7 */

/**
 * 结构化修改意见。产物是「可追踪的待办」，不是改好的稿子——
 * Agent 提意见，人决定采纳与否。
 */
export async function proposeRevisions(caseId) {
  const tree = store.getArtifact(caseId, 'feature_tree')
  const disclosure = store.getArtifact(caseId, 'disclosure')
  const anchors = store.getArtifact(caseId, 'tree_anchors')
  const diff = store.getArtifact(caseId, 'agency_diff')
  const oa = store.getArtifact(caseId, 'oa_report')

  const context = [
    tree ? `特征树：${JSON.stringify(tree.content).slice(0, 2500)}` : '',
    disclosure ? `交底书：${JSON.stringify(disclosure.content).slice(0, 2500)}` : '',
    anchors ? `锚定溯源：${JSON.stringify(anchors.content?.summary ?? {}).slice(0, 600)}` : '',
    diff ? `代理稿比对：${JSON.stringify(diff.content).slice(0, 1200)}` : '',
    oa ? `OA 解读：${JSON.stringify(oa.content).slice(0, 1200)}` : '',
  ].filter(Boolean).join('\n\n')

  if (!context.trim()) {
    throw new AgentError('案件还没有可审的产物：先生成特征树或交底书，再来要修改意见')
  }

  const system = `你是专利修改顾问。基于案件现有产物，列出可执行的修改意见。
只输出 JSON：
{"items":[{"id":"R1","severity":"高/中/低","target":"独权/从权/说明书/特征树/附图/检索",
 "title":"一句话问题","suggestion":"具体怎么改","why":"依据（引用产物里的原文要点）","blocks":["受影响的权利要求或段落"]}]}
规则：
- 最多 8 条，按严重度排序，先列会致命的问题
- 每条必须能落地：说清改哪个对象、改成什么样
- 依据不足时在 why 里写明"依据不足，需人工确认"，不要编造
- 这是修改建议，不构成法律意见`

  const user = `案件 #${caseId}\n\n${sanitize(context.slice(0, 7000))}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'review', maxTokens: 3200 }))
  } catch (error) {
    audit(caseId, 'revisions', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  const items = (Array.isArray(out.items) ? out.items : [])
    .slice(0, 8)
    .map((item, index) => ({
      id: String(item?.id ?? `R${index + 1}`),
      severity: ['高', '中', '低'].includes(item?.severity) ? item.severity : '中',
      target: sanitize(item?.target ?? ''),
      title: sanitize(item?.title ?? ''),
      suggestion: sanitize(item?.suggestion ?? ''),
      why: sanitize(item?.why ?? ''),
      blocks: Array.isArray(item?.blocks) ? item.blocks.map(String) : [],
    }))
    .filter(item => item.title || item.suggestion)

  const result = {
    items,
    summary: {
      total: items.length,
      high: items.filter(item => item.severity === '高').length,
      at: store.now(),
    },
    disclaimer: '修改建议由 Agent 提出，是否采纳由人决定；不构成法律意见。',
  }
  store.saveArtifact(caseId, 'revision_plan', result)
  audit(caseId, 'revisions', meta, 'OK', `意见 ${items.length} 条（高 ${result.summary.high}）`)
  return result
}


/* ---------------------------------------------------------- capability 8 */

/**
 * 检索报告：特征 × 对比文件矩阵。只依据导入文件的摘要与权利要求节选判断，
 * 两者都没写的一律"未公开"，不推测；没有命中就如实写"未检索到"。
 */
export async function buildResearchReport(caseId) {
  requireIdeaConfirmed(caseId)
  const treeArtifact = store.getArtifact(caseId, 'feature_tree')
  if (!treeArtifact) throw new AgentError('缺少特征树：先拆特征树，再做检索报告')
  const hits = store.listSearchHits(caseId)
  if (!hits.length) {
    throw new AgentError('还没有检索结果：请先导入国知局/EPO 的检索结果（patent_import_search），再生成报告')
  }

  const features = (treeArtifact.content?.necessary_features ?? [])
    .map(item => `${item.id} ${item.name}：${item.detail ?? ''}`).join('\n')
  const covered = Math.min(hits.length, 20)
  const pool = priorart.formatHitsForPrompt(hits, covered)
  const abstractById = new Map(hits.map(hit => [hit.doc_id, String(hit.abstract ?? '')]))
  const claimsById = new Map(hits.map(hit => [hit.doc_id, String(hit.claims ?? '')]))

  const system = `你是专利检索分析助手。给定技术特征与已检出的对比文件（只有著录项、摘要与权利要求节选），逐特征判断是否被公开。
只输出 JSON：
{"rows":[{"feature_id":"F1","feature_name":"","cells":[{"doc_id":"CN112345678A","status":"公开/部分公开/未公开","evidence":"摘要或权利要求节选原文片段（未公开则留空）"}]}],
 "risk_notes":["针对高相关文件的风险提示，最多5条"],
 "conclusion":"在已导入的摘要与权要样本中未发现密切相关文件 / 存在需要规避的文件 / 需进一步检索（当前仅覆盖摘要与权要节选）",
 "next_queries":["建议补充的检索式，最多3条"]}
规则：
- 只能用给定文件的摘要与权利要求节选判断；两者都没写就判"未公开"，不要推测说明书内容
- evidence 必须逐字来自该文件的摘要或权利要求节选，不得改写；对不上的系统会丢弃
- 不得编造公开号或引入未给出的文件
- 不得写“全库未检索到”或“检索完毕无相关文献”；只能基于本次导入的样本下结论
- 结论不确定时写"需进一步检索"，不要给授权概率`

  const user = `特征（必要特征）：\n${sanitize(features.slice(0, 3000))}\n\n对比文件（本次覆盖 ${covered}/${hits.length} 篇，含摘要与权要节选）：\n${sanitize(pool)}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'search', maxTokens: 3600, caseId }))
  } catch (error) {
    audit(caseId, 'research', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  const known = new Set(hits.map(hit => hit.doc_id))
  let evidenceDropped = 0
  const rows = (Array.isArray(out.rows) ? out.rows : []).map(row => ({
    feature_id: String(row?.feature_id ?? ''),
    feature_name: asText(row?.feature_name),
    cells: (Array.isArray(row?.cells) ? row.cells : [])
      .filter(cell => known.has(String(cell?.doc_id ?? '')))
      .map(cell => {
        const evidence = asText(cell?.evidence, 300)
        const haystack = `${abstractById.get(String(cell.doc_id)) || ''}
${claimsById.get(String(cell.doc_id)) || ''}`
        const status = ['公开', '部分公开', '未公开'].includes(cell?.status) ? cell.status : '未公开'
        if (evidence && !haystack.includes(evidence)) {
          evidenceDropped += 1
          return { doc_id: String(cell.doc_id), status: '未公开', evidence: '' }
        }
        if ((status === '公开' || status === '部分公开') && !evidence) {
          evidenceDropped += 1
          return { doc_id: String(cell.doc_id), status: '未公开', evidence: '' }
        }
        return { doc_id: String(cell.doc_id), status, evidence }
      }),
  }))

  let conclusion = asText(out.conclusion) || '需进一步检索（当前仅覆盖摘要样本）'
  if (/未检索到相关文件|全库|检索完毕/.test(conclusion)) {
    conclusion = `在已导入的 ${covered} 篇摘要与权要样本中未发现可确认的密切相关公开；未覆盖全文与未导入文献，需进一步检索`
  }

  const result = {
    rows,
    hits: hits.map(hit => ({ doc_id: hit.doc_id, title: hit.title, applicants: hit.applicants, pub_date: hit.pub_date, url: hit.url })),
    risk_notes: asStringArray(out.risk_notes, 'risk_notes', []).slice(0, 5).map(value => asText(value)),
    conclusion,
    next_queries: asStringArray(out.next_queries, 'next_queries', []).slice(0, 3),
    evidence_dropped: evidenceDropped,
    coverage: { abstracts_used: covered, abstracts_total: hits.length },
    summary: {
      features: rows.length,
      documents: hits.length,
      disclosed: rows.reduce((sum, row) => sum + row.cells.filter(cell => cell.status !== '未公开').length, 0),
      at: store.now(),
    },
    disclaimer: `本报告只基于本次导入的对比文件摘要（覆盖 ${covered}/${hits.length} 篇），未接入专利库全量/全文；不构成法律意见。`,
  }
  store.saveArtifact(caseId, 'research_report', result)
  audit(caseId, 'research', meta, 'OK', `特征${rows.length}×文件${hits.length}，命中${result.summary.disclosed}`)
  return result
}

/** 导入检索结果（不需要任何账号）。 */
export function importSearchResults(caseId, text, source = 'manual') {
  const result = priorart.importHits(caseId, text, source)
  if (!result.saved) {
    throw new AgentError(result.note ?? '没有识别到可导入的公开号')
  }
  audit(caseId, 'import_search', { model: '' }, 'OK', `导入 ${result.saved} 条，跳过 ${result.skipped}`)
  return { ...result, hits: store.listSearchHits(caseId).map(hit => ({ doc_id: hit.doc_id, title: hit.title })) }
}


/* ---------------------------------------------------------- capability 9 */

/**
 * 律师/代理人意见回流：把自由文本（邮件、批注、Word）变成可追踪的修改项。
 * 只做结构化，不改稿；每条必须带对方原话，避免我们替他解释。
 */
export async function ingestAttorneyFeedback(caseId, text) {
  const source = String(text ?? '').trim()
  if (!source) throw new AgentError('没有意见内容：请粘贴律师邮件/批注，或上传 .docx')

  const disclosure = store.getArtifact(caseId, 'disclosure')
  const claims = disclosure?.content?.claims ?? {}
  const context = [
    claims.independent?.length ? `当前独立权利要求：\n${claims.independent.join('\n')}` : '',
    claims.dependent?.length ? `当前从属权利要求：\n${claims.dependent.slice(0, 6).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')

  const system = `你是专利代理意见解析助手。把代理人/律师的自由文本意见拆成可执行的修改项。
只输出 JSON：
{"items":[{"id":"A1","severity":"高/中/低","target":"独权/从权/说明书/附图/检索/流程",
 "title":"一句话概括这条意见","suggestion":"要我们做什么（具体到对象）","source_quote":"对方原话（逐字，不超过120字）","blocks":["影响的权利要求号"]}],
 "summary":"总体判断一句话",
 "open_questions":["需要向代理人确认的问题，最多3条"]}
规则：
- 一条意见一个 item，不要合并；对方没说的不要臆测
- source_quote 必须逐字来自输入文本
- 最多 12 条，按严重度排序
- 只做解析，不替代理人下法律结论`

  const user = `${context ? `${context}\n\n` : ''}代理人/律师意见原文：\n${sanitize(source.slice(0, 8000))}`
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'review', maxTokens: 3200 }))
  } catch (error) {
    audit(caseId, 'feedback', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 12).map((item, index) => ({
    id: String(item?.id ?? `A${index + 1}`),
    severity: ['高', '中', '低'].includes(item?.severity) ? item.severity : '中',
    target: sanitize(item?.target ?? ''),
    title: sanitize(item?.title ?? ''),
    suggestion: sanitize(item?.suggestion ?? ''),
    source_quote: sanitize(String(item?.source_quote ?? '').slice(0, 120)),
    blocks: Array.isArray(item?.blocks) ? item.blocks.map(String) : [],
  })).filter(item => item.title || item.suggestion)

  const result = {
    items,
    summary: sanitize(out.summary ?? ''),
    open_questions: asStringArray(out.open_questions, 'open_questions', []).slice(0, 3),
    source_excerpt: sanitize(source.slice(0, 600)),
    at: store.now(),
    summary_stats: { total: items.length, high: items.filter(item => item.severity === '高').length },
    disclaimer: '意见解析由 Agent 完成，是否采纳由人决定；法律判断以代理人/律师原文为准。',
  }
  store.saveArtifact(caseId, 'attorney_feedback', result)
  audit(caseId, 'feedback', meta, 'OK', `解析 ${items.length} 条（高 ${result.summary_stats.high}）`)
  return result
}


/* --------------------------------------------------------- capability 10 */

/**
 * 答复意见书：基于 OA 解读生成「修改对照表 + 意见陈述」。
 *
 * 只写"可以怎么答"，不承诺结果；每条争辩都要能落到原文或对比文件的差异上。
 */
export async function draftResponse(caseId) {
  requireIdeaConfirmed(caseId)
  const oa = store.getArtifact(caseId, 'oa_report')?.content
  if (!oa) throw new AgentError('还没有 OA 解读：先粘贴审查意见通知书做解读（analyze_oa），再生成答复意见书')

  const tree = store.getArtifact(caseId, 'feature_tree')?.content
  const disclosure = store.getArtifact(caseId, 'disclosure')?.content ?? {}
  const claims = disclosure?.claims ?? {}
  const amendments = store.listAmendments(caseId)
  const filing = originalFilingText(disclosure, claims)
  const hits = store.listSearchHits(caseId)
  const prior = priorart.formatHitsForPrompt(hits, 16)

  const context = [
    oa.notice_type ? `通知书类型：${oa.notice_type}` : '',
    oa.notice_date ? `通知书发文日：${oa.notice_date}` : '',
    Array.isArray(oa.statutes) && oa.statutes.length ? `涉及条款：${oa.statutes.join('、')}` : '',
    claims.independent?.length ? `当前独立权利要求：\n${claims.independent.join('\n')}` : '',
    claims.dependent?.length ? `当前从属权利要求：\n${claims.dependent.slice(0, 12).join('\n')}` : '',
    disclosure.technical_field ? `技术领域：${disclosure.technical_field}` : '',
    disclosure.background ? `背景技术：\n${String(disclosure.background).slice(0, 2000)}` : '',
    disclosure.invention_content ? `发明内容：\n${String(disclosure.invention_content).slice(0, 3000)}` : '',
    disclosure.embodiments ? `具体实施方式：\n${String(disclosure.embodiments).slice(0, 2000)}` : '',
    tree?.necessary_features?.length
      ? `必要特征：\n${tree.necessary_features.map(item => `${item.id} ${item.name}：${item.detail ?? ''}`).join('\n')}`
      : '',
    prior ? `对比文件 D1/D2（已导入摘要）：\n${prior}` : '',
    amendments.length ? `已记录的修改：\n${amendments.map(item => `${item.claim_no}：${item.after_text}`).join('\n')}` : '',
    (Array.isArray(oa.logic_chains) && oa.logic_chains.length)
      ? `审查逻辑链：\n${oa.logic_chains.map(chain => `- ${chain?.claim ?? ''}：${Array.isArray(chain?.chain) ? chain.chain.join(' → ') : ''}`).join('\n')}`
      : '',
    (Array.isArray(oa.arguable_points) && oa.arguable_points.length)
      ? `可争辩点：\n${oa.arguable_points.map(point => `- ${point?.examiner_claim ?? ''} → ${point?.our_angle ?? ''}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n\n')

  const system = `你是专利答复撰写助手。基于审查意见解读与原申请文件，起草答复意见书的骨架：修改对照表 + 意见陈述。
只输出 JSON：
{
 "amendments":[{"claim":"权利要求 1","original":"修改前原文（可只写关键限定）","amended":"修改后全文","basis":"修改依据（必须能在原说明书/原权利要求中定位的原文短语）"}],
 "arguments":[{"examiner_claim":"审查员的观点","our_position":"我方立场（一句话）","reasoning":"论证（引对比文件原文差异，不要空话）","evidence":"需要的证据/实验数据"}],
 "conclusion":"答复结论（简短）",
 "risks":["答复中的风险点，最多3条"]
}
规则：
- 修改必须符合专利法第三十三条：不得超出原说明书和权利要求书记载的范围；basis 必须是原申请文件中的原文依据
- 论证落到"对比文件没公开什么"，不要只说"具有创造性"
- 不要给授权概率；结论不确定就写"待与代理人确认"`

  const user = sanitize(context.slice(0, 12000))
  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(system, user, { stage: 'prosecute', maxTokens: 4200, caseId }))
  } catch (error) {
    audit(caseId, 'response', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  const shapeErrors = []
  const outAmendments = asArrayOfObjects(out.amendments, 'amendments', shapeErrors).slice(0, 12)
  const outArguments = asArrayOfObjects(out.arguments, 'arguments', shapeErrors).slice(0, 8)
  let basisDropped = 0
  const keptAmendments = []
  for (const item of outAmendments) {
    const claim = asText(item.claim)
    const amended = asText(item.amended)
    const basis = asText(item.basis)
    const original = asText(item.original)
    if (!claim || !amended) continue
    const basisOk = locateInOriginal(basis, filing, { minLen: 4 }) || locateInOriginal(amended, filing, { minLen: 8 })
    if (!basisOk) {
      basisDropped += 1
      continue
    }
    keptAmendments.push({ claim, original, amended, basis })
  }
  const result = {
    amendments: keptAmendments,
    arguments: outArguments.map(item => ({
      examiner_claim: asText(item.examiner_claim),
      our_position: asText(item.our_position),
      reasoning: asText(item.reasoning),
      evidence: asText(item.evidence),
    })).filter(item => item.examiner_claim || item.our_position),
    conclusion: asText(out.conclusion) || '待与代理人确认',
    risks: asStringArray(out.risks, 'risks', shapeErrors).slice(0, 3).map(value => asText(value)),
    basis_dropped: basisDropped,
    shape_warnings: shapeErrors,
    summary_stats: {
      amendments: keptAmendments.length,
      arguments: outArguments.length,
      basis_dropped: basisDropped,
    },
    disclaimer: '本答复为草案，须由代理人/律师定稿；不得直接提交。修改已按第三十三条做原文定位校验，未通过的条目已丢弃。',
    at: store.now(),
  }
  store.saveArtifact(caseId, 'response_draft', result, [], true)
  audit(caseId, 'response', meta, 'OK', `修改 ${result.amendments.length} 项，论证 ${result.arguments.length} 条，丢弃无依据 ${basisDropped}`)
  return result
}


/* --------------------------------------------------------- capability 11 */

/**
 * 自动检索：把检索计划（或用户给的关键词）交给已注册的数据源执行，
 * 结果直接入库成 search_hits，供 buildResearchReport 复用。
 */
export async function runSearch(caseId, input = {}) {  const plan = store.getArtifact(caseId, 'search_plan')?.content
  const groups = Array.isArray(plan?.query_groups) ? plan.query_groups : []
  const collect = key => groups.flatMap(group => (Array.isArray(group?.[key]) ? group[key] : []))

  const keywords = (Array.isArray(input.keywords) ? input.keywords : collect('keywords_cn')).map(String).slice(0, 8)
  const keywordsEn = (Array.isArray(input.keywordsEn) ? input.keywordsEn : collect('keywords_en')).map(String).slice(0, 8)
  const ipc = (Array.isArray(input.ipc) ? input.ipc : collect('ipc_cpc')).map(String).slice(0, 4)
  if (!keywords.length && !keywordsEn.length) {
    throw new AgentError('没有关键词：先做「检索策略」（plan_search），或直接给出 keywords')
  }

  const result = await priorart.search({ keywords, keywordsEn, ipc, applicant: input.applicant ?? '' }, { limit: input.limit ?? 25 })
  if (!result.ok) throw new AgentError(result.note ?? '检索失败（未接入数据源或配置缺失）')
  if (!result.hits.length) return { ok: true, imported: 0, total: 0, note: '数据源没有返回可用的公开号' }

  let imported = 0
  for (const hit of result.hits) {
    store.addSearchHit(caseId, hit)
    imported += 1
  }
  audit(caseId, 'run_search', { model: '' }, 'OK', `召回 ${imported} 条`)
  return { ok: true, imported, total: result.hits.length, hits: store.listSearchHits(caseId).map(item => ({ doc_id: item.doc_id, title: item.title })) }
}

/**
 * 0 命中 / 检索未执行时的报告：记录检索式与原因，不编造对比文件。
 * 目的是让"检索过但没命中"也能成为一份可交付的报告，而不是把流程卡死。
 */
export function buildNoHitReport(caseId, reason = '') {
  requireIdeaConfirmed(caseId)
  const plan = store.getArtifact(caseId, 'search_plan')?.content
  const tree = store.getArtifact(caseId, 'feature_tree')?.content
  const features = (tree?.necessary_features ?? []).map(item => ({
    feature_id: String(item.id ?? ''),
    feature_name: String(item.name ?? ''),
    cells: [],
  }))
  const queries = (Array.isArray(plan?.query_groups) ? plan.query_groups : [])
    .flatMap(group => (Array.isArray(group?.queries) ? group.queries : []))
    .map(String)
    .filter(Boolean)
    .slice(0, 6)
  const result = {
    rows: features,
    hits: [],
    no_hits: true,
    search_status: reason ? 'not_run' : 'no_results',
    search_error: reason || '',
    conclusion: reason
      ? `本次未完成检索（${reason}）；报告按「0 命中」记录`
      : '本次检索式在已导入样本中 0 命中',
    risk_notes: [
      '0 命中不代表全库没有相关文献：本次只覆盖已导入的数据源与检索式',
      '建议扩展检索式或补同义词，再换用国知局数据 / EPO OPS 重跑',
    ],
    next_queries: queries,
    coverage: { abstracts_used: 0, abstracts_total: 0 },
    summary: { features: features.length, documents: 0, disclosed: 0, at: store.now() },
    disclaimer: '本报告只记录本次检索式与 0 命中结果，未接入专利库全量/全文；不构成法律意见。',
  }
  store.saveArtifact(caseId, 'research_report', result)
  audit(caseId, 'research', { model: '' }, 'OK', reason ? `0 命中（未执行：${reason}）` : '0 命中')
  return result
}

/**
 * 一键检索：计划 → 检索 → 报告。任一步已有就跳过。
 * 用在发送卡的缺件提示里：用户不用记住三个工具名。
 */
export async function autoSearch(caseId, input = {}) {
  const steps = []
  if (!store.getArtifact(caseId, 'search_plan')?.content?.query_groups?.length) {
    await planSearch(caseId)
    steps.push('plan')
  }
  // 检索失败 / 0 命中都不能把流程卡死：仍然出一份「0 命中」报告，
  // 让它成为可交付的检索报告（含本次检索式与原因），律师能看出"检索过、没命中"。
  let run = null
  let searchError = ''
  try {
    run = await runSearch(caseId, input)
  } catch (error) {
    searchError = String(error?.message ?? error).slice(0, 120)
  }
  steps.push('search')
  if (!run || !run.imported) {
    const report = buildNoHitReport(caseId, searchError)
    steps.push('report')
    audit(caseId, 'auto_search', { model: '' }, 'OK', `0 命中：${searchError || '数据源无结果'}`)
    return {
      ok: true,
      steps,
      imported: 0,
      no_hits: true,
      report: { rows: report.rows.length, conclusion: report.conclusion },
      warning: searchError
        ? `检索没有执行（${searchError}），已按「0 命中」生成检索报告`
        : '检索没有命中，已按「0 命中」生成检索报告（含检索式与结论）',
    }
  }
  const report = await buildResearchReport(caseId)
  steps.push('report')
  return {
    ok: true,
    steps,
    imported: run.imported,
    report: { rows: Array.isArray(report.rows) ? report.rows.length : 0, conclusion: report.conclusion ?? '' },
  }
}


/* --------------------------------------------------------- capability 12 */

/**
 * 九点交底书表格的候选值：可反复调用（素材/检索变了就重算），
 * 只产出"可勾选值"，不写交底书本身。
 */
export async function suggestForm(caseId, input = {}) {
  // 幂等：界面自动调用时带 only_if_missing，已有当前版本就不再烧一次模型
  if (input.only_if_missing) {
    const existing = store.getArtifact(caseId, 'form_suggestions')
    if (existing?.content?.fields?.length) {
      return { skipped: true, reason: '已有九点候选', artifact: existing }
    }
  }
  const ideaCard = store.getArtifact(caseId, 'idea_card')?.content
  const fragments = store.listFragments(caseId)
  const hits = store.listSearchHits(caseId).slice(0, 8)
  const techDesc = String(
    input.tech_desc || ideaCard?.our_solution || ideaCard?.technical_problem
    || fragments.map(item => item.text).join('\n') || '',
  ).trim()
  if (!techDesc) throw new AgentError('还没有技术描述：先给一句话想法，或先添加素材')

  const fieldsToFill = (Array.isArray(input.fields) ? input.fields : []).filter(key => FIELD_KEYS.includes(String(key)))

  // 九点前置问答：用户对评估问题的回答（勾选 + 自填）
  const answers = (Array.isArray(input.answers) ? input.answers : [])
    .map(item => {
      if (typeof item === 'string') return item.trim()
      const question = String(item?.question ?? item?.text ?? '').trim()
      const answer = String(item?.answer ?? item?.value ?? item?.note ?? '').trim()
      if (!answer) return ''
      return question ? `${question}：${answer}` : answer
    })
    .filter(Boolean)
    .slice(0, 6)

  if (answers.length) {
    // 回答就是用户的真实输入，落成素材（去重），后续交底书可以引用
    const existing = new Set(store.listFragments(caseId).map(row => String(row.text ?? '').trim()))
    for (const line of answers) {
      if (!existing.has(line)) {
        try { store.addFragment(caseId, '九点前置问答', line) } catch { /* 落库失败不阻断生成 */ }
        existing.add(line)
      }
    }
  }

  const user = buildUserMessage({ techDesc, fragments: store.listFragments(caseId), hits, fieldsToFill })
    + (answers.length ? `\n\n发明人对评估问题的回答（以此为准）：\n${answers.map(line => `- ${line}`).join('\n')}` : '')

  let out
  let meta
  try {
    ({ parsed: out, meta } = await callLlmWithRetry(FORM_PROMPT, user, { stage: 'draft', maxTokens: 3200 }))
  } catch (error) {
    audit(caseId, 'suggest_form', { model: '' }, 'ERROR', String(error.message ?? error))
    throw error
  }

  let form = normalizeForm(out, { fieldsToFill, hits })
  let problems = validateForm(form, { fieldsToFill })
  let repaired = false

  // 一次修复轮：只把问题清单回灌，不让模型重写全部
  if (problems.length && !input.no_repair) {
    try {
      const fixUser = `${user}\n\n<fix>
上一次输出有这些问题，只修正这些点，其余保持不变，重新输出完整 JSON：
- ${problems.join('\n- ')}
</fix>`
      const fixed = await callLlmWithRetry(FORM_PROMPT, fixUser, { stage: 'draft', maxTokens: 3200 })
      const second = normalizeForm(fixed.parsed, { fieldsToFill, hits })
      const secondProblems = validateForm(second, { fieldsToFill })
      if (secondProblems.length < problems.length) {
        form = second
        problems = secondProblems
        repaired = true
      }
    } catch { /* 修复轮失败就保留首轮结果，不阻断 */ }
  }

  const result = {
    fields: form.fields,
    gaps: form.gaps,
    questions: form.questions,
    meta: {
      generated_at: new Date().toISOString(),
      model: meta?.model ?? '',
      fields_to_fill: fieldsToFill,
      issues: form.issues,
      problems,
      repaired,
      hits_used: hits.map(hit => hit.doc_id),
      fragments_used: fragments.map(fragment => fragment.id).slice(0, 12),
    },
  }
  store.saveArtifact(caseId, 'form_suggestions', result, [], true)
  audit(caseId, 'suggest_form', { model: meta?.model ?? '' }, 'OK',
    `${form.fields.length} 项；问题 ${problems.length}；修复 ${repaired ? '是' : '否'}`)
  return result
}


/* --------------------------------------------------------- capability 13 */

/**
 * 九点直通：逐字段写素材 → 建特征树 → 成文。
 * 九点被拆成多条素材（来源"九点表单·字段名"），保证树节点锚点有粒度。
 */
export async function fromNinePoints(caseId, input = {}) {
  const items = splitNineFields(input.fields ?? [])
  if (!items.length) throw new AgentError('没有可用的九点内容：至少填写一项再生成')

  const added = []
  for (const item of items) {
    added.push({ id: store.addFragment(caseId, item.source, item.text), key: item.key })
  }

  if (input.only_fragments) {
    audit(caseId, 'from_nine', { model: '' }, 'OK', `写入 ${added.length} 条素材（仅素材）`)
    return { ok: true, fragments: added.length, tree: null, disclosure: null }
  }

  const tree = await buildFeatureTree(caseId)
  const disclosure = await draftDisclosure(caseId)

  // 标记树来源，便于区分"模型拆的树"和"九点转的树"
  try {
    store.saveArtifact(caseId, 'feature_tree', { ...tree, tree_source: 'nine_points' }, [], true)
  } catch { /* 标记失败不影响主流程 */ }

  audit(caseId, 'from_nine', { model: '' }, 'OK',
    `素材 ${added.length} 条；树 ${tree?.necessary?.length ?? 0} 必要 / ${tree?.optional?.length ?? 0} 可选；交底书 v${disclosure?.version ?? '?'}`)

  return {
    ok: true,
    fragments: added.length,
    fragment_ids: added.map(item => item.id),
    tree: {
      necessary: tree?.necessary?.length ?? 0,
      optional: tree?.optional?.length ?? 0,
      details: tree?.details?.length ?? 0,
    },
    disclosure: { version: disclosure?.version ?? null },
  }
}

/* ------------------------------------------------------------- dispatcher */

export const AGENTS = [
  { id: 'assess', name: '立案评估', form: 'AGENT', desc: '值不值得做 + 缺什么 + 方向建议' },
  { id: 'capture', name: 'Idea 捕获', form: 'AGENT', desc: '对话式补全 + 公开风险检查' },
  { id: 'draft_tree', name: '特征树拆解', form: 'AGENT', desc: '生成全系统 IR' },
  { id: 'search', name: '检索策略', form: 'AGENT', desc: '查询组 + 特征映射模板' },
  { id: 'research', name: '检索报告', form: 'AGENT', desc: '导入对比文件 → 特征映射矩阵' },
  { id: 'feedback', name: '律师意见', form: 'AGENT', desc: '意见原文 → 可追踪修改项' },
  { id: 'draft', name: '交底书成文', form: 'AGENT', desc: '从特征树映射交底书九步' },
  { id: 'review', name: '代理稿审核', form: 'AGENT', desc: '双角色对抗挑错' },
  { id: 'revisions', name: '修改建议', form: 'AGENT', desc: '结构化待办清单' },
  { id: 'prosecute', name: 'OA 解读', form: 'AGENT', desc: '逻辑链复原 + 可争辩点' },
  { id: 'ambient', name: 'Ambient 捕获', form: 'AGENT', desc: '本地信号扫描 + Idea 收件箱' },
  { id: 'dedup', name: '内部查重', form: 'AGENT', desc: '本地 TF-IDF 相似度召回' },
]

/** Mirrors app.py's /agents dispatcher, including payload assembly rules. */
export async function runAgent(caseId, agent, payload = {}) {
  switch (agent) {
    case 'response':
      return draftResponse(caseId)
    case 'ingest_feedback':
      return ingestAttorneyFeedback(caseId, payload.text ?? '')
    case 'from_nine':
      return fromNinePoints(caseId, payload)
    case 'suggest_form':
      return suggestForm(caseId, payload)
    case 'run_search':
      return runSearch(caseId, payload)
    case 'import_search':
      return importSearchResults(caseId, payload.text ?? '', payload.source ?? 'manual')
    case 'build_report':
      return buildResearchReport(caseId)
    case 'assess':
      return assessIdea(caseId, payload.raw_text ?? '')
    case 'capture': {
      const raw = String(payload.raw_text ?? '')
      if (!raw.trim()) throw new AgentError('raw_text 不能为空')
      return captureIdea(caseId, raw)
    }
    case 'review': {
      let draft = String(payload.draft ?? '')
      if (!draft.trim()) {
        const artifact = store.getArtifact(caseId, 'disclosure')
        if (artifact) {
          const content = artifact.content ?? {}
          draft = [
            content.technical_field, content.background, content.invention_content, content.embodiments,
          ].filter(Boolean).join('\n') + '\n' + JSON.stringify(content.claims ?? {})
        }
      }
      if (!draft.trim()) throw new AgentError('请提供代理稿全文，或先生成交底书草案')
      return reviewDraft(caseId, draft)
    }
    case 'prosecute': {
      const oa = String(payload.oa_text ?? '')
      if (!oa.trim()) throw new AgentError('oa_text 不能为空：请粘贴 OA 通知书全文')
      const noticeDate = String(payload.notice_date ?? payload.noticeDate ?? '')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(noticeDate.trim())) {
        throw new AgentError('缺少通知书发文日 notice_date（YYYY-MM-DD）。请在 OA 解读表单填写发文日后再执行。')
      }
      const noticeType = String(payload.notice_type ?? payload.noticeType ?? '')
      return analyzeOa(caseId, oa, { notice_date: noticeDate, notice_type: noticeType })
    }
    case 'draft_tree':
      return buildFeatureTree(caseId, payload.idea_text)
    case 'draft':
      return draftDisclosure(caseId)
    case 'search':
      return planSearch(caseId)
    case 'revisions':
      return proposeRevisions(caseId)
    default:
      throw new AgentError(`未知 Agent: ${agent}`)
  }
}
