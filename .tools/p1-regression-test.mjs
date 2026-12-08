// P1 回归：发信副本/防重发、产物版本、端点拼接、引用空值、OA 位置校验
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-p1-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'p1.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)
const smtp = await import(new URL('../plugin/lib/smtp.js', import.meta.url).href)
const llm = await import(new URL('../plugin/lib/llm.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

/* ------------------------------------------------------ 端点拼接（同一规则） */
{
  const cases = [
    ['https://api.deepseek.com/v1', 'https://api.deepseek.com/v1/chat/completions'],
    ['https://open.bigmodel.cn/api/paas/v4', 'https://open.bigmodel.cn/api/paas/v4/chat/completions'],
    ['http://127.0.0.1:8000', 'http://127.0.0.1:8000/v1/chat/completions'],
    ['https://api.deepseek.com/v1/chat/completions', 'https://api.deepseek.com/v1/chat/completions'],
  ]
  for (const [base, expected] of cases) {
    check(`端点：${base}`, agents.endpoint(base) === expected && llm.endpoint(base) === expected, agents.endpoint(base))
  }
  check('测试连接与真实生成用同一套拼接', agents.endpoint('https://x.test/v4') === llm.endpoint('https://x.test/v4'), '')
}

/* ---------------------------------------------------------------- 发信副本 */
{
  const calls = []
  const fakeSession = { writeRaw: text => calls.push(text) }
  smtp.writeData(fakeSession, 'Subject: x\r\n\r\n.dot line\r\nbody')
  check('writeData 写在传入的会话上（STARTTLS 后即 TLS 会话）', calls.length === 1, calls.length)
  check('writeData 做了行首点转义', calls[0].includes('\r\n..dot line'), JSON.stringify(calls[0]).slice(0, 120))
  check('writeData 以 <CRLF>.<CRLF> 结尾', calls[0].endsWith('\r\n.\r\n'), JSON.stringify(calls[0]).slice(-20))
}

/* ------------------------------------------------- 交接包：发送状态与防重发 */
{
  const caseId = db.createCase('P1 交接', '', '')
  // send() 现在按"发送这一刻"重新检查组件：先把 5 个组件备齐
  db.saveArtifact(caseId, 'disclosure', { technical_field: 'x' })
  db.saveArtifact(caseId, 'feature_tree', { necessary_features: [] })
  db.saveArtifact(caseId, 'research_report', { rows: [] })
  db.saveArtifact(caseId, 'drawings', { files: [] })
  db.saveArtifact(caseId, 'handoff_questions', { questions: ['q1'] })
  const pkgId = db.saveHandoff(caseId, { components: {}, title: 'P1 交接', classification: '秘密', questions: ['q1'] }, 5, false)
  const first = await handoff.send(caseId, pkgId, null)
  check('无账号时退回草稿', first.ok === true && first.mode === 'DRAFT', first)
  check('草稿带附件（multipart）', (() => {
    const eml = fs.readFileSync(first.file, 'utf8')
    return /Content-Disposition:\s*attachment/i.test(eml)
  })(), '')
  check('草稿不记发信线程（客户端会重写 Message-ID）', db.listThreads(10).length === 0, db.listThreads(10))
  check('草稿不标记已发送', db.getHandoff(caseId).sent_at === null, db.getHandoff(caseId).sent_at)

  // 模拟真实发送成功后的状态
  db.markPackageSent(pkgId)
  check('markPackageSent 写 sent_at 并锁定', Boolean(db.getHandoff(caseId).sent_at) && db.getHandoff(caseId).locked === 1, db.getHandoff(caseId))

  const again = await handoff.send(caseId, pkgId, null)
  check('已发送的版本默认拒绝重发', again.ok === false && again.mode === 'ALREADY_SENT', again)

  const forced = await handoff.send(caseId, pkgId, null, { resend: true })
  check('显式 resend 才允许重发', forced.ok === true && forced.mode === 'DRAFT', forced)

  // 换个人发是正常操作：同版本、不同收件人 → 不拦
  db.saveSentThread({ caseId, packageId: pkgId, messageId: 'caseX.pkgY.a@x.com', toAddr: 'a@lawfirm.com' })
  const other = await handoff.send(caseId, pkgId, null, { to: 'b@lawfirm.com' })
  check('换收件人重发不弹确认（直接发）', other.ok === true && other.mode === 'DRAFT', other)
  const sameAgain = await handoff.send(caseId, pkgId, null, { to: 'a@lawfirm.com' })
  check('同一收件人才要求确认', sameAgain.ok === false && sameAgain.mode === 'ALREADY_SENT', sameAgain)
}

/* ------------------------------------------------------------ 产物版本语义 */
{
  const caseId = db.createCase('P1 版本', '', '')
  const firstId = db.saveArtifact(caseId, 'disclosure', { title: '第一版' })
  const secondId = db.saveArtifact(caseId, 'disclosure', { title: '就地更新' })
  const rows = db.open().prepare('SELECT id,version,current FROM artifacts WHERE case_id=? AND kind=?').all(caseId, 'disclosure')
  check('就地更新不产生同版本重复行', rows.length === 1, rows)
  check('就地更新复用同一行', rows[0].id === firstId && secondId === firstId, rows[0])
  check('就地更新后内容是新内容', db.getArtifact(caseId, 'disclosure').content.title === '就地更新', db.getArtifact(caseId, 'disclosure').content)
  check('按版本号取也拿到新内容', db.getArtifact(caseId, 'disclosure', 1).content.title === '就地更新', db.getArtifact(caseId, 'disclosure', 1).content)

  db.saveArtifact(caseId, 'disclosure', { title: '第二版' }, [], true)
  const after = db.open().prepare('SELECT version,current FROM artifacts WHERE case_id=? AND kind=? ORDER BY id').all(caseId, 'disclosure')
  check('bumpVersion=true 才新建版本', after.length === 2 && after[1].version === 2 && after[1].current === 1, after)
  check('旧版本保留为历史', db.getArtifact(caseId, 'disclosure', 1).content.title === '就地更新', db.getArtifact(caseId, 'disclosure', 1))
}

/* --------------------------------------------------------- 引用为空也算不合格 */
{
  const caseId = db.createCase('P1 引用', '', '')
  const fr = db.addFragment(caseId, 'doc', '真实素材')
  const items = [
    { text: '有引用', source_refs: [fr] },
    { text: '无引用', source_refs: [] },
    { text: '编造引用', source_refs: ['FR-9999'] },
  ]
  const [kept, dropped, unsourced] = agents.validateAndFilter(caseId, items)
  check('有引用的保留', kept.length === 1 && kept[0].text === '有引用', kept)
  check('编造引用的丢弃', dropped === 1, dropped)
  check('无引用的单独计数并丢弃', unsourced === 1, unsourced)
}

/* ------------------------------------------------------- OA 位置必须可回溯 */
{
  const oaText = '对比文件1公开了重试调度层，参见第[0005]段。对比文件2公开了漂移补偿层。'
  const { matrix, dropped } = agents.verifyOaLocations([
    { feature_id: 'F1', d1_location: '第[0005]段' },
    { feature_id: 'F2', d1_location: '第[0088]段' },
    { feature_id: 'F3', d1_location: '', d2_location: '对比文件2公开了漂移补偿层' },
  ], oaText)
  check('原文有的位置保留', matrix[0].d1_location === '第[0005]段', matrix[0])
  check('编造的位置被清空并留档', matrix[1].d1_location === '' && matrix[1].d1_location_unverified === '第[0088]段', matrix[1])
  check('原文有的位置不误伤', matrix[2].d2_location === '对比文件2公开了漂移补偿层', matrix[2])
  check('位置丢弃计数正确', dropped === 1, dropped)
}

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
