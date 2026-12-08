// P2 页面在 v3 皮肤下的渲染与交互检查（fixture 驱动，不联网）
import fs from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createTinyReact, treeText } from './lib/tiny-react.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const source = fs.readFileSync(root + 'plugin/client.js', 'utf8')
const tiny = createTinyReact()

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 260)}`)
}

const caseDetail = {
  id: 23,
  title: '我想让低功耗传感节点在弱网下自动对时',
  state: 'DISCLOSURE',
  created_at: '2026-11-28 10:00',
  tech_domain: '传感节点物联网',
  inventors: '张工',
  gates: {
    IDEA_CONFIRM: { decision: 'PASS', label: '立项确认', at: '2026-11-28 10:30' },
    DISCLOSURE_SIGN: { decision: 'PENDING', label: '交底书签署' },
  },
  artifacts: [
    { id: 1, kind: 'idea_assessment', version: 1, current: 1, content: { verdict: '需要补充后进入', one_line: '保护方案缺失' } },
    { id: 2, kind: 'disclosure', version: 2, current: 1, content: { title: '一种弱网对时方法', technical_field: '物联网传感与时间同步技术' } },
  ],
  fragments: [
    { id: 'FR-0001', source: '想法原文', text: '我想让低功耗传感节点在弱网下自动对时' },
  ],
  runs: [],
  disclosure_check: null,
  deadlines: [],
}

const cases = [
  { id: 23, title: '弱网对时保护', state: 'DISCLOSURE', created_at: '2026-11-28', tech_domain: '传感节点' },
  { id: 24, title: '弱网退避对时', state: 'SCREEN', created_at: '2026-11-27', tech_domain: '封装' },
]

const responses = {
  '/vault/audit': { access: [] },
  '/vault': { available: true, kinds: ['api', 'mail', 'account', 'other'], entries: [{ id: 1, label: 'SMTP', kind: 'api', purpose: '发信', created_at: '2026-11-27 10:00' }] },
  '/mail/account': { configured: true, host: 'smtp.qq.com', port: 465, secure: true, user: 'me@qq.com', default_to: 'ip@lawfirm.com' },
  '/mail/imap': { configured: true, host: 'imap.qq.com', port: 993, user: 'me@qq.com', hasSecret: true },
  '/scan-roots': { roots: [{ path: 'C:/docs', added_at: '2026-11-27' }] },
  '/ideas': { ideas: [{ id: 1, title: '重试间隔自适应', summary: '一个可选方向', status: 'PENDING', confidence: 0.7, why_relevant: '与案件相关' }], mute: { muted: false, noise_rate: 0.1, sample: 10 } },
  '/blind-spots': { blind_spots: [{ domain: '封装' }] },
  '/traceability': { nodes: [] },
  '/kernel/status': { connected: true, mode: 'native', baseURL: 'https://api.deepseek.com', health: { model: 'deepseek-chat', db: 'ok' }, meta: { states: ['IDEA'], gates: {} } },
  '/kernel/api/cases/23': caseDetail,
  '/kernel/api/cases': { cases },
  '/artifacts?kind=idea_assessment': { artifact: { version: 1, content: { prompt_version: 2, verdict: '需要补充后进入', one_line: '仅有整机概念', missing_materials: [], directions: [], questions: [] } } },
  '/artifacts?kind=form_suggestions': { artifact: { version: 1, content: { fields: [], gaps: ['prior_art: 缺检索结果'], questions: ['目标节点与链路类型是什么？'] } } },
  '/kernel/api/cases/23/handoff': { package: { id: 1, completeness: 2, sent_at: null, components: { components: { background: { label: '背景技术', ready: true }, disclosure: { label: '交底书', ready: true }, questions: { label: '代理提问', ready: false }, figures: { label: '附图', ready: false }, classification: { label: '密级', ready: false } } } } },
  '/inbox': { messages: [{ id: 1, subject: '交底书意见', from_addr: 'ip@lawfirm.com', received_at: '2026-11-29 10:00', processed: 0 }] },
}
const calls = []
const fetchStub = async url => {
  calls.push(String(url))
  const key = Object.keys(responses)
    .filter(item => String(url).includes(item))
    .sort((a, b) => b.length - a.length)[0]
  const body = key ? responses[key] : {}
  return { ok: true, status: 200, async text() { return JSON.stringify(body) } }
}

let mod = null
const sandbox = {
  window: { __PA_TEST__: true, __ModuleLoader__: { load: m => { mod = m } } },
  console,
  fetch: fetchStub,
  setTimeout,
  clearTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  queueMicrotask,
  navigator: { clipboard: { writeText: async () => {} } },
  confirm: () => false,
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })
mod.factory(name => { if (name === 'react') return tiny.React; throw new Error(name) })
const C = sandbox.window.__PA_COMPONENTS__
check('页面组件已导出', Boolean(C.CasePane && C.BoardPane && C.KernelPane && C.AmbientPane && C.VaultPanel && C.MailPanel && C.ImapPanel), Object.keys(C))

const noop = () => {}
const render = async (label, element, expects) => {
  try {
    let tree = tiny.mount(element)
    tree = await tiny.flushAsync()
    const text = treeText(tree)
    tiny.unmount()
    check(label + '：渲染成功', text.length > 20, text.slice(0, 120))
    for (const expect of expects) check(label + '：包含「' + expect + '」', text.includes(expect), text.slice(0, 260))
  } catch (error) {
    check(label + '：渲染成功', false, error.message)
  }
}

await render('案件台账', tiny.React.createElement(C.CasePane, {
  detail: caseDetail, busy: false, notice: '', error: '',
  onReload: noop, onAgent: noop, onGate: noop, onTransition: noop, onFragment: noop,
  onHandoffCheck: noop, onHandoffAssemble: noop, onError: noop, onNotice: noop,
}), ['概览', '交底书', '素材 1', 'Gate'])

await render('案件看板', tiny.React.createElement(C.BoardPane, {
  cases, detailById: {}, reload: noop, onOpenCase: noop,
}), ['弱网对时保护', '删除'])

await render('内核', tiny.React.createElement(C.KernelPane, {
  kernel: {
    connected: true, mode: 'native', baseURL: 'https://api.deepseek.com',
    health: { model: 'deepseek-chat', db: 'ok' },
    meta: { states: ['IDEA', 'SCREEN'], gates: { IDEA_CONFIRM: '立项确认' } },
  }, busy: false, onRestart: noop,
}), ['状态机', '重启内核'])

await render('Ambient', tiny.React.createElement(C.AmbientPane, { onOpenCase: noop }), ['扫描目录', '重试间隔自适应'])

await render('密码箱', tiny.React.createElement(C.VaultPanel, {}), ['SMTP'])

await render('发信', tiny.React.createElement(C.MailPanel, {}), ['SMTP'])

await render('收信配置', tiny.React.createElement(C.ImapPanel, {}), ['IMAP'])

await render('收件箱', tiny.React.createElement(C.MailInboxPane, { cases, onOpenCase: noop }), ['交底书意见'])

check('导出按钮统一走 downloadFile（window.open 会被 webview 拦）', source.includes('async function downloadFile(') && !source.includes("window.open(`${PREFIX}"), '')

