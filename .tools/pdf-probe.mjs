// 真实 PDF 探针：node .tools/pdf-probe.mjs <path>
import fs from 'node:fs'
import path from 'node:path'

const target = process.argv[2]
if (!target) {
  console.log('用法：node .tools/pdf-probe.mjs <pdf 路径>')
  process.exit(1)
}
if (!fs.existsSync(target)) {
  console.log('文件不存在：', target)
  process.exit(1)
}
const buffer = fs.readFileSync(target)
console.log('文件：', path.basename(target))
console.log('大小：', (buffer.length / 1024).toFixed(1), 'KB')
console.log('头：', buffer.slice(0, 8).toString('latin1').replace(/\n/g, '⏎'))

const pdf = await import(new URL('../plugin/lib/pdf-read.js', import.meta.url).href)
const result = pdf.readPdf(buffer)
console.log('结果：', result.ok ? 'OK' : 'FAILED')
if (!result.ok) {
  console.log('错误：', result.error)
  process.exit(0)
}
const text = result.text
console.log('hasCMap：', result.hasCMap, '| fonts:', result.fonts, '| cmapStreams:', result.cmapStreams)
console.log('字符数：', text.length)
const cjk = (text.match(/[\u4E00-\u9FFF]/g) ?? []).length
const bad = (text.match(/\uFFFD/g) ?? []).length
console.log('汉字数：', cjk, '| 乱码替换符：', bad)
console.log('前 400 字：')
console.log(text.slice(0, 400))
console.log('…')
console.log('后 200 字：')
console.log(text.slice(-200))
