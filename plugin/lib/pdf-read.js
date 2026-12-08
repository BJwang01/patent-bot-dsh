/**
 * 零依赖 PDF 文本提取（只读"文本层"）。
 *
 * 支持：
 * - 未压缩 / FlateDecode 流；跳过图片 XObject
 * - 对象流（/Type /ObjStm）：现代 PDF 把字体字典压在里面
 * - 文本算子 Tj、TJ、'、T*；字面量与十六进制字符串
 * - 字体编码：ToUnicode CMap（bfchar/bfrange）、/Encoding /Differences 字形名
 * - 十六进制串在 BOM / 明显 0x00 / 字形可用时按 UTF-16BE 解
 *
 * 不支持（明确报错）：
 * - 扫描件/图片 PDF；加密 PDF；无 ToUnicode 也无 Differences 的 CID 字体
 * - 用"看起来像乱码"的质量门挡住不可信文本，避免污染后续 LLM 解析
 */
import zlib from 'node:zlib'
import { invertTrueTypeCMap } from './ttf-cmap.js'
import { invertCffCMap } from './cff-cmap.js'
import { glyphNameToUnicode } from './glyph-names.js'
export { glyphNameToUnicode } from './glyph-names.js'

const MAX_TEXT = 200_000

/* ------------------------------------------------------------------ 字形名 */

/** 解析字体 /Encoding 的 Differences：码位 → 字形名 */
export function parseDifferences(body, objects) {
  let text = String(body ?? '')
  let inline = /\/Differences\s*\[([\s\S]*?)\]/.exec(text)
  if (!inline) {
    const ref = /\/Encoding\s+(\d+)\s+0\s+R/.exec(text)
    if (ref && objects && objects.has(Number(ref[1]))) {
      text = objects.get(Number(ref[1]))
      inline = /\/Differences\s*\[([\s\S]*?)\]/.exec(text)
    }
  }
  if (!inline) return null
  const map = Object.create(null)
  let code = 0
  for (const token of inline[1].matchAll(/\/([^\s\]]+)|(\d+)/g)) {
    if (token[2] !== undefined) { code = Number(token[2]); continue }
    const char = glyphNameToUnicode(token[1])
    if (char) map[code] = char
    code += 1
  }
  return Object.keys(map).length ? map : null
}

/* ---------------------------------------------------------------- ToUnicode */

/** 解析 ToUnicode CMap：<src> <dst> 与 <lo> <hi> <dstStart> */
export function parseCMap(text) {
  const map = Object.create(null)
  const hexToInt = hex => parseInt(hex.replace(/\s+/g, ''), 16)
  const bytes = hex => {
    const clean = hex.replace(/\s+/g, '')
    const out = []
    for (let i = 0; i + 2 <= clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16))
    return out
  }
  for (const block of String(text ?? '').matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>/g)) {
      const dst = bytes(pair[2])
      map[bytes(pair[1]).join(',')] = decodeUtf16BE(dst) || String.fromCharCode(hexToInt(pair[2]))
    }
  }
  for (const block of String(text ?? '').matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const range of block[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>/g)) {
      const lo = hexToInt(range[1])
      const hi = hexToInt(range[2])
      const dst = bytes(range[3])
      const base = dst.length > 2 ? dst[dst.length - 2] * 256 + dst[dst.length - 1] : hexToInt(range[3])
      const width = bytes(range[1]).length
      for (let code = lo; code <= hi && code - lo < 512; code += 1) {
        const srcBytes = []
        for (let i = width - 1; i >= 0; i -= 1) srcBytes.push((code >> (i * 8)) & 0xff)
        map[srcBytes.join(',')] = String.fromCodePoint(base + (code - lo))
      }
    }
  }
  return map
}

/* ------------------------------------------------------------------- 解码 */

function decodeUtf16BE(byteArray) {
  if (!byteArray.length) return ''
  const buffer = Buffer.from(byteArray)
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const body = buffer.slice(2)
    const swapped = Buffer.alloc(body.length)
    for (let i = 0; i + 1 < body.length; i += 2) {
      swapped[i] = body[i + 1]
      swapped[i + 1] = body[i]
    }
    return swapped.toString('utf16le')
  }
  const swapped = Buffer.alloc(buffer.length)
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    swapped[i] = buffer[i + 1]
    swapped[i + 1] = buffer[i]
  }
  return swapped.toString('utf16le')
}

