import * as store from './db.js'
import * as agents from './agents.js'

/**
 * V1.3 · Feature-Tree Anchored Evidence (absorbed from review.py)
 *
 * Evidence is not scored on claims; it is anchored to feature-tree nodes,
 * because claims are mapped out of the tree in the first place. A tree node
 * carries {ref_id, quote, offset} pointing at a real fragment plus a三态
 * anchor_state, and every MISSING node becomes a trackable gap.
 *
 * Hard rules kept: claims never enter the evidence source (no self-support);
 * an anchor must point at a real fragment id; legal judgement stays human.
 */

export const ANCHOR_STATES = ['GROUNDED', 'INFERRED', 'MISSING']

const PUNCT = /[，。；、（）()\s]/g

function flatten(text) {
  return String(text ?? '').replace(PUNCT, '')
}

/** Disclosure prose + material pool; claims excluded so they cannot self-support. */
export function getText(caseId, includeClaims = false) {
  const parts = []
  const artifact = store.getArtifact(caseId, 'disclosure')
  const content = artifact?.content
  if (content && typeof content === 'object') {
    for (const key of ['technical_field', 'background', 'invention_content', 'drawings', 'embodiments']) {
      if (content[key]) parts.push(String(content[key]))
    }
    if (includeClaims) {
      const claims = content.claims ?? {}
      for (const item of [...(claims.independent ?? []), ...(claims.dependent ?? [])]) parts.push(String(item))
    }
  }
  for (const fragment of store.listFragments(caseId)) parts.push(fragment.text)
  return parts.join('\n')
}

/**
 * Locate an anchor for a feature inside the material pool.
 * GROUNDED keeps the real fragment id and character offset in the flattened
 * text; INFERRED points at the fragment with the best 3-gram hit rate.
 */
export function locateAnchor(featureText, fragments) {
  const clean = flatten(featureText)
  if (!clean) return [null, 'MISSING', { algorithm: 'empty', ratio: 0 }]

  // 短标签（如「对时」）用朴素包含极易误判为 GROUNDED：要求足够长度才允许 exact
  const MIN_EXACT = 4
  if (clean.length >= MIN_EXACT) {
    for (const fragment of fragments) {
      const flat = flatten(fragment.text)
      const index = flat.indexOf(clean)
      if (index >= 0) {
        return [
          { ref_id: fragment.id, quote: String(fragment.text).slice(0, 200), offset: index },
          'GROUNDED',
          { algorithm: 'exact', ratio: 1, source: fragment.id },
        ]
      }
    }
  }

  // 短特征不做 3-gram 推断，直接 MISSING，避免「对时」一类短词被抬成有依据
  if (clean.length < MIN_EXACT) {
    return [null, 'MISSING', { algorithm: 'short_label', ratio: 0, min_exact: MIN_EXACT }]
  }

  const chunks = clean.length > 5
    ? Array.from({ length: Math.ceil((clean.length - 2) / 3) }, (_, i) => clean.slice(i * 3, i * 3 + 3))
    : [clean]
  const usable = chunks.filter(chunk => chunk.length >= 3)
  let bestRatio = 0
  let bestFragment = null
  let bestHits = []
  for (const fragment of fragments) {
    const hits = usable.filter(chunk => String(fragment.text).includes(chunk))
    const ratio = usable.length ? hits.length / usable.length : 0
    if (ratio > bestRatio) {
      bestRatio = ratio
      bestFragment = fragment
      bestHits = hits
    }
  }
  if (bestRatio >= 0.7 && bestFragment) {
    return [
      { ref_id: bestFragment.id, quote: bestHits.slice(0, 6).join(' / '), offset: null },
      'INFERRED',
      { algorithm: 'bigram3', ratio: Number(bestRatio.toFixed(3)), source: bestFragment.id },
    ]
  }
  return [null, 'MISSING', { algorithm: 'bigram3', ratio: Number(bestRatio.toFixed(3)) }]
}

/** Adapter for callers holding plain source text instead of fragments. */
export function findVerbatim(featureText, sourceText) {
  const [anchor, state] = locateAnchor(featureText, [{ id: 'TEXT', text: sourceText }])
  return [anchor ? anchor.quote : '', state]
}

