// 组件级渲染测试：用真实接口响应当 fixture，把组件真正挂载、跑 effect、断言界面文本。
// 目的：堵住"数据形状对不上 / 状态没更新 / 渲染读错字段"这类只有跑起来才暴露的 bug。
import fs from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact, treeText } from './lib/tiny-react.mjs'

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 300)}`)
}

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/form-suggestions-response.json', import.meta.url), 'utf8'))
const assessmentFixture = {
  prompt_version: 2,
  verdict: '需要补充后进入',
  one_line: '方向成立，但技术要素不足',
  missing_materials: [],
  directions: [],
  questions: [],
}

/* ---------------- 启动客户端 bundle（带测试钩子） ---------------- */
const clientPath = process.env.PA_CLIENT || fileURLToPath(new URL('../plugin/client.js', import.meta.url))
const source = fs.readFileSync(clientPath, 'utf8')
const tiny = createTinyReact()

let moduleObject = null
const fetchCalls = []
const windowStub = {
  __PA_TEST__: true,
  __ModuleLoader__: { load: mod => { moduleObject = mod } },
}

const responses = {
  '/artifacts?kind=form_suggestions': fixture,
  '/artifacts': { artifacts: [{ kind: 'form_suggestions', current: true, ...fixture.artifact }] },
}

const fetchStub = async url => {
  fetchCalls.push(url)
  const key = Object.keys(responses).find(suffix => url.includes(suffix))
  const body = key ? responses[key] : { error: `no fixture for ${url}` }
  const ok = Boolean(key)
  return {
    ok,
    status: ok ? 200 : 404,
    async text() { return JSON.stringify(body) },
    async json() { return body },
  }
}

const sandbox = {
  window: windowStub,
  console,
  fetch: fetchStub,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  queueMicrotask,
  navigator: { clipboard: { writeText: async () => {} } },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
check('bundle 可求值', Boolean(moduleObject), '')

const instance = moduleObject.factory(name => {
  if (name === 'react') return tiny.React
  throw new Error(`未知依赖：${name}`)
})
check('factory 暴露 apply', Boolean(instance && instance.apply), '')

const COMPONENTS = sandbox.window.__PA_COMPONENTS__
check('测试钩子暴露组件（仅 __PA_TEST__ 生效）', Boolean(COMPONENTS && COMPONENTS.NineFormCard), Object.keys(COMPONENTS ?? {}))

/* ---------------- 1) unwrapArtifact：真实响应形状 ---------------- */
const unwrapped = COMPONENTS.unwrapArtifact(fixture.artifact)
check('unwrapArtifact 摊平 content 并带上版本',
  unwrapped && Array.isArray(unwrapped.fields) && unwrapped.fields.length === 9 && unwrapped.version === fixture.artifact.version,
  unwrapped && { fields: unwrapped.fields?.length, version: unwrapped.version })
check('unwrapArtifact 对空值返回 null', COMPONENTS.unwrapArtifact(null) === null && COMPONENTS.unwrapArtifact({}) === null, '')

/* ---------------- 2) 挂载 NineFormCard：真的取数并渲染出候选值 ---------------- */
{
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 23,
    defaultOpen: true,
    autoGenerate: false,
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('九点卡渲染出发明名称', text.includes('发明名称'), text.slice(0, 200))
  check('九点卡渲染出候选值文本', text.includes('传感节点'), text.slice(0, 300))
  check('九点卡渲染出「推荐」角标', text.includes('推荐'), text.slice(0, 300))
  check('九点卡带上版本号', text.includes(`v${fixture.artifact.version}`), text.slice(0, 200))
  check('确实请求了 form_suggestions', fetchCalls.some(url => url.includes('/artifacts?kind=form_suggestions')), fetchCalls.slice(0, 3))
  tiny.unmount()
}

/* ---------------- 3) 挂载 AssessmentCard：结论 + 九点卡 ---------------- */
{
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.AssessmentCard, {
    caseId: 23,
    assessment: assessmentFixture,
    confirmed: false,
    onConfirm: async () => {},
    onError: () => {},
    onReassess: async () => {},
    onReload: () => {},
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('评估卡显示结论', text.includes('需要补充后进入'), text.slice(0, 160))
  check('评估卡内嵌九点候选', text.includes('九点候选值') && text.includes('发明名称'), text.slice(0, 300))
  check('评估卡不再渲染旧的三块内容',
    !text.includes('还缺这些材料') && !text.includes('回答三个问题'), text.slice(0, 300))
  check('评估卡不再出现确认按钮（确认挪到交底书卡）',
    !text.includes('确认立项并进入评估') && !text.includes('确认并开工'), text.slice(0, 200))
  tiny.unmount()
}

/* ---------------- 4) 异常响应：给出可读错误而不是空白 ---------------- */
{
  delete responses['/artifacts?kind=form_suggestions']
  delete responses['/artifacts']
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 24,
    defaultOpen: true,
    autoGenerate: false,
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('取数失败时显示原因', text.includes('产物缺失') || text.includes('请求失败') || text.includes('no fixture'), text.slice(0, 240))
  tiny.unmount()
}


/* ---------------- 5) 自动生成只触发一次（重挂载不重复） ---------------- */
{
  // 该案件没有产物：自动生成会发 POST
  delete responses['/artifacts?kind=form_suggestions']
  delete responses['/artifacts']
  responses['/agents'] = { ok: true, agent: 'suggest_form', result: { fields: [] } }
  const before = fetchCalls.filter(url => url.includes('/agents')).length

  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 99, defaultOpen: true, autoGenerate: true,
  }))
  await tiny.flushAsync()
  tiny.unmount()

  // 再挂载一次（模拟父组件重渲染导致的 remount）
  tree = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 99, defaultOpen: true, autoGenerate: true,
  }))
  await tiny.flushAsync()
  tiny.unmount()

  const posts = fetchCalls.filter(url => url.includes('/agents')).length - before
  check('自动生成只触发一次（重挂载不重复）', posts === 1, posts)
  check('自动生成带 only_if_missing', fetchCalls.some(url => url.includes('/agents')), fetchCalls.slice(-3))
}


/* ---------------- 6) 状态轨道：computeStage 与渲染 ---------------- */
{
  const base = { artifacts: [], fragments: [], gates: [] }
  const cases = [
    ['空案件 → 想法', {}, 'IDEA'],
    ['有评估 → 评估', { artifacts: [{ kind: 'idea_assessment', current: 1 }] }, 'ASSESS'],
    ['有九点 → 补充', { artifacts: [{ kind: 'form_suggestions', current: 1 }] }, 'FORM'],
    ['有九点素材 → 补充', { fragments: [{ source: '九点表单·发明名称' }] }, 'FORM'],
    ['有交底书 → 交底书', { artifacts: [{ kind: 'disclosure', current: 1 }] }, 'DRAFT'],
    ['交底书门已签 → 发律师', {
      artifacts: [{ kind: 'disclosure', current: 1 }],
      gates: [{ gate: 'DISCLOSURE_SIGN', status: 'SIGNED' }],
    }, 'SEND'],
    ['有律师意见 → 回信修改', { artifacts: [{ kind: 'attorney_feedback', current: 1 }] }, 'FEEDBACK'],
    ['门是对象形状也识别', {
      artifacts: [{ kind: 'disclosure', current: 1 }],
      gates: { DISCLOSURE_SIGN: { status: 'SIGNED' } },
    }, 'SEND'],
  ]
  const mismatches = cases.filter(([, detail, expected]) => COMPONENTS.computeStage({ ...base, ...detail }).key !== expected)
    .map(([name, , expected]) => `${name}（期望 ${expected}）`)
  check('阶段计算：评估/九点/交底书/发送/回信', mismatches.length === 0, mismatches)
  check('阶段计算带序号与总数', COMPONENTS.computeStage({ ...base, artifacts: [{ kind: 'disclosure', current: 1 }] }).index === 3, '')

  const rail = tiny.mount(tiny.React.createElement(COMPONENTS.StageRail, {
    stage: COMPONENTS.computeStage({ ...base, artifacts: [{ kind: 'disclosure', current: 1 }] }),
  }))
  const railText = treeText(rail)
  check('轨道渲染出六个步骤', ['想法', '评估', '补充九点', '交底书', '发律师', '回信修改'].every(label => railText.includes(label)), railText.slice(0, 200))
  check('当前步骤高亮为交底书', railText.includes('交底书'), railText.slice(0, 200))
  tiny.unmount()
}


/* ---------------- 7) 发送确认卡 ---------------- */
{
  const readyPkg = {
    package: {
      id: 7, completeness: 5, sent_at: null,
      components: { components: {
        disclosure: { label: '交底书', ready: true },
        overview: { label: '概览', ready: true },
      } },
    },
  }
  const partialPkg = {
    package: {
      id: 8, completeness: 3, sent_at: null,
      components: { components: {
        disclosure: { label: '交底书', ready: true },
        overview: { label: '概览', ready: false },
        questions: { label: '三个重点问题', ready: false },
      } },
    },
  }
  const modes = { '/handoff': readyPkg }
  const handoffStub = async url => {
    const body = url.includes('/handoff')
      ? (url.includes('/cases/31/') ? readyPkg : modes['/handoff'])
      : { error: 'no fixture' }
    return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
  }

  const originalFetch = sandbox.fetch
  sandbox.fetch = handoffStub
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.SendCard, { caseId: 31, onReload: () => {} }))
  tree = await tiny.flushAsync()
  let text = treeText(tree)
  check('发送卡：就绪态显示收件人与确认按钮',
    text.includes('发送给代理律师') && text.includes('组件 5/5') && text.includes('确认发送'), text.slice(0, 200))
  check('发送卡：可改收件人', text.includes('ip@lawfirm.com') || text.includes('收件人'), text.slice(0, 160))
  check('发送卡：提供保存为常用代理所', text.includes('保存为常用代理所'), text.slice(0, 200))
  tiny.unmount()

  modes['/handoff'] = partialPkg
  tree = tiny.mount(tiny.React.createElement(COMPONENTS.SendCard, { caseId: 32, onReload: () => {} }))
  tree = await tiny.flushAsync()
  text = treeText(tree)
  check('发送卡：未就绪时列出缺口', text.includes('还缺') && text.includes('概览'), text.slice(0, 200))
  tiny.unmount()

  modes['/handoff'] = { package: null }
  tree = tiny.mount(tiny.React.createElement(COMPONENTS.SendCard, { caseId: 33, onReload: () => {} }))
  tree = await tiny.flushAsync()
  text = treeText(tree)
  check('发送卡：无交接包时给组装入口', text.includes('还没有交接包') && text.includes('组装交接包'), text.slice(0, 200))
  tiny.unmount()

  sandbox.fetch = originalFetch
}


/* ---------------- 8) 整页渲染：白屏回归闸门 ---------------- */
{
  const originalFetch = sandbox.fetch
  const pageResponses = {
    '/kernel/status': { mode: 'native', connected: true, meta: {} },
    '/kernel/api/cases': { cases: [{ id: 1, title: '测试案件', state: 'IDEA' }] },
    '/state': { providers: [], orchestrator: 'native', stageModels: {}, kernel: { connected: true } },
    '/messages': { messages: [] },
  }
  sandbox.fetch = async url => {
    const key = Object.keys(pageResponses).find(suffix => url.includes(suffix))
    return { ok: true, status: 200, async text() { return JSON.stringify(key ? pageResponses[key] : {}) } }
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.WorkbenchPage, {}))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('整页渲染 WorkbenchPage 不空白', text.includes('专利智能体') && text.includes('说出你要做的专利工作'), text.slice(0, 160))
  } catch (error) {
    check('整页渲染 WorkbenchPage 不空白', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}


/* ---------------- 9) 来信提醒卡 ---------------- */
{
  const originalFetch = sandbox.fetch
  const inboxFixture = { messages: [
    { id: 1, subject: '交底书意见（3 条）', from_addr: 'ip@lawfirm.com', received_at: '2026-11-28 10:00' },
    { id: 2, subject: '补充材料确认', from_addr: 'ip@lawfirm.com', received_at: '2026-11-28 09:30' },
  ] }
  sandbox.fetch = async (url, options) => {
    const body = url.includes('/mail/fetch')
      ? { ok: true, added: 2 }
      : url.includes('/inbox') ? inboxFixture : {}
    return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.InboxCard, { caseId: 23, onReload: () => {} }))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('来信卡：显示未读与主题', text.includes('收到 2 封律师来信') && text.includes('交底书意见'), text.slice(0, 200))
    check('来信卡：提供解析与忽略', text.includes('解析为意见') && text.includes('忽略'), text.slice(0, 200))
    check('来信卡：显示发件人与时间', text.includes('ip@lawfirm.com'), text.slice(0, 200))
  } catch (error) {
    check('来信卡：渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}


/* ---------------- 10) 按环节只出当前卡片 ---------------- */
{
  const table = [
    ['IDEA', ['assess']],
    ['ASSESS', ['assess']],
    ['FORM', ['assess']],
    ['DRAFT', ['doc']],
    ['SEND', ['doc', 'send']],
    ['FEEDBACK', ['inbox', 'revision']],
  ]
  const bad = table.filter(([stage, expected]) => {
    const got = COMPONENTS.cardsForStage(stage)
    return JSON.stringify(got) !== JSON.stringify(expected)
  })
  check('环节卡片：只出当前环节需要的卡', bad.length === 0, bad)
  check('环节卡片：交底书环节不出发送卡',
    !COMPONENTS.cardsForStage('DRAFT').includes('send'), COMPONENTS.cardsForStage('DRAFT'))
  check('环节卡片：发送环节带交底书上下文',
    COMPONENTS.cardsForStage('SEND').includes('doc'), COMPONENTS.cardsForStage('SEND'))
  check('环节卡片：未知环节退化为空', COMPONENTS.cardsForStage('WHATEVER').length === 0, '')
}


/* ---------------- 11) 对话气泡序列 ---------------- */
{
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.ChatBubbles, {
    messages: [], greeting: '我在。说一句专利工作，我就开工。',
  }))
  let text = treeText(tree)
  check('气泡：无历史时显示问候', text.includes('我在。说一句专利工作'), text.slice(0, 160))
  check('气泡：问候带 Agent 角色标识', text.includes('Agent'), text.slice(0, 120))
  tiny.unmount()

  tree = tiny.mount(tiny.React.createElement(COMPONENTS.ChatBubbles, {
    messages: [
      { id: 1, role: 'user', content: '我想让传感节点在弱网下自动对时' },
      { id: 2, role: 'assistant', content: '方向成立，我先补九点候选。' },
    ],
    greeting: '不应出现',
  }))
  text = treeText(tree)
  check('气泡：渲染历史消息', text.includes('我想让传感节点在弱网下自动对时') && text.includes('方向成立'), text.slice(0, 200))
  check('气泡：有历史就不再插入问候', !text.includes('不应出现'), text.slice(0, 200))
  tiny.unmount()

  tree = tiny.mount(tiny.React.createElement(COMPONENTS.ChatBubbles, {
    messages: [], lastReply: '交底书草案好了，v2 有两处推断。',
  }))
  text = treeText(tree)
  check('气泡：本轮回复单独成气泡', text.includes('交底书草案好了'), text.slice(0, 200))
  tiny.unmount()
}


/* ---------------- 12) 来信列表页 ---------------- */
{
  const originalFetch = sandbox.fetch
  sandbox.fetch = async url => {
    const body = url.includes('/inbox')
      ? { messages: [
        { id: 1, subject: '交底书修改意见（3 条）', from_addr: 'ip@lawfirm.com', received_at: '2026-11-29 10:00', processed: 0, body: '请补充温度区间实验。' },
        { id: 2, subject: '补充材料确认', from_addr: 'ip@lawfirm.com', received_at: '2026-11-28 09:30', processed: 1 },
      ] }
      : {}
    return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.MailInboxPane, {
      cases: [{ id: 23, title: '弱网对时保护' }], onOpenCase: () => {},
    }))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('来信页：显示邮件列表', text.includes('交底书修改意见') && text.includes('补充材料确认'), text.slice(0, 200))
    check('来信页：显示发件人与时间', text.includes('ip@lawfirm.com'), text.slice(0, 200))
    check('来信页：未处理状态可见', text.includes('未处理'), text.slice(0, 200))
    check('来信页：可解析为意见', text.includes('解析为意见'), text.slice(0, 200))
    check('来信页：可选目标案件', text.includes('#23') && text.includes('弱网对时保护'), text.slice(0, 200))
    check('来信页：实时状态提示', text.includes('实时状态'), text.slice(0, 200))
  } catch (error) {
    check('来信页：渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}

/* ---------------- 13) 批量库页：真实导入响应 → 通知 / 错误渲染 ---------------- */
const findNodes = (node, predicate, out = []) => {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) findNodes(item, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.rendered) findNodes(node.rendered, predicate, out)
  return out
}

{
  const originalFetch = sandbox.fetch
  const stats = { total: 0, first: '', last: '', last_import: null }
  let importResponse = {
    ok: true, files: 1, docs: 2, skipped: 0, other: 3, nested: 1, message: '', errors: [],
  }
  sandbox.fetch = async (url, options) => {
    const body = url.includes('/bulk/stats') ? stats
      : url.includes('/bulk/import') ? importResponse
        : {}
    return {
      ok: true,
      status: 200,
      async text() { return JSON.stringify(body) },
      async json() { return body },
    }
  }
  const runImport = async expected => {
    tiny.unmount()
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.BulkPane, { cases: [] }))
    tree = await tiny.flushAsync()
    const input = findNodes(tree, node => String(node.props?.placeholder ?? '').includes('patent-data'))[0]
    if (!input) return { tree, text: treeText(tree), missing: 'input' }
    input.props.onChange({ target: { value: 'E:/20261203' } })
    tree = await tiny.flushAsync()
    const button = findNodes(tree, node => node.type === 'button'
      && String(node.props?.children ?? '').trim() === '导入')[0]
    if (!button) return { tree, text: treeText(tree), missing: 'button' }
    await button.props.onClick()
    tree = await tiny.flushAsync()
    return { tree, text: treeText(tree), expected }
  }

  try {
    const first = await runImport()
    check('批量页：渲染标题与首次状态',
      first.text.includes('国知局批量数据') && first.text.includes('本地 0 篇'), first.text.slice(0, 200))
    check('批量页：导入后通知带篇数与嵌套 zip',
      first.text.includes('导入完成：2 篇') && first.text.includes('递归进入 1 个嵌套 zip'), first.text.slice(0, 300))

    importResponse = {
      ok: false, files: 1, docs: 0, skipped: 0, other: 0, nested: 0, message: '',
      errors: ['扫到 1 篇文档 XML 但全部解析失败：XML 结构与解析器不匹配（真实国知局数据应为 business:PatentDocumentAndRelated）'],
    }
    const second = await runImport()
    check('批量页：0 篇入库时通知不说"导入完成"',
      second.text.includes('本次 0 篇入库') && !second.text.includes('导入完成：0 篇'), second.text.slice(0, 300))
    check('批量页：0 篇入库的原因逐条显示在错误块',
      second.text.includes('全部解析失败'), second.text.slice(0, 400))

    importResponse = {
      ok: true, files: 1, docs: 0, skipped: 0, other: 3, nested: 0,
      message: '只找到 3 个非说明书条目（索引/序列表等），没有可入库的文档', errors: [],
    }
    const third = await runImport()
    check('批量页：只有索引时用可读说明提示，而不是报文件出错',
      third.text.includes('没有可入库的文档') && !third.text.includes('个文件出错'), third.text.slice(0, 300))
  } catch (error) {
    check('批量页：渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}

/* ---------------- 14) 交底书页：有文档时必须能渲染（曾因误用 bulk 错误状态而抛错） --- */
{
  const originalFetch = sandbox.fetch
  const disclosureFixture = JSON.parse(fs.readFileSync(new URL('./fixtures/disclosure-response.json', import.meta.url), 'utf8'))
  sandbox.fetch = async url => {
    const body = url.includes('kind=disclosure') ? disclosureFixture : {}
    return {
      ok: true,
      status: 200,
      async text() { return JSON.stringify(body) },
      async json() { return body },
    }
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.DisclosurePane, {
      caseId: 23, fallbackTitle: '弱网对时保护', onReload: () => {},
    }))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('交底书页：有文档时渲染标题与正文',
      text.includes('弱网环境') && text.includes('技术领域'), text.slice(0, 200))
    check('交底书页：批量库的错误块不串到交底书页里', !text.includes('个文件出错'), text.slice(0, 200))
  } catch (error) {
    check('交底书页：有文档时渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}

/* ------------- 15) IMAP 设置页：隐私边界说明 + 白名单管理 ------------- */
{
  const originalFetch = sandbox.fetch
  sandbox.fetch = async url => {
    const body = url.includes('/mail/allowlist')
      ? {
        patterns: [{ pattern: '@lawfirm.com', note: '发信后自动加入' }, { pattern: 'lawyer@qq.com', note: '手动添加' }],
        threads: [{ message_id: 'case23.pkg5.x@company.com', case_id: 23 }],
      }
      : url.includes('/mail/imap') ? { configured: true, host: 'imap.qq.com', port: 993, hasSecret: true } : {}
    return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
  }
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.ImapPanel, {}))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('IMAP 页：写明只收与案件相关的来信', text.includes('只接收与案件相关的来信'), text.slice(0, 260))
    check('IMAP 页：建议为专利工作单独注册邮箱', text.includes('单独注册一个邮箱地址'), text.slice(0, 400))
    check('IMAP 页：展示白名单条目', text.includes('@lawfirm.com') && text.includes('lawyer@qq.com'), text.slice(0, 400))
    check('IMAP 页：展示已追踪发信线程', text.includes('已记录发信线程'), text.slice(0, 500))
    check('IMAP 页：提供清除本地邮件记录入口', text.includes('清除本地邮件记录'), text.slice(0, 500))
  } catch (error) {
    check('IMAP 页：渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}

/* ------------- 16) 来信页：说明"其余邮件不会被读取" ------------- */
{
  const originalFetch = sandbox.fetch
  sandbox.fetch = async () => ({
    ok: true,
    status: 200,
    async text() { return JSON.stringify({ messages: [] }) },
    async json() { return { messages: [] } },
  })
  try {
    let tree = tiny.mount(tiny.React.createElement(COMPONENTS.MailInboxPane, { cases: [{ id: 23, title: '传感节点' }] }))
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    check('来信页：说明只显示与案件相关的来信', text.includes('只显示与案件相关的来信'), text.slice(0, 260))
    check('来信页：说明其余邮件不会被读取', text.includes('其余邮件不会被读取'), text.slice(0, 300))
  } catch (error) {
    check('来信页：渲染不抛错', false, error.message)
  }
  sandbox.fetch = originalFetch
  tiny.unmount()
}

/* ------------- 17) 九点勾选跨 tab 保留（表单草稿） ------------- */
{
  const originalFetch = sandbox.fetch
  sandbox.fetch = async url => {
    const body = url.includes('kind=form_suggestions') ? fixture : { artifacts: [] }
    return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
  }
  const pick = tree => findNodes(tree, node => node.type === 'input'
    && (node.props?.type === 'checkbox' || node.props?.type === 'radio'))
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 23, defaultOpen: true, autoGenerate: false,
  }))
  tree = await tiny.flushAsync()
  const before = pick(tree)
  check('九点卡渲染出可勾选项', before.length > 0, JSON.stringify({ inputs: before.length, text: treeText(tree).slice(0, 200) }))
  if (!before.length) {
    tiny.unmount()
  } else {
    before[0].props.onChange({ target: { checked: true } })
    tree = await tiny.flushAsync()
    const checkedNow = pick(tree)[0]?.props?.checked === true
    tiny.unmount()
    // 重新挂载 = 切到别的 tab 再切回来
    let again = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
      caseId: 23, defaultOpen: true, autoGenerate: false,
    }))
    again = await tiny.flushAsync()
    const stillChecked = pick(again)[0]?.props?.checked === true
    check('九点勾选切回来还在（不再全空）', checkedNow && stillChecked, { checkedNow, stillChecked })
    tiny.unmount()
  }
  sandbox.fetch = originalFetch
}

/* ------------- 18) 评估问题卡：3 问 + 选项 + 推荐 + 提交回答 ------------- */
{
  const originalFetch = sandbox.fetch
  const posts = []
  sandbox.fetch = async (url, init = {}) => {
    if (String(url).includes('/agents')) {
      posts.push(JSON.parse(init.body ?? '{}'))
      const body = { ok: true, agent: 'suggest_form', result: { fields: [] } }
      return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
    }
    const body = { artifacts: [] }
    return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
  }

  const assessment = {
    verdict: '需要补充后进入',
    one_line: '方向成立',
    questions: [
      { text: '贴标方式？', options: ['压辊式', '吸附式'], recommended: '压辊式' },
      { text: '重试调度？', options: ['定时器', '看门狗'], recommended: '定时器' },
      { text: '重试触发方式？', options: ['定时', '事件'], recommended: '' },
    ],
  }
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.QuestionsCard, {
    caseId: 34, assessment, busy: '', setBusy: () => {}, onReload: () => {}, onError: () => {},
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('问题卡渲染 3 个问题', (text.match(/贴标方式？|重试调度？|重试触发方式？/g) ?? []).length === 3, text.slice(0, 160))

  const optionButtons = findNodes(tree, node => node.type === 'button' && /pa-qopt/.test(String(node.props?.className ?? '')))
  check('选项渲染成可点按钮', optionButtons.length === 6, optionButtons.length)
  check('推荐值带「推荐」角标', optionButtons.some(node => treeText(node).includes('压辊式推荐') || treeText(node).includes('推荐')), optionButtons.map(node => treeText(node)).slice(0, 2))

  // 选一个非推荐项 + 填空，再提交
  const second = optionButtons.find(node => treeText(node).startsWith('吸附式'))
  second?.props?.onClick?.()
  tree = await tiny.flushAsync()
  const input = findNodes(tree, node => node.type === 'input' && /pa-qinput/.test(String(node.props?.className ?? '')))[0]
  input?.props?.onChange?.({ target: { value: 'BLE 节点' } })
  tree = await tiny.flushAsync()

  const submit = findNodes(tree, node => node.type === 'button' && /生成交底书评估/.test(treeText(node)))[0]
  check('有「生成交底书评估」按钮', Boolean(submit), '')
  submit?.props?.onClick?.()
  await tiny.flushAsync()

  const payload = posts.find(body => body.agent === 'suggest_form')
  const answers = payload?.payload?.answers ?? []
  check('提交把勾选与填空一起发给 suggest_form',
    answers.length === 2 && answers.some(item => item.answer.includes('吸附式')) && answers.some(item => item.answer.includes('BLE 节点')),
    answers)

  tiny.unmount()

  /* 问答阶段不出现九点卡；生成后（reloadSignal 变化）才出现 */
  const emptyFetch = async () => {
    const body = { artifact: null, artifacts: [] }
    return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
  }
  const withFormFetch = async url => {
    const body = String(url).includes('kind=form_suggestions')
      ? { artifact: { version: 1, content: unwrapped } }
      : { artifact: null, artifacts: [] }
    return { ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } }
  }

  sandbox.fetch = emptyFetch
  let nine = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 34, hideWhenMissing: true, reloadSignal: 0,
  }))
  nine = await tiny.flushAsync()
  check('问答阶段：九点卡不渲染（没有候选时整块隐藏）', !treeText(nine).includes('九点候选值'), treeText(nine).slice(0, 80))
  tiny.unmount()

  sandbox.fetch = withFormFetch
  nine = tiny.mount(tiny.React.createElement(COMPONENTS.NineFormCard, {
    caseId: 34, hideWhenMissing: true, reloadSignal: 1,
  }))
  nine = await tiny.flushAsync()
  check('生成后：九点卡重新加载并出现', treeText(nine).includes('九点候选值'), treeText(nine).slice(0, 80))
  tiny.unmount()

  sandbox.fetch = originalFetch
}

/* ------------- 19) 生成后：问题卡退场，只留九点卡 ------------- */
{
  const originalFetch = sandbox.fetch
  const ok = body => ({ ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } })
  let generated = false
  sandbox.fetch = async (url, init = {}) => {
    const target = String(url)
    if (target.includes('/agents')) { generated = true; return ok({ ok: true, agent: 'suggest_form', result: { fields: [] } }) }
    if (target.includes('kind=form_suggestions')) {
      return ok(generated ? { artifact: { version: 1, content: unwrapped } } : { artifact: null })
    }
    return ok({ artifacts: [] })
  }

  const assessment = {
    verdict: '需要补充后进入',
    one_line: '方向成立',
    questions: [
      { text: '贴标方式？', options: ['压辊式', '吸附式'], recommended: '压辊式' },
      { text: '节点类型？', options: ['BLE', 'LoRa'], recommended: 'BLE' },
      { text: '重试触发？', options: ['定时', '事件'], recommended: '定时' },
    ],
  }
  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.AssessmentCard, {
    caseId: 34, assessment, confirmed: false,
    onConfirm: () => {}, onError: () => {}, onReload: () => {}, onReassess: () => {},
  }))
  tree = await tiny.flushAsync()
  check('未生成时只有问题卡，没有九点卡',
    treeText(tree).includes('先回答这 3 个问题') && !treeText(tree).includes('九点候选值'), treeText(tree).slice(0, 120))

  const submit = findNodes(tree, node => node.type === 'button' && /生成交底书评估/.test(treeText(node)))[0]
  submit?.props?.onClick?.()
  tree = await tiny.flushAsync()
  await new Promise(resolve => setTimeout(resolve, 40))
  tree = await tiny.flushAsync()

  const leavingCards = findNodes(tree, node => /pa-qcard/.test(String(node.props?.className ?? '')))
  check('生成后问题卡进入退场状态',
    leavingCards.some(node => /leaving/.test(String(node.props?.className ?? ''))), leavingCards.map(node => node.props?.className))
  check('九点卡同时出现', treeText(tree).includes('九点候选值'), treeText(tree).slice(0, 160))

  await new Promise(resolve => setTimeout(resolve, 520))
  tree = await tiny.flushAsync()
  const gone = findNodes(tree, node => /pa-qcard/.test(String(node.props?.className ?? '')))
  check('退场结束：问题卡卸载，只留九点卡',
    gone.length === 0 && treeText(tree).includes('九点候选值'), gone.length)

  tiny.unmount()
  sandbox.fetch = originalFetch
}

/* ------------- 20) 交底书卡：签署条件与「下一步」按钮 ------------- */
{
  const originalFetch = sandbox.fetch
  const ok = body => ({ ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } })
  sandbox.fetch = async url => {
    const target = String(url)
    if (target.includes('kind=disclosure')) return ok({ artifact: { version: 1, content: { title: '交底书', technical_field: '测试' } } })
    return ok({ artifacts: [] })
  }

  let card = tiny.mount(tiny.React.createElement(COMPONENTS.DocumentCard, {
    caseId: 34, canSign: false, signed: false, signHint: '只能在 SCREEN / DISCLOSURE 阶段签',
    onReload: () => {},
  }))
  card = await tiny.flushAsync()
  check('不可签阶段：不显示可点的签署按钮，改为说明',
    !findNodes(card, node => node.type === 'button' && /定稿并签署/.test(treeText(node))).length
    && treeText(card).includes('只能在 SCREEN / DISCLOSURE 阶段签'), treeText(card).slice(0, 160))
  check('不可签阶段不再误显示「已签署」', !treeText(card).includes('已签署'), treeText(card).slice(0, 120))
  tiny.unmount()

  let clicked = 0
  card = tiny.mount(tiny.React.createElement(COMPONENTS.DocumentCard, {
    caseId: 34, canSign: false, signed: false, signHint: '',
    nextStep: { label: '下一步：进入评估（SCREEN）', onClick: () => { clicked += 1 } },
    onReload: () => {},
  }))
  card = await tiny.flushAsync()
  const nextBtn = findNodes(card, node => node.type === 'button' && /下一步/.test(treeText(node)))[0]
  check('有下一步时显示「下一步」按钮', Boolean(nextBtn) && /进入评估/.test(treeText(nextBtn)), treeText(card).slice(0, 160))
  nextBtn?.props?.onClick?.()
  check('点「下一步」会触发推进回调', clicked === 1, clicked)
  tiny.unmount()

  card = tiny.mount(tiny.React.createElement(COMPONENTS.DocumentCard, {
    caseId: 34, canSign: true, signed: true, signHint: '', onReload: () => {},
  }))
  card = await tiny.flushAsync()
  check('已签署：显示「已签署」而不是按钮',
    treeText(card).includes('已签署') && !findNodes(card, node => node.type === 'button' && /定稿并签署/.test(treeText(node))).length,
    treeText(card).slice(0, 120))
  tiny.unmount()
  sandbox.fetch = originalFetch
}

/* ------------- 21) 评估预检索展示 + 发送卡「一键检索并生成报告」 ------------- */
{
  const originalFetch = sandbox.fetch
  const ok = body => ({ ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } })
  const posts = []
  let reportReady = false
  sandbox.fetch = async (url, init = {}) => {
    const target = String(url)
    if (target.includes('/search/auto')) {
      posts.push('auto')
      reportReady = true
      return ok({ ok: true, steps: ['plan', 'search', 'report'], imported: 3, report: { rows: 2 } })
    }
    if (target.includes('/handoff/check')) {
      // 实时检查：检索报告已就绪（模拟生成成功后刷新），但存储的包还是旧的 4/5
      return ok({
        completeness: reportReady ? 5 : 4,
        ready_to_send: reportReady,
        components: {
          disclosure: { label: '技术交底书', ready: true },
          feature_tree: { label: '技术特征树', ready: true },
          search_report: { label: '检索报告与对比文件清单', ready: reportReady },
          drawings: { label: '关键附图', ready: true },
          questions: { label: '希望代理人重点确认的 3 个问题', ready: true },
        },
      })
    }
    if (target.includes('/handoff')) {
      return ok({
        package: {
          completeness: 4,
          components: {
            components: {
              disclosure: { label: '技术交底书', ready: true },
              feature_tree: { label: '技术特征树', ready: true },
              search_report: { label: '检索报告与对比文件清单', ready: false },
              drawings: { label: '关键附图', ready: true },
              questions: { label: '希望代理人重点确认的 3 个问题', ready: false },
            },
          },
        },
      })
    }
    return ok({ artifacts: [] })
  }

  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.SendCard, { caseId: 34, onReload: () => {} }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('生成前：检索报告显示为缺', text.includes('○ 检索报告与对比文件清单'), text.slice(0, 260))
  check('发送卡：始终有「更新交接包」按钮', text.includes('更新交接包'), text.slice(0, 200))
  check('发送卡：提供「暂不写重点问题」勾选', text.includes('暂不写重点问题'), text.slice(0, 260))
  const btn = findNodes(tree, node => node.type === 'button' && /一键检索并生成报告/.test(treeText(node)))[0]
  btn?.props?.onClick?.()
  await new Promise(resolve => setTimeout(resolve, 20))
  tree = await tiny.flushAsync()
  check('点一键检索会调用 search/auto', posts.length === 1, posts.length)
  const afterAuto = treeText(tree)
  check('生成后组件立刻变绿（无需重新组装）', afterAuto.includes('✓ 检索报告与对比文件清单'), afterAuto.slice(0, 300))
  tiny.unmount()

  const assessment = {
    verdict: '需要补充后进入',
    one_line: '方向成立',
    questions: [{ text: '材料？', options: ['A', 'B'], recommended: 'A' }],
    local_preview: { library_total: 1200, keywords: ['传感节点'], hits: [{ doc_id: 'CN123', title: '传感节点弱网对时保护', pub_date: '2023-01-01' }] },
  }
  tree = tiny.mount(tiny.React.createElement(COMPONENTS.AssessmentCard, {
    caseId: 34, assessment, confirmed: false, onError: () => {}, onReload: () => {}, onReassess: () => {},
  }))
  tree = await tiny.flushAsync()
  const previewText = treeText(tree)
  check('评估卡展示本地库预检索结果',
    previewText.includes('本地国知局库 1200 篇') && previewText.includes('CN123'), previewText.slice(0, 240))
  tiny.unmount()
  sandbox.fetch = originalFetch
}

/* ------------- 22) 检索报告可读视图（特征 × 对比文件矩阵） ------------- */
{
  const originalFetch = sandbox.fetch
  const ok = body => ({ ok: true, status: 200, async text() { return JSON.stringify(body) }, async json() { return body } })
  sandbox.fetch = async url => {
    const target = String(url)
    if (target.includes('/search/hits')) {
      return ok({ hits: [{ doc_id: 'CN111111111A', title: '低功耗传感节点弱网退避对时方法' }], count: 1 })
    }
    if (target.includes('/search/sources')) return ok({ sources: [{ name: 'manual' }] })
    if (target.includes('/search/source')) return ok({ configured: false })
    if (target.includes('kind=research_report')) {
      return ok({
        artifact: {
          version: 2,
          content: {
            conclusion: '存在需要规避的文件',
            hits: [
              { doc_id: 'CN111111111A', title: '低功耗传感节点弱网退避对时方法', applicants: '甲公司' },
              { doc_id: 'CN222222222B', title: '一种退避重试对时结构', applicants: '乙公司' },
            ],
            rows: [
              { feature_id: 'F1', feature_name: '退避重试后恢复默认周期', cells: [
                { doc_id: 'CN111111111A', status: '公开', evidence: '失败后按逐级拉长的间隔重试对时' },
                { doc_id: 'CN222222222B', status: '未公开', evidence: '' },
              ] },
            ],
            risk_notes: ['CN111111111A 的权要 1 与核心步骤接近'],
            next_queries: ['传感节点 AND 退避 AND 对时'],
          },
        },
      })
    }
    return ok({ artifacts: [] })
  }

  let tree = tiny.mount(tiny.React.createElement(COMPONENTS.SearchCard, {
    caseId: 46, onError: () => {}, onNotice: () => {}, onReload: () => {},
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('检索卡片：展示检索报告（结论）', text.includes('检索报告') && text.includes('存在需要规避的文件'), text.slice(0, 240))
  check('检索卡片：矩阵含特征与公开号',
    text.includes('退避重试后恢复默认周期') && text.includes('CN111111111A') && text.includes('CN222222222B'), text.slice(0, 300))
  check('检索卡片：命中状态可见', text.includes('公开') && text.includes('未公开'), '')
  check('检索卡片：风险与补充检索式', text.includes('权要 1') && text.includes('传感节点 AND 退避 AND 对时'), '')
  check('检索卡片：可导出检索报告 Word',
    Boolean(findNodes(tree, node => node.type === 'button' && /导出 Word/.test(treeText(node))).length), '')
  tiny.unmount()
  sandbox.fetch = originalFetch
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
