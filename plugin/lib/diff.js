import * as store from './db.js'

/**
 * 产物版本对比：把两版内容摊平成「章节 → 行」，再做行级 diff。
 *
 * 只做文本对比，不解释语义——「改成什么样、改在哪」这件事要让人自己确认，
 * 我们不替人判断改动是否充分。
 */

const FIELD_LABELS = {
  title: '发明名称',
  technical_field: '技术领域',
  background: '背景技术',
  invention_content: '发明内容',
  drawings: '附图说明',
  embodiments: '具体实施方式',
  pending: '待补充',
  inferences: '推断值',
  drawbacks: '现有技术缺点',
  problems: '技术问题',
  steps: '技术方案步骤',
  benefits: '优点',
  keypoints: '关键点',
  figures: '附图',
  claims: '权利要求',
}

function rowsToLines(value, keys) {
  return (Array.isArray(value) ? value : []).map((row, index) => {
    if (typeof row === 'string') return `${index + 1}. ${row}`
    const parts = keys.map(key => String(row?.[key] ?? '')).filter(Boolean)
    return `${index + 1}. ${parts.join('　')}`
  })
}

/** 把产物内容摊平成 [{ section, lines }]。 */
export function flattenArtifact(kind, content = {}) {
  const sections = []
  const push = (key, lines) => {
    if (!lines.length) return
    sections.push({ section: FIELD_LABELS[key] ?? key, lines })
  }

  if (kind === 'disclosure') {
    for (const key of ['title', 'technical_field', 'background', 'invention_content', 'drawings', 'embodiments']) {
      const text = String(content[key] ?? '')
      if (text) push(key, text.split('\n').filter(Boolean))
    }
    for (const key of ['drawbacks', 'problems', 'steps', 'benefits', 'keypoints', 'figures']) {
      push(key, rowsToLines(content[key], key === 'steps' ? ['a', 'b', 'c'] : key === 'figures' ? ['a', 'b'] : ['a', 'b']))
    }
    const claims = content.claims ?? {}
    push('claims', [
      ...(claims.independent ?? []).map((item, index) => `独立 ${index + 1}. ${item}`),
      ...(claims.dependent ?? []).map((item, index) => `从属 ${index + 1}. ${item}`),
    ])
    push('pending', (content.pending ?? []).map(item => `· ${item}`))
    push('inferences', (content.inferences ?? []).map(item => `${item.id} ${item.value}｜${item.basis ?? ''}`))
  } else if (kind === 'response_draft') {
    push('claims', (content.amendments ?? []).map(item => `${item.claim}：${item.amended ?? ''}`))
    push('benefits', (content.arguments ?? []).map(item => `${item.examiner_claim} → ${item.our_position ?? ''}`))
  } else {
    for (const [key, value] of Object.entries(content)) {
      if (typeof value === 'string') push(key, value.split('\n').filter(Boolean))
      else if (Array.isArray(value)) push(key, value.map(item => (typeof item === 'string' ? item : JSON.stringify(item))))
    }
  }
  return sections
}

function linesOf(sections) {
  const out = []
  for (const block of sections) {
    out.push(`## ${block.section}`)
    for (const line of block.lines) out.push(`  ${line}`)
  }
  return out
}

/** 行级 LCS diff，输出 { type: 'same'|'add'|'del', text }。 */
export function lineDiff(before, after) {
  const a = linesOf(before)
  const b = linesOf(after)
  const n = a.length
  const m = b.length
  // 记忆化 LCS 长度（文件很小，直接二维表）
  const table = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const rows = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { rows.push({ type: 'same', text: a[i] }); i += 1; j += 1 }
    else if (table[i + 1][j] >= table[i][j + 1]) { rows.push({ type: 'del', text: a[i] }); i += 1 }
    else { rows.push({ type: 'add', text: b[j] }); j += 1 }
  }
  while (i < n) { rows.push({ type: 'del', text: a[i] }); i += 1 }
  while (j < m) { rows.push({ type: 'add', text: b[j] }); j += 1 }
  return rows
}

/** 某类产物的版本列表（新的在前）。 */
export function listVersions(caseId, kind) {
  return store.listArtifactVersions(caseId, kind)
}

/** 两版对比：默认最新一版 vs 上一版。 */
export function diffVersions(caseId, kind, from = null, to = null) {
  const versions = listVersions(caseId, kind)
  if (versions.length < 2 && !(from && to)) {
    return { ok: false, error: '只有一个版本，无需对比', versions }
  }
  const toVersion = to ?? versions[0]?.version
  const fromVersion = from ?? versions[1]?.version
  if (fromVersion === undefined || toVersion === undefined) {
    return { ok: false, error: '缺少可对比的版本', versions }
  }
  const before = store.getArtifact(caseId, kind, fromVersion)
  const after = store.getArtifact(caseId, kind, toVersion)
  if (!before || !after) return { ok: false, error: '版本不存在', versions }

  const rows = lineDiff(flattenArtifact(kind, before.content), flattenArtifact(kind, after.content))
  return {
    ok: true,
    kind,
    from: { version: before.version, at: before.created_at },
    to: { version: after.version, at: after.created_at },
    added: rows.filter(row => row.type === 'add').length,
    removed: rows.filter(row => row.type === 'del').length,
    rows,
    versions,
  }
}
