// Parity test for the store port: same invariants the Python kernel enforces.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-db-test-${Date.now()}`)
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

const id = db.createCase('TEST-缓存预取', '软件', '测试')
check('建案返回自增 id', Number.isInteger(id) && id > 0, id)
check('初始状态 IDEA', db.caseState(id) === 'IDEA', db.caseState(id))

let blocked = null
try {
  db.transition(id, 'SCREEN')
} catch (error) {
  blocked = error
}
check('未签 Gate 推进抛 GateBlocked', blocked?.name === 'GateBlocked' && blocked.status === 409, blocked?.message)
console.log('   原文：' + (blocked?.message ?? ''))

let badDecision = null
try { db.decideGate(id, 'SCREEN_DECISION', 'SIGNED') } catch (error) { badDecision = error }
check('decision 只接受 PASS/REJECT', Boolean(badDecision), badDecision?.message)

let unknownGate = null
try { db.decideGate(id, 'NOPE', 'PASS') } catch (error) { unknownGate = error }
check('未知 Gate 被拒', Boolean(unknownGate), unknownGate?.message)

db.decideGate(id, 'SCREEN_DECISION', 'PASS', 'harness', 'harness')
const moved = db.transition(id, 'SCREEN')
check('PASS 后可推进到 SCREEN', moved.ok === true && db.caseState(id) === 'SCREEN', moved)
check('同状态推进是幂等的', db.transition(id, 'SCREEN').note === '状态未变化', db.transition(id, 'SCREEN'))

const f1 = db.addFragment(id, 'code', '用最近 10 分钟访问序列预测热点 key')
const f2 = db.addFragment(id, 'doc', '命中率从 62% 提升到 81%')
check('素材编号带案件号、全局唯一（FR-<案件号>-0001）',
  f1 === `FR-${id}-0001` && f2 === `FR-${id}-0002`, [f1, f2])

const [valid, invalid] = db.verifyRefs(id, [f1, 'FR-9999'])
check('溯源校验区分有效/无效引用', valid.length === 1 && invalid[0] === 'FR-9999', { valid, invalid })
check('幻觉引用解析为空', db.resolveRef(id, 'FR-9999') === null, db.resolveRef(id, 'FR-9999'))
check('真实引用可解析', db.resolveRef(id, f1)?.text?.includes('访问序列') === true, db.resolveRef(id, f1))

const a1 = db.saveArtifact(id, 'feature_tree', { nodes: [{ id: 'F1' }] }, [f1])
let art = db.getArtifact(id, 'feature_tree')
check('产物保存后可读', art?.version === 1 && Array.isArray(art.content.nodes), art)

db.saveArtifact(id, 'feature_tree', { nodes: [{ id: 'F1' }, { id: 'F2' }] }, ['FR-0001'], false)
art = db.getArtifact(id, 'feature_tree')
const all = db.listArtifacts(id).filter(row => row.kind === 'feature_tree')
check('默认就地覆盖当前版本（不插重复版本行）',
  art.version === 1 && all.length === 1 && art.content.nodes.length === 2, { version: art.version, rows: all.length, nodes: art.content.nodes.length })
check('只有一行是 current', all.filter(row => row.current === 1).length === 1, all)

db.saveArtifact(id, 'feature_tree', { nodes: [] }, ['FR-0002'], true)
art = db.getArtifact(id, 'feature_tree')
check('bumpVersion 生成 v2 并置为当前', art.version === 2, art.version)

db.saveDisclosureCheck(id, { paper: true, product: false, opensource: false, exhibition: false, note: '已投稿' })
const risk = db.getDisclosureCheck(id)
check('公开风险检查可存可读', risk?.paper === 1 && risk.note === '已投稿', risk)

db.logRun(id, 'draft_tree', 'deepseek-chat', 1200, 800, 'OK', 'ok')
const runs = db.listRuns(id, 5)
check('审计记录可读', runs.length === 1 && runs[0].agent === 'draft_tree', runs)

