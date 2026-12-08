/**
 * 国知局批量数据（CN-PA-TXTS-10-A 等）导入与本地检索。
 *
 * 只依赖 node 内置：zip 解压用 node:zlib 的 inflateRawSync，XML 用轻量提取，
 * 不引入第三方解析器。定位是"先把几个月数据跑通"：
 * - 入库：公开号 / 标题 / 摘要 / 权利要求 / 说明书 / 申请人 / IPC / 公开日
 * - 检索：标题、摘要、权利要求、说明书 LIKE 组合（可后续换 FTS5）
 * - 入库到案件：复用 db.addSearchHit 与 search_report 产物
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import * as store from './db.js'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS patents (
  pub_no TEXT PRIMARY KEY,
  kind TEXT,
  title TEXT,
  abstract TEXT,
  claims TEXT,
  description TEXT,
  applicant TEXT,
  ipc TEXT,
  pub_date TEXT,
  source_file TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_patents_pub_date ON patents(pub_date);
CREATE TABLE IF NOT EXISTS bulk_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT,
  files INTEGER DEFAULT 0,
  docs INTEGER DEFAULT 0,
  skipped INTEGER DEFAULT 0,
  error TEXT,
  created_at TEXT
);
`

function ready() {
  const conn = store.open()
  conn.exec(SCHEMA)
  return conn
}

/* ------------------------------------------------------------------ zip */

const SIG = {
  eocd: 0x06054b50,
  eocd64: 0x06064b50,
  locator64: 0x07064b50,
  central: 0x02014b50,
  local: 0x04034b50,
}

/** 分卷命名：`20261201.z01` / `20261201.z11` / `20261201.zip` → 公共前缀 `20261201` */
const VOLUME_RE = /^(.*)\.z(\d{2,})$/i

/**
 * 分卷包按全局偏移随机读：国知局一天的数据是十几个 1 GB 分卷（.z01～.zN + .zip），
 * 整包读进内存既放不下（>4 GB）也没必要——只读中央目录和当前这一篇。
 */
function fileSource(paths) {
  const sizes = paths.map(file => fs.statSync(file).size)
  const starts = []
  let total = 0
  for (const size of sizes) { starts.push(total); total += size }
  const handles = new Map()
  const handle = file => {
    if (!handles.has(file)) handles.set(file, fs.openSync(file, 'r'))
    return handles.get(file)
  }
  const read = (offset, length) => {
    const end = Math.min(total, offset + length)
    if (end <= offset) return Buffer.alloc(0)
    const out = Buffer.alloc(end - offset)
    let cursor = offset
    let written = 0
    for (let i = 0; i < paths.length && cursor < end; i += 1) {
      const start = starts[i]
      const stop = start + sizes[i]
      if (cursor >= stop) continue
      const take = Math.min(stop - cursor, end - cursor)
      fs.readSync(handle(paths[i]), out, written, take, cursor - start)
      cursor += take
      written += take
    }
    return out
  }
  return {
    size: total,
    starts,
    sizes,
    read,
    close: () => {
      for (const fd of handles.values()) { try { fs.closeSync(fd) } catch { /* 已关闭 */ } }
      handles.clear()
    },
  }
}

function bufferSource(buffer) {
  return {
    size: buffer.length,
    starts: [0],
    sizes: [buffer.length],
    read: (offset, length) => buffer.subarray(offset, Math.min(buffer.length, offset + length)),
    close: () => {},
  }
}

function zip64Extra(extra) {
  let p = 0
  while (p + 4 <= extra.length) {
    const id = extra.readUInt16LE(p)
    const size = extra.readUInt16LE(p + 2)
    const body = extra.subarray(p + 4, p + 4 + size)
    p += 4 + size
    if (id === 0x0001) return body
  }
  return null
}

