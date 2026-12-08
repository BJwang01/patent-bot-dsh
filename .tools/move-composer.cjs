const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
const raw = fs.readFileSync(p, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(/\r?\n/)

/* 找到 sheet 内的 composer 块 */
const start = lines.findIndex((line, i) => line.trim() === 'running' && lines[i + 1]?.includes('? h(RunProgress, {'))
if (start < 0) { console.log('MISS composer start'); process.exit(1) }
let end = -1
for (let i = start; i < start + 30; i += 1) {
  if (lines[i]?.trim() === '}),' && lines[i - 1]?.includes('onQuick')) { end = i; break }
}
if (end < 0) { console.log('MISS composer end'); process.exit(1) }
const block = lines.slice(start, end + 1)
lines.splice(start, end - start + 1)

/* 删掉留下的空行 */
let blank = start
while (lines[blank] !== undefined && lines[blank].trim() === '') lines.splice(blank, 1)

/* 找到 sheet 的结束行（composer 之后原本的 "        ),"） */
let sheetClose = -1
for (let i = start - 1; i < start + 20; i += 1) {
  if (lines[i]?.trim() === '),') { sheetClose = i; break }
}
if (sheetClose < 0) { console.log('MISS sheet close'); process.exit(1) }

const moved = ['', ...block.map(line => line.replace(/^ {12}/, '        '))]
lines.splice(sheetClose + 1, 0, ...moved)
fs.writeFileSync(p, lines.join(eol), 'utf8')
console.log('composer moved after sheet at line', sheetClose + 1)
