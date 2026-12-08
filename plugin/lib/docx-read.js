/**
 * 零依赖 .docx 文本提取。
 *
 * docx 本质是 ZIP，正文在 word/document.xml。这里只做"读文字"：
 * - 支持 STORE(0) 与 DEFLATE(8) 两种压缩方式（zlib.inflateRawSync）
 * - 通过中央目录定位条目；中央目录损坏时回退扫描本地文件头
 * - XML → 文本：<w:p> 分段、<w:tab/> 制表、<w:br/> 换行、实体反转义
 *
 * 解析失败返回结构化错误，不抛到界面。
 */
import zlib from 'node:zlib'

const MAX_TEXT = 200_000

/** 从 ZIP 里取出指定名字的条目（不校验 CRC，够用即可） */
export function readZipEntry(buffer, name) {
  const content = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
  const entry = findCentralDirectoryEntry(content, name)
  if (entry) return extractEntry(content, entry)
  return fallbackScan(content, name)
}

/** 列出 ZIP 里的条目名（诊断用） */
export function listZipEntries(buffer) {
  const content = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
  const names = []
  for (let i = 0; i + 4 <= content.length; i += 1) {
    if (content.readUInt32LE(i) !== 0x02014b50) continue
    const nameLength = content.readUInt16LE(i + 28)
    const extraLength = content.readUInt16LE(i + 30)
    const commentLength = content.readUInt16LE(i + 32)
    names.push(content.slice(i + 46, i + 46 + nameLength).toString('utf8'))
    i += 46 + nameLength + extraLength + commentLength - 1
  }
  return names
}

function findCentralDirectoryEntry(content, name) {
  for (let i = 0; i + 4 <= content.length; i += 1) {
    if (content.readUInt32LE(i) !== 0x02014b50) continue
    const method = content.readUInt16LE(i + 10)
    const compressedSize = content.readUInt32LE(i + 20)
    const nameLength = content.readUInt16LE(i + 28)
    const extraLength = content.readUInt16LE(i + 30)
    const commentLength = content.readUInt16LE(i + 32)
    const localOffset = content.readUInt32LE(i + 42)
    const entryName = content.slice(i + 46, i + 46 + nameLength).toString('utf8')
    if (entryName === name) {
      return { method, compressedSize, localOffset }
    }
    i += 46 + nameLength + extraLength + commentLength - 1
  }
  return null
}

function extractEntry(content, entry) {
  const header = entry.localOffset
  if (content.readUInt32LE(header) !== 0x04034b50) return null
  const nameLength = content.readUInt16LE(header + 26)
  const extraLength = content.readUInt16LE(header + 28)
  const dataStart = header + 30 + nameLength + extraLength
  const raw = content.slice(dataStart, dataStart + entry.compressedSize)
  if (entry.method === 0) return raw
  if (entry.method === 8) {
    try {
      return zlib.inflateRawSync(raw)
    } catch {
      return null
    }
  }
  return null
}

/** 中央目录不可用时，按本地文件头顺序扫描 */
function fallbackScan(content, name) {
  for (let i = 0; i + 4 <= content.length; i += 1) {
    if (content.readUInt32LE(i) !== 0x04034b50) continue
    const method = content.readUInt16LE(i + 8)
    const compressedSize = content.readUInt32LE(i + 18)
    const nameLength = content.readUInt16LE(i + 26)
    const extraLength = content.readUInt16LE(i + 28)
    const entryName = content.slice(i + 30, i + 30 + nameLength).toString('utf8')
    const dataStart = i + 30 + nameLength + extraLength
    if (entryName === name) {
      const raw = content.slice(dataStart, dataStart + compressedSize)
      if (method === 0) return raw
      if (method === 8) {
        try { return zlib.inflateRawSync(raw) } catch { return null }
      }
      return null
    }
  }
  return null
}

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'",
}

/** WordprocessingML → 纯文本 */
export function documentXmlToText(xml) {
  const source = Buffer.isBuffer(xml) ? xml.toString('utf8') : String(xml ?? '')
  if (!source) return ''
  let text = source
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:t[^>]*>/g, '')
    .replace(/<\/w:t>/g, '')
    .replace(/<[^>]+>/g, '')
  for (const [entity, char] of Object.entries(ENTITIES)) text = text.split(entity).join(char)
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT)
}

/**
 * 读取 docx 正文。
 * 返回 { ok:true, text } 或 { ok:false, error }。
 */
export function readDocx(buffer) {
  try {
    const content = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
    if (!content.length) return { ok: false, error: '附件为空' }
    if (content.readUInt32LE(0) !== 0x04034b50) {
      return { ok: false, error: '不是有效的 docx（缺少 ZIP 文件头）' }
    }
    const xml = readZipEntry(content, 'word/document.xml')
    if (!xml) return { ok: false, error: 'docx 里找不到 word/document.xml' }
    const text = documentXmlToText(xml)
    if (!text) return { ok: false, error: 'docx 正文为空' }
    return { ok: true, text }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}
