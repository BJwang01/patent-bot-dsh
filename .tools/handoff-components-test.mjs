// 交接包 5 组件：补齐路径必须可达（曾经 drawings / questions 永远凑不齐）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-handoff-components-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'handoff.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

const caseId = db.createCase('交接包组件测试', '软件', '张工')
let comp = handoff.checkComponents(caseId)
check('空案件只有 0/5', comp.completeness === 0 && !comp.ready_to_send, comp.completeness)

db.saveArtifact(caseId, 'disclosure', { title: 'x', technical_field: 'y', drawings: '图 1 整体结构示意图；图 2 贴标头剖面示意图。' })
comp = handoff.checkComponents(caseId)
check('交底书里写了附图说明 → 附图组件算齐', comp.components.drawings.ready === true, comp.components.drawings)

db.saveArtifact(caseId, 'feature_tree', { nodes: [] })
db.saveArtifact(caseId, 'search_plan', { keywords: ['贴标'] })
comp = handoff.checkComponents(caseId)
check('检索计划不再算检索报告（收紧）', comp.components.search_report.ready === false, comp.components.search_report)
db.saveArtifact(caseId, 'research_report', { rows: [], conclusion: '未检索到相关文件' })
comp = handoff.checkComponents(caseId)
check('真正的检索报告才算齐', comp.components.search_report.ready === true, comp.components.search_report)

const assembled = handoff.assemble(caseId, ['问题一：幅宽范围？', '问题二：节点类型？', '问题三：精度要求？'])
check('填写 3 个问题后达到 5/5 可发送',
  assembled.completeness === 5 && assembled.ready_to_send === true, { completeness: assembled.completeness, ready: assembled.ready_to_send })
check('问题落库为 handoff_questions 产物',
  db.getArtifact(caseId, 'handoff_questions') !== null, db.listArtifacts(caseId).map(item => item.kind))

const caseB = db.createCase('无附图豁免', '软件', '张工')
db.saveArtifact(caseB, 'disclosure', { title: 'b', technical_field: 'x' })
db.saveArtifact(caseB, 'feature_tree', { nodes: [] })
db.saveArtifact(caseB, 'research_report', { rows: [] })
const before = handoff.checkComponents(caseB)
check('没有附图时是 2/5', before.completeness === 3, before.completeness)
const waived = handoff.assemble(caseB, ['q1'], '秘密', true, { allowMissingDrawings: true })
check('豁免可以不带附图发送', waived.completeness === 5 && waived.ready_to_send === true, waived.completeness)
check('豁免在交接包里留痕', waived.package?.waiver !== null && waived.package?.components?.drawings?.waived === true, waived.package?.waiver)

/* 暂不写 3 个重点问题：明确勾选后也应可发送，且留痕 */
{
  const caseC = db.createCase('不写问题', '软件', '张工')
  db.saveArtifact(caseC, 'disclosure', { title: 'c', technical_field: 'x' })
  db.saveArtifact(caseC, 'feature_tree', { nodes: [] })
  db.saveArtifact(caseC, 'research_report', { rows: [] })
  db.saveArtifact(caseC, 'drawings', { files: ['f.png'] })
  const blocked = handoff.checkComponents(caseC)
  check('没写问题且没勾选时仍是 4/5', blocked.completeness === 4 && blocked.ready_to_send === false, blocked.completeness)

  const waivedQuestions = handoff.assemble(caseC, [], '秘密', true, { allowMissingQuestions: true })
  check('勾选"暂不写问题"后可发送', waivedQuestions.completeness === 5 && waivedQuestions.ready_to_send === true, waivedQuestions.completeness)
  check('问题豁免留痕', waivedQuestions.package?.components?.questions?.waived === true, waivedQuestions.package?.components?.questions)
  const recheck = handoff.checkComponents(caseC)
  check('豁免落库后复查仍是 5/5（刷新页面不会打回）', recheck.completeness === 5 && recheck.components.questions.ready === true, recheck.completeness)
}

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