/** 从尾部找 EOCD；字段被 ZIP64 占位时转到 ZIP64 EOCD 记录。 */
function findEndRecord(reader) {
  const span = Math.min(reader.size, 66022)
  const start = reader.size - span
  const tail = reader.read(start, span)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) === SIG.eocd) { eocd = i; break }
  }
  if (eocd < 0) {
    throw new Error('ZIP 不完整：找不到中央目录（下载被截断，或分卷没下齐：需要 .z01～.zN 与 .zip 全部卷）')
  }
  let count = tail.readUInt16LE(eocd + 10)
  let cdSize = tail.readUInt32LE(eocd + 12)
  let cdOffset = tail.readUInt32LE(eocd + 16)
  // 分卷（spanned）zip：中央目录在最后一卷，偏移是**相对该卷**的
  let thisDisk = tail.readUInt16LE(eocd + 4)
  let cdDisk = tail.readUInt16LE(eocd + 6)
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const absolute = start + eocd
    if (absolute >= 20) {
      const locator = reader.read(absolute - 20, 20)
      if (locator.length === 20 && locator.readUInt32LE(0) === SIG.locator64) {
        const offset = Number(locator.readBigUInt64LE(8))
        const record = reader.read(offset, 56)
        if (record.length >= 56 && record.readUInt32LE(0) === SIG.eocd64) {
          thisDisk = Number(record.readUInt32LE(16))
          cdDisk = Number(record.readUInt32LE(20))
          count = Number(record.readBigUInt64LE(32))
          cdSize = Number(record.readBigUInt64LE(40))
          cdOffset = Number(record.readBigUInt64LE(48))
        }
      }
    }
  }
  return { count, cdOffset, cdSize, thisDisk, cdDisk }
}

/** 只解析中央目录（不读正文），正文按需再读。 */
function readDirectory(reader) {
  const { count, cdOffset, cdSize, cdDisk } = findEndRecord(reader)
  const diskBase = reader.starts?.[cdDisk] ?? 0
  let directory = diskBase ? reader.read(diskBase + cdOffset, cdSize) : reader.read(cdOffset, cdSize)
  // 少数工具即使分卷也写全局偏移：按卷起点读不到中央目录时回退到全局偏移
  if (directory.length < 4 || directory.readUInt32LE(0) !== SIG.central) {
    directory = reader.read(cdOffset, cdSize)
  }
  const entries = []
  let p = 0
  for (let i = 0; i < count && p + 46 <= directory.length; i += 1) {
    if (directory.readUInt32LE(p) !== SIG.central) break
    const method = directory.readUInt16LE(p + 10)
    let compressed = directory.readUInt32LE(p + 20)
    let uncompressed = directory.readUInt32LE(p + 24)
    const nameLen = directory.readUInt16LE(p + 28)
    const extraLen = directory.readUInt16LE(p + 30)
    const commentLen = directory.readUInt16LE(p + 32)
    let localOffset = directory.readUInt32LE(p + 42)
    let diskStart = directory.readUInt16LE(p + 34)
    const name = directory.toString('utf8', p + 46, p + 46 + nameLen)
    const extra = directory.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen)
    p += 46 + nameLen + extraLen + commentLen
    // ZIP64：0xFFFFFFFF 的字段，真实值在 0x0001 扩展里，顺序是未压缩大小、压缩大小、本地头偏移、起始卷号
    if (compressed === 0xffffffff || uncompressed === 0xffffffff || localOffset === 0xffffffff || diskStart === 0xffff) {
      const zip64 = zip64Extra(extra)
      if (zip64) {
        let cursor = 0
        const take = () => {
          if (cursor + 8 > zip64.length) return null
          const value = Number(zip64.readBigUInt64LE(cursor))
          cursor += 8
          return value
        }
        if (uncompressed === 0xffffffff) { const value = take(); if (value !== null) uncompressed = value }
        if (compressed === 0xffffffff) { const value = take(); if (value !== null) compressed = value }
        if (localOffset === 0xffffffff) { const value = take(); if (value !== null) localOffset = value }
        if (diskStart === 0xffff && cursor + 4 <= zip64.length) { diskStart = zip64.readUInt32LE(cursor); cursor += 4 }
      }
    }
    // 分卷 zip：每个条目的本地头偏移**相对起始卷**；单卷时 starts=[0]，退化为全局偏移
    const diskBase = reader.starts?.[diskStart] ?? 0
    let absolute = diskBase + localOffset
    if (diskBase > 0) {
      const probe = reader.read(absolute, 4)
      if (probe.length < 4 || probe.readUInt32LE(0) !== SIG.local) absolute = localOffset
    }
    entries.push({ name, method, compressed, uncompressed, localOffset, absolute })
  }
  return entries
}

/**
 * 打开一个归档：传 Buffer（内存里的小包）或路径数组（单文件 / 分卷）。
 * 返回的 `entries` 只有元数据；`read(entry)` 才真正解压一条。
 */
