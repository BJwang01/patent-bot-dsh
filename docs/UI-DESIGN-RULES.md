# UI 设计参考（来自 GitHub 上的设计技能仓库）

编码时按这些规则改我们的界面，不凭手感。

## 参考来源

| 仓库 | 借用的规则 |
| --- | --- |
| [rashoodkhan/ui-stack](https://github.com/rashoodkhan/ui-stack) | 8px 间距网格、间距刻度、配置驱动的设计系统 |
| [Jaywalker-not-a-whitewalker/DesignSystem](https://github.com/Jaywalker-not-a-whitewalker/DesignSystem) | 8pt 严格网格、视觉层级、区块隔离、对比度 |
| [JuanEliasJabib02/ui-design-skill](https://github.com/JuanEliasJabib02/ui-design-skill) | 间距/字号/颜色/组件状态系统化（SKILL.md 形式） |
| [anthropics/skills · canvas-design](https://github.com/anthropics/skills) | 先写设计哲学再落视觉，避免"直接堆样式" |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 设计系统检索（风格/配色/字体配对），可作后续参考库 |

## 落到本项目的规则（排版契约 v1）

### 间距（8pt 网格）

```
4 / 8 / 12 / 16 / 24 / 32
区块之间 16，卡片之间 12，卡片内边距 16，标题与正文 8
```

### 字号

```
20（页内大标题，已基本不用）
15（卡片主标题）
13.5（卡片标题）
13（正文）
12（次要信息）
11 / 10.5（mono 标签）
```

### 圆角

```
8（chip / 输入）
12（卡片）
16（容器 / composer）
```

### 布局

- 侧边导航 156px，内容栏 960px，**左对齐**不居中（避免宽屏出现一大片空白）
- 所有区块（topbar / 索引 / 轨道 / 气泡 / 卡片 / composer）同一条内容栏
- composer 固定底部（`position: fixed`），内容区留 104px 底部内边距防遮挡

### 层级（避免"什么都描边"）

- 容器描边 + 阴影；容器内的卡片**去边框**，只用间距区分
- 当前环节高亮用颜色/字重，不叠加强边框

## 已经踩过的坑（写进契约，别再犯）

1. `.pa-root` **不在** `.pa-bp` 内部 → 作用域选择器写错就整块样式失效（侧栏曾无样式）
2. `.sheet` 是 flex 列，子元素默认会被压缩 → `flex: 0 0 auto` + `overflow: visible`，否则卡片被裁（实测 stage 295 < flow 445）
3. sticky 底部不会"拉上来"，只有 `fixed` 才能始终可见
4. 卡片内再嵌卡片会双重描边，观感发散 → 内层去边框

## 验证方式

`.tools/snapshot.mjs` 挂真实组件 → 序列化 HTML → Edge 截图；
再用 `--dump-dom` + `getBoundingClientRect` 量宽高，避免只凭目测。
