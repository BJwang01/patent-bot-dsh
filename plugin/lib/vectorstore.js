import * as store from './db.js'

/**
 * Port of the kernel's vectorstore.py — local TF-IDF over Chinese character
 * bigrams plus latin words. No dependencies, nothing leaves the machine.
 *
 * The 20-word rule from the design note still holds: without a labelled set of
 * ~50 cases, this only surfaces candidates and must not auto-decide duplicates.
 */

const TOKEN_RE = /[a-zA-Z0-9]+|[\u4e00-\u9fff]/g
const HAN_RE = /[\u4e00-\u9fff]+/g

/** 「退避对时方法」→ 退避,避对,对时,时方,方法 */
export function tokenize(text) {
  const lowered = String(text ?? '').toLowerCase()
  const out = []
  for (const token of lowered.match(TOKEN_RE) ?? []) {
    if (/^[a-z0-9]/.test(token)) out.push(token)
  }
  const han = (lowered.match(HAN_RE) ?? []).join('')
  for (let i = 0; i < han.length - 1; i += 1) out.push(han.slice(i, i + 2))
  if (han.length === 1) out.push(han)
  return out
}

function normalize(vector) {
  let sum = 0
  for (const value of vector) sum += value * value
  const norm = Math.sqrt(sum)
  return norm > 0 ? vector.map(value => value / norm) : vector
}

export class TfidfIndex {
  constructor() {
    this.vocab = new Map()
    this.idf = []
    this.matrix = []
    this.docs = []
  }

  fit(docs) {
    this.docs = Array.isArray(docs) ? [...docs] : []
    if (!this.docs.length) {
      this.vocab = new Map()
      this.idf = []
      this.matrix = []
      return this
    }
    const tokenized = this.docs.map(doc => tokenize(doc.text))
    const df = new Map()
    for (const tokens of tokenized) {
      for (const token of new Set(tokens)) df.set(token, (df.get(token) ?? 0) + 1)
    }
    const n = this.docs.length
    const vocabulary = [...df.keys()].sort()
    this.vocab = new Map(vocabulary.map((token, index) => [token, index]))
    this.idf = vocabulary.map(token => Math.log((n + 1) / (df.get(token) + 1)) + 1)
    this.matrix = tokenized.map(tokens => {
      const row = new Array(vocabulary.length).fill(0)
      if (!tokens.length) return row
      const tf = new Map()
      for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1)
      for (const [token, count] of tf) {
        const index = this.vocab.get(token)
        if (index !== undefined) row[index] = (1 + Math.log(count)) * this.idf[index]
      }
      return normalize(row)
    })
    return this
  }

  query(text, topK = 10, threshold = 0) {
    if (!this.docs.length) return []
    const tokens = tokenize(text)
    if (!tokens.length) return []
    const vector = new Array(this.vocab.size).fill(0)
    for (const token of tokens) {
      const index = this.vocab.get(token)
      if (index !== undefined) vector[index] += this.idf[index]
    }
    const normalized = normalize(vector)
    const scored = this.matrix.map((row, index) => {
      let score = 0
      for (let i = 0; i < row.length; i += 1) score += row[i] * normalized[i]
      return { index, score }
    }).sort((a, b) => b.score - a.score)
    return scored
      .filter(item => item.score >= threshold)
      .slice(0, topK)
      .map(item => ({
        id: this.docs[item.index].id,
        score: Number(item.score.toFixed(4)),
        meta: this.docs[item.index].meta ?? {},
      }))
  }
}

/** Corpus = every fragment plus one document per Idea card. */
export function buildCaseIndex() {
  const docs = []
  for (const item of store.listCases()) {
    for (const fragment of store.listFragments(item.id)) {
      docs.push({
        id: fragment.id,
        text: fragment.text,
        meta: { case_id: item.id, kind: 'fragment', title: item.title },
      })
    }
    const artifact = store.getArtifact(item.id, 'idea_card')
    const content = artifact?.content
    if (content && typeof content === 'object') {
      let text = ['technical_problem', 'prior_solution', 'our_solution']
        .map(key => String(content[key] ?? '')).join(' ')
      for (const innovation of content.key_innovations ?? []) text += ` ${innovation?.text ?? ''}`
      docs.push({ id: `IDEA:${item.id}`, text, meta: { case_id: item.id, kind: 'idea_card', title: item.title } })
    }
  }
  return docs
}

export function dedup(text, topK = 10, threshold = 0.15) {
  const index = new TfidfIndex().fit(buildCaseIndex())
  return index.query(text, topK, threshold)
}

export function recallAtK(index, evalSet, k = 10) {
  if (!Array.isArray(evalSet) || !evalSet.length) return null
  let hits = 0
  const detail = []
  for (const item of evalSet) {
    // 素材编号已全局唯一（FR-<案件号>-<序号>）；这里按 id 去重仍保留，防止语料重复收录
    const got = [...new Set(index.query(item.query, k * 2, 0).map(row => row.id))].slice(0, k)
    const relevant = new Set(item.relevant_ids ?? [])
    let found = 0
    for (const id of got) if (relevant.has(id)) found += 1
    hits += found
    detail.push({
      query: String(item.query).slice(0, 40),
      recall: relevant.size ? Number((found / relevant.size).toFixed(3)) : null,
      got: got.slice(0, 5),
    })
  }
  const totalRelevant = evalSet.reduce((sum, item) => sum + (item.relevant_ids ?? []).length, 0)
  return {
    'recall@k': totalRelevant ? Number((hits / totalRelevant).toFixed(3)) : null,
    k,
    cases: evalSet.length,
    detail,
  }
}

/** Without a labelled set this stays advisory — no automatic duplicate verdict. */
export function checkThresholdReady(evalSet, minCases = 50) {
  const size = Array.isArray(evalSet) ? evalSet.length : 0
  return {
    ready: size >= minCases,
    size,
    min_required: minCases,
    note: size >= minCases
      ? '可启用自动阈值'
      : `标注集不足 ${minCases} 案，内部查重只输出候选不启用自动判定`,
  }
}
