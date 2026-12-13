    function Section() {
      return h('div', { className: 'pa-pane', style: { padding: 0, gap: 12 } },
        h('style', null, CLIENT_CSS),
        h('div', {
          className: 'pa-sec',
          style: {
            background: 'linear-gradient(120deg, color-mix(in srgb, #7c5cff 16%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1) 55%, color-mix(in srgb, #22d3ee 14%, var(--dsw-alias-bg-layer-1)))',
          },
        },
          h('div', { style: { fontSize: 10.5, fontWeight: 800, letterSpacing: '.1em', color: '#7c5cff' } }, '专利智能体 · 单一内核'),
          h('div', { style: { fontSize: 17, fontWeight: 800, marginTop: 6 } }, 'DSH 外壳 + 单进程内核 v0.7'),
          h('div', { style: { fontSize: 12, color: T.sub, lineHeight: 1.7, marginTop: 6 } },
            '案件、Gate、产物、素材与交接包都存在本机 SQLite 里，数据不离开这台机器。这里配置模型 API 与发信设置。'),
          h('div', { className: 'pa-toolbar', style: { marginTop: 12 } },
            h('button', { className: 'pa-primary', onClick: () => setWorkbenchOpen(true) }, '打开工作台 →'))),
        h(VaultPanel),
        h(StagePanel),
        h(ProviderPanel),
      )
    }

    /* ---------------------------------------------------------------- shell */

    let selectPanel = () => {}
    function setWorkbenchOpen(next) {
      if (!next) return
      try { selectPanel('patent-agent') } catch { /* no layout service */ }
    }

    function PatentIcon({ size = 16, active = false }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        style: { flex: '0 0 auto', display: 'block' },
      },
        h('path', { d: 'M6 3.5h7l4.5 4.5v12.5H6z' }),
        h('path', { d: 'M13 3.5V8h4.5' }),
        h('path', { d: 'M9 12.5h5.5M9 16h3.5' }),
      )
    }

    /* ---------------------------------------------------------------- inbox */

    /** Ambient scan targets, the Idea inbox and blind spots in one page. */
    /** 来信列表页（C）：查看来信、按案件解析成修改意见、实时状态。 */
    function MailInboxPane({ cases = [], onOpenCase }) {
      const [messages, setMessages] = React.useState([])
      const [filter, setFilter] = React.useState('unprocessed')
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [error, setError] = React.useState('')
      const [expanded, setExpanded] = React.useState(null)
      const [caseId, setCaseId] = React.useState(cases[0]?.id ?? '')
      const [live, setLive] = React.useState('off')

      const load = React.useCallback(async () => {
        try {
          const suffix = filter === 'unprocessed' ? '?unprocessed=1&limit=50' : '?limit=50'
          const data = await api.get('/inbox' + suffix)
          setMessages(Array.isArray(data?.messages) ? data.messages : [])
          setError('')
        } catch (cause) {
          setError(cause.message)
        }
      }, [filter])

      React.useEffect(() => { load() }, [load])

      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof window.EventSource !== 'function') return undefined
        let source
        try {
          source = new window.EventSource('/api/patent-agent/inbox/stream')
        } catch {
          return undefined
        }
        source.onmessage = event => {
          try {
            const payload = JSON.parse(event.data)
            if (payload.type === 'status') setLive(payload.state === 'idle' ? 'live' : payload.state)
            if (payload.type === 'new') load()
          } catch { /* ignore */ }
        }
        source.onerror = () => setLive('off')
        return () => { try { source.close() } catch { /* ignore */ } }
      }, [load])

      const ingest = id => async () => {
        const target = Number(caseId)
        if (!target) { setError('先选一个案件'); return }
        setBusy(String(id))
        setError('')
        setNotice('')
        try {
          const result = await api.post(`/kernel/api/cases/${target}/inbox/${id}/ingest`, {})
          const merged = Array.isArray(result?.attachments?.used) ? result.attachments.used.length : 0
          setNotice((result?.result?.summary ? '已解析：' + result.result.summary : '已解析成修改意见')
            + (merged ? '（含 ' + merged + ' 个附件）' : ''))
          await load()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const liveLabel = live === 'live' ? '实时' : live === 'polling' ? '轮询' : live === 'reconnecting' ? '重连中' : '未连接'

      return h('div', { className: 'pa-pane' },
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' },
            h('span', { className: 'bar' }), '来信',
            h('span', { className: 'act' }, `实时状态：${liveLabel} · ${messages.length} 封`)),
          h('div', { className: 'v3-bulk-note', style: { marginBottom: 10 } },
            '这里只显示与案件相关的来信：回复了我们的发信线程，或来自代理所白名单。',
            '其余邮件不会被读取、不会被保存，也不会出现在这里。'),
          h('div', { className: 'pa-toolbar', style: { marginBottom: 10, flexWrap: 'wrap' } },
            h('button', {
              className: filter === 'unprocessed' ? 'pa-primary' : 'pa-ghost',
              onClick: () => setFilter('unprocessed'),
            }, '未处理'),
            h('button', {
              className: filter === 'all' ? 'pa-primary' : 'pa-ghost',
              onClick: () => setFilter('all'),
            }, '全部'),
            h('span', { className: 'mono', style: { marginLeft: 'auto', fontSize: 11, color: T.sub } }, '解析目标案件'),
            h('select', {
              className: 'pa-fld', style: { width: 260 },
              value: caseId, onChange: event => setCaseId(event.target.value),
            }, ...cases.map(item => h('option', { key: item.id, value: item.id }, `#${item.id} ${item.title ?? ''}`)))),
          notice ? h('div', { className: 'pa-banner ok', style: { marginBottom: 10 } }, notice) : null,
          error ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginBottom: 10 } }, error) : null,
          messages.length ? null : h('div', { style: { color: T.sub, fontSize: 12, padding: '12px 0' } },
            '还没有来信。配置 IMAP 后，律师回信会自动出现在这里。'),
          ...messages.map(item => h('div', { key: item.id, className: 'pa-mail-row' },
            h('div', { className: 'pa-mail-main' },
              h('div', { className: 'pa-mail-subject' },
                item.processed ? h('span', { className: 'pa-chip' }, '已处理') : h('span', { className: 'pa-chip ok' }, '未处理'),
                h('button', {
                  className: 'pa-mail-link',
                  onClick: () => setExpanded(current => (current === item.id ? null : item.id)),
                }, item.subject || '（无主题）')),
              h('div', { className: 'pa-mail-meta' }, `${item.from_addr || '未知发件人'} · ${String(item.received_at || '').slice(0, 25)}`),
              expanded === item.id
                ? h('div', { className: 'pa-mail-body' }, item.body || item.snippet || '（这封邮件没有缓存正文，解析时会从服务器取）')
                : null),
            h('div', { className: 'pa-mail-actions' },
              item.case_id && onOpenCase ? h('button', { className: 'pa-ghost', onClick: () => onOpenCase(item.case_id) }, '打开案件') : null,
              h('button', { className: 'pa-ghost', disabled: busy === String(item.id), onClick: ingest(item.id) },
                busy === String(item.id) ? '解析中…' : '解析为意见')))))
      )
    }

    function AmbientPane({ onOpenCase }) {
      const [roots, setRoots] = useState([])
      const [ideas, setIdeas] = useState([])
      const [mute, setMute] = useState(null)
      const [spots, setSpots] = useState([])
      const [newRoot, setNewRoot] = useState('')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      const load = useCallback(async () => {
        try {
          const [rootData, ideaData, spotData] = await Promise.all([
            api.get('/kernel/api/scan-roots'),
            api.get('/kernel/api/ideas'),
            api.get('/kernel/api/blind-spots'),
          ])
          setRoots(rootData.roots ?? [])
          setIdeas(ideaData.ideas ?? [])
          setMute(ideaData.mute ?? null)
          setSpots(spotData.blind_spots ?? [])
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
          if (result && result.note) setNotice(result.note)
          await load()
          return result
        } catch (cause) {
          setError(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      const muted = Boolean(mute?.muted)

      return h('div', { className: 'pa-pane' },
        h('div', { className: `pa-banner ${muted ? 'warn' : 'ok'}` },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontWeight: 700, marginBottom: 3 } },
              muted ? 'Ambient 已静音' : 'Ambient 正常'),
            h('div', { style: { color: T.sub } },
              muted
                ? `误报率 ${Math.round((mute?.noise_rate ?? 0) * 100)}% 超过 ${Math.round((mute?.threshold ?? 0.3) * 100)}%，暂停推送；处理历史候选可恢复`
                : `误报率 ${Math.round((mute?.noise_rate ?? 0) * 100)}%（样本 ${mute?.sample ?? 0}）· 每周最多 5 条 · 每条必须给理由`)),
          h('span', { className: 'pa-chip' }, `${ideas.length} 个候选`)),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '扫描目录',
            h('span', { className: 'act' }, '只有显式授权的目录会被扫描')),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 } },
            h('input', {
              className: 'pa-fld', style: { flex: 1, minWidth: 260 },
              placeholder: '授权一个本地目录，例如 C:\\Users\\...\\Documents\\design-docs',
              value: newRoot, onChange: event => setNewRoot(event.target.value),
            }),
            h('button', {
              className: 'pa-ghost', disabled: busy === 'add' || !newRoot.trim(),
              onClick: () => run('add', async () => {
                const result = await api.post('/kernel/api/scan-roots', { path: newRoot.trim() })
                setNewRoot('')
                return { note: '已授权该目录' }
              }),
            }, busy === 'add' ? '登记中…' : '授权目录'),
            h('button', {
              className: 'pa-primary', disabled: Boolean(busy) || !roots.length,
              onClick: () => run('scan', () => api.post('/kernel/api/ideas/scan', {})),
            }, busy === 'scan' ? '扫描中…' : '扫描一次')),
          roots.length
            ? h('div', { style: { display: 'grid', gap: 5 } },
              ...roots.map(root => h('div', {
                key: root,
                style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 11.5 },
              },
                h('span', { style: { flex: 1, fontFamily: 'ui-monospace, monospace', color: T.sub } }, root),
                h('button', {
                  className: 'pa-ghost', style: { padding: '2px 8px', fontSize: 10.5 }, disabled: Boolean(busy),
                  onClick: () => run('del', () => api.del('/kernel/api/scan-roots', { path: root })),
                }, '撤销'))))
            : h('div', { style: { fontSize: 11.5, color: T.sub } }, '还没有授权任何目录——Ambient 不会扫描任何东西。')),
        ideas.length
          ? h('div', { className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), 'Idea 收件箱',
              h('span', { className: 'act' }, `${ideas.filter(item => item.status === 'PENDING').length} 待处理`)),
            ...ideas.slice(0, 20).map(idea => h('div', {
              key: idea.id,
              style: { border: `1px solid ${T.border}`, borderRadius: 9, padding: '9px 11px', marginBottom: 7, background: T.bg },
            },
              h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' } },
                h('span', { className: 'pa-chip', style: { fontFamily: 'ui-monospace, monospace', fontSize: 9.5 } }, `#${idea.id}`),
                h('span', {
                  className: `pa-chip ${idea.status === 'PENDING' ? 'warn' : idea.status === 'ADOPTED' ? 'ok' : ''}`,
                  style: { fontSize: 9.5 },
                }, idea.status),
                h('span', { style: { fontSize: 9.5, color: T.sub } }, `置信度 ${Math.round((idea.confidence ?? 0) * 100)}%`),
                h('span', { style: { marginLeft: 'auto' } }),
                idea.status === 'PENDING'
                  ? h(React.Fragment, null,
                    h('button', {
                      className: 'pa-primary', style: { padding: '3px 9px', fontSize: 10.5 }, disabled: Boolean(busy),
                      onClick: async () => {
                        const result = await run('adopt', () => api.post(`/kernel/api/ideas/${idea.id}/adopt`, {}))
                        if (result?.case_id) onOpenCase(result.case_id)
                      },
                    }, '立项'),
                    h('button', {
                      className: 'pa-ghost', style: { padding: '3px 9px', fontSize: 10.5 }, disabled: Boolean(busy),
                      onClick: () => run('triage', () => api.post(`/kernel/api/ideas/${idea.id}/triage`, { verdict: 'DISCARDED' })),
                    }, '丢弃'),
                    h('button', {
                      className: 'pa-ghost', style: { padding: '3px 9px', fontSize: 10.5 }, disabled: Boolean(busy),
                      onClick: () => run('noise', () => api.post(`/kernel/api/ideas/${idea.id}/triage`, { verdict: 'NOISE' })),
                    }, '没价值'))
                  : null),
              h('div', { style: { fontSize: 12.5, fontWeight: 600, marginBottom: 3 } }, idea.title),
              h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.6, marginBottom: 4 } }, idea.summary),
              h('div', { style: { fontSize: 11, color: '#7c5cff' } }, `为什么值得看：${idea.why_relevant}`))))
          : h('div', { className: 'pa-sec', style: { fontSize: 11.5, color: T.sub } },
            '收件箱是空的。授权目录后点「扫描一次」，只会识别文件变更信号，不做内容监控。'),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '案件盲区',
            h('span', { className: 'act' }, '有案件痕迹但未进入申请')),
          spots.length
            ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
              ...spots.map(spot => h('span', { key: spot.domain, className: 'pa-chip warn' }, `${spot.domain} · 0 件`)))
            : h('div', { style: { fontSize: 11.5, color: '#10b981' } }, '✓ 没有盲区')),
        error ? h('div', { className: 'pa-banner err', role: 'alert' }, h('div', null, error)) : null,
        notice ? h('div', { style: { fontSize: 12, color: '#10b981' } }, notice) : null,
      )
    }

    /** 渲染兜底：组件抛错时显示错误与重试，而不是整块面板白屏。 */
    const BoundaryBase = typeof React.Component === 'function'
      ? React.Component
      : class { constructor(props) { this.props = props; this.state = { error: null } } render() { return this.props.children } }
    class PanelErrorBoundary extends BoundaryBase {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error, info) {
        try {
          api.post('/client-error', {
            message: String(error?.message ?? error),
            stack: String(info?.componentStack ?? '').slice(0, 3000),
            url: typeof location !== 'undefined' ? String(location.href) : '',
          })
        } catch { /* 不能再抛 */ }
      }

      render() {
        if (!this.state.error) return this.props.children
        return h('div', { className: 'pa-banner err', role: 'alert', style: { margin: 20, lineHeight: 1.8 } },
          h('div', { style: { fontWeight: 700, marginBottom: 4 } }, '面板渲染出错（已记录到 error.log）'),
          h('div', { style: { fontFamily: 'ui-monospace, monospace', fontSize: 11.5, marginBottom: 8 } },
            String(this.state.error?.message ?? this.state.error)),
          h('button', {
            className: 'pa-primary',
            onClick: () => {
              const update = this.setState.bind(this)
              update({ error: null })
              try { location.reload() } catch { /* ignore */ }
            },
          }, '重新加载面板'))
      }
    }

    function PanelRoot() {
      if (typeof React.Component !== 'function') return h(WorkbenchPage)
      return h(PanelErrorBoundary, null, h(WorkbenchPage))
    }


    /** 国知局批量数据：导入本地 zip/目录，检索并加入案件。 */
    function BulkPane({ cases = [], selectedId = null, onOpenCase, onOpenContact }) {
      const [target, setTarget] = React.useState('')
      const [stats, setStats] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [result, setResult] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [error, setError] = React.useState('')
      const [caseId, setCaseId] = React.useState(selectedId ? String(selectedId) : (cases[0]?.id ? String(cases[0].id) : ''))
      const [importErrors, setImportErrors] = React.useState([])
      const [limit, setLimit] = React.useState('0')

      const loadStats = React.useCallback(async () => {
        try { setStats(await api.get('/kernel/api/bulk/stats')) } catch (cause) { setError(cause.message) }
      }, [])
      React.useEffect(() => { loadStats() }, [loadStats])
      React.useEffect(() => { if (selectedId) setCaseId(String(selectedId)) }, [selectedId])

      const runImport = async () => {
        if (!target.trim()) { setError('请填写数据目录或 zip 路径'); return }
        setBusy('import'); setError(''); setNotice(''); setImportErrors([])
        try {
          const data = await api.post('/kernel/api/bulk/import', { path: target.trim(), limit: Number(limit) || 0 })
          const parts = [data.docs ? `导入完成：${data.docs} 篇` : '本次 0 篇入库']
          if (data.volumes > 1) parts.push(`${data.volumes} 卷合并读取`)
          if (data.nested) parts.push(`递归进入 ${data.nested} 个嵌套 zip`)
          if (data.skipped) parts.push(`跳过 ${data.skipped} 个无法识别的 XML`)
          if (data.other) parts.push(`${data.other} 个 XML 不是说明书（序列表/索引等）`)
          if (data.errors?.length) parts.push(`${data.errors.length} 个文件出错`)
          if (data.message) parts.push(data.message)
          setNotice(parts.join('；'))
          setImportErrors(data.errors ?? [])
          if (!data.docs && !data.errors?.length) setError(data.message || '本次没有入库任何文档')
          await loadStats()
        } catch (cause) { setError(cause.message) } finally { setBusy('') }
      }

      const runSearch = async () => {
        if (!query.trim()) return
        setBusy('search'); setError('')
        try { setResult(await api.get(`/kernel/api/bulk/search?q=${encodeURIComponent(query.trim())}&limit=30`)) }
        catch (cause) { setError(cause.message) } finally { setBusy('') }
      }

      const attach = async pubNos => {
        const list = Array.isArray(pubNos) ? pubNos : [pubNos]
        if (!caseId) { setError('先选择一个案件'); return }
        setBusy('attach'); setError('')
        try {
          const data = await api.post('/kernel/api/bulk/attach', { case_id: Number(caseId), pub_nos: list, query })
          setNotice(`已加入案件 #${caseId}：${data.saved} 篇（对比文件清单共 ${data.total} 篇）`)
        } catch (cause) { setError(cause.message) } finally { setBusy('') }
      }

      const hits = result?.hits ?? []
      const hitNodes = hits.map(hit => h('div', { className: 'v3-bulk-hit', key: hit.doc_id },
        h('div', { className: 'v3-bulk-hit-h' },
          h('b', null, hit.doc_id),
          h('span', { className: 'v3-bulk-hit-t' }, hit.title || '（无标题）'),
          h('button', { className: 'pa-ghost', onClick: () => attach(hit.doc_id) }, '加入案件')),
        h('div', { className: 'v3-bulk-hit-m' }, [hit.applicants, hit.pub_date, hit.ipc].filter(Boolean).join(' · ')),
        h('div', { className: 'v3-bulk-hit-a' }, hit.abstract || '（无摘要）')))
      const resultNode = !result
        ? null
        : h('div', { className: 'v3-bulk-results' },
          ...(hits.length ? hitNodes : [h('div', { className: 'pa-doc-empty', key: 'empty' }, '没有命中。换个检索词，或先导入数据。')]))
      const importRow = h('div', { className: 'v3-bulk-row' },
        h('input', {
          className: 'pa-fld', value: target, placeholder: '例如 D:\\patent-data\\2026（目录里放 zip；右侧可限制本次导入篇数）',
          onChange: event => setTarget(event.target.value), style: { flex: 1, minWidth: 0 },
        }),
        h('input', {
          className: 'pa-fld', value: limit, title: '最多导入多少篇，0 = 全部',
          onChange: event => setLimit(event.target.value.replace(/[^0-9]/g, '')), style: { width: 96 },
        }),
        h('button', { className: 'pa-primary', disabled: busy === 'import', onClick: runImport },
          busy === 'import' ? '导入中…' : '导入'))
      const searchRow = h('div', { className: 'v3-bulk-row' },
        h('input', {
          className: 'pa-fld', value: query, placeholder: '检索词，例如 退避 对时（空格分词，标题优先）',
          onChange: event => setQuery(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') runSearch() },
          style: { flex: 1, minWidth: 0 },
        }),
        h('button', { className: 'pa-primary', disabled: busy === 'search', onClick: runSearch },
          busy === 'search' ? '检索中…' : '检索'))
      const caseRow = h('div', { className: 'v3-bulk-row' },
        h('span', { className: 'v3-bulk-k' }, '加入案件'),
        h('select', {
          className: 'pa-fld', value: caseId, onChange: event => setCaseId(event.target.value), style: { maxWidth: 360 },
        }, ...cases.map(item => h('option', { key: item.id, value: String(item.id) }, `#${item.id} ${item.title}`))),
        h('button', {
          className: 'pa-ghost', disabled: !hits.length || busy === 'attach',
          onClick: () => attach(hits.map(hit => hit.doc_id)),
        }, busy === 'attach' ? '加入中…' : `全部加入（${hits.length}）`))
      return h('div', { className: 'pa-pane' },
        h('section', { className: 'pa-doc v3-bulk' },
          h('div', { className: 'pa-doc-head' },
            h('div', { className: 'pa-doc-kicker' }, 'CNIPA BULK'),
            h('h2', { className: 'pa-doc-name' }, '国知局批量数据'),
            h('div', { className: 'pa-doc-meta' },
              stats ? `本地 ${stats.total} 篇 · ${stats.first || '—'} ~ ${stats.last || '—'}` : '尚未导入')),
          h('p', { className: 'v3-bulk-note' }, '建议下载 CN-PA-TXTS-10_A（发明申请公布全文文本）。把 zip 放进一个目录填目录即可导入；也支持先用 7-Zip 解压，再选解压后的 XML 目录。国知局大包常分成 .z01～.z13 多卷，需要下齐所有分卷再用 7-Zip 解压；提示「ZIP 不完整」就是分卷没齐或下载被截断。'),
          h('p', { className: 'v3-bulk-note' }, '导入后 Agent 可以直接在本地库检索：对它说「按检索计划检索这个案件」，命中会自动进入案件的对比文件，再用「生成检索报告」形成交接包组件。'),
          importRow,
          searchRow,
          caseRow,
          notice ? h('div', { className: 'pa-doc-note' }, notice) : null,
          error ? h('div', { className: 'pa-banner err' }, error) : null,
          importErrors.length
            ? h('div', { className: 'v3-bulk-errors' },
              ...importErrors.map((line, index) => h('div', { key: index }, '· ' + line)))
            : null,
          resultNode),
        h(BulkGuide, { onOpenContact }))
    }


    /* 案件顶栏徽标「叠印交底」：白页、折角、圆形官印，黑圆角方底板（角外透明）。
       只给顶栏 .v3-mark。对话头像和机器小人继续用 BOT_SVG。
       图形与 plugin/client/assets/header-mark.svg 逐字相同。 */
    const HEADER_MARK_XML = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect x="0" y="0" width="1024" height="1024" rx="230" fill="#111111"/>
  
  <path d="M 296,176 H 636 L 748,288 V 768 A 44,44 0 0 1 704,812 H 296 A 44,44 0 0 1 252,768 V 220 A 44,44 0 0 1 296,176 Z" fill="#FFFFFF"/>
  <path d="M 636,176 L 748,288 L 636,288 Z" fill="#C8C8C8"/>
  <circle cx="738" cy="730" r="172" fill="#FFFFFF"/>
  <circle cx="738" cy="730" r="148" fill="#111111"/>
  <circle cx="738" cy="730" r="118" fill="none" stroke="#FFFFFF" stroke-width="14"/>

</svg>
`
    const HEADER_MARK_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(HEADER_MARK_XML)

    function WorkbenchPage() {
      const [view, setView] = useState('home')
      const [focus, setFocus] = useState(false)
      const [railQuery, setRailQuery] = useState('')
      const [inboxCount, setInboxCount] = useState(0)
      const [vaultCount, setVaultCount] = useState(0)
      const [kernel, setKernel] = useState(null)
      const [cases, setCases] = useState([])
      const [selectedId, setSelectedId] = useState(null)
      const [draft, setDraft] = useState(false)
      const [detail, setDetail] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [tutorialSeen, setTutorialSeen] = useState(() => readTutorialSeen())
      const [contactIntent, setContactIntent] = useState('bug')
      const [contactErrorSummary, setContactErrorSummary] = useState('')

      useEffect(() => { setError(''); setNotice('') }, [view])
      useEffect(() => { setError(''); setNotice('') }, [selectedId])

      const loadKernel = useCallback(async () => {
        try {
          const snapshot = await api.get('/kernel/status')
          setKernel(snapshot)
          return snapshot
        } catch (cause) {
          setKernel({ connected: false, error: cause.message })
          return null
        }
      }, [])

      // 案件被删除后（或编号被回收复用），当前选中的 id 可能已经不存在：回落到新想法/首页
      useEffect(() => {
        if (!selectedId) return
        if (!Array.isArray(cases)) return
        if (cases.some(item => item.id === selectedId)) return
        setSelectedId(null)
        setView(current => (current === 'case' ? 'home' : current))
      }, [cases, selectedId])

      const loadCases = useCallback(async () => {
        try {
          const data = await api.get('/kernel/api/cases')
          const list = Array.isArray(data?.cases) ? data.cases : []
          setCases(list)
          setSelectedId(current => current ?? list[0]?.id ?? null)
          return list
        } catch (cause) {
          setCases([])
          setError(cause.message)
          return []
        }
      }, [])

      const archiveCase = async id => {
        setBusy('archive')
        try {
          await api.post(`/kernel/api/cases/${id}/archive`, {})
          await loadCases()
          setNotice('已归档。可在「案件看板」里恢复，不是删除。')
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const loadDetail = useCallback(async id => {
        if (!id) {
          setDetail(null)
          return
        }
        setBusy('detail')
        try {
          const data = await api.get(`/kernel/api/cases/${id}`)
          setDetail(data)
        } catch (cause) {
          setError(cause.message)
          setDetail(null)
        } finally {
          setBusy('')
        }
      }, [])

      useEffect(() => { loadKernel().then(() => loadCases()) }, [loadKernel, loadCases])
      useEffect(() => { loadDetail(selectedId) }, [selectedId, loadDetail])
      useEffect(() => {
        let alive = true
        Promise.all([
          api.get('/inbox?unprocessed=1&limit=50').catch(() => null),
          api.get('/vault').catch(() => null),
        ]).then(([inbox, vault]) => {
          if (!alive) return
          setInboxCount(Array.isArray(inbox?.messages) ? inbox.messages.length : 0)
          setVaultCount(Array.isArray(vault?.entries) ? vault.entries.length : 0)
        })
        return () => { alive = false }
      }, [])

      const reload = useCallback(async () => {
        await loadCases()
        await loadDetail(selectedId)
      }, [loadCases, loadDetail, selectedId])

      const createCase = async (title, domain) => {
        setBusy('create')
        setError('')
        try {
          const data = await api.post('/kernel/api/cases', { title, tech_domain: domain, inventors: '' })
          await loadCases()
          if (data?.id) setSelectedId(data.id)
          setNotice(data?.risk_warning ? '案件已创建。注意：必须完成公开风险检查。' : '案件已创建')
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const runAgent = async (agent, text, extra = {}) => {
        if (!selectedId) return
        setBusy('agent')
        setError('')
        setNotice('')
        try {
          const payload = { ...(extra && typeof extra === 'object' ? extra : {}) }
          if (agent === 'capture') payload.raw_text = text
          if (agent === 'review') payload.draft = text
          if (agent === 'prosecute') {
            payload.oa_text = text
            if (!payload.notice_date) {
              throw new Error('缺少通知书发文日 notice_date（YYYY-MM-DD）。请在 OA 解读表单填写发文日。')
            }
          }
          await api.post(`/kernel/api/cases/${selectedId}/agents`, { agent, payload })
          await loadDetail(selectedId)
          setNotice(`Agent ${agent} 执行完成`)
        } catch (cause) {
          setError(humanError(cause.message))
        } finally {
          setBusy('')
        }
      }

      const decideGate = async (gate, decision, note) => {
        if (!selectedId) return
        setBusy('gate')
        setError('')
        try {
          await api.post(`/kernel/api/cases/${selectedId}/gates`, { gate, decision, note, decided_by: 'DSH 用户' })
          await loadDetail(selectedId)
          setNotice(`${gate} 已${decision === 'PASS' ? '通过' : '驳回'}`)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const transition = async state => {
        if (!selectedId) return
        setBusy('transition')
        setError('')
        try {
          await api.post(`/kernel/api/cases/${selectedId}/transition`, { state })
          await reload()
          setNotice(`状态已推进到 ${state}`)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const addFragment = async (source, text) => {
        if (!selectedId) return
        setBusy('fragment')
        setError('')
        try {
          await api.post(`/kernel/api/cases/${selectedId}/fragments`, { source, text })
          await loadDetail(selectedId)
          setNotice('素材已加入')
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const handoffCheck = async () => {
        if (!selectedId) return null
        try {
          return await api.get(`/kernel/api/cases/${selectedId}/handoff/check`)
        } catch (cause) {
          setError(cause.message)
          return null
        }
      }

      const handoffAssemble = async (questions, classification, lockPrevious) => {
        if (!selectedId) return null
        setBusy('handoff')
        setError('')
        try {
          const data = await api.post(`/kernel/api/cases/${selectedId}/handoff`, {
            questions, classification, lock_previous: lockPrevious,
          })
          setNotice('交接包已组装')
          robotSay('info', '交接包已组装 · 5 组件版本锁定，可交给代理所')
          return data
        } catch (cause) {
          setError(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      const detailById = useMemo(() => detail, [detail])

      const openTutorial = () => {
        markTutorialSeen()
        setTutorialSeen(true)
        setView('tutorial')
      }
      const dismissTutorialTip = () => {
        markTutorialSeen()
        setTutorialSeen(true)
      }
      const openContactFeedback = (summary = '') => {
        setContactIntent('bug')
        setContactErrorSummary(String(summary || error || ''))
        setView('contact')
      }
      const startWithExample = (fillExample) => {
        try { uiCache.drafts.set('launcher:goal', fillExample ? EXAMPLE_IDEA : '') } catch { /* ignore */ }
        setDraft(true)
        setSelectedId(null)
        setView('home')
      }

      const stageNow = computeStage(draft ? null : detail)
      const currentCase = cases.find(item => String(item.id) === String(selectedId)) || null
      const isHelp = view === 'tutorial' || view === 'contact'
      const headTitle = isHelp
        ? (view === 'tutorial' ? '使用教程' : '联系我')
        : (draft ? '新想法' : ((detail && detail.title) || (currentCase && currentCase.title) || '新想法'))
      // 编辑式顶部栏：编号做眉标（等宽小字），阶段沉到进度条上方
      const headCrumb = isHelp
        ? 'HELP · 帮助'
        : (draft || !selectedId
          ? 'CASE · NEW'
          : 'CASE ' + String(selectedId).padStart(2, '0') + ' · ' + new Date().getFullYear())
      const stageIndex = stageNow ? stageNow.index : 0
      const stageTotal = stageNow ? stageNow.total : 6
      const stageLabel = stageNow ? stageNow.label : '想法'
      const helpCaseChip = draft || !selectedId
        ? 'CASE · NEW · 新想法'
        : ('CASE ' + String(selectedId).padStart(2, '0') + ' · ' + (currentCase && currentCase.title ? String(currentCase.title).slice(0, 18) : '案件'))
      const STAGE_PILL = [
        ['run', '等你开口'], ['wait', '等你确认'], ['wait', '等你勾选'],
        ['wait', '等你定稿'], ['wait', '等你确认'], ['wait', '等你回信'],
      ]
      const PILLS = {
        board: ['', '状态分布'], inbox: ['', '收件箱'], vault: ['', '本机保管'],
        ambient: ['', '被动捕获'],
        kernel: kernel && kernel.connected ? ['done', '在线'] : ['', '离线'],
        tutorial: ['run', '约 1 分钟'],
        contact: ['', '作者 BJwang01'],
      }
      const pill = isHelp
        ? (PILLS[view] || ['', '帮助'])
        : (draft ? ['run', '等你开口'] : (PILLS[view] || STAGE_PILL[Math.min(stageIndex, STAGE_PILL.length - 1)]))
      const NAV = [
        ['home', 'Agent', 'spark'],
        ['case', '案件台账', 'list'],
        ['board', '案件看板', 'grid'],
        ['inbox', '收件箱', 'mail'],
        ['vault', '密码箱', 'lock'],
        ['ambient', 'Ambient', 'radar'],
        ['kernel', '内核', 'chip'],
      ]

      const railTerm = railQuery.trim().toLowerCase()
      const shownCases = railTerm
        ? cases.filter(item => ((item.title ?? '') + ' #' + item.id + ' ' + (item.tech_domain ?? '')).toLowerCase().includes(railTerm))
        : cases
      const createdTs = item => {
        const value = Date.parse(String(item.created_at ?? '').replace(' ', 'T'))
        return Number.isFinite(value) ? value : 0
      }
      const weekAgo = Date.now() - 7 * 24 * 3600 * 1000
      const newThisWeek = cases.filter(item => createdTs(item) >= weekAgo).length
      const finalized = cases.filter(item => ['DISCLOSURE', 'AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED'].includes(item.state)).length
      const sent = cases.filter(item => ['AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED'].includes(item.state)).length
      const NAV_GROUPS = [
        { title: '案件', items: [
          ['case', '案件台账', 'list', cases.length, false],
          ['board', '案件看板', 'grid', cases.length, false],
        ] },
        { title: '信件', items: [
          ['inbox', '收件箱', 'mail', inboxCount, inboxCount > 0],
        ] },
        { title: '系统', items: [
          ['bulk', '数据', 'db', 0, false],
          ['vault', '密码箱', 'lock', vaultCount, false],
          ['ambient', 'Ambient', 'radar', 0, false],
          ['kernel', '内核', 'chip', 0, false],
        ] },
        { title: '帮助', items: [
          ['tutorial', '使用教程', 'book', 0, false],
          ['contact', '联系我', 'chat', 0, false],
        ] },
      ]

      return h('div', { className: 'v3-root' },
        h('style', null, CLIENT_CSS),
        h('div', { className: 'v3-pane' },
          h('aside', { className: 'v3-side', 'aria-label': '台账' },
            h('div', { className: 'v3-side-h' },
              h('div', null,
                h('div', { className: 'v3-side-t' }, '台账'),
                h('div', { className: 'v3-side-s' }, cases.length + ' 件在办')),
              h('button', {
                className: 'v3-newbtn',
                onClick: () => { setDraft(true); setView('home') },
              }, '+ 新想法')),
            h('div', { className: 'v3-search' },
              h('input', {
                type: 'search', placeholder: '搜案件、单号、领域\u2026',
                value: railQuery,
                onChange: event => setRailQuery(event.target.value),
                'aria-label': '搜索案件',
              })),
            h('nav', { className: 'v3-nav', 'aria-label': '台账导航' },
              h('div', { className: 'v3-nav-h' }, 'Agent'),
                draft
                  ? h('div', { className: 'v3-case-row on v3-case-pin v3-case-draft' },
                    h('span', { className: 'v3-case-no' }, '\u2014'),
                    h('span', { className: 'v3-case-t' }, '新对话 \u00b7 说一句开始'))
                  : null,
            h('div', { className: 'v3-side-list' },
              h(CasesRail, {
                cases: shownCases,
                selectedId: draft ? null : selectedId,
                busy,
                filterActive: Boolean(railTerm),
                totalCount: cases.length,
                onSelect: id => { setDraft(false); setSelectedId(id); setView('home') },
                onCreate: createCase,
                onArchive: archiveCase,
              })),
              ...NAV_GROUPS.flatMap(group => {
                const nodes = []
                if (group.title === '帮助' && !tutorialSeen) {
                  nodes.push(h('div', { key: 'help-tip', className: 'pa-help-tip', role: 'status' },
                    h('div', { className: 'tip-h' },
                      h('span', { className: 'tip-badge' }, '新'),
                      '第一次用？'),
                    h('div', { className: 'tip-b' }, '1 分钟看懂怎么用：三步，从一句话想法到交底书。'),
                    h('div', { className: 'tip-a' },
                      h('button', { type: 'button', className: 'tip-btn', onClick: openTutorial }, '看教程'),
                      h('button', { type: 'button', className: 'tip-skip', onClick: dismissTutorialTip }, '知道了'))))
                }
                nodes.push(h('div', { key: 'g-' + group.title, className: 'v3-nav-h' }, group.title))
                for (const [key, label, icon, count, hot] of group.items) {
                  nodes.push(h('button', {
                    key,
                    className: 'v3-nav-i',
                    'aria-current': view === key ? 'true' : 'false',
                    onClick: () => {
                      if (key === 'tutorial') openTutorial()
                      else if (key === 'contact') { setContactIntent('bug'); setContactErrorSummary(''); setView('contact') }
                      else setView(key)
                    },
                  },
                    h(NavIcon, { kind: icon }),
                    h('span', null, label),
                    count ? h('span', { className: 'cnt' + (hot ? ' hot' : '') }, String(count)) : null))
                }
                return nodes
              })),
            h('div', { className: 'v3-side-f' },
              h('div', { className: 'v3-side-stats' },
                h('div', null, '本周新建', h('b', null, String(newThisWeek))),
                h('div', null, '已定稿', h('b', null, String(finalized))),
                h('div', null, '已发代理所', h('b', null, String(sent)))),
              h('p', null, '右边是当前案件的会话。台账只用来看和翻，不打断推进。'),
              h('div', { className: 'v3-demo' },
                h('span', { className: kernel && kernel.connected ? 'v3-dot on' : 'v3-dot' }),
                h('span', { style: { fontSize: 11, color: 'var(--ink-2)' } }, kernel && kernel.connected ? '内核在线' : '内核离线'),
                h('span', { style: { marginLeft: 'auto', fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-2)' } }, 'BP b156')))),
          h('section', { className: 'v3-main' },
            h('header', { className: 'v3-top' + (isHelp ? ' help-top' : '') },
              h('img', { className: 'v3-mark', src: HEADER_MARK_SVG, alt: '', 'aria-hidden': 'true' }),
              h('div', { className: 'v3-top-body' },
                h('div', { className: 'v3-top-in' },
                  h('div', { className: 'v3-hd-id' },
                    h('div', { className: 'v3-crumb' }, headCrumb),
                    h('div', { className: 'v3-title v3-title-2' }, headTitle)),
                  h('div', { className: 'v3-pill', 'data-kind': pill[0] },
                    h('span', { className: 'dot' }), pill[1])),
                h('div', { className: 'v3-stage' },
                  h('span', { className: 'v3-crumb' }, isHelp ? '当前案件' : '阶段'),
                  h('span', { className: 'v3-chip-now' }, isHelp
                    ? helpCaseChip
                    : ('第 ' + (stageIndex + 1) + ' / ' + stageTotal + ' · ' + stageLabel)),
                  isHelp
                    ? h('span', { className: 'v3-stage-note' }, '打开帮助不会改变它的进度，关掉就回到原处')
                    : null)),
              isHelp ? null : h('div', {
                className: 'v3-prog', role: 'progressbar',
                'aria-valuemin': 1, 'aria-valuemax': stageTotal, 'aria-valuenow': stageIndex + 1,
                'aria-label': '案件进度',
              },
                ...Array.from({ length: stageTotal }, (_, index) => h('i', {
                  key: index,
                  'data-on': index < stageIndex ? '1' : (index === stageIndex ? 'now' : '0'),
                })))),
        error && view !== 'case' ? h('div', {
          className: 'pa-banner err', role: 'alert',
          style: { margin: '8px 14px 0', display: 'flex', gap: 8, alignItems: 'flex-start' },
        },
          h('span', { style: { flex: 1, wordBreak: 'break-word' } }, humanError(error)),
          h('button', {
            type: 'button',
            className: 'pa-banner-fb',
            onClick: () => openContactFeedback(humanError(error)),
          }, '反馈这个问题'),
          h('button', {
            className: 'pa-ghost', style: { padding: '4px 10px', flex: '0 0 auto' },
            onClick: () => setError(''),
          }, '关闭')) : null,
        notice ? h('div', { style: { margin: '8px 14px 0', fontSize: 12, color: '#10b981' } }, notice) : null,
        h('div', { className: 'pa-body' + (view === 'home' ? '' : ' v3-page') },

          h('div', { className: 'pa-main' },
            view === 'home'
              ? h(LauncherPane, {
                draft,
                cases,
                selectedId,
                onDone: async payload => {
                  await loadCases()
                  setDraft(false)
                  if (payload?.case_id) setSelectedId(payload.case_id)
                  setNotice(`编排完成：${payload?.turns ?? 0} 轮`)
                },
                onOpenCase: id => {
                  if (id) setSelectedId(id)
                  setView('case')
                },
                onNewIdea: () => setSelectedId(null),
              })
              : view === 'tutorial'
                ? h(TutorialPane, {
                  onTryExample: () => startWithExample(true),
                  onStartBlank: () => startWithExample(false),
                  onOpenContact: () => { setContactIntent('ask'); setContactErrorSummary(''); setView('contact') },
                })
              : view === 'contact'
                ? h(ContactPane, {
                  initialIntent: contactIntent,
                  errorSummary: contactErrorSummary,
                  // 诊断信息只带案件编号，不带案件标题（可能含技术方案）
                  caseLabel: draft || !selectedId
                    ? '新想法'
                    : 'CASE ' + String(selectedId).padStart(2, '0'),
                  stageLabel: '第 ' + (stageIndex + 1) + ' / ' + stageTotal + ' · ' + stageLabel,
                  avatarSrc: HEADER_MARK_SVG,
                  onCopied: () => setNotice('反馈内容已复制'),
                })
              : view === 'case'
                ? h(CasePane, {
                  detail: detailById,
                  busy: Boolean(busy),
                  error,
                  notice,
                  onError: setError,
                  onNotice: setNotice,
                  onFeedback: openContactFeedback,
                  onReload: () => loadDetail(selectedId),
                  onAgent: runAgent,
                  onGate: decideGate,
                  onTransition: transition,
                  onFragment: addFragment,
                  onHandoffCheck: handoffCheck,
                  onHandoffAssemble: handoffAssemble,
                })
                : view === 'vault'
                  ? h('div', { className: 'pa-pane pa-vault-page' }, h(VaultPanel, { mailGuide: true }), h(MailPanel), h(ImapPanel))
                  : view === 'inbox'
                    ? h(MailInboxPane, { cases, onOpenCase: id => { if (id) { setSelectedId(id); setView('case') } } })
                  : view === 'ambient'
                    ? h(AmbientPane, { onOpenCase: id => { if (id) { setSelectedId(id); setView('case') } } })
                  : view === 'bulk'
                    ? h(BulkPane, {
                      cases,
                      selectedId,
                      onOpenContact: () => { setContactIntent('ask'); setContactErrorSummary(''); setView('contact') },
                    })
                  : view === 'board'
                    ? h(BoardPane, { cases, detailById, reload: loadCases, onOpenCase: id => { if (id) { setSelectedId(id); setView('case') } } })
                  : h(KernelPane, {
                    kernel,
                    busy: Boolean(busy),
                    onRestart: async () => {
                      setBusy('kernel')
                      try {
                        const snapshot = await api.post('/kernel/restart', {})
                        setKernel(snapshot)
                        await loadCases()
                      } catch (cause) {
                        setError(cause.message)
                      } finally {
                        setBusy('')
                      }
                    },
                  }))),
      )))
    }
