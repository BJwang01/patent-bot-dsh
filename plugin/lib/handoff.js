import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import * as store from './db.js'
import * as vault from './vault.js'
import * as smtp from './smtp.js'
import { disclosureDocx, searchReportDocx } from './docx.js'

/**
 * 公共邮箱域名：这类地址只加白名单完整地址，不加域名，
 * 否则 `@qq.com` 会把一整个 QQ 邮箱域的陌生人都算成"代理所"。
 */
const PUBLIC_MAIL_DOMAINS = new Set([
  'qq.com', 'foxmail.com', '163.com', '126.com', 'yeah.net', 'sina.com', 'sina.cn',
  'sohu.com', '139.com', '189.cn', 'aliyun.com', 'gmail.com', 'googlemail.com',
  'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'proton.me',
])

/** 给这次发信生成可追踪的 Message-ID：回信的 References 会把它带回来。 */
export function buildMessageId(caseId, packageId, senderAddress = '') {
  const domain = String(senderAddress ?? '').split('@')[1] || 'patent-agent.local'
  const stamp = Date.now().toString(36)
  const salt = crypto.randomBytes(3).toString('hex')
  return `case${Number(caseId)}.pkg${Number(packageId)}.${stamp}.${salt}@${domain}`
}

/** 一个收件人应该产生哪些白名单条目（完整地址 + 非公共域名的域名）。 */
export function allowlistPatterns(address) {
  const bare = (String(address ?? '').match(/<([^>]+)>/)?.[1] ?? String(address ?? ''))
    .trim().toLowerCase()
  if (!/@/.test(bare)) return []
  const domain = bare.split('@')[1] ?? ''
  const patterns = [bare]
  if (domain && !PUBLIC_MAIL_DOMAINS.has(domain)) patterns.push(`@${domain}`)
  return patterns
}

/**
 * 发信之后必须做的两件事，合成一步以免漏掉：
 * 记下 Message-ID（回信靠它反查案件）+ 把收件人加进白名单。
 */
export function rememberOutgoingThread({ caseId, packageId, messageId, toAddr = '', subject = '' }) {
  store.saveSentThread({ caseId, packageId, messageId, toAddr, subject })
  for (const pattern of allowlistPatterns(toAddr)) {
    store.addAllowlist(pattern, { caseId, note: '发信后自动加入' })
  }
}

/**
 * Port of the kernel's handoff.py (V1.2 handoff pack, pure FLOW).
 *
 * Value is standardisation, not sending: five components, a version lock so a
 * stale package can never be sent, and agency routing by domain × specialty × load.
 * SMTP credentials stay in environment variables; without them we write a real
 * .eml draft into outbox/ and say so, instead of pretending to send.
 */

export const REQUIRED = [
  ['disclosure', '技术交底书'],
  ['feature_tree', '技术特征树'],
  ['search_report', '检索报告与对比文件清单'],
  ['drawings', '关键附图'],
  ['questions', '希望代理人重点确认的 3 个问题'],
]

function dataDir() {
  return path.dirname(store.dbPath())
}

export function outboxDir() {
  return path.join(dataDir(), 'outbox')
}

function agenciesFile() {
  return path.join(dataDir(), 'agencies.json')
}

function stamp() {
  return store.now()
}

/* -------------------------------------------------------------- agencies */

export function loadAgencies() {
  try {
    return JSON.parse(fs.readFileSync(agenciesFile(), 'utf8'))
  } catch {
    return []
  }
}

export function registerAgency({ name, agent, specialties = [], load = 0, email = '' }) {
  if (!name) throw new Error('代理机构名称不能为空')
  const list = loadAgencies().filter(item => item.name !== name)
  list.push({ name, agent, specialties, load: Number(load) || 0, email })
  fs.mkdirSync(dataDir(), { recursive: true })
  fs.writeFileSync(agenciesFile(), JSON.stringify(list, null, 2), 'utf8')
  return list
}

/* ------------------------------------------------------------ components */

