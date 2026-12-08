// R2 回归：OA notice_date 硬门槛、token 熔断导出、askConfirm 安全默认（源码契约）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(os.tmpdir(), `patent-r2-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'r2.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

/* ---------------------------------------------- prosecute 缺 notice_date */
{
  const caseId = db.createCase('R2 OA')
  db.addFragment(caseId, '实验记录', '节点/网关/云端三层，续航 19 个月。')
  let err = null
  try {
    await agents.runAgent(caseId, 'prosecute', { oa_text: '第一次审查意见通知书：权利要求1不具备创造性。' })
  } catch (cause) { err = cause }
  check('prosecute 缺 notice_date 被拒', err?.name === 'AgentError' && /notice_date|发文日/.test(err.message), err?.message)

  let err2 = null
  try {
    await agents.runAgent(caseId, 'prosecute', {
      oa_text: '第一次审查意见通知书：权利要求1不具备创造性。',
      notice_date: '不是日期',
    })
  } catch (cause) { err2 = cause }
  check('prosecute 非法 notice_date 被拒', Boolean(err2 && /notice_date|发文日|YYYY/.test(err2.message)), err2?.message)
}

/* ---------------------------------------------- computeOaDueDate 口径 */
{
  const a = agents.computeOaDueDate('2026-01-15', '第一次审查意见通知书')
  const b = agents.computeOaDueDate('2026-01-15', '第二次审查意见通知书')
  check('一通 +4 个月', a.due_date === '2026-05-15' && a.months === 4, a)
  check('再通 +2 个月', b.due_date === '2026-03-15' && b.months === 2, b)
}

/* ---------------------------------------------- token 熔断可调用 */
{
  const caseId = db.createCase('R2 budget')
  check('未超预算时 assertCaseTokenBudget 不抛', (() => {
    try { agents.assertCaseTokenBudget(caseId); return true } catch { return false }
  })(), '')
  // 写入夸张的 runs 模拟超预算
  process.env.PATENT_AGENT_CASE_TOKEN_BUDGET = '10'
  for (let i = 0; i < 3; i += 1) db.logRun(caseId, 'x', 'm', 5, 5, 'OK', 't')
  let blew = null
  try { agents.assertCaseTokenBudget(caseId) } catch (cause) { blew = cause }
  check('超预算时熔断', blew?.name === 'AgentError' && /熔断|预算/.test(blew.message), blew?.message)
  delete process.env.PATENT_AGENT_CASE_TOKEN_BUDGET
}

/* ---------------------------------------------- orchestrator 源码契约 */
{
  const src = fs.readFileSync(path.join(root, 'plugin/lib/orchestrator.js'), 'utf8')
  check('编排主循环调用 assertCaseTokenBudget', /assertCaseTokenBudget\(caseId\)/.test(src), '')
  check('编排 fetch 使用 stage.key', /Bearer \$\{stage\.key/.test(src), '')
}

/* ---------------------------------------------- client 源码契约 */
{
  const src = fs.readFileSync(path.join(root, 'plugin/client.js'), 'utf8')
  check('askConfirm 缺省 false', /return false\n    \}/.test(src) && /__PA_ASK_CONFIRM__/.test(src), '')
  check('OA 表单含 notice_date', /notice_date: noticeDate/.test(src) && /发文日/.test(src), '')
  check('搜索空态不再谎称没有案件', /没有匹配的案件/.test(src), '')
  check('Gate 文案为 6', /6 个人工 Gate/.test(src), '')
  check('公开风险有产品表单', /function RiskCheckCard/.test(src) && !/旧版界面或通过 API \/risk/.test(src), '')
  check('主对话保留 pendingUser 于错误', /保留用户那句话在对话里/.test(src), '')
}

const failed = results.filter(ok => !ok).length
console.log(`\nr2-regression: ${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
