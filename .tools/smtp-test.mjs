// SMTP 客户端：用假服务器验完整会话（明文路径，生产用 465 隐式 TLS）
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const smtp = await import(new URL('../plugin/lib/smtp.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 320)}`)
}

/* ------------------------------------------------------------ 假 SMTP 服务器 */

function fakeServer({ rejectAuth = false, rejectRecipient = false } = {}) {
  const log = { commands: [], data: '', auth: [] }
  const server = net.createServer(socket => {
    socket.setEncoding('utf8')
    let buffer = ''
    let inData = false
    socket.write('220 fake.local ESMTP\r\n')
    socket.on('data', chunk => {
      buffer += chunk
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end < 0) return
          log.data = buffer.slice(0, end)
          buffer = buffer.slice(end + 5)
          inData = false
          socket.write('250 2.0.0 Ok: queued\r\n')
          continue
        }
        const idx = buffer.indexOf('\r\n')
        if (idx < 0) return
        const line = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)
        log.commands.push(line)
        const upper = line.toUpperCase()
        if (upper.startsWith('EHLO')) socket.write('250-fake.local\r\n250-AUTH LOGIN\r\n250 OK\r\n')
        else if (upper === 'AUTH LOGIN') socket.write('334 VXNlcm5hbWU6\r\n')
        else if (log.auth.length === 0) { log.auth.push(line); socket.write('334 UGFzc3dvcmQ6\r\n') }
        else if (log.auth.length === 1) {
          log.auth.push(line)
          socket.write(rejectAuth ? '535 5.7.8 Authentication failed\r\n' : '235 2.7.0 Authentication successful\r\n')
        } else if (upper.startsWith('MAIL FROM')) socket.write('250 OK\r\n')
        else if (upper.startsWith('RCPT TO')) {
          socket.write(rejectRecipient ? '550 5.1.1 No such user\r\n' : '250 OK\r\n')
        } else if (upper === 'DATA') { inData = true; socket.write('354 End data with <CR><LF>.<CR><LF>\r\n') }
        else if (upper === 'QUIT') { socket.write('221 Bye\r\n'); socket.end() }
        else if (upper === 'RSET' || upper === 'NOOP') socket.write('250 OK\r\n')
        else socket.write('250 OK\r\n')
      }
    })
    socket.on('error', () => {})
  })
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, log, port: server.address().port }))
  })
}

/* ------------------------------------------------------------------ 单测 */

const message = smtp.buildMessage({
  from: 'me@example.com',
  to: 'you@example.com',
  cc: 'ipr@example.com',
  subject: '专利交底书 · 弱网退避对时',
  text: '正文第一行\n.以点开头的一行\n第三行',
  attachments: [
    { filename: '交底书.md', contentType: 'text/markdown', content: '# 交底书\n内容' },
  ],
})
check('邮件头含 From/To/Cc/Subject', message.includes('From: me@example.com') && message.includes('Cc: ipr@example.com'), message.slice(0, 200))
check('中文主题按 RFC2047 编码', /Subject: =\?UTF-8\?B\?/.test(message), message.split('\r\n').find(line => line.startsWith('Subject')))
check('有附件时走 multipart/mixed', message.includes('multipart/mixed; boundary='), message.slice(0, 300))
check('附件文件名编码且声明 Content-Disposition', message.includes('Content-Disposition: attachment; filename='), message.includes('交底书') || /filename="=\?UTF-8\?B\?/.test(message))
check('正文 base64 编码', /Content-Transfer-Encoding: base64\r\n\r\n[A-Za-z0-9+/=]/.test(message), '')

/* ------------------------------------------------------------- 端到端 */

const happy = await fakeServer()
const archivePath = path.join(os.tmpdir(), `pa-sent-${Date.now()}.eml`)
const sent = await smtp.sendMail({
  host: '127.0.0.1', port: happy.port, secure: false, starttls: false,
  user: 'me@example.com', pass: 'auth-code-123', to: 'you@example.com',
  subject: '专利交底书 · 弱网退避对时', text: '正文\n.转义测试', attachments: [
    { filename: '交底书.md', contentType: 'text/markdown', content: '# 交底书' },
  ],
  archivePath,
})
check('发送成功返回 ok', sent.ok === true, sent)
check('本机留下已发送副本（可事后核对）',
  fs.existsSync(archivePath) && fs.readFileSync(archivePath, 'utf8').includes('Content-Disposition'), archivePath)
check('走完 EHLO/AUTH/MAIL/RCPT/DATA/QUIT',
  ['EHLO patent-agent', 'AUTH LOGIN'].every(cmd => happy.log.commands.some(line => line.toUpperCase().startsWith(cmd.toUpperCase())))
  && happy.log.commands.some(line => line.toUpperCase().startsWith('MAIL FROM'))
  && happy.log.commands.some(line => line.toUpperCase().startsWith('RCPT TO'))
  && happy.log.commands.includes('QUIT'), happy.log.commands)
check('AUTH 提交的是 base64 账号与授权码',
  happy.log.auth[0] === Buffer.from('me@example.com').toString('base64')
  && happy.log.auth[1] === Buffer.from('auth-code-123').toString('base64'), happy.log.auth)
check('收件人正确', happy.log.commands.includes('RCPT TO:<you@example.com>'), happy.log.commands)
check('传输的 DATA 是 multipart 且带边界', happy.log.data.includes('multipart/mixed')
  && /boundary="----dsh[0-9a-f]+"/.test(happy.log.data), happy.log.data.slice(0, 160))

const attachmentB64 = message.split('\r\n\r\n').filter(part => part.startsWith('# 交底书') || part.includes('Content-Disposition'))
const decodedText = Buffer.from(
  message.split('Content-Disposition: attachment; filename="=?UTF-8?B?').pop().split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''),
  'base64',
).toString('utf8')
check('附件内容 base64 解码后正确', decodedText.includes('# 交底书'), { decodedText, parts: attachmentB64.length })

happy.server.close()

const badAuth = await fakeServer({ rejectAuth: true })
let authError = null
try {
  await smtp.sendMail({
    host: '127.0.0.1', port: badAuth.port, secure: false, starttls: false,
    user: 'me@example.com', pass: 'wrong', to: 'you@example.com', subject: 'x', text: 'y',
  })
} catch (error) { authError = error }
check('认证失败给出可读错误', /535|认证|Authentication/i.test(authError?.message ?? ''), authError?.message)
badAuth.server.close()

const badRcpt = await fakeServer({ rejectRecipient: true })
let rcptError = null
try {
  await smtp.sendMail({
    host: '127.0.0.1', port: badRcpt.port, secure: false, starttls: false,
    user: 'me@example.com', pass: 'ok', to: 'nobody@example.com', subject: 'x', text: 'y',
  })
} catch (error) { rcptError = error }
check('收件人被拒给出可读错误', /550|拒收/.test(rcptError?.message ?? ''), rcptError?.message)
badRcpt.server.close()

let missing = null
try { await smtp.sendMail({ host: '127.0.0.1', port: 1, secure: false, starttls: false, user: '', pass: '', to: '' }) }
catch (error) { missing = error }
check('缺账号密码时立即报错', /缺少/.test(missing?.message ?? ''), missing?.message)

let verifyErr = null
try { await smtp.verifyAccount({ host: '127.0.0.1', port: 1, secure: false, starttls: false, user: 'u', pass: 'p', timeoutMs: 800 }) }
catch (error) { verifyErr = error }
check('连不上时给出超时/连接错误', Boolean(verifyErr), verifyErr?.message)

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
