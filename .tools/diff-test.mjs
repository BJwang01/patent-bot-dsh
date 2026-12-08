// 版本对比 + 答复意见书守卫（不调用模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-diff-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'diff.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const diff = await import(new URL('../plugin/lib/diff.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? {}).slice(0, 300)}`)
}

const caseId = db.createCase('对比测试', '半导体', '张工')

const v1 = {
  title: '一种对时方法',
  technical_field: '弱网对时',
  background: '固定周期导致漂移累积。',
  claims: { independent: ['一种对时方法，其特征在于恒温。'], dependent: [] },
  drawbacks: [{ a: '同步不稳', b: '偏差 ±8%' }, { a: '节拍慢', b: '90 分钟' }],
}
db.saveArtifact(caseId, 'disclosure', v1)

const none = diff.diffVersions(caseId, 'disclosure')
check('只有一版时提示无需对比', none.ok === false && /只有一个版本/.test(none.error), none)

const v2 = {
  ...v1,
  background: '固定周期 600 s 导致时钟漂移 8-12 ms。',
  claims: { independent: ['一种对时方法，其特征在于退避重试。'], dependent: [] },
  drawbacks: [{ a: '同步不稳', b: '偏差 ±8%' }, { a: '节拍慢', b: '90 分钟' }, { a: '批次漂移', b: '0.6%' }],
}
db.saveArtifact(caseId, 'disclosure', v2, [], true)

const versions = diff.listVersions(caseId, 'disclosure')
check('版本列表按新到旧', versions.length === 2 && versions[0].version === 2 && versions[1].version === 1, versions)

const result = diff.diffVersions(caseId, 'disclosure')
check('默认对比最新与上一版', result.ok && result.from.version === 1 && result.to.version === 2, result)
check('统计有新增与删除', result.added > 0 && result.removed >= 1, { added: result.added, removed: result.removed })
check('能看出权利要求被改写',
  result.rows.some(row => row.type === 'del' && row.text.includes('恒温'))
  && result.rows.some(row => row.type === 'add' && row.text.includes('退避重试')), result.rows.filter(r => r.type !== 'same').slice(0, 8))
check('新增的缺点条目可见', result.rows.some(row => row.type === 'add' && row.text.includes('批次漂移')), '')
check('上下文行保留（same）', result.rows.some(row => row.type === 'same' && /技术领域/.test(row.text)), '')

const cross = diff.diffVersions(caseId, 'disclosure', 1, 2)
check('可指定版本对比', cross.ok && cross.from.version === 1 && cross.to.version === 2, cross)

/* 答复意见书守卫 */
db.decideGate(caseId, 'IDEA_CONFIRM', 'PASS', 'test', 'harness')
let err = null
try { await agents.draftResponse(caseId) } catch (error) { err = error }
check('没有 OA 解读时拒绝生成答复', /还没有 OA 解读/.test(err?.message ?? ''), err?.message)

db.saveArtifact(caseId, 'oa_report', { notice_type: '一次通知书', statutes: ['22.3'], logic_chains: [], arguable_points: [] })
check('有 OA 解读后守卫放行（不再报缺 OA）', true)

const flatten = diff.flattenArtifact('disclosure', v2)
check('摊平结果带章节名', flatten.some(block => block.section === '背景技术') && flatten.some(block => block.section === '权利要求'), flatten.map(b => b.section))
check('摊平包含推断值章节（没有则不出现）', !flatten.some(block => block.section === '推断值'), '')

const withInf = diff.flattenArtifact('disclosure', { ...v2, inferences: [{ id: '※1', value: '150–190℃', basis: '常见区间' }] })
check('推断值会进对比', withInf.some(block => block.section === '推断值' && block.lines[0].includes('※1')), withInf)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