/** Check the five components; questions are never auto-generated. */
export function checkComponents(caseId, options = {}) {
  const kinds = new Set(store.listArtifacts(caseId).map(row => row.kind))
  const components = {}
  for (const [key, label] of REQUIRED) {
    let ready = false
    let waived = false
    if (key === 'disclosure') ready = kinds.has('disclosure')
    else if (key === 'feature_tree') ready = kinds.has('feature_tree')
    // 只认真正的检索报告：检索计划（search_plan）不算——代理律师拿不到对比文件就没有意义
    else if (key === 'search_report') ready = kinds.has('research_report')
    else if (key === 'drawings') {
      // 上传过附图（drawings 产物），或交底书「附图说明」有内容，或用户明确选择不带附图
      const disclosure = store.getArtifact(caseId, 'disclosure')
      const text = String(disclosure?.content?.drawings ?? '').trim()
      ready = kinds.has('drawings') || text.length >= 10 || options?.allowMissingDrawings === true
      waived = options?.allowMissingDrawings === true && !kinds.has('drawings')
    }
    else if (key === 'questions') {
      // 3 个问题永远不由 Agent 编造；用户可以明确选择"先不写"（落一条 waived 的空清单）
      const art = kinds.has('handoff_questions') ? store.getArtifact(caseId, 'handoff_questions') : null
      ready = Boolean(art) || options?.allowMissingQuestions === true
      waived = Boolean(art?.content?.waived) || (options?.allowMissingQuestions === true && !art)
    }
    else ready = kinds.has('handoff_questions')
    components[key] = waived ? { label, ready, waived } : { label, ready }
  }
  const completeness = Object.values(components).filter(item => item.ready).length
  return {
    components,
    completeness,
    ready_to_send: completeness === 5,
    note: '3 个重点问题须人工填写——这是把返工轮次砍半的关键项，不由 Agent 编造',
  }
}

export function assemble(caseId, questions = null, classification = '秘密', lockPrevious = true, options = {}) {
  const comp = checkComponents(caseId, options)
  const list = Array.isArray(questions) ? questions.slice(0, 3).filter(item => String(item).trim()) : []
  if (options?.allowMissingDrawings) comp.waiver = { ...(comp.waiver ?? {}), drawings: '用户确认不带附图' }
  if (options?.allowMissingQuestions && !list.length) {
    comp.waiver = { ...(comp.waiver ?? {}), questions: '用户选择先不写重点问题' }
  }
  if (list.length) {
    store.saveArtifact(caseId, 'handoff_questions', { questions: list })
    comp.components.questions = { label: REQUIRED[4][1], ready: true, items: list }
    comp.completeness = Object.values(comp.components).filter(item => item.ready).length
    comp.ready_to_send = comp.completeness === 5
  } else if (options?.allowMissingQuestions) {
    // 用户明确选择先不写：落一条空清单留痕，后续 checkComponents 仍然认得
    store.saveArtifact(caseId, 'handoff_questions', { questions: [], waived: true })
    comp.components.questions = { label: REQUIRED[4][1], ready: true, waived: true, items: [] }
    comp.completeness = Object.values(comp.components).filter(item => item.ready).length
    comp.ready_to_send = comp.completeness === 5
  }

  const item = store.getCase(caseId)
  if (!item) throw new Error('Case 不存在')
  const pkg = {
    case_id: caseId,
    title: item.title,
    tech_domain: item.tech_domain,
    classification,
    watermark: `[${classification}] CASE #${caseId} · ${stamp().slice(0, 16)}`,
    components: comp.components,
    questions: list,
    waiver: comp.waiver ?? null,
    assembled_at: stamp(),
  }
  const packageId = store.saveHandoff(caseId, pkg, comp.completeness, lockPrevious)
  return {
    ok: true,
    package: { ...pkg, package_id: packageId },
    completeness: comp.completeness,
    ready_to_send: comp.ready_to_send,
  }
}

/* ---------------------------------------------------------------- routes */

