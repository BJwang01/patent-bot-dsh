// 本地国知局库检索：导入的 patents 表 → priorart 源 → runSearch → search_hits
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-local-search-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'local.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const bulk = await import(new URL('../plugin/lib/bulk.js', import.meta.url).href)
const priorart = await import(new URL('../plugin/lib/priorart.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 240)}`)
}

/* 建表并塞两条"国知局日包"数据 */
bulk.stats() // 触发 bulk.ready() 建表
const conn = db.open()
const insert = conn.prepare(`INSERT INTO patents (pub_no,kind,title,abstract,claims,description,applicant,ipc,pub_date,source_file,created_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
insert.run('CN111111111A', 'A', '低功耗传感节点弱网退避对时方法', '在失败后按逐级拉长的间隔重试对时并恢复默认周期', '1.一种低功耗传感节点弱网退避对时方法，其特征在于失败后按逐级拉长的间隔重试并恢复默认周期。', '', '甲公司', 'H04J31/18', '2023-05-01', 'CN-PA-TXTS-202306', '2026-01-01 00:00:00')
insert.run('CN222222222B', 'B', '一种弱网退避对时装置', '退避重试减少时钟漂移', '', '', '乙公司', 'C23C16/54', '2022-08-01', 'CN-PA-TXTS-202208', '2026-01-01 00:00:01')
insert.run('CN333333333A', 'A', '无关的贴标机', '贴标头结构', '', '', '丙公司', 'B05C5/02', '2021-01-01', 'CN-PA-TXTS-202101', '2026-01-01 00:00:02')

check('本地库统计可读', bulk.stats().total === 3, bulk.stats())

/* OR 检索：任一词命中即返回，按命中数排序 */
const any = bulk.searchAny(['传感节点', '对时'], { limit: 10 })
check('searchAny 命中相关文献', any.hits.length >= 1 && any.hits[0].doc_id === 'CN111111111A', any.hits.map(hit => hit.doc_id))
check('本地命中带权利要求节选', any.hits[0]?.claims?.includes('其特征在于'), any.hits[0]?.claims)
const none = bulk.searchAny(['传感节点', '超声波探头'], { limit: 10 })
check('部分关键词未命中也能召回（OR 语义）', none.hits.some(hit => hit.doc_id === 'CN111111111A'), none.hits.map(hit => hit.doc_id))

/* 本地源注册进 priorart：一个源报错不影响另一个源的结果 */
priorart.registerSource('broken-epo', {
  search: async () => { throw new Error('还没配置 EPO OPS') },
})
priorart.registerSource('cnipa-bulk', {
  search: async query => bulk.searchAny([...(query.keywords ?? []), ...(query.keywordsEn ?? [])], { limit: 20 }).hits,
})
priorart.registerSource('dup-source', {
  search: async () => [{ doc_id: 'CN111111111A', title: '重复来源' }],
})

const merged = await priorart.search({ keywords: ['传感节点', '对时'], keywordsEn: [], ipc: [] })
check('单个源失败不影响本地命中', merged.ok === true && merged.hits.length >= 1, merged)
check('错误被收集而不是抛出', Array.isArray(merged.errors) && merged.errors.some(item => item.source === 'broken-epo'), merged.errors)
check('同一公开号跨源去重',
  merged.hits.filter(hit => hit.doc_id === 'CN111111111A').length === 1, merged.hits.map(hit => hit.doc_id))
// 去重测试用的假源会无条件返回命中，后续流水线测试前先停掉它
priorart.registerSource('dup-source', { search: async () => [] })

/* 端到端：Agent 检索 → 命中入库 */
const caseId = db.createCase('TEST-本地检索', '物联网', '张工')
const run = await agents.runSearch(caseId, { keywords: ['传感节点', '对时'] })
check('runSearch 把本地命中写进案件',
  run.ok === true && run.imported >= 1 && db.listSearchHits(caseId).length >= 1, run)
check('入库的命中来自本地库', db.listSearchHits(caseId).some(row => row.doc_id === 'CN111111111A'), db.listSearchHits(caseId).map(row => row.doc_id))
check('入库时保存了权利要求节选',
  db.listSearchHits(caseId).some(row => String(row.claims ?? '').includes('其特征在于')),
  db.listSearchHits(caseId).map(row => String(row.claims ?? '').slice(0, 20)))

/* 一键检索：计划已有 → 检索 → 报告；没有命中时给出可执行的提示 */
{
  db.saveArtifact(caseId, 'search_plan', { query_groups: [{ features: ['F1'], keywords_cn: ['不存在词甲', '不存在词乙'], keywords_en: [], ipc_cpc: [] }] })
  const emptyCase = db.createCase('TEST-一键检索-无命中', '物联网', '张工')
  db.saveArtifact(emptyCase, 'search_plan', { query_groups: [{ features: ['F1'], keywords_cn: ['不存在词甲', '不存在词乙'], keywords_en: [], ipc_cpc: [] }] })
  const missed = await agents.autoSearch(emptyCase)
  check('一键检索：没有命中时生成「0 命中」报告，不卡住流程',
    missed.ok === true && missed.no_hits === true && missed.steps.includes('report') && /EPO OPS|导入/.test(missed.warning), missed)
  const noHitReport = db.getArtifact(emptyCase, 'research_report')?.content
  check('0 命中报告记录原因与检索式，不编造对比文件',
    noHitReport?.no_hits === true && noHitReport.hits.length === 0
    && /EPO OPS/.test(noHitReport.conclusion) && Array.isArray(noHitReport.next_queries), noHitReport?.conclusion)

  const hitCase = db.createCase('TEST-一键检索-有命中', '物联网', '张工')
  db.saveArtifact(hitCase, 'search_plan', { query_groups: [{ features: ['F1'], keywords_cn: ['传感节点', '对时'], keywords_en: [], ipc_cpc: [] }] })
  let reachedReport = null
  try { await agents.autoSearch(hitCase) } catch (error) { reachedReport = error }
  check('一键检索：命中后进入报告步骤（缺特征树时明确报错）',
    /特征树/.test(reachedReport?.message ?? ''), reachedReport?.message)
}

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
