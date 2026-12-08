// 取消编排：服务端短路 + harness 路由
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-cancel-test-${Date.now()}`)
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const orchestrator = await import(new URL('../plugin/lib/orchestrator.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 240)}`)
}

const caseId = db.createCase('取消测试', '软件', '测试')
const events = []
const started = Date.now()
const result = await orchestrator.run(caseId, '随便一个目标', {
  shouldStop: () => true,
  onEvent: event => events.push(event),
})
const elapsed = Date.now() - started

check('取消时立即返回（未调用模型）', elapsed < 500, elapsed)
check('返回 cancelled 标记', result?.cancelled === true, result?.cancelled)
check('返回可读说明', /取消/.test(String(result?.reply ?? '')), result?.reply)
check('没有推进任何门', (db.gateStatus(caseId)?.IDEA_CONFIRM?.decision ?? 'PENDING') === 'PENDING', db.gateStatus(caseId)?.IDEA_CONFIRM)
check('仍会发出 landing 事件', events.some(event => event.type === 'landing'), events.map(event => event.type))
check('不会调用模型（events 里没有 stage planning）', !events.some(event => event.stage === 'planning'), events.map(event => event.type))

db.close()
fs.rmSync(dir, { recursive: true, force: true })

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
