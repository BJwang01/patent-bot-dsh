// CFF（FontFile3）GID → Unicode：charset → SID → 字形名
import { buildCff } from './lib/cff-fixture.mjs'
import { buildTrueType } from './lib/ttf-fixture.mjs'

const cff = await import(new URL('../plugin/lib/cff-cmap.js', import.meta.url).href)
const pdf = await import(new URL('../plugin/lib/pdf-read.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 280)}`)
}

/* ------------------------------------------------------------ 基础解析 */
{
  const font = buildCff()
  const headerSize = font[2]
  check('Header 可读', headerSize === 4, headerSize)

  const nameIndex = cff.readIndex(font, headerSize)
  check('Name INDEX', nameIndex.items[0]?.toString('latin1') === 'Test', nameIndex.items[0]?.toString('latin1'))

  const topIndex = cff.readIndex(font, nameIndex.end)
  const dict = cff.readDict(topIndex.items[0])
  check('Top DICT 有 charset（op 15）', dict.operators.some(item => item.op === '15'), dict.operators.map(item => item.op))
  check('Top DICT 有 CharStrings（op 17）', dict.operators.some(item => item.op === '17'), '')

  check('标准 SID 34 → A', cff.standardSidToUnicode(34) === 'A', cff.standardSidToUnicode(34))
  check('标准 SID 1 → 空格', cff.standardSidToUnicode(1) === ' ', '')
  check('标准 SID 0 → 空', cff.standardSidToUnicode(0) === '', '')
}

/* --------------------------------------------------------- GID 反查 */
{
  const font = buildCff()
  const map = cff.invertCffCMap(font)
  check('GID1 → A', map['0,1'] === 'A', map)
  check('GID2 → 中（自定义 uni4E2D）', map['0,2'] === '中', map)

  const other = cff.invertCffCMap(buildCff({ customName: 'uni6587' }))
  check('自定义字形名可换（uni6587 → 文）', other['0,2'] === '文', other)
}

/* ------------------------------------------------------------ 边界情况 */
check('空缓冲返回空', Object.keys(cff.invertCffCMap(Buffer.alloc(0))).length === 0, '')
check('非 CFF 内容返回空', Object.keys(cff.invertCffCMap(Buffer.from('nope'))).length === 0, '')
check('随机字节不抛错', (() => { try { return Object.keys(cff.invertCffCMap(Buffer.from(Array.from({ length: 200 }, (_, i) => i & 0xff)))).length === 0 } catch { return false } })(), '')

/* OpenType（sfnt 包装的 CFF）委托给 TrueType cmap */
{
  const sfnt = buildTrueType({
    format4Segments: [{ start: 0x41, end: 0x41, delta: 1 - 0x41 }, { start: 0xffff, end: 0xffff, delta: 1 }],
  })
  check('sfnt 输入委托 cmap 反查', cff.invertCffCMap(sfnt)['0,1'] === 'A', cff.invertCffCMap(sfnt))
}

/* CID-keyed CFF 明确不支持（需 ToUnicode） */
{
  const font = buildCff()
  const dictStart = font.indexOf(Buffer.from([29]))
  const patched = Buffer.from(font)
  // 在 Top DICT 末尾插入 "12 30"（ROS），使 CID-keyed 判定为真
  const withRos = Buffer.concat([
    patched.slice(0, dictStart + 12),
    Buffer.from([12, 30]),
    patched.slice(dictStart + 12),
  ])
  const map = cff.invertCffCMap(withRos)
  check('CID-keyed CFF 返回空（不猜）', Object.keys(map).length === 0, Object.keys(map))
}

/* --------------------------------------------------- 端到端：FontFile3 PDF */
{
  const cffProgram = buildCff()
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /EmbeddedCFF /Encoding /Identity-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /EmbeddedCFF /FontDescriptor 6 0 R /CIDToGIDMap /Identity >>',
    '<< /Type /FontDescriptor /FontName /EmbeddedCFF /Flags 4 /FontBBox [0 0 1000 1000] /FontFile3 7 0 R >>',
    null,
    'stream\nBT /F1 12 Tf 1 0 0 1 50 700 Tm <00010002> Tj ET\nendstream',
  ]

  let pdfBody = '%PDF-1.4\n'
  objects.forEach((body, index) => {
    const num = index + 1
    if (body === null) {
      pdfBody += num + ' 0 obj\n<< /Length ' + cffProgram.length + ' /Subtype /Type1C >>\nstream\n'
      pdfBody += cffProgram.toString('latin1')
      pdfBody += '\nendstream\nendobj\n'
    } else if (body.startsWith('stream')) {
      const content = body.slice(7, -'\nendstream'.length)
      pdfBody += num + ' 0 obj\n<< /Length ' + Buffer.byteLength(content, 'latin1') + ' >>\nstream\n' + content + '\nendstream\nendobj\n'
    } else {
      pdfBody += num + ' 0 obj\n' + body + '\nendobj\n'
    }
  })
  pdfBody += 'trailer\n<< /Root 1 0 R >>\n%%EOF\n'

  const result = pdf.readPdf(Buffer.from(pdfBody, 'latin1'))
  check('FontFile3 PDF 解析成功', result.ok, result.ok ? '' : result.error)
  check('FontFile3：GID 还原为 A 与 中', result.ok && result.text.includes('A') && result.text.includes('中'), result.ok ? result.text : result.error)
}

void pdf
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