export function openArchive(source) {
  const reader = Array.isArray(source)
    ? fileSource(source)
    : typeof source === 'string'
      ? fileSource([source])
      : (source && typeof source.read === 'function' && typeof source.size === 'number' ? source : bufferSource(source))
  const entries = readDirectory(reader)
  const dataStartOf = entry => {
    const start = entry.absolute ?? entry.localOffset
    const head = reader.read(start, 30)
    if (head.length < 30 || head.readUInt32LE(0) !== SIG.local) throw new Error(`本地头损坏：${entry.name}`)
    return start + 30 + head.readUInt16LE(26) + head.readUInt16LE(28)
  }
  return {
    size: reader.size,
    entries,
    /**
     * 嵌套 zip 常见 STORE（未压缩）：直接给一个"窗口视图"，避免把 1 GB 的子包整体读进内存。
     * 压缩过的子包返回 null，调用方退回到解压成 Buffer 的路径。
     */
    windowFor(entry) {
      if (entry.method !== 0) return null
      const dataStart = dataStartOf(entry)
      const length = entry.compressed
      return {
        size: length,
        starts: [0],
        sizes: [length],
        read: (offset, want) => reader.read(dataStart + offset, Math.min(want, Math.max(0, length - offset))),
        close: () => {},
      }
    },
    read(entry) {
      const start = entry.absolute ?? entry.localOffset
      const head = reader.read(start, 30)
      if (head.length < 30 || head.readUInt32LE(0) !== SIG.local) throw new Error(`本地头损坏：${entry.name}`)
      const nameLen = head.readUInt16LE(26)
      const extraLen = head.readUInt16LE(28)
      let compressed = entry.compressed
      if (compressed === 0xffffffff) {
        const zip64 = zip64Extra(reader.read(start + 30 + nameLen, extraLen))
        if (zip64 && zip64.length >= 16) compressed = Number(zip64.readBigUInt64LE(8))
      }
      const dataStart = start + 30 + nameLen + extraLen
      const raw = reader.read(dataStart, compressed)
      const data = entry.method === 0 ? raw : zlib.inflateRawSync(raw)
      if (entry.uncompressed && data.length !== entry.uncompressed) throw new Error(`解压后大小不符：${entry.name}`)
      return data
    },
    close() { reader.close() },
  }
}

/**
 * 一次性读出归档里的条目（内存版，给小包与测试用）。
 * 默认只返回 .xml；`all: true` 时连嵌套 .zip 一起返回。
 */
export function readZip(buffer, { all = false } = {}) {
  const archive = openArchive(buffer)
  const files = []
  for (const entry of archive.entries) {
    if (entry.name.endsWith('/')) continue
    const isXml = /\.xml$/i.test(entry.name)
    const isZip = /\.zip$/i.test(entry.name)
    if (!isXml && !(all && isZip)) continue
    if (!Number.isFinite(entry.compressed) || entry.compressed <= 0) continue
    try {
      files.push({ name: entry.name, data: archive.read(entry) })
    } catch { /* 跳过坏条目 */ }
  }
  return files
}

/* ------------------------------------------------------------------ xml */

function strip(text) {
  return String(text ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function extract(xml, tag) {
  // 容忍命名空间前缀：真实国知局 XML 全用 base:/business: 前缀
  const match = String(xml ?? '').match(new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, 'i'))
  return match ? match[1] : ''
}

function extractAll(xml, tag) {
  const results = []
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, 'gi')
  let match = pattern.exec(String(xml ?? ''))
  while (match) { results.push(match[1]); match = pattern.exec(String(xml ?? '')) }
  return results
}