/** Strip the claim preamble and split the technical-feature part. */
export function claimFeatures(text) {
  const split = String(text).split(/其特征在于[，,]\s*/)
  let featureText = split.length > 1 ? split[1] : String(text)
  featureText = featureText.replace(/^根据权利要求\s*\d+\s*所述[^，,。]{0,40}[，,]\s*/, '')
  const elements = featureText.split(/[；;。]/).map(item => item.trim()).filter(item => item.length >= 4)
  return elements.length ? elements : [featureText || String(text)]
}

function treeNodes(caseId) {
  const artifact = store.getArtifact(caseId, 'feature_tree')
  if (!artifact || typeof artifact.content !== 'object' || artifact.content === null) {
    throw new agents.AgentError('尚无特征树：请先执行特征树拆解，锚定溯源依附于特征树')
  }
  const nodes = []
  for (const [group, tier] of [['necessary_features', '必要'], ['optional_features', '可选']]) {
    for (const node of artifact.content[group] ?? []) nodes.push([tier, node])
  }
  return nodes
}

function claimsOf(caseId) {
  const artifact = store.getArtifact(caseId, 'disclosure')
  const content = artifact?.content
  if (!content || typeof content !== 'object') return []
  const claims = content.claims ?? {}
  const list = []
  ;(claims.independent ?? []).forEach((text, index) => list.push([index + 1, '独权', text]))
  ;(claims.dependent ?? []).forEach((text, index) => list.push([list.length + 1, '从权', text]))
  return list
}

function summarizeAnchors(treeAnchors, gapRegister) {
  const grounded = treeAnchors.filter(item => item.anchor_state === 'GROUNDED').length
  return {
    total_features: treeAnchors.length,
    grounded,
    inferred: treeAnchors.filter(item => item.anchor_state === 'INFERRED').length,
    missing: treeAnchors.filter(item => item.anchor_state === 'MISSING').length,
    grounded_ratio: treeAnchors.length ? Number((grounded / treeAnchors.length).toFixed(3)) : 0,
    open_gaps: gapRegister.filter(gap => gap.status === 'OPEN').length,
  }
}

/** Feature-tree anchored audit: anchors per tree node + reverse claim lookup. */
export function auditTreeAnchors(caseId) {
  const nodes = treeNodes(caseId)
  const fragments = store.listFragments(caseId)
  const claims = claimsOf(caseId)

  const treeAnchors = []
  const gapRegister = []
  for (const [tier, node] of nodes) {
    const featureId = String(node?.id ?? '')
    const label = String(node?.name ?? '')
    const detail = String(node?.detail ?? '')

    // Anchor on the short label first; a long label+detail string dilutes the
    // 3-gram hit rate below the threshold, so detail is only a fallback.
    let [anchor, state, trace] = locateAnchor(label, fragments)
    if (state === 'MISSING' && detail) {
      [anchor, state, trace] = locateAnchor(detail.slice(0, 24), fragments)
    }

    const claimRefs = claims
      .filter(([, , text]) => label && (String(text).includes(label) || (detail && String(text).includes(detail.slice(0, 8)))))
      .map(([no, type]) => ({ no, type }))

    treeAnchors.push({
      feature_id: featureId,
      feature_label: label,
      tier,
      anchor_state: state,
      anchor_ref: anchor,
      trace,
      claim_refs: claimRefs,
    })

    if (state === 'MISSING') {
      gapRegister.push({
        gap_id: `GAP-${featureId}`,
        feature_id: featureId,
        kind: 'NO_SOURCE_ANCHOR',
        detail: `特征「${label}」在素材池中无锚点，须补实验/文档或删除该特征`,
        blocks_claims: claimRefs.map(item => item.no),
        status: 'OPEN',
      })
    }
  }

  const result = {
    tree_anchors: treeAnchors,
    gap_register: gapRegister,
    summary: summarizeAnchors(treeAnchors, gapRegister),
    disclaimer: '锚定为本地文本匹配辅助，不构成法律意见；须由 IPR/代理人核对原文。',
  }
  store.saveArtifact(caseId, 'tree_anchors', result)
  return result
}

/** Backward-compatible entry point used by the route and the orchestrator tool. */
export function auditClaims(caseId) {
  return auditTreeAnchors(caseId)
}

/* ------------------------------------------------------------ gap review */

