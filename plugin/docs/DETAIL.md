# 专利智能体（单进程：DSH 插件 = 外壳 + 内核）

**一套系统，一个进程。** 数据、状态机、Gate、Agent、编排、交接包全部在插件内部，通过 Node 内置 `node:sqlite` 落盘。Python 内核已不再参与运行时。

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 数据/状态机 | `lib/db.js` | SQLite（14 张表）、8 状态机、5 个人工 Gate（未过返回 409）、版本化产物、`FR-xxxx` 素材与溯源、审计 |
| 能力层 | `lib/agents.js` | 6 个能力（capture / draft_tree / search / draft / review / prosecute）、脱敏、引用校验、**每环节独立模型路由** |
| 溯源审计 | `lib/review.js` | **V1.3 特征树锚定溯源**：树节点绑定 `anchor_ref`(ref_id+quote+offset) 与 `anchor_state`(GROUNDED/INFERRED/MISSING)，反查写进哪一权项，输出 `gap_register`；权利要求不自证、33 条超范围预检、代理人澄清升级 |
| 防守捕获 | `lib/ambient.js` | 只扫显式授权目录、指纹去重、5 类变更信号、每周 ≤5 条、误报 >30% 静音、盲区发现 |
| 查重 | `lib/vectorstore.js` | 纯 JS TF-IDF + 中文 bigram + 余弦相似度，零依赖、不出本机、标注集不足只作候选 |
| 交接 | `lib/handoff.js` | 5 组件校验、版本锁定、机构路由、`.eml` 草稿、3 工作日催办 |
| 编排层 | `lib/orchestrator.js` | **22 个工具**（13 领域 + 3 溯源 + 6 防守）、function-calling 循环（≤8 轮）、SSE 事件、落地判定 |
| 密码箱 | `lib/vault.js` | 别名/用途/审计 + 值存 DSH 凭据服务 + 输出净化；模型只能按别名取用，看不到值 |
| 配置 | `lib/store.js` | 模型 API 列表 + 每环节覆盖配置（迁移后只存 `apiKeyRef`） |
| HTTP/工具 | `index.js` | 前缀路由 `/api/patent-agent/*`、`patent_idea` 工具 |

提示词清单（编排/能力/复核，逐字与源码一致）：`docs/PROMPTS.md`。

契约对齐说明：`docs/PROVENANCE.md`（与仓库 V1.3.0 同契约的替换记录与复核命令）。

架构图：`docs/architecture.svg` / `docs/architecture.png`（生成脚本 `.tools/gen-arch.mjs`）。

数据文件：`~/.dsh/patent-agent/patent_agent.db`（`PATENT_AGENT_DB_PATH` 可覆盖），配置：同目录 `config.json`。

## 每环节独立模型路由

`config.json` 的 `stageModels`：`{ <环节>: {providerId, model, maxTokens, temperature} }`，未配置则继承当前 provider。

| 环节 | 默认 budget | 建议 |
| --- | --- | --- |
| capture / draft_tree / search | 2.6k / 4.2k / 2.6k | 结构化抽取，用便宜的非推理模型 |
| draft / review / prosecute | 6k / 5k / 6k | 长文法律文本，用强模型 |
| orchestrator | 3k | 中等即可 |

推理型模型会让 `max_tokens` 同时被思考和正文消耗；`agents.js` 会识别 `finish_reason=length` 并指数升额重试（上限 16k）。

## 界面

左侧导航 **专利智能体** 进入；**设置 → 专利智能体** 配置模型 API。

