// V1.3 feature-tree anchored provenance: contract + gap review tests.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-review-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'review.db')

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const review = await import(new URL('../plugin/lib/review.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

const caseId = db.createCase('TEST-特征树锚定', '嵌入式系统', '张工')
const r1 = db.addFragment(caseId, 'experiment', '退避对时：首次重试间隔 30 秒，再逐级拉长到 300 秒并保持 20 分钟，对时成功后恢复默认周期。')
const r2 = db.addFragment(caseId, 'experiment', '实测时钟漂移由 12 ms 降到 1 ms，节点续航稳定在 19.2 个月。')

db.saveArtifact(caseId, 'feature_tree', {
  necessary_features: [
    { id: 'F1', name: '退避对时', detail: '首次重试间隔 30 秒再逐级拉长到 300 秒', source_refs: [r1] },
    { id: 'F2', name: '恢复默认周期', detail: '对时成功后恢复默认周期', source_refs: [r1] },
    { id: 'F3', name: '量子纠缠对时场', detail: '引入纠缠场提升均匀性', source_refs: [] },
  ],
  optional_features: [
    { id: 'O1', name: '时钟漂移由 12 ms 降到 1 ms', detail: '漂移下降', source_refs: [r2] },
  ],
})
db.saveArtifact(caseId, 'disclosure', {
  technical_field: '弱网对时',
  background: '定时对时漂移 8%-12%',
  invention_content: '退避对时 + 恢复默认周期',
  drawings: '图1',
  embodiments: '首次重试间隔 30 秒再逐级拉长到 300 秒。',
  claims: {
    independent: ['一种对时方法，其特征在于，采用退避对时，并恢复默认周期。'],
    dependent: ['根据权利要求1所述的方法，其特征在于，时钟漂移由 12 ms 降到 1 ms。'],
  },
})

let guard = null
try { review.auditTreeAnchors(db.createCase('TEST-无树')) } catch (error) { guard = error }
check('没有特征树时拒绝锚定', guard?.message?.includes('特征树') === true, guard?.message)

const audit = review.auditTreeAnchors(caseId)
check('契约字段齐全（tree_anchors / gap_register / summary）',
  Array.isArray(audit.tree_anchors) && Array.isArray(audit.gap_register) && Boolean(audit.summary), Object.keys(audit))
check('不再有旧字段（support_level / elements_evidence）',
  !JSON.stringify(audit).includes('support_level') && !JSON.stringify(audit).includes('elements_evidence'),
  Object.keys(audit.tree_anchors[0] ?? {}))

const f1 = audit.tree_anchors.find(item => item.feature_id === 'F1')
check('特征名逐字命中 → GROUNDED', f1.anchor_state === 'GROUNDED', f1)
check('锚点指向真实素材 ID 且带字符偏移',
  f1.anchor_ref?.ref_id === r1 && typeof f1.anchor_ref?.offset === 'number', f1.anchor_ref)
check('trace 记录算法与命中率', f1.trace?.algorithm === 'exact' && f1.trace?.ratio === 1, f1.trace)
check('反查到写进了哪一权项（独权 1）',
  f1.claim_refs.some(ref => ref.no === 1 && ref.type === '独权'), f1.claim_refs)

const f2 = audit.tree_anchors.find(item => item.feature_id === 'F2')
check('部分关键词命中 → GROUNDED 或 INFERRED 且有锚点',
  ['GROUNDED', 'INFERRED'].includes(f2.anchor_state) && Boolean(f2.anchor_ref), f2)

const f3 = audit.tree_anchors.find(item => item.feature_id === 'F3')
check('编造特征 → MISSING 且无锚点', f3.anchor_state === 'MISSING' && f3.anchor_ref === null, f3)
const gap = audit.gap_register.find(item => item.feature_id === 'F3')
check('缺口登记为可追踪对象', gap?.gap_id === 'GAP-F3' && gap.kind === 'NO_SOURCE_ANCHOR' && gap.status === 'OPEN', gap)

const o1 = audit.tree_anchors.find(item => item.feature_id === 'O1')
check('可选特征也被锚定', o1?.tier === '可选', o1)

check('汇总为连续值而非布尔', typeof audit.summary.grounded_ratio === 'number'
  && audit.summary.total_features === 4 && audit.summary.missing === 1, audit.summary)
check('缺口计入 open_gaps', audit.summary.open_gaps === 1, audit.summary)

const stored = db.getArtifact(caseId, 'tree_anchors')
check('锚定结果落库', stored?.content?.summary?.total_features === 4, stored?.content?.summary)

const claimsExcluded = review.getText(caseId)
check('溯源原文默认排除权利要求草案（防自证）',
  !claimsExcluded.includes('量子纠缠') && claimsExcluded.includes('退避对时'), claimsExcluded.slice(0, 60))

/* ------------------------------------------------------------ gap review */

const fragments = db.listFragments(caseId)
const noQuote = review.applyGapVerdicts(structuredClone(audit), [{ feature_id: 'F3', grounded: true, quote: '', reason: '语义等价' }], fragments)
check('模型说能锚定但没给引文 → 不升级', noQuote.grounded === 0 && noQuote.refused === 1, noQuote)
check('未升级节点保留 MISSING 并记录复核意见',
  noQuote.audit.tree_anchors.find(i => i.feature_id === 'F3').anchor_state === 'MISSING'
  && Boolean(noQuote.audit.tree_anchors.find(i => i.feature_id === 'F3').model_reason), noQuote.audit.tree_anchors.find(i => i.feature_id === 'F3'))

const fabricated = review.applyGapVerdicts(structuredClone(audit), [{
  feature_id: 'F3', grounded: true, quote: '采用超导量子纠缠腔体实现完全同步的对时场', reason: '等价',
}], fragments)
check('编造引文 → 不升级（缺口不能变幻觉）', fabricated.grounded === 0 && fabricated.refused === 1, fabricated)

const real = review.applyGapVerdicts(structuredClone(audit), [{
  feature_id: 'F3', grounded: true, quote: '退避对时', reason: '该特征可由退避对时实现',
}], fragments)
check('引文能在素材中定位 → 升级为 GROUNDED',
  real.grounded === 1 && real.audit.tree_anchors.find(i => i.feature_id === 'F3').anchor_state === 'GROUNDED', real)
check('升级后锚点带 ref_id 与偏移',
  real.audit.tree_anchors.find(i => i.feature_id === 'F3').anchor_ref?.ref_id === r1,
  real.audit.tree_anchors.find(i => i.feature_id === 'F3').anchor_ref)
check('对应缺口被标记 RESOLVED',
  real.audit.gap_register.find(g => g.feature_id === 'F3').status === 'RESOLVED', real.audit.gap_register)
check('汇总同步更新（缺口归零）', real.audit.summary.missing === 0 && real.audit.summary.open_gaps === 0, real.audit.summary)

/* --------------------------------------------------- amendment / clarification */

db.saveArtifact(caseId, 'tree_anchors', audit)
const pass = review.recordAmendment(caseId, 1, '退避对时', '强化必要特征')
check('修改有锚点 → PASS', pass.overrange_check === 'PASS', pass)
const fail = review.recordAmendment(caseId, 2, '采用超导量子腔体实现均匀同步', '为了争辩新颖性')
check('修改无锚点 → FAIL（33 条超范围预警）', fail.overrange_check === 'FAIL', fail)

const answered = review.answerClarification(caseId, '退避对时的加倍系数是多少？')
check('有依据的问题不转发明人', answered.ok === true && answered.escalated === false, answered)
// A full question sentence never anchors verbatim; bigram overlap (≥25%) is the
// fallback that lets it answer with references instead of escalating.
check('回答带锚定状态与素材引用',
  /锚定 (GROUNDED|INFERRED|MISSING)/.test(answered.answer ?? '') && answered.source_refs.length > 0, answered)
const escalated = review.answerClarification(caseId, '你们的光刻胶供应商是哪一家？')
check('无依据的问题转发明人（不编造）', escalated.escalated === true, escalated)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
