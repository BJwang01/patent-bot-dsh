#!/usr/bin/env node
// 本地一键跑确定性套件（不调用模型）。与 CI 列表保持接近；缺文件则跳过并报告。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const suites = [
  '.tools/db-test.mjs',
  '.tools/landing-test.mjs',
  '.tools/handoff-test.mjs',
  '.tools/review-test.mjs',
  '.tools/ambient-test.mjs',
  '.tools/vault-test.mjs',
  '.tools/tools-test.mjs',
  '.tools/dsh-test.mjs',
  '.tools/smtp-test.mjs',
  '.tools/mail-test.mjs',
  '.tools/docx-test.mjs',
  '.tools/assess-test.mjs',
  '.tools/research-test.mjs',
  '.tools/epo-test.mjs',
  '.tools/form-test.mjs',
  '.tools/memory-test.mjs',
  '.tools/cancel-test.mjs',
  '.tools/mime-test.mjs',
  '.tools/feedback-test.mjs',
  '.tools/style-test.mjs',
  '.tools/inference-test.mjs',
  '.tools/diff-test.mjs',
  '.tools/deadline-test.mjs',
  '.tools/plan-test.mjs',
  '.tools/agents-replay-test.mjs',
  '.tools/shape-test.mjs',
  '.tools/local-search-test.mjs',
  '.tools/spanned-zip-test.mjs',
  '.tools/fr-ids-test.mjs',
  '.tools/title-test.mjs',
  '.tools/docx-typography-test.mjs',
  '.tools/p0-regression-test.mjs',
  '.tools/r2-regression-test.mjs',
  '.tools/handoff-components-test.mjs',
  '.tools/mail-triage-test.mjs',
  '.tools/p1-regression-test.mjs',
  '.tools/eval-harness.mjs',
]

let passed = 0
let failed = 0
let skipped = 0
const failures = []

for (const rel of suites) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) {
    skipped += 1
    console.log(`SKIP  missing ${rel}`)
    continue
  }
  console.log(`\n=== ${rel} ===`)
  const result = spawnSync(process.execPath, [full], { cwd: root, encoding: 'utf8' })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status === 0) passed += 1
  else {
    failed += 1
    failures.push(rel)
  }
}

console.log(`\nDeterministic summary: ${passed} passed, ${failed} failed, ${skipped} skipped`)
if (failures.length) console.log('Failed:', failures.join(', '))
process.exit(failed ? 1 : 0)