| 视图 | 内容 |
| --- | --- |
| **入口** | 一句话目标 + 快捷指令 + 能力标签；SSE 实时轨迹渲染成**时间线动画**（每个工具调用一个节点：执行中转圈、完成打勾、失败标红，附中文名与参数摘要）；完成给落地卡 |
| **工作台** | 左列案件列表；右侧七页：**对话**（历史气泡 + 实时轨迹 + 输入框）/ 概览 / 素材（FR 编号）/ 产物（Markdown 或 JSON）/ Gate（PASS·REJECT，未过推进 409）/ **溯源**（特征树锚定 + 缺口登记 + 模型复核缺口）/ 交接包（5 组件检查 + 组装） |
| **密码箱** | 主导航独立入口：快速添加（模型 API / SMTP 邮箱 / 专利库账号 / 其他）、掩码列表、替换、删除、一键迁移明文 Key、访问审计 |
| **收件箱** | 授权扫描目录 → 扫描一次 → 候选列表（立项 / 丢弃 / 没价值）；误报率 >30% 静音横幅；案件盲区清单 |
| **看板** | 内核案件的状态分布与统计 |
| **内核** | 连接状态、8 状态、5 Gate、进程日志位（原生模式无子进程） |

## 密码箱

值**不存本插件**：写进 DSH 的 `ctx.credentials`（`PATENT_AGENT_ENT_xxxxxxxx`），本插件只在 SQLite 存别名、类型、用途与访问审计。模型侧没有任何"读值"的工具，工具入参只带别名。

| 路由 | 作用 |
| --- | --- |
| `GET /vault` | 条目列表：`describe()` 掩码、是否配置、最后使用；**不含值** |
| `POST /vault` | 新建条目（label/kind/purpose/value） |
| `POST /vault/rotate` | 替换某条目的值 |
| `POST /vault/delete` | 删除条目并清除凭据 |
| `GET /vault/audit` | 访问审计：谁、何时、哪个条目、什么用途、结果 |
| `POST /vault/migrate` | 把 config.json 里的明文 API Key 迁进密码箱，配置只留 `apiKeyRef` |

**能保证**：密钥不进模型上下文、不进工具结果、不进日志、不进 config.json；界面只显示掩码；rotate 后下一次调用即生效；每次取用留痕。
**不能保证**：DSH 的凭据文件是 0600 明文，只挡其他 OS 用户、**不挡模型**——若 agent 手里有读文件或 shell 工具，被提示注入后仍可能主动读取。要真正的硬隔离，需要给涉密动作单独跑一个受限 agent（无文件/无 shell，仅一个出口）。

## 律师意见回流

代理人/律师的意见通常是一封邮件或一个带批注的 Word。两条入口：

| 入口 | 路由 | 说明 |
| --- | --- | --- |
| 粘贴文本 | `POST /cases/:id/feedback/ingest` | 邮件正文、聊天记录 |
| 上传 .docx | `POST /cases/:id/feedback/upload` | 前端 FileReader → base64；服务端零依赖解析 `word/document.xml` |

- 能力：`agents.ingestAttorneyFeedback` → `attorney_feedback` 产物（严重度 / 目标 / 要求 / **对方原话** / 影响权项）
- 决策复用 `revision_decisions`（A1/A2 编号），采纳/忽略留痕
- `POST /cases/:id/feedback/build` 生成修改任务文本（含代理人原话），填进对话输入框
- 界面：对话页「律师意见」卡片（粘贴 / 上传 / 采纳 / 忽略 / 用采纳的意见修改）

## 九点候选值（suggest_form）

把交底书九项（发明名称/技术领域/现有技术/缺点/问题/方案/优点/保护点/附图）变成"可勾选值"。

| 项 | 说明 |
| --- | --- |
| 提示词 | `lib/form-suggest.js` 的 `PROMPT`：固定 9 键顺序、每项 options 上限、title 恰好 3 个候选 |
| 输入 | tech_desc / 素材（FR-xxxx）/ 检索命中（公开号 + 原文摘要）/ fields_to_fill |
| 归一化 | 截断 60 字、去重、type 以本地规格为准、recommended 收敛为 1 |
| prior_art | 摘要必须是检索原文子串，否则丢弃（防"真号 + 编内容"） |
| 修复轮 | 结构问题回灌一次，只修问题不重写全篇 |
| 产物 | `form_suggestions`（meta 里带 issues / problems / repaired 供审计） |
| 落素材 | 界面「写入素材」→ 来源「九点表单」；「按九点生成」直接调 draft |

## 九点直通（fromNinePoints）

