const fs = require('node:fs')
const p = 'C:/deepseekwork/专利智能体/plugin/client.js'
let c = fs.readFileSync(p, 'utf8')
const bad = "running ? '\\u2026' : '\\u2191'))),\n    }"
const good = "running ? '\\u2026' : '\\u2191'))))),\n    }"
if (!c.includes(bad)) { console.log('MISS tail'); process.exit(1) }
c = c.replace(bad, good)
fs.writeFileSync(p, c, 'utf8')
console.log('parens fixed')
