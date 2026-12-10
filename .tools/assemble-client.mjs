#!/usr/bin/env node
/**
 * Assemble plugin/client/parts/*.js → plugin/client.js
 * Runtime remains a single ModuleLoader factory (DSH + client-lint/render-smoke require that).
 *
 *   node .tools/assemble-client.mjs          # write plugin/client.js
 *   node .tools/assemble-client.mjs --check  # exit 1 if the file on disk is stale
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const partsDir = path.join(root, 'plugin/client/parts')
const outFile = path.join(root, 'plugin/client.js')
const check = process.argv.includes('--check')

const order = [
  '00-open-and-boot.js',
  '02-styles.js',
  '03-chrome.js',
  '04-cards.js',
  '05-chat.js',
  '06-case-stage.js',
  '07-launcher.js',
  '08-ops.js',
  '08b-help.js',
  '09-shell.js',
  '10-register.js',
]

const missing = order.filter(name => !fs.existsSync(path.join(partsDir, name)))
if (missing.length) {
  console.error('Missing parts:', missing.join(', '))
  process.exit(1)
}

const chunks = order.map(name => {
  const text = fs.readFileSync(path.join(partsDir, name), 'utf8')
  return text.endsWith('\n') ? text : text + '\n'
})
const banner = '/* Assembled from plugin/client/parts — run node .tools/assemble-client.mjs after edits */\n'
const out = banner + chunks.join('\n')

if (check) {
  if (!fs.existsSync(outFile)) {
    console.error('assemble --check: plugin/client.js is missing')
    process.exit(1)
  }
  const existing = fs.readFileSync(outFile, 'utf8')
  if (existing !== out) {
    console.error('assemble --check: plugin/client.js is stale. Run `npm run assemble:client` and commit the result.')
    process.exit(1)
  }
  console.log(`assemble --check ok (${out.split(/\n/).length} lines, ${Buffer.byteLength(out)} bytes)`)
  process.exit(0)
}

fs.writeFileSync(outFile, out)
console.log(`assembled ${outFile} (${out.split(/\n/).length} lines, ${Buffer.byteLength(out)} bytes) from ${order.length} parts`)
