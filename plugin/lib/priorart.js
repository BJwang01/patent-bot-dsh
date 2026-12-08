import * as store from './db.js'

/**
 * 检索数据源适配层。
 *
 * 通道说明：
 * 1. manual —— 用户把国知局/EPO 网页结果导出成 CSV/TSV，或直接粘贴清单，解析入库
 * 2. 已 registerSource 的 API 适配器（如本地国知局库 / EPO OPS）
 * 3. fixture —— 测试用的固定数据（仅测试注册）
 *
 * 真要接 API（EPO OPS / CNIPR / 智慧芽）时，只需要实现一个
 * `search(query, ctx) → hits[]` 并注册进来，下面的解析、去重、报告都不用改。
 *
 * 硬规则：**没有真实公开号的一律丢弃**。宁可报告写"未检索到"，也不能编造对比文件。
 */

/** 归一化的对比文件结构。 */
export function normalizeHit(raw = {}, source = 'manual') {
  const docId = String(raw.doc_id ?? raw.docId ?? raw.publication ?? raw.pub_no ?? '')
    .trim().toUpperCase().replace(/\s+/g, '')
  // 公开号至少要有 6 位数字，否则是标题/说明文字误入
  if (!docId || !/\d{6,}/.test(docId) || docId.length > 32) return null
  return {
    source,
    doc_id: docId,
    title: String(raw.title ?? '').trim(),
    abstract: String(raw.abstract ?? '').trim(),
    // 权利要求节选：判断"特征是否被公开"要用它，来源可能是本地国知局库
    claims: String(raw.claims ?? raw.claim ?? '').trim().slice(0, 1000),
    applicants: String(raw.applicants ?? raw.applicant ?? '').trim(),
    ipc: String(raw.ipc ?? raw.ipc_cpc ?? '').trim(),
    pub_date: String(raw.pub_date ?? raw.pubDate ?? raw.date ?? '').trim(),
    legal_status: String(raw.legal_status ?? raw.status ?? '').trim(),
    url: String(raw.url ?? '').trim(),
  }
}

const HEADER_ALIASES = {
  doc_id: ['公开号', '公开(公告)号', '公开（公告）号', '公告号', '申请号', 'patent', 'publication', 'doc_id', 'pub_no'],
  title: ['标题', '名称', '发明名称', 'title', 'name'],
  abstract: ['摘要', 'abstract'],
  applicants: ['申请人', '申请(专利权)人', '申请人/专利权人', 'applicant', 'applicants'],
  ipc: ['ipc', 'ipc分类号', '分类号', 'cpc'],
  pub_date: ['公开日', '公开日期', '申请日', '日期', 'pub_date', 'date'],
  legal_status: ['法律状态', '状态', 'legal_status', 'status'],
  url: ['链接', '原文链接', 'url', 'link'],
}

function matchHeader(cell) {
  const text = String(cell ?? '').trim().toLowerCase()
  if (!text) return null
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.some(alias => text === alias.toLowerCase() || text.includes(alias.toLowerCase()))) return key
  }
  return null
}

function splitRow(line) {
  if (line.includes('\t')) return line.split('\t')
  if (line.includes('|')) return line.split('|')
  // 逗号要处理引号包裹
  const cells = []
  let current = ''
  let quoted = false
  for (const char of line) {
    if (char === '"') { quoted = !quoted; continue }
    if (char === ',' && !quoted) { cells.push(current); current = ''; continue }
    current += char
  }
  cells.push(current)
  return cells
}

/**
 * 解析粘贴的检索结果。支持三种形态：
 * - 带表头的 CSV/TSV（列名可为中英文，见 HEADER_ALIASES）
 * - 无表头的竖线/制表符分隔：公开号 | 标题 | 日期 | 申请人
 * - 纯公开号清单，每行一个
 */
