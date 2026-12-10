    /* ============================================================ help panes
       「使用教程」与「联系我」。仓库公开前默认隐藏「去 GitHub 提 Issue」。
       把 SHOW_GITHUB_ISSUE_BUTTON 改成 true 即可放出（见 contact 页底部注释）。 */

    const PLUGIN_VERSION = '0.13.0'
    const PLUGIN_BUILD = 'BP b153'
    const PLUGIN_REPO = 'BJwang01/patent-bot-dsh'
    const HELP_TUTORIAL_SEEN_KEY = 'pa-help-tutorial-seen'
    /** 仓库仍是 private 时保持 false；bj 手动改成 public 后再改 true。 */
    const SHOW_GITHUB_ISSUE_BUTTON = false
    const EXAMPLE_IDEA = '我做了个弱网退避对时方法，时钟漂移消失了，续航稳定在 19 个月。帮我从这段描述拆出技术特征树，再写一份交底书草案。'
    const HELP_DISCLAIMER = '本工具协助整理技术交底与流程材料，不代为申请专利，不保证授权；法律与撰写结论须由你或代理人自行确认。'

    const INTENT_TEMPLATES = {
      bug: {
        key: 'bug',
        title: '报告异常',
        sub: '出错了、卡住了、结果不对',
        body: '【报告异常】\n发生了什么：\n我刚才在做什么：\n我期望的结果：（可选）\n',
      },
      idea: {
        key: 'idea',
        title: '提个建议',
        sub: '想要的功能、想改的地方',
        body: '【提个建议】\n我希望插件能：\n现在的做法是：（可选）\n这样会更好，因为：（可选）\n',
      },
      ask: {
        key: 'ask',
        title: '聊聊用法',
        sub: '不知道下一步怎么走',
        body: '【聊聊用法】\n我想完成的事：\n我卡在哪一步：（想法 / 评估 / 补充九点 / 交底书 / 发律师 / 回信修改）\n',
      },
    }

    const FLOW_STAGES = [
      { name: '想法', note: '用一句话说清做了什么、有什么效果。' },
      { name: '评估', note: 'Agent 给出立项建议；你签字（Gate）后才继续。', gate: true },
      { name: '补充九点', note: '在卡片上勾选或补写关键信息。', gate: true },
      { name: '交底书', note: '生成交底书草案；你定稿并签署后才算完成。', gate: true },
      { name: '发律师', note: '组装交接包，确认后发给代理所。', gate: true },
      { name: '回信修改', note: '代理所回信进来后，勾选意见再改一版。' },
    ]

    function readTutorialSeen() {
      try {
        if (typeof localStorage === 'undefined') return false
        return localStorage['getItem'](HELP_TUTORIAL_SEEN_KEY) === '1'
      } catch {
        return false
      }
    }

    function markTutorialSeen() {
      try {
        if (typeof localStorage !== 'undefined') localStorage['setItem'](HELP_TUTORIAL_SEEN_KEY, '1')
      } catch { /* 隐私模式下忽略 */ }
    }

    function ThumbIdea() {
      return h('div', { className: 'pa-help-thumb t1', 'aria-hidden': 'true' },
        h('div', { className: 'side-mini' },
          h('span', { className: 'nb' }, '+ 新想法'),
          h('span', { className: 'ln' }),
          h('span', { className: 'ln s' })),
        h('div', { className: 'box' },
          h('div', { className: 'typed' }, EXAMPLE_IDEA),
          h('div', { className: 'bx-foot' },
            h('span', null, 'Ctrl+Enter 发送'),
            h('span', { className: 'send' }, '↑'))))
    }

    function ThumbCard() {
      return h('div', { className: 'pa-help-thumb t2', 'aria-hidden': 'true' },
        h('div', { className: 'card' },
          h('div', { className: 'ch' }, '先回答这 3 个问题', h('span', null, '已填 2/3')),
          h('div', { className: 'q' }, '贴标头采用哪种贴标方式？'),
          h('div', { className: 'chips' },
            h('span', { className: 'chip on' }, '压辊式', h('span', { className: 'rec' }, '推荐')),
            h('span', { className: 'chip' }, '狭缝挤出式'),
            h('span', { className: 'chip' }, '微凹版式')),
          h('div', { className: 'inp' }, '也可以自己写（会覆盖勾选）'),
          h('div', { className: 'q' }, '重试调度方式与定时精度？'),
          h('div', { className: 'chips' },
            h('span', { className: 'chip on' }, '定时器 + 随机抖动', h('span', { className: 'rec' }, '推荐')),
            h('span', { className: 'chip' }, '硬件看门狗 + 退坡'),
            h('span', { className: 'chip' }, '手动触发'))))
    }

    function ThumbGate() {
      return h('div', { className: 'pa-help-thumb t3', 'aria-hidden': 'true' },
        h('div', { className: 'done' },
          h(NavIcon, { kind: 'check' }),
          ' 立案评估 · 可以申请 ',
          h('span', { style: { color: 'var(--accent)', marginLeft: 4 } }, '展开')),
        h('div', { className: 'done' },
          h(NavIcon, { kind: 'check' }),
          ' 补九点 · 9 项 ',
          h('span', { style: { color: 'var(--accent)', marginLeft: 4 } }, '展开')),
        h('div', { className: 'card' },
          h('div', { className: 'ct' }, '技术交底书 v3', h('span', { className: 'tag' }, '待你定稿')),
          h('div', { className: 'lines' },
            h('i', { style: { width: '92%' } }),
            h('i', { style: { width: '80%' } }),
            h('i', { style: { width: '86%' } })),
          h('div', { className: 'lines', style: { marginTop: 7 } },
            h('i', { style: { width: '70%' } }),
            h('i', { style: { width: '60%' } })),
          h('div', { className: 'sign' },
            h('span', { className: 'sb' }, '定稿并签署'),
            h('span', { className: 'btn-ghost-mini' }, '只重写这一章')),
          h('div', { className: 'gate-note' },
            h(NavIcon, { kind: 'lock' }),
            h('span', null, '人工 Gate：你签字后，才进入下一步'))))
    }

    function TutorialPane({ onTryExample, onStartBlank, onOpenContact }) {
      const [flowOpen, setFlowOpen] = useState(false)
      return h('div', { className: 'pa-pane pa-help' },
        h('div', { className: 'pa-help-content' },
          h('div', { className: 'pa-help-hero' },
            h('div', null,
              h('h1', null, '1 分钟上手'),
              h('div', { className: 'sub' },
                '记住三步：',
                h('b', null, '说一句想法'),
                ' → ',
                h('b', null, '在卡片上勾选、确认'),
                ' → ',
                h('b', null, '你签字，它才往下走'),
                '。')),
            h('div', { className: 'time' }, '预计阅读约 40 秒')),
          h('div', { className: 'pa-help-steps' },
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '1'),
                h('span', { className: 'step-t' }, '说一句想法')),
              h(ThumbIdea),
              h('p', null,
                '点左栏 ',
                h('b', null, '「+ 新想法」'),
                '，像跟同事说话一样写：做了什么、有什么效果。不用整理格式。')),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '2'),
                h('span', { className: 'step-t' }, '在卡片上勾选、确认')),
              h(ThumbCard),
              h('p', null,
                '每一步只出现一张卡，其余折叠成',
                h('span', { className: 'nw' }, '「已完成」'),
                '。勾选推荐项，或者自己写一句。')),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '3'),
                h('span', { className: 'step-t' }, '你签字，它才往下走')),
              h(ThumbGate),
              h('p', null,
                '关键节点是人工 Gate。',
                h('b', null, '你不签字，流程不会自己往前推'),
                '，模型也替你签不了。'))),
          h('div', { className: 'pa-help-cta' },
            h('button', { type: 'button', className: 'pa-primary', onClick: onTryExample }, '用示例试一次'),
            h('button', { type: 'button', className: 'pa-ghost', onClick: onStartBlank }, '我有想法，直接开始'),
            h('span', { className: 'note' }, '「用示例试一次」会把上面的示例句填进新想法，发送前都能改。')),
          h('div', { className: 'pa-help-fold' },
            h('button', {
              type: 'button',
              className: 'fold-h',
              'aria-expanded': flowOpen,
              onClick: () => setFlowOpen(open => !open),
            },
              h('span', { className: 'chev' + (flowOpen ? ' open' : '') }, '›'),
              h('span', null, '完整流程 · 6 个阶段'),
              h('span', { className: 'mini-flow' }, '想法 → 评估 → 补充九点 → 交底书 → 发律师 → 回信修改'),
              h('span', { className: 'rt' }, flowOpen ? '收起' : '展开')),
            flowOpen
              ? h('div', { className: 'flow-grid' },
                ...FLOW_STAGES.map(stage => h('div', { key: stage.name },
                  h('b', null, stage.name + (stage.gate ? ' · Gate' : '')),
                  h('span', null, stage.note))))
              : null),
          h('div', { className: 'pa-help-link' },
            h('span', null, '还是不清楚，或者遇到异常？'),
            h('button', { type: 'button', className: 'lnk', onClick: onOpenContact },
              h(NavIcon, { kind: 'chat' }),
              '去「联系我」')),
          h('div', { className: 'pa-help-disc' }, HELP_DISCLAIMER)))
    }

    function ContactPane({
      initialIntent = 'bug',
      errorSummary = '',
      caseLabel = '新想法',
      stageLabel = '第 1 / 6 步',
      avatarSrc = '',
      onCopied,
    }) {
      const [intent, setIntent] = useState(initialIntent in INTENT_TEMPLATES ? initialIntent : 'bug')
      const [body, setBody] = useState(() => INTENT_TEMPLATES[initialIntent in INTENT_TEMPLATES ? initialIntent : 'bug'].body)
      const [diag, setDiag] = useState('')
      const [copyNote, setCopyNote] = useState('')
      const [fallback, setFallback] = useState('')

      useEffect(() => {
        const next = initialIntent in INTENT_TEMPLATES ? initialIntent : 'bug'
        setIntent(next)
        setBody(INTENT_TEMPLATES[next].body)
      }, [initialIntent])

      const pickIntent = key => {
        setIntent(key)
        setBody(INTENT_TEMPLATES[key].body)
        setCopyNote('')
        setFallback('')
      }

      const buildDiag = () => {
        const lines = [
          `插件版本　${PLUGIN_VERSION}（${PLUGIN_BUILD}）`,
          `当前页面　${caseLabel} · ${stageLabel}`,
          `报错摘要　${errorSummary ? String(errorSummary).slice(0, 240) : '（无）'}`,
          `运行环境　DSH 宿主 · ${typeof navigator !== 'undefined' ? (navigator.platform || navigator.userAgentData?.platform || '未知系统') : '未知系统'}`,
        ]
        setDiag(lines.join('\n'))
      }

      const composePayload = () => {
        const parts = [String(body || '').trim()]
        if (diag) {
          parts.push('')
          parts.push('—— 诊断信息 ——')
          parts.push(diag)
        }
        return parts.join('\n').trim() + '\n'
      }

      const copyFeedback = async () => {
        const text = composePayload()
        setFallback('')
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text)
            setCopyNote('已复制到剪贴板。你可以粘贴到任何地方发给作者。')
            onCopied?.()
            return
          }
          throw new Error('no clipboard')
        } catch {
          setFallback(text)
          setCopyNote('当前环境不能直接写剪贴板。请手动选中下方文本复制。')
        }
      }

      const openIssue = () => {
        const title = encodeURIComponent(`[${INTENT_TEMPLATES[intent].title}] `)
        const issueBody = encodeURIComponent(composePayload())
        const url = `https://github.com/${PLUGIN_REPO}/issues/new?title=${title}&body=${issueBody}`
        if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer')
      }

      return h('div', { className: 'pa-pane pa-help' },
        h('div', { className: 'pa-help-content contact' },
          h('div', { className: 'pa-help-author' },
            h('img', { className: 'avatar', src: avatarSrc, alt: '' }),
            h('div', { className: 'main' },
              h('div', { className: 'a-name' },
                h('b', null, 'BJwang01'),
                h('span', { className: 'a-role' }, '插件作者')),
              h('div', { className: 'a-quote' },
                '这个插件是我做的。哪里不好用、哪里看不懂，或者你希望它多做点什么，都可以告诉我——每一条我都会看。'),
              h('div', { className: 'a-meta' },
                h('span', { className: 'meta' }, '版本 ', h('b', null, PLUGIN_VERSION)),
                h('span', { className: 'meta' }, '许可证 ', h('b', null, 'PolyForm NC 1.0.0（禁止商用）')),
                h('span', { className: 'meta' }, '仓库 ', h('b', null, PLUGIN_REPO)))),
            h('div', { className: 'a-promise' },
              h('b', null, '反馈去哪儿了'),
              '每条我都会看。被采纳的建议，我打算写进之后的更新说明。')),

          h('div', { className: 'pa-help-sec' },
            h('h2', null, '你想跟我说什么？'),
            h('span', null, '选一个，下面会自动换成对应的反馈模板')),
          h('div', { className: 'pa-help-intents', role: 'radiogroup', 'aria-label': '反馈来意' },
            ...Object.values(INTENT_TEMPLATES).map(item => h('button', {
              key: item.key,
              type: 'button',
              role: 'radio',
              'aria-checked': intent === item.key,
              className: 'intent' + (intent === item.key ? ' on' : ''),
              onClick: () => pickIntent(item.key),
            },
              h('span', { className: 'ii' }, h(NavIcon, { kind: item.key === 'bug' ? 'bug' : (item.key === 'idea' ? 'bulb' : 'chat') })),
              h('div', null,
                h('b', null, item.title),
                h('p', null, item.sub)),
              intent === item.key ? h('span', { className: 'tick' }, '已选') : null))),

          h('div', { className: 'pa-help-cols' },
            h('div', { className: 'panel' },
              h('div', { className: 'panel-h' },
                '反馈内容',
                h('span', { className: 'rt' }, `模板已按「${INTENT_TEMPLATES[intent].title}」预填，可随意改`)),
              h('textarea', {
                className: 'tmpl',
                rows: 8,
                value: body,
                onChange: event => setBody(event.target.value),
                'aria-label': '反馈内容',
              }),
              h('div', { className: 'send' },
                h('button', { type: 'button', className: 'pa-primary', onClick: copyFeedback },
                  h(NavIcon, { kind: 'copy' }),
                  '复制反馈内容'),
                SHOW_GITHUB_ISSUE_BUTTON
                  ? h('button', { type: 'button', className: 'pa-ghost', onClick: openIssue },
                    h(NavIcon, { kind: 'external' }),
                    '去 GitHub 提 Issue')
                  : null),
              SHOW_GITHUB_ISSUE_BUTTON
                ? h('div', { className: 'send-note' },
                  h('b', null, '两种方式都会带上你写的内容和诊断信息。'),
                  ' 复制是随时可用的兜底；Issue 会打开 GitHub 并预填标题和正文。')
                : null,
              copyNote ? h('div', { className: 'copy-note' }, copyNote) : null,
              fallback
                ? h('textarea', {
                  className: 'tmpl fallback',
                  rows: 10,
                  readOnly: true,
                  value: fallback,
                  onFocus: event => event.target.select(),
                  'aria-label': '可手动复制的反馈内容',
                })
                : null),
            h('div', { className: 'panel' },
              h('div', { className: 'panel-h' }, '诊断信息', h('span', { className: 'rt' }, '可选')),
              h('button', { type: 'button', className: 'diag-btn', onClick: buildDiag },
                h(NavIcon, { kind: 'shield' }),
                '一键生成诊断信息'),
              diag
                ? h('pre', { className: 'diag' }, diag)
                : h('div', { className: 'diag empty' }, '点上面的按钮后，这里会显示版本、页面和报错摘要。'),
              h('div', { className: 'priv' },
                h('div', null, h('span', { className: 'ok' }, '✓ 会附上'), h('span', null, '插件版本、当前页面、报错摘要')),
                h('div', null, h('span', { className: 'no' }, '✕ 不会附上'), h('span', null, '案件正文、密码、邮箱授权码')),
                h('div', null, h('span', { className: 'ok' }, '✓ 发送前'), h('span', null, '你可以先看一遍，删掉不想给的行'))))),

          h('div', { className: 'pa-help-disc' }, HELP_DISCLAIMER)))
    }

    /* 数据页「国知局批量数据」卡片下方的下载导入教程，复用使用教程的 pa-help-* 样式。 */
    function BulkThumbDownload() {
      const row = (name, kind, tail) => h('div', { className: 'cn-file' },
        h('span', { className: 'cn-ic' + (tail ? ' tail' : '') }, kind),
        h('span', { className: 'cn-name' }, name),
        h('span', { className: 'cn-kind' }, tail ? '最后一卷' : '分卷'))
      return h('div', { className: 'pa-help-thumb cn-t1', 'aria-hidden': 'true' },
        h('div', { className: 'cn-folder' },
          h('div', { className: 'cn-fh' }, h('span', { className: 'cn-folder-ic' }), 'patent-data\\2026'),
          row('20261201.z01', 'ZIP'),
          row('20261201.z02', 'ZIP'),
          h('div', { className: 'cn-dots' }, '⋮'),
          row('20261201.z11', 'ZIP'),
          row('20261201.zip', 'ZIP', true)),
        h('div', { className: 'cn-ok' }, '✓ 分卷全部下齐，放在同一个文件夹'))
    }

    function BulkThumbImport() {
      return h('div', { className: 'pa-help-thumb cn-t2', 'aria-hidden': 'true' },
        h('div', { className: 'cn-kicker' }, 'CNIPA BULK'),
        h('div', { className: 'cn-title' }, '国知局批量数据'),
        h('div', { className: 'cn-meta' }, '尚未导入'),
        h('div', { className: 'cn-row' },
          h('span', { className: 'cn-input' }, 'D:\\patent-data\\2026'),
          h('span', { className: 'cn-limit' }, '0'),
          h('span', { className: 'cn-btn' }, '导入')),
        h('div', { className: 'cn-done' }, '✓ 导入完成，「本地 N 篇」会更新'))
    }

    function BulkThumbSearch() {
      const hit = (no, title) => h('div', { className: 'cn-hit' },
        h('div', { className: 'cn-hit-h' },
          h('b', null, no),
          h('span', { className: 'cn-hit-t' }, title),
          h('span', { className: 'cn-mini' }, '加入案件')),
        h('div', { className: 'cn-lines' }, h('i', { style: { width: '88%' } }), h('i', { style: { width: '64%' } })))
      return h('div', { className: 'pa-help-thumb cn-t3', 'aria-hidden': 'true' },
        h('div', { className: 'cn-row' },
          h('span', { className: 'cn-input' }, '退避 对时'),
          h('span', { className: 'cn-btn' }, '检索')),
        hit('CN 公开号', '一种弱网对时方法'),
        hit('CN 公开号', '随机退避时钟同步装置'),
        h('div', { className: 'cn-row cn-case' },
          h('span', { className: 'cn-input' }, '选择要加入的案件 ⌄'),
          h('span', { className: 'cn-mini' }, '全部加入（2）')))
    }

    function BulkGuide({ onOpenContact }) {
      const [faqOpen, setFaqOpen] = useState(false)
      return h('div', { className: 'pa-help pa-bulk-guide' },
        h('div', { className: 'pa-help-content' },
          h('div', { className: 'pa-help-hero' },
            h('div', null,
              h('h1', null, '国知局数据下载与导入'),
              h('div', { className: 'sub' },
                '记住三步：',
                h('b', null, '下载日包'),
                ' → ',
                h('b', null, '填目录导入'),
                ' → ',
                h('b', null, '检索并加入案件'),
                '。')),
            h('div', { className: 'time' }, '预计阅读约 40 秒')),
          h('div', { className: 'pa-help-steps' },
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '1'),
                h('span', { className: 'step-t' }, '下载日包')),
              h(BulkThumbDownload),
              h('p', null,
                '从国知局的专利数据下载处下载 ',
                h('b', null, 'CN-PA-TXTS-10_A'),
                '（发明申请公布全文文本）。一天的大包常拆成 ',
                h('span', { className: 'nw' }, '.z01～.zN'),
                ' 加最后一卷 ',
                h('span', { className: 'nw' }, '.zip'),
                '，',
                h('b', null, '所有分卷都要下齐'),
                '，放进同一个文件夹。')),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '2'),
                h('span', { className: 'step-t' }, '填目录导入')),
              h(BulkThumbImport),
              h('p', null,
                '在上方导入框填这个文件夹的路径，例如 ',
                h('span', { className: 'nw' }, 'D:\\patent-data\\2026'),
                '，点 ',
                h('b', null, '「导入」'),
                '。右边的数字限制本次导入篇数，',
                h('b', null, '0 = 全部'),
                '。分卷不用先解压；也可以用 7-Zip 解开后，改填解压出来的 XML 目录。')),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '3'),
                h('span', { className: 'step-t' }, '检索并加入案件')),
              h(BulkThumbSearch),
              h('p', null,
                '导入后，在检索框输入检索词（空格分词），点 ',
                h('b', null, '「检索」'),
                '。命中的文献可以逐条「加入案件」，也可以选好案件后 ',
                h('b', null, '「全部加入」'),
                '。也可以在对话里对 Agent 说「按检索计划检索这个案件」。'))),
          h('div', { className: 'pa-help-fold' },
            h('button', {
              type: 'button',
              className: 'fold-h',
              'aria-expanded': faqOpen,
              onClick: () => setFaqOpen(open => !open),
            },
              h('span', { className: 'chev' + (faqOpen ? ' open' : '') }, '›'),
              h('span', null, '导入时常见提示'),
              h('span', { className: 'mini-flow' }, 'ZIP 不完整 · 导入 0 篇 · 分卷怎么放'),
              h('span', { className: 'rt' }, faqOpen ? '收起' : '展开')),
            faqOpen
              ? h('div', { className: 'flow-grid' },
                h('div', null,
                  h('b', null, '「ZIP 不完整」'),
                  h('span', null, '分卷没下齐，缺了最后一卷 .zip，或者下载被截断。把同一天的 .z01～.zN 和 .zip 全部放进同一个文件夹再导入。')),
                h('div', null,
                  h('b', null, '导入后是 0 篇'),
                  h('span', null, '文件夹里可能只有 INDEX、CRC 这类索引文件，没有专利全文。确认下载的是 CN-PA-TXTS-10_A 全文文本。')),
                h('div', null,
                  h('b', null, '文件夹里既有 zip 又有解压文件'),
                  h('span', null, '有 zip 时只导入 zip；没有 zip 时才按解压后的 XML 目录导入。')))
              : null),
          onOpenContact
            ? h('div', { className: 'pa-help-link' },
              h('span', null, '还是不清楚，或者导入报错？'),
              h('button', { type: 'button', className: 'lnk', onClick: onOpenContact },
                h(NavIcon, { kind: 'chat' }),
                '去「联系我」'))
            : null))
    }

    /* 密码箱页：替换「快速添加」卡片的发信账户 / IMAP 收信教程，复用使用教程的 pa-help-* 样式。 */
    function MailThumbSend() {
      const node = (t, sub) => h('div', { className: 'ml-node' },
        h('span', { className: 'ml-nt' }, t),
        sub ? h('span', { className: 'ml-ns' }, sub) : null)
      const arrow = t => h('div', { className: 'ml-arrow' }, h('span', null, '↓'), h('em', null, t))
      return h('div', { className: 'pa-help-thumb ml-t1', 'aria-hidden': 'true' },
        h('div', { className: 'ml-card ml-flow' },
          node('专利智能体', '交接包 + 附件'),
          arrow('SMTP 登录：465 SSL 或 587 STARTTLS'),
          node('你的邮箱服务器', '任意提供 SMTP 的邮箱'),
          arrow('发出，并记下这封信的 Message-ID'),
          node('代理所', '收件人')),
        h('div', { className: 'ml-ok' }, '✓ 授权码只从密码箱取用，不进对话'))
    }

    function MailThumbImap() {
      const node = (t, sub) => h('div', { className: 'ml-node' },
        h('span', { className: 'ml-nt' }, t),
        sub ? h('span', { className: 'ml-ns' }, sub) : null)
      const arrow = t => h('div', { className: 'ml-arrow' }, h('span', null, '↓'), h('em', null, t))
      return h('div', { className: 'pa-help-thumb ml-t2', 'aria-hidden': 'true' },
        h('div', { className: 'ml-card ml-flow' },
          node('你的邮箱收件箱', '任意提供 IMAP 的邮箱'),
          arrow('有新信就通知，否则每 60 秒查一次'),
          node('专利智能体', '只挑与案件相关的来信'),
          arrow('归到对应案件'),
          node('收件箱列表', '有新回信就提醒')),
        h('div', { className: 'ml-ok' }, '✓ 取信不标已读，其他邮件不读取'))
    }

    function MailThumbAllow() {
      const gate = (n, t, sub) => h('div', { className: 'ml-gate' },
        h('span', { className: 'ml-gn' }, n),
        h('span', { className: 'ml-gt' }, t),
        h('span', { className: 'ml-gs' }, sub))
      return h('div', { className: 'pa-help-thumb ml-t3', 'aria-hidden': 'true' },
        h('div', { className: 'ml-card' },
          h('div', { className: 'ml-h' }, '一封来信算不算相关'),
          gate('1', '回复了我们发出的信', '回信头带着那封信的 Message-ID'),
          gate('2', '发件人在白名单里', '代理所地址，或 @代理所域名'),
          h('div', { className: 'ml-drop' }, '两条都不中 → 丢弃，不读正文')),
        h('div', { className: 'ml-ok' }, '✓ 发过交接包的收件人会自动加入白名单'))
    }

    function MailImapGuide() {
      return h('div', { className: 'pa-help pa-mail-guide' },
        h('div', { className: 'pa-help-content' },
          h('div', { className: 'pa-help-hero' },
            h('div', null,
              h('h1', null, 'Agent 怎么收发邮件'),
              h('div', { className: 'sub' },
                '三条线：',
                h('b', null, '用 SMTP 发出'),
                ' → ',
                h('b', null, '用 IMAP 收回信'),
                ' → ',
                h('b', null, '只留下与案件相关的信'),
                '。任何提供 SMTP / IMAP 的邮箱都可以。')),
            h('div', { className: 'time' }, '预计阅读约 40 秒')),
          h('div', { className: 'pa-help-steps' },
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '1'),
                h('span', { className: 'step-t' }, '发信：插件通过 SMTP 发出')),
              h(MailThumbSend)),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '2'),
                h('span', { className: 'step-t' }, '收信：插件通过 IMAP 收取')),
              h(MailThumbImap)),
            h('div', { className: 'pa-help-step' },
              h('div', { className: 'step-h' },
                h('span', { className: 'step-n' }, '3'),
                h('span', { className: 'step-t' }, '筛选：只留下与案件相关的信')),
              h(MailThumbAllow)))))
    }
