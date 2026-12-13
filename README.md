# patent-bot-dsh

**一句话想法 → 交底书草稿 → 交接包发给代理律师 → 消化回信与 OA。**  
面向研发工程师的专利工作 Agent，形态是 **DeepSeek Harness（DSH）** 插件：单进程、单 SQLite 文件，关键节点必须你签字才往下走。

[![License](https://img.shields.io/badge/license-PolyForm--Noncommercial--1.0.0-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.13.2-informational.svg)](docs/releases/v0.13.2.md)

> **产品边界：** 本工具协助整理技术交底与流程材料，**不代为申请专利**，**不保证授权**。法律与撰写结论须由你或代理人自行确认。关键节点（Gate）未人工签署前，服务端会拒绝推进。

---

## 为什么值得打开这个仓库

写专利最难的往往不是「有没有想法」，而是：

- 想法清楚，却在 Word 里拼不成一份交底书
- 材料散、版本乱，发给代理所时对方还要再问一轮
- 律师回信、审查意见来了，改稿对照又要手工抠

这个插件把**案件**做成结构化数据（不是一段聊天记录）：状态机、人工 Gate、溯源锚点、交接包都落在本机一个 `patent_agent.db` 里。模型只负责它擅长的部分；**能不能往下走，由你签 Gate**。

适合：有点子的工程师 / 研究生 / 独立开发者，想先把交底与交接整理清楚，再交给代理人。  
不适合：指望「一键代申、保证授权」的人——这里故意不做。

![专利智能体当前界面](docs/current-plugin.png)

---

## 它实际走完哪条链路

```
说一句想法
  → 立案评估（值不值得做 / 缺什么）—— 评估后先停，等你回答
  → 勾选 3 个问题（带推荐值）
  → 九点候选（发明名称 / 技术领域 / 缺点 / 方案 …）
  → 交底书草稿（可逐章改、单章重写、导出 Word）
  → 你确认立项（一次签多个 Gate，连推阶段）
  → 交接包（组件就绪度 / 重点问题 / 检索报告 / 收件人）→ 发送
  → 进入已交代理所
  → 律师回信（IMAP）→ 附件解析 → 你逐条采纳
  → OA 答复（解读 → 修改对照 + 意见陈述）
```

每一步只展开**当前那张卡**，其余收成「已完成」。

| 你能直接看到的 | 背后约束（设计选择，不是口号） |
| --- | --- |
| Agent 主流程 + 案件台账 | 8 个案件状态；推进前检查人工 Gate（未签 → HTTP 409） |
| 交底书 / 特征树 / 检索报告 | 结论要能锚到真实素材 ID；锚不住的整条丢弃 |
| 交接包发送（SMTP） | 5 组件就绪度校验；可导出 `.eml` 兜底 |
| 来信列表（IMAP IDLE） | 只收「回了我们发信线程」或白名单；未命中不读正文、不入库 |
| 密码箱 | 凭据走 DSH 凭据服务；界面掩码、访问留痕 |


---

## 几条你可能会在意的设计

1. **模型不能签自己的字** — 6 个人工 Gate 是服务端硬约束，不是提示词里的礼貌请求。  
2. **引用即事实** — 每个结论绑定素材（`FR-<案件号>-<序号>`）；跨案编号无效。  
3. **权利要求不自证** — 溯源原文排除权利要求草案，避免「编出来的特征在 claims 里找到自己」。  
4. **本地优先** — 查重可走本机 TF-IDF；案件库在本机 SQLite，不随仓库分发。  
5. **默认跟随 DSH 模型** — **插件侧不另配 API Key**；只有你想按环节覆盖模型时，才在设置里填 OpenAI 兼容接口。

更细的契约见 [plugin/docs/PROVENANCE.md](plugin/docs/PROVENANCE.md) 与 [docs/MEMORY-AND-MAIL.md](docs/MEMORY-AND-MAIL.md)。

---

## 安装（DSH 插件，不是独立网站）

**要求：** 已安装 DSH 桌面版（适配 **0.2.x**）；Node **≥ 22**（Node 22 需 `--experimental-sqlite`，Node 24 已内置）。

包名 **`patent-bot-dsh`**，当前版本 **0.13.2**（以 `plugin/package.json` 为准）。

安装入口：侧栏 **插件 → 添加插件**。输入框接受三种输入：

| 输入 | 是否可用 | 说明 |
| --- | --- | --- |
| **GitHub 仓库地址** | ✅ 推荐 | 粘贴仓库地址即可，一步装好 |
| **本地目录路径** | ✅ 备用 | 网络连不上 GitHub 时，克隆/解压后指向仓库里的 `plugin` 目录 |
| npm 包名 | ❌ | 尚未发布到 npm |

### 方式 1：粘贴 GitHub 仓库地址（推荐）

1. 侧栏 **插件 → 添加插件**
2. 输入：

   ```
   https://github.com/BJwang01/patent-bot-dsh.git
   ```

3. 点 **安装**，按提示重启 DSH
4. 侧栏出现 **专利智能体** 即成功

> 安装前 DSH 会跑一次 `git ls-remote` 探测仓库，**默认 5 秒超时**。网络慢或需要代理时会报「连接 GitHub 超时」——换网络重试，或改用下面的本地目录方式。

### 方式 2：本地目录（网络连不上 GitHub 时）

1. 拿到仓库（任选其一）：
   - `git clone git@github.com:BJwang01/patent-bot-dsh.git`
   - GitHub 页面 **Code → Download ZIP**，解压
2. 侧栏 **插件 → 添加插件**，粘贴仓库里的 `plugin` 子目录：

   ```
   D:\patent-bot-dsh\plugin          ← Windows 示例
   /Users/you/patent-bot-dsh/plugin  ← macOS 示例
   ```

3. 点 **安装** → 重启 DSH

> 仓库根目录也是合法的组合包入口；但填 `plugin` 子目录最稳（见下方「仓库结构」）。DSH 采用链接安装，之后 `git pull` 更新、重启即可。

### 仓库结构（为什么根目录也能装）

```
patent-bot-dsh/          ← 根 package.json 声明 dsh.bundle（入口转发）
├── cordis.patch.yml     ← 插入一行 patent-agent，name 指向包根 exports["."]
├── locale/              ← 组合包的展示名称与说明
└── plugin/              ← 插件实体：index.js / client.js / lib / 测试资源
```

### 开发者：命令行等价操作

```
plugin_manager install_bundle
  → target: <仓库路径>/plugin
```

或钉死提交的 git 形式：

```
plugin_manager install_bundle
  → target: git+https://github.com/BJwang01/patent-bot-dsh.git#<commit>&path:/plugin
```

### 常见报错

| 报错 | 原因 | 处理 |
| --- | --- | --- |
| 「连接 GitHub 超时，请尝试其他安装来源」 | 安装前的 `git ls-remote` 探测超时（默认 5 秒） | 换网络重试，或改用本地目录 |
| 「不是组合包 / not a bundle」 | 路径指向的不是包根（例如填了 `docs/`） | 填仓库根或 `plugin/` |
| 「incompatible-version」 | DSH 版本不在 `0.2.x` 范围 | 升级/降级 DSH，或临时加版本豁免 |

### 装完先做这几步

1. **模型**：默认跟随 DSH 当前模型，不必另配 Key。  
2. **检索（可选）**：数据页导入国知局批量日包，或配 EPO OPS，或手动粘贴公开号。  
3. **发信 / 收信（可选）**：密码箱填 SMTP / IMAP 授权码。建议专利工作单独邮箱。  
4. **数据位置**：`~/.dsh/patent-agent/patent_agent.db`（可用环境变量 `PATENT_AGENT_DB_PATH` 覆盖）。

---
## 在对话里直接用

领域工具注册为 DSH 工具（`patent_*` 前缀），例如：

- 「列出所有案件」
- 「#1 现在什么状态」
- 「给 #1 拆特征树」
- 「把这段实验记录加进 #1」

多案件时必须指定 `case_id`，避免模型瞎猜。

界面里还有：**使用教程**（「1 分钟上手」）和 **联系我**（作者 **BJwang01**；反馈可附诊断信息，不含案件正文与授权码）。仓库公开后，也可以直接开 [GitHub Issues](https://github.com/BJwang01/patent-bot-dsh/issues)。


---

## 已知边界

- 不提供法律意见；法律判断标「待代理人确认」。  
- 未接入商用专利库全文；公开号与对比文件需人把关。  
- PDF 只读文本层；扫描件 / 加密 PDF 会明确报错。  
- 模型调用前会脱敏，**不承诺彻底匿名**；涉密请用私有端点。  
- 邮箱是你自己的账号：默认不扫整箱，只读线程命中或白名单来信。  
- 许可证是 **PolyForm Noncommercial 1.0.0**：**禁止商业使用**；商用需单独授权。  

---

## 开发者：测试与文档

```bash
npm test          # 确定性套件（不需要 DSH，不调用付费模型）
npm run test:eval # 评测脚手架
```

套件列表与断言数以 CI 与 `npm test` 输出为准，不要手抄过时数字。策略见 [docs/TESTING.md](docs/TESTING.md)。

| 想深入… | 去读 |
| --- | --- |
| 提示词（与源码一致） | [plugin/docs/PROMPTS.md](plugin/docs/PROMPTS.md) |
| 溯源契约 | [plugin/docs/PROVENANCE.md](plugin/docs/PROVENANCE.md) |
| 实现细节 | [plugin/docs/DETAIL.md](plugin/docs/DETAIL.md) |
| 记忆与邮件 | [docs/MEMORY-AND-MAIL.md](docs/MEMORY-AND-MAIL.md) |
| PDF 能力与限制 | [docs/PDF-EXTRACTION.md](docs/PDF-EXTRACTION.md) |
| 发版说明目录 | [docs/releases/](docs/releases/) |

近期版本： [v0.13.2](docs/releases/v0.13.2.md) · [v0.13.1](docs/releases/v0.13.1.md) · [v0.13.0](docs/releases/v0.13.0.md)

---

## 贡献与 Pull Request

- **先开 issue 说明来意**，再提 PR；没讨论过的改动可能不被合并。
- `main` 已开启分支保护：**任何 PR 都必须通过 CI（`确定性测试（不调用模型）`）才能合并**，同时禁止 force push、禁止删除分支。
- CI 只跑确定性测试，不调用付费模型；来自 fork 的 PR 不会拿到本仓库的 secrets。
- 建议用 **Squash and merge**，保持 `main` 的线性历史。
- 不要在代码、测试或示例数据里放真实客户信息、密钥、授权码。
- 提交即表示同意按本仓库的 [PolyForm Noncommercial 1.0.0](LICENSE) 授权。

---

## License

[PolyForm Noncommercial License 1.0.0](LICENSE)。Copyright 2026 BJwang01。

| | |
| --- | --- |
| 允许 | 个人学习与非商业使用；可修改与再分发（须保留版权与许可声明） |
| 禁止 | **商业使用**（商用需单独取得授权） |
| 产品边界 | **不代申、不保证授权**；Gate 须人工确认 |

本仓库内容不构成法律意见。申请与答复请咨询专业代理人或律师。
