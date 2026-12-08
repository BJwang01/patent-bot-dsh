// 来信入库：去重、未读列表、标记已处理（纯数据库层，不联网）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-inbox-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'inbox.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

const caseId = db.createCase('来信测试案', '传感节点', '张工')

const first = db.addInboxMessage('ip@lawfirm.com', {
  uid: 101, from: '张律师 <ip@lawfirm.com>', subject: '交底书意见', date: '2026-11-28 10:00',
})
check('首次入库返回 added', first.added === true, first)

const again = db.addInboxMessage('ip@lawfirm.com', { uid: 101, subject: '重复投递' })
check('同一账号同一 UID 不重复入库', again.added === false, again)
check('重复时返回原记录 id', again.id === first.id, { again, first })

const otherAccount = db.addInboxMessage('other@lawfirm.com', { uid: 101, subject: '另一账号' })
check('不同账号的同 UID 允许入库', otherAccount.added === true, otherAccount)

db.addInboxMessage('ip@lawfirm.com', { uid: 102, subject: '补充材料确认', from: 'ip@lawfirm.com' })

const unread = db.listInboxMessages({ unprocessedOnly: true })
check('未读列表只含未处理', unread.length === 3 && unread.every(item => item.processed === 0), unread.length)
check('未读列表按新到旧排序', String(unread[0].uid) === '102', unread.map(item => item.uid))

const processed = db.markInboxProcessed(first.id, { caseId })
check('标记已处理后返回该条', processed.processed === 1 && processed.case_id === caseId, processed)

const afterProcess = db.listInboxMessages({ unprocessedOnly: true })
check('已处理的不再出现在未读里', afterProcess.every(item => item.id !== first.id), afterProcess.length)

const all = db.listInboxMessages({ limit: 10 })
check('全量列表仍能查到已处理', all.some(item => item.id === first.id), all.length)

const missing = db.getInboxMessage(9999)
check('不存在的 id 返回 undefined 而不是抛错', missing === undefined, missing)

db.close()
fs.rmSync(dir, { recursive: true, force: true })

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
