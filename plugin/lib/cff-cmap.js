/**
 * CFF（FontFile3）GID → Unicode 反查。
 *
 * CFF 与 TrueType 不同：没有 cmap 表。恢复路径是
 *   GID → charset → SID → (标准字符串 | String INDEX 里的字形名) → Unicode
 *
 * 支持：
 * - 裸 CFF（/Subtype /Type1C）：解析 Header / Name INDEX / Top DICT INDEX /
 *   String INDEX / Charset（format 0/1/2）/ CharStrings
 * - OpenType CFF（/Subtype /OpenType）：本身是 sfnt，交给 TrueType cmap 反查
 *
 * 不支持：CID-keyed CFF（无 ToUnicode 时 GID→CID 是字体私有的，无法还原）
 */
import { invertTrueTypeCMap } from './ttf-cmap.js'
import { glyphNameToUnicode } from './glyph-names.js'

function u8(buffer, offset) {
  return offset < buffer.length ? buffer[offset] : 0
}
function u16(buffer, offset) {
  return offset + 1 < buffer.length ? buffer.readUInt16BE(offset) : 0
}
function u32(buffer, offset) {
  return offset + 3 < buffer.length ? buffer.readUInt32BE(offset) : 0
}
function uN(buffer, offset, size) {
  let value = 0
  for (let i = 0; i < size; i += 1) value = value * 256 + u8(buffer, offset + i)
  return value
}

/** CFF INDEX：返回 { items:[Buffer], end } */
export function readIndex(buffer, offset) {
  const count = u16(buffer, offset)
  if (count === 0) return { items: [], end: offset + 2 }
  const offSize = u8(buffer, offset + 2)
  if (offSize < 1 || offSize > 4) return { items: [], end: offset + 2 }
  const offsetsStart = offset + 3
  const dataStart = offsetsStart + (count + 1) * offSize
  const items = []
  for (let i = 0; i < count; i += 1) {
    const start = dataStart + uN(buffer, offsetsStart + i * offSize, offSize) - 1
    const end = dataStart + uN(buffer, offsetsStart + (i + 1) * offSize, offSize) - 1
    if (start < 0 || end > buffer.length || end < start) return { items: [], end: dataStart }
    items.push(buffer.slice(start, end))
  }
  const last = uN(buffer, offsetsStart + count * offSize, offSize)
  return { items, end: dataStart + last - 1 }
}

/** 解析 DICT：返回 { numbers, operators }，operator 用 "12 xx" 表示双字节 */
export function readDict(buffer) {
  const numbers = []
  const operators = []
  let i = 0
  while (i < buffer.length) {
    const b0 = u8(buffer, i)
    if (b0 <= 21) {
      if (b0 === 12) {
        operators.push({ op: `12 ${u8(buffer, i + 1)}`, args: numbers.splice(0) })
        i += 2
      } else {
        operators.push({ op: String(b0), args: numbers.splice(0) })
        i += 1
      }
      continue
    }
    if (b0 === 28) { numbers.push(buffer.readInt16BE(i + 1)); i += 3; continue }
    if (b0 === 29) { numbers.push(buffer.readInt32BE(i + 1)); i += 5; continue }
    if (b0 === 30) { // real number：跳过直到 0xf
      let j = i + 1
      while (j < buffer.length && (u8(buffer, j) & 0x0f) !== 0x0f && (u8(buffer, j) >> 4) !== 0x0f) j += 1
      numbers.push(0)
      i = j + 1
      continue
    }
    if (b0 >= 32 && b0 <= 246) { numbers.push(b0 - 139); i += 1; continue }
    if (b0 >= 247 && b0 <= 250) { numbers.push((b0 - 247) * 256 + u8(buffer, i + 1) + 108); i += 2; continue }
    if (b0 >= 251 && b0 <= 254) { numbers.push(-(b0 - 251) * 256 - u8(buffer, i + 1) - 108); i += 2; continue }
    i += 1
  }
  return { numbers, operators }
}

/** 标准字符串 SID → 字符：CFF 标准字符串 1..95 与 ASCII 0x20..0x7E 对应 */
export function standardSidToUnicode(sid) {
  if (sid === 0) return ''
  if (sid >= 1 && sid <= 95) return String.fromCharCode(sid + 31)
  return ''
}

/** 解析 charset：返回 GID → SID 数组（长度 = nGlyphs） */
export function readCharset(buffer, offset, nGlyphs) {
  const sids = new Array(nGlyphs).fill(0)
  if (offset <= 0 || offset >= buffer.length) return sids
  const format = u8(buffer, offset)
  if (format === 0) {
    let p = offset + 1
    for (let gid = 1; gid < nGlyphs; gid += 1) {
      sids[gid] = u16(buffer, p)
      p += 2
    }
    return sids
  }
  if (format === 1 || format === 2) {
    let p = offset + 1
    let gid = 1
    while (gid < nGlyphs && p < buffer.length) {
      const first = u16(buffer, p)
      p += 2
      const left = format === 1 ? u8(buffer, p) : u16(buffer, p)
      p += format === 1 ? 1 : 2
      for (let i = 0; i <= left && gid < nGlyphs; i += 1) {
        sids[gid] = first + i
        gid += 1
      }
    }
    return sids
  }
  return sids
}

/**
 * 反查 CFF：返回 { "高位,低位": 字符 }。
 * OpenType 包装的 CFF 直接复用 TrueType cmap；CID-keyed CFF 返回空（需 ToUnicode）。
 */
export function invertCffCMap(buffer) {
  try {
    if (!buffer || buffer.length < 8) return {}
    const signature = buffer.slice(0, 4).toString('latin1')
    if (signature === 'OTTO' || signature === 'true' || signature === '\u0000\u0001\u0000\u0000') {
      return invertTrueTypeCMap(buffer)
    }
    const major = u8(buffer, 0)
    if (major !== 1) return {}
    const hdrSize = u8(buffer, 2)
    if (hdrSize < 4 || hdrSize > 64) return {}

    const nameIndex = readIndex(buffer, hdrSize)
    const topDictIndex = readIndex(buffer, nameIndex.end)
    if (!topDictIndex.items.length) return {}
    const topDict = readDict(topDictIndex.items[0])
    if (topDict.operators.some(item => item.op === '12 30')) return {} // CID-keyed CFF

    const stringIndex = readIndex(buffer, topDictIndex.end)
    const strings = stringIndex.items.map(item => item.toString('latin1'))

    const findNumber = code => {
      const hit = topDict.operators.find(item => item.op === code)
      return hit && hit.args.length ? hit.args[hit.args.length - 1] : 0
    }
    const charStringsOffset = findNumber('17')
    if (!charStringsOffset) return {}
    const charStrings = readIndex(buffer, charStringsOffset)
    const nGlyphs = charStrings.items.length
    if (!nGlyphs) return {}

    const charsetOffset = findNumber('15')
    const charset = charsetOffset ? readCharset(buffer, charsetOffset, nGlyphs) : new Array(nGlyphs).fill(0)

    const sidToUnicode = sid => {
      const standard = standardSidToUnicode(sid)
      if (standard) return standard
      if (sid >= 391) {
        const name = strings[sid - 391]
        if (name) return glyphNameToUnicode(name)
      }
      return ''
    }

    const result = Object.create(null)
    for (let gid = 1; gid < nGlyphs; gid += 1) {
      const char = sidToUnicode(charset[gid] ?? 0)
      if (char) result[`${(gid >> 8) & 0xff},${gid & 0xff}`] = char
    }
    return result
  } catch {
    return {}
  }
}
