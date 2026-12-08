const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
const raw = fs.readFileSync(p, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(/\r?\n/)
const find = (pred, from = 0) => { for (let i = from; i < lines.length; i += 1) if (pred(lines[i])) return i; return -1 }

/* 1) 新状态 draft */
const sel = find(line => line.includes('const [selectedId, setSelectedId] = useState(null)'))
if (sel < 0) { console.log('MISS selectedId'); process.exit(1) }
lines.splice(sel + 1, 0, '      const [draft, setDraft] = useState(false)')

/* 2) 头部：草稿态显示「新想法」 */
const head = find(line => line.includes('const headTitle = (detail && detail.title)'))
if (head < 0) { console.log('MISS headTitle'); process.exit(1) }
lines[head] = '      const headTitle = draft ? \'新想法\' : ((detail && detail.title) || (currentCase && currentCase.title) || \'新想法\')'
const headSub = find(line => line.includes('const headSub = selectedId') || line.includes("? 'CASE No. ' + String(selectedId)"), head)
if (headSub >= 0) {
  lines[headSub] = '      const headSub = draft || !selectedId'
  lines[headSub + 1] = "        ? 'CASE No. NEW'"
  lines[headSub + 2] = "        : 'CASE No. ' + String(selectedId).padStart(2, '0') + ' / ' + new Date().getFullYear()"
}

/* 3) 新想法按钮：进入草稿态 */
const newBtn = find(line => line.includes("onClick: () => { setSelectedId(null); setView('home') }"))
if (newBtn < 0) { console.log('MISS new btn'); process.exit(1) }
lines[newBtn] = "    onClick: () => { setDraft(true); setView('home') },"

/* 4) 当前案件卡：草稿时渲染「新对话」+ 案件卡（都不移动） */
const pinLine = find(line => line.trim() === 'pinnedCase')
const pinEnd = pinLine >= 0 ? find(line => line.trim() === ': null,' && line.includes('null,'), pinLine) : -1
if (pinLine < 0 || pinEnd < 0) { console.log('MISS pin block', pinLine, pinEnd); process.exit(1) }
const pad = lines[pinLine].match(/^\s*/)[0]
const block = [
  `${pad}draft`,
  `${pad}  ? h('div', { className: 'v3-case-row on v3-case-pin v3-case-draft' },`,
  `${pad}    h('span', { className: 'v3-case-no' }, '\\u2014'),`,
  `${pad}    h('span', { className: 'v3-case-t' }, '新对话 \\u00b7 说一句开始'))`,
  `${pad}  : null,`,
  `${pad}pinnedCase`,
  `${pad}  ? h('button', {`,
  `${pad}    key: 'pinned',`,
  `${pad}    className: 'v3-case-row v3-case-pin' + (!draft && view === 'home' ? ' on current' : ''),`,
  `${pad}    title: pinnedCase.title ?? '',`,
  `${pad}    'aria-current': !draft && view === 'home' ? 'true' : 'false',`,
  `${pad}    onClick: () => { setDraft(false); setView('home') },`,
  `${pad}  },`,
  `${pad}    h('span', { className: 'v3-case-no' }, '#' + pinnedCase.id),`,
  `${pad}    h('span', { className: 'v3-case-t' }, pinnedCase.title ?? '未命名案件'),`,
  `${pad}    h('span', { className: 'v3-case-dot', 'data-state': pinnedCase.state ?? 'IDEA', 'aria-hidden': 'true' }))`,
  `${pad}  : null,`,
]
lines.splice(pinLine, pinEnd - pinLine + 1, ...block)

/* 5) 列表点选：退出草稿 */
const rail = find(line => line.includes('h(CasesRail, { cases: railCases'))
if (rail < 0) { console.log('MISS rail'); process.exit(1) }
lines[rail] = lines[rail].replace("onSelect: id => { setSelectedId(id); setView('home') }", "onSelect: id => { setDraft(false); setSelectedId(id); setView('home') }")

/* 6) Agent 完成后退出草稿 */
const done = find(line => line.includes('if (payload?.case_id) setSelectedId(payload.case_id)'))
if (done >= 0) lines[done] = lines[done].replace('if (payload?.case_id)', 'setDraft(false)\n                  if (payload?.case_id)')

/* 7) LauncherPane 接收 draft 并切到新目标 */
const pane = find(line => line.includes('view === \'home\'') && line.includes('h(LauncherPane, {') === false)
const launcherProps = find(line => line.includes('? h(LauncherPane, {'))
if (launcherProps < 0) { console.log('MISS launcher'); process.exit(1) }
lines.splice(launcherProps + 1, 0, '                draft,')
const paneFn = find(line => line.includes('function LauncherPane({ cases, selectedId, onDone, onOpenCase, onNewIdea })'))
if (paneFn < 0) { console.log('MISS pane fn'); process.exit(1) }
lines[paneFn] = '    function LauncherPane({ cases, selectedId, draft, onDone, onOpenCase, onNewIdea }) {'
const selEffect = find(line => line.includes("setTarget(selectedId ? String(selectedId) : 'new')"), paneFn)
if (selEffect < 0) { console.log('MISS target effect'); process.exit(1) }
lines.splice(selEffect + 2, 0,
  '',
  '      useEffect(() => {',
  "        if (draft) setTarget('new')",
  '      }, [draft])',
)

fs.writeFileSync(p, lines.join(eol), 'utf8')
console.log('draft state:', lines.join(eol).includes('const [draft, setDraft]'), '| pin block:', lines.join(eol).includes('v3-case-draft'), '| launcher:', lines.join(eol).includes('draft, onDone'))
