// 离线语体审计（B）：纯规则、零调用、确定性
const style = await import(new URL('../plugin/lib/style.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

const clean = {
  technical_field: '弱网退避对时',
  background: '定时对时每 600 s 一次，时钟漂移 8-12 ms，续航 18.2 个月。',
  invention_content: '采用退避重试，首次间隔 30 秒，再逐级拉长到 300 秒并保持 20 分钟。',
  embodiments: '实测漂移降到 1 ms，续航 19.2 个月。',
  drawbacks: [
    { a: '同步不稳', b: '夜间弱网时段对时误差 ±8%，部分节点时间戳错位一个周期，客户退货集中在这里' },
    { a: '批次漂移', b: '连续 5 批效率波动 0.6%' },
    { a: '节拍慢', b: '单批 90 分钟' },
  ],
  claims: { independent: ['一种对时方法，其特征在于退避重试。'], dependent: [] },
}

const cleanAudit = style.auditStyle(clean)
check('干净的稿子没有告警', cleanAudit.flags.length === 0, cleanAudit.flags)
check('统计里有字数与缺点具体度', cleanAudit.stats.chars > 50 && cleanAudit.stats.drawbacks.ratio === 1, cleanAudit.stats)

const jargon1 = { ...clean, embodiments: '通过解耦控制实现均匀同步。' }
check('1 处行话不打扰', style.auditStyle(jargon1).flags.length === 0, style.auditStyle(jargon1).flags)

const jargon3 = { ...clean, embodiments: '通过解耦控制、协同调控与颗粒度补偿实现均匀同步。' }
const jargonAudit = style.auditStyle(jargon3)
check('≥3 处行话才提示', jargonAudit.flags.some(flag => flag.kind === 'jargon'), jargonAudit.flags)
check('行话提示带替换说法', /解耦→分开控制/.test(jargonAudit.flags.find(flag => flag.kind === 'jargon')?.suggestion ?? ''), jargonAudit.flags)

const marketing = { ...clean, invention_content: '本发明具有划时代意义，完美解决行业痛点，实现国际领先。' }
check('营销/主观用词被检出', style.auditStyle(marketing).flags.some(flag => flag.kind === 'banned'), style.auditStyle(marketing).flags)

const soft = {
  ...clean,
  embodiments: '效果显著、性能优异、表现良好、改善明显、提升显著、非常有效、极为优异。',
}
check('空泛形容密度高时告警', style.auditStyle(soft).flags.some(flag => flag.kind === 'soft'), style.auditStyle(soft).flags)

const placeholders = { ...clean, embodiments: '[待补充] 温度区间[待补充]，时间待确定[待补充]，数据待定[待补充]。' }
check('占位符密度高时告警', style.auditStyle(placeholders).flags.some(flag => flag.kind === 'placeholder'), style.auditStyle(placeholders).flags)

const vague = {
  ...clean,
  drawbacks: [{ a: '效果不佳', b: '不如预期' }, { a: '效率低', b: '表现一般' }, { a: '不稳定', b: '偶发问题' }],
}
const vagueAudit = style.auditStyle(vague)
check('缺点没有量化现象时告警', vagueAudit.flags.some(flag => flag.kind === 'concrete'), vagueAudit.flags)
check('条目长度过于均匀时告警', vagueAudit.flags.some(flag => flag.kind === 'spread'), vagueAudit.flags)

const items = style.toSelfCheckItems(jargonAudit)
check('审计结果可并入 self_check', items.length > 0 && items.every(item => item.from === 'rule' && item.status === 'WARN'), items)

/* 阈值边界：长文里的少量行话不该被判行话；3 条缺点里 1 条带数字应及格 */
const longDoc = {
  ...clean,
  background: '定时对时每 600 s 一次，时钟漂移 8-12 ms，续航 18.2 个月。'.repeat(40),
  embodiments: '通过解耦控制实现均匀同步，并与协同调控配合。',
}
const longAudit = style.auditStyle(longDoc)
check('长文里少量行话不告警（按密度而非绝对次数）',
  !longAudit.flags.some(flag => flag.kind === 'jargon'), { chars: longAudit.stats.chars, jargon: longAudit.stats.jargon })

const mixedDrawbacks = {
  ...clean,
  drawbacks: [
    { a: '同步不稳', b: '对时误差 ±8%' },
    { a: '批次漂移', b: '偶发问题' },
    { a: '节拍慢', b: '表现一般' },
  ],
}
const mixedAudit = style.auditStyle(mixedDrawbacks)
check('3 条缺点里 1 条带量化 → 及格',
  !mixedAudit.flags.some(flag => flag.kind === 'concrete'), mixedAudit.stats.drawbacks)

const placeholderItems = style.toSelfCheckItems(style.auditStyle(placeholders))
check('占位符问题标为 FAIL（与可读性建议区分）',
  placeholderItems.some(item => item.item.includes('placeholder') && item.status === 'FAIL'), placeholderItems)

check('审计结果带版本号', style.auditStyle(clean).version === style.VERSION, style.VERSION)

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
