/**
 * 九点表格候选值：prompt + 归一化 + 校验。
 *
 * 设计取舍：
 * - 模型输出不可全信，凡"数量/长度/来源"都由这里兜底，不整份拒绝（宁可修，不可废）
 * - prior_art 的摘要必须是检索结果的原文子串，否则丢弃（防"真公开号 + 编内容"）
 * - type 一律以本地规格为准（模型常把 multi 写成 single）
 */

export const FIELD_SPEC = [
  { key: 'title', label: '发明名称', type: 'single', min: 3, max: 3, freeHint: true },
  { key: 'field', label: '技术领域', type: 'single', min: 1, max: 2, freeHint: true },
  { key: 'prior_art', label: '现有技术引用', type: 'multi', min: 0, max: 4 },
  { key: 'drawbacks', label: '现有缺点', type: 'multi', min: 0, max: 4 },
  { key: 'problems', label: '技术问题', type: 'multi', min: 0, max: 4 },
  { key: 'solution', label: '技术方案', type: 'multi', min: 0, max: 3 },
  { key: 'benefits', label: '优点', type: 'multi', min: 0, max: 4 },
  { key: 'keypoints', label: '保护点', type: 'multi', min: 0, max: 4 },
  { key: 'figures', label: '附图', type: 'multi', min: 0, max: 5 },
]

export const FIELD_KEYS = FIELD_SPEC.map(item => item.key)

const META_PHRASES = [/建议补充/, /可进一步/, /可以考虑/, /有待完善/, /需进一步研究/]

export const PROMPT = `# 角色
你是专利交底书填表助手。为九项固定字段生成"可直接勾选、可直接入稿"的候选值。

# 输入（可能缺失）
<tech_desc>技术描述（必需）</tech_desc>
<search_results>检索结果，每条形如"公开号 | 原文摘要片段"（可选）</search_results>
<source_material>已有素材，每条带编号 FR-xxxx（可选）</source_material>
<fields_to_fill>只重算这些 key（可选；缺省则全出 9 项）</fields_to_fill>

# 输出契约
只输出一个 JSON 对象，不要代码围栏、不要前后解释。顶层仅三个键：fields / gaps / questions。
在 fields_to_fill 缺省时，fields 恰好 9 项，顺序严格为：
title, field, prior_art, drawbacks, problems, solution, benefits, keypoints, figures

每项结构：
{"key":"...","label":"中文名","type":"single|multi",
 "options":[{"value":"...","recommended":true|false,"why":"...","needs_confirm":false}],
 "free_hint":"..."}    // free_hint 仅 title、field

# 字段规格
1. title 发明名称 | single | 3 个选项：方法/装置/系统各一；仅 1 个 recommended；why 必须引用 tech_desc 关键词或素材编号，禁止"最贴近用户描述"这类空话
2. field 技术领域 | single | 2 个选项：宽口径 + 窄口径；若引用分类号，可在 why 里标注
3. prior_art 现有技术引用 | multi | value = "公开号 | 原文摘要片段"，摘要部分必须是 <search_results> 原文子串；无检索结果时 options=[]，gaps 记 "prior_art：缺检索结果"
4. drawbacks 现有缺点 | multi | 3–4 条具体缺陷；数字只能来自素材/检索，无来源不写数字
5. problems 技术问题 | multi | 3–4 条疑问句，逐条对应 drawbacks，单条 ≤40 字
6. solution 技术方案 | multi | 2–3 组完整步骤串，动宾短语，→ 连接，2–6 步；参数写成占位 {{P:名称|FR-xxxx}}
7. benefits 优点 | multi | 每条"效果 + 机理"；数字只能来自素材，来源编号写在 why
8. keypoints 保护点 | multi | 3–4 个可写成权利要求的落点：参数区间 / 结构 / 材料组合，优先有素材支撑的
9. figures 附图 | multi | 3–5 条，格式"图N + 内容"，须与 solution / keypoints 对应

# 全局约束
- 语言：value 用简体中文；公开号保持原格式
- 长度：value ≤60 汉字；why ≤40 汉字
- 每项 options ≤4 个，超出取最可落地的 4 个
- 禁止编造公开号、数值、实验条件；禁止"建议补充…""可进一步…"等元话语
- 把握不足但可猜的选项：needs_confirm=true，并在 why 写"依据不足"
- 冲突优先级：source_material > search_results > tech_desc > 模型常识；冲突时以高优先级为准并在 why 标来源编号
- gaps：仅记"该字段无法产出合格候选"，格式 "key：原因"
- questions：跨字段的关键未知，≤2 条，用户可具体回答，不得与 gaps 重复

# 示例（仅示意结构）
{"key":"title","label":"发明名称","type":"single","options":[{"value":"一种弱网环境下传感节点的自动对时方法","recommended":true,"why":"tech_desc 提到重试与对时顺序","needs_confirm":false}],"free_hint":"一种 + 对象 + 处理/结构 + 方法/装置"}

# 输出前自检
□ fields 数量与顺序符合契约（fields_to_fill 缺省时 9 项）
□ title 3 项且仅 1 个 recommended；field 2 项
□ prior_art 的摘要片段是 search_results 原文子串
□ 数字都能溯源且来源在 why；无 value 超 60 / why 超 40 汉字
□ 无"建议/可进一步"类表述；free_hint 只在 title、field`

