// 案件标题：模型概括 + 确定性兜底 + 原话保留
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-title-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'title.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const title = await import(new URL('../plugin/lib/title.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 240)}`)
}

/* ------------------------------ 兜底标题 ------------------------------ */
check('兜底：去掉「我想对」',
  title.fallbackTitle('我想对低功耗传感节点弱网下自动对时LoRaWAN退避') === '低功耗传感节点弱网下自动对时LoRaWAN',
  title.fallbackTitle('我想对低功耗传感节点弱网下自动对时LoRaWAN退避'))
check('兜底：去掉「请帮我」',
  title.fallbackTitle('请帮我设计一台桌面级的贴标机').startsWith('设计一台桌面级'), title.fallbackTitle('请帮我设计一台桌面级的贴标机'))
check('兜底：不在英文/数字中间切',
  title.fallbackTitle('一种用于NB-IoT网关的弱网LoRaWAN对时装置与方法').includes('LoRaWAN'), title.fallbackTitle('一种用于NB-IoT网关的弱网LoRaWAN对时装置与方法'))
check('兜底：短标题原样保留', title.fallbackTitle('桌面级贴标机') === '桌面级贴标机', title.fallbackTitle('桌面级贴标机'))
check('兜底：去掉句末标点', !/[。！？]$/.test(title.fallbackTitle('我想做一台贴标机。')), title.fallbackTitle('我想做一台贴标机。'))
check('兜底：空输入返回空串', title.fallbackTitle('   ') === '', JSON.stringify(title.fallbackTitle('   ')))
check('兜底：切完不留孤零零的「的」', !/的$/.test(title.fallbackTitle('用于低功耗传感节点在弱网环境下的自动对时重试处理')), title.fallbackTitle('用于低功耗传感节点在弱网环境下的自动对时重试处理'))
check('兜底：在逗号处收尾，不带半句',
  title.fallbackTitle('我想设计一台桌面级的贴标机，能小批量试制标签样品') === '设计一台桌面级的贴标机',
  title.fallbackTitle('我想设计一台桌面级的贴标机，能小批量试制标签样品'))

/* ------------------------------ 模型输出清洗 ------------------------------ */
check('清洗：去书名号与句号',
  title.normalizeTitle('《弱网自动对时方法》。') === '弱网自动对时方法', title.normalizeTitle('《弱网自动对时方法》。'))
check('清洗：去「标题：」前缀',
  title.normalizeTitle('标题：弱网自动对时') === '弱网自动对时', title.normalizeTitle('标题：弱网自动对时'))
check('清洗：换行视为不合格', title.normalizeTitle('第一行\n第二行') === '', JSON.stringify(title.normalizeTitle('第一行\n第二行')))
check('清洗：超长标题封顶 24 字',
  title.normalizeTitle('钙'.repeat(40)).length === 24, title.normalizeTitle('钙'.repeat(40)).length)

/* ------------------------------ 概括流程 ------------------------------ */
const okCall = async () => '弱网退避对时方法'
const got = await title.summarizeTitle('我想让低功耗传感节点在弱网环境下自动对时并控制重试功耗', { call: okCall })
check('模型结果优先', got === '弱网退避对时方法', got)

const fallbackOnThrow = await title.summarizeTitle('我想设计一台桌面级的贴标机', {
  call: async () => { throw new Error('模型没配') },
})
check('模型失败退回兜底', fallbackOnThrow.startsWith('设计一台桌面级'), fallbackOnThrow)

const fallbackOnEmpty = await title.summarizeTitle('我想设计一台桌面级的贴标机', { call: async () => '' })
check('模型返回空退回兜底', fallbackOnEmpty.startsWith('设计一台桌面级'), fallbackOnEmpty)

const noCall = await title.summarizeTitle('我想设计一台桌面级的贴标机')
check('不接模型时直接用兜底', noCall.startsWith('设计一台桌面级'), noCall)

const slow = await title.summarizeTitle('我想设计一台桌面级的贴标机', {
  call: () => new Promise(resolve => setTimeout(() => resolve('迟到的标题'), 200)),
  timeoutMs: 30,
})
check('模型超时退回兜底（不卡住建案）', slow.startsWith('设计一台桌面级'), slow)
check('系统提示要求 JSON 且限制字数',
  title.TITLE_SYSTEM_PROMPT.includes('JSON') && title.TITLE_SYSTEM_PROMPT.includes('14'), '')

/* ------------------------------ 原话保留 ------------------------------ */
const raw = '我想让低功耗传感节点在弱网环境下自动对时并控制重试功耗'
const caseId = db.createCase('弱网自动对时', '物联网', '张工', raw)
const saved = db.getCase(caseId)
check('建案同时保存原话', saved.raw_title === raw, saved.raw_title)
check('标题是短的，原话是长的', saved.title.length < raw.length, { title: saved.title, raw: saved.raw_title })

const renamed = db.setCaseTitle(caseId, '退避对时与漂移标记方法')
check('重写标题只改标题，不动原话',
  renamed.title === '退避对时与漂移标记方法' && renamed.raw_title === raw, renamed)
check('空标题不覆盖', db.setCaseTitle(caseId, '   ').title === '退避对时与漂移标记方法', '')

db.close()
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
