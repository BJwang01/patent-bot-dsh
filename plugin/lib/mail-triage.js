/**
 * 收信分诊：一封来信算不算"案子相关"，以及归到哪个案件。
 *
 * 两道闸，按强度排序：
 * 1. **线程**：回信头里的 In-Reply-To / References 命中我们发信时记下的 Message-ID
 *    —— 律师用哪个地址回都算数，最强。
 * 2. **白名单**：发件人命中代理所地址或 `@域名`。
 *
 * 都不命中就丢弃：不读正文、不入库、界面不出现。
 * 这是隐私边界的关键——"读整箱但自律"变成"只读被追踪到的那几封"。
 */
import * as db from './db.js'

/** 判一封来信：命中返回 { caseId, reason }，否则 null。 */
export function classifyIncoming(item) {
  if (!item) return null
  const refs = `${item.inReplyTo ?? ''} ${item.references ?? ''}`.trim()
  if (refs) {
    const thread = db.findThreadByReferences(refs)
    if (thread) return { caseId: thread.case_id ?? null, reason: 'thread' }
  }
  const sender = db.matchAllowlist(item.from)
  if (sender) return { caseId: sender.case_id ?? null, reason: 'sender' }
  return null
}

/** 批量分诊：kept 是要入库的（带 caseId/reason），ignored 是丢弃数。 */
export function triage(items) {
  const kept = []
  let ignored = 0
  for (const item of items ?? []) {
    const match = classifyIncoming(item)
    if (!match) { ignored += 1; continue }
    kept.push({ ...item, caseId: match.caseId, reason: match.reason })
  }
  return { kept, ignored }
}
