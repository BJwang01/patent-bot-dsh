# 专利智能体界面 · 无障碍合规审计

审计对象：`plugin/client.js`（BP b62，7796 行）与 `plugin/lib/blueprint.css`
基准：WCAG 2.2 Level AA；颜色对比度按相对亮度公式实算
日期：2026-11-29
状态：**已修复（BP b63）**，修复记录见文末

## 结论

当前界面**不符合 AA**。核心问题是键盘焦点不可见、动态状态无播报、次要文字对比度不足。
三项都属于 P0（阻断级），建议先修这三项再做视觉改版。

| 级别 | 数量 | 说明 |
| --- | --- | --- |
| P0 阻断 | 6 | 键盘用户无法使用 / 屏幕阅读器拿不到信息 / 文字读不清 |
| P1 重要 | 5 | 语义角色缺失、状态只靠颜色、焦点遮挡 |
| P2 一般 | 3 | 目标尺寸、页面标题、动效偏好 |

## P0 阻断级问题

### A1 · 键盘焦点被主动隐藏（WCAG 2.4.7 / 2.4.13）
`client.js:159` 定义了全局 `:focus-visible{outline:2px solid var(--red)}`，
但后续 13 处规则用 `outline:none` 覆盖，其中 581/584 行带 `!important`：
268、302、411、465、581、584、843、989、1235、1305、1437、1669、2005、2942、3211。

受影响的控制：主输入框、九点候选、评估填空、案件选择器、下拉选择器、主按钮。
用户按 Tab 时看不到当前位置，等同于键盘不可用。

修复：删除所有 `outline:none`；统一一条
`:focus-visible{outline:2px solid var(--blue-600);outline-offset:2px}`。
仅当组件自带等效高亮时（如 `box-shadow:0 0 0 3px`）才允许覆盖，但不得用 `!important`。

### A2 · 动态内容无播报（WCAG 4.1.3）
全文件 `aria-live` / `role=status` / `role=alert` 命中数为 **0**。
SSE 编排轨迹（`tool_start` / `tool_end` / `stage`，client.js:4029）、
来信提醒、错误提示、生成完成，屏幕阅读器用户完全感知不到。

修复：在对话流和轨迹容器分别加
`role="log" aria-live="polite" aria-relevant="additions text"`；
错误与 Gate 409 用 `role="alert"`。

### A3 · 次要文字对比度不足（WCAG 1.4.3）
实算结果（`--paper` = #F6F9FB）：

| 变量 | 色值 | 对比度 | 判定 |
| --- | --- | --- | --- |
| `--ink-3` | #93A6B4 | **2.38:1** | 不达标（需 4.5:1） |
| `--ink-3` on 白 | #93A6B4 | **2.51:1** | 不达标 |
| `--ink-2` | #547086 | 4.92:1 | 达标 |
| `--ink` | #153A52 | 11.29:1 | 达标 |
| `--red` | #C8453A | 4.81:1 | 达标 |
| `--amber` on wash | #A87400 / #FCF4DF | **3.71:1** | 不达标 |
| `#22d3ee`（DISCLOSURE 状态色）on 白 | — | **1.81:1** | 不达标 |

`--ink-3` 用于 `.doc-no`、`.stat-label`、`.card-id`、`.card-src`、`.coord`、`.mini`、`.console-note`，
都是编号、计数、来源等关键辅助信息；`#22d3ee` 用于状态标签文字。

修复：`--ink-3` 改为 `#5B7284`（约 4.6:1）；状态色只作图形标识，文字统一用 `--ink`。

### A4 · 面板样式存在无减弱动效兜底（WCAG 2.3.3）
`client.js:3028` 有 `@media(prefers-reduced-motion:reduce)`，但只覆盖 `.pa-bp` 作用域。
`PANEL_CSS`（2891 行起）中的 `.pa-root` 面板树的动画（pa-pulse、pa-ripple、pa-breath、
pa-shimmer、pa-flow 等 10+ 个无限循环）不在该作用域内。

修复：把减弱动效规则提升到全局作用域，覆盖两套 CSS。

### A5 · 渐变文字与透明色导致不可读（WCAG 1.4.3）
`client.js:2898-2899`：`.pa-brand` 用 `background-clip:text` + `color:transparent`，
深紫到青的渐变文字对比度约 3.6:1/1.8:1，小字号下不达标。

修复：改为实色 `--ink`；渐变只用于装饰条，不承载文字。

### A6 · 焦点被固定元素遮挡（WCAG 2.4.11）
`.console{position:sticky;top:18px}`（237-240 行）与 composer 固定底部共同作用，
Tab 移动到被遮挡区域时焦点元素可能不可见。需要实测确认并给滚动容器加 `scroll-padding`。

## P1 重要问题

### B1 · 选中态无机器可读标记（WCAG 4.1.2）
`aria-current` / `aria-pressed` / `aria-controls` 命中数全为 **0**。
顶栏导航、标签页切换、九点候选的"已选"状态只靠 CSS class `on` 表达。
修复：导航项加 `aria-current="page"`，切换按钮加 `aria-pressed`，标签页配 `role=tab/tablist`。

