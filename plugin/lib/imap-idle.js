/**
 * IMAP IDLE 长连接（秒级提醒）+ 断线重连 + 降级轮询。
 *
 * 设计要点：
 * - 只维持一条连接；IDLE 期间服务器推送 `* n EXISTS`
 * - 每 25 分钟主动 DONE 再重新 IDLE（RFC 2177 建议 29 分钟内重发）
 * - IDLE 被拒（NO/BAD）→ 降级为同连接上每 60s 的 NOOP + SEARCH 轮询
 * - 断线指数退避重连（1s → 2s → … → 60s 封顶）
 * - 所有失败都不会抛到界面：通过 onState 报告状态
 *
 * 可直接测试的纯函数：parseUntagged、planBackoff、shouldFallback
 */
import tls from 'node:tls'

const IDLE_REFRESH_MS = 25 * 60 * 1000
const POLL_INTERVAL_MS = 60 * 1000
const SOCKET_TIMEOUT_MS = 120_000
const MAX_BACKOFF_MS = 60_000

/** 解析服务器主动推送：* n EXISTS / * OK ... */
export function parseUntagged(line) {
  const exists = /\*\s+(\d+)\s+EXISTS/i.exec(String(line ?? ''))
  if (exists) return { kind: 'exists', count: Number(exists[1]) }
  if (/^\*\s+OK\b/i.test(String(line ?? ''))) return { kind: 'ok' }
  if (/^\*\s+(BYE|NO|BAD)\b/i.test(String(line ?? ''))) return { kind: 'error' }
  return null
}

/** 指数退避：1s、2s、4s…上限 60s */
export function planBackoff(attempt) {
  const safe = Math.max(0, Math.min(Number(attempt) || 0, 16))
  return Math.min(MAX_BACKOFF_MS, 1000 * 2 ** safe)
}

/** IDLE 命令被拒绝（NO/BAD）时应降级为轮询 */
export function shouldFallback(status) {
  return /^(NO|BAD)$/i.test(String(status ?? '').trim())
}