/** 带属性的元素块，容忍命名空间前缀（`business:Claims` 与 `claims` 同名）。 */
function blocks(xml, tag) {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b([^>]*)>([\\s\\S]*?)</(?:[\\w.-]+:)?${tag}>`, 'gi')
  const out = []
  let match = pattern.exec(String(xml ?? ''))
  while (match) {
    out.push({ attrs: match[1] ?? '', inner: match[2] ?? '' })
    match = pattern.exec(String(xml ?? ''))
  }
  return out
}

function firstBlock(xml, tag) {
  return blocks(xml, tag)[0] ?? null
}

function toIsoDate(raw) {
  return /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw
}

/** 文档根标签：真实国知局 TXTS 用商业 schema，历史自造 fixture 用 cn-patent-document。 */
const DOC_ROOTS = ['PatentDocumentAndRelated', 'cn-patent-document']

/** 嵌套 zip 最大递归层数（国知局包实际只有外层 → DATA/*.zip 两层）。 */
const MAX_NESTING = 4

function documentRootOf(xml) {
  const text = String(xml ?? '')
  for (const root of DOC_ROOTS) {
    if (new RegExp(`<(?:(?:[\\w.-]+):)?${root}\\b`, 'i').test(text)) return root
  }
  return null
}

/** 把一个 xml 文本切成若干篇文档（一个文件里可能拼了多篇）。 */
function splitDocuments(xml) {
  const text = String(xml ?? '')
  const root = documentRootOf(text)
  if (!root) return []
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${root}\\b[^>]*>[\\s\\S]*?</(?:[\\w.-]+:)?${root}>`, 'gi')
  const found = text.match(pattern) ?? []
  return found.filter(block => documentRootOf(block))
}

/**
 * 解析一篇文档。按根标签分派两种结构：
 * - 国知局 TXTS 商业 schema V2.2.x：`<business:PatentDocumentAndRelated>`（business:/base: 前缀）
 * - ST.36 风格：`<cn-patent-document>`（历史 fixture 与自造样本）
 */
export function parseDocument(xml) {
  if (/<(?:[\w.-]+:)?PatentDocumentAndRelated\b/i.test(String(xml ?? ''))) return parseSipoDocument(xml)
  return parseLegacyDocument(xml)
}

/** 国知局商业 schema V2.2.x：真实 CN-PA-TXTS 包里的文档结构。 */
function parseSipoDocument(xml) {
  const references = blocks(xml, 'PublicationReference')
  // original 与 standard 两份并列；取 standard，其 DocNumber 不带申请号的点号
  const reference = references.find(item => /dataFormat\s*=\s*"standard"/i.test(item.attrs)) ?? references[0]
  if (!reference) return null
  const docNumber = strip(extract(reference.inner, 'DocNumber'))
  const kind = strip(extract(reference.inner, 'Kind'))
  if (!docNumber) return null
  const prefix = /^[A-Z]{2}/.test(docNumber) ? '' : 'CN'
  const pubNo = (prefix + docNumber + kind).replace(/\s+/g, '').toUpperCase()
  if (!/\d{6,}/.test(pubNo)) return null
  const ipc = blocks(xml, 'ClassificationIPCR')
    .map(block => strip(extract(block.inner, 'Text')))
    .filter(Boolean)
  // 申请人必须限定在 Applicant 块内：AddressBook/Name 在发明人、代理机构里也有
  const applicantBlock = firstBlock(xml, 'Applicant')
  const applicant = applicantBlock ? strip(extract(applicantBlock.inner, 'Name')) : ''
  return {
    pub_no: pubNo,
    kind: kind || '',
    // 说明书里也有一个 InventionTitle，取第一个（著录项）才是标题
    title: strip(extract(xml, 'InventionTitle')).slice(0, 400),
    abstract: strip(extract(xml, 'Abstract')).slice(0, 6000),
    claims: strip(extract(xml, 'Claims')).slice(0, 120000),
    description: strip(extract(xml, 'Description')).slice(0, 160000),
    applicant: applicant.slice(0, 300),
    ipc: ipc.slice(0, 8).join('; '),
    pub_date: toIsoDate(strip(extract(reference.inner, 'Date'))),
  }
}

/** ST.36 风格（历史自造 fixture）。 */
function parseLegacyDocument(xml) {
  const publication = extract(xml, 'publication-reference')
  const docNumber = strip(extract(publication, 'doc-number'))
  const kind = strip(extract(publication, 'kind'))
  const country = strip(extract(publication, 'country')).toUpperCase()
  const rawDate = strip(extract(publication, 'date'))
  if (!docNumber) return null
  // 国知局 XML 的 doc-number 常不带国别，拼上 country（缺省 CN）才是公开号
  const prefix = /^[A-Z]{2}/.test(docNumber) ? '' : (country || 'CN')
  const pubNo = (prefix + docNumber + kind).replace(/\s+/g, '').toUpperCase()
  if (!/\d{6,}/.test(pubNo)) return null
  const date = /^\d{8}$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : rawDate
  const ipc = extractAll(xml, 'classification-ipcr')
    .map(block => strip(extract(block, 'text')))
    .filter(Boolean)
  if (!ipc.length) {
    const ipcr = extract(xml, 'ipcr')
    if (ipcr) ipc.push(strip(ipcr))
  }
  const applicant = strip(extract(extract(xml, 'applicants'), 'applicant-name'))
    || strip(extract(extract(xml, 'applicants'), 'name'))
  return {
    pub_no: pubNo,
    kind: kind || '',
    title: strip(extract(xml, 'invention-title')).slice(0, 400),
    abstract: strip(extract(xml, 'abstract')).slice(0, 6000),
    claims: strip(extract(xml, 'claims')).slice(0, 120000),
    description: strip(extract(xml, 'description')).slice(0, 160000),
    applicant: applicant.slice(0, 300),
    ipc: ipc.slice(0, 8).join('; '),
    pub_date: date,
  }
}