{
  let tree = tiny.mount(tiny.React.createElement(C.SendCard, { caseId: 23, onReload: noop }))
  for (let i = 0; i < 5; i += 1) tree = await tiny.flushAsync()
  const text = treeText(tree)
  for (const expect of ['发送给代理律师', '组件 2/5', '收件人', '确认发送', '背景技术', '代理提问']) {
    check('发送卡（已组装）：包含「' + expect + '」', text.includes(expect), text.slice(0, 200))
  }
  const found = []
  const scan = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(scan); return }
    found.push(node)
    scan(node.rendered)
    const kids = node.props?.children
    if (kids !== node.rendered) scan(kids)
  }
  scan(tree)
  const head = found.find(node => String(node.props?.className ?? '') === 'pa-send-h')
  const textOf = node => {
    if (node === null || node === undefined) return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    return textOf(node.rendered ?? node.props?.children)
  }
  check('发送卡：确认发送在卡头（不用滚到底）', Boolean(head) && textOf(head).includes('确认发送'), head ? textOf(head) : '')
  tiny.unmount()
}

{
  const saved = responses['/kernel/api/cases/23/handoff']
  responses['/kernel/api/cases/23/handoff'] = { package: null }
  try {
    const tree = tiny.mount(tiny.React.createElement(C.SendCard, { caseId: 23, onReload: noop }))
    const text = treeText(tree)
    check('发送卡：没有交接包时提示并可组装', text.includes('还没有交接包') && text.includes('组装交接包'), text.slice(0, 160))
    tiny.unmount()
  } finally {
    responses['/kernel/api/cases/23/handoff'] = saved
  }
}

