import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const file = path.resolve('.tools/doc-pane.html')
let html = fs.readFileSync(file, 'utf8')
if (!html.includes('SCROLLPROBE')) {
  html = html.replace('</body>', `<script>
/* SCROLLPROBE */
const info = [];
for (const sel of ['.v3-main', '.pa-body.v3-page', '.pa-main']) {
  const el = document.querySelector(sel);
  if (!el) { info.push(sel + '=none'); continue }
  const cs = getComputedStyle(el);
  info.push(sel + ' sh=' + el.scrollHeight + ' ch=' + el.clientHeight + ' ov=' + cs.overflowY + ' h=' + cs.height);
}
document.title = 'SCROLL ' + info.join(' || ');
</script></body>`)
  fs.writeFileSync(file, html, 'utf8')
}
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(item => fs.existsSync(item))
const dom = execFileSync(edge, ['--headless=new', '--disable-gpu', '--window-size=1220,900', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')], { encoding: 'utf8', timeout: 90000 })
console.log(((dom.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? 'no title'))