九点填完后**不做降级**：逐字段拆成素材 → 用模型照常建树 → 照常成文。

| 步 | 说明 |
| --- | --- |
| 拆素材 | 每个字段写一条素材，来源 `九点表单·<字段名>`（不是一条大文本） |
| 建树 | 复用 buildFeatureTree（模型），输入变成 9 条结构化素材 |
| 成文 | 复用 draftDisclosure，九步产物不变 |
| 标记 | 树的产物加 `tree_source: 'nine_points'`，与"模型自己拆的树"区分 |
| 锚点 | 树节点能指到具体字段（如"退避间隔 20–50 s" → `九点表单·保护点`） |

接口：`agent: 'from_nine'`，payload `{ fields: [{key,label,value}], only_fragments? }`。
`only_fragments: true` 只写素材不建树（界面的「写入素材」按钮）。

## EPO OPS 适配器

`lib/priorart-epo.js`：把「关键词 + IPC」变成 OPS 的 CQL，解析著录项/摘要/IPC 为归一化 hits。

| 项 | 说明 |
| --- | --- |
| 认证 | OAuth2 client credentials；token 缓存 20 分钟，401 时自动重置 |
| 查询 | 关键词两两分组（ti/ab）、IPC 前缀 cl、可选申请人 | 
| 解析 | 容错遍历 JSON；公开号不足 6 位数字的丢弃；日期 YYYYMMDD → YYYY-MM-DD |
| 存储 | Consumer Key 存 config.json（`sources.epoOps.key`），Secret 存密码箱（kind=api） |
| 路由 | `GET/POST /search/source`、`POST /search/run` |
| 工具 | `patent_run_search`（按检索计划关键词召回，结果直接入库） |
| 兜底 | 未配置时按钮禁用，仍可用手动导入 |

> EPO 免费额度有限（按带宽/次数），检索会自动限制 Range 到 limit 条。

## 检索（适配层 + 导入）

本系统**不直连专利库**。检索由人在国知局检索系统 / EPO 上执行，再把结果导入：

| 通道 | 说明 |
| --- | --- |
| `manual`（现在可用） | 粘贴 CSV/TSV、`公开号 | 标题 | 日期 | 申请人` 或纯公开号清单 |
| API 源（预留） | `priorart.registerSource(name, { search })`，接入 EPO OPS / CNIPR / 智慧芽时只加一个适配器 |

- 解析：中英文表头自动识别；无合规公开号的行直接跳过（**不编造对比文件**）
- 存储：`search_hits` 表，按 `(case_id, doc_id)` 去重，重复导入只更新内容
- 报告：`research_report` 产物——特征 × 文件矩阵（公开/部分公开/未公开 + 摘要原句）、风险提示、结论、补充检索式
- 硬约束：矩阵里只允许出现已导入的公开号；摘要没写就判"未公开"，不推测
- 路由：`GET /search/sources`、`GET /search/hits`、`POST /search/import`、`POST /search/report`
- 界面：产物页「检索结果」卡片（导入框 + 生成报告）

> 国知局没有面向公众的检索 API；官方数据通道是「数据资源公共服务系统」的申请制。商用 API（CNIPR / 智慧芽 / incoPat）可后续接入。

## 立案评估与确认门

用户可能只给一句话，先评估再开工：

| 项 | 位置 |
| --- | --- |
| 能力 | `agents.assessIdea(caseId, raw_text)` → `idea_assessment`（verdict / 一句话判断 / 缺失材料 / 建议方向 / 追问 / 风险） |
| 工具 | `patent_assess_idea`（只凭一句话就能跑，不要求素材池） |
| 确认门 | 新增 Gate `IDEA_CONFIRM`（立项确认）；界面按钮「确认立项，开始工作」 |
| 硬约束 | `build_feature_tree` / `plan_search` / `draft_disclosure` 在**存在评估但未确认**时直接拒绝，并告诉用户去点确认 |
| 提示 | `dsh-agent` 在案件没有评估时，给用户消息追加一句「先调用 patent_assess_idea 再进入检索与撰写」 |

## 编排计划（界面流水线）

