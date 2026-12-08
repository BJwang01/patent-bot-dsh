// 国知局批量库：zip 解析 → 入库 → 检索 → 加入案件
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(os.tmpdir(), `patent-bulk-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'bulk.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const { zipStore } = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)
const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const bulk = await import(new URL('../plugin/lib/bulk.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 200)}`)
}

const doc = (number, kind, title, abstract, ipc, date) => `<?xml version="1.0" encoding="UTF-8"?>
<cn-patent-document>
  <bibliographic-data>
    <publication-reference>
      <document-id><country>CN</country><doc-number>${number}</doc-number><kind>${kind}</kind><date>${date}</date></document-id>
    </publication-reference>
    <classifications-ipcr><classification-ipcr><text>${ipc}</text></classification-ipcr></classifications-ipcr>
    <parties><applicants><applicant><applicant-name><name>示例科技公司</name></applicant-name></applicant></applicants></parties>
    <invention-title lang="zh">${title}</invention-title>
  </bibliographic-data>
  <abstract><p>${abstract}</p></abstract>
  <claims><claim><claim-text>1. 一种${title}，其特征在于……</claim-text></claim></claims>
  <description><p>${abstract} 具体实施方式如下。</p></description>
</cn-patent-document>`

const xmlA = doc('112345678', 'A', '一种桌面级贴标机', '本发明公开了一种桌面级贴标机，包括放卷、贴标、压合与收卷单元。', 'B05C 1/00', '20260115')
const xmlB = doc('112345679', 'A', '一种贴标压合一体化装置', '本发明涉及贴标与压合一体化装置，用于标签制备。', 'B05D 3/02', '20260220')

const zip = zipStore([
  { name: 'CN112345678A.xml', data: Buffer.from(xmlA, 'utf8') },
  { name: 'CN112345679A.xml', data: Buffer.from(xmlB, 'utf8') },
])
const zipPath = path.join(dir, 'CN-PA-TXTS-10-A.zip')
fs.writeFileSync(zipPath, zip)

const imported = await bulk.importPath(zipPath)
check('导入 zip：解析出 2 篇', imported.docs === 2 && imported.skipped === 0, imported)
check('统计：总数 2，日期区间正确',
  bulk.stats().total === 2 && bulk.stats().first === '2026-01-15', bulk.stats())

const hit = bulk.search('贴标 压合')
check('检索：空格分词命中 2 篇', hit.hits.length === 2, hit.hits.map(item => item.doc_id))
const first = hit.hits.find(item => item.doc_id === 'CN112345678A')
check('检索：公开号带 CN 前缀，摘要带出',
  Boolean(first) && first.abstract.includes('贴标'), hit.hits.map(item => item.doc_id))

const miss = bulk.search('传感节点')
check('检索：无命中返回空', miss.hits.length === 0, miss.hits.length)

const caseId = db.createCase('批量库对比文件测试', '设备', '张工')
const attached = bulk.attach(caseId, ['CN112345678A', 'CN112345679A'], { query: '贴标 压合' })
check('加入案件：2 篇落 search_hits', attached.saved === 2, attached)
check('加入案件：生成 search_report 产物',
  db.getArtifact(caseId, 'search_report')?.content?.hits?.length === 2, db.listArtifacts(caseId).map(item => item.kind))
check('重复加入不重复计数',
  bulk.attach(caseId, ['CN112345678A'], { query: '贴标' }).total === 2, bulk.attach(caseId, ['CN112345678A']).total)

const { zipStore: zip2 } = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)
const dirTarget = path.join(dir, 'rawdata')
fs.mkdirSync(dirTarget, { recursive: true })
fs.copyFileSync(zipPath, path.join(dirTarget, '20261201-8-001.ZIP'))
fs.writeFileSync(path.join(dirTarget, 'INDEX-CN-20261201-A-001.XML'), '<INDEX><doc>CN112345678A</doc></INDEX>', 'utf8')
fs.writeFileSync(path.join(dirTarget, '20261201-8-001-CRC.TXT'), 'crc', 'utf8')
const dirImport = await bulk.importPath(dirTarget)
check('目录里忽略 INDEX/CRC，只导入 zip', dirImport.files === 1 && dirImport.docs === 2, JSON.stringify(dirImport))

const st26 = zip2([{ name: 'SEQ.XML', data: Buffer.from('<ST26SequenceListing><ApplicantName>某公司</ApplicantName></ST26SequenceListing>', 'utf8') }])
const st26Path = path.join(dir, 'SEQ.ZIP')
fs.writeFileSync(st26Path, st26)
const seqImport = await bulk.importPath(st26Path)
check('序列表 XML 单独计数，不算失败', seqImport.docs === 0 && seqImport.other === 1 && seqImport.errors.length === 0, seqImport)

