# 测试策略

这份文档记录三类真实发生过的线上级 bug，以及现在用来挡住它们的测试。

## 三次事故与对应的测试

| # | 现象 | 根因类别 | 现在由谁挡住 |
| --- | --- | --- | --- |
| 1 | 删除案件后开工报 FOREIGN KEY | **陈旧 ID**：客户端持有已删除的 case_id | `harness-native`（陈旧 case_id → SSE 报「不存在」） |
| 2 | 九点候选永远空白（第一次误判为时序） | **异步时序**：生成是长请求，界面读了一次就停 | `ui-render-test`（挂载 → 跑 effect → 断言渲染结果） |
| 3 | 九点候选永远空白（真因） | **数据形状**：接口返回 `artifact.content`，组件读 `artifact.fields` | `ui-render-test` 的 `unwrapArtifact` 断言 + 渲染断言 |
| 4 | 批量导入"成功"但一篇没入库 | **假 fixture**：测试 XML 是手写的 `<cn-patent-document>`，真实国知局数据是 `business:PatentDocumentAndRelated`，解析器只对自造格式有效 | `bulk-test` + `.tools/fixtures/cnipa/` 真实样本；**0 篇入库必须报错**（`ok:false` + `bulk_imports.error`） |
| 5 | 有交底书的案件打开「交底书」页白屏 | **状态放错组件**：`importErrors` 是 `BulkPane` 的 state，却被写进 `DisclosurePane` 的 JSX → `ReferenceError`（只在 `doc` 非空分支求值，所以空案件看不出） | `ui-render-test` 第 14 组（用 `disclosure-response.json` 真 fixture 挂载 DisclosurePane）；规则：**组件测试要覆盖"有数据"分支**，空状态是最容易骗过测试的路径 |
| 6 | 收信把整箱未读都读进来 | **默认权限过宽**：`SEARCH UNSEEN` 会把广告/私人邮件也列出来并入库 | `mail-triage-test`（线程/白名单/未命中不落库 19 项）+ `ui-render-test` 第 15/16 组（界面承诺与行为一致）；规则：**"读取范围"要有测试，不能只写在说明里** |

第 3 类最容易反复出现：它过了语法检查、过了冒烟、过了 lint——因为组件本身没抛错，只是读到了 `undefined`。

## 四层测试，各管什么

| 层 | 文件 | 能抓什么 | 抓不到什么 |
| --- | --- | --- | --- |
| 单元 | `db/assess/form/docx/style…-test.mjs` | 纯函数、SQL、归一化规则 | 组件接线 |
| 契约 | `harness-native.mjs` | 路由状态码、SSE 事件、产物落库 | 界面渲染 |
| 组件 | `ui-render-test.mjs` | 取数 → 状态 → 渲染这条链 | 真实浏览器布局 |
| 冒烟 | `render-smoke-test.mjs` | 组件能否渲染不抛错 | 数据是否正确显示 |

## 组件测试怎么用

``.tools/lib/tiny-react.mjs` 是一个 150 行的迷你 React（useState / useEffect / useMemo / useCallback / useRef），可以在 Node 里真实执行「挂载 → effect → setState → 再渲染」。

客户端的组件通过测试钩子暴露（仅当 `window.__PA_TEST__` 为真）：

```js
window.__PA_COMPONENTS__ = { NineFormCard, AssessmentCard, DisclosurePane, unwrapArtifact }
```

写一个新用例的步骤：

1. 从真实接口抓一份响应存到 `.tools/fixtures/`（**必须真实，不要手写**）
2. 用 `tiny.mount(React.createElement(Component, props))` 挂载
3. `tree = await tiny.flushAsync()` 等待异步取数完成
4. `treeText(tree)` 断言界面上出现了该出现的内容、没有不该出现的内容

## 变异测试（证明测试真的有效）

改完测试后，用 `PA_CLIENT` 指向一份**故意改坏**的副本，确认测试会红：

```powershell
# 把 setSug(unwrapArtifact(x)) 改成 setSug(x)，模拟原始 bug
node .tools/ui-render-test.mjs      # 期望失败
```

测试只在这一步通过，才算真的能挡 bug——否则它只是"跟着代码写了一遍"。

## 三条硬规矩

1. **前端取数必配 fixture 渲染测试**：新增任何"接口 → 状态 → 渲染"的路径，都要有一个写进 CI 的组件测试。
2. **接口形状变更必须同步两端**：宿主返回结构调整时，先改测试 fixture，再看测试红不红。
3. **说"修好了"之前，用真实数据跑一遍**：把线上响应存成 fixture 跑组件测试，或直接 curl 一遍对应接口，两者至少做一个。
