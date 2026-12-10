# patent-bot-dsh

面向研发工程师的**专利工作 Agent** —— DeepSeek Harness（DSH）插件形态，单进程、单 SQLite 文件、零外部依赖。

[![License](https://img.shields.io/badge/license-PolyForm--Noncommercial--1.0.0-blue.svg)](LICENSE)

> 一个案件 = 一份结构化数据，不是一段聊天记录。
> 状态机、人工 Gate、溯源锚点、交接包全部落在一个 `patent_agent.db` 里，模型只负责它擅长的部分。
>
> **公开仓库名：`patent-bot-dsh`。** 作者另有私有开发仓（`patent-agent-harness`）仅作内部演进，公开以本仓为准。
>
> **重要声明：** 本工具协助整理技术交底与流程材料，**不代为申请专利**，**不保证授权**；法律与撰写结论须由你或代理人自行确认。关键节点（Gate）需人工签署后才会推进。

![架构](docs/architecture.png)

---

## 它现在做什么

从"一句话想法"到"律师回信被消化"，整条链路都在 Agent 界面里完成：

```
你说一句
  ↓
立案评估（值不值得做 / 缺什么 / 建议方向 / 本地库相近文献）   ← 评估后先停，等你回答
  ↓ 你勾选 3 个问题（带推荐值）
九点候选（发明名称 / 技术领域 / 缺点 / 方案 …）              ← 你勾选或自己写
  ↓
交底书草稿（模型先出文档，可逐章改 / 单章重写 / 导出 Word）
  ↓ 你改好
确认立项并进入交底书阶段（一次签 3 个门、连推两级）
  ↓
交接包（5 组件就绪度 / 3 个重点问题 / 一键检索并生成报告 / 收件人）
  ↓ 发送成功
自动进入 AGENCY（已交代理所）
  ↓
律师回信（IMAP IDLE 秒级提醒 / 来信列表页）
  ↓
附件解析（docx + PDF 文本层）→ 合并成修改意见 → 你逐条采纳
  ↓
OA 答复（审查意见解读 → 修改对照表 + 意见陈述）
```

每一步只有**该步需要的那张卡**出现，其余折叠成一行"已完成"。

---

## 十个关键设计

1. **引用即事实**：每个结论必须带真实素材 ID（`FR-<案件号>-<序号>`），命中不了的整条丢弃并记录丢弃数；跨案编号直接判无效。
2. **权利要求不自证**：溯源原文排除权利要求草案，否则编造的特征总能在 claims 里"找到"自己。
3. **模型不能签自己的字**：6 个人工 Gate 是服务端硬约束（未签推进一律 409），不是提示词里的礼貌请求。
4. **特征树是全局 IR**：检索、撰写、审核、溯源共用一棵树，而不是各写各的。
5. **缺口是任务本身**：无锚点的特征进 `gap_register`，补素材还是删特征由人决定。
6. **只有 current 产物进模型上下文**：历史版本留档但不喂给模型，避免"改了内容却发旧版"。
7. **跨天记忆是 L1 案件记忆**：每次编排注入「案件状态快照 + 最近 10 轮」，不依赖会话存活。
8. **本地优先级**：查重走本机 TF-IDF，数据不出本机；密码箱值存 DSH 凭据服务。
9. **失败要可读**：解析、网络、模型失败都返回结构化原因，不把乱码/半成品喂给下一环节。
10. **防守先于进攻**：Ambient 只扫显式授权目录，误报率超 30% 自动静音。

---

## 能力清单

| 模块 | 位置 | 你能看到的东西 |
| --- | --- | --- |
| 状态机与约束 | `plugin/lib/db.js` | 8 状态、6 个人工 Gate、版本化产物、素材、审计日志、期限 |
| 能力层 | `plugin/lib/agents.js` | 立案评估、九点候选、特征树、检索、交底书、代理稿审核、OA 解读/答复、律师意见回流 |
| 编排 | `plugin/lib/orchestrator.js` | **30 个领域工具**、function calling（≤12 轮）、SSE 实时轨迹、落地判定 |
| 跨天记忆 | `plugin/lib/orchestrator.js` | 案件状态快照 + 最近 10 轮历史注入，重启不丢 |
| 溯源 | `plugin/lib/review.js` | 特征树节点绑定素材锚点、反查写进哪一权项、缺口登记 |
| 本地专利库 | `plugin/lib/bulk.js` | 国知局 TXTS 批量导入、本地全文检索、命中加入案件并生成对比文件清单 |
| 交接包 | `plugin/lib/handoff.js` | 5 组件校验、3 个重点问题、附图上传/豁免、版本锁定、SMTP 投递、`.eml` 兜底 |
| 来信（IMAP） | `plugin/lib/imap.js` `imap-idle.js` | IDLE 秒级推送、25 分钟保活、被拒降级轮询、断线退避重连 |
| 收信分诊 | `plugin/lib/mail-triage.js` | 线程（`References` 命中发信 Message-ID）> 白名单两级匹配；未命中**不读正文、不入库** |
| 来信解析 | `plugin/lib/mime.js` `mail-attachments.js` | 正文 + docx/PDF 附件文字合并成意见 |
| docx 读取 | `plugin/lib/docx-read.js` | 零依赖，STORE/DEFLATE、gid→文本 |
| PDF 读取 | `plugin/lib/pdf-read.js` `ttf-cmap.js` `cff-cmap.js` | 文本层提取；字体程序反查还原英文/数字；CFF charset 解析 |
| 邮件发送 | `plugin/lib/smtp.js` | 465 SSL / 587 STARTTLS，docx 附件 |
| 防守捕获 | `plugin/lib/ambient.js` | 授权目录、指纹去重、5 类信号、每周 ≤5 条、盲区 |
| 本地查重 | `plugin/lib/vectorstore.js` | 纯 JS TF-IDF + 中文 bigram |
| 语体审计 | `plugin/lib/style.js` | 行话/空泛形容/占位符密度/缺点具体度 |
| 版本对比 | `plugin/lib/diff.js` | 产物摊平 → 行级 diff |
| 密码箱 | `plugin/lib/vault.js` | 值存 DSH 凭据服务，界面掩码、访问审计 |
| 案件标题 | `plugin/lib/title.js` | 用户那句「我想……」交给模型压成 ≤14 字标题；原话留在 `raw_title`，模型失败/超时用确定性兜底 |

---

## 安装

这是一个 **DeepSeek Harness（DSH）插件**，不是独立 Web 应用。包名 **`patent-bot-dsh`**，当前版本 **0.13.0**。

要求：已安装 DSH 桌面版（适配 **0.2.x**）；Node **≥ 22**（Node 22 需 `--experimental-sqlite`，Node 24 已内置稳定）。

### 方式 1：从 GitHub 仓库直接安装（推荐，不需要 npm）

在 DSH 的插件管理里执行：

```
plugin_manager install_bundle
  → target: git+https://github.com/BJwang01/patent-bot-dsh.git#<commit>&path:/plugin
```

把 `<commit>` 换成仓库最新提交的 40 位哈希（GitHub 提交页复制）。这是 pnpm 的 git 安装规格：
DSH 会把它装进当前 profile 并启用，依赖直接从仓库拉取。

### 方式 2：克隆到本地再链接（网络不稳时用）

```bash
git clone git@github.com:BJwang01/patent-bot-dsh.git
```

然后在 `~/.dsh/profiles/<profile>/package.json` 里加：

```json
"patent-bot-dsh": "link:<仓库路径>/plugin"
```

并把 `"patent-bot-dsh"` 加入 `dsh.profile.bundles`，再 `pnpm install`。

### 安装之后

改 `plugin/lib/*.js`、`plugin/index.js` 需**重启 DSH**；改 `plugin/client/parts/*.js` 后运行
`node .tools/assemble-client.mjs`，刷新页面即可。界面右下角显示构建号（`BP bN`）。

### 首次使用

1. **模型**：默认跟随 DSH 当前模型，**不需要另配 Key**（也可在设置里配自定义接口，按环节路由）。
2. **检索**：数据 → 国知局批量数据 → 导入 CNIPA 日包；或配 EPO OPS；或手动粘贴公开号。
3. **发信 / 收信**：密码箱页填 SMTP / IMAP（授权码存密码箱）。
4. **数据**：每台机器独立 `~/.dsh/patent-agent/patent_agent.db`，不随仓库分发。

### 许可证

**PolyForm Noncommercial License 1.0.0** —— 允许个人学习与非商业使用，**禁止商业使用**。
商用需单独取得授权。完整条款见 [LICENSE](LICENSE)。

### 配置

1. **模型**：默认跟随 DSH 当前模型，**不需要单独配 Key**。
   想让某个环节走别的模型（或私有端点）时，再去 设置 → 专利智能体 填 OpenAI 兼容 API（Base URL / Key / 模型名），
   可对每个环节单独覆盖模型与 `max_tokens`；配了自定义接口就优先用它。
2. **检索**：数据 → 国知局批量数据 → 导入 CNIPA 日包，Agent 即可本地检索；
   或配 EPO OPS（免费注册）走在线检索；也可以手动粘贴公开号清单。
3. **发信（SMTP）**：密码箱页 → 填 SMTP 与授权码（存密码箱）。
4. **收信（IMAP）**：密码箱页 → 填服务器 / 端口 / 账号 / 授权码 → 保存后自动启动 IDLE 监听；QQ 邮箱与 SMTP 共用同一授权码。

---

## 界面

| 视图 | 用途 |
| --- | --- |
| **Agent** | 主流程：状态轨道 → 对话气泡 → 当前环节卡 → 底部输入条 |
| **案件台账** | 七页：对话 / 概览 / 素材 / 产物 / Gate / 溯源 / 交接包 |
| **来信** | 只显示与案件相关的来信（线程 / 白名单），展开正文、按案件解析、实时状态徽章 |
| **Ambient** | 授权目录扫描 → 候选创新点 → 立项或标记没价值；案件盲区 |
| **密码箱** | 模型 API / SMTP / IMAP / 凭据；界面只显示掩码，访问留痕 |
| **案件看板** | 状态分布、签署情况 |
| **内核** | 8 状态 + 6 Gate 自检 |
| **使用教程** | 帮助分组：「1 分钟上手」三步，见下文 |
| **联系我** | 帮助分组：作者介绍与反馈入口，见下文 |

### 帮助：使用教程与联系我

左栏「系统」下方有一个「帮助」分组，里面两项：

- **使用教程**：「1 分钟上手」。用三步讲清怎么用：① 说一句想法 → ② 在卡片上勾选、确认 → ③ 你签字，它才往下走。每一步配一张界面小图。「用示例试一次」会把示例句填进「新想法」，**不会自动发送**；「我有想法，直接开始」打开空白的「新想法」。六个阶段的完整流程默认折叠。打开帮助页不会改变当前案件的进度。
- **联系我**：作者 **BJwang01** 的介绍，以及反馈入口。按来意分三类：**报告异常** / **提个建议** / **聊聊用法**，选中后反馈框自动换成对应模板。「一键生成诊断信息」附上插件版本、当前页面（只到案件编号）和阶段、报错摘要、运行环境，**不含案件正文、密码、邮箱授权码**，发送前可以删改。点「复制反馈内容」复制后发给作者。

两个顺手的入口：

- **首次打开**：左栏出现一张小卡片「第一次用？1 分钟看懂怎么用」，点「看教程」或「知道了」后不再出现。
- **出错时**：报错横幅右侧有「反馈这个问题」，点了跳到「联系我」，并预选「报告异常」、带上这条报错摘要。

---

## 在对话里直接用

30 个领域工具注册为 DSH 工具（前缀 `patent_`），可直接说：

- 「列出所有案件」→ `patent_idea list`
- 「#1 现在什么状态」→ `patent_get_case_state`
- 「给 #1 拆特征树」→ `patent_build_feature_tree`
- 「把这段实验记录加进 #1」→ `patent_add_fragment`

案件级工具都接受 `case_id`：只有一个案件时可省略，多个案件必须指定（否则报错并列出清单，不让模型猜）。

---

## 数据与配置

| 内容 | 位置 |
| --- | --- |
| 案件数据库 | `~/.dsh/patent-agent/patent_agent.db`（`PATENT_AGENT_DB_PATH` 可覆盖） |
| 模型 API 与每环节配置 | `~/.dsh/patent-agent/config.json` |
| 扫描目录清单 | 同目录 `scan_roots.json` |
| 交接草稿 | 同目录 `outbox/*.eml` |
| 路由异常日志 | 同目录 `error.log`（含前端上报的 console 错误） |
| 回归样本 | `docs/samples/lawyer-opinion.pdf`（自造）+ 生成脚本 |

---

## 测试

```bash
# 推荐：仓库根一键跑确定性套件（不需要 DSH，不调用付费模型）
npm test

# 评测脚手架（脱敏 / 锚定 / OA 依据 / 期限）
npm run test:eval

# 也可以逐个跑
for f in .tools/*-test.mjs; do node "$f"; done
node .tools/harness-native.mjs     # 进程内 HTTP 面（若文件存在）
node .tools/snapshot.mjs           # 真实组件快照 → docs/snapshot.png
```

套件与断言数量以 **GitHub Actions「tests」工作流实际跑过的列表** 与 `npm test` 输出为准；不要手抄过时数字。
`bulk-test` 需要官方国知局日包 zip，默认不进 CI；`agents-test` / `orchestrator-test` 需要真实模型 Key，也不进 CI。

| 套件 | 覆盖 |
| --- | --- |
| `harness-native` | 进程内 HTTP 面、路由、Gate 409、错误日志 |
| `bulk-test` | 真实 TXTS 样本（商业 schema V2.2.1）+ 嵌套 zip + 分卷 + ZIP64 + 0 篇入库必须报错（28 项） |
| `ui-render-test` | 组件级渲染（真实响应 fixture），59 项 |
| `lawyer-pdf-test` | 自造律师意见 PDF：一个字都不能丢（17 项） |
| `pdf-read-test` / `ttf-cmap-test` / `cff-cmap-test` | PDF 文本层 + 字体程序反查（28 + 10 + 17 项） |
| `docx-read-test` | docx 附件解析（21 项） |
| `imap-idle-test` | 推送解析、退避曲线、降级判定（18 项） |
| `memory-test` | 跨天记忆组装（9 项） |
| `console-capture-test` | 浏览器报错自动落盘（8 项） |
| `mail-triage-test` | 发信线程种子、白名单（公共域名不加域）、未命中不落库（19 项） |
| `title-test` | 案件标题模型概括、确定性兜底、超时兜底、原话保留（22 项） |
| `fr-ids-test` | 素材编号全局唯一、跨案引用被拒、旧编号迁移与幂等（12 项） |
| `agents-replay-test` | 模型路径回放：引用过滤、无引用丢弃、OA 位置校验、非法 JSON 重试、宿主通道回落（21 项，不联网） |
| `shape-test` | 模型输出形状归一（字符串/对象/数组互串、枚举回退）（15 项） |

测试策略见 [docs/TESTING.md](docs/TESTING.md)。

---

## 已知边界

- 不提供法律意见；所有法律判断标注「待 IPR/代理人确认」。
- 未接入商用专利库：只生成检索计划与特征映射模板，公开号必须由人填写。
- 批量数据导入：支持国知局商业 schema V2.2.x（`business:PatentDocumentAndRelated`）与 ST.36 风格；
  外层包里的 `DATA/*.zip` 自动递归（≤4 层）；**分卷包 `.z01`～`.zN` + `.zip` 自动按全局偏移合并读取**
  （整包不进内存，12 GB 一天数据可读）；缺卷会指出缺哪一卷；**0 篇入库会报错而不是静默成功**。
  检索为 LIKE 组合，百万级前需换 FTS5。
- PDF 只读**文本层**：扫描件、加密 PDF 明确报错；CID-keyed CFF 无 ToUnicode 时无法还原（不猜）。
- 核心撰写走外部模型，调用前脱敏但不承诺彻底匿名；涉密请用私有化端点。
- 邮箱用的是你自己的账号，但**默认不扫收件箱**：只读「回复了我们发信线程」或「来自白名单」的邮件，
  未命中的不读正文、不入库。取信 `BODY.PEEK` 不标记已读；正文只在点「解析为意见」时取那一封。
  仍建议为专利工作**单独注册一个邮箱**——账号隔离比任何承诺都硬。
- 密码箱防的是「误传」而不是「恶意」：凭据文件 0600 明文，只挡其他 OS 用户。
- **面板布局仍有一层历史补丁债**：输入条位置与卡片节奏未达设计稿，见 [docs/LAYOUT-DEBT.md](docs/LAYOUT-DEBT.md)。

---

## 文档

| 文档 | 内容 |
| --- | --- |
| [PROMPTS.md](plugin/docs/PROMPTS.md) | 编排器与能力的提示词（逐字与源码一致） |
| [PROVENANCE.md](plugin/docs/PROVENANCE.md) | 溯源契约 |
| [DETAIL.md](plugin/docs/DETAIL.md) | 实现细节 |
| [TESTING.md](docs/TESTING.md) | 四层测试分工 |
| [UI-DESIGN-RULES.md](docs/UI-DESIGN-RULES.md) | 排版契约（8pt 网格 / 字号 / 圆角） |
| [TYPOGRAPHY-RULES.md](docs/TYPOGRAPHY-RULES.md) | 技术交底书排版规则（宋体小四 / 21pt 行距 / A4 页边距，附依据） |
| [PDF-EXTRACTION.md](docs/PDF-EXTRACTION.md) | PDF 能力与限制、真实样本结果 |
| [MEMORY-AND-MAIL.md](docs/MEMORY-AND-MAIL.md) | 记忆分层、IMAP IDLE 与轮询对比 |
| [LAYOUT-DEBT.md](docs/LAYOUT-DEBT.md) | 布局债务与清理方案 |
| [RELEASING.md](docs/RELEASING.md) | npm / tarball 发布清单 |

---

## 版本历史

| 版本 | 日期 | 说明 | 链接 |
| --- | --- | --- | --- |
| **v0.13.2** | 2026-12-10 | 修复密码箱页面无法滚动（内容被 .pa-main 的 overflow:hidden 裁掉） | [发布说明](docs/releases/v0.13.2.md) |
| **v0.13.1** | 2026-12-10 | 许可证改为 PolyForm Noncommercial（禁止商用）、安装改为直接 git 安装、开发/发布仓分工与同步脚本 | [发布说明](docs/releases/v0.13.1.md) |
| **v0.13.0** | 2026-12-07 | 包更名为 patent-bot-dsh、补齐 npm 元数据与 LICENSE、安装文档分三渠道、新增发布清单 | [发布说明](docs/releases/v0.13.0.md) |
| **v0.12.5** | 2026-12-06 | 删光案件后回收案件编号（新建从 #1 开始，不再继承 #46）；仅全删时回收，避免复用旧编号 | [发布说明](docs/releases/v0.12.5.md) |
| **v0.12.4** | 2026-12-06 | 检索报告随交接包发出（检索报告-vN.docx）+ 插件内可读视图（结论/矩阵/风险/检索式）+ 单独导出 Word | [发布说明](docs/releases/v0.12.4.md) |
| **v0.12.3** | 2026-12-06 | 交接包组件状态实时刷新（生成报告后立刻变绿、发送时复核）、常驻「更新交接包」、允许勾选“暂不写重点问题” | [发布说明](docs/releases/v0.12.3.md) |
| **v0.12.2** | 2026-12-06 | 检索报告用上权利要求节选：search_hits 增 claims 列（自动迁移）、本地检索与手动导入都带出权要、证据校验同时认摘要与权要 | [发布说明](docs/releases/v0.12.2.md) |
| **v0.12.1** | 2026-12-06 | client.js 分片与组装：源码进 `plugin/client/parts/`，assemble 拼回单文件入口；样式按原注入顺序保留全部 `@media`；行为不变，构建号 BP b151 | [发布说明](docs/releases/v0.12.1.md) |
| **v0.12.0** | 2026-12-06 | 评审修复合集：脱敏选项 B、OA 发文日与期限、宿主模型就绪判断、台账与对话错误可见、根目录确定性测试；顶栏图标移到「申请人项目」左侧 | [发布说明](docs/releases/v0.12.0.md) |
| **v0.11.1** | 2026-12-06 | 修复国知局分卷包（.z01～.zN + .zip）导入：中央目录与条目偏移按卷换算，真实 12 卷 12.6 GB 验证通过 | [发布说明](docs/releases/v0.11.1.md) |
| **v0.11.0** | 2026-12-05 | 模型接入重做（跟随 DSH 模型、结构化输出、推理模型重试）、操作链路定稿（问题卡→九点→交底书→确认连推两级）、检索进链路（评估预检索 + 一键报告）、素材编号全局唯一 | [发布说明](docs/releases/v0.11.0.md) |
| **v0.10.1** | 2026-12-03 | 批量数据可用性修复（ZIP64、分卷/截断报错、目录只导 zip、XML 目录导入、导入篇数上限）、头像放大与思考跳舞动画 | [发布说明](docs/releases/v0.10.1.md) |
| **v0.10.0** | 2026-12-02 | 本地专利库（国知局批量 TXTS 导入 + 检索 + 加入案件）、对话流内联思考、交底书排版规则落地、三套配色、滚动与 cancelRun 修复 | [发布说明](docs/releases/v0.10.0.md) |
| **v0.9.0** | 2026-12-01 | 先出草稿再确认开工、交接包 5/5 可凑齐（3 问题+附图上传/豁免）、编排取消、案件归档、输入框与卡片重做、新形象 | [发布说明](docs/releases/v0.9.0.md) |
| **v0.8.0** | 2026-11-30 | 右卡重做：回复卡、编排进度与取消、输入框重做、案件归档、760 内容栏对齐 | [发布说明](docs/releases/v0.8.0.md) |
| **v0.7.0** | 2026-11-29 | 律师回信附件（docx/PDF）、IMAP IDLE 秒级提醒、来信列表页、字体程序反查 | [发布说明](docs/releases/v0.7.0.md) |
| **v0.6.0** | 2026-11-28 | Agent 优先交互：状态轨道、跨天记忆、文档卡、发送确认、IMAP 来信提醒、台账化导航 | [发布说明](docs/releases/v0.6.0.md) |
| **v0.4.0** | 2026-11-27 | 立案评估合并九点候选、九点直通建树、交底书不写权利要求、EPO 适配器 | [发布说明](docs/releases/v0.4.0.md) |
| **v0.3.0** | 2026-11-22 | 从想法到答复：检索导入、九步交底书、意见回流、版本对比、答复意见书 | [发布说明](docs/releases/v0.3.0.md) |
| **v0.2.0** | 2026-11-21 | 对话式工作台、案件会话、密码箱、原地处理修改意见 | [发布说明](docs/releases/v0.2.0.md) |
| **v0.1.0** | 2026-11-21 | 首个可用版本：单进程内核、特征树锚定溯源、五视图界面 | [发布说明](docs/releases/v0.1.0.md) |

发布说明在 [`docs/releases/`](docs/releases/)，固定使用「新增 / 修改 / 修复 / 已知问题」四段。

```bash
# 发版
git add -A && git commit -m "release: vX.Y.Z" && git push
git tag -a vX.Y.Z -m "vX.Y.Z · <一句话>" && git push origin vX.Y.Z
gh release create vX.Y.Z --title "vX.Y.Z · <标题>" --notes-file docs/releases/vX.Y.Z.md
```

---

## License

采用 [PolyForm Noncommercial License 1.0.0](LICENSE) 授权，**禁止商业使用**。Copyright 2026 BJwang01。

| | |
| --- | --- |
| ✅ 允许 | 使用、修改、再分发；商业与非商业均可（须保留版权、许可与 NOTICE） |
| ⚠️ 注意 | 商标与托管服务不随本许可自动授权；本软件按「原样」提供，无保证 |
| 🧾 产品边界 | **不代申、不保证授权**；Gate 关键节点须人工确认 |

> 本仓库内容不构成法律意见；申请与答复请咨询专业代理人或律师。
