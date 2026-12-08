// DSH 工具注册：21 个领域工具 + patent_idea，含案件解析与错误路径
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-tools-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'tools.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const toolkit = await import(new URL('../plugin/lib/toolkit.js', import.meta.url).href)
const { apply } = await import(new URL('../plugin/index.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ------------------------------------------------------- registration */

const registered = new Map()
apply({
  effect(callback) { return callback() },
  get(name) {
    if (name === 'webServer') return { register() { return () => {} } }
    if (name === 'tools') return { register(definition) { registered.set(definition.name, definition); return () => {} } }
    if (name === 'credentials') return undefined
    return undefined
  },
})

check('注册了 30 个领域工具 + patent_idea', registered.size === 31, registered.size)
check('全部带 patent_ 前缀', [...registered.keys()].every(name => name === 'patent_idea' || name.startsWith('patent_')), [...registered.keys()])

const defs = [...registered.values()]
check('每个定义都有 description/parameters/output/execute',
  defs.every(d => d.description && d.parameters && d.output && typeof d.execute === 'function'), defs[0]?.name)

const caseScoped = defs.filter(d => d.parameters.properties?.case_id)
check('案件级工具都接受 case_id', caseScoped.length === 24, caseScoped.length)
const globalTools = defs.filter(d => d !== registered.get('patent_idea') && !d.parameters.properties?.case_id)
check('全局工具不需要 case_id', globalTools.length === 6, globalTools.map(d => d.name))

check('没有任何工具带 value/secret 参数（密码箱不暴露给模型）',
  defs.every(d => !Object.keys(d.parameters.properties ?? {}).some(key => /value|secret|password/i.test(key))),
  defs.flatMap(d => Object.keys(d.parameters.properties ?? {})).filter(key => /value|secret|password/i.test(key)))

/* --------------------------------------------------------- case resolve */

let err = null
try { toolkit.resolveCaseId({}) } catch (error) { err = error }
check('无案件时给出明确指引', /还没有案件/.test(err?.message ?? ''), err?.message)

const caseA = db.createCase('A 案', '封装工艺', '张工')
check('只有一个案件时可省略 case_id', toolkit.resolveCaseId({}) === caseA, toolkit.resolveCaseId({}))

const caseB = db.createCase('B 案', '传感节点', '李工')
err = null
try { toolkit.resolveCaseId({}) } catch (error) { err = error }
check('多个案件时拒绝猜测并列出清单',
  /请传 case_id/.test(err?.message ?? '') && err.message.includes(`#${caseA}`) && err.message.includes(`#${caseB}`), err?.message)

check('显式 case_id 生效', toolkit.resolveCaseId({ case_id: caseB }) === caseB)
err = null
try { toolkit.resolveCaseId({ case_id: 9999 }) } catch (error) { err = error }
check('不存在的 case_id 报错', /不存在/.test(err?.message ?? ''), err?.message)

/* ------------------------------------------------------------- execute */

const state = await registered.get('patent_get_case_state').execute({ case_id: caseA })
check('get_case_state 返回状态与产物', state.state === 'IDEA' && Array.isArray(state.artifacts), state)

const added = await registered.get('patent_add_fragment').execute({ case_id: caseA, source: 'code', text: '退避对时 30→300 s，续航 19.2 个月' })
check('add_fragment 返回带案件号的 FR 编号', added.ref_id === `FR-${caseA}-0001`, added)

err = null
try { await registered.get('patent_transition_state').execute({ case_id: caseA, state: 'SCREEN' }) } catch (error) { err = error }
check('未签 Gate 时工具调用失败并说明原因', /人工 Gate 未通过/.test(err?.message ?? ''), err?.message)
check('失败后状态未被改动', db.caseState(caseA) === 'IDEA', db.caseState(caseA))

db.decideGate(caseA, 'SCREEN_DECISION', 'PASS', 'test', 'harness')
const moved = await registered.get('patent_transition_state').execute({ case_id: caseA, state: 'SCREEN' })
check('签完 Gate 后同一工具推进成功', moved.ok === true && moved.state === 'SCREEN', moved)

const dedup = await registered.get('patent_vector_dedup').execute({ text: '退避对时与时钟漂移' })
check('全局工具（查重）可直接调用', Array.isArray(dedup.hits), dedup)

const spots = await registered.get('patent_find_blind_spots').execute({})
check('全局工具（盲区）可直接调用', Array.isArray(spots.blind_spots), spots)

const ideas = await registered.get('patent_list_ideas').execute({})
check('全局工具（收件箱）可直接调用', Array.isArray(ideas.ideas), ideas)

let auditErr = null
try { await registered.get('patent_audit_traceability').execute({ case_id: caseA }) } catch (error) { auditErr = error }
check('缺特征树时溯源以工具错误返回可执行指引', /特征树/.test(auditErr?.message ?? ''), auditErr?.message)

const list = await registered.get('patent_idea').execute({ action: 'list' })
check('patent_idea list 仍可用且列出两个案件', list.ok === true && list.text.includes('共 2 个案件'), list.text)

/* ------------------------------------------------------------- render */

/* 评估未回答时，Agent 不能自己生成九点（用户要求：先回答再出表单） */
{
  const caseId = db.createCase('评估待回答', '', '')
  db.addFragment(caseId, '想法原文', '桌面级贴标机')
  db.addCaseMessage(caseId, 'user', '我想设计一台桌面级的贴标机', {})
  db.saveArtifact(caseId, 'idea_assessment', {
    verdict: '需要补充后进入',
    based_on_message_id: db.lastUserMessageId(caseId),
    questions: ['重试方式？', '节点类型？', '重试调度方式？'],
  })

  const orchestrator = await import(new URL('../plugin/lib/orchestrator.js', import.meta.url).href)
  const blocked = await orchestrator.execTool(caseId, 'suggest_form', {})
  check('评估后未回答 → 生成九点被拒绝',
    blocked?.ok === false && /待确认问题/.test(String(blocked.error ?? '')), blocked)

  // 用户回答之后（新用户消息晚于评估）放行
  db.addCaseMessage(caseId, 'user', '压辊式，BLE 节点，定时器', {})
  const stillPending = db.assessmentPending(caseId)
  check('用户回答后不再拦截', stillPending === null, stillPending)
}

const rendered = registered.get('patent_get_case_state').output.render({}, { state: 'IDEA', artifacts: [] })
check('render 返回单个 text block', rendered.length === 1 && rendered[0].type === 'text' && rendered[0].text.includes('IDEA'), rendered)

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
