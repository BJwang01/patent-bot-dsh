// Live test of the agents port: real model calls against a throwaway database.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-agents-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'agents.db')

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

const caseId = db.createCase('TEST-弱网退避对时', '嵌入式系统', '张工')
db.addFragment(caseId, 'code', '弱网环境下采用退避对时：先 30 s 间隔重试，再逐级拉长到 300 s 保持 20 min，对时成功后恢复默认周期。')
db.addFragment(caseId, 'experiment', '实测时钟漂移由 12 ms 降到 1 ms 以下，节点续航稳定在 19.1-19.3 个月。')
db.addFragment(caseId, 'doc', '对比：传统定时对时 每 60 s 一次，时钟漂移 8-12 ms，续航 18.2 个月。')

console.log('— 脱敏单元测试 —')
const sanitized = agents.sanitize('路径 C:\\Users\\23985\\secret.xlsx，邮箱 a.b@corp.com，客户：宁德时代，IP 10.1.2.3:8080')
check('路径/邮箱/客户/IP 都被替换',
  sanitized.includes('<路径>') && sanitized.includes('<邮箱>') && sanitized.includes('<已隐去>') && sanitized.includes('<地址>')
  && !sanitized.includes('宁德时代') && !sanitized.includes('23985'), sanitized)
console.log('   ' + sanitized)
const stack = agents.sanitize('链路 Sensor/Gateway/NTP/Cloud/Archive')
check('层级结构不被当成路径', stack.includes('Sensor/Gateway/NTP/Cloud/Archive') && !stack.includes('<路径>'), stack)
const title = agents.sanitize('申请人项目：弱网对时传感节点')
check('申请人项目不被当成客户名', title.includes('弱网对时传感节点') && !title.includes('<已隐去>'), title)

console.log('\n— 空素材拒绝生成 —')
const emptyCase = db.createCase('TEST-空素材')
let refused = null
try { await agents.runAgent(emptyCase, 'capture', { raw_text: '一个想法' }) } catch (error) { refused = error }
check('空素材时 AgentError 拒绝', refused?.name === 'AgentError' && /素材池为空/.test(refused.message), refused?.message)

console.log('\n— 真实调用：capture —')
const card = await agents.runAgent(caseId, 'capture', {
  raw_text: '我做了个弱网退避对时方法，先短间隔再逐级拉长间隔，时钟漂移消失了，续航稳定在 19 个月。',
})
check('capture 产出 idea_card', Boolean(card.technical_problem) && Array.isArray(card.key_innovations), Object.keys(card))
check('capture 记录了丢弃数', typeof card.trace_dropped === 'number', card.trace_dropped)
check('capture 带免责声明', /不构成法律意见/.test(card.disclaimer ?? ''), card.disclaimer)
const cardArtifact = db.getArtifact(caseId, 'idea_card')
check('idea_card 已入库且带引用', cardArtifact?.version === 1 && Array.isArray(cardArtifact.source_refs), cardArtifact?.source_refs)
check('所有保留的创新点引用都真实存在',
  (card.key_innovations ?? []).every(item => (item.source_refs ?? []).every(ref => db.resolveRef(caseId, ref) !== null)), card.key_innovations)
console.log(`   创新点 ${card.key_innovations.length} 条 / 效果 ${card.effect.length} 条 / 丢弃 ${card.trace_dropped} 条`)

console.log('\n— 真实调用：draft_tree —')
const tree = await agents.runAgent(caseId, 'draft_tree')
check('draft_tree 产出三层树',
  Array.isArray(tree.necessary_features) && Array.isArray(tree.optional_features) && Array.isArray(tree.implementation_details),
  Object.keys(tree))
check('必要特征非空', tree.necessary_features.length > 0, tree.necessary_features.length)
console.log(`   必要 ${tree.necessary_features.length} / 可选 ${tree.optional_features.length} / 细节 ${tree.implementation_details.length} / 上位 ${tree.upside_variants.length}`)

console.log('\n— 真实调用：draft —')
const disclosure = await agents.runAgent(caseId, 'draft')
check('draft 产出六段式',
  Boolean(disclosure.technical_field) && Boolean(disclosure.background) && Boolean(disclosure.invention_content),
  Object.keys(disclosure))
check('交底书不再产出权利要求', !(disclosure.claims?.independent ?? []).length, disclosure.claims)
console.log(`   独权 ${disclosure.claims?.independent?.length ?? 0} / 从权 ${disclosure.claims?.dependent?.length ?? 0} / pending ${disclosure.pending.length}`)

console.log('\n— 真实调用：search —')
const plan = await agents.runAgent(caseId, 'search')
check('search 产出查询组与映射模板',
  Array.isArray(plan.query_groups) && Boolean(plan.feature_mapping_template), Object.keys(plan))
console.log(`   查询组 ${plan.query_groups.length} 组`)

console.log('\n— 审计 —')
const runs = db.listRuns(caseId, 20)
check('每次调用都有审计记录', runs.length >= 4, runs.length)
check('审计状态为 OK', runs.every(run => run.status === 'OK'), runs.map(run => run.status))
check('审计记录了 token', runs.some(run => (run.prompt_tokens ?? 0) > 0), runs[0])
const summary = db.caseSummary(caseId)
check('产物齐全（idea/tree/disclosure/search）',
  ['idea_card', 'feature_tree', 'disclosure', 'search_plan'].every(kind => summary.artifacts.some(row => row.kind === kind)),
  summary.artifacts.map(row => row.kind))

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