/* --------------------------------------------------------------- import */

/** 找同一前缀的分卷与尾卷：`base.z01…base.z11` + `base.zip` */
function scanVolumes(base) {
  const dir = path.dirname(base)
  const stem = path.basename(base).toLowerCase()
  const volumes = new Map()
  let zip = null
  let names = []
  try { names = fs.readdirSync(dir) } catch { return { volumes, zip } }
  for (const name of names) {
    const match = VOLUME_RE.exec(name)
    if (match && match[1].toLowerCase() === stem) { volumes.set(Number(match[2]), path.join(dir, name)); continue }
    if (name.toLowerCase() === `${stem}.zip`) zip = path.join(dir, name)
  }
  return { volumes, zip }
}

/** 把一组分卷拼成有序路径列表；缺卷时返回可读错误而不是"ZIP 不完整"。 */
function buildVolumeParts(base, volumes, zip) {
  const label = path.basename(base)
  if (!volumes.size) return zip ? { parts: [zip] } : { error: `${label}: 既不是 zip 也不是分卷` }
  if (!zip) return { error: `${label}: 分卷缺最后一段 ${label}.zip（分卷包要 .z01～.zN 与 .zip 全部下齐）` }
  const numbers = [...volumes.keys()].sort((a, b) => a - b)
  const missing = []
  for (let index = 1; index <= numbers[numbers.length - 1]; index += 1) {
    if (!volumes.has(index)) missing.push(`.z${String(index).padStart(2, '0')}`)
  }
  if (missing.length) {
    return { error: `${label}: 分卷缺 ${missing.join('、')}（已下 ${volumes.size} 卷，共需 ${numbers[numbers.length - 1] + 1} 个文件）` }
  }
  return { parts: [...numbers.map(number => volumes.get(number)), zip] }
}

function archivesLabel(parts) {
  if (parts.length === 1) return path.basename(parts[0])
  return `${path.basename(parts[0])} … ${path.basename(parts[parts.length - 1])}（${parts.length} 卷）`
}

/**
 * 收集要导入的源：分卷 → 一个归档；单个 zip → 一个归档；
 * 没有 zip 时才走"解压后的 XML 目录"。缺卷/缺尾卷记进 errors。
 */
function collectSources(target) {
  const archives = []
  const xmls = []
  const errors = []
  const stat = fs.statSync(target)
  if (stat.isFile()) {
    const name = path.basename(target)
    if (/\.xml$/i.test(name)) return { archives, xmls: [target], errors }
    const match = VOLUME_RE.exec(name)
    const base = match ? path.join(path.dirname(target), match[1]) : target.replace(/\.zip$/i, '')
    const { volumes, zip } = scanVolumes(base)
    // 选中的是 .zip 而旁边有同名分卷时，自动把分卷带上（否则只能读到最后一段）
    const built = volumes.size ? buildVolumeParts(base, volumes, zip ?? target) : { parts: [target] }
    if (built.error) errors.push(built.error)
    else archives.push(built.parts)
    return { archives, xmls, errors }
  }
  const zips = []
  const xmlFiles = []
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) { walk(full); continue }
      if (/\.zip$/i.test(entry.name) || VOLUME_RE.test(entry.name)) zips.push(full)
      // 解压后的目录：只收 .xml，INDEX/CRC 会在解析时被识别为非说明书
      else if (/\.xml$/i.test(entry.name) && !/^INDEX/i.test(entry.name) && !/-CRC/i.test(entry.name)) xmlFiles.push(full)
    }
  }
  walk(target)
  const bases = new Map()
  for (const file of zips) {
    const match = VOLUME_RE.exec(path.basename(file))
    const base = match ? path.join(path.dirname(file), match[1]) : file.replace(/\.zip$/i, '')
    bases.set(base, true)
  }
  for (const base of [...bases.keys()].sort()) {
    const { volumes, zip } = scanVolumes(base)
    const built = buildVolumeParts(base, volumes, zip)
    if (built.error) errors.push(built.error)
    else archives.push(built.parts)
  }
  // 有归档就导归档；没有才按解压后的 XML 目录导
  return { archives, xmls: archives.length ? [] : xmlFiles.sort(), errors }
}

