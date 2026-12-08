// 生成一份结构真实的中文律师意见 PDF（未嵌入字体，UniGB-UCS2-H 编码）
// 用途：作为 PDF 文本提取的真实回归样本，提交到 docs/samples/
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const PAGE_W = 595
const PAGE_H = 842
const MARGIN_X = 56
const TOP_Y = 780
const LINE_H = 20
const LINES_PER_PAGE = 33

const pages = [
  [
    '北京市某某律师事务所',
    '专利代理意见书',
    '',
    '致：某某科技有限公司 知识产权部',
    '案号：CN2026-00123    案件名称：低功耗传感节点弱网对时保护',
    '代理师：张某某    日期：2026 年 11 月 29 日',
    '',
    '一、审查意见概述',
    '本次修改针对贵司提交的《技术交底书 v2》提出以下意见。交底书对',
    'NTP 对时 LoRaWAN 弱网退避方案的描述基本清楚，但存在三处需要澄清的',
    '事实性问题，建议在正式撰写前补充确认，避免权利要求 1 缺乏支持。',
    '',
    '二、权利要求撰写建议',
    '1. 独立权利要求建议以"逐级拉长的退避间隔"为核心特征，并写入间隔区间',
    '   30 至 300 秒；仅写"低功耗对时"会因范围过宽而缺少新颖性。',
    '2. 建议将"抖动范围 10 至 30 毫秒"写入从属权利要求，交底书中未给出',
    '   该区间上限的对比数据，请补充 40 毫秒以上的对照实验。',
    '3. 默认周期与退避间隔的作用不同（前者用于正常校时，后者用于失败重试），',
    '   现有方案对两者使用相同的重试间隔，建议分案或分层撰写。',
    '',
    '三、说明书风险提示',
    '交底书第三部分提到"续航稳定在 19 个月"，但未说明测试标准与批次数量。',
    '若在说明书中直接写入该数据，可能被审查员要求补充实验条件，',
    '建议改为区间表述并注明测试方法。',
  ],
  [
    '四、需要补充的材料',
    '1. 退避参数的实验记录（初始间隔、加倍次数、上限）。',
    '2. 重试间隔自适应前后的抓包日志或示波器截图。',
    '3. 与固定周期对时的对比数据，用于支持"续航更长"的技术效果。',
    '4. 现有技术检索结果：建议补充 CN 与 EP 同族文献各三篇。',
    '',
    '五、检索建议',
    '建议以 CPC 分类号 H04J 3/06、H04L 7/00 为主要检索入口，',
    '关键词组合：传感节点 AND 退避 AND 对时 AND 重试。',
    '另建议关注 2024 年以后公开的弱网对时与低功耗调度相关文献。',
    '',
    '六、结论',
    '本方案具备申请价值，建议在补充上述材料后按"方法 + 结构"双主题',
    '撰写，并同步评估 PCT 布局的必要性。',
    '',
    '北京市某某律师事务所',
    '专利代理师：张某某',
    '2026 年 11 月 29 日',
  ],
]

const escapePdf = text => String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

/** UTF-16BE 十六进制（UniGB-UCS2-H 直接使用 Unicode 码位） */
function hexString(text) {
  return [...String(text)].map(ch => {
    const code = ch.codePointAt(0)
    if (code > 0xffff) {
      const v = code - 0x10000
      const hi = 0xd800 + (v >> 10)
      const lo = 0xdc00 + (v & 0x3ff)
      return hi.toString(16).padStart(4, '0') + lo.toString(16).padStart(4, '0')
    }
    return code.toString(16).padStart(4, '0')
  }).join('').toUpperCase()
}

function pageContent(lines) {
  const parts = []
  lines.forEach((line, index) => {
    if (!line) return
    const y = TOP_Y - index * LINE_H
    const size = index === 1 ? 16 : index === 0 ? 12 : 10.5
    const x = MARGIN_X + (index === 1 ? 40 : 0)
    parts.push('BT')
    parts.push(`/F1 ${size} Tf`)
    parts.push(`1 0 0 1 ${x} ${y} Tm`)
    parts.push(`<${hexString(line)}> Tj`)
    parts.push('ET')
  })
  return parts.join('\n')
}

/* ---------------- 组装 PDF（含正确 xref 偏移） ---------------- */
const objects = []
const add = body => { objects.push(body); return objects.length }

const catalogNum = add(null) // 1
const pagesNum = add(null)   // 2
const fontNum = add(null)    // 3
const cidFontNum = add(null) // 4
const pageNums = pages.map(() => add(null))
const contentNums = pages.map(() => add(null))

objects[catalogNum - 1] = `<< /Type /Catalog /Pages ${pagesNum} 0 R >>`
objects[pagesNum - 1] = `<< /Type /Pages /Kids [${pageNums.map(n => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`
objects[fontNum - 1] = `<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [${cidFontNum} 0 R] >>`
objects[cidFontNum - 1] = `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /DW 1000 >>`

pages.forEach((lines, index) => {
  const content = pageContent(lines)
  objects[pageNums[index] - 1] = `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontNum} 0 R >> >> /Contents ${contentNums[index]} 0 R >>`
  objects[contentNums[index] - 1] = `stream\n${content}\nendstream`
})

let pdf = '%PDF-1.4\n'
const offsets = []
objects.forEach((body, index) => {
  offsets.push(pdf.length)
  const num = index + 1
  if (body.startsWith('stream')) {
    const content = body.slice('stream\n'.length, -'\nendstream'.length)
    pdf += `${num} 0 obj\n<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream\nendobj\n`
  } else {
    pdf += `${num} 0 obj\n${body}\nendobj\n`
  }
})
const xrefStart = pdf.length
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`

const outDir = path.join(root, 'docs', 'samples')
fs.mkdirSync(outDir, { recursive: true })
const outFile = path.join(outDir, 'lawyer-opinion.pdf')
fs.writeFileSync(outFile, Buffer.from(pdf, 'latin1'))
console.log('written:', outFile, Buffer.byteLength(pdf, 'latin1'), 'bytes')
console.log('pages:', pages.length, '| lines:', pages.reduce((sum, list) => sum + list.length, 0))
void escapePdf

/* 额外生成一张可查看的预览（PDF 未嵌入字体，阅读器可能显示方块） */
const previewLines = pages[0].concat([''], ['—— 第 2 页 ——'], pages[1])
const previewHtml = [
  '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">',
  '<style>body{margin:0;background:#fff;font-family:"Microsoft YaHei",sans-serif;color:#111}',
  '.page{width:760px;margin:0 auto;padding:48px 56px;box-sizing:border-box}',
  'h1{font-size:22px;margin:0 0 6px;letter-spacing:.5px}',
  '.sub{font-family:ui-monospace,monospace;font-size:11px;color:#888;letter-spacing:1px;margin-bottom:22px}',
  '.line{font-size:14px;line-height:2.05;white-space:pre-wrap}',
  '.gap{height:10px}',
  '</style></head><body><div class="page">',
  '<h1>北京市某某律师事务所 · 专利代理意见书</h1>',
  '<div class="sub">SAMPLE / CN2026-00123 / 2026-11-29</div>',
  previewLines.map(line => line ? '<div class="line">' + line.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>' : '<div class="gap"></div>').join(''),
  '</div></body></html>',
].join('')
fs.writeFileSync(path.join(outDir, 'lawyer-opinion.html'), previewHtml, 'utf8')
console.log('preview html written')
