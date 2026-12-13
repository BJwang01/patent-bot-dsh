    function ChatPane({ detail, onNotice, onError }) {
      const [messages, setMessages] = useState([])
      const [input, setInput] = useState(() => uiCache.drafts.get('chat:' + detail.id) ?? '')
      const [running, setRunning] = useState(false)
      const [live, setLive] = useState([])
      const [loaded, setLoaded] = useState(false)
      const [plan, setPlan] = useState(null)
      const [decisions, setDecisions] = useState([])
      const [revBusy, setRevBusy] = useState('')
      const [chatError, setChatError] = useState('')
      const logRef = React.useRef(null)

      const decisionOf = itemId => (decisions.find(row => row.item_id === itemId)?.decision) ?? ''

      const load = useCallback(async () => {
        try {
          const [data, rev] = await Promise.all([
            api.get(`/kernel/api/cases/${detail.id}/messages`),
            api.get(`/kernel/api/cases/${detail.id}/revisions`),
          ])
          setMessages(data.messages ?? [])
          setPlan(rev.plan ?? null)
          setDecisions(rev.decisions ?? [])
        } catch (cause) {
          onError?.(cause.message)
        } finally {
          setLoaded(true)
        }
      }, [detail.id])

      const decide = async (itemId, decision) => {
        setRevBusy(itemId)
        try {
          const result = await api.post(`/kernel/api/cases/${detail.id}/revisions/decide`, { item_id: itemId, decision })
          setDecisions(result.decisions ?? [])
        } catch (cause) {
          onError?.(cause.message)
        } finally {
          setRevBusy('')
        }
      }

      const askRevisions = () => {
        setInput('审一遍这个案件，用 patent_propose_revisions 列出可执行的修改意见。')
      }

      const buildTask = async () => {
        setRevBusy('build')
        try {
          const result = await api.post(`/kernel/api/cases/${detail.id}/revisions/build`, {})
          setInput(result.goal ?? '')
        } catch (cause) {
          onError?.(cause.message)
        } finally {
          setRevBusy('')
        }
      }

      useEffect(() => { load() }, [load])

      // 输入框草稿跟着案件走，切走再回来不会丢
      useEffect(() => { uiCache.drafts.set('chat:' + detail.id, input) }, [detail.id, input])

      useEffect(() => {
        const node = logRef.current
        if (node) node.scrollTop = node.scrollHeight
      }, [messages.length, live.length])


      const send = async () => {
        const text = input.trim()
        if (!text || running) return
        setRunning(true)
        setChatError('')
        setInput('')
        setLive([])
        // 乐观写入：失败时也要留在记录里，不能把用户那句话丢掉
        const pendingId = `pending-${Date.now()}`
        setMessages(list => [...list, { id: pendingId, role: 'user', content: text }])
        let failed = false
        try {
          const response = await fetch(`${PREFIX}/kernel/api/orchestrate/stream`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ case_id: detail.id, goal: text }),
          })
          if (!response.ok || !response.body) throw new Error(`对话接口返回 ${response.status}`)
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const blocks = buffer.split('\n\n')
            buffer = blocks.pop() ?? ''
            for (const block of blocks) {
              const line = block.split('\n').find(item => item.startsWith('data:'))
              if (!line) continue
              let event = null
              try { event = JSON.parse(line.slice(5).trim()) } catch { continue }
              setLive(list => [...list, event])
              if (event.type === 'done') onNotice?.('本轮到完成，可继续追问')
              if (event.type === 'error') {
                failed = true
                const message = humanError(event.message ?? '执行失败')
                setChatError(message)
                setMessages(list => [...list, { id: `err-${Date.now()}`, role: 'error', content: message }])
                onError?.(message)
              }
            }
          }
        } catch (cause) {
          failed = true
          const message = humanError(cause.message)
          setChatError(message)
          setMessages(list => [...list, { id: `err-${Date.now()}`, role: 'error', content: message }])
          onError?.(message)
        } finally {
          setRunning(false)
          setLive([])
          if (!failed) await load()
          else {
            // 失败时保留乐观用户句；仍尝试拉库内已落库的消息
            try {
              const data = await api.get(`/kernel/api/cases/${detail.id}/messages`)
              const remote = data.messages ?? []
              if (remote.length) {
                setMessages(prev => {
                  const hasPending = prev.some(item => String(item.id).startsWith('pending-'))
                  if (!hasPending) return remote
                  const pending = prev.filter(item => String(item.id).startsWith('pending-') || item.role === 'error')
                  const merged = [...remote]
                  for (const item of pending) {
                    if (item.role === 'user' && remote.some(row => row.role === 'user' && String(row.content).trim() === String(item.content).trim())) continue
                    merged.push(item)
                  }
                  return merged
                })
              }
            } catch { /* keep optimistic */ }
          }
        }
      }

      const bubble = (role, text, meta) => {
        const mine = role === 'user'
        const failed = role === 'error'
        return h('div', {
          key: meta.key,
          role: 'article', 'aria-label': failed ? '错误消息' : mine ? '我的消息' : 'Agent 回复',
          style: {
            display: 'flex', alignItems: 'flex-start', gap: 10,
            justifyContent: mine ? 'flex-end' : 'flex-start',
            marginBottom: 14,
          },
        },
          !mine ? h('img', { src: BOT_SVG, alt: '', 'aria-hidden': 'true', style: {
            width: 30, height: 30, objectFit: 'contain', flex: '0 0 30px',
          } }) : null,
          h('div', {
            style: {
              maxWidth: '86%',
              padding: '11px 15px',
              borderRadius: mine ? '16px 16px 5px 16px' : '16px 16px 16px 5px',
              fontSize: 13,
              lineHeight: 1.8,
              background: mine ? '#0071e3' : T.panel,
              border: `1px solid ${failed ? 'color-mix(in srgb, #ef4444 45%, transparent)' : mine ? '#0071e3' : T.border}`,
              color: failed ? '#ef4444' : mine ? '#ffffff' : T.text,
              boxShadow: mine ? '0 2px 8px rgba(0,113,227,.18)' : '0 1px 3px rgba(0,0,0,.04)',
              whiteSpace: 'pre-wrap',
            },
          },
            mine || failed
              ? text
              : h('div', { className: 'pa-md' }, ...renderMarkdown(text))))
      }

      const traceLine = event => {
        if (event.type === 'tool_start') {
          return h('div', { key: Math.random(), style: { fontSize: 10.5, color: T.sub, fontFamily: 'ui-monospace, monospace' } },
            `→ ${event.name} ${JSON.stringify(event.args ?? {}).slice(0, 80)}`)
        }
        if (event.type === 'tool_end') {
          return h('div', { key: Math.random(), style: { fontSize: 10.5, color: event.ok ? '#10b981' : '#ef4444', fontFamily: 'ui-monospace, monospace' } },
            `${event.ok ? '✓' : '✗'} ${event.name} · ${event.detail ?? ''}`)
        }
        if (event.type === 'stage') {
          return h('div', { key: Math.random(), style: { fontSize: 10, color: T.sub, opacity: 0.75 } }, `· ${event.label ?? event.stage}`)
        }
        return null
      }

      return h('div', { className: 'pa-pane', style: { display: 'flex', flexDirection: 'column', minHeight: 320 } },
        h('div', { className: 'pa-sec', style: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 } },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '对话',
            h('span', { className: 'act' }, running ? '执行中…' : '本案件绑定一个 agent 会话')),
          h(ResponseCard, { caseId: detail.id, onError, onNotice, caseState: detail.state }),
          h(FeedbackCard, {
            caseId: detail.id,
            onError,
            onNotice,
            onSend: goal => setInput(goal),
          }),
          h('div', { className: 'pa-sec', style: { marginBottom: 10 } },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), 'FIG. 04 / 修改意见裁决',
              h('span', { className: 'act' }, plan?.items?.length ? `${plan.items.length} 条 · 高 ${plan.summary?.high ?? 0}` : '待生成')),
            !plan?.items?.length
              ? h('div', null,
                h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
                  '还没有意见。让 Agent 先审一遍，它会列出可追踪的待办（严重度 / 改哪里 / 怎么改 / 依据）。'),
                h('button', { className: 'pa-ghost', onClick: askRevisions }, '让 Agent 提修改意见'))
              : h('div', null,
                ...plan.items.map(item => {
                  const decided = decisionOf(item.id)
                  const color = item.severity === '高' ? '#ef4444' : item.severity === '中' ? '#f59e0b' : '#10b981'
                  return h('div', {
                    key: item.id,
                    style: {
                      border: `1px solid ${T.border}`, borderLeft: `3px solid ${color}`, borderRadius: 9,
                      padding: '8px 10px', marginBottom: 6, background: T.bg,
                    },
                  },
                    h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 3 } },
                      h('span', { className: 'pa-chip', style: { fontSize: 9.5, color, borderColor: `${color}66` } }, item.severity),
                      h('span', { style: { fontSize: 12.5, fontWeight: 650 } }, item.title),
                      item.target ? h('span', { className: 'pa-chip', style: { fontSize: 9.5 } }, item.target) : null,
                      decided
                        ? h('span', {
                          className: `pa-chip ${decided === 'ADOPTED' ? 'ok' : decided === 'IGNORED' ? 'warn' : ''}`,
                          style: { fontSize: 9.5, marginLeft: 'auto' },
                        }, decided === 'ADOPTED' ? '已采纳' : decided === 'IGNORED' ? '已忽略' : '我来改')
                        : null),
                    h('div', { style: { fontSize: 11.5, lineHeight: 1.7 } }, item.suggestion),
                    item.why ? h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 2 } }, `依据：${item.why}`) : null,
                    h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
                      h('button', {
                        className: 'pa-ghost', style: { padding: '2px 9px', fontSize: 10.5 },
                        disabled: Boolean(revBusy), onClick: () => decide(item.id, 'ADOPTED'),
                      }, '采纳'),
                      h('button', {
                        className: 'pa-ghost', style: { padding: '2px 9px', fontSize: 10.5 },
                        disabled: Boolean(revBusy), onClick: () => decide(item.id, 'SELF'),
                      }, '我来改'),
                      h('button', {
                        className: 'pa-ghost', style: { padding: '2px 9px', fontSize: 10.5 },
                        disabled: Boolean(revBusy), onClick: () => decide(item.id, 'IGNORED'),
                      }, '忽略')))
                }),
                h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
                  h('button', {
                    className: 'pa-primary', disabled: Boolean(revBusy),
                    onClick: buildTask,
                  }, revBusy === 'build' ? '生成中…' : '把采纳的交给 Agent'),
                  h('span', { style: { fontSize: 10.5, color: T.sub } }, '生成一条指令填进输入框，确认后发送')))),
          h('div', {
            ref: logRef,
            role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions text', 'aria-label': '办案对话与执行轨迹',
            style: { flex: 1, overflow: 'auto', minHeight: 220, maxHeight: 460, paddingRight: 4, scrollPaddingBottom: 24 },
          },
            !loaded
              ? h('div', { style: { fontSize: 11.5, color: T.sub } }, '加载中…')
              : messages.length
                ? messages.map((item, index) => bubble(item.role, item.content, { key: item.id ?? index }))
                : h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.8 } },
                  '还没有对话。直接说你要做什么，比如「把这段实验记录整理成 Idea 卡」。'),
            live.filter(event => ['tool_start', 'tool_end', 'stage'].includes(event.type)).map(traceLine)),
          chatError
            ? h('div', {
              className: 'pa-banner err', role: 'alert',
              style: { marginTop: 8, display: 'flex', gap: 8, alignItems: 'flex-start' },
            },
              h('span', { style: { flex: 1, wordBreak: 'break-word' } }, chatError),
              h('button', {
                className: 'pa-ghost', style: { padding: '4px 10px', flex: '0 0 auto' },
                onClick: () => setChatError(''),
              }, '关闭'))
            : null,
          h('div', { style: { display: 'flex', gap: 8, marginTop: 8, flexShrink: 0 } },
            h('textarea', {
              className: 'pa-fld',
              rows: 2,
              style: { flex: 1, resize: 'vertical', lineHeight: 1.6, minHeight: 56 },
              placeholder: running ? 'Agent 正在思考…' : '继续说…（Ctrl+Enter 发送，与主界面一致）',
              value: input,
              disabled: running,
              onChange: event => setInput(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  send()
                }
              },
            }),
            h('button', {
              className: 'pa-primary',
              style: { alignSelf: 'flex-end', minHeight: 36, padding: '8px 14px' },
              disabled: running || !input.trim(),
              onClick: send,
            }, running ? '执行中…' : '发送'))),
      )
    }

    /** 交底书面板：按章节阅读、就地编辑、导出、对比版本。 */
    /** 九点候选：让 Agent 出候选值，人点选后写进素材或直接成文。 */
    // 每个案件自动生成只做一次（页面生命周期内），防止重挂载导致反复调用模型
    const NINE_AUTO_DONE = new Set()

    /** 来信提醒卡（P4）：拉取 IMAP 未读，展示在 Agent 处理流顶部。 */
    function InboxCard({ caseId, onReload }) {
      const [messages, setMessages] = React.useState([])
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [hidden, setHidden] = React.useState({})

      const refresh = React.useCallback(async (fetchFirst = false) => {
        try {
          if (fetchFirst) await api.post('/kernel/api/mail/fetch', { limit: 10 }).catch(() => null)
          const data = await api.get('/kernel/api/inbox?unprocessed=1&limit=5')
          setMessages(Array.isArray(data?.messages) ? data.messages : [])
        } catch { /* 未配置 IMAP 时静默 */ }
      }, [])

      React.useEffect(() => { refresh(true) }, [refresh])
      React.useEffect(() => {
        // 优先实时：SSE 收到 new 就刷新；不支持时退回 60s 轮询
        if (typeof window !== 'undefined' && typeof window.EventSource === 'function') {
          let source
          try {
            source = new window.EventSource('/api/patent-agent/inbox/stream')
          } catch { source = null }
          if (source) {
            source.onmessage = event => {
              try {
                const payload = JSON.parse(event.data)
                if (payload.type === 'new') refresh(false)
              } catch { /* ignore */ }
            }
            return () => { try { source.close() } catch { /* ignore */ } }
          }
        }
        const timer = setInterval(() => refresh(true), 60_000)
        return () => clearInterval(timer)
      }, [refresh])

      const visible = messages.filter(item => !hidden[item.id])
      if (!visible.length) return null

      const ingest = id => async () => {
        setBusy(String(id))
        setNotice('')
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/inbox/${id}/ingest`, {})
          const merged = Array.isArray(result?.attachments?.used) ? result.attachments.used.length : 0
      const skipped = Array.isArray(result?.attachments?.skipped) ? result.attachments.skipped.length : 0
      const suffix = merged ? '（含 ' + merged + ' 个附件' + (skipped ? '，跳过 ' + skipped + ' 个' : '') + '）' : ''
      setNotice((result?.result?.summary ? '已解析：' + result.result.summary : '已解析成修改意见') + suffix)
          setHidden(current => ({ ...current, [id]: true }))
          onReload?.()
        } catch (error) {
          setNotice(error.message)
        } finally {
          setBusy('')
        }
      }

      return h('section', { className: 'pa-inbox' },
        h('div', { className: 'pa-inbox-h' },
          h('span', { className: 'pa-inbox-dot' }),
          h('span', { className: 'pa-inbox-t' }, `收到 ${visible.length} 封律师来信`)),
        ...visible.map(item => h('div', { key: item.id, className: 'pa-inbox-row' },
          h('div', { className: 'pa-inbox-main' },
            h('span', { className: 'pa-inbox-subject' }, item.subject || '（无主题）'),
            h('span', { className: 'pa-inbox-meta' }, `${item.from_addr} · ${String(item.received_at || '').slice(0, 25)}`)),
          h('button', {
            className: 'pa-ghost', disabled: busy === String(item.id), onClick: ingest(item.id),
          }, busy === String(item.id) ? '解析中…' : '解析为意见'),
          h('button', {
            className: 'pa-ghost',
            onClick: () => setHidden(current => ({ ...current, [item.id]: true })),
          }, '忽略'))),
        notice ? h('div', { className: 'pa-inbox-note' }, notice) : null)
    }

    /** 发送确认卡（P3）：交接包就绪度、可改收件人、确认后真发。 */
    function SendCard({ caseId, onReload }) {
      const [pkg, setPkg] = React.useState(null)
      const [to, setTo] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [saveAgency, setSaveAgency] = React.useState(false)
      const [agencyName, setAgencyName] = React.useState('')
      const [questions, setQuestions, clearQuestions] = useDraft(`send:${caseId}:questions`, ['', '', ''])
      const [allowNoDrawings, setAllowNoDrawings] = React.useState(false)
      const [allowNoQuestions, setAllowNoQuestions] = React.useState(false)

      const load = React.useCallback(async () => {
        try {
          const [data, check] = await Promise.all([
            api.get(`/kernel/api/cases/${caseId}/handoff`),
            api.get(`/kernel/api/cases/${caseId}/handoff/check`).catch(() => null),
          ])
          const stored = data?.package ?? null
          // 组件就绪度以实时检查为准：生成检索报告后不必重新组装就能变绿
          const fresh = check && check.components && typeof check.components === 'object' ? check : null
          setPkg(stored && fresh ? { ...stored, components: fresh, completeness: Number(fresh.completeness ?? 0) } : stored)
        } catch { setPkg(null) }
      }, [caseId])
      React.useEffect(() => { load() }, [load])

      const run = async (key, action) => {
        setBusy(key); setNotice('')
        try { await action() } catch (error) { setNotice(error.message) } finally { setBusy('') }
      }

      const ready = Number(pkg?.completeness ?? 0) >= 5
      const pending = Object.entries(pkg?.components?.components ?? {})
        .filter(([, item]) => !item?.ready).map(([, item]) => item?.label).filter(Boolean)
      const needsReport = pkg?.components?.components?.search_report?.ready === false

      const autoSearch = () => run('auto-search', async () => {
        const result = await api.post(`/kernel/api/cases/${caseId}/search/auto`, {})
        if (!result?.ok) throw new Error(result?.error ?? '自动检索失败')
        setNotice(result.warning ?? `已检索 ${result.imported} 条并生成检索报告`)
        await load()
        await onReload?.()
      })

      const assemble = () => run('assemble', async () => {
        const filled = questions.map(item => String(item).trim()).filter(Boolean)
        const result = await api.post(`/kernel/api/cases/${caseId}/handoff`, { questions: filled, allow_missing_drawings: allowNoDrawings, allow_missing_questions: allowNoQuestions })
        setNotice(result?.note ?? '交接包已组装')
        await load()
      })

      const uploadDrawings = async event => {
        const files = Array.from(event.target.files ?? []).slice(0, 6)
        event.target.value = ''
        if (!files.length) return
        const encoded = []
        for (const file of files) {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result ?? ''))
            reader.onerror = () => reject(new Error('读取文件失败'))
            reader.readAsDataURL(file)
          })
          encoded.push({ name: file.name, mime: file.type || 'image/png', data })
        }
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/drawings`, { files: encoded })
          setNotice(`已上传 ${result?.count ?? encoded.length} 张附图，并写入交底书「附图说明」`)
          await load()
        } catch (error) {
          setNotice(error.message)
        }
      }

      const send = () => run('send', async () => {
        if (!pkg?.id) throw new Error('还没有交接包')
        if (!to.trim()) throw new Error('请填写收件人')
        const post = extra => api.post(`/kernel/api/cases/${caseId}/handoff/${pkg.id}/send`, { to: to.trim(), ...extra })
        let result = await post({})
        if (result?.ok === false && result.mode === 'ALREADY_SENT') {
          // 只有"同一版本、同一收件人"才会走到这里；换人发不会触发
          if (!askConfirm(`${result.error}\n\n确定再发一份给 ${to.trim()} 吗？`)) {
            setNotice('已取消重发')
            return
          }
          result = await post({ resend: true })
        }
        if (result?.ok === false) throw new Error(result.error ?? '发送失败')
        if (saveAgency && to.trim()) {
          await api.post('/kernel/api/agencies', { name: agencyName.trim() || to.trim(), agent: '', email: to.trim(), specialties: [] })
            .catch(() => { /* 登记代理所失败不影响"已发送"这一事实 */ })
        }
        setNotice(`已发送至 ${to.trim()}，等待回复`)
        clearQuestions()
        await load()
        onReload?.()
      })

      if (!pkg) {
        return h('div', { className: 'pa-send-empty' },
          h('span', null, '还没有交接包。交底书定稿后可组装。'),
          h('button', { className: 'pa-primary', style: { marginLeft: 'auto' }, disabled: busy === 'assemble', onClick: assemble },
            busy === 'assemble' ? '组装中…' : '组装交接包'))
      }

      return h('section', { className: 'pa-send' },
        h('div', { className: 'pa-send-h' },
          h('span', { className: 'pa-send-t' }, '发送给代理律师'),
          h('span', { className: 'pa-send-pill' }, '组件 ' + (pkg.completeness ?? 0) + '/5'),
          pkg.sent_at
            ? h('span', {
              className: 'pa-send-pill ok',
              title: pkg.sent_to ? `最近一次发送给 ${pkg.sent_to}` : '',
            }, `已发送 · ${String(pkg.sent_at).slice(5, 16)}`)
            : null,
          h('button', {
            className: 'pa-primary pa-send-send',
            disabled: busy === 'send' || !ready,
            title: ready ? '把交接包发给代理律师' : '还缺材料，凑齐 5 个组件后才能发送',
            onClick: send,
          }, busy === 'send' ? '发送中…' : '确认发送')),
        h('div', { className: 'pa-send-parts' },
          ...Object.entries(pkg.components?.components ?? {}).map(([key, item]) => h('span', {
            key, className: 'pa-send-part' + (item?.ready ? ' ok' : ''),
          }, (item?.ready ? '✓ ' : '○ ') + (item?.label ?? key)))),
        h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
          h('span', { style: { fontSize: 10.5, color: T.sub } },
            ready ? '组件已齐，可以直接发送' : '改了问题/附图后点这里刷新交接包'),
          h('button', {
            className: 'pa-ghost', style: { marginLeft: 'auto' }, disabled: Boolean(busy),
            onClick: assemble,
            title: '按当前填写重新组装交接包（更新组件就绪度）',
          }, busy === 'assemble' ? '更新中…' : '更新交接包')),
        h('div', { className: 'pa-send-questions' },
          h('div', { className: 'pa-send-qtitle' }, '希望代理人重点确认的 3 个问题',
            pkg.components?.components?.questions?.ready ? h('span', { className: 'pa-send-qok' }, '已填写') : null),
          ...questions.map((value, index) => h('input', {
            key: index,
            className: 'pa-fld pa-send-q',
            placeholder: '问题 ' + (index + 1) + '（可留空）',
            value,
            onChange: event => setQuestions(list => list.map((item, i) => (i === index ? event.target.value : item))),
          })),
          h('label', { className: 'pa-send-check' },
            h('input', {
              type: 'checkbox', checked: allowNoQuestions,
              onChange: event => setAllowNoQuestions(event.target.checked),
            }),
            h('span', null, '暂不写重点问题，直接发送（代理律师会自行提问）'))),
        h('div', { className: 'pa-send-drawings' },
          h('label', { className: 'pa-send-upload' },
            h('input', {
              type: 'file', accept: 'image/*', multiple: true,
              style: { display: 'none' },
              onChange: uploadDrawings,
            }),
            '上传附图'),
          h('label', { className: 'pa-send-check' },
            h('input', {
              type: 'checkbox', checked: allowNoDrawings,
              onChange: event => setAllowNoDrawings(event.target.checked),
            }),
            h('span', null, '不带附图，确认可以发送'))),
        h('div', { className: 'pa-send-row' },
          h('span', { className: 'pa-send-k' }, '收件人'),
          h('input', { className: 'pa-fld pa-send-input', placeholder: 'ip@lawfirm.com（可临时改）', value: to, onChange: event => setTo(event.target.value) })),
        h('div', { className: 'pa-send-extra' },
          h('label', { className: 'pa-send-check' },
            h('input', { type: 'checkbox', checked: saveAgency, onChange: event => setSaveAgency(event.target.checked) }),
            h('span', null, '发送后保存为常用代理所')),
          saveAgency
            ? h('input', { className: 'pa-fld pa-send-input', placeholder: '代理所名称（可选）', value: agencyName, onChange: event => setAgencyName(event.target.value) })
            : null),
        !ready && pending.length
          ? h('div', { className: 'pa-send-warn' }, '还缺：' + pending.join('、'),
            h('div', { className: 'pa-send-how' },
              h('div', null, '· 检索报告（必须真报告，检索计划不算）：先在「数据 → 国知局批量数据」导入日包，让 Agent 本地检索；或配 EPO OPS 自动检索；也可导入公开号清单'),
              h('div', null, '· 附图：在交底书「附图说明」章节写清楚，或让 Agent 补充'),
              h('div', null, '· 3 个问题：填在上面三个输入框，再点一次「组装交接包」')),
            needsReport
              ? h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
                h('button', {
                  className: 'pa-primary', disabled: Boolean(busy),
                  onClick: autoSearch,
                  title: '自动执行：生成检索计划 → 本地库/EPO 检索 → 生成检索报告',
                }, busy === 'auto-search' ? '检索并生成中…' : '一键检索并生成报告'))
              : null)
          : null,
        notice ? h('div', { className: 'pa-send-note' }, notice) : null)
    }

    /** 交底书文档卡：在会话里阅读、改章节、定稿（P2）。 */
    function DocumentCard({ caseId, onReload, canSign = true, signed = false, signHint = '', nextStep = null }) {
      const [doc, setDoc] = React.useState(null)
      const [chapter, setChapter] = React.useState('technical_field')
      const [editing, setEditing] = React.useState(false)
      const [buffer, setBuffer] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [error, setError] = React.useState('')

      const CHAPTERS = [
        ['technical_field', '技术领域'],
        ['background', '背景技术'],
        ['invention_content', '发明内容'],
        ['embodiments', '具体实施方式'],
        ['drawings', '附图说明'],
      ]

      const load = React.useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/artifacts?kind=disclosure`)
          setDoc(data?.artifact ?? null)
          setError('')
        } catch (cause) {
          // 接口失败 ≠ 没有交底书：保留旧内容并报错，避免用户以为"还没生成"而重复烧模型
          setError(cause.message)
        }
      }, [caseId])
      React.useEffect(() => { load() }, [load])

      const run = async (key, action) => {
        setBusy(key); setNotice(''); setError('')
        try { await action() } catch (cause) { setError(cause.message) } finally { setBusy('') }
      }

      /** 切章节 / 取消前，若有未保存改动先确认，避免静默丢弃整段重写 */
      const currentValue = () => String((doc?.content ?? {})[chapter] ?? '')
      const dirty = () => editing && buffer !== currentValue()
      const leaveEditing = confirmText => !dirty() || askConfirm(`${confirmText}\n\n未保存的改动会丢失，继续吗？`)

      if (!doc) {
        return h('div', { className: 'pa-doc-empty', style: { padding: '6px 2px' } },
          '还没有交底书。勾完九点后我就能起草。')
      }

      const content = doc.content ?? {}
      const current = CHAPTERS.find(([key]) => key === chapter) ?? CHAPTERS[0]
      const value = String(content[current[0]] ?? '')

      const save = () => run('save', async () => {
        const next = { ...content, [current[0]]: buffer }
        await api.post(`/kernel/api/cases/${caseId}/artifacts`, { kind: 'disclosure', content: next })
        setEditing(false)
        await load()
        setNotice('已保存为新版本')
        onReload?.()
      })

      const sign = () => run('sign', async () => {
        await api.post(`/kernel/api/cases/${caseId}/gates`, {
          gate: 'DISCLOSURE_SIGN', decision: 'PASS', note: '在会话文档卡中定稿',
        })
        setNotice('已签署「交底书签署」门')
        onReload?.()
      })

      return h('section', { className: 'pa-doc-card v3-card' },
        h('div', { className: 'v3-card-h' },
          h('span', { className: 'v3-card-t' }, content.title || '技术交底书'),
          h('span', { className: 'v3-tag', 'data-kind': canSign ? 'wait' : 'ok' }, canSign ? '待你定稿' : '已定稿'),
          h('span', { className: 'v3-card-aside' }, 'v' + doc.version)),
        h('div', { className: 'v3-tabs', role: 'tablist', 'aria-label': '交底书章节' },
          ...CHAPTERS.map(([key, label]) => h('button', {
            key, className: 'v3-tab', role: 'tab',
            'aria-selected': key === chapter ? 'true' : 'false',
            onClick: () => {
              if (key === chapter) return
              if (!leaveEditing(`切到「${label}」章节`)) return
              setChapter(key); setEditing(false)
            },
          }, label))),
        h('div', { className: 'v3-doc' },
          editing
            ? h('textarea', {
              className: 'pa-fld', rows: 8, style: { width: '100%', lineHeight: 1.9 },
              value: buffer, onChange: event => setBuffer(event.target.value),
            })
            : h('div', { className: 'pa-doc-card-p' }, value || '（这一章还没写）')),
        h('div', { className: 'pa-doc-card-foot' },
          editing
            ? [
              h('button', { key: 'ok', className: 'pa-primary', disabled: busy === 'save', onClick: save },
                busy === 'save' ? '保存中…' : '保存'),
              h('button', { key: 'no', className: 'pa-ghost', onClick: () => {
                if (!leaveEditing('取消这一章的编辑')) return
                setEditing(false)
              } }, '取消'),
            ]
            : [
              signed
                ? h('span', { key: 'note', className: 'pa-doc-card-note' }, '已签署')
                : canSign
                  ? h('button', { key: 'sign', className: 'pa-primary', disabled: busy === 'sign', onClick: sign },
                    busy === 'sign' ? '签署中…' : '定稿并签署')
                  : nextStep
                    ? h('button', { key: 'next', className: 'pa-primary', onClick: () => nextStep.onClick?.() }, nextStep.label)
                    : h('span', { key: 'note', className: 'pa-doc-card-note' }, signHint || '当前阶段不能签署交底书'),
              h('button', {
                key: 'edit', className: 'pa-ghost',
                onClick: () => { setBuffer(value); setEditing(true) },
              }, '只重写这一章'),
              h('span', { key: 'sp', style: { marginLeft: 'auto' } }),
              h('button', { key: 'exp', className: 'pa-ghost', onClick: () => downloadFile(`${PREFIX}/kernel/api/cases/${caseId}/export/disclosure.docx`, `disclosure-${caseId}.docx`).catch(cause => setError(`导出失败：${cause.message}`)) }, '导出 Word'),
            ],
          error ? h('span', { key: 'err', className: 'pa-doc-card-note', style: { color: '#B94E26' }, role: 'alert' }, error) : null,
          notice ? h('span', { className: 'pa-doc-card-note' }, notice) : null))
    }
    /** 对话气泡：Agent 问候 + 历史消息 + 本轮输出，逐条带入场动画。 */
    /** 把 Agent 的 markdown 文本拆成块：标题行、列表、段落。 */
    function splitReplyBlocks(source) {
      const blocks = []
      let list = []
      const flushList = () => {
        if (!list.length) return
        blocks.push({ type: 'ul', items: list })
        list = []
      }
      for (const rawLine of String(source ?? '').split(/\r?\n/)) {
        const line = rawLine.trimEnd()
        if (!line.trim()) { flushList(); continue }
        if (/^[-*]\s+/.test(line)) { list.push(line.replace(/^[-*]\s+/, '')); continue }
        flushList()
        const heading = line.match(/^(?:\*\*)?\s*(\d+[\.、]\s*[^*]+?)\s*(?:\*\*)?$/)
        if (/^\*\*.+\*\*$/.test(line) || /^#{1,4}\s+/.test(line) || heading) {
          blocks.push({ type: 'h', text: line.replace(/^#{1,4}\s+/, '').replace(/^\*\*|\*\*$/g, '') })
          continue
        }
        blocks.push({ type: 'p', text: line })
      }
      flushList()
      return blocks
    }

    /** 行内 markdown：**粗体**、`代码`。返回 React 节点数组。 */
    function inlineMarkdown(text) {
      const nodes = []
      const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g
      let last = 0
      let match
      let index = 0
      while ((match = pattern.exec(String(text ?? ''))) !== null) {
        if (match.index > last) nodes.push(String(text).slice(last, match.index))
        if (match[1] !== undefined) nodes.push(h('b', { key: 'b-' + index }, match[1]))
        else nodes.push(h('code', { key: 'c-' + index }, match[2]))
        last = match.index + match[0].length
        index += 1
      }
      if (last < String(text ?? '').length) nodes.push(String(text).slice(last))
      return nodes
    }

    /** Agent 回复卡：卡头摘要 + markdown 正文 + 折叠。 */
    function AgentReply({ content, meta, defaultCollapsed = true }) {
      const blocks = splitReplyBlocks(content)
      const [expanded, setExpanded] = React.useState(!defaultCollapsed)
      const canFold = blocks.length > 3
      const shown = expanded || !canFold ? blocks : blocks.slice(0, 3)
      const rest = blocks.length - shown.length
      return h('div', { className: 'pa-msg-body' },
        h('div', { className: 'pa-msg-h' },
          h('span', { className: 'who' }, 'Agent'),
          meta ? h('span', { className: 'meta' }, meta) : null),
        h('div', { className: 'pa-msg-text' },
          ...shown.map((block, index) => {
            if (block.type === 'ul') return h('ul', { key: 'ul-' + index }, ...block.items.map((item, itemIndex) => h('li', { key: itemIndex }, ...inlineMarkdown(item))))
            if (block.type === 'h') return h('div', { key: 'h-' + index, className: 'md-h' }, ...inlineMarkdown(block.text))
            return h('p', { key: 'p-' + index }, ...inlineMarkdown(block.text))
          })),
        canFold
          ? h('button', {
            className: 'pa-msg-more',
            onClick: () => setExpanded(value => !value),
          }, expanded ? '收起' : (rest > 0 ? '展开全文（还有 ' + rest + ' 段）' : '展开全文'))
          : null)
    }

    /** 编排中进度条：替换输入条，逐条点亮工具。 */
    function RunProgress({ steps, elapsed, nowLabel, cancelling, onCancel }) {
      const tools = (steps ?? []).filter(step => step.kind === 'tool')
      const done = tools.filter(step => step.ok !== null).length
      const recent = tools.slice(-4)
      return h('div', { className: 'pa-run' },
        h('div', { className: 'pa-run-h' },
          h('span', { className: 'pulse', 'aria-hidden': 'true' }),
          h('span', null, 'Agent 正在编排'),
          h('span', { className: 'time' }, String(elapsed ?? 0).padStart(2, '0') + 's')),
        h('div', { className: 'pa-run-bar', role: 'progressbar' },
          ...Array.from({ length: Math.max(6, tools.length || 6) }, (_, index) => h('i', {
            key: index,
            'data-on': index < done ? '1' : (index === done ? 'now' : '0'),
          }))),
        h('div', { className: 'pa-run-now' }, nowLabel || '思考中'),
        recent.length
          ? h('div', { className: 'pa-run-steps' }, ...recent.map((step, index) => h('div', {
            key: index,
            className: 'pa-run-step' + (step.ok === null ? ' now' : ''),
          },
            h('span', { className: 'st' }, step.ok === null ? '◐' : (step.ok ? '✓' : '✕')),
            h('span', { className: 'nm' }, step.label || step.name),
            h('span', { className: 'dt' }, step.ok === null ? '执行中' : '完成'))))
          : h('div', { className: 'pa-run-step now' }, h('span', { className: 'st' }, '◐'), h('span', { className: 'nm' }, '准备中')),
        h('div', { className: 'pa-run-f' },
          h('span', { className: 'hint' }, '可以切到别的案件，回来后进度还在'),
          h('button', { className: 'pa-run-cancel', disabled: Boolean(cancelling), onClick: onCancel },
            cancelling ? '正在取消…' : '取消')))
    }

    function ChatBubbles({ messages, lastReply, greeting, replyMeta, thinking }) {
      const list = Array.isArray(messages) ? messages.slice(-12) : []
      const rows = []
      if (!list.length && greeting) {
        rows.push({ key: 'greeting', role: 'assistant', content: greeting, fresh: true })
      }
      for (const item of list) {
        rows.push({
          key: `m-${item.id ?? rows.length}`,
          role: item.role === 'user' ? 'user' : 'assistant',
          content: String(item.content ?? ''),
        })
      }
      if (lastReply) {
        rows.push({ key: 'last-reply', role: 'assistant', content: String(lastReply), fresh: true, meta: replyMeta })
      }
      if (thinking) rows.push({ key: 'thinking', role: 'assistant', thinking: true })
      if (!rows.length) return null

      return h('div', {
        className: 'pa-chat',
        role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions text', 'aria-label': '案件对话',
      },
        ...rows.map(row => h('div', {
          key: row.key,
          className: `pa-msg ${row.role}${row.fresh ? ' fresh' : ''}${row.thinking ? ' thinking' : ''}`,
        },
          row.role === 'user'
            ? h('span', { className: 'pa-msg-avatar', 'aria-hidden': 'true' }, '我')
            : h('img', { className: 'pa-msg-avatar', src: BOT_SVG, alt: '', 'aria-hidden': 'true' }),
          row.role === 'user'
            ? h('div', { className: 'pa-msg-body' },
              h('div', { className: 'pa-msg-h' }, h('span', { className: 'who' }, '我')),
              h('div', { className: 'pa-msg-text' }, row.content))
            : row.thinking
              ? h('div', { className: 'pa-msg-body pa-msg-thinking' }, thinking)
              : h(AgentReply, { content: row.content, meta: row.meta }))))
    }

    /** 某个环节应该出现的卡片（顺序即渲染顺序）。纯函数，测试可直接断言。 */
