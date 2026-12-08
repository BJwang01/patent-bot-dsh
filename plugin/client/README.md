# plugin/client — 前端源码分片

DSH 运行时仍然只加载组装后的 `plugin/client.js`（`exports["./client"]` 不变）。

## 工作流

1. 改 `parts/` 里对应分片（不要只改组装产物）
2. 运行 `npm run assemble:client`（或 `node .tools/assemble-client.mjs`）
3. 跑 `node .tools/client-lint-test.mjs` 与 `node .tools/render-smoke-test.mjs`
4. CI 会执行 `node .tools/assemble-client.mjs --check`：若 `plugin/client.js` 与 parts 不一致则失败

不要直接把 ESM `import` 写进运行时入口：宿主用 `window.__ModuleLoader__.load` + `require('react')`，`render-smoke` 也只替身 `react`。

## 分片地图

| 文件 | 内容 |
|------|------|
| `00-open-and-boot.js` | ModuleLoader 外壳、React/hooks、api、错误采集、草稿、主题 token |
| `02-styles.js` | `CLIENT_CSS` 单一样式常量（原多层 V3/PANEL/BLUEPRINT **按注入顺序拼接**，保留 `@media`） |
| `03-chrome.js` | NavIcon、侧栏/台账 chrome、基础展示 |
| `04-cards.js` | 风险/期限/对比/答复/检索/反馈/发送/文档等卡 |
| `05-chat.js` | 对话、收件、气泡、进度、输入条 |
| `06-case-stage.js` | 阶段轨、九点表、交底、案件页 |
| `07-launcher.js` | 启动台、机器人控制台、问答与评估卡 |
| `08-ops.js` | 看板/内核/Provider/邮件/保险库等运维页 |
| `09-shell.js` | Section、图标、根面板、WorkbenchPage |
| `10-register.js` | `__PA_TEST__` 导出与 slots 注册 |

样式收拢策略：只合并为一段 `CLIENT_CSS`，不做属性级「死规则删除」。曾用简易解析器去重，会把 `@media (max-width:980px)` 里的单栏 `grid-template-columns` 提升为全局规则，1440px 下侧栏会被拉满；已回退。改视觉仍按原层叠顺序后写覆盖先写。
