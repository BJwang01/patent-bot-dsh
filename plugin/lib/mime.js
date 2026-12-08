/**
 * 极简 MIME 解析：只做"读邮件"需要的部分，零依赖。
 * - header 折行合并、RFC2047 编码字解码（=?UTF-8?B/?Q?...?=）
 * - quoted-printable / base64 解码
 * - multipart 递归切分，取 text/plain（退而求其次取 text/html 去标签）
 *
 * 设计原则：解析失败返回可读的降级结果，不抛错——邮件再奇怪也不能让面板崩。
 */

/** 解码 RFC2047 编码字，例如 =?UTF-8?B?5L2g5aW9?= */
export function decodeEncodedWords(value) {
  return String(value ?? '').replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)(\s*)(?==\?|$)/g, '$1').replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_match, charset, encoding, text) => {
      try {
        if (encoding.toUpperCase() === 'B') {
          return decodeBufferCharset(Buffer.from(text, 'base64'), charset)
        }
        const bytes = Buffer.from(
          text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16))),
          'binary',
        )
        return decodeBufferCharset(bytes, charset)
      } catch {
        return text
      }
    },
  )
}

function decodeBufferCharset(buffer, charset) {
  const name = String(charset ?? '').toLowerCase()
  if (/utf-?8/.test(name)) return buffer.toString('utf8')
  if (/gbk|gb2312|gb18030/.test(name)) {
    try {
      return new TextDecoder('gb18030').decode(buffer)
    } catch {
      return buffer.toString('utf8')
    }
  }
  if (/iso-8859-1|latin1/.test(name)) return buffer.toString('latin1')
  try {
    return new TextDecoder(name || 'utf-8').decode(buffer)
  } catch {
    return buffer.toString('utf8')
  }
}

/** 把 header 区块解析成小写键的对象；重复键取第一个。折行按 RFC 5322 合并。 */
export function parseHeaders(raw) {
  const text = String(raw ?? '')
  const lines = text.split(/\r?\n/)
  const merged = []
  for (const line of lines) {
    if (!line) continue
    if (/^[ \t]/.test(line) && merged.length) merged[merged.length - 1] += ` ${line.trim()}`
    else merged.push(line)
  }
  const headers = {}
  for (const line of merged) {
    const index = line.indexOf(':')
    if (index <= 0) continue
    const key = line.slice(0, index).trim().toLowerCase()
    const value = line.slice(index + 1).trim()
    if (!(key in headers)) headers[key] = value
  }
  return headers
}

/** 解码 Content-Transfer-Encoding 指定的正文 */
export function decodeBody(body, encoding = '') {
  const name = String(encoding ?? '').toLowerCase()
  const text = String(body ?? '')
  if (name === 'base64') {
    try {
      return Buffer.from(text.replace(/\s+/g, ''), 'base64').toString('utf8')
    } catch {
      return text
    }
  }
  if (name === 'quoted-printable') return decodeQuotedPrintable(text)
  return text
}

/** quoted-printable：软换行 + =XX 十六进制 + 中文按字节还原 */
export function decodeQuotedPrintable(text) {
  const normalized = String(text ?? '').replace(/=\r?\n/g, '')
  const bytes = []
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(normalized.slice(i + 1, i + 3))) {
      bytes.push(parseInt(normalized.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff)
    }
  }
  return Buffer.from(bytes).toString('utf8')
}

/** 从 Content-Type 里取参数（boundary / charset） */
export function contentTypeParams(value) {
  const raw = String(value ?? '')
  const [type, ...rest] = raw.split(';')
  const params = {}
  for (const part of rest) {
    const index = part.indexOf('=')
    if (index < 0) continue
    params[part.slice(0, index).trim().toLowerCase()] = part.slice(index + 1).trim().replace(/^"|"$/g, '')
  }
  return { type: type.trim().toLowerCase(), params }
}

/**
 * 按 boundary 切分 multipart。
 * 返回 [{ headers, body }]，解析不出来时返回空数组。
 */
export function splitMultipart(raw, boundary) {
  const text = String(raw ?? '')
  const marker = `--${boundary}`
  if (!boundary || !text.includes(marker)) return []
  const parts = []
  const segments = text.split(marker)
  for (const segment of segments.slice(1)) {
    if (segment.startsWith('--')) break
    const trimmed = segment.replace(/^\r?\n/, '')
    const split = trimmed.search(/\r?\n\r?\n/)
    if (split < 0) continue
    const headerBlock = trimmed.slice(0, split)
    const body = trimmed.slice(split).replace(/^\r?\n\r?\n/, '')
    parts.push({ headers: parseHeaders(headerBlock), body })
  }
  return parts
}

/** 去掉 HTML 标签，保留可读文本（降级用） */
export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * 从整封邮件里取正文：优先 text/plain，其次 text/html 去标签。
 * 返回 { subject, from, date, text }。
 */
export function parseMail(raw) {
  const text = String(raw ?? '')
  const headerEnd = text.search(/\r?\n\r?\n/)
  const headerBlock = headerEnd < 0 ? text : text.slice(0, headerEnd)
  const bodyBlock = headerEnd < 0 ? '' : text.slice(headerEnd).replace(/^\r?\n\r?\n/, '')
  const headers = parseHeaders(headerBlock)
  const { type, params } = contentTypeParams(headers['content-type'])

  let content = ''
  if (/multipart\//.test(type)) {
    const parts = splitMultipart(bodyBlock, params.boundary)
    const plain = parts.find(part => /text\/plain/.test(String(part.headers['content-type'] ?? '')))
    const html = parts.find(part => /text\/html/.test(String(part.headers['content-type'] ?? '')))
    if (plain) content = decodeBody(plain.body, plain.headers['content-transfer-encoding'])
    else if (html) content = stripHtml(decodeBody(html.body, html.headers['content-transfer-encoding']))
    else if (parts[0]) content = decodeBody(parts[0].body, parts[0].headers['content-transfer-encoding'])
  } else if (/text\/html/.test(type)) {
    content = stripHtml(decodeBody(bodyBlock, headers['content-transfer-encoding']))
  } else {
    content = decodeBody(bodyBlock, headers['content-transfer-encoding'])
  }

  return {
    subject: decodeEncodedWords(headers.subject ?? ''),
    from: decodeEncodedWords(headers.from ?? ''),
    date: headers.date ?? '',
    messageId: headers['message-id'] ?? '',
    text: String(content ?? '').trim().slice(0, 8000),
  }
}

/** 只解析 header 区块（列表用，不下载正文） */
export function parseEnvelope(headerBlock) {
  const headers = parseHeaders(headerBlock)
  return {
    subject: decodeEncodedWords(headers.subject ?? ''),
    from: decodeEncodedWords(headers.from ?? ''),
    date: headers.date ?? '',
    messageId: headers['message-id'] ?? '',
    inReplyTo: headers['in-reply-to'] ?? '',
    references: headers['references'] ?? '',
  }
}
