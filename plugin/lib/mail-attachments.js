/**
 * 来信附件处理：从整封邮件里取附件，提取 docx 文本，拼成可解析的正文。
 *
 * 只做"读"：不落盘、不保存二进制，附件文字合并进意见正文后即丢弃。
 */
import { readDocx } from './docx-read.js'
import { readPdf } from './pdf-read.js'

const MAX_ATTACHMENTS = 3
const MAX_ATTACHMENT_CHARS = 40_000

/**
 * 从邮件原文里取附件（base64 已解码为 Buffer）。
 * 返回 [{ filename, contentType, buffer }]，最多 3 个。
 */
export function extractAttachments(raw) {
  const text = String(raw ?? '')
  if (!text) return []
  const attachments = []
  const boundaryMatch = text.match(/boundary="?([^"\s;]+)"?/i)
  const boundary = boundaryMatch?.[1]
  if (!boundary) return []
  const segments = text.split(`--${boundary}`)
  for (const segment of segments.slice(1)) {
    if (segment.startsWith('--')) break
    const headerEnd = segment.search(/\r?\n\r?\n/)
    if (headerEnd < 0) continue
    const headers = segment.slice(0, headerEnd).toLowerCase()
    const body = segment.slice(headerEnd).replace(/^\r?\n\r?\n/, '')
    const disposition = /content-disposition:\s*([^\r\n]+)/i.exec(headers)?.[1] ?? ''
    if (!/attachment|filename/i.test(disposition)) continue
    const filename = decodeRfc2047(
      /filename\*?=(?:utf-8'')?"?([^";\r\n]+)"?/i.exec(disposition)?.[1]
      ?? /name="?([^";\r\n]+)"?/i.exec(headers)?.[1]
      ?? 'attachment',
    ).replace(/"/g, '')
    const contentType = /content-type:\s*([^\r\n;]+)/i.exec(headers)?.[1]?.trim() ?? ''
    const encoding = /content-transfer-encoding:\s*([^\r\n]+)/i.exec(headers)?.[1]?.trim().toLowerCase() ?? ''
    let buffer = Buffer.alloc(0)
    try {
      if (encoding === 'base64') buffer = Buffer.from(body.replace(/\s+/g, ''), 'base64')
      else if (encoding === 'quoted-printable') {
        const decoded = body.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
        buffer = Buffer.from(decoded, 'binary')
      } else buffer = Buffer.from(body, 'utf8')
    } catch {
      continue
    }
    if (!buffer.length) continue
    attachments.push({ filename, contentType, buffer })
    if (attachments.length >= MAX_ATTACHMENTS) break
  }
  return attachments
}

function decodeRfc2047(value) {
  return String(value ?? '').replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_m, charset, encoding, content) => {
      try {
        if (encoding.toUpperCase() === 'B') return Buffer.from(content, 'base64').toString('utf8')
        return Buffer.from(content.replace(/_/g, ' '), 'binary').toString('utf8')
      } catch { return content }
    },
  )
}

/** 附件里有哪些 pdf */
export function pdfAttachments(attachments) {
  return attachments.filter(item => /\.pdf$/i.test(item.filename) || /application\/pdf/i.test(item.contentType))
}

/** 附件里有哪些 docx */
export function docxAttachments(attachments) {
  return attachments.filter(item => /\.docx$/i.test(item.filename) || /wordprocessingml\.document/i.test(item.contentType))
}

/**
 * 拼装送入「解析意见」的文本：正文 + 各附件文字。
 * 返回 { text, used:[{filename, chars}], skipped:[{filename, reason}] }
 */
export function buildIngestText({ body = '', attachments = [] } = {}) {
  const used = []
  const skipped = []
  const parts = []
  const main = String(body ?? '').trim()
  if (main) parts.push(main)

  const readable = [
    ...docxAttachments(attachments).map(item => ({ item, read: () => readDocx(item.buffer) })),
    ...pdfAttachments(attachments).map(item => ({ item, read: () => readPdf(item.buffer) })),
  ]
  for (const entry of readable) {
    const result = entry.read()
    if (!result.ok) {
      skipped.push({ filename: entry.item.filename, reason: result.error })
      continue
    }
    const text = result.text.slice(0, MAX_ATTACHMENT_CHARS)
    parts.push(`【附件：${entry.item.filename}】\n${text}`)
    used.push({ filename: entry.item.filename, chars: text.length })
  }

  return { text: parts.join('\n\n').trim(), used, skipped }
}
