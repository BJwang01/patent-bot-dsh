/**
 * 零依赖 .docx 生成：zip（STORE，不压缩）+ WordprocessingML。
 *
 * 只做「把交底书排成一份能打开的 Word」这件事：
 * 标题、一级标题、正文段落、编号列表。不做的：样式继承、页眉页脚、目录域、
 * 图片嵌入——那些要么需要媒体关系，要么体积失控。
 */

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
    table[i] = value
  }
  return table
})()

function crc32(buffer) {
  let crc = -1
  for (let i = 0; i < buffer.length; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff]
  return (crc ^ -1) >>> 0
}

function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

/** STORE 模式的 zip（不压缩）：Word 接受，且不需要实现 deflate。 */
export function zipStore(files, at = new Date()) {
  const { time, day } = dosTime(at)
  const locals = []
  const centrals = []
  let offset = 0

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8')
    const crc = crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 文件名
    local.writeUInt16LE(0, 8)      // STORE
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, name, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(day, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)

    offset += local.length + name.length + data.length
  }

  const centralBuffer = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralBuffer.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)

  return Buffer.concat([...locals, centralBuffer, end])
}

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 一个段落；size 用半磅（28 = 14pt）。行内 ※n 排成灰色上标。 */
function paragraph(text, { bold = false, size = 24, align = null, spaceAfter = 120, spaceBefore = 0, indent = 0, firstLine = 0, line = 0 } = {}) {
  const spacing = [
    spaceBefore ? `w:before="${spaceBefore}"` : '',
    spaceAfter ? `w:after="${spaceAfter}"` : '',
    line ? `w:line="${line}" w:lineRule="exact"` : '',
  ].filter(Boolean).join(' ')
  const props = [
    align ? `<w:jc w:val="${align}"/>` : '',
    spacing ? `<w:spacing ${spacing}/>` : '',
    indent || firstLine ? `<w:ind${indent ? ` w:left="${indent}"` : ''}${firstLine ? ` w:firstLine="${firstLine}"` : ''}/>` : '',
  ].join('')
  const base = [
    '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体"/>',
    bold ? '<w:b/>' : '',
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
  ].join('')
  const mark = `${base}<w:vertAlign w:val="superscript"/><w:color w:val="7A7A7A"/>`
  const parts = String(text ?? '').split(/(※\d+)/).filter(part => part !== '')
  const runs = parts.map(part => (/^※\d+$/.test(part)
    ? `<w:r><w:rPr>${mark}</w:rPr><w:t xml:space="preserve">${escapeXml(part)}</w:t></w:r>`
    : `<w:r><w:rPr>${base}</w:rPr><w:t xml:space="preserve">${escapeXml(part)}</w:t></w:r>`)).join('')
  return `<w:p><w:pPr>${props}</w:pPr>${runs}</w:p>`
}

function multiLine(text, options) {
  const lines = String(text ?? '').split('\n')
  return lines.map(line => (line.trim() ? paragraph(line, options) : paragraph('', { ...options, spaceAfter: 0 }))).join('')
}


function rowsOf(value) {
  return (Array.isArray(value) ? value : []).filter(item => item && (item.a || item.b || item.c))
}

/** 九步结构（P5 契约）：有结构化字段时用它排章节，否则退回六段式。 */
const BODY = { size: 24, line: 420, firstLine: 480 }

