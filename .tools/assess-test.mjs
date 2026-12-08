// 立案评估与确认门：只测守卫（不调用模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-assess-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'assess.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

check('新增 IDEA_CONFIRM Gate 且文案清楚',
  db.GATE_LABELS.IDEA_CONFIRM === '立项确认（草稿定稿后开工）', db.GATE_LABELS.IDEA_CONFIRM)

const caseId = db.createCase('评估测试', '半导体', '张工')
const gates = db.gateStatus(caseId)
check('新案件该 Gate 初始为 PENDING', gates.IDEA_CONFIRM.decision === 'PENDING', gates.IDEA_CONFIRM)

// 没有评估时：守卫不拦，后面的"缺特征树"先报
let err = null
try { await agents.planSearch(caseId) } catch (error) { err = error }
check('没有评估时不拦（先报缺特征树）', /缺少特征树/.test(err?.message ?? ''), err?.message)

// 有评估但没确认：拦
db.saveArtifact(caseId, 'idea_assessment', { verdict: '可进入流程', one_line: '方向明确', directions: [], missing_materials: [] })
err = null
try { await agents.planSearch(caseId) } catch (error) { err = error }
check('有评估未确认时拒绝进入检索', /确认立项/.test(err?.message ?? ''), err?.message)

err = null
try { await agents.buildFeatureTree(caseId) } catch (error) { err = error }
check('未确认也能拆特征树（不报 Gate）', !/确认立项/.test(err?.message ?? ''), err?.message)

err = null
try { await agents.draftDisclosure(caseId) } catch (error) { err = error }
check('未确认也能写交底书草稿（不报 Gate）', !/确认立项/.test(err?.message ?? ''), err?.message)

err = null
try { await agents.planSearch(caseId) } catch (error) { err = error }
check('错误里给出可执行的下一步（点确认 / Gate 名）',
  /「确认立项，开始工作」/.test(err?.message ?? '') && /IDEA_CONFIRM/.test(err?.message ?? ''), err?.message)

// 用户确认后：放行（继续走到"缺特征树"）
db.decideGate(caseId, 'IDEA_CONFIRM', 'PASS', '确认开工', 'harness')
check('确认后 Gate 状态为 PASS', db.gateStatus(caseId).IDEA_CONFIRM.decision === 'PASS', db.gateStatus(caseId).IDEA_CONFIRM)
err = null
try { await agents.planSearch(caseId) } catch (error) { err = error }
check('确认后不再被守卫拦（改报缺特征树）', /缺少特征树/.test(err?.message ?? ''), err?.message)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
