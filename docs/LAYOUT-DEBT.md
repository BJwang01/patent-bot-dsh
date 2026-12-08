# 布局债务说明（必须尽快还）

## 现在的问题

`plugin/lib/blueprint.css` 里，`.pa-root / .pa-body / .pa-main / .pa-bp / .sheet / .pa-composer`
这几个选择器从 BP b49 到 b60 之间被**追加式补丁改了 10 多次**，相互覆盖，
出现这些后果：

- 同一属性在不同段落被写成 `display:block` / `display:flex` / `display:grid`，靠 `!important` 顺序取胜
- 改一处会悄悄破坏另一处（例如 LAYOUT FINAL 的 `display:block !important` 让 composer 的
  `order` + `margin-top:auto` 失效，输入框回不到底部）
- 每次修都只能靠截图反复试

## 结论

**不要再往这个文件末尾追加布局补丁。**

## 正确做法（下一步执行）

1. 新建 `plugin/lib/layout.css`，只放面板布局（root/side/body/main/sheet/composer 五个容器）
2. 从 `blueprint.css` 中删除所有涉及这五个容器的规则（一次性清理，不留后路）
3. 结构约定写死：
   ```
   .pa-root  flex column, height 100%
     .pa-side      顶栏（static）
     .pa-body      flex 1, min-height 0, overflow hidden
       .pa-main    height 100%
         .pa-bp    flex column, height 100%
           .sheet  flex 1, overflow-y auto   ← 唯一滚动容器
             .topbar / .index / .rail / .pa-chat / .pa-stage / .pa-composer
           .pa-composer 在 sheet 内，order:9 + margin-top:auto → 贴底
   ```
4. 每个容器只允许在 `layout.css` 出现一次，禁止 `!important` 互相打架
5. `.tools/snapshot.mjs` 固定 `#stage{height:100vh}`（已改），布局类改动必须看快照再提交

## 当前可用的临时状态（BP b60）

- 顶栏在面板内、内容 1040 居中、composer 在对话顶部（滚动可见）
- 卡片、气泡、当前环节卡都正常
- 唯一不理想：输入框在对话上方而非底部——这是 `display` 冲突导致的，清理后改回底部即可
