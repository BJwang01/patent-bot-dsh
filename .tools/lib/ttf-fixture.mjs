// 构造最小 TrueType 字体程序（只含 cmap 表），供测试使用
// 目的：模拟"子集字体把字符画成 GID"的真实场景

function u16(value) {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16BE(value & 0xffff, 0)
  return buffer
}
function u32(value) {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32BE(value >>> 0, 0)
  return buffer
}

/** format 4 子表：segments = [{ start, end, delta }] */
function format4(segments) {
  const segCount = segments.length
  const body = []
  body.push(u16(4), u16(0), u16(0)) // format, length(占位), language
  body.push(u16(segCount * 2), u16(0), u16(0), u16(0)) // segCountX2, searchRange, entrySelector, rangeShift
  for (const seg of segments) body.push(u16(seg.end))
  body.push(u16(0)) // reservedPad
  for (const seg of segments) body.push(u16(seg.start))
  for (const seg of segments) body.push(u16(seg.delta))
  for (let i = 0; i < segCount; i += 1) body.push(u16(0)) // idRangeOffset
  const buffer = Buffer.concat(body)
  buffer.writeUInt16BE(buffer.length, 2) // 回填 length
  return buffer
}

/** format 12 子表：groups = [{ start, end, startGid }] */
function format12(groups) {
  const header = Buffer.concat([
    u16(12), u16(0), u32(16 + groups.length * 12), u32(0), u32(groups.length),
  ])
  const body = groups.map(group => Buffer.concat([u32(group.start), u32(group.end), u32(group.startGid)]))
  return Buffer.concat([header, ...body])
}

/**
 * 生成最小 TrueType：
 * - format4Segments：BMP 映射
 * - format12Groups：扩展区映射
 */
export function buildTrueType({ format4Segments = [], format12Groups = [] } = {}) {
  const cmapRecords = []
  const subtables = []
  let offset = 4 + 8 * ((format4Segments.length ? 1 : 0) + (format12Groups.length ? 1 : 0))
  if (format4Segments.length) {
    const sub = format4(format4Segments)
    cmapRecords.push({ platform: 3, encoding: 1, offset })
    subtables.push(sub)
    offset += sub.length
  }
  if (format12Groups.length) {
    const sub = format12(format12Groups)
    cmapRecords.push({ platform: 3, encoding: 10, offset })
    subtables.push(sub)
    offset += sub.length
  }

  const cmapHeader = Buffer.concat([u16(0), u16(cmapRecords.length)])
  const records = cmapRecords.map(record => Buffer.concat([
    u16(record.platform), u16(record.encoding), u32(record.offset),
  ]))
  const cmap = Buffer.concat([cmapHeader, ...records, ...subtables])

  const tableRecordOffset = 12 + 16
  const sfntHeader = Buffer.concat([
    u32(0x00010000), u16(1), u16(16), u16(0), u16(0),
  ])
  const tableRecord = Buffer.concat([
    Buffer.from('cmap', 'latin1'), u32(0), u32(tableRecordOffset), u32(cmap.length),
  ])
  return Buffer.concat([sfntHeader, tableRecord, cmap])
}
