# 契约对齐说明（插件 ↔ 仓库 V1.3.0）

**结论先说：** DSH 插件（Node 单进程实现）与仓库 `BJwang01/-Agent` 的 Python 版使用**同一套独创契约**——`tree_anchors / anchor_ref / anchor_state / trace / gap_register`。旧版元素级字段在插件代码与文档中**零命中**，可用本页末尾命令自行复核。

- 仓库基线：`03708ab` — `V1.3.0: 移除全部借鉴 - 独创特征树锚定溯源`
- 插件吸收日期：2026-11-21
- 差异性质：插件是**同一契约的第二实现**，不是另起一套命名

## 1. 契约替换记录（仓库侧 → 插件侧）

仓库 V1.3 把溯源从"给权利要求打分"换成"给特征树节点锚定"。插件同步做了同样的替换，不是只改名字：

| V1.2 旧抽象 | V1.3 新抽象 | 插件落地位置 |
| --- | --- | --- |
| 元素级支撑等级 | `anchor_state`：GROUNDED / INFERRED / MISSING | `plugin/lib/review.js:16`（`ANCHOR_STATES`） |
| 引文字符串 | `anchor_ref`：`ref_id` + `quote` + `offset`（字符偏移） | `plugin/lib/review.js:47`（`locateAnchor`） |
| 自由文本理由 | `trace`：`algorithm` + `ratio`（程序判定轨迹） | 同上，随锚点一起返回 |
| 以权利要求为轴心 | 以特征树节点为轴心（`tree_anchors`） | `plugin/lib/review.js:140`（`auditTreeAnchors`） |
| 布尔"是否全支撑" | `grounded_ratio`（连续值，可排序追踪） | `auditTreeAnchors` 的 `summary` |
| 无 | `gap_register`（缺口登记，可追踪任务对象） | `plugin/lib/review.js:175` |

承载位置：

| 接口 | 位置 |
| --- | --- |
| 编排工具 `audit_traceability` | `plugin/lib/orchestrator.js:97`（描述已换成锚定语义） |
| `POST /kernel/api/cases/:id/traceability` | `plugin/index.js:293` |
| `POST /kernel/api/cases/:id/traceability/review` | `plugin/index.js:299` |
| 产物 kind | `tree_anchors`（旧版 `claim_traceability` 不再写入） |
| 工作台「溯源」页 | `plugin/client.js` 内的 `traceabilityPane` |

## 2. 为什么这是"换抽象"而不是"换名字"

旧模型以**权利要求**为轴心做后验打分；新模型以**特征树**为轴心做锚定验证，因为权利要求本来就是从树映射出来的。二者能回答的问题不同：

- 旧：这条权利要求里的每个元素，原文有没有支撑？（只能事后打分，编造特征可能在 claims 里"找到"自己）
- 新：这棵树的每个节点，素材里能不能程序化打开一个锚点？它被写进了哪一权项？哪些节点根本无锚点（缺口）？

所以 `gap_register` 不只是报表字段——它是**下一阶段的输入**：缺口是"补实验/补文档"或"删特征"的可追踪任务，也是版本树的前置对象。

## 3. 插件侧的加法（不改变契约）

| 加法 | 位置 | 为什么加 | 为什么不动契约 |
| --- | --- | --- | --- |
| 缺口复核 `reviewGaps` | `plugin/lib/review.js` | 字符串匹配对改写表述保守误判（例如"降到 1% 以下" vs 原文"由 12% 降到 1%"） | 只对 `MISSING` 节点做第二遍判定，升级条件是**引文能在真实素材中程序化定位**；失败则缺口保持 OPEN 并记录 `model_reason` |
| 缺口状态流转 | `applyGapVerdicts` | 缺口要能被标记处理结果 | 只在既有 `gap_register` 上加 `status: RESOLVED`，不新增第二套字段 |
| `reviewed_by_model` 标记 | 节点级 | 让人一眼看出这条锚点是由模型复核补上的 | 追加字段，不改 `anchor_state` 语义 |

一句话：**模型只能"解释"缺口，不能"创造"锚点**——升级必须通过 `locateAnchor` 的字符串验证，和人工锚定走同一个函数。

## 4. 一致性验证

插件侧测试（`.tools/review-test.mjs`，27 项）直接盯契约本身：

| 断言 | 含义 |
| --- | --- |
| `不再有旧字段` | 输出 JSON 里搜不到旧版元素级字段 |
| `锚点指向真实素材 ID 且带字符偏移` | `anchor_ref.ref_id` 真实存在，`offset` 为数字 |
| `反查到写进了哪一权项（独权 1）` | `claim_refs` 的 `no` / `type` 正确 |
| `编造特征 → MISSING 且无锚点` | 幻觉特征不会被"锚"到任何素材 |
| `缺口登记为可追踪对象` | `gap_id` / `kind` / `blocks_claims` / `status` 齐全 |
| `汇总为连续值而非布尔` | `grounded_ratio` 是数字 |
| `编造引文 → 不升级` | 模型复核不能绕过定位验证 |
| `引文能在素材中定位 → 升级为 GROUNDED` + `缺口被标记 RESOLVED` | 升级路径连通 |

早期曾有 7 个核心套件约 135 项断言；当前以仓库根 `npm test` / CI deterministic job 的实时输出为准，勿沿用本节旧数字。

## 5. 自助复核命令

在 `C:\deepseekwork\专利智能体` 下执行（PowerShell）：

```powershell
# 旧契约字段的命中数（期望 0）。本文件作为历史记录保留旧字段名（仅出现在下列命令里），
# 因此扫描时排除 PROVENANCE.md —— 与仓库 CODE-PROVENANCE.md 的处理方式一致。
Get-ChildItem .\plugin\lib\*.js, .\plugin\index.js, .\plugin\docs\*.md |
  Where-Object Name -ne 'PROVENANCE.md' |
  Select-String -Pattern 'support_level|verbatim_quote|elements_evidence|is_fully_supported'
```

```powershell
# 新契约字段是否齐备（期望每项都有命中）
Select-String -Path .\plugin\lib\review.js `
  -Pattern 'anchor_state|anchor_ref|tree_anchors|gap_register|grounded_ratio'
```

## 6. 对外说法（可直接复用）

> 本产品有两套实现：仓库里的 Python 参考实现，和 DSH 插件里的 Node 单进程实现。两者共用同一套自研数据契约「特征树锚定溯源」——以特征树为轴心，每个树节点绑定可程序化打开的素材锚点（`ref_id` + 字符偏移），无锚点的特征进入缺口登记。该契约从抽象层面绑定于本项目的特征树 IR，外部项目没有特征树，因此无法产生同构设计。插件侧额外增加了"缺口复核"环节，但它只能通过同一套锚点定位函数升级状态，不改变契约语义。

## 7. 边界声明

- 本说明只主张**契约与实现由本项目定义**，不评价任何第三方项目。
- 溯源是**本地文本匹配辅助**，不构成法律意见；所有法律判断仍标注"待 IPR/代理人确认"。
- 插件侧 SMTP 投递未实现（只生成 `.eml` 草稿），与溯源契约无关。