/**
 * Apply model-proposed quotes to MISSING nodes. A node is only upgraded when
 * the quote is found verbatim in a real fragment — otherwise the model would
 * just turn a gap into a hallucination.
 */
export function applyGapVerdicts(audit, verdicts, fragments) {
  const byFeature = new Map()
  for (const verdict of Array.isArray(verdicts) ? verdicts : []) {
    const key = String(verdict?.feature_id ?? '').trim()
    if (key) byFeature.set(key, verdict)
  }
  let grounded = 0
  let refused = 0
  for (const entry of audit.tree_anchors ?? []) {
    if (entry.anchor_state !== 'MISSING') continue
    const verdict = byFeature.get(entry.feature_id)
    if (!verdict) continue
    const quote = String(verdict.quote ?? '').trim()
    const [anchor, state] = quote ? locateAnchor(quote, fragments) : [null, 'MISSING']
    if (verdict.grounded === true && state === 'GROUNDED' && anchor) {
      entry.anchor_state = 'GROUNDED'
      entry.anchor_ref = anchor
      entry.trace = { algorithm: 'model_review', ratio: 1, source: anchor.ref_id, reviewer: 'model' }
      entry.reviewed_by_model = true
      grounded += 1
      const gap = (audit.gap_register ?? []).find(item => item.feature_id === entry.feature_id)
      if (gap) gap.status = 'RESOLVED'
    } else {
      entry.reviewed_by_model = true
      entry.model_reason = String(verdict.reason ?? '模型未能给出可在素材中定位的引文').slice(0, 160)
      refused += 1
    }
  }
  audit.summary = summarizeAnchors(audit.tree_anchors ?? [], audit.gap_register ?? [])
  return { audit, grounded, refused }
}

/** Second pass over MISSING nodes (an addition over the Python version). */
export async function reviewGaps(caseId) {
  const artifact = store.getArtifact(caseId, 'tree_anchors')
  const audit = artifact?.content
  if (!audit || !Array.isArray(audit.tree_anchors)) throw new agents.AgentError('请先跑一次特征树锚定')

  const missing = audit.tree_anchors.filter(entry => entry.anchor_state === 'MISSING')
  if (!missing.length) {
    return { ok: true, checked: 0, grounded: 0, refused: 0, note: '没有 MISSING 节点需要复核' }
  }

  const fragments = store.listFragments(caseId)
  const pool = fragments.map(fragment => `[${fragment.id}] ${agents.sanitize(String(fragment.text).slice(0, 600))}`).join('\n\n')
  const system = `你是专利素材锚定核查助手。判断每个「无锚点技术特征」能否在给定素材池中找到支撑句。
只输出 JSON：
{"verdicts":[{"feature_id":"F1","grounded":true/false,
 "quote":"从某条素材逐字复制的支撑句，找不到就留空","reason":"判断理由"}]}
铁律：quote 必须逐字来自素材池，系统会做字符串校验；编造的引文会被丢弃，该特征仍判 MISSING。`
  const user = `素材池：\n${agents.sanitize(pool.slice(0, 6000))}\n\n无锚点特征：\n${missing.map(entry => `${entry.feature_id}：${entry.feature_label}`).join('\n')}`
  const { parsed, meta } = await agents.callStageJson(system, user, { stage: 'review', maxTokens: 2600 })
  const { audit: updated, grounded, refused } = applyGapVerdicts(audit, parsed.verdicts ?? [], fragments)
  updated.reviewed_at = store.now()
  store.saveArtifact(caseId, 'tree_anchors', updated)
  store.logRun(caseId, 'tree_anchor_review', meta.model, meta.pt, meta.ct, 'OK', `复核${missing.length}，锚定${grounded}，仍缺${refused}`)
  return {
    ok: true,
    checked: missing.length,
    grounded,
    refused,
    audit: updated,
    note: grounded
      ? `模型复核后 ${grounded} 个特征补上了可验证锚点`
      : '模型未能给出可在素材中定位的引文，缺口保持 OPEN',
  }
}

/* ---------------------------------------------------------------- others */