/** 导入一个目录或 zip；limit 限制本次最多处理的 XML 文档数（0 = 不限制）。 */
export async function importPath(target, { limit = 0 } = {}) {
  const conn = ready()
  if (!target || !fs.existsSync(target)) throw new Error('路径不存在：' + String(target ?? ''))
  const sources = collectSources(target)
  const errors = [...sources.errors]
  if (!sources.archives.length && !sources.xmls.length) {
    if (errors.length) {
      conn.prepare('INSERT INTO bulk_imports (target,files,docs,skipped,error,created_at) VALUES (?,?,?,?,?,?)')
        .run(String(target), 0, 0, 0, errors.slice(0, 5).join('; '), store.now())
      return { ok: false, files: 0, docs: 0, skipped: 0, other: 0, nested: 0, volumes: 0, message: '', errors: errors.slice(0, 8) }
    }
    throw new Error('目录里没有 .zip 或 .xml 文件')
  }
  const fileCount = sources.archives.length + sources.xmls.length
  const volumeCount = sources.archives.reduce((total, parts) => total + parts.length, 0)
  let docs = 0
  let skipped = 0
  let other = 0
  let nested = 0
  const insert = conn.prepare(`INSERT INTO patents (pub_no,kind,title,abstract,claims,description,applicant,ipc,pub_date,source_file,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(pub_no) DO UPDATE SET title=excluded.title, abstract=excluded.abstract,
      claims=excluded.claims, description=excluded.description, applicant=excluded.applicant,
      ipc=excluded.ipc, pub_date=excluded.pub_date, source_file=excluded.source_file`)
  const ingestXml = (entry, sourceName) => {
    const documents = splitDocuments(entry.data.toString('utf8'))
    if (!documents.length) { other += 1; return }
    for (const block of documents) {
      if (limit && docs >= limit) return
      const doc = parseDocument(block)
      if (!doc) { skipped += 1; continue }
      insert.run(doc.pub_no, doc.kind, doc.title, doc.abstract, doc.claims, doc.description,
        doc.applicant, doc.ipc, doc.pub_date, sourceName, store.now())
      docs += 1
    }
  }

  // 国知局 TXTS 外层包把正文放在 DATA/<日期>-<序>-<分片>.zip 里，不递归就只剩索引
  const walkArchive = async (archive, depth, sourceName) => {
    for (const entry of archive.entries) {
      if (limit && docs >= limit) return
      const base = entry.name.split('/').pop() || entry.name
      if (/\.zip$/i.test(entry.name)) {
        if (depth >= MAX_NESTING) {
          errors.push(`${sourceName}: 嵌套 zip 超过 ${MAX_NESTING} 层（${entry.name}）`)
          continue
        }
        let inner
        try {
          // 未压缩的子包（STORE）用窗口视图直接读，不复制 1 GB 到内存
          const windowed = typeof archive.windowFor === 'function' ? archive.windowFor(entry) : null
          inner = openArchive(windowed ?? archive.read(entry))
        } catch (error) {
          errors.push(`${sourceName}!${base}: ${error.message}`)
          continue
        }
        nested += 1
        try { await walkArchive(inner, depth + 1, `${sourceName}!${base}`) } finally { inner.close() }
        continue
      }
      if (!/\.xml$/i.test(entry.name)) continue
      let data
      try {
        data = archive.read(entry)
      } catch (error) {
        errors.push(`${sourceName}!${base}: ${error.message}`)
        continue
      }
      ingestXml({ name: base, data }, sourceName)
      // 上万篇时不放行事件循环，界面会像卡死；放行前必须先提交事务
      if (docs % 200 === 0) await yieldOutsideTransaction()
    }
  }

  // 一天近 2 万篇，逐条 autocommit 太慢：整批放事务里，每 200 篇落一次盘。
  // 关键约束：**事务绝不跨 await**。以前在这里 await setImmediate 让出事件循环，
  // 期间其它请求（删案件、清理旧产物）会撞上 "cannot start a transaction within a transaction"。
  let inTransaction = false
  const beginTransaction = () => { if (!inTransaction) { conn.exec('BEGIN'); inTransaction = true } }
  const commitTransaction = () => { if (inTransaction) { conn.exec('COMMIT'); inTransaction = false } }
  const yieldOutsideTransaction = async () => {
    commitTransaction()
    await new Promise(resolve => setImmediate(resolve))
    beginTransaction()
  }

  beginTransaction()
  try {
    for (const parts of sources.archives) {
      const label = archivesLabel(parts)
      let archive
      try {
        archive = openArchive(parts)
      } catch (error) {
        errors.push(`${label}: ${error.message}`)
        continue
      }
      try { await walkArchive(archive, 0, label) } catch (error) {
        errors.push(`${label}: ${error.message}`)
      } finally {
        archive.close()
      }
      if (limit && docs >= limit) break
      await yieldOutsideTransaction()
    }
    for (const file of sources.xmls) {
      const sourceName = path.basename(file)
      try {
        ingestXml({ name: sourceName, data: fs.readFileSync(file) }, sourceName)
      } catch (error) {
        errors.push(`${sourceName}: ${error.message}`)
      }
      if (limit && docs >= limit) break
      await yieldOutsideTransaction()
    }
  } finally {
    commitTransaction()
  }
  // 0 篇入库不能算"成功"：以前这种情况静默报绿，最危险
  let message = ''
  if (docs === 0 && skipped > 0) {
    errors.push(`扫到 ${skipped} 篇文档 XML 但全部解析失败：XML 结构与解析器不匹配（真实国知局数据应为 business:PatentDocumentAndRelated）`)
  } else if (docs === 0 && nested > 0) {
    errors.push(`递归解开 ${nested} 个嵌套 zip 仍没找到文档 XML：请确认选的是 CN-PA-TXTS 日期包，而不是只含索引的目录`)
  } else if (docs === 0) {
    message = other > 0
      ? `只找到 ${other} 个非说明书条目（索引/序列表等），没有可入库的文档`
      : '没有可入库的文档'
  }
  conn.prepare('INSERT INTO bulk_imports (target,files,docs,skipped,error,created_at) VALUES (?,?,?,?,?,?)')
    .run(String(target), fileCount, docs, skipped,
      [...errors, message].filter(Boolean).slice(0, 5).join('; '), store.now())
  return {
    ok: errors.length === 0,
    files: fileCount, docs, skipped, other, nested, volumes: volumeCount, message,
    errors: errors.slice(0, 8),
  }
}