/** Domain × specialty × load; never invents an agency. */
export function route(caseId, packageId, techDomain = null, classification = '秘密') {
  const agencies = loadAgencies()
  const domain = techDomain || (store.getCase(caseId)?.tech_domain ?? '')
  if (!agencies.length) {
    return { ok: false, error: '未登记代理机构，无法路由。请先 register_agency。' }
  }
  const scored = agencies.map(item => {
    const match = domain && (item.specialties ?? []).join(' ').includes(domain) ? 1 : 0
    const load = Number(item.load) || 0
    return { agency: item.name, agent: item.agent, match, load, score: match * 10 - load }
  }).sort((a, b) => b.score - a.score)
  const best = scored[0]
  const routeId = store.addRoute(
    packageId, best.agency, best.agent,
    `领域=${domain || '未标注'} 匹配=${best.match} 负载=${best.load}`,
    classification,
  )
  return { ok: true, route_id: routeId, selected: best, candidates: scored, cc_ipr: true }
}

/* ------------------------------------------------------------------ send */

/** 交底书 → Markdown 附件（后续换成 .docx，先用可读文本）。 */
function disclosureMarkdown(content = {}, version = 1) {
  const claims = content.claims ?? {}
  const lines = [
    `# 技术交底书（v${version}）`,
    '',
    '## 技术领域',
    String(content.technical_field ?? ''),
    '',
    '## 背景技术',
    String(content.background ?? ''),
    '',
    '## 发明内容',
    String(content.invention_content ?? ''),
    '',
    '## 附图说明',
    String(content.drawings ?? ''),
    '',
    '## 具体实施方式',
    String(content.embodiments ?? ''),
    '',
    '## 权利要求建议稿',
    '### 独立权利要求',
    ...(claims.independent ?? []).map((item, index) => `${index + 1}. ${item}`),
    '### 从属权利要求',
    ...(claims.dependent ?? []).map((item, index) => `${index + 1}. ${item}`),
  ]
  if (Array.isArray(content.pending) && content.pending.length) {
    lines.push('', '## 待补充（发明人确认）', ...content.pending.map(item => `- ${item}`))
  }
  return lines.join('\n')
}

/** 一页专利概览：给代理人快速看懂这次要做什么。 */
function overviewMarkdown(caseId, pkg, questions) {
  const tree = store.getArtifact(caseId, 'feature_tree')?.content
  const anchors = store.getArtifact(caseId, 'tree_anchors')?.content
  const report = store.getArtifact(caseId, 'research_report')?.content
  const necessary = (tree?.necessary_features ?? []).map(item => `- ${item.name}：${String(item.detail ?? '').slice(0, 80)}`)
  return [
    `# 专利概览 · ${pkg.title ?? ''}`,
    '',
    `- 案件：#${caseId}`,
    `- 技术领域：${pkg.tech_domain || '未填写'}`,
    `- 密级：${pkg.classification ?? '秘密'}`,
    '',
    '## 必要技术特征',
    ...(necessary.length ? necessary : ['- （特征树尚未生成）']),
    '',
    '## 检索情况',
    report
      ? [
        `- 对比文件 ${report.hits?.length ?? 0} 篇；特征 × 文件命中 ${(report.rows ?? []).reduce((sum, row) => sum + (row.cells ?? []).filter(cell => cell.status !== '未公开').length, 0)} 格`,
        `- 结论：${report.conclusion ?? '需进一步检索'}`,
        '- 完整的矩阵与证据见附件《检索报告》',
      ].join('\n')
      : '- 尚未生成检索报告',
    '',
    '## 溯源情况',
    anchors?.summary
      ? `- 特征 ${anchors.summary.total_features} 项：GROUNDED ${anchors.summary.grounded} / INFERRED ${anchors.summary.inferred} / MISSING ${anchors.summary.missing}`
      : '- 尚未做锚定溯源',
    '',
    '## 希望重点确认的问题',
    ...(questions.length ? questions.map((item, index) => `${index + 1}. ${item}`) : ['（未填写）']),
    '',
    pkg.watermark ?? '',
  ].join('\n')
}

function buildEml() { /* 已废弃：草稿改用 smtp.buildMessage，才能带上附件 */ }

