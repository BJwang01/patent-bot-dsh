// 数字申报（A）：归一出错值 / 自动补标 / 不动已有引用
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-inf-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'inf.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? {}).slice(0, 300)}`)
}

/* 1) 模型自己标的推断值保留 */
const given = agents.annotateInferences({
  embodiments: '升温到 180℃※1 保持 20 分钟。',
  inferences: [{ id: '※1', field: 'embodiments', value: '180℃', basis: '同类工艺常见温度' }],
}, '先在 120℃ 保持 30 分钟')
check('模型自己的 ※ 标注保留且带依据',
  given.inferences.some(item => item.id === '※1' && item.basis === '同类工艺常见温度' && !item.auto), given.inferences)
check('未标注的另一个数字被补标（20 分钟不在输入里）',
  given.inferences.some(item => item.auto && item.value.includes('20')), given.inferences)
check('已标注的数字不会被重复标记', (given.embodiments.match(/180℃※1※/g) || []).length === 0, given.embodiments)

/* 2) 输入里没有、也没标的数字 → 自动补标 */
const auto = agents.annotateInferences({
  embodiments: '压差控制在 8 kPa 以内，滤芯精度 0.45 μm。',
  inferences: [],
}, '说明书未提供任何参数')
check('未标注的推断值被补标', (auto.embodiments.match(/※\d+/g) || []).length === 2, auto.embodiments)
check('补标项标记为系统补标', auto.inferences.length === 2 && auto.inferences.every(item => item.auto && /系统自动补标/.test(item.basis)), auto.inferences)
check('补标编号连续且格式正确', auto.inferences.map(item => item.id).join(',') === '※1,※2', auto.inferences.map(item => item.id))

/* 3) 输入里已有的数字不动 */
const fromUser = agents.annotateInferences({
  embodiments: '先在 120℃ 保持 30 分钟。',
  inferences: [],
}, '研发自述：先在 120℃ 保持 30 分钟')
check('用户给过的数字不加标记', !fromUser.embodiments.includes('※'), fromUser.embodiments)
check('没有新增推断项', fromUser.inferences.length === 0, fromUser.inferences)

/* 4) 非法输入被清理 */
const messy = agents.annotateInferences({
  embodiments: '保持 20 分钟。',
  inferences: [
    { id: '1', value: '20 分钟', basis: '编号格式不对' },
    { id: '※9', value: '', basis: '值为空' },
    { id: '※2', value: '20 分钟', basis: '合法' },
    { id: '※2', value: '重复', basis: '重复编号' },
  ],
}, '')
check('非法/空/重复的推断项被丢弃，且补标不撞号',
  messy.inferences.some(item => item.id === '※2' && item.basis === '合法')
  && messy.inferences.every(item => item.id !== '※1' && (item.id !== '※2' || !item.auto))
  && new Set(messy.inferences.map(item => item.id)).size === messy.inferences.length, messy.inferences)

/* 5) 多个字段分别扫描 */
const multi = agents.annotateInferences({
  background: '现有工艺温度 160℃。',
  embodiments: '升温到 190℃。',
  inferences: [],
}, '没有参数')
check('多个字段都能补标', multi.inferences.length === 2 && multi.inferences.every(item => ['background', 'embodiments'].includes(item.field)), multi.inferences)

fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
