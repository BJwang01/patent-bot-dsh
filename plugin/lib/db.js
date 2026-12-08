import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

/**
 * Port of the kernel's store.py (L0/L3 data layer).
 *
 * Contract preserved 1:1 with the Python version:
 * - A patent is a Case, not a conversation; state lives in SQLite.
 * - Six human gates are hard constraints: transition() refuses without a PASS.
 * - Every LLM citation must resolve to a real fragment (FR-xxxx) or the claim is dropped.
 */

export const STATES = ['IDEA', 'SCREEN', 'DISCLOSURE', 'AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED']

/**
 * 允许的状态边。状态机不再是"随便填一个合法枚举就能跳"：
 * 只能沿这条链往前走，CLOSED 是终点。要加回退（例如代理阶段打回改交底书），
 * 必须在这里显式写一条边——让"能跳回去"变成一个被审阅过的决定，而不是意外。
 */
export const STATE_EDGES = {
  IDEA: ['SCREEN'],
  SCREEN: ['DISCLOSURE'],
  DISCLOSURE: ['AGENCY'],
  AGENCY: ['FILING'],
  FILING: ['EXAM'],
  EXAM: ['RESPONSE', 'CLOSED'],
  RESPONSE: ['EXAM', 'CLOSED'],
  CLOSED: [],
}

export function nextStates(state) {
  return STATE_EDGES[state] ?? []
}

/**
 * 每个 Gate 允许在哪些阶段签（前一阶段 + 所在阶段，支持驳回后复议）。
 * 目的：不能在第 1 步就把第 5 步的签字预存好。
 */
export const GATE_STATES = {
  IDEA_CONFIRM: ['IDEA', 'SCREEN'],
  SCREEN_DECISION: ['IDEA', 'SCREEN'],
  DISCLOSURE_SIGN: ['SCREEN', 'DISCLOSURE'],
  FILING_SIGN: ['AGENCY', 'FILING'],
  RESPONSE_SIGN: ['EXAM', 'RESPONSE'],
  ARCHIVE_CONFIRM: ['EXAM', 'RESPONSE', 'CLOSED'],
}

export const STATE_GATES = {
  SCREEN: 'SCREEN_DECISION',
  DISCLOSURE: 'DISCLOSURE_SIGN',
  FILING: 'FILING_SIGN',
  RESPONSE: 'RESPONSE_SIGN',
  CLOSED: 'ARCHIVE_CONFIRM',
}

export const GATE_LABELS = {
  IDEA_CONFIRM: '立项确认（草稿定稿后开工）',
  SCREEN_DECISION: '申请决策（申请/防御性公开/放弃）',
  DISCLOSURE_SIGN: '交底书签署（发明人 + IPR）',
  FILING_SIGN: '定稿提交签署（发明人）',
  RESPONSE_SIGN: '答辩终审签署（IPR / 代理人）',
  ARCHIVE_CONFIRM: '署名奖励与归档确认',
}

export class GateBlocked extends Error {
  constructor(gate, label) {
    super(`人工 Gate 未通过，无法推进：${label}（${gate}）`)
    this.name = 'GateBlocked'
    this.gate = gate
    this.label = label
    this.status = 409
  }
}

export function now() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function dbPath() {
  if (process.env.PATENT_AGENT_DB_PATH) return path.resolve(process.env.PATENT_AGENT_DB_PATH)
  const override = process.env.PATENT_AGENT_CONFIG_DIR
  const dir = override && override.trim()
    ? path.resolve(override.trim())
    : path.join(os.homedir(), '.dsh', 'patent-agent')
  return path.join(dir, 'patent_agent.db')
}

const SCHEMA = `
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=3000;

CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  tech_domain TEXT DEFAULT '',
  inventors TEXT DEFAULT '',
  state TEXT NOT NULL DEFAULT 'IDEA',
  raw_title TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  source_refs TEXT DEFAULT '[]',
  current INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);
CREATE INDEX IF NOT EXISTS idx_art_case_kind ON artifacts(case_id, kind, current);

CREATE TABLE IF NOT EXISTS fragments (
  id TEXT NOT NULL,
  case_id INTEGER NOT NULL,
  source TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (case_id, id),
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fragments_case_id ON fragments(case_id, id);

CREATE TABLE IF NOT EXISTS gate_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  gate TEXT NOT NULL,
  decision TEXT NOT NULL,
  note TEXT DEFAULT '',
  decided_by TEXT DEFAULT '用户',
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER,
  agent TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  status TEXT NOT NULL,
  detail TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS disclosure_check (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  paper INTEGER DEFAULT 0,
  product INTEGER DEFAULT 0,
  opensource INTEGER DEFAULT 0,
  exhibition INTEGER DEFAULT 0,
  note TEXT DEFAULT '',
  checked_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE TABLE IF NOT EXISTS signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT NOT NULL,
  source_path TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  summary TEXT DEFAULT '',
  detected_at TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0,
  UNIQUE(source_type, source_path, fingerprint)
);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  signal_id INTEGER,
  case_id INTEGER,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  why_relevant TEXT NOT NULL,
  source_refs TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'PENDING',
  confidence REAL DEFAULT 0.5,
  created_at TEXT NOT NULL,
  FOREIGN KEY(signal_id) REFERENCES signals(id),
  FOREIGN KEY(case_id) REFERENCES cases(id)
);
CREATE INDEX IF NOT EXISTS idx_ideas_status ON ideas(status);

CREATE TABLE IF NOT EXISTS idea_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idea_id INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY(idea_id) REFERENCES ideas(id)
);

CREATE TABLE IF NOT EXISTS public_disclosures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER,
  kind TEXT NOT NULL,
  disclosed_at TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE TABLE IF NOT EXISTS handoff_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  components TEXT NOT NULL,
  completeness INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);
CREATE INDEX IF NOT EXISTS idx_handoff_case ON handoff_packages(case_id, version DESC);

CREATE TABLE IF NOT EXISTS agency_routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  package_id INTEGER NOT NULL,
  agency TEXT NOT NULL,
  agent_name TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  classification TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  sent_at TEXT,
  ack_at TEXT,
  followup_at TEXT,
  cc_ipr INTEGER DEFAULT 1,
  FOREIGN KEY(package_id) REFERENCES handoff_packages(id)
);

CREATE TABLE IF NOT EXISTS clarifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  answer TEXT DEFAULT '',
  source_refs TEXT DEFAULT '[]',
  escalated INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL,
  answered_at TEXT,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE TABLE IF NOT EXISTS claim_amendments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  claim_no INTEGER NOT NULL,
  before_text TEXT DEFAULT '',
  after_text TEXT NOT NULL,
  reason TEXT NOT NULL,
  source_para TEXT DEFAULT '',
  overrange_check TEXT DEFAULT 'PENDING',
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);

CREATE TABLE IF NOT EXISTS case_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  meta TEXT DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY(case_id) REFERENCES cases(id)
);
CREATE INDEX IF NOT EXISTS idx_case_messages ON case_messages(case_id, id);

CREATE TABLE IF NOT EXISTS revision_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(case_id, item_id)
);

CREATE TABLE IF NOT EXISTS case_sessions (
  case_id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mail_accounts (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  host TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 465,
  secure INTEGER NOT NULL DEFAULT 1,
  user TEXT NOT NULL,
  from_name TEXT DEFAULT '',
  default_to TEXT DEFAULT '',
  cc TEXT DEFAULT '',
  vault_entry_id INTEGER,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL,
  uid TEXT NOT NULL,
  from_addr TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  case_id INTEGER,
  processed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(account, uid)
);

-- 发信线程种子：回信的 In-Reply-To / References 会带上这个 Message-ID
CREATE TABLE IF NOT EXISTS mail_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER,
  package_id INTEGER,
  message_id TEXT NOT NULL UNIQUE,
  to_addr TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_threads_case ON mail_threads(case_id);

-- 收信白名单：只有命中白名单或线程的邮件才会被读取/入库
CREATE TABLE IF NOT EXISTS mail_allowlist (
  pattern TEXT PRIMARY KEY,
  case_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deadlines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  due_date TEXT NOT NULL,
  note TEXT DEFAULT '',
  source TEXT DEFAULT 'manual',
  completed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_hits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  doc_id TEXT NOT NULL,
  title TEXT DEFAULT '',
  abstract TEXT DEFAULT '',
  applicants TEXT DEFAULT '',
  ipc TEXT DEFAULT '',
  pub_date TEXT DEFAULT '',
  claims TEXT DEFAULT '',
  legal_status TEXT DEFAULT '',
  url TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(case_id, doc_id)
);

CREATE TABLE IF NOT EXISTS vault_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'secret',
  purpose TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS vault_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER,
  ref TEXT DEFAULT '',
  action TEXT NOT NULL,
  tool TEXT DEFAULT '',
  purpose TEXT DEFAULT '',
  outcome TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vault_access_entry ON vault_access(entry_id, id);
`