{
  let tree = tiny.mount(tiny.React.createElement(C.ComposerBar, { goal: '测试', setGoal: () => {}, start: () => {}, running: false }))
  tree = await tiny.flushAsync()
  const nodes = []
  const scan = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(scan); return }
    nodes.push(node)
    scan(node.rendered)
    const kids = node.props?.children
    if (kids !== node.rendered) scan(kids)
  }
  scan(tree)
  const sendBtn = nodes.find(node => node.type === 'button' && String(node.props?.className ?? '').includes('pa-composer-send'))
  check('输入条：发送键使用独立类名（不撞发送卡）', Boolean(sendBtn), 'no pa-composer-send button')
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.SendCard, { caseId: 23, onReload: noop }))
  for (let i = 0; i < 5; i += 1) tree = await tiny.flushAsync()
  const nodes = []
  const scan = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(scan); return }
    nodes.push(node)
    scan(node.rendered)
    const kids = node.props?.children
    if (kids !== node.rendered) scan(kids)
  }
  scan(tree)
  const qs = [...new Set(nodes.filter(node => node.type === 'input' && String(node.props?.className ?? '').includes('pa-send-q')).map(node => String(node.props?.placeholder ?? '')))]
  check('发送卡：可填写 3 个重点问题', qs.length === 3, qs)
  const text = treeText(tree)
  check('发送卡：缺料时说明怎么补', text.includes('检索报告（必须真报告') && text.includes('附图说明'), text.slice(0, 300))
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.SendCard, { caseId: 23, onReload: noop }))
  for (let i = 0; i < 5; i += 1) tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('发送卡：有上传附图按钮', text.includes('上传附图'), text.slice(0, 200))
  check('发送卡：可勾选不带附图发送', text.includes('不带附图，确认可以发送'), text.slice(0, 200))
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.ChatBubbles, {
    messages: [{ id: 1, role: 'user', content: '我想设计一台桌面级的贴标机' }],
    greeting: '我在。',
    thinking: tiny.React.createElement(C.RunProgress, {
      steps: [{ kind: 'tool', name: 'assess_idea', label: '立案评估', ok: null }],
      elapsed: 11, nowLabel: '思考中', cancelling: false, onCancel: noop,
    }),
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('思考卡在对话流里（用户卡下面直接跟 Agent 思考卡）',
    text.includes('我想设计一台桌面级的贴标机') && text.includes('Agent 正在编排'), text.slice(0, 200))
  tiny.unmount()
}

{
  responses['/kernel/api/bulk/stats'] = { total: 0, first: '', last: '', last_import: null }
  let tree = tiny.mount(tiny.React.createElement(C.BulkPane, { cases, selectedId: 23 }))
  for (let i = 0; i < 4; i += 1) tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('数据页：导入路径 + 检索 + 加入案件三块齐全',
    text.includes('国知局批量数据') && text.includes('导入') && text.includes('检索') && text.includes('加入案件'), text.slice(0, 160))
  tiny.unmount()
  delete responses['/kernel/api/bulk/stats']
}

const collectNodes = tree => {
  const nodes = []
  const seen = new Set()
  const walk = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (seen.has(node)) return
    seen.add(node)
    nodes.push(node)
    walk(node.rendered);
    const kids = node.props?.children;
    if (kids !== node.rendered) walk(kids)
  }
  walk(tree)
  return nodes
}
const labelOf = node => {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(labelOf).join('')
  return labelOf(node.rendered ?? node.props?.children)
}

