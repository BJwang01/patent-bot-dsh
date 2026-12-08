// TTF cmap 反查：GID → Unicode（子集字体还原英文/数字的关键）
import { buildTrueType } from './lib/ttf-fixture.mjs'

const ttf = await import(new URL('../plugin/lib/ttf-cmap.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 280)}`)
}

/* format 4：'A'(0x41)、'B'(0x42) → GID 1、2 */
const font4 = buildTrueType({
  format4Segments: [
    { start: 0x41, end: 0x42, delta: 1 - 0x41 },
    { start: 0xffff, end: 0xffff, delta: 1 },
  ],
})
check('找到 cmap 表', Boolean(ttf.findSfntTable(font4, 'cmap')), '')
const map4 = ttf.invertTrueTypeCMap(font4)
check('format4：GID 1 → A', map4['0,1'] === 'A', map4)
check('format4：GID 2 → B', map4['0,2'] === 'B', map4)
check('format4：数量正确', Object.keys(map4).length === 2, Object.keys(map4))

/* format 12：扩展区中文 */
const font12 = buildTrueType({
  format12Groups: [{ start: 0x4e00, end: 0x4e02, startGid: 3 }],
})
const map12 = ttf.invertTrueTypeCMap(font12)
check('format12：GID 3 → 一', map12['0,3'] === '一', map12)
check('format12：连续映射', map12['0,4'] === '丁' && map12['0,5'] === '丂', map12)

/* 两种表混合：format12 优先，但两者都收（去重保第一份） */
const mixed = buildTrueType({
  format4Segments: [{ start: 0x41, end: 0x41, delta: 1 - 0x41 }, { start: 0xffff, end: 0xffff, delta: 1 }],
  format12Groups: [{ start: 0x4e00, end: 0x4e00, startGid: 7 }],
})
const mapMixed = ttf.invertTrueTypeCMap(mixed)
check('混合表：ASCII 与中文都在', mapMixed['0,1'] === 'A' && mapMixed['0,7'] === '一', mapMixed)

/* 异常输入 */
check('空缓冲返回空对象', Object.keys(ttf.invertTrueTypeCMap(Buffer.alloc(0))).length === 0, '')
check('随机字节不抛错', (() => { try { return Object.keys(ttf.invertTrueTypeCMap(Buffer.from('not a font'))).length === 0 } catch { return false } })(), '')
check('找不到 cmap 返回空', Object.keys(ttf.invertTrueTypeCMap(buildTrueType({}))).length === 0, '')

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