function renderStructured(body, content) {
  body.push(paragraph(content.title || '技术交底书', { bold: true, size: 32, align: 'center', spaceAfter: 240 }))
  body.push(paragraph('技术交底书 · 专利智能体生成初稿', { size: 21, align: 'center', spaceAfter: 360 }))

  const heading = text => body.push(paragraph(text, { bold: true, size: 28, spaceBefore: 240, spaceAfter: 120 }))
  const sub = text => body.push(paragraph(text, { bold: true, size: 24, spaceBefore: 120, spaceAfter: 60 }))
  const para = text => body.push(paragraph(text, BODY))

  heading('一、技术领域')
  para(content.technical_field || '（未填写）')

  heading('二、背景技术与现有技术')
  sub('（一）现有技术参考')
  para(content.background || '（未填写）')
  sub('（二）现有技术的缺点')
  rowsOf(content.drawbacks).forEach((row, index) => {
    body.push(paragraph(`${index + 1}. ${row.a || '—'}：${row.b || '—'}`, BODY))
  })

  heading('三、本发明要解决的技术问题')
  rowsOf(content.problems).forEach((row, index) => {
    body.push(paragraph(`${index + 1}. ${row.a || '—'}`, BODY))
  })

  heading('四、技术方案详细阐述')
  rowsOf(content.steps).forEach((row, index) => {
    body.push(paragraph(`${index + 1}. ${row.a || '步骤'}`, { bold: true, size: 22, spaceAfter: 40 }))
    body.push(paragraph(row.b || '（未填写）', BODY))
    if (row.c) body.push(paragraph(`参数／公式：${row.c}`, { size: 21, line: 360, spaceAfter: 120 }))
  })

  heading('五、与现有技术相比的优点')
  rowsOf(content.benefits).forEach((row, index) => {
    body.push(paragraph(`${index + 1}. ${row.a || '—'}。${row.b || ''}`, BODY))
  })

  heading('六、技术关键点和欲保护点')
  rowsOf(content.keypoints).forEach((row, index) => {
    body.push(paragraph(`${index + 1}. ${row.a || '—'}`, BODY))
  })

  heading('七、附图说明')
  rowsOf(content.figures).forEach(row => {
    body.push(paragraph(`${row.a || '图'}　${row.b || ''}`, BODY))
  })

  body.push(paragraph('附：关于权利要求', { bold: true, size: 24, spaceAfter: 60 }))
  body.push(paragraph(
    '本交底书只描述技术方案与保护点，不包含权利要求书。权利要求由代理律师根据本交底书与技术关键点撰写，'
    + '本文件中的任何表述均不构成权利要求文本。',
    { size: 22, indent: 360 },
  ))

  if (Array.isArray(content.pending) && content.pending.length) {
    body.push(paragraph('待补充（须发明人确认）', { bold: true, size: 24, spaceAfter: 60 }))
    content.pending.forEach(item => body.push(paragraph(`· ${item}`, { size: 20 })))
  }
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`

const FOOTER_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:p><w:pPr><w:jc w:val="center"/></w:pPr>
<w:r><w:rPr><w:sz w:val="16"/><w:rFonts w:eastAsia="宋体"/></w:rPr><w:t xml:space="preserve">第 </w:t></w:r>
<w:r><w:fldChar w:fldCharType="begin"/></w:r>
<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
<w:r><w:fldChar w:fldCharType="end"/></w:r>
<w:r><w:rPr><w:sz w:val="16"/><w:rFonts w:eastAsia="宋体"/></w:rPr><w:t> 页 · 本文件由专利智能体生成初稿，技术事实须发明人核实</w:t></w:r>
</w:p>
</w:ftr>`

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

/**
 * 交底书 → .docx。内容来自 disclosure 产物（与 handoff 附件同源）。
 */
export function disclosureDocx({ title, version = 1, classification = '秘密', content = {}, at = new Date() }) {
  const body = []
  const structured = Array.isArray(content.drawbacks) || Array.isArray(content.steps) || Array.isArray(content.benefits)

  if (structured) {
    renderStructured(body, content)
  } else {
  body.push(paragraph(title ?? '技术交底书', { bold: true, size: 32, align: 'center', spaceAfter: 240 }))
  body.push(paragraph(`密级：${classification}　·　版本：v${version}　·　生成：${at.toISOString().slice(0, 10)}`, {
    size: 21, align: 'center', spaceAfter: 360,
  }))

  const section = (heading, text) => {
    body.push(paragraph(heading, { bold: true, size: 28, spaceAfter: 80 }))
    body.push(multiLine(text, BODY))
  }

  section('一、技术领域', content.technical_field)
  section('二、背景技术', content.background)
  section('三、发明内容', content.invention_content)
  section('四、附图说明', content.drawings)
  section('五、具体实施方式', content.embodiments)

  body.push(paragraph('六、关于权利要求', { bold: true, size: 28, spaceBefore: 240, spaceAfter: 120 }))
  body.push(paragraph(
    '本交底书不包含权利要求书；权利要求由代理律师撰写。',
    BODY,
  ))

  if (Array.isArray(content.pending) && content.pending.length) {
    body.push(paragraph('七、待补充（须发明人确认）', { bold: true, size: 28, spaceAfter: 80 }))
    content.pending.forEach(item => body.push(paragraph(`· ${item}`, BODY)))
  }
  }

  const inferences = Array.isArray(content.inferences) ? content.inferences : []
  if (inferences.length) {
    body.push(paragraph('附：待确认清单（正文中标注 ※ 的数值）', { bold: true, size: 24, spaceBefore: 240, spaceAfter: 120 }))
    inferences.forEach(item => {
      body.push(paragraph(
        `${item.id}　${item.value ?? ''}｜依据：${item.basis ?? ''}${item.auto ? '（系统自动补标）' : ''}`,
        { size: 21, line: 360, spaceAfter: 60 },
      ))
    })
  }

  body.push(paragraph('本文件由专利智能体生成初稿；技术事实与效果数据须由发明人核实，法律判断须由 IPR/代理人确认。', {
    size: 21, line: 360, spaceBefore: 240, spaceAfter: 0,
  }))

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}
<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="850" w:bottom="850" w:left="1417"/></w:sectPr>
</w:body></w:document>`

  return zipStore([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: 'word/document.xml', data: document },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/footer1.xml', data: FOOTER_XML },
  ], at)
}


/**
 * 检索报告 → .docx：结论 + 样本清单 + 特征×文件矩阵 + 风险提示 + 补充检索式。
 * 不排 Word 表格（需要额外部件），矩阵按「特征一行、命中逐条」展开，律师可直接读。
 */
export function searchReportDocx({ title, version = 1, classification = '秘密', content = {}, at = new Date() }) {
  const body = []
  const H = (text, size = 28) => body.push(paragraph(text, { bold: true, size, spaceAfter: 80 }))
  const P = (text, opts = {}) => body.push(paragraph(text, { size: 22, ...opts }))

  body.push(paragraph('检索报告', { bold: true, size: 36, align: 'center', spaceAfter: 240 }))
  P(`${title ?? ''}　·　密级：${classification}　·　版本 v${version}　·　生成：${at.toISOString().slice(0, 10)}`, {
    size: 21, align: 'center', spaceAfter: 360,
  })

  H('一、结论')
  P(content.conclusion || '需进一步检索', { bold: true, size: 24 })

  const hits = Array.isArray(content.hits) ? content.hits : []
  const rows = Array.isArray(content.rows) ? content.rows : []
  H('二、本次覆盖的对比文件')
  P(`共 ${hits.length} 篇。以下是报告所依据的样本，未列出的文献没有参与判断。`, { size: 21 })
  hits.slice(0, 40).forEach((hit, index) => {
    P(`${index + 1}. ${hit.doc_id ?? ''}　${hit.title ?? ''}`, { size: 21, spaceAfter: 40 })
    const meta = [hit.applicants, hit.pub_date].filter(Boolean).join('　·　')
    if (meta) P(`　　${meta}`, { size: 19 })
  })

  H('三、特征 × 对比文件矩阵')
  if (!rows.length) {
    P('（没有可展示的矩阵）', { size: 21 })
  } else {
    rows.forEach(row => {
      P(`${row.feature_id ?? ''}　${row.feature_name ?? ''}`, { bold: true, size: 24, spaceBefore: 120, spaceAfter: 40 })
      const cells = Array.isArray(row.cells) ? row.cells : []
      if (!cells.length) { P('（无对比结果）', { size: 21 }); return }
      cells.forEach(cell => {
        const evidence = String(cell.evidence ?? '').trim()
        P(`　${cell.doc_id ?? ''}：${cell.status ?? '未公开'}${evidence ? `　证据：${evidence}` : ''}`, { size: 21, spaceAfter: 40 })
      })
    })
  }

  const risks = Array.isArray(content.risk_notes) ? content.risk_notes : []
  H('四、风险提示')
  if (risks.length) risks.forEach((note, index) => P(`${index + 1}. ${note}`, { size: 21 }))
  else P('（无）', { size: 21 })

  const queries = Array.isArray(content.next_queries) ? content.next_queries : []
  H('五、建议补充检索式')
  if (queries.length) queries.forEach((query, index) => P(`${index + 1}. ${query}`, { size: 21 }))
  else P('（无）', { size: 21 })

  H('六、说明')
  P('本报告只基于已导入的公开文本（摘要与权利要求节选）判断，未覆盖全文与未导入文献；'
    + '结论不构成法律意见，可专利性判断须由 IPR/代理人完成。', { size: 21, line: 360 })

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}
<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="850" w:bottom="850" w:left="1417"/></w:sectPr>
</w:body></w:document>`

  return zipStore([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: 'word/document.xml', data: document },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/footer1.xml', data: FOOTER_XML },
  ], at)
}

