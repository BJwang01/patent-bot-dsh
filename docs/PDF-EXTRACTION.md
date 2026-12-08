# PDF 文本提取能力与限制

## 已验证

真实样本：`patent-agent-design.pdf`（4.5 MB，设计说明文档）

| 指标 | 结果 |
| --- | --- |
| 解析 | OK |
| 提取字符 | 13,085（含英文数字） |
| 汉字 | 7,380 |
| 替换符（\uFFFD） | 0 |
| 字体 / CMap 流 | 624 / 624 |

样例输出（可直接读）：

```
研发专利
从「事后补作业」到
研发过程的副产品
把专利⼯作拆成
个真实环节后发现：真正需要
```

## 关键修复（都是真实样本逼出来的）

1. **不能合并所有 CMap**：不同字体复用同样码位，全量合并会得到"钱发专没"这种整篇错字
2. **对象流（/Type /ObjStm）**：现代 PDF 把字体字典压在里面，不展开就找不到字体映射
3. **按 /Length 切片**：压缩流里可能恰好出现 `endstream` 字节，用字符串搜索会错位，
   导致后面的 CMap 全部丢失
4. **/Encoding /Differences**：子集字体用字形名编码，需要 uniXXXX / ASCII 字形名映射
5. **十六进制串才试 UTF-16BE**：普通字面量按单字节，否则 "Hello" 会被解成 CJK 乱码

## 英文/数字还原（字体程序反查）

子集字体把字符画成 GID 时，若 PDF 里**嵌入了 TrueType 字体程序**（/FontFile2），
字体自带的 cmap 表仍保留 unicode→GID 映射，反过来查即可还原：

- 解析表目录 → cmap → format 4（BMP）/ format 12（扩展区）
- 只在 ToUnicode、Differences 都缺该字符时使用（优先级最低）
- 支持 TrueType（FontFile2）与 CFF（FontFile3）：

- FontFile2：解析 sfnt → cmap（format 4/12）
- FontFile3 / Type1C：无 cmap，走 `GID → charset → SID → 字形名 → Unicode`
  （标准字符串 1–95 直接对应 ASCII；自定义名支持 `uniXXXX` / `uXXXX`）
- FontFile3 / OpenType：本身是 sfnt，复用 TrueType 路径
- CID-keyed CFF：GID→CID 是字体私有的，没有 ToUnicode 就不猜（明确返回空）

真实样本（patent-agent-design.pdf）效果：

```
PRODUCT DESIGN NOTE · 2025
Agent
26
80%
```

## 已知限制

- **部分子集字体仍解不准**：样本里的英文/数字用的是 glyph 码，
  与真实字符存在固定偏移（实测 `P`→`3`，偏移 -29），没有 ToUnicode 就无法还原。
  这类碎片会被清洗掉（保留中文正文）。
- 扫描件、加密 PDF、纯图片 PDF：明确报错，不输出乱码。
- 不做版面还原（表格/多栏顺序可能不准确）。

## 使用建议

- 律师意见若是中文正文（最常见）：可直接用
- 若对方发的是扫描件：请转成 docx 或文字邮件
- 英文/数字密集的 PDF：当前版本会丢失部分字符，建议同时看原件


## 回归样本（自造，提交在仓库里）

`docs/samples/lawyer-opinion.pdf` —— 结构真实的中文律师意见书：

- 2 页、42 行、含标题/案号/六条意见/署名
- Type0 字体 + `UniGB-UCS2-H` 编码（码位即 Unicode）、正确 xref
- 覆盖：中文正文、中英混排（NTP / LoRaWAN）、数字区间（30 至 300）、
  日期（2026 年 11 月 29 日）、案号（CN2026-00123）、跨页合并

生成脚本：`.tools/make-lawyer-pdf.mjs`（可改文本重新生成）
回归测试：`.tools/lawyer-pdf-test.mjs`（17 项断言，断言"一个字都不能丢"）

> 说明：这份样本未嵌入字体文件，PDF 阅读器可能显示方块，但**文本层完整**，
> 正好用来测提取。真实代理所 PDF 通常嵌入字体，提取路径一致。