export async function diffAgencyDraft(caseId, agencyDraft) {
  const tree = store.getArtifact(caseId, 'feature_tree')
  const disclosure = store.getArtifact(caseId, 'disclosure')
  if (!tree) throw new agents.AgentError('缺少特征树，无法做漏项比对')

  const system = `你是专利代理稿审核助手。比对「交底书/特征树」与「代理人起草的申请文件」，输出问题清单。
只输出 JSON：
{
 "issues":[{"severity":"高/中/低","category":"必要特征缺失/支持性/单一性/非必要特征入独权/其他",
   "description":"","evidence":"交底书原文依据","suggestion":"","confidence":"high/medium/low"}],
 "missing_from_tree":["交底书写了但代理稿没写的内容"],
 "nonessential_in_independent":["不该进独权的非必要特征"],
 "summary":""
}
三个必查：①独权是否漏交底书关键特征 ②说明书是否覆盖所有权利要求特征 ③非必要特征是否误入独权。
输出问题清单而非改好的稿子；每条法律判断标注 confidence，不替人下结论。`

  let source = JSON.stringify(tree.content)
  if (disclosure) source += `\n${JSON.stringify(disclosure.content).slice(0, 3000)}`
  const user = `交底书与特征树：\n${agents.sanitize(source.slice(0, 5000))}\n\n代理稿：\n${agents.sanitize(String(agencyDraft).slice(0, 8000))}`
  const { parsed, meta } = await agents.callStageJson(system, user, { stage: 'review' })
  const result = {
    issues: parsed.issues ?? [],
    missing_from_tree: parsed.missing_from_tree ?? [],
    nonessential_in_independent: parsed.nonessential_in_independent ?? [],
    summary: agents.sanitize(parsed.summary ?? ''),
    disclaimer: '所有问题待 IPR/代理人确认，本系统不提供法律意见。',
  }
  store.saveArtifact(caseId, 'agency_diff', result)
  store.logRun(caseId, 'diff_agency', meta.model, meta.pt, meta.ct, 'OK', `问题${result.issues.length}条`)
  return result
}

/** Record a claim amendment and run the 33条 over-range pre-check. */
export function recordAmendment(caseId, claimNo, afterText, reason, beforeText = '', sourcePara = '') {
  const source = getText(caseId)
  let check
  if (sourcePara && source.includes(sourcePara)) check = 'PASS'
  else if (sourcePara) check = 'FAIL'
  else {
    const [, state] = findVerbatim(afterText, source)
    check = state === 'GROUNDED' ? 'PASS' : state === 'INFERRED' ? 'WARN' : 'FAIL'
  }
  const id = store.addAmendment(caseId, claimNo, afterText, reason, beforeText, sourcePara, check)
  return {
    ok: true,
    amendment_id: id,
    overrange_check: check,
    note: '33 条预检为文本辅助，最终由 IPR/代理人判断',
  }
}

/** Answer an agency clarification from tree + materials, else escalate. */
export function answerClarification(caseId, question) {
  const id = store.addClarification(caseId, question)
  const tree = store.getArtifact(caseId, 'feature_tree')
  const fragments = store.listFragments(caseId)
  if (!tree && !fragments.length) {
    store.answerClarification(id, '', [], true)
    return { ok: true, escalated: true, note: '无特征树与素材，转发明人回答——不编造技术事实' }
  }

  const source = getText(caseId)
  const [, state] = findVerbatim(question, source)
  const clean = String(question).replace(/[，。；、（）()？?\s]/g, '')
  const bigrams = Array.from({ length: Math.max(0, clean.length - 1) }, (_, index) => clean.slice(index, index + 2))
  const hits = bigrams.filter(gram => gram && source.includes(gram))
  const ratio = bigrams.length ? hits.length / bigrams.length : 0

  if (state === 'MISSING' && ratio < 0.25) {
    store.answerClarification(id, '', [], true)
    return { ok: true, escalated: true, note: '素材中未找到该问题的技术依据，转发明人——不编造' }
  }

  const refs = fragments
    .filter(fragment => fragment.text && bigrams.filter(gram => fragment.text.includes(gram)).length >= 2)
    .slice(0, 3)
    .map(fragment => fragment.id)
  const answer = `素材中可查到相关依据（锚定 ${state}，bigram ${Math.round(ratio * 100)}%）。引用：${refs.length ? refs.join(', ') : '见交底书原文'}`
  store.answerClarification(id, answer, refs, false)
  return {
    ok: true,
    escalated: false,
    answer,
    source_refs: refs,
    disclaimer: '技术事实须由发明人最终确认',
  }
}
