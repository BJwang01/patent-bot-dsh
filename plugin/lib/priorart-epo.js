/**
 * EPO OPS 适配器：把「关键词 + IPC」变成 OPS 的 CQL 检索，并把返回解析成本项目的 hits。
 *
 * 设计约定：
 * - 不落全文，只取著录项 + 摘要 + IPC（检索召回用，够做特征×文件矩阵）
 * - consumer key 存 config，secret 存密码箱；token 缓存 20 分钟
 * - 任何解析失败都返回空数组 + 原因，不抛给上层崩掉
 */

const TOKEN_URL = 'https://ops.epo.org/3.2/auth/accesstoken'
const BASE_URL = 'https://ops.epo.org/3.2/rest-services'

let cache = { token: '', expiresAt: 0, key: '' }

/** 清空 token 缓存（换 key 或测试用）。 */
export function resetToken() {
  cache = { token: '', expiresAt: 0, key: '' }
}

function basicAuth(key, secret) {
  return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`
}

/** 取 access token（client credentials），20 分钟内复用。 */
export async function getToken({ key, secret, fetchImpl = fetch }) {
  if (!key || !secret) throw new Error('缺少 EPO OPS 的 Consumer Key / Secret')
  if (cache.token && cache.key === key && cache.expiresAt > Date.now() + 60_000) return cache.token

  const body = new URLSearchParams({ grant_type: 'client_credentials' }).toString()
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: {
      authorization: basicAuth(key, secret),
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body,
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`EPO 认证失败（${response.status}）：${text.slice(0, 160)}`)
  let data = null
  try { data = JSON.parse(text) } catch { data = null }
  const token = data?.access_token
  if (!token) throw new Error('EPO 认证响应里没有 access_token')
  const ttl = Number(data.expires_in ?? 1200)
  cache = { token, key, expiresAt: Date.now() + ttl * 1000 }
  return token
}

const escapeCql = value => String(value ?? '').replace(/"/g, '').trim()

/**
 * 组 CQL。关键词优先用英文（OPS 的摘要多为英文），中文词放进标题/摘要两个字段，
 * IPC 用分类号做过滤，申请人可选。
 */
export function buildCql(query = {}) {
  const parts = []
  const words = [
    ...(Array.isArray(query.keywordsEn) ? query.keywordsEn : []),
    ...(Array.isArray(query.keywords) ? query.keywords : []),
  ].map(escapeCql).filter(Boolean).slice(0, 8)

  const groups = []
  for (let index = 0; index < words.length; index += 2) {
    const pair = words.slice(index, index + 2)
    const clause = pair.map(word => `(ti="${word}" or ab="${word}")`).join(' or ')
    if (clause) groups.push(`(${clause})`)
  }
  if (groups.length) parts.push(groups.length === 1 ? groups[0] : groups.join(' and '))

  const ipc = (Array.isArray(query.ipc) ? query.ipc : []).map(escapeCql).filter(Boolean).slice(0, 4)
  if (ipc.length) parts.push(ipc.map(code => `cl="${code.replace(/\/.*$/, '')}"`).join(' or '))

  const applicant = escapeCql(query.applicant)
  if (applicant) parts.push(`pa="${applicant}"`)

  if (query.dateFrom) parts.push(`pd within "${escapeCql(query.dateFrom)}"`)
  return parts.length ? parts.join(' and ') : 'ti="patent"'
}

/** 从 OPS 的 JSON 里尽力取出需要的字段（结构随版本有差异，全部容错）。 */
export function parseOps(json) {
  const root = json?.['ops:world-patent-data']
  const search = root?.['ops:biblio-search']?.['ops:search-result']
  const docs = search?.['exchange-documents']
  const list = Array.isArray(docs) ? docs : (docs ? [docs] : [])
  const hits = []
  for (const entry of list) {
    const doc = entry?.['exchange-document']
    if (!doc) continue
    const biblio = doc['bibliographic-data'] ?? {}
    const country = doc['@country'] ?? ''
    const number = doc['@doc-number'] ?? ''
    const kind = doc['@kind'] ?? ''
    const docId = `${country}${number}${kind}`.replace(/\s+/g, '')
    if (!/\d{6,}/.test(docId)) continue

    const titles = [].concat(biblio['invention-title'] ?? [])
    const title = titles.find(item => item?.['@lang'] === 'en')?.['$']
      ?? titles[0]?.['$'] ?? ''

    const abstracts = [].concat(biblio.abstract ?? [])
    const abstractParts = [].concat(abstracts[0]?.['p'] ?? abs_to_p(abstracts[0]))
    const abstract = abstractParts.map(part => (typeof part === 'string' ? part : part?.['$'] ?? '')).join(' ').trim()

    const applicants = [].concat(biblio.parties?.applicants?.applicant ?? [])
      .map(item => item?.['applicant-name']?.['name']?.['$'] ?? item?.['applicant-name']?.['$'] ?? '')
      .filter(Boolean)

    const ipc = [].concat(biblio['classifications-ipcr']?.['classification-ipcr'] ?? [])
      .map(item => item?.text?.['$'] ?? '')
      .filter(Boolean)

    const dates = [].concat(biblio['publication-reference']?.['document-id'] ?? [])
    const pubDate = dates.find(item => item?.date?.['$'])?.date?.['$'] ?? ''

    hits.push({
      source: 'epo-ops',
      doc_id: docId,
      title: String(title).slice(0, 300),
      abstract: String(abstract).slice(0, 1200),
      applicants: applicants.join(' / ').slice(0, 200),
      ipc: ipc.join(', ').slice(0, 120),
      pub_date: formatOpsDate(pubDate),
      url: `https://worldwide.espacenet.com/patent/search?q=pn%3D${encodeURIComponent(docId)}`,
      legal_status: '',
    })
  }
  return hits
}

/** OPS 的日期是 YYYYMMDD，统一成 YYYY-MM-DD。 */
export function formatOpsDate(value) {
  const raw = String(value ?? '').trim()
  if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
  return raw.slice(0, 10)
}

function abs_to_p(node) {
  return node?.['p'] ?? []
}

/**
 * 执行检索：返回 { ok, hits, total } 或 { ok:false, reason }。
 * ctx 提供 { key, secret, limit, fetchImpl }。
 */
export async function search(query, ctx = {}) {
  const limit = Math.min(Math.max(Number(ctx.limit ?? 25), 1), 100)
  const cql = buildCql(query)
  try {
    const token = await getToken(ctx)
    const url = `${BASE_URL}/published-data/search?q=${encodeURIComponent(cql)}&Range=1-${limit}`
    const fetcher = ctx.fetchImpl ?? fetch
    const res = await fetcher(url, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    })
    const text = await res.text()
    if (res.status === 401) { resetToken(); return { ok: false, reason: 'AUTH', note: 'EPO token 失效，已重置，请重试' } }
    if (!res.ok) return { ok: false, reason: 'HTTP', note: `EPO 返回 ${res.status}：${text.slice(0, 160)}` }
    let json = null
    try { json = JSON.parse(text) } catch { return { ok: false, reason: 'PARSE', note: 'EPO 返回不是 JSON' } }
    const hits = parseOps(json)
    const total = Number(json?.['ops:world-patent-data']?.['ops:biblio-search']?.['@total-result-count'] ?? hits.length)
    return { ok: true, hits, total, cql }
  } catch (error) {
    return { ok: false, reason: 'ERROR', note: String(error?.message ?? error) }
  }
}
