// 交底书 Word 排版契约：宋体小四、固定行距 21pt、首行缩进 2 字符、A4 页边距
import { disclosureDocx } from '../plugin/lib/docx.js'

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + String(detail ?? '').slice(0, 200)}`)
}

const buffer = disclosureDocx({
  title: '一种桌面级贴标机',
  version: 1,
  classification: '秘密',
  content: {
    technical_field: '本发明属于标签贴装设备技术领域。',
    background: '现有贴标设备体积大。',
    invention_content: '提供一种桌面级贴标机。',
    drawings: '图 1 整体结构示意图。',
    embodiments: '包括机架、放卷单元、贴标头。',
  },
  at: new Date('2026-12-02T00:00:00Z'),
})
const xml = buffer.toString('utf8') // zip 是 STORE，XML 可直接按 UTF-8 解出

check('A4 纸张 210×297mm', xml.includes('w:pgSz w:w="11906" w:h="16838"'), 'pgSz')
check('页边距 上/左 25mm、下/右 15mm',
  xml.includes('w:pgMar w:top="1417" w:right="850" w:bottom="850" w:left="1417"'), 'pgMar')
check('中文宋体 + 西文 Times New Roman',
  xml.includes('w:eastAsia="宋体"') && xml.includes('w:ascii="Times New Roman"'), 'rFonts')
check('正文小四 12pt（w:sz 24）', xml.includes('w:sz w:val="24"'), 'sz')
check('固定行距 21pt（w:line 420）', xml.includes('w:line="420" w:lineRule="exact"'), 'line')
check('首行缩进 2 字符（w:firstLine 480）', xml.includes('w:firstLine="480"'), 'indent')
check('标题四号 14pt 加粗（w:sz 28 + w:b）',
  xml.includes('<w:b/><w:sz w:val="28"/>') || xml.includes('w:b/><w:sz w:val="28"/>'), 'heading')

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
