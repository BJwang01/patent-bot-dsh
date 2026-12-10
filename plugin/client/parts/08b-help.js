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