export function stats() {
  const conn = ready()
  const row = conn.prepare('SELECT COUNT(*) AS n, MIN(pub_date) AS first, MAX(pub_date) AS last FROM patents').get() ?? {}
  const last = conn.prepare('SELECT * FROM bulk_imports ORDER BY id DESC LIMIT 1').get() ?? null
  return { total: Number(row.n) ?? 0, first: row.first ?? '', last: row.last ?? '', last_import: last }
}

/* --------------------------------------------------------------- search */

function escapeLike(text) {
  return String(text).replace(/[%_]/g, char => '\\' + char)
}

/**
 * 任一关键词命中即可，按命中词数排序（OR 语义）。
 * 本地库是"用户导入的国知局日包"，一条摘要未必同时包含全部关键词，
 * AND 检索常常一条都查不到；这里用 OR + 命中数排序，交给模型做相关性判断。
 */
export function searchAny(terms, { limit = 40 } = {}) {
  const conn = ready()
  const cleaned = (Array.isArray(terms) ? terms : [terms])
    .map(term => String(term ?? '').trim())
    .filter(term => term.length >= 2)
    .slice(0, 8)
  if (!cleaned.length) return { terms: [], hits: [] }
  const clauses = []
  const params = []
  for (const term of cleaned) {
    const like = `%${escapeLike(term)}%`
    clauses.push('(title LIKE ? ESCAPE \'\\\' OR abstract LIKE ? ESCAPE \'\\\' OR claims LIKE ? ESCAPE \'\\\')')
    params.push(like, like, like)
  }
  const score = cleaned.map(() => 'CASE WHEN title LIKE ? ESCAPE \'\\\' THEN 3 WHEN abstract LIKE ? ESCAPE \'\\\' THEN 2 ELSE 1 END').join(' + ')
  const scoreParams = []
  for (const term of cleaned) scoreParams.push(`%${escapeLike(term)}%`, `%${escapeLike(term)}%`)
  const rows = conn.prepare(`SELECT pub_no,title,abstract,SUBSTR(claims,1,1000) AS claims_snippet,applicant,ipc,pub_date,
      (${score}) AS score
    FROM patents WHERE ${clauses.join(' OR ')}
    ORDER BY score DESC, pub_date DESC LIMIT ?`)
    .all(...scoreParams, ...params, Math.min(Math.max(Number(limit) || 40, 1), 100))
  return {
    terms: cleaned,
    hits: rows.map(row => ({
      doc_id: row.pub_no,
      title: row.title ?? '',
      abstract: String(row.abstract ?? '').slice(0, 400),
      claims: String(row.claims_snippet ?? ''),
      applicants: row.applicant ?? '',
      ipc: row.ipc ?? '',
      pub_date: row.pub_date ?? '',
    })),
  }
}