const badZip = fs.readFileSync(zipPath).subarray(0, fs.readFileSync(zipPath).length - 200)
const badPath = path.join(dir, 'truncated.ZIP')
fs.writeFileSync(badPath, badZip)
const badImport = await bulk.importPath(badPath)
check('截断的 zip 报「不完整」', badImport.errors.length === 1 && badImport.errors[0].includes('ZIP 不完整'), badImport.errors)

const xmlDir = path.join(dir, 'unzipped')
fs.mkdirSync(xmlDir, { recursive: true })
fs.writeFileSync(path.join(xmlDir, 'CN112345678A.xml'), xmlA, 'utf8')
fs.writeFileSync(path.join(xmlDir, 'CN112345679A.xml'), xmlB, 'utf8')
fs.writeFileSync(path.join(xmlDir, 'INDEX-CN.xml'), '<INDEX/>', 'utf8')
const xmlImport = await bulk.importPath(xmlDir)
check('解压后的 XML 目录也能导入', xmlImport.docs === 2 && xmlImport.files === 2, JSON.stringify(xmlImport))

/* ------- 真实国知局 TXTS 样本：CN-PA-TXTS-10-A / 20160224 / 商业 schema V2.2.1 ------ */
const realZip = fileURLToPath(new URL('./fixtures/cnipa/CN-PA-TXTS-10-A.zip', import.meta.url))
const realImport = await bulk.importPath(realZip)
check('真实包：递归进 DATA/*.zip 后落 2 篇', realImport.docs === 2 && realImport.errors.length === 0, JSON.stringify(realImport))
check('真实包：识别出嵌套 zip', realImport.nested >= 1, realImport.nested)
check('真实包：3 个索引 XML 计为非说明书', realImport.other === 3, realImport.other)

const realHit = bulk.search('接线盒 直流拉弧').hits.find(item => item.doc_id === 'CN105353263A')
check('真实包：公开号按商业 schema 拼出 CN105353263A', Boolean(realHit), bulk.search('接线盒').hits.map(item => item.doc_id))
check('真实包：标题 / 申请日 / 申请人 / IPC 落库正确',
  Boolean(realHit) && realHit.title === '具有直流拉弧检测功能的接线盒'
  && realHit.pub_date === '2016-02-24' && realHit.applicants.includes('苏州长风自动化')
  && realHit.ipc.includes('G01R'),
  realHit && JSON.stringify({ t: realHit.title, d: realHit.pub_date, a: realHit.applicants, i: realHit.ipc }))
check('真实包：摘要取 Abstract（不含附图/权利要求）',
  Boolean(realHit) && realHit.abstract.startsWith('本发明公开了一种具有直流拉弧检测功能的接线盒')
  && !realHit.abstract.includes('权利要求'), realHit?.abstract?.slice(0, 60))

const single = bulk.readZip(fs.readFileSync(realZip), { all: true })
  .find(entry => /\.zip$/i.test(entry.name))
const innerXml = bulk.readZip(single.data, { all: true }).find(entry => /\.XML$/i.test(entry.name))
const parsed = bulk.parseDocument(innerXml.data.toString('utf8'))
check('真实文档：parseDocument 直接可解析（claims/description 非空）',
  Boolean(parsed) && parsed.claims.length > 200 && parsed.description.length > 1000,
  parsed && { c: parsed.claims.length, d: parsed.description.length })

/* ---------------------- 0 篇入库必须报错，不能静默绿 ---------------------- */
const brokenDir = path.join(dir, 'sipo-broken')
fs.mkdirSync(brokenDir, { recursive: true })
fs.writeFileSync(path.join(brokenDir, 'BROKEN.XML'),
  '<?xml version="1.0"?><business:PatentDocumentAndRelated xmlns:business="http://www.sipo.gov.cn/XMLSchema/business"><business:BibliographicData/></business:PatentDocumentAndRelated>',
  'utf8')
const brokenImport = await bulk.importPath(brokenDir)
check('0 篇入库时报「全部解析失败」且 ok=false',
  brokenImport.docs === 0 && brokenImport.ok === false
  && brokenImport.errors.some(line => line.includes('全部解析失败')), JSON.stringify(brokenImport))
check('0 篇入库的原因落进 bulk_imports.error',
  String(bulk.stats().last_import?.error ?? '').includes('全部解析失败'), bulk.stats().last_import)