/** 组 user 消息：把素材、检索、目标字段都塞进带标记的段落。 */
export function buildUserMessage({ techDesc = '', fragments = [], hits = [], fieldsToFill = [] }) {
  const lines = ['<tech_desc>', String(techDesc).slice(0, 4000), '</tech_desc>']
  if (hits.length) {
    lines.push('<search_results>')
    for (const hit of hits.slice(0, 8)) {
      lines.push(`${hit.doc_id} | ${String(hit.abstract ?? hit.title ?? '').slice(0, 300)}`)
    }
    lines.push('</search_results>')
  }
  if (fragments.length) {
    lines.push('<source_material>')
    for (const fragment of fragments.slice(0, 12)) {
      lines.push(`${fragment.id}：${String(fragment.text).slice(0, 500)}`)
    }
    lines.push('</source_material>')
  }
  if (fieldsToFill.length) {
    lines.push('<fields_to_fill>', fieldsToFill.join(', '), '</fields_to_fill>')
  }
  return lines.join('\n')
}

const norm = value => String(value ?? '').replace(/\s+/g, ' ').trim()

function clip(value, limit) {
  const text = norm(value)
  if ([...text].length <= limit) return text
  return `${[...text].slice(0, limit - 1).join('')}…`
}

/** 检索结果里的原文语料，用于 prior_art 的子串校验。 */
export function searchCorpus(hits = []) {
  return hits.map(hit => `${norm(hit.abstract)} ${norm(hit.title)}`.toLowerCase())
}

function groundedAbstract(value, corpus) {
  const [, ...rest] = String(value).split('|')
  const piece = norm(rest.join('|')).toLowerCase()
  if (piece.length < 4) return false
  return corpus.some(text => text.includes(piece.slice(0, Math.min(40, piece.length))))
}

/**
 * 归一化：不抛错，返回 { fields, gaps, questions, issues }。
 * issues 里记录被修复的问题，供 UI 与审计查看。
 */