export function search(query, { limit = 30 } = {}) {
  const conn = ready()
  const terms = String(query ?? '').trim().split(/\s+/).filter(term => term.length >= 2).slice(0, 6)
  if (!terms.length) return { query, terms: [], hits: [] }
  const where = terms.map(() => '(title LIKE ? ESCAPE \'\\\' OR abstract LIKE ? ESCAPE \'\\\' OR claims LIKE ? ESCAPE \'\\\')').join(' AND ')
  const params = []
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`
    params.push(like, like, like)
  }
  const rows = conn.prepare(`SELECT pub_no,title,abstract,SUBSTR(claims,1,1000) AS claims_snippet,applicant,ipc,pub_date,
      (CASE WHEN title LIKE ? ESCAPE '\\' THEN 3 ELSE 0 END) AS score
    FROM patents WHERE ${where} ORDER BY score DESC, pub_date DESC LIMIT ?`)
    .all(`%${escapeLike(terms[0])}%`, ...params, Math.min(Math.max(Number(limit) || 30, 1), 100))
  return {
    query,
    terms,
    hits: rows.map(row => ({
      doc_id: row.pub_no,
      title: row.title ?? '',
      abstract: String(row.abstract ?? '').slice(0, 400),
      claims: String(row.claims_snippet ?? ''),
      applicants: row.applicant ?? '',
      ipc: row.ipc ?? '',
      pub_date: row.pub_date ?? '',
    })),
  }
}

/* --------------------------------------------------------------- attach */

export function attach(caseId, pubNos = [], { query = '' } = {}) {
  const id = Number(caseId)
  if (!id) throw new Error('缺少案件 ID')
  const list = (Array.isArray(pubNos) ? pubNos : []).map(item => String(item).trim().toUpperCase()).filter(Boolean).slice(0, 50)
  if (!list.length) throw new Error('没有选择要加入案件的对比文件')
  const conn = ready()
  const placeholders = list.map(() => '?').join(',')
  const rows = conn.prepare(`SELECT * FROM patents WHERE pub_no IN (${placeholders})`).all(...list)
  let saved = 0
  for (const row of rows) {
    store.addSearchHit(id, {
      source: 'cnipa-bulk',
      doc_id: row.pub_no,
      title: row.title ?? '',
      abstract: row.abstract ?? '',
      claims: String(row.claims ?? '').slice(0, 1000),
      applicants: row.applicant ?? '',
      ipc: row.ipc ?? '',
      pub_date: row.pub_date ?? '',
      url: '',
    })
    saved += 1
  }
  const previous = store.getArtifact(id, 'search_report')?.content?.hits ?? []
  const map = new Map((Array.isArray(previous) ? previous : []).map(hit => [hit.doc_id, hit]))
  for (const row of rows) {
    map.set(row.pub_no, {
      doc_id: row.pub_no, title: row.title ?? '', abstract: String(row.abstract ?? '').slice(0, 400),
      applicants: row.applicant ?? '', ipc: row.ipc ?? '', pub_date: row.pub_date ?? '', source: 'cnipa-bulk',
    })
  }
  const hits = [...map.values()].slice(0, 60)
  store.saveArtifact(id, 'search_report', { query: query || '本地批量库检索', hits, imported_at: store.now(), source: 'cnipa-bulk' })
  return { ok: true, saved, missing: list.length - rows.length, total: hits.length }
}