check('只有索引/序列表时给可读说明而不是报错',
  seqImport.errors.length === 0 && seqImport.message.includes('非说明书'), seqImport)

/* -------------------- 分卷：.z01～.zN + .zip 拼成一个归档 -------------------- */
const splitDir = path.join(dir, 'split')
fs.mkdirSync(splitDir, { recursive: true })
const sourceBytes = fs.readFileSync(realZip)
const chunkSize = Math.ceil(sourceBytes.length / 4)
for (let index = 0; index < 4; index += 1) {
  const chunk = sourceBytes.subarray(index * chunkSize, Math.min(sourceBytes.length, (index + 1) * chunkSize))
  const name = index === 3 ? 'SPLIT.zip' : `SPLIT.z0${index + 1}`
  fs.writeFileSync(path.join(splitDir, name), chunk)
}
const splitImport = await bulk.importPath(splitDir)
check('分卷：4 卷拼回一个归档并落 2 篇',
  splitImport.docs === 2 && splitImport.files === 1 && splitImport.volumes === 4 && splitImport.errors.length === 0,
  JSON.stringify(splitImport))

const byZipImport = await bulk.importPath(path.join(splitDir, 'SPLIT.zip'))
check('分卷：直接选中 .zip 也会自动带上同目录分卷',
  byZipImport.docs === 2 && byZipImport.volumes === 4, JSON.stringify(byZipImport))

const gapDir = path.join(dir, 'split-gap')
fs.mkdirSync(gapDir, { recursive: true })
for (const name of ['GAP.z01', 'GAP.z03', 'GAP.zip']) fs.writeFileSync(path.join(gapDir, name), Buffer.from('x'))
const gapImport = await bulk.importPath(gapDir)
check('分卷：缺中间卷时指出缺哪一卷',
  gapImport.docs === 0 && gapImport.errors.some(line => line.includes('分卷缺 .z02')), JSON.stringify(gapImport))

const tailDir = path.join(dir, 'split-no-tail')
fs.mkdirSync(tailDir, { recursive: true })
for (const name of ['NOTAIL.z01', 'NOTAIL.z02']) fs.writeFileSync(path.join(tailDir, name), Buffer.from('x'))
const tailImport = await bulk.importPath(tailDir)
check('分卷：缺最后一段 .zip 时说清楚',
  tailImport.docs === 0 && tailImport.errors.some(line => line.includes('缺最后一段')), JSON.stringify(tailImport))

/* ------------------------ ZIP64 EOCD：>4 GB 归档才会走到 ------------------------ */
const tinyZip = zipStore([{ name: 'Z64.xml', data: Buffer.from(doc('112345999', 'A', '一种 ZIP64 测试装置', '摘要。', 'G01R 1/00', '20260301'), 'utf8') }])
const z64 = (() => {
  let eocd = -1
  for (let i = tinyZip.length - 22; i >= 0; i -= 1) if (tinyZip.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  const count = tinyZip.readUInt16LE(eocd + 10)
  const cdSize = tinyZip.readUInt32LE(eocd + 12)
  const cdOffset = tinyZip.readUInt32LE(eocd + 16)
  const record = Buffer.alloc(56)
  record.writeUInt32LE(0x06064b50, 0)
  record.writeBigUInt64LE(44n, 4)
  record.writeUInt16LE(45, 12)
  record.writeUInt16LE(45, 14)
  record.writeBigUInt64LE(BigInt(count), 24)
  record.writeBigUInt64LE(BigInt(count), 32)
  record.writeBigUInt64LE(BigInt(cdSize), 40)
  record.writeBigUInt64LE(BigInt(cdOffset), 48)
  const locator = Buffer.alloc(20)
  locator.writeUInt32LE(0x07064b50, 0)
  locator.writeBigUInt64LE(BigInt(eocd), 8)
  locator.writeUInt32LE(1, 16)
  const classic = Buffer.from(tinyZip.subarray(eocd))
  classic.writeUInt16LE(0xffff, 10)
  classic.writeUInt32LE(0xffffffff, 12)
  classic.writeUInt32LE(0xffffffff, 16)
  return Buffer.concat([tinyZip.subarray(0, eocd), record, locator, classic])
})()
const z64Archive = bulk.openArchive(z64)
check('ZIP64：EOCD 被占位时改读 ZIP64 记录', z64Archive.entries.length === 1, z64Archive.entries.map(entry => entry.name))
const z64Entry = z64Archive.entries[0]
check('ZIP64：按记录里的偏移读回正文',
  bulk.parseDocument(z64Archive.read(z64Entry).toString('utf8'))?.pub_no === 'CN112345999A', z64Entry)
z64Archive.close()

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
