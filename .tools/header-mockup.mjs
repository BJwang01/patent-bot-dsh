// 卡片顶部栏设计方案示意图：用真实设计变量渲染 4 个方案，Edge 截图
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outHtml = path.join(here, 'header-mockup.html')
const outPng = path.join(root, 'docs', 'header-options.png')

const TITLE_SHORT = '我想对低功耗传感节点在弱网下的自动对时LoRaWAN退避'
const TITLE_LONG = '我想让低功耗传感节点在弱网环境下自动对时，并同步优化重试调度与上报时间戳的对齐方式'

const mark = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="7" fill="#E8F1FD"/><circle cx="20" cy="15" r="6.5" fill="#0071E3"/><path d="M8 34c1.6-6.4 6.4-9.6 12-9.6S30.4 27.6 32 34" fill="#0071E3"/></svg>`,
)

const segs = (current = 4) => Array.from({ length: 6 }, (_, index) =>
  `<i class="${index < current ? 'on' : index === current ? 'now' : ''}"></i>`).join('')

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
:root{
  --paper:#F6F5F2; --card:#fff; --ink:#1C1B19; --ink-2:#6B6862; --ink-3:#8A8580;
  --hair:rgba(28,24,16,.09); --accent:#0071E3; --accent-wash:#E8F1FD;
  --coral:#B94E26; --coral-wash:#FBECE4; --chrome:rgba(255,255,255,.46);
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  --mono:ui-monospace,"SFMono-Regular",Consolas,monospace;
}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);font-family:var(--sans);color:var(--ink);-webkit-font-smoothing:antialiased}
.wrap{width:1040px;padding:26px 0 34px}
.head{width:760px;margin:0 auto 18px;font-family:var(--mono);font-size:11px;color:var(--ink-3);letter-spacing:.06em;text-transform:uppercase}
.card{width:760px;margin:0 auto;background:var(--chrome);border:.5px solid var(--hair);border-radius:14px;overflow:hidden;position:relative}
.pad{padding:11px 16px 13px}
.mark{width:40px;height:40px;flex:0 0 auto;border-radius:7px;display:block}
.title{font-size:13.5px;font-weight:500;line-height:1.35}
.title-1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.title-2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.title-3{font-size:14px;font-weight:600;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sub{font-size:11.5px;color:var(--ink-2);line-height:1.5;margin-top:2px}
.step{font-size:11.5px;color:var(--ink-2);white-space:nowrap;flex:0 0 auto}
.step b{font-weight:500;color:var(--ink)}
.pill{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 9px;border-radius:11px;font-size:11.5px;white-space:nowrap;flex:0 0 auto;background:var(--coral-wash);color:var(--coral)}
.pill .dot{width:5px;height:5px;border-radius:50%;background:currentColor}
.prog{position:absolute;left:0;right:0;bottom:0;height:2px;display:flex;background:#E9E6DF}
.prog i{flex:1;background:transparent}
.prog i.on,.prog i.now{background:var(--accent)}
.note{width:760px;margin:8px auto 0;font-size:11px;line-height:1.7;color:var(--ink-3)}
.note b{color:var(--coral);font-weight:500}
.crumb{font-family:var(--mono);font-size:10px;letter-spacing:.08em;color:var(--ink-3);text-transform:uppercase}
/* A 现状 */
.rowA{display:flex;align-items:center;gap:10px}
.rowA .id{min-width:0;flex:1}
/* B 两行 + 右侧收窄 */
.rowB{display:flex;align-items:flex-start;gap:10px}
.rowB .id{min-width:0;flex:1}
.rowB .pill{margin-top:6px}
/* C 标题全宽，右侧只有状态 */
.cardC .padC{padding:12px 16px 13px}
.rowC-top{display:flex;align-items:flex-start;gap:10px}
.rowC-top .id{min-width:0;flex:1}
.rowC-bottom{display:flex;align-items:center;gap:10px;margin-top:8px}
.rowC-bottom .crumb{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mark-s{width:28px;height:28px;border-radius:6px;flex:0 0 auto;display:block}
/* D 编辑式：编号在上，阶段并入进度条 */
.cardD .padD{padding:12px 16px 14px}
.rowD{display:flex;align-items:flex-start;gap:12px}
.rowD .id{min-width:0;flex:1}
.rowD .pill{margin-top:2px}
.stagebar{display:flex;align-items:center;gap:8px;margin-top:10px}
.stagebar .crumb{flex:0 0 auto}
.chip-now{font-size:10.5px;color:var(--accent);background:var(--accent-wash);border-radius:9px;padding:1px 7px;white-space:nowrap}
</style></head><body><div class="wrap">

  <div class="head">方案 A · 现状（单行标题 + 右侧阶段文本）</div>
  <div class="card">
    <div class="pad">
      <div class="rowA">
        <img class="mark" src="${mark}" alt="">
        <div class="id">
          <div class="title title-1">${TITLE_LONG}</div>
          <div class="sub">CASE No. 23 / 2026 · 发律师</div>
        </div>
        <div class="step">第 <b>5</b> / 6 · <b>发律师</b></div>
        <div class="pill"><span class="dot"></span>等你确认</div>
      </div>
    </div>
    <div class="prog">${segs(4)}</div>
  </div>
  <div class="note">问题：标题只能一行，长标题直接被 <b>省略号截断</b>；右侧「第 5/6 · 发律师」与标题抢宽度，而且「发律师」和副标题重复出现。</div>

  <div class="head">方案 B · 标题两行 + 阶段信息下沉（改动最小）</div>
  <div class="card">
    <div class="pad">
      <div class="rowB">
        <img class="mark" src="${mark}" alt="">
        <div class="id">
          <div class="title title-2">${TITLE_LONG}</div>
          <div class="sub">CASE No. 23 / 2026 · 第 5 / 6 步 · 发律师</div>
        </div>
        <div class="pill"><span class="dot"></span>等你确认</div>
      </div>
    </div>
    <div class="prog">${segs(4)}</div>
  </div>
  <div class="note">标题最多两行、超出再省略；右侧只留状态胶囊，<b>标题可用宽度 +约 90px</b>；「第 5/6 · 发律师」并入副标题，不再重复。</div>

  <div class="head">方案 C · 标题独占整行 + 元信息独立一行</div>
  <div class="card cardC">
    <div class="padC">
      <div class="rowC-top">
        <img class="mark" src="${mark}" alt="">
        <div class="id">
          <div class="title title-3">${TITLE_LONG}</div>
        </div>
        <div class="pill"><span class="dot"></span>等你确认</div>
      </div>
      <div class="rowC-bottom">
        <img class="mark-s" src="${mark}" alt="">
        <div class="crumb">CASE 23 · 2026 / 第 5 步 · 发律师</div>
      </div>
    </div>
    <div class="prog">${segs(4)}</div>
  </div>
  <div class="note">标题<b>独占整行</b>（可用约 600px，中文可容 40 字），右侧只有状态；编号/阶段降为等宽小字一行，视觉层级更清楚。</div>

  <div class="head">方案 D · 编辑式：编号在上、阶段并入进度条</div>
  <div class="card cardD">
    <div class="padD">
      <div class="rowD">
        <div class="id">
          <div class="crumb">CASE 23 · 2026</div>
          <div class="title-3 title" style="margin-top:3px">${TITLE_LONG}</div>
        </div>
        <div class="pill"><span class="dot"></span>等你确认</div>
      </div>
      <div class="stagebar">
        <div class="crumb">阶段</div>
        <span class="chip-now">第 5 / 6 · 发律师</span>
      </div>
    </div>
    <div class="prog">${segs(4)}</div>
  </div>
  <div class="note">最接近「文档/编辑」气质：编号做眉标，标题最大；阶段变成进度条上的当前节点标签，<b>右上角只剩一个状态</b>，最省横向空间。</div>

</div></body></html>`

fs.writeFileSync(outHtml, html, 'utf8')
console.log('html:', outHtml)

const edgeCandidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]
const edge = edgeCandidates.find(candidate => fs.existsSync(candidate))
if (!edge) { console.log('未找到 Edge'); process.exit(0) }
fs.rmSync(outPng, { force: true })
execFileSync(edge, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion',
  '--force-device-scale-factor=2',
  '--window-size=1040,660',
  `--screenshot=${outPng}`,
  'file:///' + outHtml.replace(/\\/g, '/'),
], { stdio: 'pipe' })
console.log('png:', outPng, fs.statSync(outPng).size)
