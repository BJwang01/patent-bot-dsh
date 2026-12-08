// 检索适配层：解析 / 去重 / 报告守卫（不调用模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-research-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'research.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const priorart = await import(new URL('../plugin/lib/priorart.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ---------------------------------------------------------------- 解析 */

const csv = `公开号,标题,摘要,申请人,公开日,法律状态
CN112345678A,一种弱网退避对时方法,采用先短间隔再逐级拉长间隔的退避曲线,某某公司,2020-06-01,有效
CN109876543A,一种定时对时工艺,固定周期 600 秒,另一公司,2018-03-15,失效`

const parsedCsv = priorart.parseHits(csv)
check('CSV 带表头可解析（2 条）', parsedCsv.hits.length === 2, parsedCsv)
check('字段映射正确', parsedCsv.hits[0].doc_id === 'CN112345678A' && parsedCsv.hits[0].applicants === '某某公司'
  && parsedCsv.hits[0].pub_date === '2020-06-01' && parsedCsv.hits[0].legal_status === '有效', parsedCsv.hits[0])

const piped = 'CN100000001A | 一种退避装置 | 2019-01-01 | A 公司\nCN100000002B | 退避控制方法'
const parsedPipe = priorart.parseHits(piped)
check('竖线分隔无表头可解析', parsedPipe.hits.length === 2 && parsedPipe.hits[0].title === '一种退避装置', parsedPipe.hits)

const plain = 'CN100000003A\nCN100000004A'
check('纯公开号清单可解析', priorart.parseHits(plain).hits.length === 2, priorart.parseHits(plain))

const messy = '这不是公开号\nCN100000005A'
const parsedMessy = priorart.parseHits(messy)
check('没有公开号的行被跳过并报数', parsedMessy.hits.length === 1 && parsedMessy.skipped === 1, parsedMessy)

check('空内容给出提示', priorart.parseHits('').note === '内容为空', priorart.parseHits(''))

/* ---------------------------------------------------------------- 入库 */

const caseId = db.createCase('检索测试', '半导体', '张工')
const first = priorart.importHits(caseId, csv)
check('导入成功计数', first.saved === 2, first)
check('入库后可列出', db.listSearchHits(caseId).length === 2 && db.countSearchHits(caseId) === 2, db.countSearchHits(caseId))

priorart.importHits(caseId, csv)
check('重复导入按公开号去重（仍 2 条）', db.countSearchHits(caseId) === 2, db.countSearchHits(caseId))

priorart.importHits(caseId, 'CN112345678A | 改过的标题')
const updated = db.listSearchHits(caseId).find(hit => hit.doc_id === 'CN112345678A')
check('重复导入更新内容而不是新增', updated.title === '改过的标题' && db.countSearchHits(caseId) === 2, updated)

/* ------------------------------------------------------------ 报告守卫 */

let err = null
try { await agents.buildResearchReport(caseId) } catch (error) { err = error }
check('没有特征树时拒绝生成报告', /缺少特征树/.test(err?.message ?? ''), err?.message)

db.saveArtifact(caseId, 'feature_tree', { necessary_features: [{ id: 'F1', name: '退避对时', detail: '逐级拉长' }] })
db.decideGate(caseId, 'IDEA_CONFIRM', 'PASS', 'test', 'harness')
db.clearSearchHits(caseId)
err = null
try { await agents.buildResearchReport(caseId) } catch (error) { err = error }
check('没有对比文件时拒绝生成报告，并指引导入', /先导入/.test(err?.message ?? ''), err?.message)

/* -------------------------------------------------------- 数据源与提示 */

check('未接 API 时手册导入是唯一可用通道',
  priorart.listSources().length === 1 && priorart.listSources()[0].name === 'manual', priorart.listSources())

const noSource = await priorart.search({ keywords: ['退避'] })
check('没有数据源时 search 明确返回 NO_SOURCE（不伪造结果）',
  noSource.ok === false && noSource.reason === 'NO_SOURCE', noSource)

priorart.importHits(caseId, csv)
const prompt = priorart.formatHitsForPrompt(db.listSearchHits(caseId))
check('给模型的清单带公开号与摘要', prompt.includes('[CN112345678A]') && prompt.includes('摘要：'), prompt.slice(0, 120))
check('清单可限条数', priorart.formatHitsForPrompt(db.listSearchHits(caseId), 1).split('\n\n').length === 1, '')

db.addSearchHit(caseId, { source: 'manual', doc_id: 'CN999999999A', title: '带权要的文件', abstract: '摘要文本', claims: '1.一种方法，其特征在于包括步骤 A。' })
const withClaims = priorart.formatHitsForPrompt(db.listSearchHits(caseId))
check('清单带权利要求节选（判断特征是否公开要看权要）',
  withClaims.includes('权利要求（节选）') && withClaims.includes('其特征在于'), withClaims.slice(-160))

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