/**
 * 答复意见书 → .docx：修改对照表 + 意见陈述 + 风险点。
 * 不排表格（Word 表格需要额外部件），用「权利要求 N」分组的段落表达。
 */
export function responseDocx({ title, caseNo = '', version = 1, content = {}, at = new Date() }) {
  const body = []
  const H = (text, size = 28) => body.push(paragraph(text, { bold: true, size, spaceAfter: 80 }))
  const P = (text, opts = {}) => body.push(paragraph(text, { size: 22, ...opts }))

  body.push(paragraph('意见陈述书（草案）', { bold: true, size: 36, align: 'center', spaceAfter: 120 }))
  P(`案件：${title ?? ''}${caseNo ? `（#${caseNo}）` : ''}　·　版本 v${version}　·　生成：${at.toISOString().slice(0, 10)}`, {
    size: 18, align: 'center', spaceAfter: 240,
  })

  H('一、修改对照表')
  const amendments = Array.isArray(content.amendments) ? content.amendments : []
  if (!amendments.length) P('（本次未提出修改）')
  amendments.forEach((item, index) => {
    P(`${index + 1}. ${item.claim || '权利要求'}`, { bold: true, size: 22, spaceAfter: 40 })
    P(`修改前：${item.original || '（略）'}`, { size: 20 })
    P(`修改后：${item.amended || ''}`, { size: 20 })
    P(`修改依据：${item.basis || '待确认'}`, { size: 20, spaceAfter: 160 })
  })

  H('二、意见陈述')
  const args = Array.isArray(content.arguments) ? content.arguments : []
  if (!args.length) P('（未生成意见陈述）')
  args.forEach((item, index) => {
    P(`${index + 1}. 关于「${item.examiner_claim || ''}」`, { bold: true, size: 22, spaceAfter: 40 })
    if (item.our_position) P(`我方立场：${item.our_position}`, { size: 20 })
    if (item.reasoning) P(`理由：${item.reasoning}`, { size: 20 })
    if (item.evidence) P(`证据：${item.evidence}`, { size: 20, spaceAfter: 160 })
  })

  if (content.conclusion) {
    H('三、结论')
    P(content.conclusion)
  }
  if (Array.isArray(content.risks) && content.risks.length) {
    H('四、风险提示')
    content.risks.forEach(item => P(`· ${item}`, { size: 20 }))
  }

  P('本文件为专利智能体生成的草案，须由代理人/律师定稿后才能提交；不得直接作为答复文件使用。', { size: 18, spaceAfter: 0 })

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}
<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
</w:body></w:document>`

  return zipStore([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: 'word/document.xml', data: document },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/footer1.xml', data: FOOTER_XML },
  ], at)
}

/** 读 zip（只为测试与自检，不做解压）。 */
export function readZip(buffer) {
  const files = []
  let offset = 0
  while (offset + 30 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) break
    const method = buffer.readUInt16LE(offset + 8)
    const size = buffer.readUInt32LE(offset + 18)
    const nameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const name = buffer.slice(nameStart, nameStart + nameLength).toString('utf8')
    const dataStart = nameStart + nameLength + extraLength
    const data = buffer.slice(dataStart, dataStart + size)
    files.push({ name, method, data })
    offset = dataStart + size
  }
  return files
}


/** 从 .docx 提取纯文本（只读 document.xml，够用来解析律师批注/回复）。 */
export function docxText(buffer) {
  const entry = readZip(buffer).find(file => file.name === 'word/document.xml')
  if (!entry) throw new Error('不是有效的 .docx：缺少 word/document.xml')
  const xml = entry.data.toString('utf8')
  const paragraphs = xml.split('</w:p>').map(chunk => {
    const text = chunk
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
    return text
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .trim()
  }).filter(Boolean)
  return paragraphs.join('\n')
}
