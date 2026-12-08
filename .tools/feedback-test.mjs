// 律师意见回流：.docx 读取 + 守卫（不调用模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-feedback-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'feedback.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)
const docx = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ------------------------------------------------------- docx 往返读取 */

const buffer = docx.disclosureDocx({
  title: '技术交底书 · 测试',
  version: 1,
  content: {
    technical_field: '弱网对时',
    background: '定时对时漂移',
    invention_content: '退避重试',
    drawings: '图1',
    embodiments: '30 s → 300 s / 20 min',
    claims: { independent: ['一种对时方法，其特征在于退避重试。'], dependent: [] },
    pending: ['补实验'],
  },
})
const text = docx.docxText(buffer)
check('docxText 能读回段落文本', text.includes('弱网对时') && text.includes('退避重试'), text.slice(0, 120))
check('docxText 保留章节标题', text.includes('一、技术领域') && text.includes('六、关于权利要求'), text.slice(0, 200))
check('docxText 读到律师撰写说明', text.includes('权利要求由代理律师撰写'), '')
check('docxText 拒绝非 docx', (() => {
  try { docx.docxText(Buffer.from('not a zip')) } catch (error) { return /不是有效的 \.docx/.test(error.message) }
  return false
})(), '')

/* --------------------------------------------------------------- 守卫 */

const caseId = db.createCase('意见回流测试', '半导体', '张工')

let err = null
try { await agents.ingestAttorneyFeedback(caseId, '   ') } catch (error) { err = error }
check('空意见直接拒绝', err?.name === 'AgentError' && /没有意见内容/.test(err.message), err?.message)

// 没有意见时，路径层应拒绝生成任务（这里直接测产物缺失的判定）
check('尚无意见产物', db.getArtifact(caseId, 'attorney_feedback') === null)

/* ------------------------------------------------- 决策复用（A1/A2 编号） */

db.saveArtifact(caseId, 'attorney_feedback', {
  items: [
    { id: 'A1', severity: '高', target: '独权', title: '独权缺少必要特征', suggestion: '并入 F1', source_quote: '独权没有体现退避重试' },
    { id: 'A2', severity: '中', target: '说明书', title: '实施例缺参数', suggestion: '补温度区间', source_quote: '实施例数据不足' },
  ],
  summary_stats: { total: 2, high: 1 },
})
db.decideRevision(caseId, 'A1', 'ADOPTED')
db.decideRevision(caseId, 'A2', 'IGNORED')
const decisions = db.listRevisionDecisions(caseId)
check('律师意见可复用同一套决策表', decisions.length === 2 && decisions[0].item_id === 'A1' && decisions[0].decision === 'ADOPTED', decisions)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
