// IMAP IDLE 纯函数与状态机（不联网）
const idle = await import(new URL('../plugin/lib/imap-idle.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

/* ------------------------------------------------------ 服务器推送解析 */
check('识别新邮件推送', idle.parseUntagged('* 3 EXISTS')?.count === 3, idle.parseUntagged('* 3 EXISTS'))
check('识别 EXISTS 大小写', idle.parseUntagged('* 12 exists')?.count === 12, idle.parseUntagged('* 12 exists'))
check('识别 OK 心跳', idle.parseUntagged('* OK Still here')?.kind === 'ok', idle.parseUntagged('* OK Still here'))
check('识别服务器错误', idle.parseUntagged('* BYE closing')?.kind === 'error', idle.parseUntagged('* BYE closing'))
check('无关行返回 null', idle.parseUntagged('* 5 FETCH (FLAGS (\\Seen))') === null, idle.parseUntagged('* 5 FETCH'))
check('空行不抛错', idle.parseUntagged('') === null && idle.parseUntagged(undefined) === null, '')

/* ------------------------------------------------------------ 退避策略 */
check('首次重连 1s', idle.planBackoff(0) === 1000, idle.planBackoff(0))
check('第二次 2s', idle.planBackoff(1) === 2000, idle.planBackoff(1))
check('指数增长', idle.planBackoff(4) === 16000, idle.planBackoff(4))
check('上限 60s', idle.planBackoff(20) === 60000, idle.planBackoff(20))
check('负数按 0 处理', idle.planBackoff(-3) === 1000, idle.planBackoff(-3))

/* ------------------------------------------------------------ 降级判定 */
check('IDLE 被拒 NO → 降级', idle.shouldFallback('NO') === true, '')
check('IDLE 被拒 BAD → 降级', idle.shouldFallback('BAD') === true, '')
check('OK 不降级', idle.shouldFallback('OK') === false, '')
check('空值不降级', idle.shouldFallback(undefined) === false, '')

/* --------------------------------------------------------- 启动/停止 */
{
  const events = []
  const watcher = idle.startIdleWatcher(
    { host: '127.0.0.1', port: 1, user: 'u', pass: 'p' },
    {
      onState: state => events.push(state.mode),
      onError: () => { /* 连不上是预期的 */ },
      onNew: () => Promise.resolve(),
    },
  )
  check('启动返回 stop 方法', typeof watcher.stop === 'function', typeof watcher.stop)
  check('初始状态为 connecting 或 reconnecting', ['connecting', 'reconnecting'].includes(watcher.state.mode), watcher.state.mode)
  watcher.stop()
  check('stop 后可安全重复调用', (() => { try { watcher.stop(); return true } catch { return false } })(), '')
}

/* ----------------------------------------- 真握手：假 IMAP 服务器（防回归） */
{
  // 把 tls 换成 net 起一个明文假 IMAP：验证 IDLE 真的能 LOGIN → SELECT → IDLE → 收到 EXISTS。
  // 旧实现把响应行从 buffer 里切走就丢，waitFor 永远等不到 → 一条命令都发不出去。
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const net = await import('node:net')

  const dir = path.join(os.tmpdir(), `pa-idle-live-${Date.now()}`)
  fs.mkdirSync(dir, { recursive: true })
  const source = fs.readFileSync(new URL('../plugin/lib/imap-idle.js', import.meta.url), 'utf8')
    .replace("import tls from 'node:tls'", "import net from 'node:net'")
    .replace(/tls\.connect\(/g, 'net.connect(')
  const modPath = path.join(dir, 'idle-net.mjs')
  fs.writeFileSync(modPath, source, 'utf8')

  const commands = []
  const server = net.createServer(socket => {
    socket.setEncoding('utf8')
    socket.write('* OK [CAPABILITY IMAP4rev1 IDLE] fake ready\r\n')
    let buf = ''
    socket.on('data', chunk => {
      buf += chunk
      let i
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 2)
        commands.push(line)
        const tag = (line.match(/^(\S+)\s/) ?? [])[1] ?? 'A000'
        if (/^\S+ LOGIN/i.test(line)) socket.write(`${tag} OK LOGIN completed\r\n`)
        else if (/^\S+ SELECT/i.test(line)) socket.write(`* 3 EXISTS\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`)
        else if (/^\S+ IDLE/i.test(line)) {
          socket.write('+ idling\r\n')
          setTimeout(() => socket.write('* 4 EXISTS\r\n'), 300)
        } else if (line === 'DONE') socket.write(`${tag} OK IDLE terminated\r\n`)
        else socket.write(`${tag} OK done\r\n`)
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port

  const live = await import('file:///' + modPath.replace(/\\/g, '/'))
  const seen = []
  const states = []
  const watcher = live.startIdleWatcher(
    { host: '127.0.0.1', port, user: 'me@x.com', pass: 'p' },
    {
      onNew: async source => { seen.push(source) },
      onState: state => states.push(state.mode),
      onError: () => {},
    },
  )
  await new Promise(resolve => setTimeout(resolve, 2500))
  try { watcher.stop() } catch { /* ignore */ }
  server.close()

  check('真的发出了 LOGIN', commands.some(line => /LOGIN/i.test(line)), commands.slice(0, 4))
  check('真的发出了 SELECT', commands.some(line => /SELECT/i.test(line)), commands)
  check('真的进入了 IDLE', commands.some(line => /IDLE/i.test(line)), commands)
  check('服务器推送后触发 onNew', seen.includes('idle'), seen)
  check('状态最终进入 idle（已连上并在监听）', states.includes('idle'), states)
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