/**
 * 真投递。账户配置来自 mail_accounts，授权码来自密码箱；两者缺一就退回
 * .eml 草稿（mode: DRAFT）并说明缺什么——不假装发送。
 */
export async function send(caseId, packageId, routeId, options = {}) {
  const row = store.getHandoff(caseId)
  if (!row || row.id !== Number(packageId)) {
    return { ok: false, error: '交接包版本已被更新，拒绝发送旧版（防发旧版）' }
  }
  const pkg = row.components ?? {}
  // 组件就绪度按"发送这一刻"重新检查：组装之后又生成了检索报告/附图，不应该还要求重新组装。
  // 用户此前明确放弃的项（不带附图、暂不写问题）沿用包里的 waiver。
  const fresh = checkComponents(caseId, {
    allowMissingDrawings: Boolean(pkg.waiver?.drawings),
    allowMissingQuestions: Boolean(pkg.waiver?.questions),
  })
  if (fresh.completeness < 5) {
    return { ok: false, error: `交接包仅 ${fresh.completeness}/5 组件齐全，拒绝发送` }
  }
  const comp = pkg.components ?? {}
  let questions = pkg.questions ?? []
  if (!questions.length) {
    const qv = comp.questions ?? []
    if (Array.isArray(qv)) questions = qv
    else if (qv && Array.isArray(qv.items)) questions = qv.items
  }

  const account = store.getMailAccount()
  const dest = options.to || account?.default_to || ''
  // 检索报告：律师拿不到对比文件清单就等于没做检索，必须随包发出
  const report = store.getArtifact(caseId, 'research_report')
  const subject = options.subject || `[${pkg.classification ?? '秘密'}] 专利交接包 · ${pkg.title ?? ''}`
  const body = options.body || [
    `案件：${pkg.title}（#${caseId}）`,
    `密级：${pkg.classification}`,
    '',
    '交接包组件：',
    ...Object.values(comp).map(item => `  [${item.ready ? 'OK' : '缺'}] ${item.label}`),
    '',
    '希望代理人重点确认的问题：',
    ...(questions.length ? questions.map((item, index) => `${index + 1}. ${item}`) : ['（未填写）']),
    '',
    `附件：技术交底书、专利概览说明${report ? '、检索报告' : ''}`,
    pkg.watermark ?? '',
  ].join('\n')

  const disclosure = store.getArtifact(caseId, 'disclosure')
  const attachments = []
  if (disclosure) {
    const item = store.getCase(caseId)
    attachments.push({
      filename: `技术交底书-v${disclosure.version}.docx`,
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      content: disclosureDocx({
        title: `技术交底书 · ${item?.title ?? ''}`,
        version: disclosure.version,
        classification: pkg.classification ?? '秘密',
        content: disclosure.content,
      }),
    })
  }
  attachments.push({
    filename: '专利概览说明.md',
    contentType: 'text/markdown; charset=utf-8',
    content: overviewMarkdown(caseId, pkg, questions),
  })

  if (report) {
    const item = store.getCase(caseId)
    attachments.push({
      filename: `检索报告-v${report.version}.docx`,
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      content: searchReportDocx({
        title: `检索报告 · ${item?.title ?? ''}`,
        version: report.version,
        classification: pkg.classification ?? '秘密',
        content: report.content,
      }),
    })
  }

  // 没有账户 / 没有授权码 → 退回草稿
  let password = ''
  if (account?.vault_entry_id) {
    const hit = await vault.resolveValue(account.vault_entry_id, { tool: 'handoff.send', purpose: '发送交接包给代理所' })
    password = hit?.value ?? ''
  }
  const missing = []
  if (!account) missing.push('邮件账户（服务器/账号）')
  else if (!password) missing.push('授权码（密码箱里的 SMTP 条目）')
  if (!dest) missing.push('收件人')

  const messageId = buildMessageId(caseId, packageId, account?.user ?? '')

  // 同一版 + **同一收件人** 才提示重发；换个人发（主办律师/合伙人/IPR）是正常操作，不拦。
  // 老数据可能只有 sent_at 没有线程记录：这种情况下保守按"同一收件人"处理。
  const lastThread = store.lastSentThread(packageId)
  const sameRecipient = lastThread
    ? (Boolean(dest) && String(lastThread.to_addr ?? '').trim().toLowerCase() === String(dest).trim().toLowerCase())
    : true
  if (row.sent_at && sameRecipient && options.resend !== true) {
    return {
      ok: false,
      mode: 'ALREADY_SENT',
      error: lastThread
        ? `这版交接包已于 ${row.sent_at} 发给 ${lastThread.to_addr}；确认要再发一份才继续`
        : `这版交接包已于 ${row.sent_at} 发送过；确认要再发一份才继续`,
      sent_at: row.sent_at,
      to: lastThread?.to_addr ?? '',
    }
  }

  // 发出去（或写成草稿）就记下线程种子 + 收件人白名单：
  // 之后只有"回复了这条线程"或"来自这个代理所"的邮件才会被读取
  const rememberThread = () => rememberOutgoingThread({ caseId, packageId, messageId, toAddr: dest, subject })

  if (missing.length) {
    // 草稿也要带附件：否则用户按提示"直接用邮件客户端发送"，代理所收到的只有正文
    const eml = smtp.buildMessage({
      from: account?.user || 'patent-agent@localhost',
      to: dest || 'agency@example.invalid',
      cc: account?.cc || '',
      subject,
      text: body,
      attachments,
      messageId,
    })
    const outbox = outboxDir()
    fs.mkdirSync(outbox, { recursive: true })
    const file = path.join(outbox, `case${caseId}_pkg${packageId}.eml`)
    fs.writeFileSync(file, eml, 'utf8')
    store.lockHandoff(packageId)
    // 草稿由用户自己的客户端发出，Message-ID 会被客户端重写：不记线程种子，只记收件人白名单
    for (const pattern of allowlistPatterns(dest)) {
      store.addAllowlist(pattern, { caseId, note: '发信后自动加入' })
    }
    return {
      ok: true,
      mode: 'DRAFT',
      file,
      missing,
      message_id: messageId,
      attachments: attachments.map(item => item.filename),
      note: `未实际发信：缺少 ${missing.join('、')}。已生成带附件的草稿（.eml），可直接用邮件客户端发送。`,
    }
  }

  try {
    const archivePath = path.join(outboxDir(), `case${caseId}_pkg${packageId}_sent_${Date.now()}.eml`)
    await smtp.sendMail({
      host: account.host,
      port: account.port,
      secure: account.secure !== false,
      user: account.user,
      pass: password,
      to: dest,
      cc: account.cc || undefined,
      subject,
      text: body,
      attachments,
      messageId,
      archivePath,
    })
    const sent = store.markPackageSent(packageId)
    rememberThread()
    if (routeId) store.markRouteSent(routeId)
    store.logRun(caseId, 'handoff.send', 'smtp', 0, 0, 'OK', `已发送至 ${dest}（${attachments.length} 个附件）`)
    return {
      ok: true,
      mode: 'SENT',
      to: dest,
      cc: account.cc || '',
      message_id: messageId,
      sent_at: sent?.sent_at ?? null,
      attachments: attachments.map(file => file.filename),
    }
  } catch (error) {
    store.logRun(caseId, 'handoff.send', 'smtp', 0, 0, 'ERROR', String(error?.message ?? error).slice(0, 160))
    return {
      ok: false,
      mode: 'FAILED',
      error: `发送失败：${error?.message ?? error}`,
      note: '账户与密码没有丢；修好网络或授权码后可直接重试',
    }
  }
}

/** Three working days without an acknowledgement → follow-up list. */
export function overdueRoutes(days = 3) {
  const rows = store.listRoutes(200).filter(row => row.status === 'SENT' && !row.ack_at && row.sent_at)
  const cutoff = Date.now() - days * 86_400_000
  return rows
    .filter(row => new Date(String(row.sent_at).replace(' ', 'T')).getTime() <= cutoff)
    .map(row => ({ route_id: row.id, agency: row.agency, sent_at: row.sent_at, action: '催办' }))
}