export function parseHits(text) {
  const lines = String(text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (!lines.length) return { hits: [], skipped: 0, note: '内容为空' }

  const firstCells = splitRow(lines[0])
  const headerMap = firstCells.map(matchHeader)
  const hasHeader = headerMap.filter(Boolean).length >= 2
  const rows = hasHeader ? lines.slice(1) : lines

  const hits = []
  let skipped = 0
  for (const line of rows) {
    const cells = splitRow(line).map(cell => cell.trim())
    let raw
    if (hasHeader) {
      raw = {}
      headerMap.forEach((key, index) => {
        if (key) raw[key] = cells[index]
      })
    } else if (cells.length >= 2) {
      raw = {
        doc_id: cells[0], title: cells[1], pub_date: cells[2] ?? '',
        applicants: cells[3] ?? '', abstract: cells[4] ?? '',
      }
    } else {
      raw = { doc_id: cells[0] }
    }
    const hit = normalizeHit(raw, 'manual')
    if (!hit) { skipped += 1; continue }
    hits.push(hit)
  }
  return {
    hits,
    skipped,
    note: hits.length ? undefined : '没有识别到公开号：每行至少要有公开号（如 CN112345678A）',
  }
}

/** 导入到案件；返回新增/更新数量。 */
export function importHits(caseId, text, source = 'manual') {
  const parsed = parseHits(text)
  let saved = 0
  for (const hit of parsed.hits) {
    store.addSearchHit(caseId, { ...hit, source })
    saved += 1
  }
  return { saved, skipped: parsed.skipped, total: parsed.hits.length, note: parsed.note }
}

/** 供模型阅读的精简清单（控制 token）。 */
export function formatHitsForPrompt(hits, limit = 12) {
  return hits.slice(0, limit).map(hit => [
    `[${hit.doc_id}] ${hit.title}`,
    hit.applicants ? `申请人：${hit.applicants}` : '',
    hit.pub_date ? `公开日：${hit.pub_date}` : '',
    hit.ipc ? `IPC：${hit.ipc}` : '',
    hit.abstract ? `摘要：${hit.abstract.slice(0, 400)}` : '',
    // 权利要求用来判断"某特征是否被公开"，只看摘要经常判不出区别技术特征
    hit.claims ? `权利要求（节选）：${String(hit.claims).slice(0, 800)}` : '',
  ].filter(Boolean).join('\n')).join('\n\n')
}

/**
 * 适配器注册表。接入真实数据源时在这里 register：
 *   registerSource('epo-ops', { search: async (query, ctx) => hits })
 */
const SOURCES = new Map()

export function registerSource(name, adapter) {
  SOURCES.set(name, adapter)
  return [...SOURCES.keys()]
}

export function listSources() {
  return [
    { name: 'manual', kind: 'import', ready: true, note: '粘贴或导入国知局/EPO 导出的检索结果（无需账号）' },
    ...[...SOURCES.keys()].map(name => ({ name, kind: 'api', ready: true, note: '已注册的 API 数据源' })),
  ]
}

/**
 * 执行检索。没有注册任何 API 源时，唯一能用的就是 manual —— 这时
 * 告诉调用方"去导入"，而不是伪装出一个结果。
 */
export async function search(query, ctx = {}) {
  if (!SOURCES.size) {
    return {
      ok: false,
      reason: 'NO_SOURCE',
      note: '当前没有接入专利数据源。请把国知局/EPO 的检索结果粘贴导入（patent_import_search），或先接入一个 API 数据源。',
    }
  }
  const results = []
  const seen = new Set()
  const errors = []
  for (const [name, adapter] of SOURCES) {
    try {
      const hits = await adapter.search(query, ctx)
      for (const hit of hits ?? []) {
        const normalized = normalizeHit(hit, name)
        if (!normalized) continue
        // 同一篇可能被多个源召回：按公开号去重，保留第一次出现的来源
        const key = String(normalized.doc_id ?? '').toUpperCase()
        if (key && seen.has(key)) continue
        if (key) seen.add(key)
        results.push(normalized)
      }
    } catch (error) {
      // 单个源失败（例如没配 EPO OPS）不应该让本地库的命中一起丢掉
      errors.push({ source: name, message: String(error?.message ?? error) })
    }
  }
  if (!results.length) {
    const first = errors[0]
    return first
      ? { ok: false, reason: 'SOURCE_ERROR', source: first.source, note: first.message, errors }
      : { ok: true, hits: [], errors }
  }
  return { ok: true, hits: results, errors }
}
