// P0 回归：状态机合法边 / Gate 撤销 / Gate 预签 / 公开风险合并 / 删案外键与残留 / 导入事务不跨 await
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-p0-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'p0.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const bulk = await import(new URL('../plugin/lib/bulk.js', import.meta.url).href)
const { zipStore } = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}
const throws = fn => { try { fn(); return null } catch (error) { return error } }

/* ------------------------------------------------------------------ 状态机 */
{
  const c = db.createCase('边')
  check('IDEA 只能去 SCREEN', JSON.stringify(db.nextStates('IDEA')) === '["SCREEN"]', db.nextStates('IDEA'))
  const jump = throws(() => db.transition(c, 'AGENCY'))
  check('IDEA 直接跳 AGENCY 被拒', Boolean(jump && /不允许/.test(jump.message)), jump?.message)
  const jump2 = throws(() => db.transition(c, 'EXAM'))
  check('IDEA 直接跳 EXAM 被拒', Boolean(jump2 && /不允许/.test(jump2.message)), jump2?.message)

  db.decideGate(c, 'SCREEN_DECISION', 'PASS')
  db.transition(c, 'SCREEN')
  const back = throws(() => db.transition(c, 'IDEA'))
  check('SCREEN 不能回退 IDEA（边表里没有这条边）', Boolean(back && /不允许/.test(back.message)), back?.message)
}

/* -------------------------------------------------------------- Gate 预签 */
{
  const c = db.createCase('预签')
  const early = throws(() => db.decideGate(c, 'FILING_SIGN', 'PASS', '', 'x'))
  check('IDEA 阶段不能预签定稿门', Boolean(early && /阶段签/.test(early.message)), early?.message)
  const early2 = throws(() => db.decideGate(c, 'ARCHIVE_CONFIRM', 'PASS', '', 'x'))
  check('IDEA 阶段不能预签归档门', Boolean(early2 && /阶段签/.test(early2.message)), early2?.message)
  check('IDEA 阶段可以签立项/申请决策门',
    Boolean(db.decideGate(c, 'IDEA_CONFIRM', 'PASS') && db.decideGate(c, 'SCREEN_DECISION', 'PASS')), '')
  check('未知案件签门被拒', Boolean(throws(() => db.decideGate(999999, 'IDEA_CONFIRM', 'PASS'))), '')
}

/* ------------------------------------------------------------ Gate 撤销生效 */
{
  const c = db.createCase('撤销')
  db.decideGate(c, 'SCREEN_DECISION', 'PASS')
  db.decideGate(c, 'SCREEN_DECISION', 'REJECT', '发现问题撤回')
  const blocked = throws(() => db.transition(c, 'SCREEN'))
  check('先签后撤：推进被 GateBlocked 拦住', Boolean(blocked && /Gate 未通过/.test(blocked.message)), blocked?.message)
  db.decideGate(c, 'SCREEN_DECISION', 'PASS', '复议通过')
  check('复议通过后可以推进', Boolean(db.transition(c, 'SCREEN').ok), '')
}

/* ------------------------------------------------------- 公开风险合并语义 */
{
  const c = db.createCase('风险')
  db.saveDisclosureCheck(c, { paper: true, note: '已投稿' })
  db.saveDisclosureCheck(c, { note: '补一句备注' })
  const row = db.getDisclosureCheck(c)
  check('只补备注不会清掉「已投稿」', row.paper === 1 && row.note === '补一句备注', row)
  db.saveDisclosureCheck(c, { paper: false, note: '撤回投稿记录' })
  check('显式传 false 可以改回未公开', db.getDisclosureCheck(c).paper === 0, db.getDisclosureCheck(c))
}

/* --------------------------------------------------------- 删案：外键与残留 */
{
  const c = db.createCase('删案')
  const idea = db.addIdea({ caseId: c, title: 'i', summary: 's', whyRelevant: 'r' })
  db.triageIdea(idea, 'ADOPTED')
  db.addInboxMessage('me@x.com', { uid: 'u1', from: 'a@lawfirm.com', subject: 'Re', caseId: c, reason: 'thread' })
  db.saveSentThread({ caseId: c, packageId: 1, messageId: 'caseX.pkg1@x.com', toAddr: 'a@lawfirm.com' })
  db.addAllowlist('a@lawfirm.com', { caseId: c })

  const removed = throws(() => db.deleteCase(c))
  check('有 idea_feedback / 来信 / 线程时删案不报错', removed === null, removed?.message)
  check('案件确实删掉了', db.getCase(c) === null, '')
  check('发信线程随案件删除', !db.listThreads(50).some(row => row.case_id === c), '')
  const orphanInbox = db.listInboxMessages({ limit: 10 }).filter(row => row.case_id === c)
  check('来信保留但解除案件关联（不留悬空 case_id）', orphanInbox.length === 0, orphanInbox)
  check('白名单保留但解除案件关联',
    db.listAllowlist().every(row => row.case_id !== c), db.listAllowlist())
}

/* --------------------------------------------- 导入事务不跨 await（并发安全） */
{
  const entries = Array.from({ length: 400 }, (_, i) => ({
    name: `DOC/${String(i).padStart(4, '0')}.xml`,
    data: Buffer.from(`<business:PatentDocumentAndRelated xmlns:business="x" xmlns:base="y">
      <business:BibliographicData><business:PublicationReference dataFormat="standard"><base:DocumentID>
      <base:DocNumber>${2000000 + i}</base:DocNumber><base:Kind>A</base:Kind><base:Date>20261205</base:Date>
      </base:DocumentID></business:PublicationReference>
      <business:InventionTitle>并发测试 ${i}</business:InventionTitle></business:BibliographicData>
      <business:Abstract><base:Paragraphs>摘要 ${i}</base:Paragraphs></business:Abstract>
      </business:PatentDocumentAndRelated>`, 'utf8'),
  }))
  const zipPath = path.join(dir, 'many.zip')
  fs.writeFileSync(zipPath, zipStore(entries))

  const importing = bulk.importPath(zipPath)
  await new Promise(resolve => setImmediate(resolve)) // 让导入进到第一个让出点
  const target = db.createCase('并发删')
  let pruneError = null
  try { db.pruneArtifacts(target, null, 3) } catch (error) { pruneError = error }
  let deleteError = null
  try { db.deleteCase(target) } catch (error) { deleteError = error }
  const result = await importing

  check('导入进行中：清理产物不再撞事务嵌套', pruneError === null, pruneError?.message)
  check('导入进行中：删除案件不再撞事务嵌套', deleteError === null, deleteError?.message)
  check('导入本身仍然成功', result.docs === 400, JSON.stringify({ docs: result.docs, errors: result.errors.slice(0, 2) }))
}

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
