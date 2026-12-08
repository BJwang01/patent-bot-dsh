// 「＋ 新想法」按钮可读性变体对比（1x 真实渲染）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'btn-variants.html')
const outPng = path.join(root, 'docs', 'newbtn-options-1x.png')

const variants = [
  ['V1 现状：12px / 蓝字 / 浅蓝底', 'v1'],
  ['V2 12.5px + 500 字重 + 字距 .3', 'v2'],
  ['V3 正文墨色字 + 浅蓝底', 'v3'],
  ['V4 透明底 + 细描边（ghost）', 'v4'],
  ['V5 实心强调色 + 白字', 'v5'],
]

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
:root{--paper:#F6F5F2;--card:#fff;--ink:#1C1B19;--ink-2:#6B6862;--hair:rgba(28,24,16,.09);
--accent:#0071E3;--accent-wash:#E8F1FD;--sans:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);font-family:var(--sans);-webkit-font-smoothing:antialiased}
.wrap{width:700px;padding:22px 26px}
.row{display:flex;align-items:center;gap:16px;padding:10px 0;border-bottom:.5px solid rgba(28,24,16,.06)}
.label{width:250px;font-size:11px;color:#8A8580}
.btn{flex:0 0 auto;margin-left:auto;white-space:nowrap;border:0;border-radius:7px;padding:4px 10px;font-family:inherit;cursor:pointer}
.v1{font-size:12px;line-height:1.35;letter-spacing:.2px;color:var(--accent);background:var(--accent-wash)}
.v2{font-size:12.5px;font-weight:500;line-height:1.35;letter-spacing:.3px;color:var(--accent);background:var(--accent-wash)}
.v3{font-size:12.5px;line-height:1.35;letter-spacing:.2px;color:var(--ink);background:var(--accent-wash)}
.v4{font-size:12.5px;line-height:1.35;letter-spacing:.2px;color:var(--accent);background:transparent;box-shadow:inset 0 0 0 .5px rgba(0,113,227,.45)}
.v5{font-size:12.5px;font-weight:500;line-height:1.35;letter-spacing:.2px;color:#fff;background:var(--accent)}
</style></head><body><div class="wrap">
${variants.map(([label, cls]) => `<div class="row"><div class="label">${label}</div><button class="btn ${cls}">+ 新想法</button></div>`).join('')}
</div></body></html>`

fs.writeFileSync(outHtml, html, 'utf8')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .find(candidate => fs.existsSync(candidate))
if (!edge) { console.log('未找到 Edge'); process.exit(0) }
fs.rmSync(outPng, { force: true })
execFileSync(edge, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion',
  '--force-device-scale-factor=1', '--window-size=700,300',
  `--screenshot=${outPng}`, 'file:///' + outHtml.replace(/\\/g, '/'),
], { stdio: 'pipe' })
console.log('png:', outPng, fs.statSync(outPng).size)