function decodeBytes(byteArray, cmap, options = {}) {
  if (!byteArray || !byteArray.length) return ''
  if (cmap && Object.keys(cmap).length) {
    for (const width of [2, 1]) {
      let out = ''
      let ok = true
      for (let i = 0; i + width <= byteArray.length; i += width) {
        const key = byteArray.slice(i, i + width).join(',')
        if (cmap[key] !== undefined) out += cmap[key]
        else { ok = false; break }
      }
      if (ok && out) return out
    }
  }
  const hasBom = byteArray.length >= 2 && byteArray[0] === 0xfe && byteArray[1] === 0xff
  const hasZero = byteArray.some((value, index) => index % 2 === 1 && value === 0)
  const mayBeUtf16 = (options.hexToken || hasBom || hasZero) && byteArray.length >= 4
  if (mayBeUtf16 && byteArray.length % 2 === 0) {
    const decoded = decodeUtf16BE(byteArray)
    if (decoded && !/\uFFFD/.test(decoded)) return decoded
  }
  return Buffer.from(byteArray).toString('latin1')
}

/* ------------------------------------------------------------- 对象与内容流 */

/** 解析 /Type /ObjStm：把压进对象流的对象加进 objects 表 */
export function readObjectStream(stream, objects) {
  const count = Number(/\/N\s+(\d+)/.exec(stream.dict)?.[1] ?? 0)
  const first = Number(/\/First\s+(\d+)/.exec(stream.dict)?.[1] ?? 0)
  if (!count || !first) return
  const header = stream.text.slice(0, first)
  const pairs = [...header.matchAll(/(\d+)\s+(\d+)/g)].slice(0, count)
    .map(match => ({ num: Number(match[1]), offset: Number(match[2]) }))
  if (!pairs.length) return
  for (let i = 0; i < pairs.length; i += 1) {
    const start = first + pairs[i].offset
    const end = i + 1 < pairs.length ? first + pairs[i + 1].offset : stream.text.length
    const body = stream.text.slice(start, end).trim()
    if (body && !objects.has(pairs[i].num)) objects.set(pairs[i].num, body)
  }
}

/**
 * 按字体解析字符映射。不同字体复用同样码位，合并全部 CMap 会让字全错，
 * 因此：字体对象 → ToUnicode + Differences，资源表 → 字体名。
 */
