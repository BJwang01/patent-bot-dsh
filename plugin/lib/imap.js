/**
 * 极简 IMAP 客户端（零依赖，TLS 993）。
 *
 * 默认只按**白名单发件人 + 已发信线程**取信：服务端 `UID SEARCH FROM` /
 * `UID SEARCH HEADER References`，无关邮件根本不会被列出、不会被读取。
 * 没有"扫整个收件箱"的入口 —— 想收某个陌生地址的来信，就把它加进白名单。
 * 取正文一律用 BODY.PEEK，不标记已读。
 * 取正文一律用 BODY.PEEK，不标记已读。
 *
 * 所有网络操作带超时；解析失败返回可读错误而不是抛到界面。
 */
import tls from 'node:tls'
import { parseEnvelope, parseMail } from './mime.js'

const DEFAULT_PORT = 993
const TIMEOUT_MS = 15_000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** IMAP SEARCH 的日期格式：`5-Dec-2026`（RFC 3501 date-text） */
export function imapDate(timestamp) {
  const date = new Date(timestamp)
  return `${date.getDate()}-${MONTHS[date.getMonth()]}-${date.getFullYear()}`
}

/** 把 IMAP 的 quoted string 转义 */
function quote(value) {
  return `"${String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** 从 IMAP 响应里取出第一个 literal（{n}\r\n 后的 n 字节） */
export function extractLiteral(raw) {
  const text = String(raw ?? '')
  const match = text.match(/\{(\d+)\}\r?\n/)
  if (!match) return null
  const start = match.index + match[0].length
  const length = Number(match[1])
  return text.slice(start, start + length)
}

/** 解析 UID SEARCH 的结果：`* SEARCH 1 2 3` */
export function parseUidSearch(raw) {
  const match = String(raw ?? '').match(/\*\s+SEARCH\s+([\d\s]*)/i)
  if (!match) return []
  return match[1].trim().split(/\s+/).filter(Boolean).map(Number).filter(Number.isFinite)
}

/** 解析 SELECT 的邮件总数：`* 12 EXISTS` */
export function parseExists(raw) {
  const match = String(raw ?? '').match(/\*\s+(\d+)\s+EXISTS/i)
  return match ? Number(match[1]) : 0
}

/** 从 FETCH 响应里取出 header 区块文本 */
export function parseFetchHeaders(raw) {
  const literal = extractLiteral(raw)
  return literal ?? ''
}

/** 判断一条响应是 OK / NO / BAD（按 tag） */
export function taggedStatus(raw, tag) {
  const match = String(raw ?? '').match(new RegExp(`(?:^|\\n)\\s*${tag}\\s+(OK|NO|BAD)`, 'i'))
  return match ? match[1].toUpperCase() : null
}

class ImapSession {
  constructor({ host, port = DEFAULT_PORT, user, pass }) {
    this.host = host
    this.port = Number(port) || DEFAULT_PORT
    this.user = user
    this.pass = pass
    this.buffer = ''
    this.socket = null
    this.seq = 0
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const socket = tls.connect(
        { host: this.host, port: this.port, servername: this.host, rejectUnauthorized: true },
        () => resolve(),
      )
      this.socket = socket
      socket.setEncoding('utf8')
      socket.setTimeout(TIMEOUT_MS, () => {
        reject(new Error(`IMAP 连接超时（${TIMEOUT_MS / 1000}s）`))
        socket.destroy()
      })
      socket.on('data', chunk => { this.buffer += chunk })
      socket.on('error', error => reject(error))
      socket.on('close', () => { this.buffer += '' })
    })
    await this.readUntil(() => /\*\s+OK/i.test(this.buffer) || /\*\s+PREAUTH/i.test(this.buffer), '服务器问候超时')
  }

  async readUntil(predicate, message = 'IMAP 响应超时') {
    const deadline = Date.now() + TIMEOUT_MS
    while (Date.now() < deadline) {
      if (predicate(this.buffer)) return this.buffer
      await new Promise(resolve => setTimeout(resolve, 25))
    }
    throw new Error(message)
  }

  async command(text) {
    this.seq += 1
    const tag = `A${String(this.seq).padStart(3, '0')}`
    this.buffer = ''
    this.socket.write(`${tag} ${text}\r\n`)
    await this.readUntil(buffer => taggedStatus(buffer, tag) !== null)
    const status = taggedStatus(this.buffer, tag)
    const raw = this.buffer
    this.buffer = ''
    if (status !== 'OK') {
      const detail = raw.split(/\r?\n/).find(line => new RegExp(`^${tag}\\s+(NO|BAD)`, 'i').test(line))
        ?? raw.slice(0, 160)
      throw new Error(`IMAP ${text.split(' ')[0]} 失败：${detail.slice(0, 200)}`)
    }
    return raw
  }

  async close() {
    try { await this.command('LOGOUT') } catch { /* ignore */ }
    try { this.socket?.end() } catch { /* ignore */ }
  }
}

/** 用一封短连接验证账号可用 */
export async function verify({ host, port, user, pass }) {
  const session = new ImapSession({ host, port, user, pass })
  try {
    await session.connect()
    await session.command(`LOGIN ${quote(user)} ${quote(pass)}`)
    const selected = await session.command('SELECT INBOX')
    return { ok: true, messages: parseExists(selected) }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    try { await session.close() } catch { /* ignore */ }
  }
}

/**
 * 只取"可能是代理所/律师"的邮件（默认收信路径）：
 * - patterns：白名单，服务端 `SEARCH FROM`，完整地址或 `@域名`
 * - messageIds：我们自己发出去时的 Message-ID，服务端 `SEARCH HEADER References`
 *   —— 即使律师用另一个地址回信，线程也能被精确捞到
 * 只返回 header（含 References/In-Reply-To），不取正文。
 */
export async function fetchFrom({ host, port, user, pass, patterns = [], messageIds = [], sinceDays = 60, limit = 40 }) {
  const senders = [...new Set((Array.isArray(patterns) ? patterns : [])
    .map(item => String(item ?? '').trim()).filter(Boolean))]
  const threads = [...new Set((Array.isArray(messageIds) ? messageIds : [])
    .map(item => String(item ?? '').replace(/[<>]/g, '').trim()).filter(Boolean))]
  if (!senders.length && !threads.length) return { ok: true, items: [], searched: 0, note: '既没有白名单也没有发信线程' }
  const session = new ImapSession({ host, port, user, pass })
  try {
    await session.connect()
    await session.command(`LOGIN ${quote(user)} ${quote(pass)}`)
    await session.command('SELECT INBOX')
    const since = imapDate(Date.now() - Math.max(1, Number(sinceDays) || 60) * 86400000)
    const uids = new Set()
    for (const pattern of senders) {
      const raw = await session.command(`UID SEARCH FROM ${quote(pattern)} SINCE ${since}`)
      for (const uid of parseUidSearch(raw)) uids.add(uid)
    }
    for (const messageId of threads) {
      const raw = await session.command(`UID SEARCH HEADER References ${quote(messageId)}`)
      for (const uid of parseUidSearch(raw)) uids.add(uid)
    }
    const picked = [...uids].sort((a, b) => a - b).slice(-Math.max(1, Number(limit) || 40))
    const items = []
    for (const uid of picked) {
      const raw = await session.command(
        `UID FETCH ${uid} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)])`,
      )
      const envelope = parseEnvelope(parseFetchHeaders(raw))
      items.push({ uid, ...envelope })
    }
    return { ok: true, items, searched: uids.size }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error), items: [] }
  } finally {
    try { await session.close() } catch { /* ignore */ }
  }
}

/** 取一封邮件的正文片段（默认 8KB，够解析意见） */
export async function fetchMessage({ host, port, user, pass, uid, bytes = 8192 }) {
  const session = new ImapSession({ host, port, user, pass })
  try {
    await session.connect()
    await session.command(`LOGIN ${quote(user)} ${quote(pass)}`)
    await session.command('SELECT INBOX')
    const raw = await session.command(`UID FETCH ${uid} (BODY.PEEK[TEXT]<0.${Number(bytes) || 8192}>)`)
    const body = extractLiteral(raw) ?? ''
    const parsed = parseMail(body)
    return { ok: true, ...parsed }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    try { await session.close() } catch { /* ignore */ }
  }
}

/**
 * 取整封邮件原文（含附件），用于解析 docx 附件。
 * 超过 maxBytes 直接返回错误，避免把几十兆的邮件读进内存。
 */
export async function fetchRawMessage({ host, port, user, pass, uid, maxBytes = 6 * 1024 * 1024 }) {
  const session = new ImapSession({ host, port, user, pass })
  try {
    await session.connect()
    await session.command(`LOGIN ${quote(user)} ${quote(pass)}`)
    await session.command('SELECT INBOX')
    const raw = await session.command(`UID FETCH ${uid} (BODY.PEEK[])`)
    const literal = extractLiteral(raw)
    if (!literal) return { ok: false, error: '服务器没有返回邮件内容' }
    if (Buffer.byteLength(literal, 'utf8') > maxBytes) {
      return { ok: false, error: `邮件超过 ${Math.round(maxBytes / 1024 / 1024)}MB，已跳过附件解析` }
    }
    return { ok: true, raw: literal }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    try { await session.close() } catch { /* ignore */ }
  }
}
