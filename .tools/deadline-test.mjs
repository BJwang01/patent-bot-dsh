// 期限提醒 + 答复稿导出
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-deadline-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'deadline.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const docx = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? {}).slice(0, 300)}`)
}

const day = offset => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}

const caseId = db.createCase('期限测试', '半导体', '张工')

check('期限类型有中文标签', db.DEADLINE_KINDS.OA_REPLY === '审查意见答复期限', db.DEADLINE_KINDS)

const near = db.addDeadline(caseId, { kind: 'OA_REPLY', due_date: day(12), note: '第一次 OA' })
const far = db.addDeadline(caseId, { kind: 'FILING', due_date: day(90) })
check('新增期限返回完整记录', near.id > 0 && near.kind === 'OA_REPLY' && near.source === 'manual', near)
check('列表按到期日升序', db.listDeadlines(caseId).map(row => row.id)[0] === near.id, db.listDeadlines(caseId).map(r => r.id))

check('daysLeft 计算正确', db.daysLeft(near) === 12 || db.daysLeft(near) === 11, db.daysLeft(near))
check('已过期返回负数', db.daysLeft({ due_date: day(-3) }) <= -2, db.daysLeft({ due_date: day(-3) }))

const upcoming = db.upcomingDeadlines(30)
check('30 天窗口只提醒近的', upcoming.some(row => row.id === near.id) && !upcoming.some(row => row.id === far.id), upcoming.map(r => r.id))

db.completeDeadline(near.id)
check('完成后不再提醒', !db.upcomingDeadlines(30).some(row => row.id === near.id), db.upcomingDeadlines(30).map(r => r.id))
check('完成后记录完成时间', Boolean(db.getDeadline(near.id).completed_at), db.getDeadline(near.id))

/* 答复稿导出 */
const plan = {
  amendments: [
    { claim: '权利要求 1', original: '其特征在于定时对时', amended: '其特征在于退避重试', basis: '说明书第 3 段' },
  ],
  arguments: [
    { examiner_claim: 'D1 公开了对时步骤', our_position: 'D1 未公开退避重试', reasoning: 'D1 仅公开定时保持', evidence: '补充退避曲线对比数据' },
  ],
  conclusion: '请求在修改基础上继续审查',
  risks: ['依据段落需代理人核对'],
}
const buffer = docx.responseDocx({ title: '弱网退避对时', caseNo: String(caseId), version: 2, content: plan })
const files = docx.readZip(buffer)
const xml = files.find(file => file.name === 'word/document.xml').data.toString('utf8')

check('答复稿是非空 docx', Buffer.isBuffer(buffer) && buffer.length > 800, buffer?.length)
check('包含标题与版本', xml.includes('意见陈述书') && xml.includes('v2'), '')
check('修改对照表三要素齐全',
  xml.includes('修改前：其特征在于定时对时') && xml.includes('修改后：其特征在于退避重试') && xml.includes('修改依据：说明书第 3 段'), '')
check('意见陈述含立场与理由', xml.includes('我方立场：D1 未公开退避重试') && xml.includes('理由：D1 仅公开定时保持'), '')
check('证据与结论在内', xml.includes('证据：补充退避曲线对比数据') && xml.includes('请求在修改基础上继续审查'), '')
check('风险提示在内', xml.includes('风险提示') && xml.includes('依据段落需代理人核对'), '')
check('保留免责声明', xml.includes('不得直接作为答复文件使用'), '')
check('页脚页码仍在', files.some(file => file.name === 'word/footer1.xml') && xml.includes('footerReference'), '')

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