let db = null


/**
 * 旧库的 fragments 以 id 为全局主键，导致不同案件的 FR-0001 互相覆盖（真实数据丢失）。
 * 这里重建表为 (case_id, id) 复合主键；已被覆盖的行无法找回，但之后不再串案。
 */
/** 归档位：不删数据，只从左侧案件列表隐藏。 */
function migrateArchived(handle) {
  const columns = handle.prepare('PRAGMA table_info(cases)').all()
  if (!columns.some(column => column.name === 'archived')) {
    handle.exec('ALTER TABLE cases ADD COLUMN archived INTEGER NOT NULL DEFAULT 0')
  }
}

/** 收信命中原因（thread / sender），旧库补列。 */
function migrateInboxReason(handle) {
  const columns = handle.prepare('PRAGMA table_info(inbox_messages)').all()
  if (!columns.some(column => column.name === 'match_reason')) {
    handle.exec("ALTER TABLE inbox_messages ADD COLUMN match_reason TEXT NOT NULL DEFAULT ''")
  }
}

/** 案件原话：标题被模型压短之后，用户当时怎么说的仍要留得住。 */
function migrateCaseRawTitle(handle) {
  const columns = handle.prepare('PRAGMA table_info(cases)').all()
  if (!columns.some(column => column.name === 'raw_title')) {
    handle.exec("ALTER TABLE cases ADD COLUMN raw_title TEXT NOT NULL DEFAULT ''")
  }
}

/** 把文本里的旧编号整体替换成新编号（边界匹配，不会命中 FR-23-0001 里的片段） */
function replaceRefTokens(text, mapping) {
  let out = String(text ?? '')
  for (const [oldId, newId] of mapping) {
    out = out.replace(new RegExp(`(?<![A-Za-z0-9-])${oldId}(?![A-Za-z0-9-])`, 'g'), newId)
  }
  return out
}

/**
 * 素材编号迁移：`FR-0001`（案件内自增）→ `FR-<案件号>-0001`（全局唯一）。
 * 同步改写该案件产物里的 source_refs 与正文中出现的引用，
 * 避免历史产物"看着有引用、实际对不上"。幂等：新编号不再匹配旧格式。
 */
function migrateFragmentIds(handle) {
  const legacy = handle.prepare(
    "SELECT case_id, id FROM fragments WHERE id GLOB 'FR-[0-9][0-9][0-9][0-9]' ORDER BY case_id, created_at, rowid",
  ).all()
  if (!legacy.length) return
  const byCase = new Map()
  for (const row of legacy) {
    const list = byCase.get(Number(row.case_id)) ?? []
    list.push(String(row.id))
    byCase.set(Number(row.case_id), list)
  }
  handle.exec('BEGIN')
  try {
    for (const [caseId, ids] of byCase) {
      const mapping = new Map()
      ids.sort()
      let seq = 0
      for (const oldId of ids) {
        seq += 1
        mapping.set(oldId, `FR-${caseId}-${String(seq).padStart(4, '0')}`)
      }
      for (const [oldId, newId] of mapping) {
        handle.prepare('UPDATE fragments SET id=? WHERE case_id=? AND id=?').run(newId, caseId, oldId)
      }
      const artifacts = handle.prepare('SELECT id, source_refs, content FROM artifacts WHERE case_id=?').all(caseId)
      for (const artifact of artifacts) {
        let refs = []
        try { refs = JSON.parse(artifact.source_refs || '[]') } catch { refs = [] }
        const nextRefs = Array.isArray(refs) ? refs.map(ref => mapping.get(String(ref)) ?? ref) : refs
        handle.prepare('UPDATE artifacts SET source_refs=?, content=? WHERE id=?')
          .run(JSON.stringify(nextRefs), replaceRefTokens(artifact.content, mapping), artifact.id)
      }
    }
    handle.exec('COMMIT')
  } catch (error) {
    handle.exec('ROLLBACK')
    throw error
  }
}