await render('回复卡', tiny.React.createElement(C.AgentReply, {
    content: '**1. 现状**\n\n段落一：案件处于 IDEA 阶段。\n\n**2. 评估**\n\n段落二：需要补充后再进流程。\n\n- 列表项 A\n- 列表项 B\n\n**3. 候选**\n\n段落三：已生成九点候选。\n\n**4. 收尾**\n\n段落四：这句默认应该被折叠。',
    meta: '本轮完成 3 件事 · 8 个工具 · 42s',
  }), ['展开全文', 'Agent'])

{
  const text = treeText((() => {
    const tree = tiny.mount(tiny.React.createElement(C.AgentReply, {
      content: '**1. 现状**\n\n段落一\n\n**2. 评估**\n\n段落二\n\n**3. 候选**\n\n段落三\n\n**4. 收尾**\n\n段落四',
    }))
    return tree
  })())
  check('回复卡：不显示 markdown 星号', !text.includes('**'), text.slice(0, 120))
  check('回复卡：默认折叠后 3 段之后的内容', !text.includes('段落四'), text.slice(0, 200))
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.AgentReply, {
    content: '**1. 现状**\n\n段落一\n\n**2. 评估**\n\n段落二\n\n**3. 候选**\n\n段落三\n\n**4. 收尾**\n\n段落四',
  }))
  tree = await tiny.flushAsync()
  const localNodes = []
  const localSeen = new Set()
  const localWalk = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(localWalk); return }
    if (localSeen.has(node)) return
    localSeen.add(node)
    localNodes.push(node)
    localWalk(node.rendered)
    const kids = node.props?.children
    if (kids !== node.rendered) localWalk(kids)
  }
  localWalk(tree)
  const more = localNodes.find(node => node.type === 'button' && labelOf(node).includes('展开全文'))
  check('回复卡：有展开全文按钮', Boolean(more), '')
  if (more) {
    more.props.onClick()
    tree = await tiny.flushAsync()
    check('回复卡：展开后能看到最后一段', treeText(tree).includes('段落四'), treeText(tree).slice(0, 200))
  }
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.ChatBubbles, {
    messages: [{ id: 1, role: 'user', content: '我想设计一台桌面级的贴标机' }],
    greeting: '你好',
    replyMeta: null,
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  check('用户消息：显示为卡片而不是蓝气泡', text.includes('我') && text.includes('我想设计一台桌面级的贴标机'), text.slice(0, 120))
  const nodes = collectNodes(tree)
  const userMsg = nodes.find(node => String(node.props?.className ?? '').includes('pa-msg user'))
  check('用户消息：保留 pa-msg user 结构', Boolean(userMsg), '')
  const userBody = nodes.find(node => {
    const cls = String(node.props?.className ?? '')
    return cls === 'pa-msg-body'
  })
  check('用户消息：卡片有头部「我」', Boolean(userBody) && labelOf(userBody).includes('我'), labelOf(userBody ?? {}).slice(0, 80))
  tiny.unmount()
}

{
  let tree = tiny.mount(tiny.React.createElement(C.NineFormCard, {
    caseId: 23, defaultOpen: true, autoGenerate: false,
  }))
  tree = await tiny.flushAsync()
  const text = treeText(tree)
  // 缺口与追问已合并进评估卡的问题卡（勾选+填空），九点表不再重复展示
  check('九点：不再重复「缺口与追问」', !text.includes('缺口与追问'), text.slice(0, 240))
  tiny.unmount()
}

{
  check('确认并开工不再自动发起编排（回归：白屏根因）', !source.includes('正在按补充信息开工') && !source.includes('我已在立案评估里补充了信息'), 'confirmAssessment 仍会调 start()')
  // 流程改为：交底书改完后一次点击签三个门并连推两级（IDEA → SCREEN → DISCLOSURE）
  check('确认动作一次签三个门并连推两级',
    source.includes("await sign('IDEA_CONFIRM')") && source.includes("await sign('SCREEN_DECISION')")
    && source.includes("await sign('DISCLOSURE_SIGN')")
    && source.includes("transition`, { state: 'SCREEN' }") && source.includes("transition`, { state: 'DISCLOSURE' }"), '')
}

