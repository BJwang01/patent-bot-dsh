// 跨天记忆（L1）：contextMessages 的组装规则（不需要模型）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-memory-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'memory.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const orch = await import(new URL('../plugin/lib/orchestrator.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

const caseId = db.createCase('记忆测试案', '嵌入式系统', '张工')
db.addFragment(caseId, '九点表单·发明名称', '一种退避对时方法')
db.saveArtifact(caseId, 'idea_assessment', { verdict: '需要补充后进入' })
db.decideGate(caseId, 'IDEA_CONFIRM', 'PASS', 'ok', 'tester')
db.addCaseMessage(caseId, 'user', '我想做弱网退避对时', {})
db.addCaseMessage(caseId, 'assistant', '方向可以，需要补实验数据', {})

const messages = orch.contextMessages(caseId, '补充了效率数据，继续')
check('第一条是 system 提示', messages[0].role === 'system', messages[0].role)
check('系统提示里带案件状态快照', /\[案件状态\]/.test(messages[0].content) && /\[素材\]/.test(messages[0].content), messages[0].content)
check('快照含阶段与门的签名状态',
  /阶段 IDEA/.test(messages[0].content) && /IDEA_CONFIRM/.test(messages[0].content), messages[0].content)
check('带上本轮目标', messages[messages.length - 1].content === '补充了效率数据，继续', messages[messages.length - 1])
check('历史里有上一轮对话',
  messages.some(item => item.role === 'user' && item.content.includes('退避对时'))
  && messages.some(item => item.role === 'assistant' && item.content.includes('补实验数据')), messages.map(item => item.role))

const withSame = orch.contextMessages(caseId, '补充了效率数据，继续')
check('历史最多保留 limit 条', (() => {
  const msgs = orch.contextMessages(caseId, 'x', null, 1)
  // 1 条历史 + 本轮目标
  return msgs.filter(item => item.role === 'user' || item.role === 'assistant').length === 2
})(), '')

check('显式 history 覆盖默认历史',
  orch.contextMessages(caseId, 'go', [{ role: 'user', content: '外部历史' }, { role: 'assistant', content: '外部回复' }])
    .some(item => item.content === '外部历史'), '')

/* 同一条目标重复时不应在历史里再出现一遍 */
db.addCaseMessage(caseId, 'user', '重复的目标', {})
const dedup = orch.contextMessages(caseId, '重复的目标')
// 只数历史部分（最后一条是本轮目标，不算重复）
const userHits = dedup.slice(1, -1).filter(item => item.role === 'user' && item.content.trim() === '重复的目标').length
check('重复目标不在历史里重复出现', userHits === 0, userHits)

check('只取最近 limit 条历史', (() => {
  for (let i = 0; i < 20; i += 1) db.addCaseMessage(caseId, 'assistant', `第 ${i} 条`, {})
  const msgs = orch.contextMessages(caseId, '新目标', null, 5)
  const history = msgs.slice(1, -1)
  return history.length === 5
})(), '')

db.close()
fs.rmSync(dir, { recursive: true, force: true })

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
