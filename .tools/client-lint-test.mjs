// 客户端静态检查：catch 到「用了没解构的 hook」这类会让整页空白的错误
import fs from 'node:fs'
import nodePath from 'node:path'
import { fileURLToPath } from 'node:url'

const path = new URL('../plugin/client.js', import.meta.url)
const source = fs.readFileSync(path, 'utf8')
const lines = source.split('\n')

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 400)}`)
}

/* 1) 顶部从 React 解构出来哪些 hook */
const declared = new Set()
const declRe = /const\s*\{([^}]+)\}\s*=\s*React\b/g
let m
while ((m = declRe.exec(source))) {
  for (const part of m[1].split(',')) {
    const name = part.trim().split(':').pop().trim()
    if (name) declared.add(name)
  }
}
// 项目里也允许 const React = require('react') 后再用 React.useX
// 自定义 hook（本文件里 function useXxx 定义的）不算"未解构的 React hook"
for (const hit of source.matchAll(/function\s+(use[A-Z]\w*)\s*\(/g)) declared.add(hit[1])
check('能从顶部取出已解构的 React 成员', declared.size > 0, [...declared])

/* 2) 扫描裸 hook 调用（前面不是点号、不是 React.） */
const bareRe = /(?<![.\w$])(use[A-Z][A-Za-z0-9]*)\s*\(/g
const offenders = []
for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index]
  if (line.includes('React.')) continue
  let hit
  const re = new RegExp(bareRe.source, 'g')
  while ((hit = re.exec(line))) {
    const name = hit[1]
    if (!declared.has(name)) offenders.push({ line: index + 1, name, text: line.trim().slice(0, 90) })
  }
}
check('没有未解构就直接调用的 hook', offenders.length === 0, offenders)

/* 3) 已知会崩的写法：hook 在组件外/条件里（粗检：hook 出现在 return 之后同一层）
   这里只查最典型的「Pipeline 里裸 useRef」类问题是否已被覆盖 */
check('React.useRef 写法可用', source.includes('React.useRef'), '')

/* 3.5) 形参不能叫 h：会遮蔽 const h = React.createElement */
const shadow = []
for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index]
  // 形参表里出现孤立的 h（如 (x, y, w, h, fill)）
  if (/\((?:[^()]*,\s*)?h\s*(?:,[^()]*)?\)\s*=>/.test(line) || /function\s*[\w$]*\s*\([^()]*,\s*h\s*[,)]/.test(line)) {
    shadow.push({ line: index + 1, text: line.trim().slice(0, 100) })
  }
}
check('没有形参叫 h（遮蔽 h() 会让整页空白）', shadow.length === 0, shadow)

/* 4) 模块必须通过 __ModuleLoader__ 注册 */
check('模块通过 window.__ModuleLoader__.load 注册', /window\.__ModuleLoader__\.load\(\{/.test(source), '')

/* 5) 关键组件存在（防止意外删除） */
for (const name of ['function WorkbenchPage', 'function LauncherPane', 'function Pipeline', 'function PixelBot', 'function ChatPane', 'function CasePane', 'function DisclosurePane']) {
  check(`组件存在：${name.replace('function ', '')}`, source.includes(`${name}(`), name)
}

check('交底书 tab 已接线', source.includes("['disclosure', '交底书']") && source.includes("tab === 'disclosure' ? disclosurePane"), '')

// 每个组件块内：用到但没声明的 setXxx 一律报错（曾出现 setNotice 缺失导致点击无反应）
{
  const blocks = []
  const re = /^    function (\w+)\(/gm
  let match
  while ((match = re.exec(source))) {
    const start = match.index
    const next = source.slice(re.lastIndex).search(/^    function \w+\(/m)
    const end = next < 0 ? source.length : re.lastIndex + next
    blocks.push({ name: match[1], body: source.slice(start, end) })
  }
  const offenders = []
  for (const block of blocks) {
    const declared = new Set()
    for (const hit of block.body.matchAll(/const\s*\[\s*[^,\]]+,\s*(set\w+)\s*[,\]]/g)) declared.add(hit[1])
    for (const hit of block.body.matchAll(/const\s+(set\w+)\s*=/g)) declared.add(hit[1])
    // props 解构进来的 setter 也算已声明（如 function ComposerBar({ goal, setGoal })）
    for (const hit of block.body.split('\n')[0].matchAll(/\b(set[A-Z]\w*)\b/g)) declared.add(hit[1])
    // 嵌套函数形参也算已声明（如 const row = (label, value, setValue) => …）
    for (const hit of block.body.matchAll(/(?:function\b[^(]*\(([^)]*)\)|\(([^)]*)\)\s*=>)/g)) {
      const params = hit[1] || hit[2] || ''
      for (const name of params.matchAll(/\b(set[A-Z]\w*)\b/g)) declared.add(name[1])
    }
    const used = new Set()
    for (const hit of block.body.matchAll(/\b(set[A-Z]\w*)\s*\(/g)) used.add(hit[1])
    const globals = new Set(['setTimeout', 'setInterval', 'setImmediate'])
    for (const hit of source.matchAll(/function (set\w+)\s*\(/g)) globals.add(hit[1])
    for (const name of used) if (!declared.has(name) && !globals.has(name)) offenders.push(block.name + '.' + name)
  }
  check('取消函数在组件作用域，不能嵌进 start 里',
  /^ {6}const cancelRun = async/m.test(source) && source.indexOf('const cancelRun') < source.indexOf('const start = async override'), 'cancelRun misplaced')

check('交底书页可滚动：.pa-main 不能被固定高度裁掉',
  source.includes(':has(.pa-doc){height:auto!important') && source.includes('overflow:visible!important'), 'case page scroll fix missing')

check('交底书页排版契约：宋体 14px / 首行缩进 2em / 两端对齐',
  /\.v3-main \.pa-doc \.pa-doc-p\{text-indent:2em!important\}/.test(source) && source.includes('font-family:"SimSun"'), 'doc pane typography missing')

check('三套配色：用户暖米 / Agent 冷蓝 / 工作卡纸白',
  source.includes('#FBF4EA') && source.includes('#F3F8FE') && /\.pa-flow-item\{background:#FFFFFF!important/.test(source), 'color tokens missing')

check('pa-send 只属于发送卡，输入条按钮不能复用这个类',
  !/\.pa-send\{[^}]*width:34px/.test(source) && source.includes("className: 'pa-composer-send'"), 'pa-send 被当成了圆形按钮')

check('组件内没有未声明的 setter', offenders.length === 0, offenders.slice(0, 8))
}

// 九点候选：状态里必须摊平 artifact.content（曾经读成 artifact.fields 导致永远空白）
check('九点候选读取的是产物内容', /function unwrapArtifact\(/.test(source) && /setSug\(unwrapArtifact\(/.test(source), '')

// 简写属性（{ onReload, }）必须在本组件里存在，否则渲染期 ReferenceError（曾经导致整页白屏）
{
  const NAMES = ['onReload', 'onDone', 'onError', 'onNotice', 'onConfirm', 'onReassess', 'onOpenCase', 'onGate', 'onTransition']
  const blocks = []
  const re = /^    function (\w+)\(/gm
  let match
  while ((match = re.exec(source))) {
    const start = match.index
    const next = source.slice(re.lastIndex).search(/^    function \w+\(/m)
    const end = next < 0 ? source.length : re.lastIndex + next
    blocks.push({ name: match[1], body: source.slice(start, end) })
  }
  const offenders = []
  for (const block of blocks) {
    const signature = block.body.split('\n')[0]
    for (const name of NAMES) {
      const shorthand = new RegExp('h\\(\\w+, \\{[^}]*\\b' + name + '\\b\\s*,', 's')
      if (!shorthand.test(block.body)) continue
      const declared = signature.includes(name) || new RegExp('const ' + name + '\\b').test(block.body)
      if (!declared) offenders.push(block.name + '.' + name)
    }
  }
  check('简写属性都在作用域内', offenders.length === 0, offenders.slice(0, 6))
}

{
  const markFile = fs.readFileSync(new URL('../plugin/client/assets/header-mark.svg', import.meta.url), 'utf8')
  const embedded = source.match(/const HEADER_MARK_XML = `([\s\S]*?)`\n    const HEADER_MARK_SVG = 'data:image\/svg\+xml;charset=utf-8,' \+ encodeURIComponent\(HEADER_MARK_XML\)/)
  check('顶栏徽标 XML 与 header-mark.svg 逐字一致', Boolean(embedded) && embedded[1] === markFile, embedded ? `len ${embedded[1].length} vs ${markFile.length}` : 'missing HEADER_MARK_XML')
  const colorsLeft = markFile.replaceAll('#111111', '').replaceAll('#FFFFFF', '').replaceAll('#C8C8C8', '')
  check('叠印交底只用黑 #111111、白 #FFFFFF、折角 #C8C8C8', !/#[0-9A-Fa-f]{3,8}/.test(colorsLeft) && markFile.includes('rx="230"'), colorsLeft.slice(0, 80))
  check('顶栏 .v3-mark 使用 HEADER_MARK_SVG', source.includes("className: 'v3-mark', src: HEADER_MARK_SVG"), '')
  check('顶栏不再把 BOT_SVG 当作 .v3-mark', !source.includes("className: 'v3-mark', src: BOT_SVG"), '')
  check('对话头像仍用 BOT_SVG', (source.match(/src: BOT_SVG/g) || []).length === 2, source.match(/src: BOT_SVG/g))
  check('机器小人仍用 BOT_SVG', (source.match(/\$\{BOT_SVG\}/g) || []).length === 2, source.match(/\$\{BOT_SVG\}/g))
}

/* 17) 密码箱页滚动：.pa-main 默认 height:100%+overflow:hidden 会把超高内容裁掉 */
{
  check('密码箱页自己成为滚动容器（不被 .pa-main 裁切）',
    source.includes('.v3-main .pa-pane.pa-vault-page{height:100%!important')
    && source.includes('overflow-y:auto!important;box-sizing:border-box!important'), '')
  check('密码箱页仍保留 .pa-vault-page 类', source.includes("className: 'pa-pane pa-vault-page'"), '')
}

/* 18) 帮助页的版本/构建号不能过期：必须与 package.json、徽标一致 */
{
  const pkgVersion = JSON.parse(fs.readFileSync(new URL('../plugin/package.json', import.meta.url), 'utf8')).version
  const versionHit = source.match(/const PLUGIN_VERSION = '([^']+)'/)
  const buildHit = source.match(/const PLUGIN_BUILD = '(BP b\d+)'/)
  const badgeHit = source.match(/pa-bp-badge'\s*\},\s*'(BP b\d+)'/)
  check('帮助页 PLUGIN_VERSION 与 package.json 一致', Boolean(versionHit) && versionHit[1] === pkgVersion, { versionHit: versionHit?.[1], pkgVersion })
  check('帮助页 PLUGIN_BUILD 与页面徽标一致', Boolean(buildHit) && Boolean(badgeHit) && buildHit[1] === badgeHit[1], { buildHit: buildHit?.[1], badgeHit: badgeHit?.[1] })
}

/* 19) 仓库根若是组合包入口（公开仓），version 必须与 plugin 一致 */
{
  try {
    const rootManifest = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    if (rootManifest?.dsh?.bundle) {
      const pluginManifest = JSON.parse(fs.readFileSync(new URL('../plugin/package.json', import.meta.url), 'utf8'))
      check('根组合包 version 与 plugin 一致', rootManifest.version === pluginManifest.version, { root: rootManifest.version, plugin: pluginManifest.version })
      const patchFile = nodePath.join(nodePath.dirname(fileURLToPath(import.meta.url)), '..', 'package.json')
      const patchPath = nodePath.resolve(nodePath.dirname(patchFile), String(rootManifest.dsh.bundle.patch))
      check('根组合包 patch 指向存在的文件', fs.existsSync(patchPath), patchPath)
    }
  } catch { /* 开发仓根不是组合包：跳过 */ }
}
/* 20) 案件编号回收后会复用 id：缓存必须跟着失效，切目标不能串案件轨迹 */
{
  check('切案件时先保存旧目标再恢复新目标',
    source.includes('justSwitched.current') && source.includes('targetRef.current'), '')
  check('删除案件时清掉按 id 缓存的轨迹与草稿',
    source.includes('uiCache.launches.delete(String(item.id))')
    && source.includes("uiCache.drafts.delete('chat:' + item.id)"), '')
  check('选中案件消失时回落到首页',
    source.includes('setSelectedId(null)') && source.includes("current === 'case' ? 'home' : current"), '')
}
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
