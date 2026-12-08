// 构造最小 CFF 字体程序（/Subtype /Type1C），用于 FontFile3 测试
// 3 个字形：GID0=.notdef，GID1=SID34('A')，GID2=自定义 'uni4E2D'

function int5(value) {
  const buffer = Buffer.alloc(5)
  buffer[0] = 29
  buffer.writeInt32BE(value, 1)
  return buffer
}

function index(items) {
  const count = items.length
  if (!count) return Buffer.from([0, 0])
  const offSize = 1
  const header = Buffer.alloc(3)
  header.writeUInt16BE(count, 0)
  header[2] = offSize
  const offsets = []
  let running = 1
  for (const item of items) {
    offsets.push(running)
    running += item.length
  }
  offsets.push(running)
  const offsetBytes = Buffer.from(offsets)
  return Buffer.concat([header, offsetBytes, ...items])
}

export function buildCff({ customName = 'uni4E2D' } = {}) {
  const nameIndex = index([Buffer.from('Test', 'latin1')])

  // 固定 5 字节数字，保证 Top DICT 长度可预测
  const dictLength = 5 + 1 + 5 + 1
  const header = Buffer.from([1, 0, 4, 1])

  const topDictIndexLength = 3 + 2 + dictLength
  const stringIndexLength = 3 + 2 + Buffer.byteLength(customName, 'latin1')
  const charsetOffset = header.length + nameIndex.length + topDictIndexLength + stringIndexLength
  const charset = Buffer.concat([
    Buffer.from([0]), // format 0
    Buffer.from([0, 0]), // GID1 → SID 0（.notdef，占位，稍后覆盖）
    Buffer.from([0x01, 0x87]), // GID2 → SID 391（自定义字符串起点）
  ])
  // GID1 的 SID = 34（'A'）
  charset.writeUInt16BE(34, 1)

  const charStringsOffset = charsetOffset + charset.length
  const charStrings = index([Buffer.from([14]), Buffer.from([14]), Buffer.from([14])])

  const topDict = Buffer.concat([
    int5(charsetOffset), Buffer.from([15]),
    int5(charStringsOffset), Buffer.from([17]),
  ])
  const topDictIndex = index([topDict])
  const stringIndex = index([Buffer.from(customName, 'latin1')])

  return Buffer.concat([header, nameIndex, topDictIndex, stringIndex, charset, charStrings])
}