export function buildFontCMaps(raw, streams, prebuiltObjects = null) {
  const objects = prebuiltObjects ?? new Map()
  if (!prebuiltObjects) {
    for (const match of raw.matchAll(/(\d+)\s+\d+\s+obj([\s\S]*?)endobj/g)) {
      objects.set(Number(match[1]), match[2])
    }
  }
  for (const stream of streams) {
    if (/\/Type\s*\/ObjStm/.test(stream.dict)) readObjectStream(stream, objects)
  }

  const cmapByObj = new Map()
  for (const stream of streams) {
    if (/beginbfchar|beginbfrange/.test(stream.text)) cmapByObj.set(stream.obj, parseCMap(stream.text))
  }

  const streamByObj = new Map()
  for (const stream of streams) streamByObj.set(stream.obj, stream)

  const refBody = num => objects.get(Number(num)) ?? ''
  const refStream = num => streamByObj.get(Number(num)) ?? null

  /** 顺着 FontDescriptor / DescendantFonts 找到嵌入字体程序（FontFile2/3） */
  const fontProgramOf = fontBody => {
    const candidates = [fontBody]
    const descendant = /\/DescendantFonts\s*\[\s*(\d+)\s+0\s+R/.exec(fontBody)
    if (descendant) candidates.push(refBody(descendant[1]))
    for (const body of candidates) {
      const descriptorRef = /\/FontDescriptor\s+(\d+)\s+0\s+R/.exec(body)
      if (!descriptorRef) continue
      const descriptor = refBody(descriptorRef[1])
      for (const kind of ['FontFile2', 'FontFile3']) {
        const fileRef = new RegExp('\\/' + kind + '\\s+(\\d+)\\s+0\\s+R').exec(descriptor)
        if (!fileRef) continue
        const stream = refStream(fileRef[1])
        if (!stream || !stream.buffer || stream.buffer.length <= 16) continue
        const subtype = /\/Subtype\s*\/([A-Za-z0-9]+)/.exec(stream.dict)?.[1] ?? ''
        return { kind, subtype, buffer: stream.buffer }
      }
    }
    return null
  }

  const fontCmap = new Map()
  for (const [num, body] of objects) {
    const merged = Object.create(null)
    const diffs = parseDifferences(body, objects)
    if (diffs) Object.assign(merged, diffs)
    const ref = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(body)
    if (ref) {
      const map = cmapByObj.get(Number(ref[1]))
      if (map) Object.assign(merged, map)
    }
    // 字体程序反查：ToUnicode/Differences 优先，缺的字符用 GID→Unicode 补
    const program = fontProgramOf(body)
    if (program) {
      const inverted = program.kind === 'FontFile3'
        ? invertCffCMap(program.buffer)
        : invertTrueTypeCMap(program.buffer)
      for (const [key, char] of Object.entries(inverted)) {
        if (merged[key] === undefined) merged[key] = char
      }
    }
    if (Object.keys(merged).length) fontCmap.set(num, merged)
  }

  const byFont = Object.create(null)
  for (const body of objects.values()) {
    const fontDict = /\/Font\s*<<([\s\S]*?)>>/.exec(body)
    if (!fontDict) continue
    for (const pair of fontDict[1].matchAll(/\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g)) {
      const map = fontCmap.get(Number(pair[2]))
      if (map) byFont[pair[1]] = map
    }
  }

  // 只有一个 CMap 且没有字体资源表（极简 PDF / 单字体文档）：直接当全局映射
  const fallback = Object.create(null)
  if (!Object.keys(byFont).length && cmapByObj.size === 1) {
    Object.assign(fallback, [...cmapByObj.values()][0])
  }

  return {
    byFont,
    fallback,
    fonts: Object.keys(byFont).length,
    cmaps: cmapByObj.size,
  }
}

/* ---------------------------------------------------------------- 文本抽取 */

/** 从内容流里抽文本 */
export function extractTextFromContent(content, cmaps = null) {
  const text = String(content ?? '')
  const byFont = cmaps && cmaps.byFont ? cmaps.byFont : Object.create(null)
  const fallback = cmaps && cmaps.fallback ? cmaps.fallback : null
  let activeCmap = fallback
  let out = ''

  const pushLiteral = raw => {
    out += decodeBytes([...Buffer.from(unescapePdfString(raw), 'latin1')], activeCmap, { hexToken: false })
  }
  const pushHex = hex => {
    const clean = hex.replace(/[^0-9A-Fa-f]/g, '')
    const bytes = []
    for (let i = 0; i + 2 <= clean.length; i += 2) bytes.push(parseInt(clean.slice(i, i + 2), 16))
    out += decodeBytes(bytes, activeCmap, { hexToken: true })
  }

  const tokenRe = /\/([A-Za-z0-9]+)\s+[-\d.]+\s+Tf|\((?:\\.|[^\\()])*\)\s*Tj|<([0-9A-Fa-f\s]+)>\s*Tj|\[([\s\S]*?)\]\s*TJ|\((?:\\.|[^\\()])*\)\s*'|T\*|ET/g
  for (const match of text.matchAll(tokenRe)) {
    const raw = match[0]
    if (raw.endsWith('Tf')) {
      activeCmap = byFont[match[1]] ?? fallback
      continue
    }
    if (raw.endsWith('Tj') && raw.startsWith('(')) pushLiteral(raw.slice(1, raw.lastIndexOf(')')))
    else if (raw.endsWith('Tj') && raw.startsWith('<')) pushHex(match[2] ?? '')
    else if (raw.endsWith('TJ')) {
      for (const part of (match[3] ?? '').matchAll(/\((?:\\.|[^\\()])*\)|<([0-9A-Fa-f\s]+)>/g)) {
        if (part[0].startsWith('(')) pushLiteral(part[0].slice(1, -1))
        else pushHex(part[1] ?? '')
      }
    } else if (raw.endsWith("'")) {
      pushLiteral(raw.slice(1, raw.lastIndexOf(')')))
      out += '\n'
    } else if (raw === 'T*') out += '\n'
    else if (raw === 'ET') out += '\n'
  }
  return out
}

function unescapePdfString(text) {
  return String(text ?? '').replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_m, code) => {
    switch (code) {
      case 'n': return '\n'
      case 'r': return '\r'
      case 't': return '\t'
      case 'b': return '\b'
      case 'f': return '\f'
      case '(': return '('
      case ')': return ')'
      case '\\': return '\\'
      default: return String.fromCharCode(parseInt(code, 8))
    }
  })
}

function inflate(data) {
  try { return zlib.inflateSync(data) } catch { /* 试 raw */ }
  try { return zlib.inflateRawSync(data) } catch { return null }
}