Agent 开工前先调用 `patent_plan_steps` 写下本轮计划（3-6 步，每步列出将调用的工具名）：

| 项 | 实现 |
| --- | --- |
| 数据结构 | `missing_materials: [{text, options[]}]` —— 每条缺失材料带 2-4 个可直接勾选的具体取值，界面渲染为「推荐」选项 + 自定义输入 |
| 工具 | `plan_steps` → 存 `plan` 产物（steps: [{title, tools[]}], note），版本化 |
| 路由 | `GET /cases/:id/plan` |
| 提示 | `dsh-agent` 在案件还没有 plan 时，目标后追加「先调用 patent_plan_steps」 |
| 界面 | 流水线改用计划渲染：每步一个工位；某步列出的工具已有结果即打勾；机器人跳到第一个未完成步 |
| 兜底 | 没有计划时退回固定六阶段（解析 / 规划 / 读取 / 执行 / 校验 / 落地） |

## 修改意见（待办，不是改稿）

Agent 审完案件后产出**结构化修改意见**（`revision_plan`），每条带严重度 / 目标 / 建议 / 依据；人逐条决定：

| 决定 | 含义 |
| --- | --- |
| `ADOPTED` | 采纳：会被拼成一条指令交给 Agent 执行 |
| `SELF` | 我来改：保留在清单里，用户自己在对话里说 |
| `IGNORED` | 忽略：不执行，但留痕 |

表：`revision_decisions`（case_id + item_id 唯一）。路由：`GET /cases/:id/revisions`、`POST /revisions/decide`、`POST /revisions/build`（返回指令文本，由前端填入对话输入框）。

界面在「对话」页顶部：卡片列表 + 三个决定按钮 + 「把采纳的交给 Agent」。采纳后不是弹窗表单，而是**生成一条结构化指令填进输入框**——用户确认后走同一会话，Agent 有上下文可接着改。

## 期限提醒

| 项 | 实现 |
| --- | --- |
| 表 | `deadlines(case_id, kind, label, due_date, note, source, completed_at)`；类型：OA 答复 / 提交 / 优先权 / 代理所回复 |
| 计算 | `daysLeft()` 返回剩余天数（负数=已过期）；`upcomingDeadlines(30)` 只取窗口内未完成项 |
| 自动 | `analyze_oa` 后按 **4 个月估算**自动建 OA 答复期限，note 明确「请以通知书/代理所确认的实际期限为准」 |
| 路由 | `GET/POST /cases/:id/deadlines`、`POST /cases/:id/deadlines/complete` |
| 界面 | 概览页「期限」卡片：≤14 天红、≤30 天橙，可标记完成 |

## 版本对比与答复意见书

| 能力 | 实现 | 说明 |
| --- | --- | --- |
| 版本对比 | `lib/diff.js` | 产物摊平成「章节→行」→ 行级 LCS diff；只列增删，不解释语义 |
| 答复意见书 | `agents.draftResponse` | 基于 `oa_report` 生成修改对照表（claim/原文/改为/依据）+ 意见陈述 + 风险点；要求修改依据可追溯，写不清就进 risks |

- 路由：`GET /artifacts/versions?kind=`、`GET /artifacts/diff?kind=&from=&to=`、`POST /response/draft`、`GET /response`
- 守门：没有 `oa_report` 时拒绝生成答复；答复草稿每次生成都递增版本（便于对比）
- 界面：产物页「版本对比」卡片（绿/红行）、对话页「答复意见书」卡片

## 语体审计与数字申报

| 能力 | 实现 | 说明 |
| --- | --- | --- |
| 离线语体审计 | `lib/style.js` | 禁用词 / 行话（≥3 处才提示）/ 空泛形容密度 / 占位符密度 / 缺点具体度 / 条目长度交错；**纯规则、零调用**，结果并入 `self_check`（`from: 'rule'`） |
| 数字申报 | `agents.annotateInferences` | 数值三类来源：研发给的 / 同类常见（库内常见）/ 领域推断（标 `※n` + `inferences` 依据）；模型漏标时**按"输入里没有"自动补标**并注明；编号取「最大编号+1」防撞号 |

