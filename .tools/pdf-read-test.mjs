// PDF 文本提取与附件合并（全离线，自造 PDF）
import fs from 'node:fs'
import zlib from 'node:zlib'

const here = new URL('.', import.meta.url)
const pdf = await import(new URL('../plugin/lib/pdf-read.js', here).href)
const attach = await import(new URL('../plugin/lib/mail-attachments.js', here).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 320)}`)
}

/** 拼一个最小 PDF：一个内容流（可选 Flate/CMap） */
function buildPdf(contentStream, { flate = false, cmap = null } = {}) {
  const parts = ['%PDF-1.4\n']
  let offset = parts[0].length
  const objects = []
  const push = text => { objects.push(text); offset += text.length }

  const body = Buffer.isBuffer(contentStream) ? contentStream : Buffer.from(contentStream, 'latin1')
  const data = flate ? zlib.deflateSync(body) : body
  const dict = `<< /Length ${data.length}${flate ? ' /Filter /FlateDecode' : ''} >>`
  const streamObj = `1 0 obj\n${dict}\nstream\n${data.toString('latin1')}\nendstream\nendobj\n`
  push(streamObj)
  let contentRef = '1 0 R'

  if (cmap) {
    const cmapData = Buffer.from(cmap, 'latin1')
    const cmapObj = `2 0 obj\n<< /Length ${cmapData.length} >>\nstream\n${cmap}endstream\nendobj\n`
    push(cmapObj)
  }
  const page = `3 0 obj\n<< /Type /Page /Contents ${contentRef} /Resources << >> >>\nendobj\n`
  push(page)
  parts.push(...objects)
  parts.push('trailer\n<< /Root 3 0 R >>\n%%EOF\n')
  return Buffer.from(parts.join(''), 'latin1')
}

/* ------------------------------------------------------------ 基础 */
{
  const buffer = buildPdf('BT /F1 12 Tf (Hello patent agent) Tj ET')
  const result = pdf.readPdf(buffer)
  check('未压缩 PDF 读取成功', result.ok, result)
  check('取到英文文本', result.ok && result.text.includes('Hello patent agent'), result.text)
}

{
  const buffer = buildPdf('BT (parens \\(test\\) ok) Tj ET')
  const result = pdf.readPdf(buffer)
  check('字面量转义括号', result.ok && result.text.includes('(test)'), result.text)
}

{
  const buffer = buildPdf('BT <48656C6C6F> Tj ET')
  const result = pdf.readPdf(buffer)
  check('十六进制字符串（ASCII）', result.ok && result.text.includes('Hello'), result.text)
}

{
  const hex = Buffer.from('中文文本', 'utf16le').swap16().toString('hex').toUpperCase()
  const buffer = buildPdf(`BT <${hex}> Tj ET`)
  const result = pdf.readPdf(buffer)
  check('十六进制字符串按 UTF-16BE 解出中文', result.ok && result.text.includes('中文文本'), result.text)
}

{
  const buffer = buildPdf('BT [(concat) -200 (enated)] TJ ET')
  const result = pdf.readPdf(buffer)
  check('TJ 数组拼接', result.ok && result.text.includes('concatenated'), result.text)
}

/* --------------------------------------------------------- 压缩流 */
{
  const buffer = buildPdf('BT (Flate compressed body) Tj ET', { flate: true })
  const result = pdf.readPdf(buffer)
  check('FlateDecode 流可解', result.ok && result.text.includes('Flate compressed body'), result.text)
}

/* ------------------------------------------------------ ToUnicode */
{
  const cmap = [
    '/CIDInit /ProcSet findresource begin',
    'begincmap',
    '1 beginbfchar',
    '<0001> <4E2D>',
    'endbfchar',
    '1 beginbfrange',
    '<0002> <0004> <6587>',
    'endbfrange',
    'endcmap',
  ].join('\n')
  const buffer = buildPdf('BT <000100020003> Tj ET', { cmap })
  const result = pdf.readPdf(buffer)
  check('ToUnicode CMap 映射生效', result.ok && result.text.includes('中'), result.text)
  check('bfrange 连续映射', result.ok && result.text.includes('文'), result.text)
}

/* ---------------------------------------------------------- 失败路径 */
{
  check('非 PDF 返回错误', pdf.readPdf(Buffer.from('plain text')).ok === false, '')
  check('空内容返回错误', pdf.readPdf(Buffer.alloc(0)).ok === false, '')
  const scanned = buildPdf('BT ET') // 无文本算子
  const result = pdf.readPdf(scanned)
  check('无文本层（扫描件）给出明确提示', result.ok === false && /扫描|文本层/.test(result.error), result)
}

/* ------------------------------------------------- 邮件附件（PDF） */
{
  const pdfBuffer = buildPdf('BT (lawyer comment: put temperature range into claim) Tj ET')
  const rawMail = [
    'From: ip@lawfirm.com',
    'Content-Type: multipart/mixed; boundary="B"',
    '',
    '--B',
    'Content-Type: text/plain; charset="utf-8"',
    '',
    '附件为批注版 PDF。',
    '--B',
    'Content-Type: application/pdf; name="reply.pdf"',
    'Content-Disposition: attachment; filename="reply.pdf"',
    'Content-Transfer-Encoding: base64',
    '',
    pdfBuffer.toString('base64'),
    '--B--',
  ].join('\r\n')

  const attachments = attach.extractAttachments(rawMail)
  check('提取到 PDF 附件', attachments.length === 1, attachments.map(item => item.filename))

  const packed = attach.buildIngestText({ body: '正文：请确认', attachments })
  check('PDF 文字合并进意见正文', packed.text.includes('temperature range') && packed.text.includes('【附件：reply.pdf】'), packed.text.slice(0, 160))
  check('记录 PDF 附件使用情况', packed.used.some(item => item.filename === 'reply.pdf'), packed.used)
}

{
  const brokenPdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('no streams here')])
  const packed = attach.buildIngestText({
    body: '',
    attachments: [{ filename: 'bad.pdf', contentType: 'application/pdf', buffer: brokenPdf }],
  })
  check('坏 PDF 被跳过并保留原因', packed.skipped.length === 1 && /流|扫描/.test(packed.skipped[0].reason), packed.skipped)
}



/* ---------------------------------------------- 字形名 / Differences */
{
  check('字形名 uniXXXX', pdf.glyphNameToUnicode('uni4E2D') === '中', pdf.glyphNameToUnicode('uni4E2D'))
  check('字形名 ASCII', pdf.glyphNameToUnicode('A') === 'A' && pdf.glyphNameToUnicode('space') === ' ', '')
  check('未知字形名返回空', pdf.glyphNameToUnicode('g123') === '', pdf.glyphNameToUnicode('g123'))

  const diffs = pdf.parseDifferences('/Encoding << /Differences [ 1 /P /R /O /D ] >>')
  check('内联 Differences 解析', diffs && diffs[1] === 'P' && diffs[4] === 'D', diffs)

  const objects = new Map([[9, '/Differences [ 65 /A /B ]']])
  const viaRef = pdf.parseDifferences('/Encoding 9 0 R', objects)
  check('引用式 Encoding 解析', viaRef && viaRef[65] === 'A' && viaRef[66] === 'B', viaRef)
}

/* ---------------------------------------------- 碎片清洗 / 质量判断 */
{
  check('清洗单字符碎片', !pdf.cleanExtractedText("3 5 2 ' 8 & 7 3 ' ( 6").includes('8'), pdf.cleanExtractedText("3 5 2 ' 8 & 7 3 ' ( 6"))
  check('清洗保留正常文字', pdf.cleanExtractedText('研发专利 从「事后补作业」到').includes('研发专利'), '')
  check('乱码判定：碎片串为真', pdf.looksGarbled("3 5 2 ' 8 & 7 3 ' ( 6 , * 1") === true, '')
  check('乱码判定：中文正常为假', pdf.looksGarbled('这是一份关于弱网对时保护的律师意见') === false, '')
}


/* ------------------------------------------------ 嵌入 TrueType：GID 还原 */
{
  const { buildTrueType } = await import(new URL('./lib/ttf-fixture.mjs', import.meta.url).href)
  const fontProgram = buildTrueType({
    format4Segments: [
      { start: 0x41, end: 0x42, delta: 1 - 0x41 }, // A->1 B->2
      { start: 0xffff, end: 0xffff, delta: 1 },
    ],
  })

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 8 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /Embedded /Encoding /Identity-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Embedded /FontDescriptor 6 0 R /CIDToGIDMap /Identity >>',
    '<< /Type /FontDescriptor /FontName /Embedded /Flags 4 /FontBBox [0 0 1000 1000] /FontFile2 7 0 R >>',
    null, // 字体程序流
    'stream\nBT /F1 12 Tf 1 0 0 1 50 700 Tm <00010002> Tj ET\nendstream',
  ]

  let pdfBody = '%PDF-1.4\n'
  objects.forEach((body, index) => {
    const num = index + 1
    if (body === null) {
      pdfBody += num + ' 0 obj\n<< /Length ' + fontProgram.length + ' >>\nstream\n'
      pdfBody += fontProgram.toString('latin1')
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
  check('嵌入字体：GID 文本可还原', result.ok && result.text.includes('AB'), result.ok ? result.text : result.error)
  check('嵌入字体：不再输出 glyph 数字', result.ok && !/00010002/.test(result.text), result.text)

  // ToUnicode 优先于字体程序
  const withToUnicode = pdf.readPdf(Buffer.from(pdfBody, 'latin1'))
  check('嵌入字体：结果稳定可重复', withToUnicode.ok && withToUnicode.text.includes('AB'), '')
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
