import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import * as store from './db.js'
import { AgentError } from './agents.js'

/**
 * Port of the kernel's ambient.py (V1.1 background capture).
 *
 * Red lines kept as-is: only explicitly authorised directories are scanned;
 * only change signals are recognised (fingerprint de-duplication, no content
 * monitoring); noise above 30% mutes delivery; every candidate must state why
 * it is worth looking at; at most 5 per week; everything stays local.
 */

export const WEEKLY_CAP = 5
export const NOISE_THRESHOLD = 0.30

export const SIGNAL_PATTERNS = {
  algorithm_change: /算法|替换|改用|换成|新方案|new algo/i,
  perf_threshold: /提升|优化|从\d+(\.\d+)?%?到\d+|效率|良率|yield/i,
  workaround: /workaround|临时方案|绕过|规避|trick|hack|权宜/i,
  new_architecture: /新架构|新增模块|重构|新结构|framework|module/i,
  anomaly: /失败|异常|故障|漂移|缺陷|postmortem|复盘/i,
}

export const TEXT_EXT = new Set(['.md', '.txt', '.py', '.json', '.log', '.csv', '.rst', '.yaml', '.yml'])
const SKIP_DIRS = new Set(['.', '__pycache__', 'node_modules', 'venv', '.git', '.venv', 'dist', 'build'])
const MAX_FILE_BYTES = 200_000
const MAX_SCAN_READ = 4000

function rootsFile() {
  return path.join(path.dirname(store.dbPath()), 'scan_roots.json')
}

export function loadRoots() {
  try {
    const list = JSON.parse(fs.readFileSync(rootsFile(), 'utf8'))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function saveRoots(roots) {
  fs.mkdirSync(path.dirname(rootsFile()), { recursive: true })
  fs.writeFileSync(rootsFile(), JSON.stringify(roots, null, 2), 'utf8')
  return roots
}

/** Registering a directory is the user's explicit authorisation. */
export function addRoot(input) {
  const target = path.resolve(String(input ?? '').trim())
  if (!target) throw new AgentError('目录路径不能为空')
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new AgentError(`目录不存在：${target}`)
  const roots = loadRoots()
  if (!roots.includes(target)) roots.push(target)
  return saveRoots(roots)
}

export function removeRoot(input) {
  const target = path.resolve(String(input ?? '').trim())
  return saveRoots(loadRoots().filter(root => root !== target))
}

export function detectSignalKinds(text) {
  const source = String(text ?? '')
  return Object.entries(SIGNAL_PATTERNS).filter(([, pattern]) => pattern.test(source)).map(([kind]) => kind)
}

function* walk(dir) {
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      yield* walk(full)
      continue
    }
    if (!entry.isFile()) continue
    if (!TEXT_EXT.has(path.extname(entry.name).toLowerCase())) continue
    yield full
  }
}

/** Detect change signals in authorised directories; fingerprint de-duplicates. */
export function scan() {
  const roots = loadRoots()
  if (!roots.length) return { new_signals: 0, note: '未登记扫描目录，请先授权一个目录' }
  let created = 0
  for (const root of roots) {
    for (const file of walk(root)) {
      let stat
      try {
        stat = fs.statSync(file)
      } catch {
        continue
      }
      if (stat.size > MAX_FILE_BYTES) continue
      let text = ''
      try {
        text = fs.readFileSync(file, 'utf8').slice(0, MAX_SCAN_READ)
      } catch {
        continue
      }
      const fingerprint = crypto.createHash('md5').update(text, 'utf8').digest('hex')
      const kind = path.extname(file).slice(1) || 'file'
      const id = store.addSignal(kind, file, fingerprint, text.slice(0, 200))
      if (id) created += 1
    }
  }
  return { new_signals: created, total_roots: roots.length }
}

export function isMuted() {
  const { rate, sample } = store.ideaNoiseRate(50)
  return {
    muted: sample >= 5 && rate > NOISE_THRESHOLD,
    noise_rate: Number(rate.toFixed(3)),
    sample,
    threshold: NOISE_THRESHOLD,
  }
}

/**
 * Turn unprocessed signals into candidates. Every candidate carries a reason;
 * without one nothing is generated, and a muted ambient produces nothing.
 */
export function generateIdeas(maxNew = WEEKLY_CAP) {
  const cap = Number(maxNew) > 0 ? Number(maxNew) : WEEKLY_CAP
  const mute = isMuted()
  if (mute.muted) {
    return {
      created: 0,
      muted: true,
      note: `误报率 ${Math.round(mute.noise_rate * 100)}% 超过 ${Math.round(mute.threshold * 100)}%，已静音`,
    }
  }
  const pending = store.listSignals(0, cap)
  if (!pending.length) return { created: 0, muted: false, note: '无待处理信号' }

  let created = 0
  for (const signal of pending) {
    const kinds = detectSignalKinds(signal.summary ?? '')
    const summary = String(signal.summary ?? '').slice(0, 200)
    if (!kinds.length || !summary.trim()) {
      store.markSignalProcessed(signal.id)
      continue
    }
    const why = `检测到变更信号：${kinds.join(',')}（${path.basename(signal.source_path)}）`
    store.addIdea({
      signalId: signal.id,
      title: `[${kinds[0]}] ${path.basename(signal.source_path)}`,
      summary,
      whyRelevant: why,
      sourceRefs: [],
      confidence: kinds.length >= 2 ? 0.6 : 0.4,
    })
    store.markSignalProcessed(signal.id)
    created += 1
  }
  return { created, muted: false, note: `从 ${pending.length} 条信号生成 ${created} 个候选` }
}

/** Domains with case traces but nothing past the screening stage. */
export function blindSpots() {
  const cases = store.listCases()
  const domains = [...new Set(cases.map(item => item.tech_domain).filter(Boolean))]
  const covered = new Set(
    cases.filter(item => item.tech_domain && !['IDEA', 'SCREEN'].includes(item.state)).map(item => item.tech_domain),
  )
  return domains
    .filter(domain => !covered.has(domain))
    .map(domain => ({ domain, patent_count: 0, note: '有案件痕迹但无进入申请阶段的专利' }))
}