{
  let tree = tiny.mount(tiny.React.createElement(C.NineFormCard, {
    caseId: 23, defaultOpen: true, autoGenerate: false, canDraft: false,
  }))
  tree = await tiny.flushAsync()
  const nodes = collectNodes(tree)
  const draftBtn = nodes.find(node => node.type === 'button' && labelOf(node).includes('按九点生成交底书'))
  check('九点：未确认立项也能生成草稿', Boolean(draftBtn) && draftBtn.props.disabled === false, draftBtn ? draftBtn.props.disabled : 'no button')
  check('九点：生成按钮提示草稿改好后确认开工', String(draftBtn?.props?.title ?? '').includes('确认开工'), draftBtn?.props?.title)
  tiny.unmount()
}

await render('编排进度', tiny.React.createElement(C.RunProgress, {
  elapsed: 42,
  nowLabel: '拆解特征树',
  cancelling: false,
  onCancel: noop,
  steps: [
    { kind: 'tool', name: 'patent_get_case_state', label: '读取案件状态', ok: true },
    { kind: 'tool', name: 'patent_build_feature_tree', label: '拆解特征树', ok: null },
  ],
}), ['Agent 正在编排', '拆解特征树', '取消'])


/* ---------------- 交互：切换案件台账页签 ---------------- */
{
  try {
    let tree = tiny.mount(tiny.React.createElement(C.CasePane, {
      detail: caseDetail, busy: false, notice: '', error: '',
      onReload: noop, onAgent: noop, onGate: noop, onTransition: noop, onFragment: noop,
      onHandoffCheck: noop, onHandoffAssemble: noop, onError: noop, onNotice: noop,
    }))
    tree = await tiny.flushAsync()
    const nodes = collectNodes(tree)
    const tab = nodes.find(node => node.type === 'button' && labelOf(node).includes('素材'))
    check('案件台账：找到「素材」页签', Boolean(tab), '')
    if (tab) {
      tab.props.onClick()
      tree = await tiny.flushAsync()
      const text = treeText(tree)
      check('案件台账：切页签后显示素材内容', text.includes('FR-0001') || text.includes('想法原文'), text.slice(0, 220))
    }
    tiny.unmount()
  } catch (error) {
    check('案件台账：切页签不抛错', false, error.message)
  }
}

/* ---------------- 交互：收件箱默认筛选 ---------------- */
{
  let tree = tiny.mount(tiny.React.createElement(C.MailInboxPane, { cases, onOpenCase: noop }))
  tree = await tiny.flushAsync()
  const before = treeText(tree)
  check('收件箱：默认「未处理」筛选', before.includes('未处理'), before.slice(0, 160))
  tiny.unmount()
}

