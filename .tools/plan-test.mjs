// 编排计划工具：校验 + 产物（不调用模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-plan-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'plan.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const { execTool } = await import(new URL('../plugin/lib/orchestrator.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? {}).slice(0, 300)}`)
}

const caseId = db.createCase('计划测试', '半导体', '张工')

const empty = await execTool(caseId, 'plan_steps', { steps: [] })
check('空计划被拒绝', empty.ok === false && /至少要有一步/.test(empty.error ?? ''), empty)

const bad = await execTool(caseId, 'plan_steps', { steps: [{ title: '   ' }] })
check('只有空白标题也被拒绝', bad.ok === false, bad)

const saved = await execTool(caseId, 'plan_steps', {
  steps: [
    { title: '读取案件现状', tools: ['patent_get_case_state'] },
    { title: '写交底书', tools: ['patent_draft_disclosure'] },
    { title: '自检并落库', tools: ['patent_audit_traceability', 'patent_transition_state'] },
  ],
  note: '先看现状再写',
})
check('计划写入成功', saved.ok === true && Array.isArray(saved.steps) && saved.steps.length === 3, saved)

const artifact = db.getArtifact(caseId, 'plan')
check('plan 产物已落库', Boolean(artifact) && artifact.content.steps.length === 3, artifact?.content)
check('步骤带工具名', artifact.content.steps[1].tools[0] === 'patent_draft_disclosure', artifact.content.steps[1])
check('note 也保存', artifact.content.note === '先看现状再写', artifact.content.note)

const trimmed = await execTool(caseId, 'plan_steps', {
  steps: Array.from({ length: 12 }, (_, i) => ({ title: `步骤 ${i + 1}`, tools: Array.from({ length: 12 }, () => 'patent_x') })),
})
check('超过 8 步被截断', trimmed.ok === true && trimmed.steps.length === 8, trimmed.steps?.length)
check('每步工具最多 8 个', db.getArtifact(caseId, 'plan').content.steps[0].tools.length === 8, db.getArtifact(caseId, 'plan').content.steps[0])

const versions = db.listArtifactVersions(caseId, 'plan')
check('计划多版本（便于回看）', versions.length === 2 && versions[0].version === 2, versions)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
/* execTool 必须兜住 async 能力的异常（return 未 await 曾导致异常穿透到外层） */
{
  const bare = db.createCase('无命中案件', '软件', '测试')
  db.addFragment(bare, 'manual', '没有任何检索命中的案件')
  const result = await execTool(bare, 'build_search_report', {})
  check('异步能力抛错被兜住（返回 error 而不是抛出）',
    result && typeof result === 'object' && typeof result.error === 'string', result)
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
