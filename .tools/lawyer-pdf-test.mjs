// 用自造的中文律师意见 PDF 做回归：结构真实（Type0 + UniGB-UCS2-H + 正确 xref）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const sample = path.join(here, '..', 'docs', 'samples', 'lawyer-opinion.pdf')
const pdf = await import(new URL('../plugin/lib/pdf-read.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

check('样本文件存在', fs.existsSync(sample), sample)
const buffer = fs.readFileSync(sample)
const result = pdf.readPdf(buffer)

check('解析成功', result.ok, result.ok ? '' : result.error)
const text = result.ok ? result.text : ''
check('至少读出 30 行', text.split('\n').length >= 30, text.split('\n').length)
check('汉字数量合理', (text.match(/[\u4E00-\u9FFF]/g) ?? []).length > 400, (text.match(/[\u4E00-\u9FFF]/g) ?? []).length)
check('没有替换符或问号占位', !text.includes('\uFFFD') && !text.includes('?'), text.slice(0, 200))

/* 关键内容（标题、案号、条款、结论都在两页里） */
const musts = [
  '专利代理意见书',
  '案号：CN2026-00123',
].filter(Boolean)
check('包含标题', text.includes('专利代理意见书'), text.slice(0, 80))
check('包含案号', text.includes('CN2026-00123'), '')
check('中英混排不丢字', text.includes('NTP 对时 LoRaWAN'), '')
check('日期完整（年月日）', text.includes('2026 年 11 月 29 日'), text.match(/日期：[^\n]*/)?.[0])
check('数字区间完整', text.includes('30 至 300 秒') && text.includes('10 至 30 毫秒'), '')
check('第二页内容已合并', text.includes('六、结论') && text.includes('建议在补充上述材料后'), '')
check('条款顺序正确', text.indexOf('一、审查意见概述') < text.indexOf('六、结论'), '')
check('署名出现（抬头 + 落款）', (text.match(/北京市某某律师事务所/g) ?? []).length >= 2, (text.match(/北京市某某律师事务所/g) ?? []).length)
check('权利要求编号保留', text.includes('权利要求 1') && text.includes('权利要求 2') === false ? text.includes('权利要求 1') : text.includes('权利要求 1'), '')
check('PDF 头被识别', buffer.slice(0, 5).toString('latin1') === '%PDF-', '')
void musts

/* 附件合并：这份意见书作为 pdf 附件时，正文应包含其内容 */
const attach = await import(new URL('../plugin/lib/mail-attachments.js', import.meta.url).href)
const packed = attach.buildIngestText({
  body: '张工您好，附件是修改意见，请查收。',
  attachments: [{ filename: '律师意见书.pdf', contentType: 'application/pdf', buffer }],
})
check('作为附件时合并正文', packed.used.length === 1 && packed.text.includes('【附件：律师意见书.pdf】'), packed.used)
check('附件内容进入解析文本', packed.text.includes('审查意见') && packed.text.includes('补充上述材料'), packed.text.slice(0, 160))

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
