    function BoardPane({ cases, detailById, reload, onOpenCase }) {
      const [archived, setArchived] = React.useState([])
      const [busyArchive, setBusyArchive] = React.useState(0)
      const loadArchived = React.useCallback(async () => {
        try {
          const data = await api.get('/kernel/api/cases?include_archived=1')
          const all = Array.isArray(data?.cases) ? data.cases : []
          setArchived(all.filter(item => item.archived))
        } catch { setArchived([]) }
      }, [])
      React.useEffect(() => { loadArchived() }, [loadArchived])
      const restore = async id => {
        setBusyArchive(id)
        try {
          await api.post(`/kernel/api/cases/${id}/unarchive`, {})
          await loadArchived()
          await reload?.()
        } finally { setBusyArchive(0) }
      }
      const total = cases.length
      const [deleting, setDeleting] = React.useState(0)
      const [message, setMessage] = React.useState('')
      const [deleteError, setDeleteError] = React.useState('')
      const byState = {}
      for (const item of cases) byState[item.state] = (byState[item.state] ?? 0) + 1
      const states = ['IDEA', 'SCREEN', 'DISCLOSURE', 'AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED']
      const withGates = cases.filter(item => (item.gates ?? []).some(gate => gate.status === 'SIGNED')).length
      return h('div', { className: 'pa-pane' },
        h('div', { className: 'pa-kpis' },
          h('div', { className: 'pa-kpi' }, h('div', { className: 'n' }, String(total)), h('div', { className: 'l' }, '在办案件')),
          h('div', { className: 'pa-kpi' }, h('div', { className: 'n' }, String(byState.DISCLOSURE ?? 0)), h('div', { className: 'l' }, '处于交底书阶段')),
          h('div', { className: 'pa-kpi' }, h('div', { className: 'n' }, String(byState.CLOSED ?? 0)), h('div', { className: 'l' }, '已结案')),
          h('div', { className: 'pa-kpi' }, h('div', { className: 'n' }, String(withGates)), h('div', { className: 'l' }, '已签过 Gate'))),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '状态分布',
            h('span', { className: 'act' }, '按内核状态机')),
          ...states.map(state => {
            const count = byState[state] ?? 0
            const width = total ? Math.max(2, Math.round((count / total) * 100)) : 0
            return h('div', { key: state, className: 'pa-funnel-row' },
              h('span', { className: 'nm' }, state),
              h('span', { className: 'pa-funnel-bar' },
                h('i', { style: { width: `${width}%`, background: `linear-gradient(90deg, ${STATE_COLOR[state]}, ${STATE_COLOR[state]}99)` } })),
              h('span', { style: { width: 26, textAlign: 'right', fontFamily: 'ui-monospace, monospace', fontSize: 11 } }, String(count)))
          })),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '案件列表',
            h('span', { className: 'act' }, `${cases.length} 个`)),
          deleteError ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginBottom: 10 } }, deleteError) : null,
          message ? h('div', { className: 'pa-banner ok', style: { marginBottom: 10 } }, message) : null,
          cases.length
            ? h('div', { className: 'pa-case-list' }, ...cases.map(item => h('div', { key: item.id, className: 'pa-case-row' },
              h('span', { className: 'pa-case-id' }, `#${item.id}`),
              h('span', { className: 'pa-case-name' }, item.title || '（未命名）'),
              h(StateChip, { state: item.state }),
              h('span', { className: 'pa-case-date' }, String(item.created_at ?? '').slice(0, 10)),
              h('button', { className: 'pa-ghost', onClick: () => onOpenCase?.(item.id) }, '打开'),
              h('button', {
                className: 'pa-ghost danger',
                disabled: deleting === item.id,
                onClick: async () => {
                  const ok = askConfirm(`删除案件 #${item.id}「${item.title || ''}」？` + '\n\n' + '会同时删除该案的素材、产物、门记录与期限，且不可恢复。')
                  if (!ok) return
                  setDeleting(item.id)
                  setMessage('')
                  setDeleteError('')
                  try {
                    await api.del(`/kernel/api/cases/${item.id}`, { confirm: true })
                    setMessage(`已删除案件 #${item.id}`)
                    // 案件编号会被回收复用：清掉按 id 缓存的上一个案件的轨迹与草稿，
                    // 否则同 id 的新案件会显示已删案件的流程（表现为"卡在上一个流程点"）。
                    try {
                      uiCache.launches.delete(String(item.id))
                      uiCache.drafts.delete('chat:' + item.id)
                    } catch { /* 缓存清理失败不影响删除 */ }
                    await reload?.()
                  } catch (error) {
                    setDeleteError(error.message)
                  } finally {
                    setDeleting(0)
                  }
                },
              }, deleting === item.id ? '删除中…' : '删除'))))
            : h('div', { className: 'pa-doc-empty' }, '还没有案件。')),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '已归档',
            h('span', { className: 'act' }, archived.length ? archived.length + ' 个 · 可恢复' : '没有归档案件')),
          archived.length
            ? h('div', { className: 'pa-case-list' }, ...archived.map(item => h('div', { key: item.id, className: 'pa-case-row' },
              h('span', { className: 'pa-case-id' }, '#' + item.id),
              h('span', { className: 'pa-case-name' }, item.title || '（未命名）'),
              h(StateChip, { state: item.state }),
              h('span', { className: 'pa-case-date' }, String(item.updated_at ?? item.created_at ?? '').slice(0, 10)),
              h('button', {
                className: 'pa-ghost',
                disabled: busyArchive === item.id,
                onClick: () => restore(item.id),
              }, busyArchive === item.id ? '恢复中…' : '恢复'))))
            : h('div', { className: 'pa-doc-empty' }, '没有归档案件。归档只是从左侧隐藏，不会删数据。')),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '说明'),
          h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.8 } },
            '看板数据全部来自内核 SQLite；插件不存任何案件数据。质量度量（授权率、返工轮次）需要真实在审数据，未采集前不展示臆测值。')),
      )
    }

    /* --------------------------------------------------------------- kernel */

    function KernelPane({ kernel, onRestart, busy }) {
      const connected = Boolean(kernel && kernel.connected)
      const meta = (kernel && kernel.meta) || {}
      return h('div', { className: 'pa-pane' },
        h('div', { className: `pa-banner ${connected ? 'ok' : 'warn'}` },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontWeight: 700, marginBottom: 3 } },
              connected ? '内核已连接（唯一数据源）' : '内核没有运行'),
            h('div', { style: { color: T.sub } },
              connected
                ? `${kernel.baseURL} · 模式 ${kernel.mode} · 模型 ${kernel.health?.model || '—'} · 库 ${kernel.health?.db || '—'}`
                : `${(kernel && kernel.error) || '等待启动'} · 目录 ${(kernel && kernel.kernelDir) || '未找到'}`)),
          h('button', { className: 'pa-ghost', disabled: Boolean(busy), onClick: onRestart }, busy ? '重启中…' : '重启内核')),
        connected
          ? h('div', { className: 'pa-grid2' },
            h('div', { className: 'pa-sec' },
              h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '状态机'),
              h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
                ...(meta.states ?? []).map(state => h(StateChip, { key: state, state })))),
            h('div', { className: 'pa-sec' },
              h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), 'Gate'),
              ...Object.entries(meta.gates ?? {}).map(([key, label]) => h('div', {
                key,
                style: { display: 'flex', gap: 8, fontSize: 11.5, padding: '3px 0' },
              },
                h('span', { style: { fontFamily: 'ui-monospace, monospace', color: '#b45309', fontSize: 10 } }, key),
                h('span', { style: { color: T.sub } }, String(label))))))
          : null,
        (kernel && kernel.log && kernel.log.length)
          ? h('div', { className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '进程日志'),
            h('div', { style: { fontFamily: 'ui-monospace, monospace', fontSize: 10.5, color: T.sub, lineHeight: 1.7, whiteSpace: 'pre-wrap' } },
              kernel.log.join('\n')))
          : null,
      )
    }

    /* ------------------------------------------------------------- settings */

    function ProviderPanel() {
      const [providers, setProviders] = useState([])
      const [activeId, setActiveId] = useState(null)
      const [form, setForm] = useState({ name: 'DeepSeek', baseURL: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: '' })
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      const load = useCallback(async () => {
        try {
          const data = await api.get('/state')
          setProviders(data.providers ?? [])
          setActiveId(data.activeProviderId ?? null)
        } catch (cause) {
          setError(cause.message)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const add = async () => {
        setError('')
        setNotice('')
        if (!form.name.trim() || !form.model.trim() || !form.apiKey.trim()) {
          setError('名称、模型、API Key 都要填')
          return
        }
        setBusy('add')
        try {
          await api.post('/providers', form)
          setForm({ ...form, apiKey: '' })
          setNotice('已添加并设为当前。重启内核后新模型才生效。')
          await load()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const test = async id => {
        setBusy(`test:${id}`)
        setError('')
        setNotice('')
        try {
          const result = await api.post('/providers/test', { id })
          if (result.ok) setNotice(`连通正常：${result.latencyMs} ms，返回「${result.sample}」`)
          else setError(result.error || '测试失败')
          await load()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const activate = async id => {
        try {
          await api.post('/providers/activate', { id })
          setNotice('已设为当前。重启内核后生效。')
          await load()
        } catch (cause) { setError(cause.message) }
      }

      const remove = async id => {
        try {
          await api.post('/providers/delete', { id })
          await load()
        } catch (cause) { setError(cause.message) }
      }

      return h('div', { style: { display: 'grid', gap: 12 } },
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '模型 API',
            h('span', { className: 'act' }, '内核按当前 API 启动')),
          h('div', { style: { fontSize: 11, color: T.sub, marginBottom: 10 } },
            '任何 OpenAI 兼容接口。Key 只存本机配置文件，不进 profile；内核启动时通过环境变量注入。'),
          h('div', { className: 'pa-grid2' },
            h('input', {
              className: 'pa-fld', placeholder: '名称', value: form.name,
              onChange: event => setForm({ ...form, name: event.target.value }),
            }),
            h('input', {
              className: 'pa-fld', placeholder: '模型，如 deepseek-chat', value: form.model,
              onChange: event => setForm({ ...form, model: event.target.value }),
            })),
          h('input', {
            className: 'pa-fld', style: { marginTop: 6 }, placeholder: 'Base URL，如 https://api.deepseek.com', value: form.baseURL,
            onChange: event => setForm({ ...form, baseURL: event.target.value }),
          }),
          h('input', {
            className: 'pa-fld', style: { marginTop: 6 }, type: 'password', placeholder: 'API Key（sk-...）', value: form.apiKey,
            onChange: event => setForm({ ...form, apiKey: event.target.value }),
          }),
          h('div', { className: 'pa-toolbar', style: { marginTop: 10 } },
            h('button', { className: 'pa-primary', disabled: busy === 'add', onClick: add }, busy === 'add' ? '添加中…' : '添加并使用')),
          error ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#ef4444' } }, error) : null,
          notice ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#10b981' } }, notice) : null),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), `已配置 ${providers.length} 个`),
          providers.length
            ? h('div', { style: { display: 'grid', gap: 8 } },
              ...providers.map(provider => h('div', {
                key: provider.id,
                style: {
                  display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                  padding: '8px 10px', borderRadius: 8, border: `1px solid ${provider.id === activeId ? '#7c5cff' : T.border}`,
                  background: T.bg,
                },
              },
                h('div', { style: { flex: '1 1 200px', minWidth: 0 } },
                  h('div', { style: { fontSize: 13, fontWeight: 600 } }, provider.name,
                    provider.id === activeId ? h('span', { style: { color: '#10b981', fontSize: 11, marginLeft: 8 } }, '● 使用中') : null),
                  h('div', { style: { fontSize: 11, color: T.sub, wordBreak: 'break-all' } },
                    `${provider.model} · ${provider.baseURL} · ${provider.keyHint || '无 key'}`),
                  provider.lastTest
                    ? h('div', { style: { fontSize: 11, color: provider.lastTest.ok ? '#10b981' : '#ef4444' } },
                      provider.lastTest.ok ? `上次测试 ${provider.lastTest.latencyMs} ms` : '上次测试失败')
                    : null),
                provider.id === activeId ? null : h('button', { className: 'pa-ghost', onClick: () => activate(provider.id) }, '设为当前'),
                h('button', { className: 'pa-ghost', disabled: busy === `test:${provider.id}`, onClick: () => test(provider.id) },
                  busy === `test:${provider.id}` ? '测试中…' : '测试'),
                h('button', { className: 'pa-ghost', onClick: () => remove(provider.id) }, '删除'))))
            : h('div', { style: { fontSize: 11.5, color: T.sub } }, '还没有 API。配置后内核才能调用模型。')),
      )
    }

    /* ------------------------------------------------------------- mail pane */

    /** 发信账户：服务器/端口/账号在这里，授权码在密码箱里。 */
    /** IMAP 收信配置：填服务器/账号/授权码，可测试连接并立即拉取。 */
    function ImapPanel() {
      const [state, setState] = React.useState(null)
      const [form, setForm] = React.useState({ host: '', port: '993', user: '', secret: '' })
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [error, setError] = React.useState('')
      const [allowlist, setAllowlist] = React.useState([])
      const [threads, setThreads] = React.useState([])
      const [newPattern, setNewPattern] = React.useState('')

      const loadAllowlist = React.useCallback(async () => {
        try {
          const data = await api.get('/mail/allowlist')
          setAllowlist(Array.isArray(data?.patterns) ? data.patterns : [])
          setThreads(Array.isArray(data?.threads) ? data.threads : [])
        } catch (cause) { setError(cause.message) }
      }, [])

      const load = React.useCallback(async () => {
        try {
          const data = await api.get('/mail/imap')
          setState(data)
          if (data?.host) setForm(current => ({ ...current, host: data.host, port: String(data.port ?? 993), user: '' }))
        } catch (cause) { setNotice(cause.message) }
      }, [])
      React.useEffect(() => { load() }, [load])
      React.useEffect(() => { loadAllowlist() }, [loadAllowlist])

      const run = async (key, action) => {
        setBusy(key); setNotice('')
        try { await action() } catch (error) { setNotice(error.message) } finally { setBusy('') }
      }

      const save = () => run('save', async () => {
        await api.post('/mail/imap', {
          host: form.host.trim(), port: Number(form.port) || 993, user: form.user.trim(), secret: form.secret,
        })
        setForm(current => ({ ...current, secret: '' }))
        setNotice('IMAP 已保存（授权码进密码箱）')
        await load()
      })

      const test = () => run('test', async () => {
        const result = await api.post('/mail/imap/test', {})
        setNotice(result?.ok ? `连接正常，收件箱 ${result.messages ?? 0} 封` : `连接失败：${result?.error ?? '未知原因'}`)
      })

      const fetchNow = () => run('fetch', async () => {
        const result = await api.post('/mail/fetch', {})
        const parts = [`拉取 ${result?.scanned ?? 0} 封候选，新增 ${result?.added ?? 0} 封`]
        if (result?.ignored) parts.push(`丢弃 ${result.ignored} 封不相关的`)
        if (result?.note) parts.push(result.note)
        setNotice(parts.join('；'))
        await loadAllowlist()
      })

      const addPattern = () => run('allow', async () => {
        const data = await api.post('/mail/allowlist', { pattern: newPattern.trim(), note: '手动添加' })
        setAllowlist(Array.isArray(data?.patterns) ? data.patterns : [])
        setNewPattern('')
        setNotice('已加入白名单')
      })

      const removePattern = pattern => run('allow', async () => {
        const data = await api.del('/mail/allowlist', { pattern })
        setAllowlist(Array.isArray(data?.patterns) ? data.patterns : [])
        setNotice('已移出白名单')
      })

      const clearInbox = () => run('clear', async () => {
        const data = await api.post('/inbox/clear', {})
        setNotice(`已清除本地邮件记录 ${data?.removed ?? 0} 条`)
      })

      return h('div', { className: 'pa-sec pa-mail-card' },
        h('div', { className: 'pa-sec-h pa-mail-title' }, h('span', { className: 'bar' }), 'IMAP 收信',
          h('span', { className: 'act' }, state?.configured ? '已配置' : '未配置')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
          '任何提供 IMAP 的邮箱都可以。只接收与案件相关的来信：回复了我们发信线程的邮件，或来自下面白名单的邮件。',
          '服务端用 SEARCH FROM / HEADER References 过滤，收件箱里的其他邮件不会被读取，也不会被保存。',
          h('br'),
          '取信一律 BODY.PEEK，不会把邮件标成已读。'),
        h('div', {
          className: 'v3-bulk-note',
          style: { margin: '0 0 10px', padding: '8px 10px', background: '#FFF7E8', border: '.5px solid rgba(180,120,20,.3)' },
        },
          '建议为专利工作单独注册一个邮箱地址（例如 patent.zhangsan@yourcompany.com），',
          '只用来和代理所往来。这样即使授权了收信，也碰不到你的私人邮件——隐私边界从"承诺"变成"账号隔离"。'),
        h('div', { className: 'pa-toolbar', style: { marginBottom: 8, flexWrap: 'wrap' } },
          h('input', {
            className: 'pa-fld', style: { width: 160 }, placeholder: '邮箱服务商的 IMAP 地址',
            value: form.host, onChange: event => setForm(current => ({ ...current, host: event.target.value })),
          }),
          h('input', {
            className: 'pa-fld', style: { width: 70 }, placeholder: '993',
            value: form.port, onChange: event => setForm(current => ({ ...current, port: event.target.value })),
          }),
          h('input', {
            className: 'pa-fld', style: { width: 200 }, placeholder: '邮箱账号',
            value: form.user, onChange: event => setForm(current => ({ ...current, user: event.target.value })),
          }),
          h('input', {
            className: 'pa-fld', style: { width: 220 }, type: 'password',
            placeholder: state?.hasSecret ? '授权码（留空沿用已存）' : 'IMAP 授权码',
            value: form.secret, onChange: event => setForm(current => ({ ...current, secret: event.target.value })),
          })),
        h('div', { className: 'pa-toolbar' },
          h('button', { className: 'pa-primary', disabled: Boolean(busy), onClick: save },
            busy === 'save' ? '保存中…' : '保存'),
          h('button', { className: 'pa-ghost', disabled: Boolean(busy) || !state?.configured, onClick: test }, '测试连接'),
          h('button', { className: 'pa-ghost', disabled: Boolean(busy) || !state?.configured, onClick: fetchNow }, '立即拉取')),
        h('div', { style: { marginTop: 14 } },
          h('div', { className: 'pa-sec-h', style: { marginBottom: 6 } },
            h('span', { className: 'bar' }), '收信白名单',
            h('span', { className: 'act' }, `${allowlist.length} 条`)),
          h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.8, marginBottom: 6 } },
            '发信时收件人会自动进白名单；域名条目（@lawfirm.com）会收下该所所有人的回信。'),
          h('div', { className: 'pa-toolbar', style: { marginBottom: 8, flexWrap: 'wrap' } },
            h('input', {
              className: 'pa-fld', style: { width: 260 }, placeholder: 'a@lawfirm.com 或 @lawfirm.com',
              value: newPattern, onChange: event => setNewPattern(event.target.value),
            }),
            h('button', { className: 'pa-ghost', disabled: Boolean(busy) || !newPattern.trim(), onClick: addPattern }, '加入白名单'),
            h('button', { className: 'pa-ghost', disabled: Boolean(busy), onClick: clearInbox }, '清除本地邮件记录')),
          allowlist.length
            ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } },
              ...allowlist.map(row => h('span', {
                key: row.pattern,
                className: 'pa-chip',
                title: row.note || '',
                style: { display: 'inline-flex', alignItems: 'center', gap: 6 },
              }, row.pattern,
              h('button', {
                className: 'pa-mail-link', style: { padding: 0 },
                onClick: () => removePattern(row.pattern),
              }, '×'))))
            : h('div', { style: { fontSize: 11, color: T.sub } },
              '还没有白名单。给代理所发一次交接包就会自动加上。'),
          h('div', { style: { fontSize: 11, color: T.sub, marginTop: 8 } },
            `已记录发信线程 ${threads.length} 条（回复这些线程的邮件会被自动认领）`)),
        notice ? h('div', { className: 'pa-banner ok', style: { marginTop: 8 } }, notice) : null,
        error ? h('div', { className: 'pa-banner err', style: { marginTop: 8 } }, error) : null)
    }

    function MailPanel() {
      const [account, setAccount] = useState(null)
      const [form, setForm] = useState({ host: '', port: '465', secure: true, user: '', default_to: '', cc: '', password: '' })
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        try {
          const data = await api.get('/mail/account')
          setAccount(data)
          if (data.configured) {
            setForm(current => ({
              ...current,
              host: data.host ?? current.host,
              port: String(data.port ?? current.port),
              secure: data.secure !== false,
              user: data.user ?? '',
              default_to: data.default_to ?? '',
              cc: data.cc ?? '',
              password: '',
            }))
          }
        } catch (cause) {
          setError(cause.message)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const run = async (key, action) => {
        setBusy(key)
        setError('')
        setNotice('')
        try {
          const result = await action()
          if (result?.note) setNotice(result.note)
          await load()
          return result
        } catch (cause) {
          setError(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      const save = () => run('save', async () => {
        await api.post('/mail/account', {
          host: form.host.trim(),
          port: Number(form.port),
          secure: form.secure,
          user: form.user.trim(),
          default_to: form.default_to.trim(),
          cc: form.cc.trim(),
          password: form.password || undefined,
        })
        setForm(current => ({ ...current, password: '' }))
        return { note: '发信账户已保存；授权码在密码箱里，界面不会回显' }
      })

      const test = () => run('test', async () => {
        const result = await api.post('/mail/test', {})
        if (result.ok === false) throw new Error(result.error ?? '登录失败')
        robotSay('mail', '邮件通道就绪 · SMTP 登录成功（没有发信）')
        return { note: 'SMTP 登录成功（没有发信）' }
      })

      const sendTest = () => run('send', async () => {
        const result = await api.post('/mail/send-test', {})
        if (result.ok === false) throw new Error(result.error ?? '发送失败')
        robotSay('mail', `邮件推送 · 测试信已发到 ${result.to ?? '默认收件人'}`)
        return { note: `测试信已发到 ${result.to}，去收件箱看看` }
      })

      const field = (key, label, extra = {}) => h('label', { style: { display: 'grid', gap: 3 } },
        h('span', { style: { fontSize: 10.5, color: T.sub } }, label),
        h('input', {
          className: 'pa-fld',
          value: form[key],
          onChange: event => setForm(current => ({ ...current, [key]: event.target.value })),
          ...extra,
        }))

      return h('div', { className: 'pa-sec pa-mail-card' },
        h('div', { className: 'pa-sec-h pa-mail-title' }, h('span', { className: 'bar' }), '发信账户',
          h('span', { className: 'act' }, account?.configured ? '已配置' : '未配置')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
          '任何提供 SMTP 的邮箱都可以。填你邮箱服务商给的 SMTP 服务器，端口选 465（SSL）或 587（STARTTLS）。密码填邮箱的',
          h('strong', null, '授权码'),
          '（在邮箱设置里开启 SMTP 服务后获得），不是邮箱的登录密码。',
          h('br'),
          '授权码会存进密码箱，这里只显示"已保存"。'),
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 112px 1fr', gap: 8 } },
          field('host', 'SMTP 服务器', { placeholder: '邮箱服务商的 SMTP 地址' }),
          h('label', { style: { display: 'grid', gap: 3 } },
            h('span', { style: { fontSize: 10.5, color: T.sub } }, '端口'),
            h('select', {
              className: 'pa-fld',
              value: form.port,
              onChange: event => setForm(current => ({
                ...current,
                port: event.target.value,
                secure: event.target.value === '465',
              })),
            },
              h('option', { value: '465' }, '465 · SSL'),
              h('option', { value: '587' }, '587 · STARTTLS'))),
          field('user', '邮箱账号', { placeholder: 'you@example.com' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 } },
          field('default_to', '默认收件人（代理所/律师）', { placeholder: 'attorney@example.com' }),
          field('cc', '抄送（可选）', { placeholder: 'ipr@example.com' })),
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, marginTop: 8, alignItems: 'end' } },
          field('password', account?.hasPassword ? '授权码（留空则沿用密码箱里已存的）' : '授权码', {
            type: 'password', placeholder: '邮箱授权码',
          }),
          h('button', {
            className: 'pa-primary', disabled: Boolean(busy) || !form.host.trim() || !form.user.trim(),
            onClick: save,
          }, busy === 'save' ? '保存中…' : '保存账户')),
        h('div', { className: 'pa-toolbar', style: { marginTop: 10 } },
          h('button', {
            className: 'pa-ghost', disabled: Boolean(busy) || !account?.configured, onClick: test,
          }, busy === 'test' ? '测试中…' : '测试登录'),
          h('button', {
            className: 'pa-ghost', disabled: Boolean(busy) || !account?.configured, onClick: sendTest,
          }, busy === 'send' ? '发送中…' : '给我发一封测试信'),
          account?.hasPassword
            ? h('span', { className: 'pa-chip ok', style: { fontSize: 9.5 } }, '授权码已在密码箱')
            : h('span', { className: 'pa-chip warn', style: { fontSize: 9.5 } }, '还缺授权码')),
        error ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginTop: 8 } }, error) : null,
        notice ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#10b981' } }, notice) : null,
      )
    }

    /* ---------------------------------------------------------------- vault */

    /** 密码箱：值存 DSH 凭据服务，这里只管元数据、掩码与审计。 */
    function VaultPanel({ mailGuide = false } = {}) {
      const [state, setState] = useState(null)
      const [access, setAccess] = useState([])
      const [form, setForm] = useState({ label: '', kind: 'account', purpose: '', value: '' })
      const [rotating, setRotating] = useState({})
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        try {
          const [data, log] = await Promise.all([api.get('/vault'), api.get('/vault/audit')])
          setState(data)
          setAccess(log.access ?? [])
        } catch (cause) {
          setError(cause.message)
        }
      }, [])

      useEffect(() => { load() }, [load])

      const run = async (key, action) => {
        setBusy(key)
        setError('')
        setNotice('')
        try {
          const result = await action()
          await load()
          return result
        } catch (cause) {
          setError(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      if (!state) return h('div', { className: 'pa-sec', style: { fontSize: 12, color: T.sub } }, '加载密码箱…')

      const quickAdd = [
        ['模型 API Key', 'api', '模型 API', '让 Agent 能调用模型（DeepSeek / OpenAI 兼容接口）'],
        ['SMTP 邮箱密码', 'mail', '发交接包给代理所', '邮箱密码或授权码；服务器地址可写在用途里，如 smtp.qq.com:587 / 你的邮箱'],
        ['专利库账号', 'account', '检索对比文件', '如智慧芽 / incoPat 的账号或 Token'],
        ['其他账号', 'other', '按需填写', '企业系统、代理所门户等'],
      ]

      const available = state.available === true
      const kinds = state.kinds ?? []
      const kindLabel = { api: 'API', mail: '邮箱', account: '账号', other: '其它' }
      const entries = state.entries ?? []

      return h('div', { className: 'pa-vault-parts' + (mailGuide ? ' pa-vault-parts-guide' : '') },
        h('div', {
          className: 'pa-banner ok pa-vault-intro',
          style: { alignItems: 'flex-start', lineHeight: 1.8 },
        },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontWeight: 700, marginBottom: 4 } }, '这里存放你的账号与密钥，明文只有你能看到'),
            h('div', { style: { color: T.sub } },
              '· 界面只显示掩码（前 3 位 + 后 4 位），随时可以替换或删除',
              h('br'),
              '· 模型只能「使用」它，读不到内容；本插件的 Agent 也没有读写文件的工具',
              h('br'),
              '· 每次取用都会留痕' + (mailGuide ? '' : '，访问记录在本页底部')))),
        mailGuide
          ? h(MailImapGuide)
          : h(React.Fragment, null,
        h('div', { className: 'pa-sec pa-vault-quick' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '快速添加',
            h('span', { className: 'act' }, '选一个类型，自动填好名称和用途')),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
            ...quickAdd.map(([label, kind, purpose, hint]) => h('button', {
              key: label,
              className: 'pa-ghost',
              style: { padding: '5px 10px', fontSize: 11 },
              disabled: !available || Boolean(busy),
              title: hint,
              onClick: () => {
                setForm(current => ({ ...current, label, kind, purpose }))
                setNotice('已填入「' + label + '」，在下面粘贴具体的值即可')
              },
            }, label))),
        h('div', { style: { marginTop: 14, paddingTop: 14, borderTop: '.5px solid var(--hair, rgba(28,24,16,.1))' } },
        !available
          ? h('div', { className: 'pa-banner err', role: 'alert' },
            h('div', null, '当前运行时未提供凭据服务（ctx.credentials），密码箱不可用；模型 API Key 仍会以明文保存在 config.json。'))
          : h(React.Fragment, null,
            h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.7, marginBottom: 8 } },
              '值的存放交给 DSH 的凭据服务（界面只显示掩码）；模型永远看不到值，只能通过工具"使用"它。审计记录谁在什么时候用了哪一条。'),
            entries.length
              ? h('div', { style: { display: 'grid', gap: 6, marginBottom: 10 } },
                ...entries.map(entry => h('div', {
                  key: entry.id,
                  style: {
                    border: `1px solid ${T.border}`, borderRadius: 9, padding: '8px 10px', background: T.bg,
                    display: 'grid', gap: 5,
                  },
                },
                  h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
                    h('span', { className: 'pa-chip', style: { fontSize: 9.5 } }, kindLabel[entry.kind] ?? entry.kind),
                    h('span', { style: { fontSize: 12.5, fontWeight: 600 } }, entry.label),
                    h('span', {
                      className: `pa-chip ${entry.configured ? 'ok' : 'warn'}`,
                      style: { fontSize: 9.5, fontFamily: 'ui-monospace, monospace' },
                    }, entry.configured ? (entry.masked || '已配置') : '值为空'),
                    h('span', { style: { marginLeft: 'auto' } }),
                    h('button', {
                      className: 'pa-ghost', style: { padding: '2px 8px', fontSize: 10.5 },
                      disabled: Boolean(busy),
                      onClick: () => setRotating(current => ({
                        ...current, [entry.id]: current[entry.id] === undefined ? '' : undefined,
                      })),
                    }, '替换值'),
                    h('button', {
                      className: 'pa-ghost', style: { padding: '2px 8px', fontSize: 10.5, color: '#ef4444' },
                      disabled: Boolean(busy),
                      onClick: () => run(`del-${entry.id}`, async () => {
                        await api.post('/vault/delete', { id: entry.id })
                        setNotice(`已删除「${entry.label}」`)
                      }),
                    }, '删除')),
                  entry.purpose ? h('div', { style: { fontSize: 10.5, color: T.sub } }, `用途：${entry.purpose}`) : null,
                  h('div', { style: { fontSize: 9.5, color: T.sub, fontFamily: 'ui-monospace, monospace' } },
                    `${entry.ref} · 最后使用 ${entry.last_used_at ?? '从未'}`),
                  rotating[entry.id] !== undefined
                    ? h('div', { style: { display: 'flex', gap: 6 } },
                      h('input', {
                        className: 'pa-fld', type: 'password', style: { flex: 1 },
                        placeholder: '输入新值（不会回显）',
                        value: rotating[entry.id] ?? '',
                        onChange: event => setRotating(current => ({ ...current, [entry.id]: event.target.value })),
                      }),
                      h('button', {
                        className: 'pa-primary', style: { padding: '4px 10px', fontSize: 11 },
                        disabled: Boolean(busy) || !String(rotating[entry.id] ?? '').trim(),
                        onClick: () => run(`rot-${entry.id}`, async () => {
                          await api.post('/vault/rotate', { id: entry.id, value: rotating[entry.id] })
                          setRotating(current => ({ ...current, [entry.id]: undefined }))
                          setNotice(`「${entry.label}」的值已更新`)
                        }),
                      }, busy === `rot-${entry.id}` ? '…' : '保存'))
                    : null)))
              : h('div', { style: { fontSize: 11.5, color: T.sub, marginBottom: 10 } },
                '还没有条目。可以放：模型 API、代理所邮箱、专利库账号、企业系统账号。'),
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 110px 1fr 1fr auto', gap: 6, alignItems: 'center' } },
              h('input', {
                className: 'pa-fld', placeholder: '名称，例如 代理所邮箱',
                value: form.label, onChange: event => setForm(current => ({ ...current, label: event.target.value })),
              }),
              h('select', {
                className: 'pa-fld', value: form.kind,
                onChange: event => setForm(current => ({ ...current, kind: event.target.value })),
              }, ...kinds.map(kind => h('option', { key: kind, value: kind }, kindLabel[kind] ?? kind))),
              h('input', {
                className: 'pa-fld', placeholder: '用途（可选）',
                value: form.purpose, onChange: event => setForm(current => ({ ...current, purpose: event.target.value })),
              }),
              h('input', {
                className: 'pa-fld', type: 'password', placeholder: '值（不回显）',
                value: form.value, onChange: event => setForm(current => ({ ...current, value: event.target.value })),
              }),
              h('button', {
                className: 'pa-primary', disabled: Boolean(busy) || !form.label.trim() || !form.value.trim(),
                onClick: () => run('add', async () => {
                  await api.post('/vault', { ...form, label: form.label.trim() })
                  setForm({ label: '', kind: form.kind, purpose: '', value: '' })
                  setNotice('已保存到密码箱')
                }),
              }, busy === 'add' ? '…' : '保存')),
            h('div', { className: 'pa-toolbar', style: { marginTop: 10 } },
              h('button', {
                className: 'pa-ghost',
                disabled: Boolean(busy),
                onClick: () => run('migrate', async () => {
                  const result = await api.post('/vault/migrate', {})
                  setNotice(result.moved?.length
                    ? `已把 ${result.moved.length} 个模型 API Key 迁进密码箱，config.json 里不再有明文`
                    : '没有需要迁移的明文 Key')
                }),
              }, busy === 'migrate' ? '迁移中…' : '把现有明文 Key 迁进密码箱'))),
        error ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginTop: 8 } }, error) : null,
        notice ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#10b981' } }, notice) : null),
        ),
        ),
        mailGuide ? null : h('div', { className: 'pa-vault-audit' },
          access.length
            ? h('div', { className: 'pa-sec' },
              h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '最近访问（不含值）'),
              ...access.slice(0, 6).map(row => h('div', {
                key: row.id,
                style: { fontSize: 10, color: T.sub, fontFamily: 'ui-monospace, monospace', padding: '2px 0' },
              }, `${row.created_at} · ${row.action} · ${row.tool || 'host'} · ${row.outcome}`)))
            : null),
      )
    }

    /** Per-stage model routing: each capability can use its own model/budget. */
    function StagePanel() {
      const [data, setData] = useState(null)
      const [providers, setProviders] = useState([])
      const [draft, setDraft] = useState({})
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        try {
          const [stages, state] = await Promise.all([api.get('/stages'), api.get('/state')])
          setData(stages)
          setProviders(state.providers ?? [])
          setDraft(stages.overrides ?? {})
        } catch (cause) {
          setError(cause.message)
        }
      }, [])

      useEffect(() => { load() }, [load])

      if (!data) return h('div', { className: 'pa-sec', style: { fontSize: 12, color: T.sub } }, '加载环节配置…')

      const labels = data.labels ?? {}
      const defaults = data.defaults ?? {}
      const activeProvider = providers.find(item => item.id === data.activeProviderId)
      const row = stage => {
        const override = draft[stage] ?? {}
        const fallback = defaults[stage] ?? {}
        const providerId = override.providerId ?? data.activeProviderId ?? ''
        const provider = providers.find(item => item.id === providerId) ?? activeProvider
        const effectiveModel = override.model || provider?.model || '（跟随 DSH）'
        return h('div', {
          key: stage,
          style: {
            display: 'grid', gridTemplateColumns: '110px 150px 1fr 90px 64px', gap: 8,
            alignItems: 'center', padding: '7px 0', borderBottom: `1px dashed ${T.border}`,
          },
        },
          h('div', null,
            h('div', { style: { fontSize: 12, fontWeight: 600 } }, labels[stage] ?? stage),
            h('div', { style: { fontSize: 9.5, color: T.sub, fontFamily: 'ui-monospace, monospace' } }, stage)),
          h('select', {
            className: 'pa-fld',
            style: { padding: '4px 6px', fontSize: 11 },
            value: providerId,
            onChange: event => setDraft(current => ({
              ...current,
              [stage]: { ...(current[stage] ?? {}), providerId: event.target.value },
            })),
          },
            providers.length
              ? providers.map(item => h('option', { key: item.id, value: item.id }, item.name))
              : h('option', { value: '' }, '未配置')),
          h('input', {
            className: 'pa-fld',
            style: { padding: '4px 6px', fontSize: 11 },
            placeholder: `模型（默认 ${provider?.model ?? '—'}）`,
            value: override.model ?? '',
            onChange: event => setDraft(current => ({
              ...current,
              [stage]: { ...(current[stage] ?? {}), model: event.target.value },
            })),
          }),
          h('input', {
            className: 'pa-fld',
            style: { padding: '4px 6px', fontSize: 11 },
            type: 'number',
            placeholder: String(fallback.maxTokens ?? ''),
            value: override.maxTokens ?? '',
            onChange: event => setDraft(current => ({
              ...current,
              [stage]: { ...(current[stage] ?? {}), maxTokens: event.target.value },
            })),
          }),
          h('button', {
            className: 'pa-ghost', style: { padding: '4px 6px', fontSize: 10.5 },
            disabled: Boolean(busy),
            onClick: async () => {
              setBusy(stage)
              setError('')
              setNotice('')
              try {
                const current = draft[stage] ?? {}
                await api.post('/stages/save', {
                  stage,
                  providerId: current.providerId ?? '',
                  model: current.model ?? '',
                  maxTokens: current.maxTokens === '' || current.maxTokens === undefined ? undefined : Number(current.maxTokens),
                })
                setNotice(`${labels[stage] ?? stage} 已保存，下一次调用生效`)
                await load()
              } catch (cause) {
                setError(cause.message)
              } finally {
                setBusy('')
              }
            },
          }, busy === stage ? '…' : '保存'))
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '每环节模型',
          h('span', { className: 'act' }, '留空则继承当前 API')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.7, marginBottom: 8 } },
          '结构化抽取（捕获/特征树/检索）用便宜的非推理模型；长文（交底书/审核/OA）用强模型。推理型模型会把 max_tokens 消耗在思考上，抽取类环节更容易被截断。',
          h('br'),
          '没配任何 API 时，能力层会跟随 DSH 当前模型（不需要第二把 Key）；配了自定义接口则优先用它。'),
        h('div', {
          style: {
            display: 'grid', gridTemplateColumns: '110px 150px 1fr 90px 64px', gap: 8,
            fontSize: 10, color: T.sub, paddingBottom: 4,
          },
        }, h('span', null, '环节'), h('span', null, 'API'), h('span', null, '模型覆盖'), h('span', null, 'max_tokens'), h('span', null, '')),
        ...Object.keys(labels).map(row),
        error ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#ef4444' } }, error) : null,
        notice ? h('div', { style: { marginTop: 8, fontSize: 12, color: '#10b981' } }, notice) : null,
      )
    }