function quote(value) {
  return `"${String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

class IdleConnection {
  constructor({ host, port, user, pass }, handlers) {
    this.config = { host, port: port || 993, user, pass }
    this.handlers = handlers
    this.socket = null
    // buffer 只放"还没接到 \n 的半行"；log 累积已收到的完整行供 waitFor 判定。
    // 旧实现把完整行从 buffer 里切走就丢，waitFor 永远等不到回复（IDLE 从未握手成功）。
    this.buffer = ''
    this.log = ''
    this.tagSeq = 0
    this.closed = false
  }

  tag() {
    this.tagSeq += 1
    return `I${String(this.tagSeq).padStart(3, '0')}`
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const socket = tls.connect(
        { host: this.config.host, port: this.config.port, servername: this.config.host },
        () => resolve(),
      )
      this.socket = socket
      socket.setEncoding('utf8')
      socket.setTimeout(SOCKET_TIMEOUT_MS, () => {
        this.handlers.onError?.(new Error('IMAP 连接超时'))
        socket.destroy()
      })
      socket.on('data', chunk => {
        this.buffer += chunk
        this.consume()
      })
      socket.on('error', error => {
        if (!this.closed) this.handlers.onError?.(error)
        reject(error)
      })
      socket.on('close', () => {
        this.closed = true
        this.handlers.onClose?.()
      })
    })
    await this.waitFor(log => /\*\s+(OK|PREAUTH)/i.test(log), '服务器问候超时')
  }

  consume() {
    let index
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '')
      this.buffer = this.buffer.slice(index + 1)
      this.log += line + '\n'
      const event = parseUntagged(line)
      if (event?.kind === 'exists') this.handlers.onExists?.(event.count)
      if (event?.kind === 'error') this.handlers.onServerError?.(line)
    }
  }

  async waitFor(predicate, message = 'IMAP 响应超时', timeoutMs = SOCKET_TIMEOUT_MS) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (predicate(this.log)) return true
      await sleep(30)
    }
    throw new Error(message)
  }

  async command(text, { expectOk = true } = {}) {
    const tag = this.tag()
    this.log = ''
    this.socket.write(`${tag} ${text}\r\n`)
    await this.waitFor(log => new RegExp(`^${tag}\\s+(OK|NO|BAD)`, 'im').test(log))
    const match = new RegExp(`^${tag}\\s+(OK|NO|BAD)(.*)$`, 'im').exec(this.log)
    const status = match?.[1]?.toUpperCase() ?? 'BAD'
    const detail = match?.[2]?.trim() ?? ''
    if (expectOk && status !== 'OK') {
      const error = new Error(`IMAP ${text.split(' ')[0]} ${status} ${detail}`.trim())
      error.status = status
      throw error
    }
    return { status, detail }
  }

  async startIdle() {
    const tag = this.tag()
    this.log = ''
    this.socket.write(`${tag} IDLE\r\n`)
    // 服务器回 `+ idling` 表示进入 IDLE
    await this.waitFor(log => /\+\s/.test(log) || new RegExp(`^${tag}\\s+(NO|BAD)`, 'im').test(log))
    if (new RegExp(`^${tag}\\s+(NO|BAD)`, 'im').test(this.log)) {
      const match = new RegExp(`^${tag}\\s+(NO|BAD)`, 'im').exec(this.log)
      return { ok: false, status: match?.[1]?.toUpperCase() ?? 'BAD' }
    }
    return { ok: true, tag }
  }

  async endIdle(tag) {
    this.log = ''
    this.socket.write('DONE\r\n')
    await this.waitFor(log => new RegExp(`^${tag}\\s+(OK|NO|BAD)`, 'im').test(log))
  }

  close() {
    this.closed = true
    try { this.socket?.end() } catch { /* ignore */ }
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 启动 IDLE 监视器。
 * handlers: { onNew, onState, onError }
 * 返回 { stop, state }
 */
export function startIdleWatcher(config, handlers = {}) {
  const state = { mode: 'connecting', connected: false, lastPushAt: null, attempts: 0, stop: false }
  const report = () => handlers.onState?.({ ...state })
  let connection = null

  const pollOnce = async () => {
    try {
      await handlers.onNew?.('poll')
    } catch (error) {
      handlers.onError?.(error)
    }
  }

  const runIdle = async () => {
    while (!state.stop) {
      try {
        connection = new IdleConnection(config, {
          onExists: () => {
            state.lastPushAt = new Date().toISOString()
            state.mode = 'idle'
            report()
            handlers.onNew?.('idle').catch(error => handlers.onError?.(error))
          },
          onError: error => handlers.onError?.(error),
          onClose: () => { state.connected = false },
        })
        await connection.connect()
        await connection.command(`LOGIN ${quote(config.user)} ${quote(config.pass)}`)
        await connection.command('SELECT INBOX')
        state.connected = true
        state.mode = 'idle'
        state.attempts = 0
        report()

        const started = await connection.startIdle()
        if (!started.ok && shouldFallback(started.status)) {
          // 服务器不支持 IDLE：同一连接降级为轮询
          state.mode = 'polling'
          report()
          while (!state.stop) {
            await sleep(POLL_INTERVAL_MS)
            try {
              await connection.command('NOOP')
              await pollOnce()
            } catch (error) {
              handlers.onError?.(error)
              break
            }
          }
          continue
        }

        // 正常 IDLE：定时刷新，等待服务器推送
        let nextRefresh = Date.now() + IDLE_REFRESH_MS
        while (!state.stop && connection && !connection.closed) {
          await sleep(1000)
          if (!connection || connection.closed) break
          if (state.stop) break
          if (Date.now() >= nextRefresh) {
            try {
              await connection.endIdle(started.tag)
              const again = await connection.startIdle()
              if (!again.ok) throw new Error('重新 IDLE 失败')
              nextRefresh = Date.now() + IDLE_REFRESH_MS
            } catch (error) {
              handlers.onError?.(error)
              break
            }
          }
        }
      } catch (error) {
        handlers.onError?.(error)
      } finally {
        connection?.close()
        connection = null
        state.connected = false
      }

      if (state.stop) break
      state.attempts += 1
      state.mode = 'reconnecting'
      report()
      await sleep(planBackoff(state.attempts))
    }
    state.mode = 'off'
    report()
  }

  runIdle()

  return {
    state,
    stop() {
      state.stop = true
      connection?.close()
      report()
    },
  }
}
