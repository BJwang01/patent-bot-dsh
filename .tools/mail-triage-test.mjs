// 收信分诊：线程种子、白名单、未命中不落库、隐私边界
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-mail-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'mail.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)
const triageLib = await import(new URL('../plugin/lib/mail-triage.js', import.meta.url).href)
const imap = await import(new URL('../plugin/lib/imap.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

/* ---------------------------- Message-ID 种子 ---------------------------- */
const messageId = handoff.buildMessageId(23, 5, 'zhangsan@company.com')
check('Message-ID 带案件与包号，用发信域',
  /^case23\.pkg5\.[a-z0-9]+\.[a-f0-9]+@company\.com$/.test(messageId), messageId)
check('Message-ID 每次都不一样', handoff.buildMessageId(23, 5, 'a@b.com') !== handoff.buildMessageId(23, 5, 'a@b.com'), '')

/* ------------------------------- 白名单生成 ------------------------------ */
check('公司域名：地址 + 域名两条',
  handoff.allowlistPatterns('agent@lawfirm.com').join(',') === 'agent@lawfirm.com,@lawfirm.com',
  handoff.allowlistPatterns('agent@lawfirm.com'))
check('个人邮箱：只加完整地址，不加 @qq.com',
  handoff.allowlistPatterns('lawyer@qq.com').join(',') === 'lawyer@qq.com',
  handoff.allowlistPatterns('lawyer@qq.com'))
check('带显示名的地址能剥出邮箱',
  handoff.allowlistPatterns('王律师 <WANG@LawFirm.com>').join(',') === 'wang@lawfirm.com,@lawfirm.com',
  handoff.allowlistPatterns('王律师 <WANG@LawFirm.com>'))

/* ------------------------------ 线程反查 ------------------------------ */
const caseId = db.createCase('邮箱分诊测试', '物联网', '张工')
handoff.rememberOutgoingThread({ caseId, packageId: 5, messageId, toAddr: 'agent@lawfirm.com', subject: '[秘密] 专利交接包 · 测试' })
check('发信线程落库', db.listThreads(10).some(row => row.message_id === messageId), db.listThreads(10))
check('发信同时把收件人写进白名单',
  db.matchAllowlist('x@lawfirm.com')?.pattern === '@lawfirm.com', db.listAllowlist())

const reply = {
  uid: '101',
  from: '王律师 <wang@lawfirm.com>',
  subject: 'Re: [秘密] 专利交接包 · 测试',
  references: `<other@x.com> <${messageId}>`,
  inReplyTo: `<${messageId}>`,
}
const byThread = triageLib.classifyIncoming(reply)
check('回信靠 References 命中线程并归到案件',
  byThread?.reason === 'thread' && byThread.caseId === caseId, byThread)

const forwarded = { uid: '102', from: '助理 <assistant@lawfirm.com>', subject: '转发：交接包意见', references: '', inReplyTo: '' }
const bySender = triageLib.classifyIncoming(forwarded)
check('同所其他人靠 @域名 白名单命中',
  bySender?.reason === 'sender', bySender)

const stranger = { uid: '103', from: '促销 <promo@shop.com>', subject: '双十二大促', references: '', inReplyTo: '' }
check('陌生邮件不命中，直接丢弃', triageLib.classifyIncoming(stranger) === null, triageLib.classifyIncoming(stranger))

const personalMail = { uid: '104', from: '朋友 <friend@qq.com>', subject: '周末聚一下', references: '', inReplyTo: '' }
check('个人邮箱的私人邮件不命中（公共域名不进白名单）',
  triageLib.classifyIncoming(personalMail) === null, triageLib.classifyIncoming(personalMail))

/* --------------------------- 批量分诊与落库 --------------------------- */
const batch = triageLib.triage([reply, forwarded, stranger, personalMail])
check('批量分诊：2 封留下、2 封丢弃', batch.kept.length === 2 && batch.ignored === 2, batch)

for (const item of batch.kept) {
  db.addInboxMessage('me@company.com', { ...item, caseId: item.caseId, reason: item.reason })
}
const stored = db.listInboxMessages({ limit: 50 })
check('只有命中的来信入库（陌生/私人邮件不进库）', stored.length === 2
  && !stored.some(row => row.from_addr.includes('promo') || row.from_addr.includes('friend')), stored.map(row => row.from_addr))
check('入库带命中原因', stored.every(row => ['thread', 'sender'].includes(row.match_reason)), stored.map(row => row.match_reason))
check('线程命中的那封已归到案件', stored.some(row => row.case_id === caseId), stored.map(row => row.case_id))

check('同 UID 不重复入库', db.addInboxMessage('me@company.com', { uid: '101', from: 'x', subject: 'y' }).added === false, '')

/* ------------------------------ 清理与撤销 ---------------------------- */
check('一键清除本地邮件记录', db.clearInboxMessages() === 2 && db.listInboxMessages({ limit: 5 }).length === 0, db.listInboxMessages({ limit: 5 }))
check('清除邮件不清白名单', db.listAllowlist().length >= 2, db.listAllowlist())

/* ------------------------------ IMAP 日期格式 ------------------------- */
check('IMAP SEARCH 日期用 dd-Mon-yyyy',
  /^\d{1,2}-[A-Z][a-z]{2}-\d{4}$/.test(imap.imapDate(Date.UTC(2026, 11, 5))), imap.imapDate(Date.UTC(2026, 11, 5)))

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