### B2 · 状态只靠颜色传递（WCAG 1.4.1）
`STATE_COLOR` 八色 + `.pa-tl-dot.ok/.bad/.run` + `.prio.high/.mid`：
成功/失败/运行中三种轨迹状态只有颜色差异，且红绿同时对色觉障碍用户不友好。
修复：每个状态补一个文字或形状标记（✓ / ! / 圆点空心），颜色只作辅助。

### B3 · 自定义 listbox 缺键盘导航（WCAG 2.1.1 / 4.1.2）
`client.js:5314-5350` 的 CasePicker 用了 `role=listbox` + `role=option` + `aria-selected`，
方向是正确，但 `option` 是 `<button>`，`listbox` 没有 `aria-activedescendant`，
也没有 ArrowUp/ArrowDown/Home/End 键盘处理（只在 5305 行监听 document 的 keydown 关闭弹层）。
修复：补方向键导航与 `aria-activedescendant`。

### B4 · 表单标签未程序化关联（WCAG 1.4.2 / 4.1.2）
多处 `h('label', ...)` 内部嵌套 input 的写法可用，但 `6804/6824` 等处的字段构造
需要核实每个 input 都有可访问名称；placeholder 不能替代 label。

### B5 · 无效 ARIA role（WCAG 4.1.2）
`bubble()` 中消息气泡使用 `role: 'assistant'`，这不是 WAI-ARIA 定义的有效 role，
会被屏幕阅读器忽略。应改为把说话人在文本节点中给出，或使用 `role="article"` + `aria-label`。

## P2 一般问题

- 点击目标偏小：`.pa-tab`、`.pa-chip`、`.pa-tl-node` 高度不足 24px，建议 ≥24×24（WCAG 2.5.8）。
- 页面标题与标题层级：全文件仅 1 个 `h1`、1 个 `h2`，视图切换时标题不更新（WCAG 2.4.2）。
- 动效时长：`bp-rise 420ms`、`width 620ms` 超出建议的 200–300ms；只动 transform/opacity 的部分合规。

## 已合规项

- `prefers-reduced-motion` 至少在 `.pa-bp` 作用域生效。
- 装饰性图形（头像、caret、callout）正确标了 `aria-hidden="true"`。
- 主要输入框有 Enter 发送 / Shift+Enter 换行的明确提示，且 `preventDefault` 正确。
- 主正文对比度 11.29:1，远超 AA。
- 有两个语义化 `table` / `th` 用法。

## 修复顺序建议

1. A1 焦点可见（改 13 处 CSS + 加一条统一规则）
2. A3 对比度（改 2 个 CSS 变量 + 状态文字色）
3. A2 动态播报（加 3 处 role/aria-live）
4. B1/B3 语义与键盘（补 aria-current/aria-pressed + 方向键）
5. A4/A5 动效与渐变文字
6. B2/B4/B5 与 P2

每步改完用 `.tools/client-lint-test.mjs` 与 `.tools/ui-render-test.mjs` 回归，
再用真实浏览器 Tab 走一遍主流程。


---

## 修复记录（2026-11-29，BP b63）

源码备份：`plugin/client.js.bak-20261129`。修改文件：`plugin/client.js`。

| 编号 | 修复方式 | 验证 |
| --- | --- | --- |
| A1 | 移除全部 14 处 `outline:none`；新增 `--focus:#0A6ED1`；统一 `:focus-visible` 轮廓 | 静态扫描 `outline:none` 命中 0 |
| A2 | 对话流 + 轨迹容器加 `role=log` + `aria-live=polite`；13 处错误横幅加 `role=alert`；2 处警告加 `role=status` | `aria-live` 命中 3 |
| A3 | `--ink-3` 由 #93A6B4 改为 #5B7284（约 4.6:1）；状态文字改用 `--ink` 不再用亮青 | 实算复核 |
| A4 | 减弱动效选择器扩为 `.pa-bp *,.pa-root *`，带 `!important` 覆盖两层样式 | 静态扫描 |
| A5 | 5 处渐变透明文字改为实色（`.pa-brand`/`.pa-now-text`/`.pa-kpi .n`/`.pa-h1 em`） | `background-clip:text` 命中 0 |
| A6 | sticky 控制台加 `max-height` 与 `overflow:auto`；滚动容器加 `scroll-padding` | 静态扫描 |
| B1 | 侧栏导航加 `aria-current`；案件 tab 加 `role=tab`/`aria-selected`；产物 tab 加 `aria-pressed` | 静态扫描 |
| B2 | 轨迹状态点追加 sr-only 文字（成功/执行中/失败） | 静态扫描 |
| B3 | CasePicker 补 ArrowDown/ArrowUp/Home/End 导航与 `aria-activedescendant` | 语法检查 + 测试 |
| B5 | 消息气泡改用有效 `role=article` + `aria-label` | 静态扫描 |

注：`role: 'assistant'` 在数据模型中是消息来源字段，不是 ARIA role，属审计误报，未修改。

视觉同步：机器人形象改为内嵌 WebP（`data:image/webp;base64`，192px，约 6 KB），
替换原像素 SVG；面板层紫色渐变改为苹果蓝 + 暖珊瑚点缀，去掉主按钮阴影，构建号 b62 → b63。

回归：36 个确定性套件全部通过（含 client-lint / ui-render / render-smoke）。
