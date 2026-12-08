/**
 * 模型输出的形状归一（结构化输出协议的第二层）。
 *
 * JSON 模式只能保证"是个 JSON"，保证不了"字段是数组"。
 * 审计里真实崩过：模型把 issues 写成一个字符串，代码直接 .map() → TypeError → 500。
 *
 * 这里的原则：
 * 1. **能安全纠正的就纠正**（字符串→单元素数组、数字→字符串），并记一条 warning；
 * 2. **纠正不了的就丢弃并记录**，绝不让下游拿到错误的类型；
 * 3. 归一之后，调用方可以假定数组一定是数组、对象一定是对象，不需要到处写 ?? []。
 */

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** 字符串 → [字符串]；null/undefined → []；其他类型 → [] 并记错 */
export function asStringArray(value, path, errors) {
  if (value === undefined || value === null) return []
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return []
    errors?.push(`${path} 应为数组，收到字符串（已包成单元素）`)
    return [text]
  }
  if (!Array.isArray(value)) {
    errors?.push(`${path} 应为字符串数组，收到 ${typeof value}`)
    return []
  }
  const out = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) out.push(item.trim())
    else if (typeof item === 'number') out.push(String(item))
    else errors?.push(`${path} 里有非字符串元素（已丢弃）`)
  }
  return out
}

/** 对象数组：过滤掉非对象元素，保留 object，并可选要求某些键 */
export function asArrayOfObjects(value, path, errors, requiredKeys = []) {
  if (value === undefined || value === null) return []
  const list = Array.isArray(value) ? value : (isPlainObject(value) ? [value] : null)
  if (!list) {
    errors?.push(`${path} 应为对象数组，收到 ${typeof value}`)
    return []
  }
  if (!Array.isArray(value)) errors?.push(`${path} 应为数组，收到对象（已包成单元素）`)
  const out = []
  for (const item of list) {
    if (!isPlainObject(item)) {
      errors?.push(`${path} 里有非对象元素（已丢弃）`)
      continue
    }
    const missing = requiredKeys.filter(key => item[key] === undefined || item[key] === null || item[key] === '')
    if (missing.length) {
      errors?.push(`${path} 有条目缺少 ${missing.join('/')}（已丢弃）`)
      continue
    }
    out.push(item)
  }
  return out
}

/** 任意值 → 字符串；对象/数组会被判为不合格并返回空串 */
export function asString(value, path, errors) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') {
    errors?.push(`${path} 应为字符串，收到 ${typeof value}（已转成字符串）`)
    return String(value)
  }
  errors?.push(`${path} 应为字符串，收到 ${Array.isArray(value) ? '数组' : '对象'}（已置空）`)
  return ''
}

/** 值 → 对象；数组/标量判为不合格并返回空对象 */
export function asObject(value, path, errors) {
  if (value === undefined || value === null) return {}
  if (isPlainObject(value)) return value
  errors?.push(`${path} 应为对象，收到 ${Array.isArray(value) ? '数组' : typeof value}（已置空）`)
  return {}
}

/** 布尔/枚举等标量：不在允许集合里就回退到默认值 */
export function asEnum(value, allowed, fallback, path, errors) {
  const text = typeof value === 'string' ? value : ''
  if (allowed.includes(text)) return text
  if (value !== undefined && value !== null && value !== '') {
    errors?.push(`${path} 应是 ${allowed.join('/')} 之一，收到 ${JSON.stringify(value).slice(0, 40)}（已回退到 ${fallback}）`)
  }
  return fallback
}

/** 统一的结果包装：errors 非空即视为"降级产出" */
export function shapeResult(value, errors = []) {
  return {
    value,
    errors,
    degraded: errors.length > 0,
  }
}
