const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
const raw = fs.readFileSync(p, 'utf8')
const eol = raw.includes('\r\n') ? '\r\n' : '\n'
const lines = raw.split(/\r?\n/)
const find = (pred, from = 0) => { for (let i = from; i < lines.length; i += 1) if (pred(lines[i])) return i; return -1 }

/* ---------- 1) CasesRail：签名 + 每行加归档按钮 ---------- */
const sig = find(line => line.includes('function CasesRail({ cases, selectedId, onSelect, onCreate, busy })'))
if (sig < 0) { console.log('MISS sig'); process.exit(1) }
lines[sig] = '    function CasesRail({ cases, selectedId, onSelect, onCreate, onArchive, busy }) {'

const listStart = find(line => line.includes("h('div', { className: 'pa-list' },"), sig)
if (listStart < 0) { console.log('MISS list'); process.exit(1) }
const listEnd = find(line => line.trim() === ')),' && line.includes(')),'), listStart)
if (listEnd < 0) { console.log('MISS list end'); process.exit(1) }
const pad = lines[listStart].match(/^\s*/)[0]
const block = [
  `${pad}h('div', { className: 'pa-list' },`,
  `${pad}  cases.length`,
  `${pad}    ? cases.map(item => h('div', { key: item.id, className: 'v3-case-item' },`,
  `${pad}      h('button', {`,
  `${pad}        className: 'v3-case-row' + (item.id === selectedId ? ' on' : ''),`,
  `${pad}        onClick: () => onSelect(item.id),`,
  `${pad}        title: item.title ?? '',`,
  `${pad}      },`,
  `${pad}        h('span', { className: 'v3-case-no' }, '#' + item.id),`,
  `${pad}        h('span', { className: 'v3-case-t' }, item.title ?? '未命名案件'),`,
  `${pad}        h('span', { className: 'v3-case-dot', 'data-state': item.state ?? 'IDEA', 'aria-hidden': 'true' })),`,
  `${pad}      h('button', {`,
  `${pad}        className: 'v3-case-archive',`,
  `${pad}        'aria-label': '归档案件 #' + item.id + '（不是删除）',`,
  `${pad}        title: '归档（不是删除）。归档后从左侧消失，可在「案件看板」恢复。',`,
  `${pad}        onClick: event => { event.stopPropagation(); onArchive?.(item.id) },`,
  `${pad}      }, '\\u5f52\\u6863'))`,
  `${pad}    : h('div', { style: { fontSize: 11.5, color: T.sub, padding: 10, lineHeight: 1.7 } },`,
  `${pad}      '\\u5185\\u6838\\u91cc\\u8fd8\\u6ca1\\u6709\\u6848\\u4ef6\\u3002\\u70b9\\u300c+ \\u65b0\\u5efa\\u300d\\uff0c\\u6216\\u5230\\u300cAgent\\u300d\\u91cc\\u7528\\u4e00\\u53e5\\u8bdd\\u8ba9 Agent \\u5efa\\u6848\\u3002')),`,
]
lines.splice(listStart, listEnd - listStart + 1, ...block)

/* ---------- 2) Shell：去掉 pinned 逻辑，所有案件按固定顺序 ---------- */
const pinStart = find(line => line.trim() === 'pinnedCase')
const pinEnd = pinStart >= 0 ? find(line => line.trim() === ': null,' && line.includes('null,'), find(line => line.trim() === 'pinnedCase', pinStart + 1)) : -1
if (pinStart >= 0 && pinEnd >= 0) {
  const pad2 = lines[pinStart].match(/^\s*/)[0]
  const draftBlock = [
    `${pad2}draft`,
    `${pad2}  ? h('div', { className: 'v3-case-row on v3-case-pin v3-case-draft' },`,
    `${pad2}    h('span', { className: 'v3-case-no' }, '\\u2014'),`,
    `${pad2}    h('span', { className: 'v3-case-t' }, '新对话 \\u00b7 说一句开始'))`,
    `${pad2}  : null,`,
  ]
  lines.splice(pinStart, pinEnd - pinStart + 1, ...draftBlock)
} else console.log('pin block MISS', pinStart, pinEnd)

/* 常量：pinnedCase / railCases 不再需要 */
for (let i = lines.length - 1; i >= 0; i -= 1) {
  if (lines[i].includes('const pinnedCase = cases.find') || lines[i].includes('const railCases = shownCases')) lines.splice(i, 1)
}

/* 列表：全部案件（草稿时不高亮），点击进入 Agent */
const railStart = find(line => line.trim() === 'railCases.length')
if (railStart >= 0) {
  const railEnd = find(line => line.trim() === ': null,' && line.includes('null,'), railStart)
  const railLines = [
    "            h('div', { className: 'v3-side-list' },",
    "              h(CasesRail, {",
    '                cases: shownCases,',
    '                selectedId: draft ? null : selectedId,',
    '                busy,',
    "                onSelect: id => { setDraft(false); setSelectedId(id); setView('home') },",
    '                onCreate: createCase,',
    '                onArchive: archiveCase,',
    '              })),',
  ]
  lines.splice(railStart, railEnd - railStart + 1, ...railLines)
} else console.log('rail block MISS')

/* ---------- 3) archiveCase 处理函数 ---------- */
const loadCasesFn = find(line => line.includes('const loadCases = useCallback(async () => {'))
if (loadCasesFn < 0) { console.log('MISS loadCases'); process.exit(1) }
const afterCases = find(line => line.trim() === '}, [])', loadCasesFn)
if (afterCases < 0) { console.log('MISS cases cb end'); process.exit(1) }
lines.splice(afterCases + 1, 0, '',
  '      const archiveCase = async id => {',
  "        setBusy('archive')",
  '        try {',
  '          await api.post(`/kernel/api/cases/${id}/archive`, {})',
  "          await loadCases()",
  "          setNotice('已归档。可在「案件看板」里恢复，不是删除。')",
  '        } catch (cause) {',
  '          setError(cause.message)',
  '        } finally {',
  "          setBusy('')",
  '        }',
  '      }',
)

fs.writeFileSync(p, lines.join(eol), 'utf8')
console.log('rail archive:', lines.join(eol).includes('v3-case-archive'), '| archiveCase:', lines.join(eol).includes('const archiveCase'), '| pinned removed:', !lines.join(eol).includes('const pinnedCase'))
