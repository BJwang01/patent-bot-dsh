import net from 'node:net'
import tls from 'node:tls'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 零依赖 SMTP 客户端：只为「把交接包发给代理所」这一件事。
 *
 * 支持两种连接：465 隐式 TLS、587 STARTTLS。实现 SMTP 的最小子集
 * （EHLO / AUTH LOGIN / MAIL / RCPT / DATA / QUIT），多行响应按 "250-" 续行处理。
 * 不做的：OAuth2、DKIM 签名、退信解析——这些超出「发一封带附件的信」。
 */

const CRLF = '\r\n'

/** 一条连接上的行式会话，按回复码读取（处理多行 250-…）。 */
class Session {
  constructor(socket) {
    this.socket = socket
    this.buffer = ''
    this.waiters = []
    this.closed = false
    this.replies = []
    socket.on('data', chunk => {
      this.buffer += chunk.toString('utf8')
      this.drain()
    })
    socket.on('close', () => {
      this.closed = true
      this.drain()
    })
    socket.on('error', error => {
      this.closed = true
      this.error = error
      this.drain()
    })
  }

  drain() {
    for (;;) {
      if (!this.waiters.length) return
      const reply = this.takeReply()
      if (!reply) {
        if (this.closed) {
          const waiter = this.waiters.shift()
          waiter.reject(this.error ?? new Error('SMTP 连接被关闭'))
        }
        return
      }
      const waiter = this.waiters.shift()
      waiter.resolve(reply)
    }
  }

  /** 读一个完整回复：多行以「250-」继续，最后一行是「250 」。 */
  takeReply() {
    const lines = this.buffer.split(CRLF)
    // 末尾若是半行则留待下一次
    const tail = lines.pop()
    let consumed = 0
    const collected = []
    for (const line of lines) {
      collected.push(line)
      consumed += line.length + CRLF.length
      if (/^\d{3} /.test(line)) {
        this.buffer = this.buffer.slice(consumed)
        const code = Number(line.slice(0, 3))
        const text = collected.join('\n')
        this.replies.push({ code, text })
        return { code, text }
      }
    }
    this.buffer = tail === undefined ? '' : collected.join(CRLF) + (collected.length ? CRLF : '') + tail
    return null
  }

  read() {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject })
      this.drain()
    })
  }

  write(line) {
    this.socket.write(line + CRLF)
  }

  /** 原样写（正文里有自己的换行，不能再补 CRLF） */
  writeRaw(text) {
    this.socket.write(text)
  }

  async command(line) {
    this.write(line)
    return this.read()
  }

  /** 期望 2xx/3xx，否则抛出带服务器原文的错误。 */
  async expect(line, ok = [220, 235, 250, 251, 334, 354]) {
    const reply = line === null ? await this.read() : await this.command(line)
    if (!ok.includes(reply.code)) {
      throw new Error(`SMTP ${reply.code}：${reply.text.split('\n').slice(-1)[0].slice(4, 160)}`)
    }
    return reply
  }

  close() {
    try { this.socket.end() } catch { /* ignore */ }
    try { this.socket.destroy() } catch { /* ignore */ }
  }
}

function connect({ host, port, secure, timeoutMs, rejectUnauthorized = true }) {
  return new Promise((resolve, reject) => {
    const options = { host, port, timeout: timeoutMs }
    const socket = secure ? tls.connect({ ...options, servername: host, rejectUnauthorized }) : net.connect(options)
    const onError = error => { socket.destroy(); reject(error) }
    socket.once('error', onError)
    socket.once('timeout', () => { socket.destroy(); reject(new Error(`连接 ${host}:${port} 超时`)) })
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      socket.removeListener('error', onError)
      resolve(socket)
    })
  })
}

function upgrade(socket, host, rejectUnauthorized = true) {
  return new Promise((resolve, reject) => {
    // rejectUnauthorized 必须透传：否则企业内网自签证书配了 false 也会在升级阶段失败
    const secureSocket = tls.connect({ socket, servername: host, rejectUnauthorized }, () => resolve(secureSocket))
    secureSocket.once('error', reject)
  })
}

/** RFC 2047 编码非 ASCII 头字段。 */
function encodeHeader(text) {
  const value = String(text ?? '')
  if (/^[\x20-\x7e]*$/.test(value)) return value
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
}

function base64Lines(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/(.{76})/g, `$1${CRLF}`)
}

/**
 * 构造邮件正文：有附件走 multipart/mixed，否则纯文本。
 * 附件按 base64 编码，文件名用 RFC 2047（中文名）。
 */