/* ---------------- 交互：稳定顺序、归档、新建草稿 ---------------- */
{
  try {
    let tree = tiny.mount(tiny.React.createElement(C.WorkbenchPage, {}))
    tree = await tiny.flushAsync()
    let nodes = collectNodes(tree)
    const titleNode = nodes.filter(node => String(node.props?.className ?? '').split(' ').includes('v3-title')).pop()
    check('工作台：默认显示当前案件', labelOf(titleNode).includes('传感节点'), labelOf(titleNode))

    const agentTitle = nodes.some(node => node.props?.className === 'v3-nav-h' && labelOf(node).trim() === 'Agent')
    check('工作台：Agent 是栏目标题而不是按钮', agentTitle && !nodes.some(node => node.type === 'button' && labelOf(node) === 'Agent'), '')
    check('工作台：Agent 标题不再带图标块（与案件/系统同一套样式）',
      !nodes.some(node => String(node.props?.className ?? '').includes('v3-nav-agent')), '')
    const crumb = nodes.find(node => node.props?.className === 'v3-crumb')
    check('顶部栏：案件编号做眉标（CASE · 年份）',
      /CASE/i.test(labelOf(crumb)) && /\d/.test(labelOf(crumb)), labelOf(crumb))
    const markFile = fs.readFileSync(root + 'plugin/client/assets/header-mark.svg', 'utf8')
    const headerMarkOf = list => list.find(node => node.type === 'img' && node.props?.className === 'v3-mark')
    const decodeMark = node => {
      const src = String(node?.props?.src ?? '')
      if (!src.startsWith('data:image/svg+xml')) return ''
      return decodeURIComponent(src.slice(src.indexOf(',') + 1))
    }
    const headerMark = headerMarkOf(nodes)
    check('顶部栏：徽标是叠印交底 SVG，不是机器人头像',
      decodeMark(headerMark) === markFile && !String(headerMark?.props?.src ?? '').startsWith('data:image/png'),
      String(headerMark?.props?.src ?? '').slice(0, 64))
    const stageChip = nodes.find(node => node.props?.className === 'v3-chip-now')
    check('顶部栏：阶段信息下沉为进度条上的胶囊', labelOf(stageChip).includes('/ 6'), labelOf(stageChip))
    check('顶部栏：不再有独立的阶段文本行',
      !nodes.some(node => String(node.props?.className ?? '').includes('v3-step')), '')

    const uniqueBy = (items, keyOf) => {
      const seen = new Set()
      return items.filter(item => {
        const key = keyOf(item)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }
    const rowOrder = () => uniqueBy(collectNodes(tree)
      .filter(node => String(node.props?.className ?? '').includes('v3-case-row'))
      .map(labelOf), text => text)
    const firstOrder = rowOrder()
    check('工作台：案件卡按固定顺序排列', firstOrder.length >= 2 && firstOrder[0].includes('#23') && firstOrder[1].includes('#24'), firstOrder)

    const rowNodes = collectNodes(tree).filter(node => node.type === 'button' && String(node.props?.className ?? '').includes('v3-case-row'))
    const secondRow = rowNodes.find(node => String(node.props?.className ?? '').includes('v3-case-row') && labelOf(node).includes('#24'))
    check('工作台：找到 #24 案件卡', Boolean(secondRow), rowNodes.map(labelOf))
    if (secondRow) {
      secondRow.props.onClick()
      tree = await tiny.flushAsync()
      const afterOrder = rowOrder()
      check('工作台：点选后案件顺序不变', JSON.stringify(afterOrder) === JSON.stringify(firstOrder), { firstOrder, afterOrder })
      const selected = collectNodes(tree).find(node => node.type === 'button' && String(node.props?.className ?? '').includes('v3-case-row') && String(node.props?.className ?? '').includes(' on'))
      check('工作台：选中的是 #24', selected && labelOf(selected).includes('#24'), selected ? labelOf(selected) : '')
      const text = treeText(tree)
      check('工作台：点案件卡进入该案件的 Agent 会话', text.includes('继续和 Agent 说') || text.includes('我就开工'), text.slice(0, 160))
      const avatars = collectNodes(tree).filter(node => node.type === 'img' && String(node.props?.className ?? '').split(' ').includes('pa-msg-avatar'))
      check('对话头像仍是机器人 PNG',
        avatars.length > 0 && avatars.every(node => String(node.props?.src ?? '').startsWith('data:image/png;base64,')),
        avatars.map(node => String(node.props?.src ?? '').slice(0, 32)))
      const painted = collectNodes(tree).filter(node => String(node.props?.style?.backgroundImage ?? '').includes('data:image'))
      check('机器小人绘制仍用机器人 PNG',
        painted.length > 0 && painted.every(node => String(node.props.style.backgroundImage).includes('data:image/png;base64,')),
        painted.map(node => String(node.props.style.backgroundImage).slice(0, 48)))
    }

    const archiveButtons = uniqueBy(collectNodes(tree)
      .filter(node => node.type === 'button' && String(node.props?.className ?? '').includes('v3-case-archive')), node => String(node.props?.['aria-label'] ?? labelOf(node)))
    check('工作台：每个案件卡都有归档按钮', archiveButtons.length === 2, archiveButtons.length)
    const archiveTitle = String(archiveButtons[0]?.props?.title ?? '')
    check('工作台：归档按钮提示不是删除且可在看板恢复', archiveTitle.includes('不是删除') && archiveTitle.includes('案件看板'), archiveTitle)

    const newBtn = collectNodes(tree).find(node => node.type === 'button' && labelOf(node).includes('新想法'))
    check('工作台：左卡有「新想法」入口', Boolean(newBtn), '')
    if (newBtn) {
      newBtn.props.onClick()
      tree = await tiny.flushAsync()
      const draftOrder = rowOrder()
      check('工作台：新想法后案件顺序仍不变（含草稿行）', JSON.stringify(draftOrder.slice(1)) === JSON.stringify(firstOrder), { draftOrder, firstOrder })
      const draftRow = collectNodes(tree).find(node => String(node.props?.className ?? '').includes('v3-case-draft'))
      check('工作台：新对话占位在第一行', draftOrder[0].includes('新对话'), draftOrder)
      check('工作台：新对话占位不是按钮', draftRow?.type === 'div', draftRow?.type)
      check('工作台：草稿态不高亮任何案件卡', !collectNodes(tree).some(node => {
        const cls = String(node.props?.className ?? '')
        return cls.includes('v3-case-row') && cls.includes(' on') && !cls.includes('v3-case-draft')
      }), '')
      const nextTitle = collectNodes(tree).filter(node => String(node.props?.className ?? '').split(' ').includes('v3-title')).pop()
      check('工作台：点「新想法」后标题为「新想法」', labelOf(nextTitle).includes('新想法'), labelOf(nextTitle))
      const stepNode = collectNodes(tree).find(node => node.props?.className === 'v3-chip-now')
      check('工作台：新想法回到第 1 步', labelOf(stepNode).includes('第 1'), labelOf(stepNode))
      const draftNodes = collectNodes(tree)
      const draftCrumb = draftNodes.find(node => node.props?.className === 'v3-crumb')
      const draftMark = headerMarkOf(draftNodes)
      check('新想法顶栏：眉标是 CASE · NEW，左侧仍是叠印交底',
        labelOf(draftCrumb) === 'CASE · NEW' && decodeMark(draftMark) === markFile,
        { crumb: labelOf(draftCrumb), src: String(draftMark?.props?.src ?? '').slice(0, 48) })
    }
    tiny.unmount()
  } catch (error) {
    check('工作台：交互不抛错', false, error.message)
  }
}


/* 状态推进按钮：只能点当前状态的合法下一步 */
{
  try {
    const tree = tiny.mount(tiny.React.createElement(C.CasePane, {
      detail: { ...caseDetail, state: 'IDEA', next_states: ['SCREEN'] },
      busy: false, notice: '', error: '',
      onReload: noop, onAgent: noop, onGate: noop, onTransition: noop, onFragment: noop,
      onHandoffCheck: noop, onHandoffAssemble: noop, onError: noop, onNotice: noop,
    }))
    const buttons = collectNodes(tree).filter(node => node.type === 'button')
    const byLabel = label => buttons.find(node => String(labelOf(node)).trim() === label)
    check('状态推进：IDEA 合法目标 SCREEN 可点', byLabel('SCREEN')?.props?.disabled === false, byLabel('SCREEN')?.props)
    check('状态推进：越级目标 AGENCY 被禁用', byLabel('AGENCY')?.props?.disabled === true, byLabel('AGENCY')?.props)
    check('状态推进：越级目标 EXAM 被禁用', byLabel('EXAM')?.props?.disabled === true, byLabel('EXAM')?.props)
    check('状态推进：越级目标给了解释', String(byLabel('AGENCY')?.props?.title ?? '').includes('不能从 IDEA'), byLabel('AGENCY')?.props?.title)
  } catch (error) {
    check('状态推进按钮渲染不抛错', false, error.message)
  }
  tiny.unmount()
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
