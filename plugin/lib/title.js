/**
 * 案件标题：用户那句"我想……"太长，不适合当标题。
 * 这里把它压成一个短标题——优先交给模型概括，没有模型或调用失败时用确定性兜底。
 *
 * 原话不丢：建案时同时写进 cases.raw_title，下游要追溯"用户到底怎么说的"仍然拿得到。
 */

/** 口语化的开头，标题里不该出现（只去客套，不去实义动词） */
const INTENT_PREFIXES = [
  '我想对', '我希望', '我想', '我要', '希望', '请帮我', '帮我', '能不能', '能否', '可以',
]

const MAX_TITLE = 24
const DEFAULT_LIMIT = 16

function collapse(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

/** 不在英文/数字词中间切一刀（`LoRaWAN` 不能变成 `LoRaW`） */
function smartSlice(text, limit) {
  const source = String(text ?? '')
  if (source.length <= limit) return source
  let end = limit
  while (end < source.length && end > 0
    && /[A-Za-z0-9.]/.test(source[end]) && /[A-Za-z0-9.]/.test(source[end - 1])) end += 1
  let out = source.slice(0, end)
  // 切完别留一个孤零零的「的/和/与/及」
  out = out.replace(/[的和与及、，,。.;；:：\-]+$/, '')
  return out || source.slice(0, limit)
}

/** 确定性兜底：去客套词 → 去句末标点 → 按标点/词边界截断 */
export function fallbackTitle(raw, limit = DEFAULT_LIMIT) {
  let text = collapse(raw)
  if (!text) return ''
  text = text.replace(/^[\s"'“”‘’《》]+/, '')
  for (const prefix of INTENT_PREFIXES) {
    if (text.startsWith(prefix)) { text = text.slice(prefix.length).trim(); break }
  }
  text = text.replace(/[。！？!?，,；;：:、\s]+$/, '')
  const max = Math.max(4, Number(limit) || DEFAULT_LIMIT)
  let sliced = text
  if (text.length > max) {
    // 优先在标点处收尾，别把「能小批量……」这种半句带进标题
    const head = text.slice(0, max)
    const cut = Math.max(head.lastIndexOf('，'), head.lastIndexOf(','), head.lastIndexOf('、'), head.lastIndexOf('；'))
    sliced = cut >= Math.floor(max / 2) ? head.slice(0, cut) : smartSlice(text, max)
  }
  sliced = sliced.replace(/[的和与及、，,。.;；:：\-]+$/, '')
  return sliced.length >= 2 ? sliced : collapse(raw).slice(0, MAX_TITLE)
}

/** 模型输出清洗：去引号/书名号/句号，压空白，长度封顶 */
export function normalizeTitle(raw, limit = DEFAULT_LIMIT) {
  if (/[\r\n]/.test(String(raw ?? ''))) return ''
  let text = collapse(raw)
  // 末尾标点和引号会互相挡路（《标题》。），所以反复剥到稳定为止
  for (let pass = 0; pass < 3; pass += 1) {
    const next = text
      .replace(/^[\s"'“”‘’《》【】\[\]]+/, '')
      .replace(/[\s"'“”‘’《》【】\[\]]+$/, '')
      .replace(/[。！？!?，,；;：:]+$/, '')
      .replace(/^标题[:：]\s*/, '')
    if (next === text) break
    text = next
  }
  if (!text) return ''
  return text.length > MAX_TITLE ? smartSlice(text, MAX_TITLE) : text
}

export const TITLE_SYSTEM_PROMPT = [
  '你是专利工程师助理。把用户的一句话压成一个案件标题。',
  '要求：不超过 14 个汉字（LoRaWAN、NB-IoT 这类关键英文与型号原样保留）；',
  '用名词性短语或动宾短语，不要引号、书名号、句号；',
  '不要出现「我想」「帮我」「希望」这类口头语；保留关键技术词与技术对象。',
  '只输出 JSON：{"title":"……"}',
].join('')

/** 超时兜底：标题只是"好看"，绝不能因为它卡住建案 */
function withTimeout(promise, ms) {
  if (!(Number(ms) > 0)) return promise
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('标题概括超时')), Number(ms))
    promise.then(
      value => { clearTimeout(timer); resolve(value) },
      error => { clearTimeout(timer); reject(error) },
    )
  })
}

/**
 * 生成短标题。`call(system, user)` 由调用方注入（通常接 agents.callLlm）；
 * 没有 call、调用失败或超时都退回 fallbackTitle，绝不阻断建案。
 */
export async function summarizeTitle(raw, { call = null, limit = DEFAULT_LIMIT, timeoutMs = 8000 } = {}) {
  const text = collapse(raw)
  if (!text) return ''
  const fallback = fallbackTitle(text, limit)
  if (typeof call !== 'function') return fallback
  try {
    const output = await withTimeout(Promise.resolve().then(() => call(TITLE_SYSTEM_PROMPT, text)), timeoutMs)
    const cleaned = normalizeTitle(output, limit)
    return cleaned || fallback
  } catch {
    return fallback
  }
}