export function buildMessage({ from, to, cc, subject, text, html, attachments = [], messageId }) {
  const boundary = `----dsh${crypto.randomBytes(8).toString('hex')}`
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    cc ? `Cc: ${cc}` : null,
    `Subject: ${encodeHeader(subject)}`,
    `Message-ID: <${messageId ?? `${crypto.randomUUID()}@patent-agent`}>`,
    'MIME-Version: 1.0',
    'Date: ' + new Date().toUTCString(),
  ].filter(Boolean)

  const textPart = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(text ?? ''),
  ]

  if (!attachments.length) {
    return [...headers, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', base64Lines(text ?? ''), ''].join(CRLF)
  }

  const parts = [...textPart]
  for (const file of attachments) {
    parts.push(
      `--${boundary}`,
      `Content-Type: ${file.contentType ?? 'application/octet-stream'}; name="${encodeHeader(file.filename)}"`,
      `Content-Disposition: attachment; filename="${encodeHeader(file.filename)}"`,
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(file.content),
    )
  }
  parts.push(`--${boundary}--`, '')
  return [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, '', ...parts].join(CRLF)
}

/**
 * 发送一封邮件。返回 { ok, code } 或抛出可读错误。
 * 密码由调用方从密码箱解析后传入，本模块不碰存储。
 */
export async function sendMail({ host, port = 465, secure = true, starttls = !secure, rejectUnauthorized = true, user, pass, to, cc, subject, text, attachments = [], messageId, archivePath = '', timeoutMs = 30_000 }) {
  if (!host) throw new Error('缺少 SMTP 服务器地址')
  if (!user || !pass) throw new Error('缺少 SMTP 账号或授权码')
  if (!to) throw new Error('缺少收件人')

  const socket = await connect({ host, port, secure, timeoutMs, rejectUnauthorized })
  let session = new Session(socket)
  try {
    await session.expect(null, [220])

    const hello = await session.command(`EHLO patent-agent`)
    if (hello.code !== 250) throw new Error(`EHLO 失败：${hello.text.slice(0, 120)}`)

    if (!secure && starttls) {
      const startTls = await session.command('STARTTLS')
      if (startTls.code !== 220) throw new Error('服务器不支持 STARTTLS，请改用 465 端口')
      const upgraded = await upgrade(socket, host, rejectUnauthorized)
      session = new Session(upgraded)
      await session.expect('EHLO patent-agent', [250])
    }

    await session.expect('AUTH LOGIN', [334])
    await session.expect(Buffer.from(user, 'utf8').toString('base64'), [334])
    await session.expect(Buffer.from(pass, 'utf8').toString('base64'), [235])

    await session.expect(`MAIL FROM:<${user}>`, [250])
    for (const recipient of [to, ...(cc ? [cc] : [])]) {
      await session.expect(`RCPT TO:<${recipient.trim()}>`, [250, 251])
    }
    await session.expect('DATA', [354])

    const message = buildMessage({ from: user, to, cc, subject, text, attachments, messageId })
    // 留一份本机副本：事后要能证明"到底发出去的是什么"
    if (archivePath) {
      try { fs.mkdirSync(path.dirname(archivePath), { recursive: true }); fs.writeFileSync(archivePath, message, 'utf8') } catch { /* 副本失败不影响发送 */ }
    }
    // 必须写升级后的会话 socket：写回原 socket 会绕过 TLS（STARTTLS 下正文明文出网 + 服务端报错）
    writeData(session, message)
    const accepted = await session.read()
    if (accepted.code !== 250) throw new Error(`服务器拒收：${accepted.text.slice(0, 160)}`)

    await session.command('QUIT')
    return { ok: true, code: accepted.code }
  } finally {
    session.close()
  }
}

/**
 * 把整封邮件写进 DATA 段（含行首点转义与结束符）。
 * 单独抽出来是为了可单测：必须写在**当前会话**的 socket 上——STARTTLS 升级后
 * 会话已经换成 TLS，写回原 socket 等于绕过加密。
 */
export function writeData(session, message) {
  const escaped = String(message).split(CRLF).map(line => (line.startsWith('.') ? `.${line}` : line)).join(CRLF)
  session.writeRaw(escaped + CRLF + '.' + CRLF)
  return escaped
}

/** 只验证连接与登录，不发信（用于「测试账户」）。 */
export async function verifyAccount({ host, port = 465, secure = true, starttls = !secure, rejectUnauthorized = true, user, pass, timeoutMs = 20_000 }) {
  if (!host || !user || !pass) throw new Error('缺少服务器、账号或授权码')
  const socket = await connect({ host, port, secure, timeoutMs, rejectUnauthorized })
  let session = new Session(socket)
  try {
    await session.expect(null, [220])
    const hello = await session.command('EHLO patent-agent')
    if (hello.code !== 250) throw new Error('EHLO 失败')
    if (!secure && starttls) {
      const startTls = await session.command('STARTTLS')
      if (startTls.code !== 220) throw new Error('服务器不支持 STARTTLS')
      const upgraded = await upgrade(socket, host, rejectUnauthorized)
      session = new Session(upgraded)
      await session.expect('EHLO patent-agent', [250])
    }
    await session.expect('AUTH LOGIN', [334])
    await session.expect(Buffer.from(user, 'utf8').toString('base64'), [334])
    await session.expect(Buffer.from(pass, 'utf8').toString('base64'), [235])
    await session.command('QUIT')
    return { ok: true, host, port, user }
  } finally {
    session.close()
  }
}
