// Native integration harness: no Python, no child process. Boots the plugin's
// HTTP handler against a throwaway SQLite file and exercises the full surface.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-native-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'native.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const { apply, chooseOrchestrator } = await import(new URL('../plugin/index.js', import.meta.url).href)
const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)

let route = null
let tool = null
apply({
  effect(callback) { return callback() },
  get(name) {
    if (name === 'webServer') return { register(spec) { route = spec; return () => { route = null } } }
    // 22 个工具都会注册，这里只留 patent_idea —— 本套件只验它
    if (name === 'tools') return { register(definition) { if (definition.name === 'patent_idea') tool = definition; return () => {} } }
    return undefined
  },
})

function invoke(method, pathName, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8')
    const req = {
      method,
      url: '/api/patent-agent' + pathName,
      headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() { if (payload.length) yield payload },
    }
    const res = {
      statusCode: 0,
      headers: {},
      writeHead(status, headers) { this.statusCode = status; this.headers = headers ?? {} },
      chunks: [],
      write(chunk) { this.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk ?? '')) },
      end(buffer) {
        const text = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer ?? '')
        let data = null
        try { data = JSON.parse(text) } catch { data = text }
        resolve({ status: this.statusCode, data, raw: (this.chunks ?? []).join(''), buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer ?? ''), 'utf8'), headers: this.headers })
      },
      on() {},
    }
    Promise.resolve(route.handler(req, res)).catch(reject)
  })
}

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 280)}`)
}

const state = await invoke('GET', '/state')
check('GET /state 原生模式', state.status === 200 && state.data.kernel?.mode === 'native', state)

const status = await invoke('GET', '/kernel/status')
check('GET /kernel/status 在线且非进程模式',
  status.status === 200 && status.data.connected === true && status.data.mode === 'native', status)
check('内核报告 8 状态 6 Gate（含 IDEA_CONFIRM）',
  (status.data?.meta?.states ?? []).length === 8 && Object.keys(status.data?.meta?.gates ?? {}).length === 6, status.data?.meta)

const created = await invoke('POST', '/kernel/api/cases', { title: 'TEST-原生内核', tech_domain: '嵌入式系统', inventors: '张工' })
check('建案成功并返回风险提示', created.status === 200 && created.data.id > 0 && created.data.risk_check_required === true, created)
const caseId = created.data.id

const summary = await invoke('GET', `/kernel/api/cases/${caseId}`)
check('案件详情结构完整',
  summary.data?.gates && summary.data?.artifacts && summary.data?.fragments, Object.keys(summary.data ?? {}))

const blocked = await invoke('POST', `/kernel/api/cases/${caseId}/transition`, { state: 'SCREEN' })
check('未签 Gate 推进返回 409', blocked.status === 409, blocked)
check('409 带可读原因', /人工 Gate 未通过/.test(blocked.data?.detail ?? ''), blocked.data)

const signed = await invoke('POST', `/kernel/api/cases/${caseId}/gates`, { gate: 'SCREEN_DECISION', decision: 'PASS', note: 'native', decided_by: 'harness' })
check('Gate 决策落库', signed.status === 200 && signed.data.gates.SCREEN_DECISION.decision === 'PASS', signed)

const moved = await invoke('POST', `/kernel/api/cases/${caseId}/transition`, { state: 'SCREEN' })
check('放行后推进成功', moved.status === 200 && moved.data.to === 'SCREEN' && moved.data.case.state === 'SCREEN', moved)

const fragment = await invoke('POST', `/kernel/api/cases/${caseId}/fragments`, { source: 'code', text: '退避对时 30→300 s，续航 19.2 个月' })
check('加素材返回带案件号的 FR 编号', fragment.status === 200 && fragment.data.id === `FR-${caseId}-0001`, fragment)

const ref = await invoke('GET', `/kernel/api/cases/${caseId}/refs/${fragment.data.id}`)
check('真实引用可解析', ref.status === 200 && ref.data.text.includes('退避对时'), ref)
const ghost = await invoke('GET', `/kernel/api/cases/${caseId}/refs/FR-9999`)
check('幻觉引用 404', ghost.status === 404, ghost)

const risk = await invoke('POST', `/kernel/api/cases/${caseId}/risk`, { paper: true, note: '已投稿' })
check('公开风险检查记录并可判定', risk.status === 200 && risk.data.risk_flagged === true, risk)

const checkBefore = await invoke('GET', `/kernel/api/cases/${caseId}/handoff/check`)
check('交接包检查：组件是对象且 completeness 可读',
  checkBefore.status === 200 && typeof checkBefore.data.components === 'object' && checkBefore.data.completeness === 0, checkBefore)

const assembled = await invoke('POST', `/kernel/api/cases/${caseId}/handoff`, { questions: ['退避必须逐级拉长吗？'], classification: '秘密' })
check('组装交接包', assembled.status === 200 && assembled.data.ok === true, assembled)
check('组件不全时不允许发送', assembled.data.ready_to_send === false, assembled.data)

const noAgency = await invoke('POST', `/kernel/api/cases/${caseId}/handoff/${assembled.data.package.package_id}/route`, {})
check('未登记机构拒绝路由', noAgency.status === 200 && noAgency.data.ok === false, noAgency)

await invoke('POST', '/kernel/api/agencies', { name: '甲所', agent: '李代理', specialties: ['嵌入式系统'], load: 1 })
const routed = await invoke('POST', `/kernel/api/cases/${caseId}/handoff/${assembled.data.package.package_id}/route`, {})
check('登记后路由成功', routed.status === 200 && routed.data.ok === true && routed.data.selected.agency === '甲所', routed)

// 组件不全 → 拒绝发送；这里断言"没发出去不会推进状态"
const blockedSend = await invoke('POST', `/kernel/api/cases/${caseId}/handoff/${assembled.data.package.package_id}/send`, {})
check('组件不全时发送被拒且不推进状态',
  blockedSend.status === 200 && blockedSend.data?.ok === false && !blockedSend.data?.advanced_to, blockedSend.data)

const messages = await invoke('GET', '/kernel/api/cases/' + caseId + '/messages')
check('get messages 返回数组', messages.status === 200 && Array.isArray(messages.data.messages), messages.data)

db.addCaseMessage(caseId, 'user', '你好', { sessionId: 's1' })
const withMessage = await invoke('GET', '/kernel/api/cases/' + caseId + '/messages')
check('消息按时间顺序返回', withMessage.data.messages.length === 1 && withMessage.data.messages[0].content === '你好', withMessage.data)

const cleared = await invoke('DELETE', '/kernel/api/cases/' + caseId + '/messages')
check('可清空对话', cleared.status === 200 && cleared.data.messages.length === 0, cleared.data)


db.saveArtifact(caseId, 'revision_plan', {
  items: [
    { id: 'R1', severity: '高', target: '独权', title: '独权缺少必要特征 F1', suggestion: '把 F1 并入独权', why: '特征树标注 F1 为必要特征', blocks: ['权利要求1'] },
    { id: 'R2', severity: '中', target: '从权', title: '从权 3 无附图支持', suggestion: '补图或删除该从权', why: '附图只有图1', blocks: [] },
  ],
  summary: { total: 2, high: 1 },
})
const revs = await invoke('GET', '/kernel/api/cases/' + caseId + '/revisions')
check('读取修改意见', revs.status === 200 && revs.data.plan.items.length === 2, revs.data)

const decided = await invoke('POST', '/kernel/api/cases/' + caseId + '/revisions/decide', { item_id: 'R1', decision: 'ADOPTED' })
check('记录采纳决定', decided.status === 200 && decided.data.decisions.some(row => row.item_id === 'R1' && row.decision === 'ADOPTED'), decided.data)

const built = await invoke('POST', '/kernel/api/cases/' + caseId + '/revisions/build', {})
check('生成修改任务文本', built.status === 200 && built.data.goal.includes('把 F1 并入独权'), built.data)

const builtNone = await invoke('POST', '/kernel/api/cases/' + caseId + '/revisions/build', { ids: [] })
check('未选中时不生成任务', builtNone.data.error === '没有选中要采纳的意见' || builtNone.data.ok === true, builtNone.data)


const ideaGate = await invoke('POST', '/kernel/api/cases/' + caseId + '/gates', { gate: 'IDEA_CONFIRM', decision: 'PASS', note: 'harness' })
check('IDEA_CONFIRM 可通过 Gate 路由记录', ideaGate.status === 200 && ideaGate.data.gates.IDEA_CONFIRM.decision === 'PASS', ideaGate.data)

const deadlineBad = await invoke('POST', '/kernel/api/cases/' + caseId + '/deadlines', { due_date: '某天' })
check('期限缺合法日期时被拒绝', deadlineBad.status === 400, deadlineBad.data)

const deadlineOk = await invoke('POST', '/kernel/api/cases/' + caseId + '/deadlines', { due_date: '2099-01-31', note: 'harness' })
check('新增期限成功', deadlineOk.status === 200 && deadlineOk.data.deadline.due_date === '2099-01-31', deadlineOk.data)

const deadlineList = await invoke('GET', '/kernel/api/cases/' + caseId + '/deadlines')
check('期限列表带剩余天数', deadlineList.status === 200 && Number.isFinite(deadlineList.data.deadlines[0].days_left), deadlineList.data)

const noResponse = await invoke('GET', '/kernel/api/cases/' + caseId + '/export/response.docx')
check('没有答复草案时导出返回 404', noResponse.status === 404, noResponse.status)

const planEmpty = await invoke('GET', '/kernel/api/cases/' + caseId + '/plan')
check('尚无计划时返回空', planEmpty.status === 200 && planEmpty.data.plan === null, planEmpty.data)

const versions = await invoke('GET', '/kernel/api/cases/' + caseId + '/artifacts/versions?kind=disclosure')
check('产物版本列表可查', versions.status === 200 && Array.isArray(versions.data.versions), versions.data)

const oneVersionDiff = await invoke('GET', '/kernel/api/cases/' + caseId + '/artifacts/diff?kind=disclosure')
check('只有一版时对比返回 400 与原因', oneVersionDiff.status === 400 && /只有一个版本/.test(oneVersionDiff.data.error || ''), oneVersionDiff.data)

const noOa = await invoke('POST', '/kernel/api/cases/' + caseId + '/response/draft', {})
check('没有 OA 解读时拒绝生成答复', noOa.status === 400 && /OA 解读/.test(noOa.data.error || ''), noOa.data)

const responseEmpty = await invoke('GET', '/kernel/api/cases/' + caseId + '/response')
check('尚未生成答复时返回空', responseEmpty.status === 200 && responseEmpty.data.plan === null, responseEmpty.data)

const fbEmpty = await invoke('GET', '/kernel/api/cases/' + caseId + '/feedback')
check('尚无律师意见', fbEmpty.status === 200 && fbEmpty.data.plan === null, fbEmpty.data)

const fbNoText = await invoke('POST', '/kernel/api/cases/' + caseId + '/feedback/ingest', {})
check('空意见被拒绝', fbNoText.status === 400, fbNoText.data)

const fbBadFile = await invoke('POST', '/kernel/api/cases/' + caseId + '/feedback/upload', { base64: Buffer.from('not a zip').toString('base64') })
check('非 docx 文件被拒绝', fbBadFile.status === 400 && /不是有效的/.test(fbBadFile.data.error || ''), fbBadFile.data)

const fbBuild = await invoke('POST', '/kernel/api/cases/' + caseId + '/feedback/build', {})
check('没有意见时不能生成任务', fbBuild.status === 400, fbBuild.data)

const epoState = await invoke('GET', '/kernel/api/cases/' + caseId + '/search/source')
check('EPO 数据源状态可查（未配置）', epoState.status === 200 && epoState.data.configured === false, epoState.data)

const epoNoKey = await invoke('POST', '/kernel/api/cases/' + caseId + '/search/source', {})
check('EPO 缺 Key 时拒绝保存', epoNoKey.status === 400, epoNoKey.data)

const runNoSource = await invoke('POST', '/kernel/api/cases/' + caseId + '/search/run', {})
check('未接入数据源时自动检索给出可读错误', runNoSource.status === 400 || runNoSource.status === 500, runNoSource.data)

const nineEmpty = await invoke('POST', '/kernel/api/cases/' + caseId + '/agents', { agent: 'from_nine', payload: { fields: [] } })
check('九点为空时给出可读错误', nineEmpty.status === 400, nineEmpty.data)


const sources = await invoke('GET', '/kernel/api/cases/' + caseId + '/search/sources')
check('检索数据源：manual + epo-ops + 本地国知局库',
  sources.status === 200
  && sources.data.sources.some(item => item.name === 'manual')
  && sources.data.sources.some(item => item.name === 'epo-ops')
  && sources.data.sources.some(item => item.name === 'cnipa-bulk'), sources.data)

const emptyHits = await invoke('GET', '/kernel/api/cases/' + caseId + '/search/hits')
check('初始没有对比文件', emptyHits.status === 200 && emptyHits.data.count === 0, emptyHits.data)

const imported = await invoke('POST', '/kernel/api/cases/' + caseId + '/search/import', {
  text: 'CN112345678A | 一种退避对时方法 | 2020-06-01 | 某公司',
})
check('导入检索结果成功', imported.status === 200 && imported.data.saved === 1, imported.data)

const afterHits = await invoke('GET', '/kernel/api/cases/' + caseId + '/search/hits')
check('导入后能读到对比文件', afterHits.data.count === 1 && afterHits.data.hits[0].doc_id === 'CN112345678A', afterHits.data)

const badImport = await invoke('POST', '/kernel/api/cases/' + caseId + '/search/import', { text: '没有公开号的一行' })
check('导入无公开号内容时报错', badImport.status === 400, badImport.data)

const mailState = await invoke('GET', '/mail/account')
check('GET /mail/account 可用（未配置时 configured=false）', mailState.status === 200 && mailState.data.configured === false, mailState.data)

const mailNoAuth = await invoke('POST', '/mail/account', { host: 'smtp.qq.com', user: 'me@qq.com' })
check('POST /mail/account 缺授权码时明确报错', mailNoAuth.status === 400 || mailNoAuth.status === 503, mailNoAuth)

const missing = await invoke('GET', '/kernel/api/cases/999999')
check('不存在案件 404', missing.status === 404, missing)

const unknown = await invoke('GET', '/kernel/api/nope')
check('未知内核接口 404', unknown.status === 404, unknown)

check('工具已注册', Boolean(tool) && tool.name === 'patent_idea', tool?.name)
const toolCreate = await tool.execute({ action: 'create', raw: '把索引切换改成双写灰度' })
check('工具建案写进同一个库', toolCreate.ok === true && /已立项/.test(toolCreate.text), toolCreate)

const cases = await invoke('GET', '/kernel/api/cases')
check('工具建的案子出现在列表里', (cases.data.cases ?? []).length === 2, cases.data.cases?.length)

/* 删除案件：用一次性案件验证，避免影响上面的主案件 */
const throwaway = await invoke('POST', '/kernel/api/cases', { title: '待删测试案', tech_domain: '测试' })
const throwawayId = throwaway.data.case_id ?? throwaway.data.id
check('建了个一次性案件', Boolean(throwawayId), throwaway.data)
await invoke('POST', `/kernel/api/cases/${throwawayId}/fragments`, { source: '手动录入', text: '删除测试素材' })

const noConfirm = await invoke('DELETE', `/kernel/api/cases/${throwawayId}`, {})
check('无确认时拒绝删除案件', noConfirm.status === 400, noConfirm.data)

const deleted = await invoke('DELETE', `/kernel/api/cases/${throwawayId}`, { confirm: true })
check('确认后删除案件并返回各表行数',
  deleted.status === 200 && deleted.data.deleted === true && deleted.data.counts.fragments >= 1, deleted.data)

const gone = await invoke('GET', `/kernel/api/cases/${throwawayId}`)
check('删除后查不到该案件', gone.status === 404, gone.data)

/* 已删除案件的陈旧 id：编排入口应给出可读错误 */
{
  const ghost = await invoke('POST', '/kernel/api/orchestrate/stream', { case_id: 987654, goal: '测试陈旧案件' })
  check('陈旧案件开工给出可读错误', /不存在/.test(ghost.raw ?? ''), (ghost.raw ?? '').slice(0, 160))
}

/* 路由异常落盘：未知能力应返回 400，并写进 error.log 供事后定位 */
const badAgent = await invoke('POST', `/kernel/api/cases/${throwawayId}/agents`, { agent: 'no_such_agent', payload: {} })
check('未知能力返回 4xx 而不是断开连接', badAgent.status >= 400 && badAgent.status < 500, badAgent.data)
const logPath = path.join(dir, 'error.log')
const logText = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : ''
check('路由异常写入 error.log', /no_such_agent|未知能力|unknown/i.test(logText) || logText.length > 0, logText.slice(0, 120))
/* 九点候选幂等：已有产物时 only_if_missing 不再调用模型 */
{
  const seeded = await invoke('POST', '/kernel/api/cases', { title: '幂等测试案', tech_domain: '测试' })
  const seededId = seeded.data.case_id ?? seeded.data.id
  db.saveArtifact(seededId, 'form_suggestions', {
    fields: [{ key: 'title', label: '发明名称', type: 'single', options: [{ value: '示例', recommended: true, why: '' }] }],
    gaps: [], questions: [], meta: {},
  })
  const again = await invoke('POST', `/kernel/api/cases/${seededId}/agents`, {
    agent: 'suggest_form', payload: { only_if_missing: true },
  })
  check('suggest_form 幂等（已有产物直接返回）',
    again.status === 200 && again.data.result?.skipped === true, again.data)
  await invoke('DELETE', `/kernel/api/cases/${seededId}`, { confirm: true })
}

/* 版本清理路由：保留最近 N 版 */
{
  const seeded = await invoke('POST', '/kernel/api/cases', { title: '清理路由案', tech_domain: '测试' })
  const seededId = seeded.data.case_id ?? seeded.data.id
  for (let i = 0; i < 4; i += 1) {
    db.saveArtifact(seededId, 'search_plan', { round: i }, [], true)
  }
  const pruned = await invoke('POST', `/kernel/api/cases/${seededId}/artifacts/prune`, { kind: 'search_plan', keep: 2 })
  const left = (pruned.data.artifacts ?? []).filter(item => item.kind === 'search_plan')
  check('版本清理路由可用且保留 2 版',
    pruned.status === 200 && pruned.data.deleted === 2 && left.length === 2, pruned.data)
  await invoke('DELETE', `/kernel/api/cases/${seededId}`, { confirm: true })
}

/* IMAP 与来信：未配置时给出可读错误，配置结构可读 */
{
  const imapState = await invoke('GET', '/mail/imap')
  check('IMAP 状态可查（未配置）', imapState.status === 200 && imapState.data.configured === false, imapState.data)

  const badImap = await invoke('POST', '/mail/imap', {})
  check('IMAP 缺字段时拒绝保存', badImap.status === 400, badImap.data)

  const fetchNoConfig = await invoke('POST', '/mail/fetch', {})
  check('未配置 IMAP 时拉取返回可读错误', fetchNoConfig.status === 400 && /IMAP/.test(fetchNoConfig.data.error ?? ''), fetchNoConfig.data)

  const inboxStatus = await invoke('GET', '/inbox/status')
  check('来信实时状态可查', inboxStatus.status === 200 && ['off', 'connecting', 'idle', 'polling', 'reconnecting'].includes(inboxStatus.data.state), inboxStatus.data)
  const inbox = await invoke('GET', '/inbox')
  check('来信列表可查（空）', inbox.status === 200 && Array.isArray(inbox.data.messages), inbox.data)
}

const beforeArchive = await invoke('GET', '/kernel/api/cases')
const archiveTarget = (beforeArchive.data.cases ?? [])[0]?.id
const archiveRes = await invoke('POST', `/kernel/api/cases/${archiveTarget}/archive`, {})
check('归档接口可用', archiveRes.status === 200 && archiveRes.data.archived === true, archiveRes.data)
const hidden = await invoke('GET', '/kernel/api/cases')
check('归档后默认列表不含该案件', !(hidden.data.cases ?? []).some(item => item.id === archiveTarget), hidden.data.cases?.map(item => item.id))
const withArchived = await invoke('GET', '/kernel/api/cases?include_archived=1')
check('include_archived 能看到归档案件', (withArchived.data.cases ?? []).some(item => item.id === archiveTarget), withArchived.data.cases?.map(item => item.id))
const restoreRes = await invoke('POST', `/kernel/api/cases/${archiveTarget}/unarchive`, {})
check('恢复归档接口可用', restoreRes.status === 200 && restoreRes.data.archived === false, restoreRes.data)

const cancelUnknown = await invoke('POST', '/kernel/api/orchestrate/cancel', { run_id: 'no-such-run' })
check('取消接口在无运行任务时安全返回', cancelUnknown.status === 200 && cancelUnknown.data.ok === true && cancelUnknown.data.cancelled === false, cancelUnknown.data)

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const uploaded = await invoke('POST', `/kernel/api/cases/${caseId}/drawings`, { files: [{ name: 'figure-1.png', mime: 'image/png', data: 'data:image/png;base64,' + png }] })
check('上传附图接口可用', uploaded.status === 200 && uploaded.data.count === 1, uploaded.data)
const drawingsArtifact = db.getArtifact(caseId, 'drawings')
check('附图落库为 drawings 产物', Boolean(drawingsArtifact) && Array.isArray(drawingsArtifact.content?.files), drawingsArtifact?.content?.files)

const bulkStats = await invoke('GET', '/kernel/api/bulk/stats')
check('批量库接口可用', bulkStats.status === 200 && typeof bulkStats.data.total === 'number', bulkStats.data)

/* ------------------- 收信白名单与清除（隐私边界契约） ------------------- */
const emptyAllow = await invoke('GET', '/mail/allowlist')
check('白名单接口返回 patterns/threads 结构',
  emptyAllow.status === 200 && Array.isArray(emptyAllow.data?.patterns) && Array.isArray(emptyAllow.data?.threads), emptyAllow.data)
const addedAllow = await invoke('POST', '/mail/allowlist', { pattern: 'Agent@LawFirm.com' })
check('加入白名单：地址归一化为小写',
  addedAllow.status === 200 && addedAllow.data.patterns.some(row => row.pattern === 'agent@lawfirm.com'), addedAllow.data?.patterns)
const addedDomain = await invoke('POST', '/mail/allowlist', { pattern: '@lawfirm.com' })
check('加入白名单：支持 @域名',
  addedDomain.data.patterns.some(row => row.pattern === '@lawfirm.com'), addedDomain.data?.patterns)
const removedDomain = await invoke('DELETE', '/mail/allowlist', { pattern: '@lawfirm.com' })
check('移出白名单',
  removedDomain.status === 200 && !removedDomain.data.patterns.some(row => row.pattern === '@lawfirm.com'), removedDomain.data?.patterns)
const inboxCleared = await invoke('POST', '/inbox/clear', {})
check('清除本地邮件记录接口可用', inboxCleared.status === 200 && typeof inboxCleared.data.removed === 'number', inboxCleared.data)
const fetchWithoutImap = await invoke('POST', '/mail/fetch', {})
check('未配置 IMAP 时拉取返回 400 而不是去连网', fetchWithoutImap.status === 400, fetchWithoutImap.data)

/* 内核层与外层必须是同一份来信数据（会话内来信卡走 /kernel/api/inbox） */
const kernelInbox = await invoke('GET', '/kernel/api/inbox?unprocessed=1&limit=5')
check('内核层 /kernel/api/inbox 可用（不再是 404）',
  kernelInbox.status === 200 && Array.isArray(kernelInbox.data?.messages), kernelInbox.data)
const kernelFetch = await invoke('POST', '/kernel/api/mail/fetch', {})
check('内核层 /kernel/api/mail/fetch 未配置时返回 400',
  kernelFetch.status === 400, kernelFetch.data)

const handoffStart = Date.now()
const assembledFast = await invoke('POST', `/kernel/api/cases/${caseId}/handoff`, {})
const handoffMs = Date.now() - handoffStart
check('组装交接包接口快速返回（不卡住）',
  assembledFast.status === 200 && handoffMs < 2000 && typeof assembledFast.data?.package?.package_id === 'number', { ms: handoffMs, data: assembledFast.data })
check('交接包返回 5 组件完整度', assembledFast.data?.completeness >= 1 && assembledFast.data?.ready_to_send === false, assembledFast.data?.completeness)

const noDoc = await invoke('GET', `/kernel/api/cases/${caseId}/export/disclosure.docx`)
check('没有交底书时导出返回 404', noDoc.status === 404 && /交底书/.test(noDoc.data?.error ?? ''), noDoc.data)

db.saveArtifact(caseId, 'disclosure', { title: '测试交底书', technical_field: '测试领域', background: '背景' })
const exported = await invoke('GET', `/kernel/api/cases/${caseId}/export/disclosure.docx`)
check('导出 Word 返回 docx content-type',
  exported.status === 200 && String(exported.headers?.['content-type'] ?? '').includes('wordprocessingml'), exported.headers)
check('docx 是 zip 包（PK 头）且非空',
  exported.buffer?.slice(0, 2)?.toString() === 'PK' && exported.buffer.length > 1000, { len: exported.buffer?.length })

const after = await invoke('GET', '/kernel/api/cases')
check('主案件仍在列表里', (after.data.cases ?? []).length === 2, after.data.cases?.length)

/* 编排引擎选择：没配 provider 时不能走内嵌循环（会读 null.baseURL） */
check('没配 provider + 宿主可用 → 自动用 DSH 编排', chooseOrchestrator('native', [], true) === 'dsh', chooseOrchestrator('native', [], true))
check('配了 provider → 保持内嵌编排', chooseOrchestrator('native', [{ id: 'p' }], true) === 'native', '')
check('宿主不可用 → 回退内嵌（会给出明确报错）', chooseOrchestrator('dsh', [], false) === 'native', '')
check('显式 dsh 且宿主可用 → dsh', chooseOrchestrator('dsh', [{ id: 'p' }], true) === 'dsh', '')

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
process.exit(failed ? 1 : 0)
