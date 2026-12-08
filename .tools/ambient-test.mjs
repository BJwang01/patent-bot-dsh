// Deterministic tests for the ambient scan + local TF-IDF dedup ports.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-ambient-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'ambient.db')
const scanDir = path.join(dir, 'repo')
fs.mkdirSync(scanDir, { recursive: true })

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const ambient = await import(new URL('../plugin/lib/ambient.js', import.meta.url).href)
const vectorstore = await import(new URL('../plugin/lib/vectorstore.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 280)}`)
}

/* --------------------------------------------------------------- ambient */

let refused = null
try { ambient.addRoot(path.join(scanDir, 'nope')) } catch (error) { refused = error }
check('登记不存在的目录被拒绝', refused?.message?.includes('目录不存在') === true, refused?.message)

check('未授权目录时不扫描', ambient.scan().new_signals === 0, ambient.scan())

const roots = ambient.addRoot(scanDir)
check('授权目录写入清单', roots.length === 1 && roots[0] === scanDir, roots)

fs.writeFileSync(path.join(scanDir, 'perf.md'), '把定时对时换成退避对时，续航从 18.2 个月到 19.2 个月，时钟漂移消失。', 'utf8')
fs.writeFileSync(path.join(scanDir, 'postmortem.txt'), '复盘：这次故障是因为 workaround 绕过校验，需要新架构规避。', 'utf8')
fs.writeFileSync(path.join(scanDir, 'skip.bin'), 'ignored', 'utf8')

check('信号识别命中性能与规避/架构', ambient.detectSignalKinds('提升效率 从1%到2%').includes('perf_threshold')
  && ambient.detectSignalKinds('临时方案绕过').includes('workaround'), ambient.detectSignalKinds('提升效率 从1%到2%'))

const scanned = ambient.scan()
check('只扫文本文件且识别出两条', scanned.new_signals === 2, scanned)

const again = ambient.scan()
check('重复扫描被指纹去重', again.new_signals === 0, again)

const generated = ambient.generateIdeas()
check('生成候选并带「为什么值得看」', generated.created === 2, generated)
const ideas = db.listIdeas()
check('候选有理由与摘要', ideas.every(item => item.why_relevant && item.summary), ideas.map(item => item.why_relevant))
check('候选来自真实文件路径', ideas.every(item => item.title.includes('perf') || item.title.includes('postmortem')), ideas.map(item => item.title))

db.triageIdea(ideas[0].id, 'ADOPTED', '立项')
check('立项后状态变更', db.getIdea(ideas[0].id).status === 'ADOPTED', db.getIdea(ideas[0].id).status)

for (let i = 0; i < 5; i += 1) db.triageIdea(ideas[0].id, 'NOISE', '没价值')
const mute = ambient.isMuted()
check('误报率超过 30% 触发静音', mute.muted === true && mute.noise_rate > 0.3, mute)
check('静音后不再生成候选', ambient.generateIdeas().muted === true, ambient.generateIdeas())

const removed = ambient.removeRoot(scanDir)
check('目录可撤销', removed.length === 0, removed)

/* ----------------------------------------------------------- blind spots */

const caseA = db.createCase('A', '封装工艺', '张工')
const caseB = db.createCase('B', '封装工艺', '李工')
const caseC = db.createCase('C', '传感节点', '王工')
db.decideGate(caseB, 'SCREEN_DECISION', 'PASS')
db.transition(caseB, 'SCREEN')
db.decideGate(caseC, 'SCREEN_DECISION', 'PASS')
db.transition(caseC, 'SCREEN')
db.decideGate(caseC, 'DISCLOSURE_SIGN', 'PASS')
db.transition(caseC, 'DISCLOSURE')
const spots = ambient.blindSpots()
check('只把停留在构思/评审阶段的领域算盲区', spots.length === 1 && spots[0].domain === '封装工艺', spots)

/* ------------------------------------------------------------- vectorstore */

const frGradient = db.addFragment(caseC, 'experiment', '退避对时：首次重试间隔 30 秒，再逐级拉长到 300 秒并保持 20 分钟，对时成功后恢复默认周期。')
db.addFragment(caseC, 'experiment', '实测时钟漂移由 12 ms 降到 1 ms，节点续航稳定在 19.2 个月。')
db.addFragment(caseA, 'doc', '通信链路的动态波束赋形与干扰对齐方案。')

check('中文按 bigram 切分', vectorstore.tokenize('退避对时').includes('退避') && vectorstore.tokenize('退避对时').includes('对时'),
  vectorstore.tokenize('退避对时'))
check('英文按词切分', vectorstore.tokenize('Cache warmup').includes('cache'), vectorstore.tokenize('Cache warmup'))

const hit = vectorstore.dedup('弱网退避对时，先 30 s 再逐级拉长到 300 s，时钟漂移消失，续航 19.2 个月', 5, 0.05)
check('相似素材被召回且分数最高', hit.length > 0 && hit[0].score > 0.2, hit)
check('召回带出处 meta', hit[0].meta?.case_id === caseC && hit[0].meta?.kind === 'fragment', hit[0].meta)

const unrelated = vectorstore.dedup('量子计算纠错码的表面码解码器', 5, 0.2)
check('无关文本不命中', unrelated.length === 0, unrelated)

const index = new vectorstore.TfidfIndex().fit(vectorstore.buildCaseIndex())
const recall = vectorstore.recallAtK(index, [{ query: '退避对时 时钟漂移', relevant_ids: [frGradient] }], 5)
check('Recall@k 可计算', recall && recall['recall@k'] === 1, recall)
const readiness = vectorstore.checkThresholdReady([{ query: 'x', relevant_ids: [] }])
check('标注集不足时拒绝启用阈值', readiness.ready === false && readiness.size === 1, readiness)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