/** 清掉子集字体解不出时产生的单字符碎片（如 "3 5 2 ' 8 & 7"） */
export function cleanExtractedText(text) {
  return String(text ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .split('\n')
    .map(line => {
      // 子集字体解不出时会出现 "3 5 2 ' 8 & 7" 这类单字符碎片：连续 4 个以上才丢，
      // 少于 4 个的保留（否则会把 "2026 年 11 月" 里的单个字也当垃圾）
      const tokens = line.split(/\s+/).filter(Boolean)
      const kept = []
      let run = []
      const flush = () => {
        if (run.length >= 4) run = []
        kept.push(...run)
        run = []
      }
      for (const token of tokens) {
        if (token.length === 1) run.push(token)
        else { flush(); kept.push(token) }
      }
      flush()
      return kept.join(' ').replace(/\s{2,}/g, ' ').trim()
    })
    .filter(line => line.length > 0)
    .join('\n')
}

/** 判断文本是否像"编码没解对"的乱码（单字符碎片 + 无中文） */
export function looksGarbled(text) {
  const value = String(text ?? '')
  if (!value) return true
  const cjk = (value.match(/[\u4E00-\u9FFF]/g) ?? []).length
  const tokens = value.split(/\s+/).filter(Boolean)
  if (!tokens.length) return true
  const single = tokens.filter(token => token.length === 1).length
  const singleRatio = single / tokens.length
  const printable = (value.match(/[\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEFA-Za-z0-9\s.,;:!?'"()\-]/g) ?? []).length
  const printableRatio = printable / value.length
  if (singleRatio > 0.5 && cjk < 5) return true
  if (printableRatio < 0.6) return true
  return false
}

/** 读取 PDF 文本 */
export function readPdf(buffer) {
  try {
    const bin = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
    if (bin.length < 8) return { ok: false, error: 'PDF 内容为空或过短' }
    if (bin.slice(0, 5).toString('latin1') !== '%PDF-') {
      return { ok: false, error: '不是有效的 PDF（缺少 %PDF- 文件头）' }
    }
    const head = bin.slice(0, Math.min(bin.length, 8192)).toString('latin1')
    if (/\/Encrypt\s/.test(head)) return { ok: false, error: 'PDF 已加密，暂不支持' }

    const raw = bin.toString('latin1')

    // 先建对象表：/Length 常是间接引用（/Length 1946 0 R），必须先查到它才能精确切片
    const objectBodies = new Map()
    for (const hit of raw.matchAll(/(\d+)\s+\d+\s+obj([\s\S]*?)endobj/g)) {
      objectBodies.set(Number(hit[1]), hit[2])
    }
    const resolveLength = dict => {
      const direct = /\/Length\s+(\d+)(?!\s+0\s+R)/.exec(dict)
      if (direct) return Number(direct[1])
      const indirect = /\/Length\s+(\d+)\s+0\s+R/.exec(dict)
      if (!indirect) return 0
      const body = objectBodies.get(Number(indirect[1]))
      return body ? Number(String(body).trim().match(/^\d+/)?.[0] ?? 0) : 0
    }

    // 逐个对象头扫描（不依赖前一个流是否正确），避免某个 /Length 异常导致整体错位
    const streams = []
    const headerRe = /(\d+)\s+(\d+)\s+obj/g
    let header
    while ((header = headerRe.exec(raw))) {
      const bodyStart = header.index + header[0].length
      const streamAt = raw.indexOf('stream', bodyStart)
      if (streamAt < 0) break
      const dict = raw.slice(bodyStart, streamAt)
      if (dict.includes('endobj')) continue
      if (!/^\s*<</.test(dict)) continue
      let dataStart = streamAt + 'stream'.length
      if (raw[dataStart] === '\r') dataStart += 1
      if (raw[dataStart] === '\n') dataStart += 1

      const declared = resolveLength(dict)
      let end
      if (declared > 0 && dataStart + declared <= raw.length) {
        end = dataStart + declared
        headerRe.lastIndex = end
      } else {
        end = raw.indexOf('endstream', dataStart)
        if (end < 0) break
        headerRe.lastIndex = end + 'endstream'.length
      }

      if (/\/Subtype\s*\/Image/.test(dict)) continue
      let data = bin.slice(dataStart, end)
      if (/\/FlateDecode/.test(dict)) {
        const inflated = inflate(data)
        if (!inflated) continue
        data = inflated
      }
      streams.push({ obj: Number(header[1]), dict, text: data.toString('latin1'), buffer: data })
    }

    if (!streams.length) return { ok: false, error: 'PDF 里没有可读的数据流（可能是扫描件）' }

    const cmaps = buildFontCMaps(raw, streams, objectBodies)
    const chunks = []
    for (const stream of streams) {
      if (/beginbfchar|beginbfrange/.test(stream.text)) continue
      if (!/\bTj\b|\bTJ\b|\bT\*/.test(stream.text)) continue
      const text = extractTextFromContent(stream.text, cmaps)
      if (text.trim()) chunks.push(text.trim())
    }

    const merged = cleanExtractedText(chunks.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim())
    if (!merged) return { ok: false, error: 'PDF 里没有文本层（可能是扫描件或纯图片）' }
    if (looksGarbled(merged)) {
      return {
        ok: false,
        error: 'PDF 字体编码无法可靠解析（既无 ToUnicode 也无可用 Differences），已跳过以免产生乱码',
        raw: merged.slice(0, 500),
      }
    }
    return {
      ok: true,
      text: merged.slice(0, MAX_TEXT),
      hasCMap: cmaps.fonts > 0,
      fonts: cmaps.fonts,
      cmapStreams: cmaps.cmaps,
    }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}
