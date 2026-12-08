// MIME 解析与 IMAP 响应解析（全离线，固定样本）
const mime = await import(new URL('../plugin/lib/mime.js', import.meta.url).href)
const imap = await import(new URL('../plugin/lib/imap.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 320)}`)
}

/* ---------------------------------------------------- header 与编码字 */
const headers = mime.parseHeaders([
  'From: =?UTF-8?B?5byg5b6L5biI?= <ip@lawfirm.com>',
  'Subject: =?UTF-8?B?5Lqk5bqV5Lmm5oSP6KeB?=',
  ' continuation line',
  'Date: Mon, 25 Nov 2026 10:00:00 +0800',
  'Message-ID: <abc@lawfirm.com>',
].join('\r\n'))
check('header 折行被合并', headers.subject === '=?UTF-8?B?5Lqk5bqV5Lmm5oSP6KeB?= continuation line'.trim() || String(headers.subject).includes('continuation'), headers)
check('键名统一小写', headers.from.includes('lawfirm.com') && headers['message-id'] === '<abc@lawfirm.com>', headers)

check('RFC2047 Base64 解码（发件人）', mime.decodeEncodedWords('=?UTF-8?B?5byg5b6L5biI?= <ip@lawfirm.com>').includes('张律师'), mime.decodeEncodedWords('=?UTF-8?B?5byg5b6L5biI?= <ip@lawfirm.com>'))
check('RFC2047 主题解码', mime.decodeEncodedWords('=?UTF-8?B?5Lqk5bqV5Lmm5oSP6KeB?=') === '交底书意见', mime.decodeEncodedWords('=?UTF-8?B?5Lqk5bqV5Lmm5oSP6KeB?='))
check('RFC2047 Q 编码', mime.decodeEncodedWords('=?UTF-8?Q?=E4=BD=A0=E5=A5=BD?=') === '你好', mime.decodeEncodedWords('=?UTF-8?Q?=E4=BD=A0=E5=A5=BD?='))
check('多个编码字拼接', mime.decodeEncodedWords('=?UTF-8?B?5byg?= =?UTF-8?B?5b6L5biI?=').replace(/\s+/g, '') === '张律师', mime.decodeEncodedWords('=?UTF-8?B?5byg?= =?UTF-8?B?5b6L5biI?='))

/* -------------------------------------------------- transfer-encoding */
check('quoted-printable 基本解码', mime.decodeQuotedPrintable('hello=20world=0D=0Aline2') === 'hello world\r\nline2', mime.decodeQuotedPrintable('hello=20world=0D=0Aline2'))
check('quoted-printable 软换行', mime.decodeQuotedPrintable('abc=\r\ndef') === 'abcdef', mime.decodeQuotedPrintable('abc=\r\ndef'))
check('quoted-printable 中文', mime.decodeQuotedPrintable('=E4=BD=A0=E5=A5=BD') === '你好', mime.decodeQuotedPrintable('=E4=BD=A0=E5=A5=BD'))
check('base64 正文', mime.decodeBody(Buffer.from('你好').toString('base64'), 'base64') === '你好', '')
check('未知编码原样返回', mime.decodeBody('raw text', '') === 'raw text', '')

/* -------------------------------------------------------- multipart */
const multipart = [
  'From: ip@lawfirm.com',
  'Subject: test',
  'Content-Type: multipart/alternative; boundary="BOUND"',
  '',
  '--BOUND',
  'Content-Type: text/plain; charset="utf-8"',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  '=E4=BD=A0=E5=A5=BD=EF=BC=8C=E8=BF=99=E6=98=AF=E6=AD=A3=E6=96=87',
  '--BOUND',
  'Content-Type: text/html; charset="utf-8"',
  '',
  '<p>html <b>version</b></p>',
  '--BOUND--',
].join('\r\n')
const parsedMail = mime.parseMail(multipart)
check('multipart 取 text/plain', parsedMail.text.includes('你好，这是正文'), parsedMail.text)
check('主题与发件人解析', parsedMail.subject === 'test' && parsedMail.from === 'ip@lawfirm.com', parsedMail)

const htmlOnly = [
  'Subject: html only',
  'Content-Type: text/html; charset="utf-8"',
  '',
  '<div><style>p{color:red}</style><p>意见&nbsp;一</p><p>意见&nbsp;二</p></div>',
].join('\r\n')
check('只有 HTML 时去标签', /意见\s*一/.test(mime.parseMail(htmlOnly).text) && !mime.parseMail(htmlOnly).text.includes('<'), mime.parseMail(htmlOnly).text)

check('空邮件不抛错', (() => { try { return mime.parseMail('').text === '' } catch { return false } })(), '')
check('multipart 无 boundary 返回空', mime.splitMultipart('abc', '').length === 0, '')

/* ------------------------------------------------------- IMAP 响应 */
const searchRaw = ['* SEARCH 12 15 99', 'A004 OK UID SEARCH completed'].join('\r\n')
check('UID SEARCH 解析', JSON.stringify(imap.parseUidSearch(searchRaw)) === '[12,15,99]', imap.parseUidSearch(searchRaw))
check('SELECT 的 EXISTS 解析', imap.parseExists('* 42 EXISTS\r\nA003 OK SELECT completed') === 42, '')
check('tagged 状态识别', imap.taggedStatus(searchRaw, 'A004') === 'OK' && imap.taggedStatus('A004 NO bad', 'A004') === 'NO', '')

const fetchRaw = [
  '* 1 FETCH (UID 12 BODY[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] {58}',
  'From: ip@lawfirm.com\r\nSubject: hi\r\nDate: Mon, 25 Nov 2026\r\n',
  ')',
  'A005 OK FETCH completed',
].join('\r\n')
check('FETCH literal 提取字节数', imap.extractLiteral(fetchRaw)?.startsWith('From: ip@lawfirm.com'), imap.extractLiteral(fetchRaw))
check('FETCH header 解析成 envelope', mime.parseEnvelope(imap.parseFetchHeaders(fetchRaw)).subject === 'hi', imap.parseFetchHeaders(fetchRaw))
check('无 literal 时返回 null', imap.extractLiteral('A001 OK done') === null, '')

/* 网络失败也应返回结构化错误（不抛） */
const badHost = await imap.fetchFrom({ host: '127.0.0.1', port: 1, user: 'x', pass: 'y', patterns: ['a@b.com'] })
check('IMAP 连不上返回 { ok:false }', badHost.ok === false && typeof badHost.error === 'string', badHost)

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
