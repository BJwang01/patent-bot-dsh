const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
let c = fs.readFileSync(p, 'utf8')

/* 1) 先算好当前环节与"已过环节"摘要 */
const stateAnchor = "      const fromLine = nowLabel"
if (!c.includes('const flowStage =')) {
  const block = `      const flowStage = computeStage(stageDetail)
      const flowCards = []
`
  // 放在 assessmentCard 定义之前
  const anchor = '      const assessmentCard ='
  if (!c.includes(anchor)) { console.log('MISS assessmentCard anchor'); process.exit(1) }
  c = c.replace(anchor, block + anchor)
}

/* 2) 用"只渲染当前环节"的卡片列表替换原来的一次性全渲染 */
const old = `              h('div', { className: 'pa-flow' },
                h('div', { className: 'pa-flow-h' },
                  h('span', { className: 'pa-flow-dot' }),
                  h('span', { className: 'pa-flow-title' }, 'Agent 处理流'),
                  h('span', { className: 'pa-flow-step' }, \`第 \${computeStage(stageDetail).index + 1} 步 / \${computeStage(stageDetail).total}\`)),
                h(InboxCard, { caseId: activeCaseId, onReload: refreshCase }),
                assessmentCard,
                h(DocumentCard, {
                  caseId: activeCaseId,
                  canSign: !computeStage(stageDetail) || computeStage(stageDetail).key === 'DRAFT',
                  onReload: refreshCase,
                }),
                h(SendCard, {
                  caseId: activeCaseId,
                  onReload: refreshCase,
                }),
                revisionCard,
                landingCard)) : null),`

const next = `              h('div', { className: 'pa-flow' },
                h('div', { className: 'pa-flow-h' },
                  h('span', { className: 'pa-flow-dot' }),
                  h('span', { className: 'pa-flow-title' }, 'Agent 处理流'),
                  h('span', { className: 'pa-flow-step' }, \`第 \${flowStage.index + 1} 步 / \${flowStage.total}\`)),
                flowCards.length ? flowCards : null)) : null),`

if (!c.includes(old)) {
  console.log('MISS flow block')
  process.exit(1)
}
c = c.replace(old, next)

/* 3) 组装：只渲染当前环节需要的信息；已完成环节压成一行摘要 */
const builder = `
/* 按环节只出当前卡片：用户走到哪一步，就只看到哪一步需要的东西 */
{
  const stageKey = flowStage.key
  const history = []
  if (stageKey === 'FORM' || stageKey === 'DRAFT' || stageKey === 'SEND' || stageKey === 'FEEDBACK') {
    history.push('评估完成')
  }
  if (stageKey === 'DRAFT' || stageKey === 'SEND' || stageKey === 'FEEDBACK') history.push('九点已填')
  if (stageKey === 'SEND' || stageKey === 'FEEDBACK') history.push('交底书已定稿')

  const summary = history.length
    ? h('div', { className: 'pa-flow-done' },
      h('span', { className: 'pa-flow-done-label' }, '已完成'),
      ...history.map(item => h('span', { key: item, className: 'pa-flow-done-chip' }, item)))
    : null

  const cards = []
  if (stageKey === 'IDEA' || stageKey === 'ASSESS') cards.push(assessmentCard)
  if (stageKey === 'FORM') cards.push(assessmentCard)
  if (stageKey === 'DRAFT') {
    cards.push(h(DocumentCard, { caseId: activeCaseId, canSign: true, onReload: refreshCase }))
  }
  if (stageKey === 'SEND') {
    cards.push(h(DocumentCard, { caseId: activeCaseId, canSign: false, onReload: refreshCase }))
    cards.push(h(SendCard, { caseId: activeCaseId, onReload: refreshCase }))
  }
  if (stageKey === 'FEEDBACK') {
    cards.push(h(InboxCard, { caseId: activeCaseId, onReload: refreshCase }))
    cards.push(revisionCard)
  }
  if (inboxCard) cards.unshift(inboxCard)

  flowCards.push(...[summary, ...cards.filter(Boolean)])
}
`

// 插到 assessmentCard 定义之后（保证依赖就绪）
const insertAfter = "      const assessmentCard ="
// 用更稳的锚点：错误横幅之后、ComposerBar 之前
const anchor2 = "            h(ComposerBar, {"
if (!c.includes(anchor2)) { console.log('MISS composer anchor'); process.exit(1) }
c = c.replace(anchor2, builder + '\n' + anchor2)

fs.writeFileSync(p, c, 'utf8')
console.log('gated flow:', c.includes('按环节只出当前卡片'), '| flowCards:', c.includes('flowCards.push'))
