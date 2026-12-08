/**
 * 从嵌入的 TrueType/OpenType 字体程序反查 cmap（GID → Unicode）。
 *
 * 用途：PDF 的 CIDFontType2 常把字符画成 glyph 编号（Identity-H），
 * 且没有 ToUnicode。此时字体里的 cmap 表仍然保存着 unicode→GID 的映射，
 * 反过来查就能把文字还原（英文/数字尤其有效）。
 *
 * 只解析所需的两张子表：format 4（BMP）与 format 12（含扩展区）。
 */
const TAG_SIZE = 4

function u16(buffer, offset) {
  if (offset + 2 > buffer.length) return 0
  return buffer.readUInt16BE(offset)
}
function u32(buffer, offset) {
  if (offset + 4 > buffer.length) return 0
  return buffer.readUInt32BE(offset)
}

/** 找到指定 tag 的表：{ offset, length } */
export function findSfntTable(buffer, tag) {
  if (!buffer || buffer.length < 12) return null
  const numTables = u16(buffer, 4)
  if (numTables <= 0 || numTables > 512) return null
  for (let i = 0; i < numTables; i += 1) {
    const record = 12 + i * 16
    if (record + 16 > buffer.length) return null
    const name = buffer.slice(record, record + TAG_SIZE).toString('latin1')
    if (name !== tag) continue
    const offset = u32(buffer, record + 8)
    const length = u32(buffer, record + 12)
    if (offset <= 0 || offset >= buffer.length) return null
    return { offset, length: Math.min(length, buffer.length - offset) }
  }
  return null
}

/** format 4：unicode → GID 的段式映射 */
function parseFormat4(buffer, start) {
  const mapping = new Map()
  const segCount = u16(buffer, start + 6) / 2
  if (!segCount || segCount > 4096) return mapping
  const endCodes = start + 14
  const startCodes = endCodes + segCount * 2 + 2
  const idDeltas = startCodes + segCount * 2
  const idRangeOffsets = idDeltas + segCount * 2

  for (let seg = 0; seg < segCount; seg += 1) {
    const end = u16(buffer, endCodes + seg * 2)
    const begin = u16(buffer, startCodes + seg * 2)
    const delta = u16(buffer, idDeltas + seg * 2)
    const rangeOffset = u16(buffer, idRangeOffsets + seg * 2)
    if (begin > end || end === 0xffff) continue
    for (let code = begin; code <= end; code += 1) {
      let gid
      if (rangeOffset === 0) {
        gid = (code + delta) & 0xffff
      } else {
        const glyphIndexAt = idRangeOffsets + seg * 2 + rangeOffset + (code - begin) * 2
        gid = u16(buffer, glyphIndexAt)
        if (gid !== 0) gid = (gid + delta) & 0xffff
      }
      if (gid) mapping.set(gid, String.fromCodePoint(code))
    }
  }
  return mapping
}

/** format 12：分组映射 */
function parseFormat12(buffer, start) {
  const mapping = new Map()
  const groups = u32(buffer, start + 12)
  if (!groups || groups > 200_000) return mapping
  for (let i = 0; i < groups; i += 1) {
    const group = start + 16 + i * 12
    const startChar = u32(buffer, group)
    const endChar = u32(buffer, group + 4)
    const startGid = u32(buffer, group + 8)
    if (endChar < startChar || endChar - startChar > 65_535) continue
    for (let code = startChar; code <= endChar; code += 1) {
      const gid = startGid + (code - startChar)
      if (gid) mapping.set(gid, String.fromCodePoint(code))
    }
  }
  return mapping
}

/**
 * 反查字体 cmap：返回 { [ "高位,低位" ]: 字符 }（GID 两字节键），
 * 解析失败返回空对象。
 */
export function invertTrueTypeCMap(buffer, maxEntries = 20_000) {
  try {
    if (!buffer || buffer.length < 12) return {}
    const cmap = findSfntTable(buffer, 'cmap')
    if (!cmap) return {}
    const table = buffer.slice(cmap.offset, cmap.offset + cmap.length)
    const count = u16(table, 2)
    if (!count || count > 64) return {}

    const candidates = []
    for (let i = 0; i < count; i += 1) {
      const record = 4 + i * 8
      if (record + 8 > table.length) break
      const platform = u16(table, record)
      const encoding = u16(table, record + 2)
      const offset = u32(table, record + 4)
      if (offset <= 0 || offset >= table.length) continue
      const format = u16(table, offset)
      const score = (platform === 3 && encoding === 10 ? 3 : 0)
        + (platform === 3 && encoding === 1 ? 2 : 0)
        + (platform === 0 ? 1 : 0)
      candidates.push({ offset, format, score })
    }
    candidates.sort((a, b) => b.score - a.score)

    const gidToChar = new Map()
    for (const candidate of candidates) {
      const parsed = candidate.format === 12
        ? parseFormat12(table, candidate.offset)
        : candidate.format === 4 ? parseFormat4(table, candidate.offset) : new Map()
      if (!parsed.size) continue
      for (const [gid, char] of parsed) if (!gidToChar.has(gid)) gidToChar.set(gid, char)
      if (gidToChar.size >= maxEntries) break
    }

    const result = Object.create(null)
    for (const [gid, char] of gidToChar) {
      result[`${(gid >> 8) & 0xff},${gid & 0xff}`] = char
    }
    return result
  } catch {
    return {}
  }
}
