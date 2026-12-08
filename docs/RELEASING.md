# 发布与分发（patent-bot-dsh）

包名：**`patent-bot-dsh`** ｜ 仓库：`BJwang01/patent-bot-dsh`（`plugin/` 目录）｜ 许可证：**Apache-2.0**

> 公开以本仓为准。另有同名演进的私有开发仓仅作作者内部使用，不随本仓历史公开。

## 一次性准备

1. npm 账号 + 2FA，本机 `npm login`。
2. 确认包名没被占用：`npm view patent-bot-dsh`（404 = 可用）。
3. 许可证文件在 `plugin/LICENSE`（Apache-2.0；npm 会自动打包包根的同名文件）。
4. 确认 `plugin/package.json` 里没有 `"private": true`，且 `"license": "Apache-2.0"`。

## 每次发布

```bash
# 1) 全量确定性测试（不联网、不调付费模型）
node .tools/run-deterministic.mjs

# 2) 前端分片与产物一致
node .tools/assemble-client.mjs --check

# 3) 改版本：plugin/package.json 的 version

# 4) 打包并检查内容（应含 index.js / client.js / client/parts / lib / locale / docs / icon.svg / cordis.patch.yml / LICENSE）
cd plugin && pnpm pack
tar -tzf patent-bot-dsh-<version>.tgz | head -30

# 5) 发布（会自动先跑 prepublishOnly：前端分片与产物一致性检查）
npm publish          # publishConfig.access = public，无需再加 --access
# 或在仓库根：npm run publish:plugin

# 6) 打标签
git tag v<version> && git push origin v<version>
```

## 发布后验证（务必在干净环境）

1. 新建一个 DSH profile（或用另一台机器）；
2. `plugin_manager install_bundle` → `patent-bot-dsh`；
3. 重启 DSH → 侧栏出现「专利智能体」；
4. 设置页模型一栏显示「跟随 DSH」（不需要单独配 Key）；
5. 建一个案件 → 评估 → 问题卡 → 九点 → 交底书；
6. 检索报告可读、可导出 Word；发信后邮件带三个附件。

## 兼容性

- DSH **0.2.x**；Node **≥ 22**（Node 22 需 `--experimental-sqlite`）。
- 数据是本机的：`~/.dsh/patent-agent/patent_agent.db`，不随包分发，也不支持多机共享同一文件。
- 国知局批量数据需要用户自行导入，仓库不附带完整日包（`.tools/fixtures/cnipa/` 仅有解析回归用的公开样本）。

## 许可证

**Apache License 2.0**。允许商业与非商业使用、修改与再分发，须保留版权与许可声明；软件按「原样」提供，不附带保证。商标与托管服务另议。
发布到 npm 时 `license` 字段为 SPDX 标识 `Apache-2.0`。
