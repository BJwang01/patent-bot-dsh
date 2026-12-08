/**
 * 离线语体审计：不调用模型，纯规则。
 *
 * 为什么需要它：self_check 由模型自评，主观且会放水；这里用确定性规则检查
 * "像不像工程师写的技术交底书"。规则只给提示，不阻断生成。
 *
 * 词表与阈值为通用工程写作规则，独立实现。
 */

export const VERSION = '1.0.0'

/** 禁用词：法律/营销口吻，交底书里不该出现。 */
export const BANNED_WORDS = [
  { word: '本发明具有划时代意义', plain: '删掉主观评价' },
  { word: '填补空白', plain: '删掉主观评价' },
  { word: '国际领先', plain: '删掉主观评价' },
  { word: '革命性', plain: '删掉主观评价' },
  { word: '完美解决', plain: '写成具体指标或现象' },
  { word: '大幅提升' , plain: '给数字或区间' },
]

/** 行话：成片出现才提示（1–2 个是工程师口语）。 */
export const JARGON = [
  { word: '解耦', plain: '分开控制' },
  { word: '耦合', plain: '相互影响' },
  { word: '协同', plain: '配合' },
  { word: '抓手', plain: '可操作的做法' },
  { word: '颗粒度', plain: '细节程度' },
  { word: '打通', plain: '连接起来' },
  { word: '沉淀', plain: '积累下来' },
  { word: '全链路', plain: '整个流程' },
  { word: '赋能', plain: '让…能够' },
  { word: '闭环', plain: '形成完整流程' },
]

/** 软词：不是不能用，但整篇堆砌会显得空。 */
export const SOFT_WORDS = ['显著', '有效', '优异', '良好', '明显改善', '极大提升', '大幅提高']

/** 占位符：密度过高说明稿子没写完。 */
const PLACEHOLDER_RE = /\[待补充\]|（待补充）|待定|TODO|xxx/gi

