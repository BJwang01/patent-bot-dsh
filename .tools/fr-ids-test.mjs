// FR 编号：全局唯一、跨案拒绝、旧编号迁移
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-fr-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'fr.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

/* ------------------------------------------------------- 新编号全局唯一 */
const A = db.createCase('A 案', '', '')
const B = db.createCase('B 案', '', '')
const fa1 = db.addFragment(A, '实验', 'A 案的第一条素材')
const fa2 = db.addFragment(A, '实验', 'A 案的第二条素材')
const fb1 = db.addFragment(B, '实验', 'B 案的第一条素材')

check('编号带案件号', fa1 === `FR-${A}-0001` && fa2 === `FR-${A}-0002`, [fa1, fa2])
check('两个案件的首条素材不再同号', fa1 !== fb1 && fb1 === `FR-${B}-0001`, [fa1, fb1])

/* --------------------------------------------------------- 跨案引用被拒 */
check('本案引用有效', JSON.stringify(db.verifyRefs(A, [fa1])) === JSON.stringify([[fa1], []]), db.verifyRefs(A, [fa1]))
check('拿 A 案的编号去 B 案校验 → 无效', JSON.stringify(db.verifyRefs(B, [fa1])) === JSON.stringify([[], [fa1]]), db.verifyRefs(B, [fa1]))
check('拿 A 案的编号去 B 案解析 → null', db.resolveRef(B, fa1) === null, db.resolveRef(B, fa1))
check('本案编号在本案可解析', db.resolveRef(A, fa1)?.text === 'A 案的第一条素材', db.resolveRef(A, fa1))

/* --------------------------------------------- 旧编号数据迁移（含产物引用） */
{
  const C = db.createCase('旧案', '', '')
  const D = db.createCase('另一个旧案', '', '')
  const conn = db.open()
  const insert = conn.prepare('INSERT INTO fragments(id,case_id,source,text,created_at) VALUES(?,?,?,?,?)')
  // 模拟历史数据：两个案件各有一条 FR-0001，语义完全不同
  insert.run('FR-0001', C, '实验', '旧案的真实实验数据', '2026-01-01 00:00:00')
  insert.run('FR-0002', C, '文档', '旧案的第二条', '2026-01-01 00:00:01')
  insert.run('FR-0001', D, '实验', '另一个旧案的数据', '2026-01-01 00:00:02')
  conn.prepare('INSERT INTO artifacts(case_id,kind,version,content,source_refs,current,created_at) VALUES(?,?,?,?,?,1,?)').run(
    C, 'idea_card', 1,
    JSON.stringify({ key_innovations: [{ text: '创新点', source_refs: ['FR-0001'] }], note: '见 {{P:工艺|FR-0002}}' }),
    JSON.stringify(['FR-0001']), '2026-01-01 00:00:03',
  )
  conn.prepare('INSERT INTO artifacts(case_id,kind,version,content,source_refs,current,created_at) VALUES(?,?,?,?,?,1,?)').run(
    D, 'idea_card', 1,
    JSON.stringify({ key_innovations: [{ text: 'D 的创新点', source_refs: ['FR-0001'] }] }),
    JSON.stringify(['FR-0001']), '2026-01-01 00:00:04',
  )

  db.close()   // 重新打开触发迁移
  db.open()

  const cIds = db.listFragments(C).map(row => row.id).sort()
  const dIds = db.listFragments(D).map(row => row.id).sort()
  check('迁移后旧编号改成带案件号',
    JSON.stringify(cIds) === JSON.stringify([`FR-${C}-0001`, `FR-${C}-0002`])
    && JSON.stringify(dIds) === JSON.stringify([`FR-${D}-0001`]), { cIds, dIds })
  check('迁移后素材内容不串案',
    db.resolveRef(C, `FR-${C}-0001`)?.text === '旧案的真实实验数据'
    && db.resolveRef(D, `FR-${D}-0001`)?.text === '另一个旧案的数据', '')

  const cArtifact = db.getArtifact(C, 'idea_card')
  const dArtifact = db.getArtifact(D, 'idea_card')
  check('产物 source_refs 跟着改写',
    JSON.stringify(cArtifact.source_refs) === JSON.stringify([`FR-${C}-0001`])
    && JSON.stringify(dArtifact.source_refs) === JSON.stringify([`FR-${D}-0001`]), { c: cArtifact.source_refs, d: dArtifact.source_refs })
  check('产物正文里的引用与占位符也改写',
    cArtifact.content.key_innovations[0].source_refs[0] === `FR-${C}-0001`
    && String(cArtifact.content.note).includes(`FR-${C}-0002`), cArtifact.content)
  check('另一个案件的产物没被改写错',
    dArtifact.content.key_innovations[0].source_refs[0] === `FR-${D}-0001`, dArtifact.content)

  // 幂等：再开关一次不应改变任何东西
  const before = JSON.stringify(db.listFragments(C))
  db.close(); db.open()
  check('迁移幂等（重复打开不变）', JSON.stringify(db.listFragments(C)) === before, '')
}

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
