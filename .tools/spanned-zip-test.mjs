// 分卷（spanned）zip：中央目录在最后一卷、偏移相对卷起点
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-spanned-'))
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'spanned.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const bulk = await import(new URL('../plugin/lib/bulk.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 240)}`)
}

/* 造一个真正的分卷 zip：数据跨两卷，中央目录在第二卷，偏移相对第二卷 */
function buildSpanned(name, content) {
  const nameBuf = Buffer.from(name, 'utf8')
  const raw = Buffer.from(content, 'utf8')
  const data = zlib.deflateRawSync(raw)
  const half = Math.floor(data.length / 2)
  const first = data.subarray(0, half)
  const second = data.subarray(half)

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(0, 14)               // CRC 占位（分卷包里常在数据描述符）
  local.writeUInt32LE(data.length, 18)
  local.writeUInt32LE(raw.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)
  const disk0 = Buffer.concat([local, nameBuf, first])

  const cd = Buffer.alloc(46)
  cd.writeUInt32LE(0x02014b50, 0)
  cd.writeUInt16LE(20, 4)
  cd.writeUInt16LE(20, 6)
  cd.writeUInt16LE(0, 8)
  cd.writeUInt16LE(8, 10)
  cd.writeUInt32LE(0, 16)
  cd.writeUInt32LE(data.length, 20)
  cd.writeUInt32LE(raw.length, 24)
  cd.writeUInt16LE(nameBuf.length, 28)
  cd.writeUInt16LE(0, 30)
  cd.writeUInt16LE(0, 32)
  cd.writeUInt16LE(0, 34)                  // diskStart = 0（数据从第一卷开始）
  cd.writeUInt32LE(0, 42)                  // localOffset 相对第一卷 = 0
  const cdBuf = Buffer.concat([cd, nameBuf])

  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(1, 6)                 // cdDisk = 1
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(second.length, 16)    // cdOffset 相对第二卷
  eocd.writeUInt16LE(0, 20)

  const disk1 = Buffer.concat([second, cdBuf, eocd])
  const z01 = path.join(dir, 'pkg.z01')
  const zip = path.join(dir, 'pkg.zip')
  fs.writeFileSync(z01, disk0)
  fs.writeFileSync(zip, disk1)
  return [z01, zip]
}

const content = 'hello spanned zip, data crosses the volume boundary'
const parts = buildSpanned('docs/a.txt', content)
const archive = bulk.openArchive(parts)
check('分卷包能读出中央目录', archive.entries.length === 1, archive.entries)
check('条目名正确', archive.entries[0]?.name === 'docs/a.txt', archive.entries[0])
check('条目偏移按卷起点换算', archive.entries[0]?.absolute === 0, archive.entries[0]?.absolute)
check('跨卷数据能完整解压', archive.read(archive.entries[0]).toString('utf8') === content, archive.read(archive.entries[0])?.length)
archive.close()

/* 单卷 zip 仍然可用（回归） */
const single = path.join(dir, 'single.zip')
{
  const raw = Buffer.from('single volume', 'utf8')
  const data = zlib.deflateRawSync(raw)
  const name = Buffer.from('b.txt')
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8)
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26)
  const cd = Buffer.alloc(46)
  cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10)
  cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(name.length, 28)
  cd.writeUInt32LE(0, 42)
  const cdBuf = Buffer.concat([cd, name])
  const offset = 30 + name.length + data.length
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16)
  fs.writeFileSync(single, Buffer.concat([local, name, data, cdBuf, eocd]))
}
const plain = bulk.openArchive(single)
check('单卷 zip 不受影响', plain.read(plain.entries[0]).toString('utf8') === 'single volume', plain.entries)
plain.close()

try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* Windows 句柄 */ }
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