export const THRESHOLDS = {
  /** 行话按密度判定（每千字），避免长文里出现 3 个「耦合」就被判行话 */
  jargonPer1k: 2,
  /** 但也别放过短稿堆砌：总量 ≥ 6 且密度不低 */
  jargonTotal: 6,
  softPer1k: 6,
  placeholderPer1k: 1.5,
  /** 1/3 条带量化现象就算及格（0.333 > 0.33），不再卡在 0.34 的边界外 */
  drawbackConcreteness: 0.33,
  lengthSpread: 6,
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']

function collectText(content = {}) {
  const parts = []
  for (const key of ['title', 'technical_field', 'background', 'invention_content', 'drawings', 'embodiments']) {
    if (content[key]) parts.push(String(content[key]))
  }
  for (const item of content.drawbacks ?? []) {
    if (typeof item === 'string') parts.push(item)
    else parts.push(`${item?.a ?? ''} ${item?.b ?? ''}`)
  }
  for (const item of content.problems ?? []) parts.push(typeof item === 'string' ? item : String(item?.a ?? ''))
  for (const item of content.steps ?? []) {
    parts.push(typeof item === 'string' ? item : `${item?.a ?? ''} ${item?.b ?? ''} ${item?.c ?? ''}`)
  }
  for (const item of content.benefits ?? []) {
    parts.push(typeof item === 'string' ? item : `${item?.a ?? ''} ${item?.b ?? ''}`)
  }
  for (const item of content.keypoints ?? []) parts.push(typeof item === 'string' ? item : String(item?.a ?? ''))
  const claims = content.claims ?? {}
  for (const item of [...(claims.independent ?? []), ...(claims.dependent ?? [])]) parts.push(String(item))
  return parts.join('\n')
}

function countOccurrences(text, word) {
  if (!word) return 0
  let count = 0
  let index = text.indexOf(word)
  while (index >= 0) {
    count += 1
    index = text.indexOf(word, index + word.length)
  }
  return count
}

/** 缺点是否具体：出现数字/百分比/量化现象。 */
function drawbackConcreteness(content = {}) {
  const items = (content.drawbacks ?? []).map(item => (typeof item === 'string' ? item : `${item?.a ?? ''} ${item?.b ?? ''}`))
  if (!items.length) return { total: 0, hit: 0, ratio: null }
  const concrete = /[0-9]|±|%|℃|纳米|微米|毫米|秒|分钟|小时|良率|偏差/
  const hit = items.filter(item => concrete.test(item)).length
  return { total: items.length, hit, ratio: hit / items.length }
}

/** 条目长度交错：每条都差不多长，读起来像模板。 */
function lengthSpread(content = {}, key = 'drawbacks') {
  const items = (content[key] ?? []).map(item => (typeof item === 'string' ? item : `${item?.a ?? ''}${item?.b ?? ''}`))
    .filter(Boolean)
  if (items.length < 3) return { spread: null, lengths: items.map(item => item.length) }
  const lengths = items.map(item => item.length)
  return { spread: Math.max(...lengths) - Math.min(...lengths), lengths }
}

/**
 * 审计一篇交底书内容。返回 { flags, stats }：
 * flags 每项 { kind, text, suggestion }，可直接并入 self_check。
 */
export function auditStyle(content = {}) {
  const text = collectText(content)
  const chars = text.replace(/\s/g, '').length || 1
  const flags = []

  const banned = BANNED_WORDS
    .map(item => ({ ...item, count: countOccurrences(text, item.word) }))
    .filter(item => item.count > 0)
  if (banned.length) {
    flags.push({
      kind: 'banned',
      text: `出现 ${banned.reduce((sum, item) => sum + item.count, 0)} 处主观/营销用语`,
      suggestion: banned.slice(0, 3).map(item => `${item.word}→${item.plain}`).join('；'),
    })
  }

  const jargon = JARGON.map(item => ({ ...item, count: countOccurrences(text, item.word) })).filter(item => item.count > 0)
  const jargonTotal = jargon.reduce((sum, item) => sum + item.count, 0)
  const jargonPer1k = chars ? (jargonTotal / chars) * 1000 : 0
  // 长文里偶尔出现「耦合/协同」是正常技术表述；短稿堆砌才提示
  if (jargonPer1k >= THRESHOLDS.jargonPer1k && jargonTotal >= 2
    || jargonTotal >= THRESHOLDS.jargonTotal + 2) {
    flags.push({
      kind: 'jargon',
      text: `有 ${jargonTotal} 处行话（${jargonPer1k.toFixed(1)}/千字），换成人话更好读`,
      suggestion: jargon.slice(0, 4).map(item => `${item.word}→${item.plain}`).join('；'),
    })
  }

  const soft = SOFT_WORDS.map(word => ({ word, count: countOccurrences(text, word) })).filter(item => item.count > 0)
  const softTotal = soft.reduce((sum, item) => sum + item.count, 0)
  const softPer1k = (softTotal / chars) * 1000
  if (softPer1k > THRESHOLDS.softPer1k) {
    flags.push({
      kind: 'soft',
      text: `空泛形容（${soft.map(item => item.word).slice(0, 4).join('、')}）密度偏高：${softPer1k.toFixed(1)}/千字`,
      suggestion: '改成可测量的现象或数字',
    })
  }

  const placeholders = (text.match(PLACEHOLDER_RE) ?? []).length
  const placeholderPer1k = (placeholders / chars) * 1000
  if (placeholderPer1k > THRESHOLDS.placeholderPer1k) {
    flags.push({
      kind: 'placeholder',
      text: `「待补充」密度 ${placeholderPer1k.toFixed(1)}/千字（建议 ≤ ${THRESHOLDS.placeholderPer1k}）`,
      suggestion: '能推断的写成区间并标注来源，确实要用户给的才留空',
    })
  }

  const concrete = drawbackConcreteness(content)
  if (concrete.total && concrete.ratio < THRESHOLDS.drawbackConcreteness) {
    flags.push({
      kind: 'concrete',
      text: `缺点只有 ${concrete.hit}/${concrete.total} 条带量化现象`,
      suggestion: '写具体：偏差多少、良率卡在哪一步、批次漂移多大',
    })
  }

  const spread = lengthSpread(content, 'drawbacks')
  if (spread.spread !== null && spread.spread < THRESHOLDS.lengthSpread) {
    flags.push({
      kind: 'spread',
      text: `缺点条目长度过于均匀（极差 ${spread.spread} 字）`,
      suggestion: '重要缺点展开写，次要的简短写，避免模板感',
    })
  }

  return {
    flags,
    stats: {
      chars,
      jargon: jargonTotal,
      soft: softTotal,
      placeholders,
      drawbacks: concrete,
      spread: spread.spread,
    },
    version: VERSION,
  }
}

/** 把审计结果转成 self_check 条目（与模型自检同表，标注来源为规则）。 */
export function toSelfCheckItems(audit) {
  return (audit.flags ?? []).map((flag, index) => ({
    item: `语体检查 ${index + 1}：${flag.kind}`,
    // 占位符说明稿子没写完（红），其余是可读性建议（黄）
    status: flag.kind === 'placeholder' ? 'FAIL' : 'WARN',
    detail: `${flag.text}${flag.suggestion ? `；建议：${flag.suggestion}` : ''}`,
    source_refs: [],
    from: 'rule',
  }))
}
