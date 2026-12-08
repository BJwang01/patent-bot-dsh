// 离线评测脚手架：脱敏 / 锚定 / OA 依据定位 / 期限计算。不调用模型、不编造工时。
import assert from 'node:assert/strict'

const agents = await import(new URL('../plugin/lib/agents.js', import.meta.url).href)
const review = await import(new URL('../plugin/lib/review.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? {}).slice(0, 240)}`)
}

const stack = 'Sensor/Gateway/NTP/Cloud/Archive'
const sanitizedStack = agents.sanitize(`链路结构：${stack}`)
check('层级结构不被当成路径', sanitizedStack.includes(stack) && !sanitizedStack.includes('<路径>'), sanitizedStack)

const applicant = agents.sanitize('申请人项目：弱网对时传感节点')
check('申请人项目标题不被当成客户名', applicant.includes('弱网对时传感节点') && !applicant.includes('<已隐去>'), applicant)

const win = agents.sanitize('路径 C:\\Users\\lab\\secret.xlsx，邮箱 a.b@corp.com，客户：宁德时代，IP 10.1.2.3:8080，项目：不该被清')
check('绝对路径/邮箱/客户/IP 仍脱敏', win.includes('<路径>') && win.includes('<邮箱>') && win.includes('<已隐去>') && win.includes('<地址>') && win.includes('项目：不该被清'), win)

const posix = agents.sanitize('日志写在 /home/lab/data/run.log 里')
check('POSIX 绝对路径脱敏', posix.includes('<路径>') && !posix.includes('/home/lab'), posix)

const [anchorShort, stateShort] = review.locateAnchor('对时', [{ id: 'FR-1', text: '采用定时对时提升同步性' }])
check('短标签「对时」不得 GROUNDED', stateShort === 'MISSING' && !anchorShort, { stateShort, anchorShort })

const longFeature = '退避重试并在失败后保持三十分钟上限间隔'
const [anchorLong, stateLong] = review.locateAnchor(longFeature, [{ id: 'FR-2', text: `本实施例中${longFeature}，随后冷却。` }])
check('足够长的原文可 GROUNDED', stateLong === 'GROUNDED' && anchorLong?.ref_id === 'FR-2', { stateLong, anchorLong })

const filing = agents.originalFilingText(
  { invention_content: '所述对时模块采用退避重试逐级拉长，每次间隔加倍。' },
  { independent: ['一种传感节点，其特征在于包含对时模块。'] },
)
check('locateInOriginal 能命中说明书依据', agents.locateInOriginal('退避重试逐级拉长', filing), filing)
check('locateInOriginal 拒绝无关依据', !agents.locateInOriginal('完全不相干的外星材料', filing), null)

const due1 = agents.computeOaDueDate('2026-01-15', '第一次审查意见通知书')
check('一通 +4 个月', due1.due_date === '2026-05-15' && due1.months === 4, due1)
const due2 = agents.computeOaDueDate('2026-01-15', '第二次审查意见通知书')
check('再通 +2 个月', due2.due_date === '2026-03-15' && due2.months === 2, due2)
let threw = false
try { agents.computeOaDueDate('', '一次') } catch { threw = true }
check('缺少发文日必须报错', threw, null)

const json = agents.safeJsonForPrompt({
  necessary_features: [{ id: 'F1', name: 'A'.repeat(100) }, { id: 'F2', name: 'B'.repeat(100) }, { id: 'F3', name: 'C'.repeat(100) }],
  optional_features: [{ id: 'O1', name: 'D'.repeat(100) }],
}, 180)
check('safeJsonForPrompt 不从中段切断', json.startsWith('{') && json.trim().endsWith('}') && !json.includes('"name":"AAA'), json)

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
