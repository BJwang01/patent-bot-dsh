/** Minimal OpenAI-compatible client used only to test a configured provider. */

export function normalizeBaseURL(input) {
  let base = String(input ?? '').trim()
  if (!base) throw new Error('baseURL 不能为空')
  if (!/^https?:\/\//i.test(base)) base = `https://${base}`
  base = base.replace(/\/+$/, '')
  base = base.replace(/\/chat\/completions$/i, '')
  return base
}

/**
 * 拼 chat/completions 地址。**测试连接与真实生成必须用同一套规则**，
 * 否则会出现"设置页显示连接成功、一生成就 404"。
 * - 已经带 /chat/completions：原样用
 * - 以 /v1、/v4 这类版本段结尾：直接接 /chat/completions（适配智谱 v4、各类网关）
 * - 其余（含不带版本段的官方域）：补 /v1/chat/completions
 */
export function endpoint(baseURL) {
  const base = normalizeBaseURL(baseURL)
  if (/\/chat\/completions$/i.test(base)) return base
  if (/\/v\d+$/i.test(base)) return `${base}/chat/completions`
  return `${base}/v1/chat/completions`
}

/** One round trip against /chat/completions. */
export async function probeProvider(provider, key) {
  if (!provider) throw new Error('还没有可用的模型 API')
  const apiKey = key || provider.apiKey
  if (!apiKey) throw new Error(`模型 API「${provider.name}」缺少 API Key`)
  const started = Date.now()
  const url = endpoint(provider.baseURL)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30_000)
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: 'system', content: 'You are a connectivity probe. Reply with exactly: OK' },
          { role: 'user', content: 'ping' },
        ],
        temperature: 0,
        max_tokens: 16,
        stream: false,
      }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('模型请求超时（30s）')
    throw new Error(`连接模型 API 失败：${error?.message ?? error}`)
  } finally {
    clearTimeout(timer)
  }
  const raw = await response.text()
  if (!response.ok) throw new Error(`模型 API 返回 ${response.status}：${raw.slice(0, 300)}`)
  let payload = null
  try {
    payload = JSON.parse(raw)
  } catch {
    throw new Error(`模型返回的不是 JSON：${raw.slice(0, 200)}`)
  }
  const text = payload?.choices?.[0]?.message?.content
  return {
    ok: true,
    latencyMs: Date.now() - started,
    model: payload.model ?? provider.model,
    sample: String(text ?? '').trim().slice(0, 60),
    usage: payload.usage ?? null,
  }
}
