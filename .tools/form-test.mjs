// 九点候选：prompt 输入组装、归一化、校验（全离线，固定 fixture）
const fs = await import('node:fs')
const src = fs.readFileSync(new URL('../plugin/lib/form-suggest.js', import.meta.url), 'utf8')
const mod = await import(new URL('../plugin/lib/form-suggest.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

const hits = [
  { doc_id: 'CN112345678A', title: 'Weak-network time sync', abstract: 'A method for retrying clock synchronization with exponential backoff.' },
  { doc_id: 'CN109876543A', title: '退避对时装置', abstract: '一种对弱网对时失败进行退避重试的节点装置。' },
]

const full = {
  fields: [
    { key: 'title', label: '发明名称', type: 'single', free_hint: '一种 + 对象 + 方法', options: [
      { value: '一种弱网环境下传感节点的自动对时方法', recommended: true, why: 'tech_desc 提到失败后重试' },
      { value: '一种低功耗传感节点退避对时装置', recommended: false, why: '装置形态' },
      { value: '一种低功耗传感节点对时重试系统', recommended: false, why: '系统形态' },
    ] },
    { key: 'field', label: '技术领域', type: 'single', free_hint: '宽窄两档', options: [
      { value: '物联网传感节点制造', recommended: true, why: '宽口径' },
      { value: '低功耗传感节点弱网对时后退避', recommended: false, why: '窄口径' },
    ] },
    { key: 'prior_art', label: '现有技术引用', type: 'multi', options: [
      { value: 'CN112345678A | A method for retrying clock synchronization with exponential backoff.', why: '同工艺' },
      { value: 'CN999999999B | 编造的内容，检索里没有。', why: '编的' },
    ] },
    { key: 'drawbacks', label: '现有缺点', type: 'multi', options: [
      { value: '固定周期对时在弱网下失败，续航衰减 8%', why: 'FR-0003' },
      { value: '建议补充更多实验数据', why: '' },
    ] },
    { key: 'problems', label: '技术问题', type: 'multi', options: [
      { value: '如何在失败后不增加功耗地完成对时？', why: '' },
    ] },
    { key: 'solution', label: '技术方案', type: 'multi', options: [
      { value: '失败判定 → 退避重试 {{P:首次间隔|FR-0003}} → 恢复默认周期 → 上报', why: '步骤串' },
    ] },
    { key: 'benefits', label: '优点', type: 'multi', options: [
      { value: '失败后按退避间隔重试，射频开启次数降低', why: '续航提升 1.2%（FR-0003）' },
    ] },
    { key: 'keypoints', label: '保护点', type: 'multi', options: [
      { value: '首次重试间隔 20–50 s', why: 'FR-0003' },
    ] },
    { key: 'figures', label: '附图', type: 'multi', options: [
      { value: '图1 整体结构', why: '' },
      { value: '图2 工艺流程图', why: '' },
    ] },
  ],
  gaps: ['prior_art：缺检索结果，需先检索或人工填'],
  questions: ['是否已就本方案投稿或公开演示？'],
}

/* ---------------------------------------------------------- 输入组装 */
const message = mod.buildUserMessage({
  techDesc: '低功耗传感节点弱网对时后退避重试',
  fragments: [{ id: 'FR-0003', text: '退避重试，续航提升 1.2%' }],
  hits,
  fieldsToFill: ['title'],
})
check('user 消息带 tech_desc 段', /<tech_desc>[\s\S]*<\/tech_desc>/.test(message), message)
check('user 消息带 search_results 段', message.includes('<search_results>') && message.includes('CN112345678A'), '')
check('user 消息带 source_material 段（含编号）', message.includes('<source_material>') && message.includes('FR-0003：'), '')
check('user 消息带 fields_to_fill 段', message.includes('<fields_to_fill>') && message.includes('title'), '')
check('没有素材/检索时不出现空段', !mod.buildUserMessage({ techDesc: 'x' }).includes('<search_results>'), '')

/* ------------------------------------------------------------ 归一化 */
const form = mod.normalizeForm(full, { hits })
check('九个字段齐全且顺序正确', form.fields.map(f => f.key).join(',') === 'title,field,prior_art,drawbacks,problems,solution,benefits,keypoints,figures', form.fields.map(f => f.key))

const titleField = form.fields.find(f => f.key === 'title')
check('title 保留 3 项并只留一个 recommended', titleField.options.length === 3 && titleField.options.filter(o => o.recommended).length === 1, titleField)
check('free_hint 只出现在 title / field', form.fields.filter(f => f.free_hint).every(f => ['title', 'field'].includes(f.key)) && form.fields.filter(f => f.free_hint).length === 2, form.fields.filter(f => f.free_hint).map(f => f.key))

const priorArt = form.fields.find(f => f.key === 'prior_art')
check('prior_art 丢掉检索里不存在的编造项', priorArt.options.length === 1 && priorArt.options[0].value.startsWith('CN112345678A'), priorArt.options)
check('prior_art 丢弃有记录（issues 可审计）', form.issues.some(item => item.includes('prior_art')), form.issues)

const drawbacks = form.fields.find(f => f.key === 'drawbacks')
check('元话语选项被丢弃', !drawbacks.options.some(o => o.value.includes('建议补充')), drawbacks.options)
check('元话语丢弃有记录', form.issues.some(item => item.includes('元话语')), form.issues)

check('数字有来源时保留', drawbacks.options[0].value.includes('8%'), drawbacks.options[0])
check('solution 保留参数占位符', form.fields.find(f => f.key === 'solution').options[0].value.includes('{{P:首次间隔|FR-0003}}'), '')
check('type 以本地规格为准', form.fields.every(f => f.type === mod.FIELD_SPEC.find(s => s.key === f.key).type), form.fields.map(f => `${f.key}:${f.type}`))
check('gaps / questions 透传并截断到上限', form.gaps.length === 1 && form.questions.length === 1, { gaps: form.gaps, questions: form.questions })
check('合格输出结构校验通过', mod.validateForm(form).length === 0, mod.validateForm(form))

/* --------------------------------------------- 异常输入：修复而不是崩 */
const messy = mod.normalizeForm({
  fields: [
    { key: 'title', type: 'multi', options: [
      { value: 'A'.repeat(80), recommended: true, why: 'x' },
      { value: '同名', recommended: true, why: 'y' },
      { value: '同名', recommended: false, why: 'z' },
    ] },
    { key: 'prior_art', options: [{ value: 'CN000000000A | 无来源' }] },
  ],
  gaps: [],
  questions: [],
}, { hits })

const messyTitle = messy.fields.find(f => f.key === 'title')
check('超长 value 被截断到 60 字', [...messyTitle.options[0].value].length <= 60, messyTitle.options[0].value.length)
check('重复 value 去重', new Set(messyTitle.options.map(o => o.value)).size === messyTitle.options.length, messyTitle.options)
check('多个 recommended 收敛为一个', messyTitle.options.filter(o => o.recommended).length === 1, messyTitle.options)
check('模型把 single 写成 multi 也被纠正', messyTitle.type === 'single', messyTitle.type)
check('缺字段补成骨架并可被校验标记', messy.fields.length === 9 && mod.validateForm(messy).some(item => item.includes('title 选项数不为 3')), mod.validateForm(messy))
check('无检索结果时 prior_art 全部丢弃', messy.fields.find(f => f.key === 'prior_art').options.length === 0, '')
check('空输入不抛错（返回可用骨架）', (() => { try { const empty = mod.normalizeForm({}, {}); return empty.fields.length === 9 } catch { return false } })(), '')

/* fields_to_fill 局部重算 */
const partial = mod.normalizeForm(full, { hits, fieldsToFill: ['title', 'benefits'] })
check('fields_to_fill 只返回指定字段', partial.fields.map(f => f.key).join(',') === 'title,benefits', partial.fields.map(f => f.key))

/* 九点 → 逐字段素材 */
const splits = mod.splitNineFields([
  { key: 'title', label: '发明名称', value: '一种弱网环境下传感节点的自动对时方法' },
  { key: 'solution', value: '失败判定 → 退避重试 → 恢复默认周期 → 上报' },
  { key: 'title', value: '重复的标题' },
  { key: 'unknown', value: '不认识的字段' },
  { key: 'benefits', value: '   ' },
])
check('九点拆成逐字段素材', splits.length === 2, splits)
check('素材来源带字段名', splits[0].source === '九点表单·发明名称', splits[0])
check('重复/未知/空值被丢弃', !splits.some(item => String(item.text).includes('重复') || item.key === 'unknown'), splits.map(i => i.key))
check('solution 保留步骤串', splits[1].key === 'solution' && splits[1].text.includes('→'), splits[1])
check('超长字段被截断', mod.splitNineFields([{ key: 'solution', value: 'x'.repeat(3000) }])[0].text.length <= 2000, '')

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