function migrateFragments(handle) {
  const row = handle.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='fragments'").get()
  if (!row || /PRIMARY KEY\s*\(\s*case_id/i.test(String(row.sql))) return
  handle.exec('BEGIN')
  try {
    handle.exec(`CREATE TABLE fragments_v2 (
      id TEXT NOT NULL,
      case_id INTEGER NOT NULL,
      source TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (case_id, id),
      FOREIGN KEY(case_id) REFERENCES cases(id)
    )`)
    handle.exec('INSERT OR IGNORE INTO fragments_v2(id,case_id,source,text,created_at) SELECT id,case_id,source,text,created_at FROM fragments')
    handle.exec('DROP TABLE fragments')
    handle.exec('ALTER TABLE fragments_v2 RENAME TO fragments')
    handle.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_fragments_case_id ON fragments(case_id, id)')
    handle.exec('COMMIT')
  } catch (error) {
    handle.exec('ROLLBACK')
    throw error
  }
}

/** 命中文献的权利要求摘要：判断"某特征是否被公开"要看权要，不能只看摘要。 */
function migrateSearchHitClaims(handle) {
  const columns = handle.prepare('PRAGMA table_info(search_hits)').all()
  if (!columns.some(column => column.name === 'claims')) {
    handle.exec("ALTER TABLE search_hits ADD COLUMN claims TEXT NOT NULL DEFAULT ''")
  }
}

export function open() {
  if (db) return db
  const target = dbPath()
  fs.mkdirSync(path.dirname(target), { recursive: true })
  db = new DatabaseSync(target)
  db.exec(SCHEMA)
  migrateArchived(db)
  migrateInboxReason(db)
  migrateCaseRawTitle(db)
  migrateFragments(db)
  migrateFragmentIds(db)
  migrateSearchHitClaims(db)
  return db
}

export function close() {
  if (!db) return
  try { db.close() } catch { /* ignore */ }
  db = null
}

function plain(row) {
  return row ? { ...row } : null
}

function parseMaybeJson(value, fallback) {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

/* ------------------------------------------------- clarifications / claims */

export function addClarification(caseId, question) {
  const info = open().prepare(
    "INSERT INTO clarifications(case_id,question,answer,source_refs,escalated,status,created_at) VALUES(?,?, '', '[]', 0, 'OPEN', ?)",
  ).run(Number(caseId), String(question), now())
  return Number(info.lastInsertRowid)
}

export function answerClarification(id, answer = '', refs = [], escalated = false) {
  open().prepare(
    'UPDATE clarifications SET answer=?, source_refs=?, escalated=?, status=?, answered_at=? WHERE id=?',
  ).run(
    String(answer ?? ''),
    JSON.stringify(refs ?? []),
    Number(Boolean(escalated)),
    escalated ? 'ESCALATED' : 'ANSWERED',
    now(),
    Number(id),
  )
  return true
}

export function listClarifications(caseId) {
  return open().prepare('SELECT * FROM clarifications WHERE case_id=? ORDER BY id DESC').all(Number(caseId))
    .map(row => ({ ...plain(row), source_refs: parseMaybeJson(row.source_refs, []) }))
}

export function addAmendment(caseId, claimNo, afterText, reason, beforeText = '', sourcePara = '', overrangeCheck = 'PENDING') {
  const info = open().prepare(
    'INSERT INTO claim_amendments(case_id,claim_no,before_text,after_text,reason,source_para,overrange_check,created_at) VALUES(?,?,?,?,?,?,?,?)',
  ).run(Number(caseId), Number(claimNo), String(beforeText ?? ''), String(afterText), String(reason),
    String(sourcePara ?? ''), String(overrangeCheck), now())
  return Number(info.lastInsertRowid)
}

export function listAmendments(caseId) {
  return open().prepare('SELECT * FROM claim_amendments WHERE case_id=? ORDER BY id DESC').all(Number(caseId)).map(plain)
}

/* ------------------------------------------------------------- handoff */

export function saveHandoff(caseId, components, completeness, lock = false) {
  const conn = open()
  const last = conn.prepare('SELECT version FROM handoff_packages WHERE case_id=? ORDER BY version DESC LIMIT 1').get(Number(caseId))
  const version = last ? last.version + 1 : 1
  if (lock) conn.prepare('UPDATE handoff_packages SET locked=1 WHERE case_id=? AND locked=0').run(Number(caseId))
  const info = conn.prepare(
    'INSERT INTO handoff_packages(case_id,version,components,completeness,locked,created_at) VALUES(?,?,?,?,0,?)',
  ).run(Number(caseId), version, JSON.stringify(components), Number(completeness), now())
  return Number(info.lastInsertRowid)
}

export function getHandoff(caseId, version = null) {
  const conn = open()
  const row = version
    ? conn.prepare('SELECT * FROM handoff_packages WHERE case_id=? AND version=?').get(Number(caseId), Number(version))
    : conn.prepare('SELECT * FROM handoff_packages WHERE case_id=? ORDER BY version DESC LIMIT 1').get(Number(caseId))
  if (!row) return null
  const data = plain(row)
  data.components = parseMaybeJson(data.components, data.components)
  // 已发送时带上"发给谁"，界面标签可以直接显示
  const thread = data.sent_at ? lastSentThread(data.id) : null
  data.sent_to = thread?.to_addr ?? ''
  return data
}

export function lockHandoff(packageId) {
  open().prepare('UPDATE handoff_packages SET locked=1 WHERE id=?').run(Number(packageId))
  return true
}

/** 真实发信成功后调用：写 sent_at。界面靠它显示「已发送」并阻止误重发。 */
export function markPackageSent(packageId) {
  open().prepare('UPDATE handoff_packages SET locked=1, sent_at=? WHERE id=?').run(now(), Number(packageId))
  return getHandoffById(packageId)
}

export function getHandoffById(packageId) {
  const row = open().prepare('SELECT * FROM handoff_packages WHERE id=?').get(Number(packageId))
  if (!row) return null
  const data = plain(row)
  data.components = parseMaybeJson(data.components, {})
  return data
}

export function addRoute(packageId, agency, agentName, reason, classification, ccIpr = 1) {
  const info = open().prepare(
    "INSERT INTO agency_routes(package_id,agency,agent_name,reason,classification,status,cc_ipr) VALUES(?,?,?,?,?,'DRAFT',?)",
  ).run(Number(packageId), String(agency), String(agentName ?? ''), String(reason ?? ''), String(classification ?? ''), Number(ccIpr))
  return Number(info.lastInsertRowid)
}

export function markRouteSent(routeId) {
  const conn = open()
  conn.prepare("UPDATE agency_routes SET status='SENT', sent_at=? WHERE id=?").run(now(), Number(routeId))
  conn.prepare('UPDATE handoff_packages SET sent_at=? WHERE id=(SELECT package_id FROM agency_routes WHERE id=?)').run(now(), Number(routeId))
  return true
}

export function listRoutes(limit = 50) {
  return open().prepare('SELECT * FROM agency_routes ORDER BY id DESC LIMIT ?').all(Number(limit)).map(plain)
}

/* ------------------------------------------------------------------ cases */

export function createCase(title, techDomain = '', inventors = '', rawTitle = '') {
  const conn = open()
  const stamp = now()
  const info = conn.prepare(
    'INSERT INTO cases(title,tech_domain,inventors,state,raw_title,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
  ).run(String(title), String(techDomain), String(inventors), 'IDEA', String(rawTitle ?? ''), stamp, stamp)
  return Number(info.lastInsertRowid)
}

/** 只改标题（LLM 重新概括时用），不动 updated_at，避免列表顺序跳动。 */
export function setCaseTitle(caseId, title) {
  const text = String(title ?? '').trim()
  if (!text) return getCase(caseId)
  open().prepare('UPDATE cases SET title=? WHERE id=?').run(text, Number(caseId))
  return getCase(caseId)
}

export function listCases(options = {}) {
  const includeArchived = options?.includeArchived === true
  const sql = includeArchived
    ? 'SELECT * FROM cases ORDER BY updated_at DESC'
    : 'SELECT * FROM cases WHERE COALESCE(archived, 0) = 0 ORDER BY updated_at DESC'
  return open().prepare(sql).all().map(plain)
}

/** 归档/恢复：只改标记，不动 updated_at，避免列表顺序跳动。 */
export function setCaseArchived(caseId, archived) {
  const id = Number(caseId)
  const handle = open()
  if (!handle.prepare('SELECT id FROM cases WHERE id=?').get(id)) return { ok: false, reason: 'not-found' }
  handle.prepare('UPDATE cases SET archived=? WHERE id=?').run(archived ? 1 : 0, id)
  return { ok: true, id, archived: Boolean(archived) }
}

export function getCase(caseId) {
  return plain(open().prepare('SELECT * FROM cases WHERE id=?').get(Number(caseId)))
}

export function caseState(caseId) {
  const row = open().prepare('SELECT state FROM cases WHERE id=?').get(Number(caseId))
  return row ? row.state : null
}

/** Promote state; a gate without a PASS record blocks with GateBlocked (HTTP 409). */
export function transition(caseId, targetState) {
  if (!STATES.includes(targetState)) throw new Error(`未知状态: ${targetState}`)
  const current = caseState(caseId)
  if (current === null) throw new Error('Case 不存在')
  if (current === targetState) return { ok: true, note: '状态未变化' }

  const allowed = nextStates(current)
  if (!allowed.includes(targetState)) {
    throw new Error(`不允许从 ${current} 推进到 ${targetState}（当前可去：${allowed.join('、') || '无'}）`)
  }

  const gate = STATE_GATES[targetState]
  if (gate) {
    // 看最近一次判定，而不是"历史上曾经 PASS 过"：先签后撤必须真的拦住
    const latest = open().prepare(
      'SELECT decision FROM gate_log WHERE case_id=? AND gate=? ORDER BY id DESC LIMIT 1',
    ).get(Number(caseId), gate)
    if (!latest || latest.decision !== 'PASS') throw new GateBlocked(gate, GATE_LABELS[gate] ?? gate)
  }

  open().prepare('UPDATE cases SET state=?, updated_at=? WHERE id=?')
    .run(targetState, now(), Number(caseId))
  return { ok: true, from: current, to: targetState }
}

/* ------------------------------------------------------------------ gates */

export function decideGate(caseId, gate, decision, note = '', decidedBy = '用户') {
  if (decision !== 'PASS' && decision !== 'REJECT') throw new Error('decision 必须是 PASS 或 REJECT')
  if (!GATE_LABELS[gate]) throw new Error('未知 Gate')
  const item = getCase(caseId)
  if (!item) throw new Error('案件不存在')
  const allowed = GATE_STATES[gate] ?? []
  if (allowed.length && !allowed.includes(item.state)) {
    throw new Error(`${GATE_LABELS[gate]}（${gate}）只能在 ${allowed.join(' / ')} 阶段签，当前是 ${item.state}`)
  }
  open().prepare(
    'INSERT INTO gate_log(case_id,gate,decision,note,decided_by,created_at) VALUES(?,?,?,?,?,?)',
  ).run(Number(caseId), gate, decision, String(note), String(decidedBy), now())
  return { ok: true, gate, decision }
}

export function gateStatus(caseId) {
  const conn = open()
  const result = {}
  for (const [gate, label] of Object.entries(GATE_LABELS)) {
    const row = conn.prepare(
      'SELECT decision, created_at, note FROM gate_log WHERE case_id=? AND gate=? ORDER BY id DESC LIMIT 1',
    ).get(Number(caseId), gate)
    result[gate] = {
      label,
      decision: row ? row.decision : 'PENDING',
      at: row ? row.created_at : null,
      note: row ? row.note : '',
    }
  }
  return result
}

/* -------------------------------------------------------------- artifacts */

/**
 * 保存产物。
 * - bumpVersion=true：新建一个版本（手动改稿、明确的迭代）
 * - bumpVersion=false：**就地更新当前版本**，不再插一条同版本号的重复行
 *   （旧实现这么插，导致同一 kind 出现两条 version=1，按版本号取内容会拿到旧的那条）
 */
export function saveArtifact(caseId, kind, content, sourceRefs = [], bumpVersion = false) {
  const conn = open()
  const last = conn.prepare(
    'SELECT version FROM artifacts WHERE case_id=? AND kind=? ORDER BY version DESC LIMIT 1',
  ).get(Number(caseId), kind)
  const payload = typeof content === 'string' ? content : JSON.stringify(content)
  const refs = JSON.stringify(sourceRefs ?? [])

  if (!bumpVersion && last) {
    const current = conn.prepare(
      'SELECT id FROM artifacts WHERE case_id=? AND kind=? AND current=1 ORDER BY version DESC LIMIT 1',
    ).get(Number(caseId), kind)
    if (current) {
      conn.prepare('UPDATE artifacts SET content=?, source_refs=?, created_at=? WHERE id=?')
        .run(payload, refs, now(), current.id)
      return Number(current.id)
    }
  }

  const version = bumpVersion && last ? last.version + 1 : (last ? last.version : 1)
  conn.prepare('UPDATE artifacts SET current=0 WHERE case_id=? AND kind=?').run(Number(caseId), kind)
  const info = conn.prepare(
    'INSERT INTO artifacts(case_id,kind,version,content,source_refs,current,created_at) VALUES(?,?,?,?,?,1,?)',
  ).run(
    Number(caseId),
    kind,
    version,
    payload,
    refs,
    now(),
  )
  return Number(info.lastInsertRowid)
}


/**
 * 清理旧版本：每个 kind 只保留最近 keep 个版本，current 永远保留。
 * 返回 { deleted, kept }，便于界面显示与测试断言。
 */
export function pruneArtifacts(caseId, kind = null, keep = 3) {
  const id = Number(caseId)
  const limit = Math.max(1, Math.min(50, Number(keep) || 3))
  const conn = open()
  const kinds = kind
    ? [String(kind)]
    : conn.prepare('SELECT DISTINCT kind FROM artifacts WHERE case_id=?').all(id).map(row => row.kind)

  let deleted = 0
  const kept = {}
  conn.exec('BEGIN')
  try {
    for (const name of kinds) {
      const rows = conn.prepare(
        'SELECT id, version, current FROM artifacts WHERE case_id=? AND kind=? ORDER BY version DESC',
      ).all(id, name)
      const keepIds = new Set(rows.filter(row => row.current).map(row => row.id))
      for (const row of rows) {
        if (keepIds.size >= limit) break
        if (!keepIds.has(row.id)) keepIds.add(row.id)
      }
      for (const row of rows) {
        if (keepIds.has(row.id)) continue
        conn.prepare('DELETE FROM artifacts WHERE id=?').run(row.id)
        deleted += 1
      }
      kept[name] = keepIds.size
    }
    conn.exec('COMMIT')
  } catch (error) {
    conn.exec('ROLLBACK')
    throw error
  }
  return { deleted, kept, keep: limit }
}

/**
 * 评估之后用户是否已经回应过。
 * 返回 null 表示"可以继续"；返回 {questions} 表示必须先让用户回答。
 * 优先用消息 ID 作锚点（秒级时间戳在同一秒内区分不开），老数据回退到时间比较。
 */
export function assessmentPending(caseId) {
  const conn = open()
  const assessment = conn.prepare(
    "SELECT content, created_at FROM artifacts WHERE case_id=? AND kind='idea_assessment' AND current=1 ORDER BY version DESC, id DESC LIMIT 1",
  ).get(Number(caseId))
  if (!assessment) return null
  const content = parseMaybeJson(assessment.content, {})
  const anchor = Number(content?.based_on_message_id ?? 0)
  const replies = anchor > 0
    ? Number(conn.prepare("SELECT COUNT(*) n FROM case_messages WHERE case_id=? AND role='user' AND id > ?").get(Number(caseId), anchor)?.n ?? 0)
    : Number(conn.prepare("SELECT COUNT(*) n FROM case_messages WHERE case_id=? AND role='user' AND created_at > ?").get(Number(caseId), assessment.created_at)?.n ?? 0)
  if (replies > 0) return null
  const questions = Array.isArray(content.questions) ? content.questions.filter(Boolean).slice(0, 5) : []
  return { questions, assessed_at: assessment.created_at }
}

/** 最近一条用户消息的 id（评估时记下它，用来判断"之后有没有回答"） */
export function lastUserMessageId(caseId) {
  const row = open().prepare("SELECT id FROM case_messages WHERE case_id=? AND role='user' ORDER BY id DESC LIMIT 1").get(Number(caseId))
  return Number(row?.id ?? 0)
}


export function getArtifact(caseId, kind, version = null) {
  const conn = open()
  const row = version
    ? conn.prepare(
      'SELECT * FROM artifacts WHERE case_id=? AND kind=? AND version=? ORDER BY current DESC, id DESC LIMIT 1',
    ).get(Number(caseId), kind, Number(version))
    : conn.prepare('SELECT * FROM artifacts WHERE case_id=? AND kind=? AND current=1 ORDER BY version DESC LIMIT 1').get(Number(caseId), kind)
  if (!row) return null
  const data = plain(row)
  data.content = parseMaybeJson(data.content, data.content)
  data.source_refs = parseMaybeJson(data.source_refs, [])
  return data
}

export function listArtifactVersions(caseId, kind) {
  return open().prepare(
    'SELECT id, version, created_at, current FROM artifacts WHERE case_id=? AND kind=? ORDER BY version DESC',
  ).all(Number(caseId), kind).map(plain)
}

export function listArtifacts(caseId) {
  return open().prepare(
    'SELECT id,kind,version,current,created_at FROM artifacts WHERE case_id=? ORDER BY kind,version DESC',
  ).all(Number(caseId)).map(plain)
}

/* -------------------------------------------------------------- fragments */

/**
 * 素材编号：`FR-<案件号>-<序号>`，全局唯一。
 * 旧格式 `FR-0001` 是案件内自增，跨案必然同号——同一串在不同案件里各有其人，
 * 复制/挪用时会把 A 案的证据静默解析成 B 案的另一条素材。新号带上案件号即可杜绝。
 */
function nextFragmentId(conn, caseId) {
  const rows = conn.prepare('SELECT id FROM fragments WHERE case_id=?').all(Number(caseId))
  let max = 0
  for (const row of rows) {
    const match = String(row.id).match(/^FR-(?:\d+-)?(\d+)$/)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `FR-${Number(caseId)}-${String(max + 1).padStart(4, '0')}`
}

const SCOPED_REF = /^FR-(\d+)-(\d{1,6})$/

/** 带案件号的新编号返回其归属案件；旧编号返回 null（只能按本案处理）。 */
export function refOwnerCase(ref) {
  const match = String(ref ?? '').trim().match(SCOPED_REF)
  return match ? Number(match[1]) : null
}

export function addFragment(caseId, source, text, fragmentId = null) {
  const conn = open()
  const id = fragmentId || nextFragmentId(conn, caseId)
  conn.prepare('INSERT OR REPLACE INTO fragments(id,case_id,source,text,created_at) VALUES(?,?,?,?,?)')
    .run(id, Number(caseId), String(source), String(text), now())
  return id
}

export function listFragments(caseId) {
  return open().prepare('SELECT * FROM fragments WHERE case_id=? ORDER BY id').all(Number(caseId)).map(plain)
}

/** Returns [validIds, invalidIds]; callers must drop every claim holding an invalid ref. */
export function verifyRefs(caseId, refs) {
  if (!refs || !refs.length) return [[], []]
  const conn = open()
  const valid = []
  const invalid = []
  for (const ref of refs) {
    const id = typeof ref === 'string' ? ref : (ref && ref.id) || ''
    // 编号里写了别的案件号 → 直接判无效，不做"按本案同号顶替"的猜测
    const owner = refOwnerCase(id)
    if (owner !== null && owner !== Number(caseId)) { invalid.push(id); continue }
    const row = conn.prepare('SELECT id FROM fragments WHERE case_id=? AND id=?').get(Number(caseId), id)
    if (row) valid.push(id)
    else invalid.push(id)
  }
  return [valid, invalid]
}

export function resolveRef(caseId, refId) {
  const owner = refOwnerCase(refId)
  if (owner !== null && owner !== Number(caseId)) return null
  return plain(open().prepare('SELECT * FROM fragments WHERE case_id=? AND id=?').get(Number(caseId), String(refId)))
}

/* ------------------------------------------------------- disclosure check */

/**
 * 公开风险检查：这是"错过就永久损失"的字段，所以按**合并**语义写：
 * 没传的字段沿用上一次的值，不会因为补一句备注就把「已投稿」清成「未公开」。
 */
export function saveDisclosureCheck(caseId, { paper, product, opensource, exhibition, note } = {}) {
  const previous = getDisclosureCheck(caseId) ?? {}
  const flag = (value, key) => Number(Boolean(value === undefined ? previous[key] : value))
  open().prepare(
    'INSERT INTO disclosure_check(case_id,paper,product,opensource,exhibition,note,checked_at) VALUES(?,?,?,?,?,?,?)',
  ).run(
    Number(caseId),
    flag(paper, 'paper'), flag(product, 'product'), flag(opensource, 'opensource'), flag(exhibition, 'exhibition'),
    String(note === undefined ? (previous.note ?? '') : note),
    now(),
  )
  return true
}

export function getDisclosureCheck(caseId) {
  return plain(open().prepare('SELECT * FROM disclosure_check WHERE case_id=? ORDER BY id DESC LIMIT 1').get(Number(caseId)))
}

/* ------------------------------------------------------------------- runs */

export function logRun(caseId, agent, model, promptTokens = 0, completionTokens = 0, status = 'OK', detail = '') {
  open().prepare(
    'INSERT INTO agent_runs(case_id,agent,model,prompt_tokens,completion_tokens,status,detail,created_at) VALUES(?,?,?,?,?,?,?,?)',
  ).run(caseId === null || caseId === undefined ? null : Number(caseId), String(agent), String(model), Number(promptTokens), Number(completionTokens), String(status), String(detail), now())
}

export function listRuns(caseId = null, limit = 100) {
  const conn = open()
  return caseId
    ? conn.prepare('SELECT * FROM agent_runs WHERE case_id=? ORDER BY id DESC LIMIT ?').all(Number(caseId), Number(limit)).map(plain)
    : conn.prepare('SELECT * FROM agent_runs ORDER BY id DESC LIMIT ?').all(Number(limit)).map(plain)
}

/* ---------------------------------------------------- signals and ideas */

export function addSignal(sourceType, sourcePath, fingerprint, summary = '') {
  const info = open().prepare(
    'INSERT OR IGNORE INTO signals(source_type,source_path,fingerprint,summary,detected_at,processed) VALUES(?,?,?,?,?,0)',
  ).run(String(sourceType), String(sourcePath), String(fingerprint), String(summary), now())
  return info.changes === 0 ? null : Number(info.lastInsertRowid)
}

export function listSignals(processed = null, limit = 100) {
  const conn = open()
  const rows = processed === null || processed === undefined
    ? conn.prepare('SELECT * FROM signals ORDER BY id DESC LIMIT ?').all(Number(limit))
    : conn.prepare('SELECT * FROM signals WHERE processed=? ORDER BY id DESC LIMIT ?').all(Number(processed), Number(limit))
  return rows.map(plain)
}

export function markSignalProcessed(signalId) {
  open().prepare('UPDATE signals SET processed=1 WHERE id=?').run(Number(signalId))
  return true
}

export function addIdea({ signalId = null, caseId = null, title, summary, whyRelevant, sourceRefs = [], confidence = 0.5 }) {
  if (!String(whyRelevant ?? '').trim()) throw new Error('每条候选必须给出「为什么值得看」的理由')
  const info = open().prepare(
    "INSERT INTO ideas(signal_id,case_id,title,summary,why_relevant,source_refs,status,confidence,created_at) VALUES(?,?,?,?,?,?,'PENDING',?,?)",
  ).run(
    signalId === null ? null : Number(signalId),
    caseId === null ? null : Number(caseId),
    String(title), String(summary), String(whyRelevant), JSON.stringify(sourceRefs ?? []),
    Number(confidence), now(),
  )
  return Number(info.lastInsertRowid)
}

export function listIdeas(status = null, limit = 100) {
  const conn = open()
  const rows = status
    ? conn.prepare('SELECT * FROM ideas WHERE status=? ORDER BY id DESC LIMIT ?').all(String(status), Number(limit))
    : conn.prepare('SELECT * FROM ideas ORDER BY id DESC LIMIT ?').all(Number(limit))
  return rows.map(row => ({ ...plain(row), source_refs: parseMaybeJson(row.source_refs, []) }))
}

export function getIdea(ideaId) {
  return plain(open().prepare('SELECT * FROM ideas WHERE id=?').get(Number(ideaId)))
}

/** ADOPTED / DISCARDED / NOISE; every verdict also feeds the noise-rate sample. */
export function triageIdea(ideaId, verdict, note = '') {
  if (!['ADOPTED', 'DISCARDED', 'NOISE'].includes(verdict)) throw new Error('verdict 必须是 ADOPTED/DISCARDED/NOISE')
  const idea = getIdea(ideaId)
  if (!idea) throw new Error('Idea 不存在')
  const conn = open()
  conn.prepare('UPDATE ideas SET status=? WHERE id=?').run(verdict, Number(ideaId))
  conn.prepare('INSERT INTO idea_feedback(idea_id,verdict,note,created_at) VALUES(?,?,?,?)')
    .run(Number(ideaId), verdict, String(note ?? ''), now())
  return { ok: true, id: Number(ideaId), status: verdict }
}

export function linkIdeaToCase(ideaId, caseId) {
  open().prepare('UPDATE ideas SET case_id=? WHERE id=?').run(Number(caseId), Number(ideaId))
  return true
}

/** Noise rate over the last `window` verdicts; mutes ambient when above threshold. */
export function ideaNoiseRate(window = 50) {
  const rows = open().prepare('SELECT verdict FROM idea_feedback ORDER BY id DESC LIMIT ?').all(Number(window))
  if (!rows.length) return { rate: 0, sample: 0 }
  const noise = rows.filter(row => row.verdict === 'NOISE').length
  return { rate: noise / rows.length, sample: rows.length }
}

export function addDisclosure(caseId, kind, disclosedAt, note = '') {
  open().prepare('INSERT INTO public_disclosures(case_id,kind,disclosed_at,note,created_at) VALUES(?,?,?,?,?)')
    .run(Number(caseId), String(kind), String(disclosedAt), String(note ?? ''), now())
  return true
}

export function listDisclosures(limit = 100) {
  return open().prepare('SELECT * FROM public_disclosures ORDER BY id DESC LIMIT ?').all(Number(limit)).map(plain)
}

/* -------------------------------------------------------- case messages */

/** Dialogue transcript owned by the product (exportable, archived with the case). */
export function addCaseMessage(caseId, role, content, meta = {}) {
  const info = open().prepare(
    'INSERT INTO case_messages(case_id,role,content,meta,created_at) VALUES(?,?,?,?,?)',
  ).run(Number(caseId), String(role), String(content ?? ''), JSON.stringify(meta ?? {}), now())
  return Number(info.lastInsertRowid)
}

export function listCaseMessages(caseId, limit = 300) {
  return open().prepare('SELECT * FROM case_messages WHERE case_id=? ORDER BY id ASC LIMIT ?')
    .all(Number(caseId), Number(limit))
    .map(row => ({ ...plain(row), meta: parseMaybeJson(row.meta, {}) }))
}

export function clearCaseMessages(caseId) {
  open().prepare('DELETE FROM case_messages WHERE case_id=?').run(Number(caseId))
  return true
}

/* --------------------------------------------------------- revisions */

/** 每条修改意见的人为决定：ADOPTED / SELF / IGNORED。 */
export function decideRevision(caseId, itemId, decision, note = '') {
  const allowed = ['ADOPTED', 'SELF', 'IGNORED']
  if (!allowed.includes(decision)) throw new Error('decision 必须是 ADOPTED/SELF/IGNORED')
  open().prepare(
    'INSERT INTO revision_decisions(case_id,item_id,decision,note,created_at) VALUES(?,?,?,?,?) ' +
    'ON CONFLICT(case_id,item_id) DO UPDATE SET decision=excluded.decision, note=excluded.note, created_at=excluded.created_at',
  ).run(Number(caseId), String(itemId), decision, String(note ?? ''), now())
  return true
}

export function listRevisionDecisions(caseId) {
  return open().prepare('SELECT * FROM revision_decisions WHERE case_id=? ORDER BY id ASC')
    .all(Number(caseId)).map(plain)
}

export function clearRevisionDecisions(caseId) {
  open().prepare('DELETE FROM revision_decisions WHERE case_id=?').run(Number(caseId))
  return true
}

/* -------------------------------------------------------- case sessions */

/** One DSH agent session per case, so reopening a case continues its dialogue. */
export function getCaseSession(caseId) {
  const row = open().prepare('SELECT session_id FROM case_sessions WHERE case_id=?').get(Number(caseId))
  return row ? String(row.session_id) : null
}

export function setCaseSession(caseId, sessionId) {
  open().prepare(
    'INSERT INTO case_sessions(case_id,session_id,updated_at) VALUES(?,?,?) ON CONFLICT(case_id) DO UPDATE SET session_id=excluded.session_id, updated_at=excluded.updated_at',
  ).run(Number(caseId), String(sessionId), now())
  return true
}

export function clearCaseSession(caseId) {
  open().prepare('DELETE FROM case_sessions WHERE case_id=?').run(Number(caseId))
  return true
}

/* -------------------------------------------------------------- deadlines */

export const DEADLINE_KINDS = {
  OA_REPLY: '审查意见答复期限',
  FILING: '申请文件提交期限',
  PRIORITY: '优先权期限',
  HANDOFF_REPLY: '代理所意见回复期限',
}

export function addDeadline(caseId, input) {
  const kind = DEADLINE_KINDS[input.kind] ? input.kind : 'OA_REPLY'
  const info = open().prepare(
    'INSERT INTO deadlines(case_id,kind,label,due_date,note,source,created_at) VALUES(?,?,?,?,?,?,?)',
  ).run(
    Number(caseId), kind, String(input.label ?? DEADLINE_KINDS[kind]), String(input.due_date),
    String(input.note ?? ''), String(input.source ?? 'manual'), now(),
  )
  return getDeadline(Number(info.lastInsertRowid))
}

export function getDeadline(id) {
  const row = open().prepare('SELECT * FROM deadlines WHERE id=?').get(Number(id))
  return row ? plain(row) : null
}

export function listDeadlines(caseId) {
  return open().prepare('SELECT * FROM deadlines WHERE case_id=? ORDER BY due_date ASC')
    .all(Number(caseId)).map(plain)
}

export function completeDeadline(id) {
  open().prepare('UPDATE deadlines SET completed_at=? WHERE id=?').run(now(), Number(id))
  return getDeadline(id)
}


/**
 * 删除一个案件及其全部关联记录（显式逐表删除：未开 foreign_keys，不能依赖级联）。
 * 返回各表删除行数，便于界面与测试核对。
 */
export function deleteCase(caseId) {
  const id = Number(caseId)
  const handle = open()
  if (!handle.prepare('SELECT id FROM cases WHERE id=?').get(id)) return { deleted: false, reason: 'not-found' }

  const tables = [
    'artifacts', 'fragments', 'gate_log', 'agent_runs', 'disclosure_check',
    'case_messages', 'revision_decisions', 'case_sessions', 'deadlines',
    'search_hits', 'claim_amendments', 'clarifications', 'handoff_packages',
    'ideas', 'public_disclosures',
  ]
  const counts = {}
  let renumbered = false
  handle.exec('BEGIN')
  try {
    // node:sqlite 默认开启外键约束：先删依赖 handoff_packages 的路由，再删包
    const routes = handle.prepare(
      'DELETE FROM agency_routes WHERE package_id IN (SELECT id FROM handoff_packages WHERE case_id=?)',
    ).run(id)
    counts.agency_routes = Number(routes.changes ?? 0)
    // idea_feedback 外键指向 ideas：必须在删 ideas 之前清掉，否则整笔回滚、案件删不掉
    const feedback = handle.prepare(
      'DELETE FROM idea_feedback WHERE idea_id IN (SELECT id FROM ideas WHERE case_id=?)',
    ).run(id)
    counts.idea_feedback = Number(feedback.changes ?? 0)
    // 邮件：线程是本案件发信产生的，直接删；来信与白名单是证据/配置，解除关联但不删
    counts.mail_threads = Number(handle.prepare('DELETE FROM mail_threads WHERE case_id=?').run(id).changes ?? 0)
    counts.inbox_messages = Number(handle.prepare('UPDATE inbox_messages SET case_id=NULL WHERE case_id=?').run(id).changes ?? 0)
    counts.mail_allowlist = Number(handle.prepare('UPDATE mail_allowlist SET case_id=NULL WHERE case_id=?').run(id).changes ?? 0)
    for (const table of tables) {
      const result = handle.prepare(`DELETE FROM ${table} WHERE case_id=?`).run(id)
      counts[table] = Number(result.changes ?? 0)
    }
    handle.prepare('DELETE FROM cases WHERE id=?').run(id)
    // 全部删光之后把案件编号回收：否则新建案件会接着旧编号（用户看到 #46 而不是 #1）。
    // AUTOINCREMENT 的计数存在 sqlite_sequence 里，必须在同一事务里清掉。
    const left = Number(handle.prepare('SELECT COUNT(*) AS n FROM cases').get()?.n ?? 0)
    if (left === 0) {
      try { handle.prepare("DELETE FROM sqlite_sequence WHERE name='cases'").run() } catch { /* 没有该表就忽略 */ }
      renumbered = true
    }
    handle.exec('COMMIT')
  } catch (error) {
    handle.exec('ROLLBACK')
    throw error
  }
  return { deleted: true, counts, renumbered }
}


/* ---------------------------------------------------------- inbox */
export function addInboxMessage(account, message) {
  const conn = open()
  const before = conn.prepare('SELECT id FROM inbox_messages WHERE account=? AND uid=?').get(String(account), String(message.uid))
  if (before) return { id: before.id, added: false }
  const info = conn.prepare(
    'INSERT INTO inbox_messages(account,uid,from_addr,subject,received_at,snippet,body,case_id,match_reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
  ).run(
    String(account), String(message.uid), String(message.from ?? ''), String(message.subject ?? ''),
    String(message.date ?? ''), String(message.snippet ?? ''), String(message.body ?? ''),
    message.caseId === undefined || message.caseId === null ? null : Number(message.caseId),
    String(message.reason ?? ''), now(),
  )
  return { id: Number(info.lastInsertRowid), added: true }
}

/** UID 已入库就跳过：拿到 UID 列表后先过滤，避免为已处理邮件再取一次 header。 */
export function hasInboxMessage(account, uid) {
  return Boolean(open().prepare('SELECT 1 AS hit FROM inbox_messages WHERE account=? AND uid=?').get(String(account), String(uid)))
}

/** 发信时记下 Message-ID：律师回信的 References 会把它带回来。 */
export function saveSentThread({ caseId = null, packageId = null, messageId, toAddr = '', subject = '' }) {
  const id = String(messageId ?? '').replace(/[<>]/g, '').trim()
  if (!id) return null
  open().prepare(
    'INSERT INTO mail_threads(case_id,package_id,message_id,to_addr,subject,created_at) VALUES(?,?,?,?,?,?) ' +
    'ON CONFLICT(message_id) DO UPDATE SET to_addr=excluded.to_addr, subject=excluded.subject',
  ).run(
    caseId === null ? null : Number(caseId),
    packageId === null ? null : Number(packageId),
    id, String(toAddr ?? ''), String(subject ?? ''), now(),
  )
  return listThreads(200).find(row => row.message_id === id) ?? null
}

/** 用 In-Reply-To / References 反查是哪一封发信的回复。 */
export function findThreadByReferences(refsText) {
  const ids = String(refsText ?? '').replace(/[<>]/g, ' ').split(/\s+/).filter(Boolean)
  if (!ids.length) return null
  const conn = open()
  for (const id of ids) {
    const row = conn.prepare('SELECT * FROM mail_threads WHERE message_id=?').get(id)
    if (row) return plain(row)
  }
  return null
}

export function listThreads(limit = 50) {
  return open().prepare('SELECT * FROM mail_threads ORDER BY id DESC LIMIT ?').all(Number(limit)).map(plain)
}

/** 这版交接包最近一次真实发给谁（判断"同一收件人才提示重发"）。 */
export function lastSentThread(packageId) {
  const row = open().prepare('SELECT * FROM mail_threads WHERE package_id=? ORDER BY id DESC LIMIT 1').get(Number(packageId))
  return row ? plain(row) : null
}

export function addAllowlist(pattern, { caseId = null, note = '' } = {}) {
  const value = String(pattern ?? '').trim().toLowerCase()
  if (!value) return null
  open().prepare(
    'INSERT INTO mail_allowlist(pattern,case_id,note,created_at) VALUES(?,?,?,?) ' +
    'ON CONFLICT(pattern) DO UPDATE SET note=excluded.note',
  ).run(value, caseId === null ? null : Number(caseId), String(note ?? ''), now())
  return { pattern: value }
}

export function listAllowlist() {
  return open().prepare('SELECT * FROM mail_allowlist ORDER BY created_at, pattern').all().map(plain)
}

export function removeAllowlist(pattern) {
  open().prepare('DELETE FROM mail_allowlist WHERE pattern=?').run(String(pattern ?? '').trim().toLowerCase())
  return true
}

/** 命中白名单：pattern 可以是完整地址或 `@域名`。 */
export function matchAllowlist(fromAddr) {
  const address = String(fromAddr ?? '').toLowerCase()
  if (!address) return null
  const bare = address.match(/<([^>]+)>/)?.[1] ?? address
  const rows = listAllowlist()
  for (const row of rows) {
    const pattern = String(row.pattern ?? '')
    if (!pattern) continue
    if (pattern.startsWith('@')) {
      if (bare.endsWith(pattern)) return row
    } else if (bare === pattern) {
      return row
    }
  }
  return null
}

export function deleteInboxMessage(id) {
  open().prepare('DELETE FROM inbox_messages WHERE id=?').run(Number(id))
  return true
}

/** 一键清除：本地存的邮件标题与正文全部删掉（撤销授权时用）。 */
export function clearInboxMessages() {
  const info = open().prepare('DELETE FROM inbox_messages').run()
  return Number(info.changes ?? 0)
}

export function listInboxMessages({ unprocessedOnly = false, limit = 20 } = {}) {
  const sql = unprocessedOnly
    ? 'SELECT * FROM inbox_messages WHERE processed=0 ORDER BY id DESC LIMIT ?'
    : 'SELECT * FROM inbox_messages ORDER BY id DESC LIMIT ?'
  return open().prepare(sql).all(Number(limit)).map(plain)
}

export function getInboxMessage(id) {
  const row = open().prepare('SELECT * FROM inbox_messages WHERE id=?').get(Number(id))
  return row ? plain(row) : undefined
}

export function markInboxProcessed(id, { caseId = null, processed = 1 } = {}) {
  open().prepare('UPDATE inbox_messages SET processed=?, case_id=? WHERE id=?')
    .run(Number(processed) ? 1 : 0, caseId === null ? null : Number(caseId), Number(id))
  return getInboxMessage(id)
}

export function deleteDeadline(id) {
  open().prepare('DELETE FROM deadlines WHERE id=?').run(Number(id))
  return true
}

/** 距到期天数（负数表示已过期）。 */
export function daysLeft(row) {
  if (!row?.due_date) return null
  const due = new Date(String(row.due_date).replace(' ', 'T'))
  if (Number.isNaN(due.getTime())) return null
  return Math.ceil((due - new Date()) / 86_400_000)
}

/** 未完成且进入提醒窗口（默认 30 天）的期限。 */
export function upcomingDeadlines(withinDays = 30) {
  const rows = open().prepare(
    'SELECT * FROM deadlines WHERE completed_at IS NULL ORDER BY due_date ASC',
  ).all().map(plain)
  const today = new Date()
  return rows.map(row => ({ ...row, days_left: daysLeft(row) }))
    .filter(row => row.days_left !== null && row.days_left <= withinDays)
}

/* ----------------------------------------------------------- search hits */

/** 同一案件内按公开号去重：重复导入只更新内容，不产生第二条。 */
export function addSearchHit(caseId, hit) {
  const info = open().prepare(
    'INSERT INTO search_hits(case_id,source,doc_id,title,abstract,claims,applicants,ipc,pub_date,legal_status,url,created_at) ' +
    'VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(case_id,doc_id) DO UPDATE SET source=excluded.source, ' +
    'title=excluded.title, abstract=excluded.abstract, claims=excluded.claims, applicants=excluded.applicants, ' +
    'ipc=excluded.ipc, pub_date=excluded.pub_date, legal_status=excluded.legal_status, url=excluded.url',
  ).run(
    Number(caseId), String(hit.source ?? 'manual'), String(hit.doc_id), String(hit.title ?? ''),
    String(hit.abstract ?? ''), String(hit.claims ?? ''), String(hit.applicants ?? ''), String(hit.ipc ?? ''),
    String(hit.pub_date ?? ''), String(hit.legal_status ?? ''), String(hit.url ?? ''), now(),
  )
  return { id: Number(info.lastInsertRowid), inserted: info.changes > 0 }
}

export function listSearchHits(caseId, limit = 200) {
  return open().prepare('SELECT * FROM search_hits WHERE case_id=? ORDER BY id ASC LIMIT ?')
    .all(Number(caseId), Number(limit)).map(plain)
}

export function countSearchHits(caseId) {
  return Number(open().prepare('SELECT COUNT(*) AS n FROM search_hits WHERE case_id=?').get(Number(caseId))?.n ?? 0)
}

export function clearSearchHits(caseId) {
  open().prepare('DELETE FROM search_hits WHERE case_id=?').run(Number(caseId))
  return true
}

/* ------------------------------------------------------------ mail account */

/** 单账户模型：一个工作邮箱，密码单独放密码箱。 */
export function saveMailAccount(input) {
  open().prepare(
    'INSERT INTO mail_accounts(id,host,port,secure,user,from_name,default_to,cc,vault_entry_id,updated_at) ' +
    'VALUES(1,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET host=excluded.host, port=excluded.port, ' +
    'secure=excluded.secure, user=excluded.user, from_name=excluded.from_name, default_to=excluded.default_to, ' +
    'cc=excluded.cc, vault_entry_id=excluded.vault_entry_id, updated_at=excluded.updated_at',
  ).run(
    String(input.host ?? ''), Number(input.port ?? 465), Number(input.secure === false ? 0 : 1),
    String(input.user ?? ''), String(input.from_name ?? ''), String(input.default_to ?? ''),
    String(input.cc ?? ''), input.vault_entry_id === undefined || input.vault_entry_id === null ? null : Number(input.vault_entry_id),
    now(),
  )
  return getMailAccount()
}

export function getMailAccount() {
  const row = open().prepare('SELECT * FROM mail_accounts WHERE id=1').get()
  if (!row) return null
  return { ...plain(row), secure: Number(row.secure) === 1 }
}

export function clearMailAccount() {
  open().prepare('DELETE FROM mail_accounts WHERE id=1').run()
  return true
}

/* ----------------------------------------------------------------- vault */

export function createVaultEntry({ ref, label, kind = 'secret', purpose = '' }) {
  const info = open().prepare(
    'INSERT INTO vault_entries(ref,label,kind,purpose,created_at) VALUES(?,?,?,?,?)',
  ).run(String(ref), String(label), String(kind), String(purpose), now())
  return Number(info.lastInsertRowid)
}

export function listVaultEntries() {
  return open().prepare('SELECT * FROM vault_entries ORDER BY id DESC').all().map(plain)
}

export function getVaultEntry(id) {
  return plain(open().prepare('SELECT * FROM vault_entries WHERE id=?').get(Number(id)))
}

export function touchVaultEntry(id) {
  open().prepare('UPDATE vault_entries SET last_used_at=? WHERE id=?').run(now(), Number(id))
  return true
}

export function removeVaultEntry(id) {
  open().prepare('DELETE FROM vault_entries WHERE id=?').run(Number(id))
  return true
}

/** Audit rows never carry the value — only who touched which entry and why. */
export function logVaultAccess({ entryId = null, ref = '', action, tool = '', purpose = '', outcome = 'OK' }) {
  open().prepare(
    'INSERT INTO vault_access(entry_id,ref,action,tool,purpose,outcome,created_at) VALUES(?,?,?,?,?,?,?)',
  ).run(
    entryId === null ? null : Number(entryId),
    String(ref), String(action), String(tool), String(purpose), String(outcome), now(),
  )
  return true
}

export function listVaultAccess(limit = 50) {
  return open().prepare('SELECT * FROM vault_access ORDER BY id DESC LIMIT ?').all(Number(limit)).map(plain)
}

/* ---------------------------------------------------------------- summary */

export function caseSummary(caseId) {
  const item = getCase(caseId)
  if (!item) return null
  return {
    ...item,
    gates: gateStatus(caseId),
    artifacts: listArtifacts(caseId),
    fragments: listFragments(caseId),
    disclosure_check: getDisclosureCheck(caseId),
    runs: listRuns(caseId, 20),
    // 界面据此禁用非法跳转按钮，规则只在 db.js 一处
    next_states: nextStates(item.state),
  }
}
