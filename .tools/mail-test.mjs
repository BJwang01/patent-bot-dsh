// 邮件账户与真投递：假凭据后端 + 假案件，不触网
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-mail-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'mail.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const vault = await import(new URL('../plugin/lib/vault.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)

/** 假凭据服务：值只在内存里 */
const backend = (() => {
  const values = new Map()
  return {
    values,
    async resolve(ref) { return values.has(ref) ? { value: values.get(ref), source: 'store' } : undefined },
    async describe(ref) {
      const has = values.has(ref)
      const value = values.get(ref) ?? ''
      return { configured: has, writable: true, masked: has ? `${value.slice(0, 2)}••••${value.slice(-2)}` : undefined }
    },
    async set(ref, value) { values.set(ref, value) },
    async unset(ref) { values.delete(ref) },
  }
})()

vault.bind(backend)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ------------------------------------------------------------- 账户配置 */

check('未配置时 getMailAccount 为 null', db.getMailAccount() === null)

const entry = vault.createEntry({ label: 'SMTP 发信授权码', kind: 'mail', purpose: '发送交接包' })
await vault.put(entry.id, 'qq-auth-code-1234')

const account = db.saveMailAccount({
  host: 'smtp.qq.com', port: 465, secure: true, user: 'me@qq.com',
  from_name: '专利智能体', default_to: 'attorney@example.com', cc: 'ipr@example.com',
  vault_entry_id: entry.id,
})
check('账户落库并保留端口/SSL', account.host === 'smtp.qq.com' && account.port === 465 && account.secure === true, account)
check('账户不含明文授权码', !JSON.stringify(account).includes('qq-auth-code-1234'), account)
check('重复保存覆盖同一行（单账户模型）',
  db.saveMailAccount({ host: 'smtp.qq.com', port: 587, secure: false, user: 'me@qq.com', vault_entry_id: entry.id }).port === 587,
  db.getMailAccount())

/* --------------------------------------------------- 交接包发送（失败路径） */

const caseId = db.createCase('邮件测试案件', '嵌入式系统', '张工')
db.saveArtifact(caseId, 'disclosure', {
  technical_field: '弱网对时', background: '定时对时漂移', invention_content: '退避对时',
  drawings: '图1', embodiments: '30 s→300 s',
  claims: { independent: ['一种对时方法，其特征在于退避重试。'], dependent: [] }, pending: ['补实验数据'],
})
db.saveArtifact(caseId, 'feature_tree', { necessary_features: [{ id: 'F1', name: '退避对时', detail: '逐级拉长' }] })
db.saveArtifact(caseId, 'search_plan', { query_groups: [] })
db.saveArtifact(caseId, 'research_report', { rows: [], conclusion: '未检索到相关文件' })
db.saveArtifact(caseId, 'drawings', { files: ['fig1.png'] })
const assembled = handoff.assemble(caseId, ['退避必须逐级拉长吗？'], '秘密', true)
check('交接包 5 组件齐全', assembled.completeness === 5, assembled.completeness)

// 指向不可达端口：确定性失败，不需要网络
db.saveMailAccount({ host: '127.0.0.1', port: 1, secure: false, user: 'me@qq.com', default_to: 'attorney@example.com', vault_entry_id: entry.id })
const failed = await handoff.send(caseId, assembled.package.package_id, null)
check('连不上时返回 FAILED 并给原因', failed.ok === false && failed.mode === 'FAILED' && /发送失败/.test(failed.error ?? ''), failed)

// 没有账户 → 退回草稿，并说明缺什么
db.clearMailAccount()
const draft = await handoff.send(caseId, assembled.package.package_id, null)
check('没有账户时退回草稿并列出缺失项',
  draft.ok === true && draft.mode === 'DRAFT' && Array.isArray(draft.missing) && draft.missing.includes('邮件账户（服务器/账号）'), draft)
check('草稿文件真实落盘', fs.existsSync(draft.file), draft.file)
check('检索报告随包发出（附件含 检索报告-vN.docx）',
  Array.isArray(draft.attachments) && draft.attachments.some(name => /^检索报告-v\d+\.docx$/.test(name)), draft.attachments)

/* --------------------------------------------------- 附件内容正确性 */

db.saveMailAccount({ host: '127.0.0.1', port: 1, secure: false, user: 'me@qq.com', default_to: 'attorney@example.com', vault_entry_id: entry.id })
const again = await handoff.send(caseId, assembled.package.package_id, null)
check('有账户但连不上时不再写草稿（避免误导为已发出）', again.mode === 'FAILED', again.mode)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failedCount = results.filter(ok => !ok).length
console.log(`\n${results.length - failedCount}/${results.length} passed`)
process.exit(failedCount ? 1 : 0)
