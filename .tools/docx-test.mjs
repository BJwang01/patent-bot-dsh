// .docx 生成：zip 结构 + 文档内容（不依赖任何库）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const docx = await import(new URL('../plugin/lib/docx.js', import.meta.url).href)
const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const handoff = await import(new URL('../plugin/lib/handoff.js', import.meta.url).href)
const vault = await import(new URL('../plugin/lib/vault.js', import.meta.url).href)

const dir = path.join(os.tmpdir(), `patent-docx-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'docx.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

const content = {
  technical_field: '本发明涉及弱网对时重试工艺。',
  background: '现有定时对时会导致时钟漂移 8%-12%。',
  invention_content: '采用退避对时替代定时对时。',
  drawings: '图1 为退避曲线。',
  embodiments: '先按 30 s 间隔重试，\n再逐级拉长到 300 s 保持 20 分钟。',
  claims: {
    independent: ['一种弱网对时方法，其特征在于退避重试。'],
    dependent: ['根据权利要求1所述的方法，其特征在于恢复默认周期。'],
  },
  pending: ['补充效率对比实验数据'],
}

const buffer = docx.disclosureDocx({ title: '技术交底书 · 弱网退避对时', version: 3, classification: '秘密', content })
check('产出是非空 Buffer', Buffer.isBuffer(buffer) && buffer.length > 500, buffer?.length)
check('zip 魔数正确（PK\\x03\\x04）', buffer[0] === 0x50 && buffer[1] === 0x4b, [buffer[0], buffer[1]])

const files = docx.readZip(buffer)
const names = files.map(file => file.name)
check('包含 Word 必需的三个部件',
  names.includes('[Content_Types].xml') && names.includes('_rels/.rels') && names.includes('word/document.xml'), names)
check('全部条目使用 STORE（无压缩）', files.every(file => file.method === 0), files.map(file => file.method))

const documentXml = files.find(file => file.name === 'word/document.xml').data.toString('utf8')
check('文档 XML 声明正确', documentXml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'), documentXml.slice(0, 60))
check('标题与版本在文档里', documentXml.includes('弱网退避对时') && documentXml.includes('v3'), '')
check('六个章节标题齐全',
  ['一、技术领域', '二、背景技术', '三、发明内容', '四、附图说明', '五、具体实施方式', '六、关于权利要求']
    .every(heading => documentXml.includes(heading)), documentXml.slice(0, 200))
check('正文含技术方案与待补充项', documentXml.includes('退避对时替代定时对时') && documentXml.includes('补充效率对比实验数据'), '')
check('不再产出权利要求文本', !documentXml.includes('独立 1.') && documentXml.includes('权利要求由代理律师'), '')
check('多行正文保留换行（拆成多个段落）',
  (documentXml.match(/再逐级拉长/g) || []).length === 1 && documentXml.includes('先按 30 s'), '')
check('免责声明在文档末尾', documentXml.includes('不构成法律意见') || documentXml.includes('须由发明人核实'), '')

const withInference = docx.disclosureDocx({
  title: '技术交底书 · 推断值测试',
  version: 1,
  content: {
    technical_field: '弱网对时',
    background: '现有工艺 160℃。',
    invention_content: '区间 150–190℃※1。',
    embodiments: '保持 20 分钟※2。',
    inferences: [
      { id: '※1', field: 'invention_content', value: '150–190℃', basis: '同类工艺常见区间' },
      { id: '※2', field: 'embodiments', value: '20 分钟', basis: '模型未说明依据，系统自动补标', auto: true },
    ],
    claims: { independent: ['一种方法。'], dependent: [] },
  },
})
const infFiles = docx.readZip(withInference)
const infDoc = infFiles.find(file => file.name === 'word/document.xml').data.toString('utf8')
check('※n 排成灰色上标（vertAlign=superscript）', (infDoc.match(/w:vertAlign w:val="superscript"/g) || []).length >= 2, '')
check('上标颜色为灰色', infDoc.includes('<w:color w:val="7A7A7A"/>'), '')
check('文末有「待确认清单」附录', infDoc.includes('附：待确认清单') && infDoc.includes('依据：同类工艺常见区间'), '')
check('自动补标项在附录里注明', infDoc.includes('系统自动补标'), '')
check('页脚部件存在且有页码域',
  infFiles.some(file => file.name === 'word/footer1.xml')
  && infFiles.find(file => file.name === 'word/footer1.xml').data.toString('utf8').includes(' PAGE '), infFiles.map(file => file.name))
check('正文引用页脚（footerReference）', infDoc.includes('w:footerReference') && infDoc.includes('rIdFooter1'), '')
check('页脚关系与内容类型已声明',
  infFiles.some(file => file.name === 'word/_rels/document.xml.rels')
  && infFiles.find(file => file.name === '[Content_Types].xml').data.toString('utf8').includes('footer+xml'), '')

const structured = docx.disclosureDocx({
  title: '技术交底书 · 九步结构',
  version: 1,
  content: {
    title: '一种基于退避对时的节点处理方法',
    technical_field: '弱网对时',
    background: '现有工艺固定周期 600 s。',
    drawbacks: [{ a: '同步不稳', b: '对时误差 ±8%' }, { a: '节拍慢', b: '单批 90 分钟' }],
    problems: [{ a: '如何在弱网下获得稳定的对时成功率？' }],
    steps: [{ a: '步骤 1 首次重试', b: '30 s 后重试', c: '退避系数 ≤ 2 倍/次' }],
    benefits: [{ a: '均匀性从 ±8% 提升到 ±3%', b: '退避重试减少热应力' }],
    keypoints: [{ a: '30–300 s 的退避区间与 2 倍系数组合' }],
    figures: [{ a: '图 1', b: '退避曲线' }],
    claims: { independent: ['一种对时方法。'], dependent: [] },
  },
})
const structDoc = docx.readZip(structured).find(file => file.name === 'word/document.xml').data.toString('utf8')
check('九步结构：七个章节标题齐全',
  ['一、技术领域', '二、背景技术与现有技术', '三、本发明要解决的技术问题', '四、技术方案详细阐述',
    '五、与现有技术相比的优点', '六、技术关键点和欲保护点', '七、附图说明'].every(h => structDoc.includes(h)), '')
check('背景技术拆成两个子节', structDoc.includes('（一）现有技术参考') && structDoc.includes('（二）现有技术的缺点'), '')
check('缺点与优点条目成文', structDoc.includes('同步不稳') && structDoc.includes('±8%') && structDoc.includes('±3%'), '')
check('步骤带参数与公式', structDoc.includes('步骤 1 首次重试') && structDoc.includes('退避系数 ≤ 2 倍/次'), '')
check('附录改为律师撰写说明', structDoc.includes('附：关于权利要求') && structDoc.includes('不包含权利要求书') && !structDoc.includes('一种对时方法。'), '')

const ctypes = files.find(file => file.name === '[Content_Types].xml').data.toString('utf8')
check('Content_Types 声明了 document.xml 类型', ctypes.includes('wordprocessingml.document.main+xml'), ctypes.slice(0, 200))

/* 检索报告 docx：结论、样本、矩阵、风险、补充检索式 */
{
  const report = docx.searchReportDocx({
    title: '检索报告 · 低功耗传感节点弱网对时保护',
    version: 2,
    classification: '秘密',
    content: {
      conclusion: '存在需要规避的文件',
      hits: [
        { doc_id: 'CN111111111A', title: '低功耗传感节点弱网退避对时方法', applicants: '甲公司', pub_date: '2023-05-01' },
        { doc_id: 'CN222222222B', title: '一种退避重试对时结构', applicants: '乙公司', pub_date: '2022-08-01' },
      ],
      rows: [
        { feature_id: 'F1', feature_name: '退避重试后恢复默认周期', cells: [
          { doc_id: 'CN111111111A', status: '公开', evidence: '失败后按逐级拉长的间隔重试对时' },
          { doc_id: 'CN222222222B', status: '未公开', evidence: '' },
        ] },
      ],
      risk_notes: ['CN111111111A 的权要 1 与本案核心步骤接近'],
      next_queries: ['传感节点 AND 退避 AND 对时'],
    },
  })
  const xml = docx.readZip(report).find(file => file.name === 'word/document.xml').data.toString('utf8')
  check('检索报告：标题与结论', xml.includes('检索报告') && xml.includes('存在需要规避的文件'), '')
  check('检索报告：样本清单带公开号', xml.includes('CN111111111A') && xml.includes('甲公司'), '')
  check('检索报告：矩阵含特征与证据',
    xml.includes('F1') && xml.includes('退避重试后恢复默认周期') && xml.includes('失败后按逐级拉长的间隔重试对时'), '')
  check('检索报告：风险与补充检索式', xml.includes('CN111111111A 的权要 1') && xml.includes('传感节点 AND 退避 AND 对时'), '')
  check('检索报告：不含交底书特有章节', !xml.includes('技术关键点和欲保护点'), '')
}
const rels = files.find(file => file.name === '_rels/.rels').data.toString('utf8')
check('rels 指向 word/document.xml', rels.includes('Target="word/document.xml"'), rels.slice(0, 200))

const escaped = docx.disclosureDocx({ title: 'A & B <C>', content: { technical_field: 'x < y & z' } })
const escapedXml = docx.readZip(escaped).find(file => file.name === 'word/document.xml').data.toString('utf8')
check('XML 特殊字符被转义', escapedXml.includes('A &amp; B &lt;C&gt;') && escapedXml.includes('x &lt; y &amp; z'), '')

/* 交接包附件确实是 docx */
vault.bind({
  async resolve() { return undefined },
  async describe() { return { configured: false, writable: false } },
  async set() {},
  async unset() {},
})

const caseId = db.createCase('弱网退避对时', '嵌入式系统', '张工')
db.saveArtifact(caseId, 'disclosure', content)
db.saveArtifact(caseId, 'feature_tree', { necessary_features: [{ id: 'F1', name: '退避对时', detail: '逐级拉长' }] })
db.saveArtifact(caseId, 'search_plan', { query_groups: [] })
db.saveArtifact(caseId, 'research_report', { rows: [], conclusion: '未检索到相关文件' })
db.saveArtifact(caseId, 'drawings', { files: ['fig1.png'] })
const pkg = handoff.assemble(caseId, ['退避必须逐级拉长吗？'], '秘密', true)
const draft = await handoff.send(caseId, pkg.package.package_id, null)
check('无账户时仍退回草稿（不影响导出能力）', draft.mode === 'DRAFT', draft)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
