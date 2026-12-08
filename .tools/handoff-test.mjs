// Deterministic handoff tests (no model calls).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-handoff-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'handoff.db')

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 280)}`)
}

const caseId = db.createCase('TEST-交接包', '嵌入式系统', '张工')
db.saveArtifact(caseId, 'disclosure', { technical_field: '封装' })
db.saveArtifact(caseId, 'feature_tree', { necessary_features: [{ id: 'F1' }] })
db.saveArtifact(caseId, 'search_plan', { query_groups: [] })

// 收紧规则：检索计划不算检索报告——只有真正的 research_report 才让组件就绪
const planOnly = handoff.checkComponents(caseId)
check('检索计划不算检索报告（收紧规则）', planOnly.components.search_report.ready === false, planOnly.components.search_report)

db.saveArtifact(caseId, 'research_report', { rows: [], conclusion: '未检索到相关文件' })
const partial = handoff.checkComponents(caseId)
check('3 组件就绪 / 缺附图与问题', partial.completeness === 3 && partial.ready_to_send === false, partial)
check('缺项能逐项指出', partial.components.drawings.ready === false && partial.components.questions.ready === false, partial.components)

const draft1 = handoff.assemble(caseId, null, '秘密', true)
check('缺组件时仍可保存草稿但不可发送', draft1.ok === true && draft1.ready_to_send === false, draft1)
check('第一版 version=1', db.getHandoff(caseId)?.version === 1, db.getHandoff(caseId))

const questions = ['“退避对时”是否必须逐级拉长？', '时钟漂移的判定方法是什么？', '是否要保护成功后恢复默认周期？']
db.saveArtifact(caseId, 'drawings', { files: ['fig1.png'] })
const full = handoff.assemble(caseId, questions, '秘密', true)
check('补齐后 5/5 组件齐全', full.completeness === 5 && full.ready_to_send === true, full)
check('问题清单已持久化', db.getArtifact(caseId, 'handoff_questions')?.content?.questions?.length === 3,
  db.getArtifact(caseId, 'handoff_questions')?.content)
const latest = db.getHandoff(caseId)
check('新版本递增且旧版被锁定', latest.version === 2 && latest.locked === 0, latest)

const stale = await handoff.send(caseId, draft1.package.package_id, 1)
check('拒绝发送被取代的旧版本', stale.ok === false && /旧版/.test(stale.error), stale)

const sent = await handoff.send(caseId, latest.id, 1)
check('发送走草稿模式并落盘', sent.ok === true && sent.mode === 'DRAFT' && fs.existsSync(sent.file), sent)
const eml = fs.readFileSync(sent.file, 'utf8')
// 草稿现在是 multipart（带附件），正文在 text/plain 分段里
const textPart = eml.split(/--[^\r\n]+/).find(chunk => chunk.includes('Content-Type: text/plain')) ?? ''
const bodyBase64 = textPart.split('\r\n\r\n')[1] ?? ''
const bodyText = Buffer.from(bodyBase64.replace(/\r\n/g, ''), 'base64').toString('utf8')
check('草稿正文含案件与密级', bodyText.includes('TEST-交接包') && bodyText.includes('秘密'), bodyText.slice(0, 120))
check('草稿正文含 3 个重点问题', bodyText.includes('退避对时') && bodyText.includes('恢复默认周期'), bodyText.slice(-160))
check('草稿带水印', /\[秘密\] CASE #\d+/.test(bodyText), bodyText.slice(-80))
check('发送后交接包被锁定', db.getHandoff(caseId).locked === 1, db.getHandoff(caseId).locked)

const noAgency = handoff.route(caseId, latest.id)
check('未登记机构时拒绝路由且不编造', noAgency.ok === false && /未登记代理机构/.test(noAgency.error), noAgency)

handoff.registerAgency({ name: '甲所', agent: '李代理', specialties: ['嵌入式系统', '封装'], load: 3 })
handoff.registerAgency({ name: '乙所', agent: '王代理', specialties: ['通信'], load: 0 })
const routed = handoff.route(caseId, latest.id)
check('按领域匹配选中甲所', routed.ok === true && routed.selected.agency === '甲所', routed.selected)
check('候选带匹配度与负载', routed.candidates.length === 2 && routed.candidates.every(item => 'score' in item), routed.candidates)
check('抄送 IPR', routed.cc_ipr === true, routed.cc_ipr)
check('路由留痕入库', db.listRoutes().length === 1, db.listRoutes())

check('3 工作日内不催办', handoff.overdueRoutes(3).length === 0, handoff.overdueRoutes(3))

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
