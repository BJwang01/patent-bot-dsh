// Deterministic unit test for the landing decision (no model calls).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-landing-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'landing.db')

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const orch = await import(new URL('../plugin/lib/orchestrator.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail).slice(0, 240)}`)
}

const caseId = db.createCase('TEST-landing')
const tool = (name, result = { ok: true }) => ({ type: 'tool', turn: 1, name, args: {}, result })

check('没调用工具 → intake', orch.landing(caseId, []).tab === 'intake', orch.landing(caseId, []))

const ideaOnly = orch.landing(caseId, [tool('capture_idea')])
check('只做了 Idea 卡 → intake', ideaOnly.tab === 'intake' && ideaOnly.section.includes('Idea Card'), ideaOnly)

const ideaThenTree = orch.landing(caseId, [tool('capture_idea'), tool('build_feature_tree')])
check('先卡后树 → 落特征树（取最后产出的产物）',
  ideaThenTree.tab === 'tree' && ideaThenTree.artifacts.join(',').includes('feature_tree'), ideaThenTree)

const treeThenDraft = orch.landing(caseId, [tool('build_feature_tree'), tool('draft_disclosure')])
check('树后成文 → 落交底书', treeThenDraft.tab === 'doc', treeThenDraft)

const oa = orch.landing(caseId, [tool('analyze_oa')])
check('OA 解读 → 审稿台', oa.tab === 'review', oa)

const failedTool = orch.landing(caseId, [tool('capture_idea', { ok: false, error: '素材池为空' }), tool('analyze_oa', { ok: false, error: '缺少特征树' })])
check('工具全失败 → 回落 intake', failedTool.tab === 'intake', failedTool)

const searchOnly = orch.landing(caseId, [tool('plan_search')])
check('检索策略 → 特征树板块', searchOnly.tab === 'tree' && searchOnly.section.includes('检索'), searchOnly)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