## 九步章节

`draft_disclosure` 输出九步结构（title / drawbacks / problems / steps / benefits / keypoints / figures + claims），
docx 按成品章节排：一 技术领域、二 背景技术与现有技术（两子节）、三 技术问题、四 技术方案、五 优点、六 关键点、七 附图、附：权利要求建议稿。

## 导出 Word（.docx）

`lib/docx.js` 零依赖生成：STORE 模式 zip + WordprocessingML（标题/章节/段落/编号），无 styles.xml、无图片。

| 用途 | 位置 |
| --- | --- |
| 交接包附件 | `handoff.send` 附「技术交底书-vN.docx」 |
| 手动下载 | `GET /kernel/api/cases/:id/export/disclosure.docx`（产物页「导出交底书 Word」） |

已验证：.NET `ZipFile` 能打开并逐条读取；`python-docx` 能解析出全部段落。

## 发信（SMTP）

| 组件 | 说明 |
| --- | --- |
| `lib/smtp.js` | 零依赖客户端：EHLO / AUTH LOGIN / MAIL / RCPT / DATA / QUIT；465 隐式 TLS 或 587 STARTTLS；MIME multipart + 附件（RFC2047 中文文件名）；行首点转义 |
| `mail_accounts` 表 | 单账户：服务器 / 端口 / SSL / 账号 / 默认收件人 / 抄送 / 密码箱条目 id |
| 密码箱 | 只存授权码（kind=mail），界面掩码，发送时按条目解析 |
| `handoff.send` | 真投递：附件为「技术交底书」+「专利概览说明」；成功后锁定版本并记 `agent_runs`；失败返回 FAILED 并保留账户配置 |

路由：`GET/POST /mail/account`、`POST /mail/test`（只登录不发信）、`POST /mail/send-test`。

> QQ 邮箱：`smtp.qq.com` + 465 SSL，密码填 16 位**授权码**（不是登录密码）。

## 对话与转录

每个案件绑定一个 DSH agent 会话（`case_sessions`），并保留一份**产品自有**的对话转录（`case_messages`）：

| 表 | 作用 |
| --- | --- |
| `case_sessions` | 案件 → agent 会话 id；重开案件即 `agents.resume()`，会话失效自动回退新建 |
| `case_messages` | 用户目标 / 助手回复 / 错误，按时间排列；可导出、随案件归档 |

路由：`GET /kernel/api/cases/:id/messages` 读取，`DELETE` 清空。界面在工作台「对话」页：气泡历史 + 实时工具轨迹 + Enter 发送。

> 为什么转录存两份：DSH 的会话日志是 agent 的运行时日志（可压缩、可 fork），而对话转录是**产品数据**（要能导出、随案件归档）。职责不同，不是重复实现。

## 编排：内嵌 agent（默认）

`config.json` 的 `orchestrator` 控制走哪条路：

| 值 | 行为 |
| --- | --- |
| `native` | 插件自己的循环（`lib/orchestrator.js`）：自带 SSE、每环节模型、审计 |
| `dsh`（默认） | 交给 DSH：`agents.create()` 建 agent、`sessionController.prompt()` 驱动、`observeEvent()` 读轨迹 |

切换接口：`POST /orchestrator {mode}`；`GET /state` 返回 `orchestrator` 与 `dshAgentAvailable`。
实验入口：`POST /kernel/api/orchestrate/dsh`（SSE，与 `/orchestrate/stream` 事件格式一致）。

迁移后的取舍：