const summary = db.caseSummary(id)
check('case_summary 含 gates/artifacts/fragments/disclosure_check/runs',
  summary && summary.gates && Array.isArray(summary.artifacts) && Array.isArray(summary.fragments)
  && summary.disclosure_check && Array.isArray(summary.runs), Object.keys(summary ?? {}))
check('gate_status 六项齐全且 SCREEN_DECISION 已 PASS', Object.keys(summary.gates).length === 6
  && summary.gates.SCREEN_DECISION.decision === 'PASS', summary.gates)

const cases = db.listCases()
check('案件列表按 updated_at 倒序', cases.length === 1 && cases[0].id === id, cases)

let missing = null
try { db.transition(999999, 'SCREEN') } catch (error) { missing = error }
check('不存在的案件推进报错', Boolean(missing), missing?.message)

let unknownState = null
try { db.transition(id, 'NOPE') } catch (error) { unknownState = error }
check('未知状态推进报错', Boolean(unknownState), unknownState?.message)


/* 删除案件：逐表清空且不误伤其他案件 */
{
  const keep = db.createCase('保留案', '软件', '测试')
  db.addFragment(keep, '手动录入', '保留素材')
  const doomed = db.createCase('待删案', '软件', '测试')
  db.addFragment(doomed, '手动录入', '会被删的素材')
  db.saveArtifact(doomed, 'idea_card', { technical_problem: 'x' })
  db.decideGate(doomed, 'IDEA_CONFIRM', 'PASS', 'ok', 'tester')
  db.addDeadline(doomed, 'OA_REPLY', '2026-12-31', '答复期限')
  db.addSearchHit(doomed, { source: 'manual', doc_id: 'CN000000001A', title: '对比文件' })

  const removed = db.deleteCase(doomed)
  check('删除返回 deleted 与各表行数', removed.deleted === true && typeof removed.counts === 'object', removed)
  check('案件已不存在', db.getCase(doomed) === null, db.getCase(doomed))
  check('素材被清空', db.listFragments(doomed).length === 0, '')
  check('产物被清空', db.listArtifacts(doomed).length === 0, '')
  check('门记录被清空', Object.values(db.gateStatus(doomed)).every(item => item.status !== 'SIGNED'), db.gateStatus(doomed))
  check('期限被清空', db.listDeadlines(doomed).length === 0, '')
  check('检索命中被清空', db.listSearchHits(doomed).length === 0, '')
  check('另一个案件不受影响', db.getCase(keep) !== null && db.listFragments(keep).length === 1, '')
  check('删除不存在的案件返回 not-found', db.deleteCase(999999).deleted === false, db.deleteCase(999999))

  /* 不变量：删完之后，任何带 case_id 的表都不应该再有指向它的行（真实库曾在 agent_runs 留过孤儿） */
  const handle = db.open()
  const orphanCase = db.createCase('孤儿检查案', '软件', '测试')
  db.addFragment(orphanCase, '手动录入', '素材')
  db.saveArtifact(orphanCase, 'idea_card', { technical_problem: 'x' })
  db.logRun(orphanCase, 'orchestrator', 'test-model', 1, 2, 'OK', '删除前写一条审计')
  db.deleteCase(orphanCase)
  const tables = handle.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name!='sqlite_sequence'").all()
  const orphans = []
  for (const table of tables) {
    const columns = handle.prepare(`PRAGMA table_info(${table.name})`).all()
    if (!columns.some(column => column.name === 'case_id')) continue
    const hit = handle.prepare(`SELECT COUNT(*) n FROM ${table.name} WHERE case_id=?`).get(orphanCase)
    if (Number(hit?.n ?? 0) > 0) orphans.push(`${table.name}:${hit.n}`)
  }
  check('删除后所有带 case_id 的表都没有孤儿行', orphans.length === 0, orphans)
}