export function normalizeForm(raw, { fieldsToFill = [], hits = [] } = {}) {
  const issues = []
  const corpus = searchCorpus(hits)
  const incoming = new Map()
  for (const item of Array.isArray(raw?.fields) ? raw.fields : []) {
    const key = norm(item?.key)
    if (key) incoming.set(key, item)
  }

  const wanted = fieldsToFill.length ? FIELD_SPEC.filter(item => fieldsToFill.includes(item.key)) : FIELD_SPEC
  if (fieldsToFill.length && incoming.size && wanted.length === 0) {
    issues.push(`fields_to_fill 无可识别字段：${fieldsToFill.join(',')}`)
  }

  const fields = wanted.map(spec => {
    const item = incoming.get(spec.key)
    if (!item) {
      issues.push(`${spec.key}：模型未返回该字段`)
      return { ...defaults(spec), options: [] }
    }

    const seen = new Set()
    const options = []
    for (const option of Array.isArray(item.options) ? item.options : []) {
      let value = clip(option?.value, 60)
      if (!value) continue
      if (META_PHRASES.some(re => re.test(value))) {
        issues.push(`${spec.key}：含元话语已丢弃「${value.slice(0, 12)}…」`)
        continue
      }
      if (spec.key === 'prior_art' && (!corpus.length || !groundedAbstract(value, corpus))) {
        issues.push(`${spec.key}：摘要非检索原文，已丢弃「${value.slice(0, 16)}…」`)
        continue
      }
      const dedupe = value.toLowerCase()
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      options.push({
        value,
        recommended: Boolean(option?.recommended),
        why: clip(option?.why, 40),
        needs_confirm: Boolean(option?.needs_confirm),
      })
      if (options.length >= Math.max(spec.max, 1)) break
    }

    if (spec.min > 0 && options.length < spec.min) {
      issues.push(`${spec.key}：选项数 ${options.length} 少于期望 ${spec.min}`)
    }
    if (options.length > spec.max) options.length = spec.max

    // recommended 唯一：多于一个时保留第一个，全无时默认第一个
    const recIndexes = options.map((option, index) => (option.recommended ? index : -1)).filter(index => index >= 0)
    if (recIndexes.length > 1) {
      issues.push(`${spec.key}：recommended 不唯一，已保留第一个`)
      for (const index of recIndexes.slice(1)) options[index].recommended = false
    }
    if (!recIndexes.length && options.length) options[0].recommended = true

    const result = { ...defaults(spec), options }
    if (spec.freeHint) result.free_hint = clip(item.free_hint, 60)
    return result
  })

  return {
    fields,
    gaps: (Array.isArray(raw?.gaps) ? raw.gaps : []).map(item => clip(item, 80)).filter(Boolean).slice(0, 9),
    questions: (Array.isArray(raw?.questions) ? raw.questions : []).map(item => clip(item, 80)).filter(Boolean).slice(0, 2),
    issues,
  }
}

function defaults(spec) {
  return { key: spec.key, label: spec.label, type: spec.type, options: [] }
}

/** 结构校验：给"是否还能用"的判断，不阻断保存。 */
export function validateForm(form, { fieldsToFill = [] } = {}) {
  const problems = []
  if (!fieldsToFill.length && form.fields.length !== 9) problems.push('fields 数量不为 9')
  for (const spec of FIELD_SPEC) {
    const field = form.fields.find(item => item.key === spec.key)
    if (!field) { problems.push(`缺字段 ${spec.key}`); continue }
    if (field.type !== spec.type) problems.push(`${spec.key} type 不符`)
    if (spec.key === 'title') {
      if (field.options.length !== 3) problems.push('title 选项数不为 3')
      if (field.options.filter(option => option.recommended).length !== 1) problems.push('title recommended 不唯一')
    }
    for (const option of field.options) {
      if ([...option.value].length > 60) problems.push(`${spec.key} value 超长`)
      if ([...option.why].length > 40) problems.push(`${spec.key} why 超长`)
    }
  }
  return problems
}


/**
 * 九点 → 逐字段素材：拆成 9 条（而非一条长文本），
 * 这样特征树节点才能锚定到"具体字段"而不是同一条大素材。
 */
export function splitNineFields(fields = []) {
  const out = []
  const seen = new Set()
  for (const item of Array.isArray(fields) ? fields : []) {
    const key = String(item?.key ?? '').trim()
    const spec = FIELD_SPEC.find(entry => entry.key === key)
    if (!spec || seen.has(key)) continue
    const value = norm(item?.value).slice(0, 2000)
    if (!value) continue
    seen.add(key)
    out.push({ key, label: spec.label, source: `九点表单·${spec.label}`, text: value })
  }
  return out
}