- **得到**：DSH 的循环、工具结果裁剪、上下文压缩、会话持久化；agent 轨迹在 DSH 里也能看到
- **失去**：插件自己的 `config.json` 模型路由——`agentOptions` 指的是 DSH 的 provider 注册表
- **工具作用域**：21 个工具注册在该 agent 的 `agentCtx` 上，agent 销毁即移除（`practices` 第 19 条）
- **工具收紧（阶段 4）**：对该 agent 调 `tools.restrict({ deny })`，把全局工具里除 `patent_*` 与 `ask_user_question` 之外的全部禁掉——没有 shell、没有文件读写、没有网络。作用域内注册的工具不受限制影响，所以领域工具照常可用。这是密码箱「模型读不到」的**结构性**保证，而不是靠提示词自律。
- **已验证**（2026-11-21，运行时实测）：agent 创建成功，模型自动解析为 `deepseek-account/deepseek-flash`，自主调用 `patent_*` 工具，`turn_end completed`，面板 SSE 收到完整轨迹
- 面板的 `/orchestrate/stream` 在 `dsh` 模式下直接走这条链路；`native` 作为回退保留

## 已验证（全部为零依赖的 Node 测试）

| 测试 | 覆盖 | 结果 |
| --- | --- | --- |
| `db-test.mjs` | 状态机 / Gate 409 / 产物版本 / FR 编号 / 溯源 / 审计 | 22/22，与 Python 实现逐项对照一致 |
| `agents-test.mjs` | 真实模型：capture → draft_tree → draft → search、脱敏、空素材拒绝、审计 | 16/16 |
| `orchestrator-test.mjs` | 真编排：工具链、SSE 事件、对抗「直接推进」被 409 挡住 | 13/14（唯一失败是测试预期写错） |
| `landing-test.mjs` | 落地判定（取本次最后产出的产物） | 7/7 |
| `handoff-test.mjs` | 5 组件、版本锁定、防发旧版、`.eml` 草稿、机构路由、催办 | 19/19 |
| `review-test.mjs` | claim 级溯源、权利要求不自证、33 条预检、澄清升级 | 18/18 |
| `review2-test.mjs` | 模型复核：无引文/编造引文不升级，可逐字验证才升级 | 9/9 |
| `ambient-test.mjs` | 授权目录、指纹去重、信号识别、静音、盲区、TF-IDF 召回、Recall@k | 21/21 |
| `harness-native.mjs` | 原生 HTTP 面：建案 / 详情 / 409 / Gate / 素材 / 引用 / 风险 / 交接 / 路由 / 对话消息 / 修改意见 / 404 / 工具 | 30/30 |
| `vault-test.mjs` | 密码箱：掩码、审计无值、输出净化、按别名解析、明文迁移、HTTP 面 | 31/31 |
| `tools-test.mjs` | DSH 工具注册：22 个定义、`patent_` 前缀、`case_id` 解析、Gate 错误路径 | 22/22 |
| `dsh-test.mjs` | DSH 编排：事件映射、模型选择、会话绑定（创建/复用/失效回退）、工具收紧、SSE 错误路径 | 33/33 |

## 与 Python 版的有意差异

1. **落地取最后产出的产物**（原版取第一个）：先做 Idea 卡再拆树时，落特征树而不是退回卡片页。
2. **Gate 决策值非法返回 400**（原版抛 `ValueError` 变成 500）。
3. **SMTP 投递已实现**（零依赖手写客户端，465 隐式 TLS / 587 STARTTLS）：账户配置存 `mail_accounts`，授权码存密码箱；缺任一项则退回 `.eml` 草稿并列出缺什么。
5. **新增缺口复核**（Python 版没有）：对 `MISSING` 的树节点做第二遍语义判定，**只有模型给出的引文能在真实素材中程序化定位时才升级为 GROUNDED**，否则缺口保持 OPEN——避免把缺口换成幻觉。
6. **契约与仓库 V1.3.0 对齐**：`review.js` 使用特征树锚定字段（`tree_anchors` / `anchor_ref` / `anchor_state` / `trace` / `gap_register`），旧版元素级字段已全部移除。
4. **未移植的工具有意不暴露**：Ambient 扫描、内部查重、代理稿溯源审计、催办查询不在工具 schema 里，模型不会假装调用。

## 已知边界

- 不提供法律意见；概率类结论由人判断。
- 未接入商用专利库：检索只出计划与映射模板，公开号由人填写。
- 核心撰写走外部模型，调用前脱敏但不承诺彻底匿名；涉密请改用私有化端点（每环节可单独配 provider）。
