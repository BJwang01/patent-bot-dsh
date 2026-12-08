const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
const raw = fs.readFileSync(p, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(/\r?\n/)
const find = (pred, from = 0) => { for (let i = from; i < lines.length; i += 1) if (pred(lines[i])) return i; return -1 }
const log = []

/* 1) draft 状态 */
const sel = find(line => line.includes('const [selectedId, setSelectedId] = useState(null)'))
if (sel >= 0 && !lines[sel + 1]?.includes('const [draft, setDraft]')) {
  lines.splice(sel + 1, 0, '      const [draft, setDraft] = useState(false)')
  log.push('state ok')
} else log.push('state skip')

/* 2) headTitle / headSub */
const head = find(line => line.includes('const headTitle = (detail && detail.title)'))
if (head >= 0) {
  lines[head] = "      const headTitle = draft ? '新想法' : ((detail && detail.title) || (currentCase && currentCase.title) || '新想法')"
  log.push('headTitle ok')
}
const headSub = find(line => line.trim() === 'const headSub = selectedId')
if (headSub >= 0) {
  lines[headSub] = '      const headSub = draft || !selectedId'
  lines[headSub + 1] = "        ? 'CASE No. NEW'"
  lines[headSub + 2] = "        : 'CASE No. ' + String(selectedId).padStart(2, '0') + ' / ' + new Date().getFullYear()"
  log.push('headSub ok')
}

/* 3) 新想法按钮 */
const btn = find(line => line.includes("onClick: () => { setSelectedId(null); setView('home') }"))
if (btn >= 0) {
  lines[btn] = "                onClick: () => { setDraft(true); setView('home') },"
  log.push('newbtn ok')
} else log.push('newbtn MISS')

/* 4) 卡片块：草稿行 + 案件行同时存在 */
const pinStart = find(line => line.trim() === 'pinnedCase')
const draftStart = pinStart >= 0 ? find(line => line.trim().startsWith(": h('div', { className: 'v3-case-row v3-case-pin v3-case-draft'"), pinStart) : -1
const pinEnd = draftStart >= 0 ? find(line => line.trim().endsWith(')),') && lines[find(l => l.includes('新对话'), draftStart)] !== undefined ? find(line => line.trim() === "h('span', { className: 'v3-case-t' }, '新对话 \\u00b7 说一句开始')),", draftStart) : -1 : -1
const lastLine = pinEnd >= 0 ? pinEnd : -1
if (pinStart >= 0 && lastLine >= 0) {
  const pad = lines[pinStart].match(/^\s*/)[0]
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
  lines.splice(pinStart, lastLine - pinStart + 1, ...block)
  log.push('pin block ok')
} else log.push('pin block MISS ' + pinStart + '/' + lastLine)

/* 5) 列表点选退出草稿 */
const rail = find(line => line.includes('onSelect: id => { setSelectedId(id); setView(\'home\') }'))
if (rail >= 0) {
  lines[rail] = lines[rail].replace("onSelect: id => { setSelectedId(id); setView('home') }", "onSelect: id => { setDraft(false); setSelectedId(id); setView('home') }")
  log.push('rail ok')
} else log.push('rail MISS')

/* 6) Agent 完成后退出草稿 */
const done = find(line => line.includes('if (payload?.case_id) setSelectedId(payload.case_id)'))
if (done >= 0) {
  lines.splice(done, 0, '                  setDraft(false)')
  log.push('onDone ok')
} else log.push('onDone MISS')

/* 7) LauncherPane draft prop + 目标切换 */
const lp = find(line => line.includes('function LauncherPane({ cases, selectedId, onDone, onOpenCase, onNewIdea })'))
if (lp >= 0) {
  lines[lp] = '    function LauncherPane({ cases, selectedId, draft, onDone, onOpenCase, onNewIdea }) {'
  const eff = find(line => line.includes("setTarget(selectedId ? String(selectedId) : 'new')"), lp)
  if (eff >= 0) {
    lines.splice(eff + 2, 0, '', '      useEffect(() => {', "        if (draft) setTarget('new')", '      }, [draft])')
    log.push('launcher effect ok')
  } else log.push('launcher effect MISS')
}
const call = find(line => line.includes('? h(LauncherPane, {'))
if (call >= 0) {
  lines.splice(call + 1, 0, '                draft,')
  log.push('launcher prop ok')
} else log.push('launcher prop MISS')

fs.writeFileSync(p, lines.join(eol), 'utf8')
console.log(log.join(' | '))