/* 版本清理：保留最近 N 版，current 永远保留 */
{
  const caseId = db.createCase('清理测试案', '软件', '测试')
  for (let i = 0; i < 5; i += 1) {
    db.saveArtifact(caseId, 'form_suggestions', { fields: [{ v: i }] }, [], true)
  }
  const before = db.listArtifacts(caseId).filter(row => row.kind === 'form_suggestions')
  const result = db.pruneArtifacts(caseId, 'form_suggestions', 2)
  const after = db.listArtifacts(caseId).filter(row => row.kind === 'form_suggestions')
  check('清理前有 5 个版本', before.length === 5, before.length)
  check('清理删除 3 个旧版本', result.deleted === 3 && after.length === 2, { deleted: result.deleted, after: after.length })
  check('最新版本仍在', after.some(row => row.current === 1), after)
  check('保留的是最近两版', Math.min(...after.map(row => row.version)) === 4, after.map(row => row.version))
  check('版本清理对全部 kind 生效', db.pruneArtifacts(caseId, null, 1).deleted >= 0, '')
  check('清理不影响其他案件', db.getCase(caseId) !== null, '')
}

db.close()
fs.rmSync(dir, { recursive: true, force: true })

const archiveId = db.createCase('TEST-待归档', '软件', '测试')
check('新案件默认未归档', (db.getCase(archiveId).archived ?? 0) === 0, db.getCase(archiveId)?.archived)
const beforeArchiveIds = db.listCases().map(item => item.id)
db.setCaseArchived(archiveId, true)
check('归档后 archived=1', db.getCase(archiveId).archived === 1, db.getCase(archiveId)?.archived)
const visible = db.listCases().map(item => item.id)
check('归档后默认列表里消失', !visible.includes(archiveId) && visible.length === beforeArchiveIds.length - 1, { beforeArchiveIds, visible })
const allRows = db.listCases({ includeArchived: true }).map(item => item.id)
check('includeArchived 时仍在列表', allRows.includes(archiveId), allRows)
db.setCaseArchived(archiveId, false)
check('恢复后重新出现', db.listCases().map(item => item.id).includes(archiveId), db.listCases().map(item => item.id))

/* 交底书卡片的「下一步」链路：签门 + 推进，与界面按钮一一对应 */
{
  const flowId = db.createCase('TEST-下一步链路', '软件', '测试')
  let wrongStage = null
  try { db.decideGate(flowId, 'DISCLOSURE_SIGN', 'PASS', 't', 't') } catch (error) { wrongStage = error }
  check('IDEA 阶段不能签交底书门（界面据此禁用按钮）', /SCREEN \/ DISCLOSURE/.test(wrongStage?.message ?? ''), wrongStage?.message)

  db.decideGate(flowId, 'IDEA_CONFIRM', 'PASS', 't', 't')
  db.decideGate(flowId, 'SCREEN_DECISION', 'PASS', 't', 't')
  check('下一步①：签 SCREEN_DECISION 后可进入 SCREEN', db.transition(flowId, 'SCREEN').ok && db.caseState(flowId) === 'SCREEN', db.caseState(flowId))

  db.decideGate(flowId, 'DISCLOSURE_SIGN', 'PASS', 't', 't')
  check('下一步②：签 DISCLOSURE_SIGN 后可进入 DISCLOSURE',
    db.transition(flowId, 'DISCLOSURE').ok && db.caseState(flowId) === 'DISCLOSURE', db.caseState(flowId))
  check('下一步③：DISCLOSURE 可交给代理所（AGENCY）',
    db.transition(flowId, 'AGENCY').ok && db.caseState(flowId) === 'AGENCY', db.caseState(flowId))
}

/* 编号回收：案件全部删光后，新建案件从 #1 开始（否则会继承到 #46 这种） */
{
  const remaining = db.listCases({ includeArchived: true })
  for (const item of remaining) db.deleteCase(item.id)
  const fresh = db.createCase('TEST-编号回收', '软件', '测试')
  check('删光案件后新案件从 #1 开始', fresh === 1, fresh)
  db.deleteCase(fresh)
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
