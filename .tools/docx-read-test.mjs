// docx 读取与附件合并（全离线，自造样本）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const here = new URL('.', import.meta.url)
const docxRead = await import(new URL('../plugin/lib/docx-read.js', here).href)
const attach = await import(new URL('../plugin/lib/mail-attachments.js', here).href)
const docxWriter = await import(new URL('../plugin/lib/docx.js', here).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 320)}`)
}

/* ---------------------------------------------------------- XML 转文本 */
const xml = [
  '<w:document><w:body>',
  '<w:p><w:r><w:t>第一段：</w:t></w:r><w:r><w:t>权利要求 1 建议拆分</w:t></w:r></w:p>',
  '<w:p><w:r><w:t>第二段</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>缩进内容</w:t></w:r></w:p>',
  '<w:p><w:r><w:t>符号 &amp; 转义 &lt;test&gt;</w:t></w:r></w:p>',
  '</w:body></w:document>',
].join('')
const text = docxRead.documentXmlToText(xml)
check('段落按 w:p 分段', text.split('\n').length >= 3, text)
check('制表符保留', text.includes('\t缩进内容'), text)
check('XML 实体反转义', text.includes('& 转义 <test>'), text)
check('空 XML 返回空串', docxRead.documentXmlToText('') === '', '')

/* -------------------------------------------------- 自造 ZIP（STORE / DEFLATE） */
function buildZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = entry.body
    const compressed = entry.deflate ? zlib.deflateRawSync(data) : data
    const method = entry.deflate ? 8 : 0
    const crc = 0
    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    name.copy(local, 30)
    locals.push(local, compressed)

    const central = Buffer.alloc(46 + name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    name.copy(central, 46)
    centrals.push(central)
    offset += local.length + compressed.length
  }
  const centralStart = offset
  const centralBuffer = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuffer.length, 12)
  end.writeUInt32LE(centralStart, 16)
  return Buffer.concat([...locals, centralBuffer, end])
}

const documentXml = Buffer.from(
  '<w:document><w:body><w:p><w:r><w:t>修改意见：把温度区间写进权利要求</w:t></w:r></w:p></w:body></w:document>',
  'utf8',
)

const storeZip = buildZip([{ name: 'word/document.xml', body: documentXml, deflate: false }])
const deflateZip = buildZip([{ name: 'word/document.xml', body: documentXml, deflate: true }])

check('STORE 压缩的 docx 能读', docxRead.readDocx(storeZip).ok, docxRead.readDocx(storeZip))
check('DEFLATE 压缩的 docx 能读（真实 Word 用这种）', docxRead.readDocx(deflateZip).ok, docxRead.readDocx(deflateZip))
check('读出正文内容', docxRead.readDocx(deflateZip).text.includes('温度区间'), docxRead.readDocx(deflateZip).text)

check('列出 ZIP 条目', docxRead.listZipEntries(deflateZip).includes('word/document.xml'), docxRead.listZipEntries(deflateZip))
check('缺 document.xml 时给出错误', docxRead.readDocx(buildZip([{ name: 'other.xml', body: Buffer.from('x'), deflate: false }])).ok === false, '')
check('非 ZIP 内容给出错误', docxRead.readDocx(Buffer.from('plain text')).ok === false, '')
check('空缓冲给出错误', docxRead.readDocx(Buffer.alloc(0)).ok === false, '')

/* 我们自己导出的 docx 也能被读回（回归保护） */
{
  const buffer = docxWriter.disclosureDocx({
    title: '一种弱网对时方法', version: 2, classification: '秘密',
    content: {
      technical_field: '物联网传感与时间同步技术',
      background: '弱网下对时失败后时钟漂移累积',
      invention_content: '退避重试对时',
      embodiments: '间隔 30-300 s',
      drawings: '图1 结构示意',
      drawbacks: ['固定周期对时失败率高'],
      problems: ['如何降低重试功耗'],
      steps: [{ title: '步骤1', detail: '清零失败计数' }],
      benefits: ['降低重试功耗'],
      keypoints: ['失败后逐级拉长间隔'],
      figures: ['图1'],
    },
  })
  const result = docxRead.readDocx(buffer)
  check('本项目导出的 docx 可被读回', result.ok && result.text.includes('对时'), result.ok ? result.text.slice(0, 80) : result.error)
}

/* --------------------------------------------------- 邮件附件提取 */
const attachmentDocx = deflateZip
const base64 = attachmentDocx.toString('base64')
const rawMail = [
  'From: ip@lawfirm.com',
  'Subject: =?UTF-8?B?5L+u5pS55oSP6KeB?=',
  'Content-Type: multipart/mixed; boundary="BOUND"',
  '',
  '--BOUND',
  'Content-Type: text/plain; charset="utf-8"',
  '',
  '张工您好，附件是修改后的交底书，请查看。',
  '--BOUND',
  'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document; name="reply.docx"',
  'Content-Disposition: attachment; filename="reply.docx"',
  'Content-Transfer-Encoding: base64',
  '',
  base64,
  '--BOUND--',
].join('\r\n')

const attachments = attach.extractAttachments(rawMail)
check('从邮件里提取到 1 个附件', attachments.length === 1, attachments.map(item => item.filename))
check('附件文件名正确', attachments[0]?.filename === 'reply.docx', attachments[0]?.filename)
check('附件内容可解析为 docx', attachments[0] ? docxRead.readDocx(attachments[0].buffer).ok : false, '')

const packed = attach.buildIngestText({ body: '正文：请确认保护点', attachments })
check('合并正文与附件文字', packed.text.includes('正文：请确认保护点') && packed.text.includes('温度区间'), packed.text.slice(0, 120))
check('记录用到的附件', packed.used.length === 1 && packed.used[0].filename === 'reply.docx', packed.used)
check('附件标注在正文里', packed.text.includes('【附件：reply.docx】'), packed.text.slice(0, 120))

const broken = attach.buildIngestText({
  body: '',
  attachments: [{ filename: 'bad.docx', contentType: '', buffer: Buffer.from('not a docx') }],
})
check('坏附件被跳过且不报错', broken.used.length === 0 && broken.skipped.length === 1, broken.skipped)
check('只有正文时不加附件段', attach.buildIngestText({ body: '只有正文' }).used.length === 0, '')
check('pdf 附件当前跳过（只解析 docx）', attach.buildIngestText({
  body: '',
  attachments: [{ filename: 'a.pdf', contentType: 'application/pdf', buffer: Buffer.from('x') }],
}).text === '', '')

fs.rmSync(path.join(os.tmpdir(), 'noop-docx-test'), { recursive: true, force: true })

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
