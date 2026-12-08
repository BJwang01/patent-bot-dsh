import * as db from './db.js'
import * as vault from './vault.js'
import { TOOLS, execTool } from './orchestrator.js'

/**
 * 把编排器内部的 30 个工具暴露成 DSH 工具，主对话里也能直接调用。
 *
 * 三处适配：
 * 1. 命名：加 `patent_` 前缀，避免 `add_fragment` 这类通用名与其他插件撞车
 * 2. 案件：DSH 的工具调用没有"当前案件"，所以案件级工具加 `case_id` 参数；
 *    只有一个案件时可省略，多个案件时回错误并列出清单（不让模型瞎猜）
 * 3. 净化：结果统一过 vault.redact，防止任何路径把密钥带进上下文
 */

/** Tools that operate on one case. */
const CASE_SCOPED = new Set([
  'get_case_state',
  'add_fragment',
  'capture_idea',
  'build_feature_tree',
  'plan_search',
  'draft_disclosure',
  'review_draft',
  'analyze_oa',
  'check_disclosure_risk',
  'transition_state',
  'get_gate_status',
  'resolve_source_ref',
  'plan_steps',
  'assess_idea',
  'draft_response',
  'ingest_feedback',
  'suggest_form',
  'run_search',
  'import_search',
  'build_search_report',
  'propose_revisions',
  'audit_traceability',
  'diff_agency_draft',
  'answer_clarification',
])

export const PREFIX = 'patent_'

function caseHint(limit = 5) {
  const cases = db.listCases()
  return cases.slice(0, limit)
    .map(item => `#${item.id} ${item.title}（${item.state}）`)
    .join('；')
}

/** Resolve which case a call targets; never guess between several. */
export function resolveCaseId(args = {}) {
  if (args.case_id !== undefined && args.case_id !== null && args.case_id !== '') {
    const id = Number(args.case_id)
    if (!Number.isInteger(id)) throw new Error('case_id 必须是整数')
    if (!db.getCase(id)) throw new Error(`案件 #${id} 不存在；当前案件：${caseHint() || '（无）'}`)
    return id
  }
  const cases = db.listCases()
  if (!cases.length) throw new Error('还没有案件：先用 patent_idea 建一个，或到「专利智能体」面板新建')
  if (cases.length === 1) return cases[0].id
  throw new Error(`当前有 ${cases.length} 个案件，请传 case_id：${caseHint()}`)
}

function renderValue(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(vault.redact(value), null, 2)
  return [{ type: 'text', text: text.length > 6000 ? `${text.slice(0, 6000)}…（已截断，共 ${text.length} 字符）` : text }]
}

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {},
  additionalProperties: true,
}

/** One DSH ToolDefinition per orchestrator tool. */
export function buildToolDefinitions() {
  return TOOLS.map(tool => {
    const fn = tool.function
    const base = fn.parameters ?? { type: 'object', properties: {}, required: [] }
    const needsCase = CASE_SCOPED.has(fn.name)
    const properties = needsCase
      ? {
        case_id: {
          type: 'integer',
          description: '案件 ID。只有一个案件时可以省略；有多个案件时必须指定',
        },
        ...(base.properties ?? {}),
      }
      : (base.properties ?? {})
    return {
      name: `${PREFIX}${fn.name}`,
      description: fn.description,
      parameters: {
        type: 'object',
        properties,
        required: base.required ?? [],
        additionalProperties: false,
      },
      output: {
        schema: OUTPUT_SCHEMA,
        render: (args, value) => renderValue(value),
      },
      async execute(args = {}) {
        const caseId = needsCase ? resolveCaseId(args) : null
        const cleaned = { ...args }
        delete cleaned.case_id
        const result = await execTool(caseId, fn.name, cleaned)
        // Hard failures surface as tool errors so the model can change strategy.
        if (result && typeof result === 'object' && result.ok === false && result.error) {
          throw new Error(String(result.error))
        }
        return vault.redact(result)
      },
    }
  })
}

/** Names, for tests and for the workbench's "exposed tools" readout. */
export function toolNames() {
  return TOOLS.map(tool => `${PREFIX}${tool.function.name}`)
}
