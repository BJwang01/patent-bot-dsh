# 发布与安装（patent-bot-dsh）

- **发布仓**：`BJwang01/patent-bot-dsh`（本仓库，公开后即为安装源）
- **开发仓**：`BJwang01/patent-agent-harness`（私有，日常开发在这里）
- 包目录：`plugin/` ｜ 许可证：**PolyForm Noncommercial 1.0.0**（禁止商业使用）

## 发布流程（不用 npm）

1. 在开发仓把改动同步到本仓库（按下方"同步范围"）。
2. 跑检查：

   ```bash
   node .tools/assemble-client.mjs --check
   node .tools/run-deterministic.mjs
   ```

3. 改版本号：`plugin/package.json` 的 `version`（例如 0.13.0 → 0.13.1）。
4. 提交并推送：

   ```bash
   git add -A
   git commit -m "release: v0.13.1"
   git tag v0.13.1
   git push origin main --tags
   ```

5. 把最新提交的 40 位哈希告诉使用者（GitHub 提交页可复制）。

## 别人怎么装

在 DSH 的插件管理里：

```
plugin_manager install_bundle
  → target: git+https://github.com/BJwang01/patent-bot-dsh.git#<commit>&path:/plugin
```

`<commit>` 是上一步的提交哈希：钉死版本，避免拉到未发布的改动。

网络拉不动 GitHub 时，改用"克隆 + link"：

```bash
git clone git@github.com:BJwang01/patent-bot-dsh.git
# profile package.json: "patent-bot-dsh": "link:<路径>/plugin"
# 并加入 dsh.profile.bundles，然后 pnpm install
```

## 同步范围（开发仓 → 本仓库）

| 复制 | 不复制（开发仓私有） |
|---|---|
| `plugin/`（含 `client/parts`、`client/assets`） | `plugin/client.js.bak-*` 等临时备份 |
| `.tools/`（排除 `v3-draft.html`、`v3-pages.html`） | `P0-阶段分析与实施建议.md` |
| `docs/`（排除 `HANDOFF.md`） | `docs/releases/` 里未定稿的草稿 |
| `README.md`、`LICENSE`、`.gitignore`、`.gitattributes` | 根 `package.json`（本仓库有自己的描述与脚本） |
| `.github/workflows/tests.yml` | `.git` |

复制完务必跑一次 `assemble-client --check`，确认 `plugin/client.js` 与分片一致。

## 兼容性

- DSH **0.2.x**；Node **≥ 22**。
- 数据在本机：`~/.dsh/patent-agent/patent_agent.db`，不随仓库分发。
- 国知局批量数据需用户自行导入，仓库不附带完整日包。

## 许可证

**PolyForm Noncommercial License 1.0.0**：允许个人学习与非商业使用，**禁止商业使用**；商用需单独取得授权。
完整条款见 `LICENSE`。`plugin/package.json` 的 `license` 字段为 SPDX 标识 `PolyForm-Noncommercial-1.0.0`。
