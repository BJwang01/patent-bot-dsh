    function cardsForStage(key) {
      if (key === 'IDEA' || key === 'ASSESS' || key === 'FORM') return ['assess']
      if (key === 'DRAFT') return ['doc']
      if (key === 'SEND') return ['doc', 'send']
      if (key === 'FEEDBACK') return ['inbox', 'revision']
      return []
    }

    /** 从案件数据推导当前处在哪一步（纯函数，测试可直接调）。 */
    function computeStage(detail) {
      const keys = ['IDEA', 'ASSESS', 'FORM', 'DRAFT', 'SEND', 'FEEDBACK']
      const labels = { IDEA: '想法', ASSESS: '评估', FORM: '补充九点', DRAFT: '交底书', SEND: '发律师', FEEDBACK: '回信修改' }
      const stageOf = key => ({ key, label: labels[key], index: keys.indexOf(key), total: keys.length })
      if (!detail) return stageOf('IDEA')

      const artifacts = Array.isArray(detail.artifacts) ? detail.artifacts.filter(row => row.current !== 0) : []
      const kinds = new Set(artifacts.map(row => row.kind))
      const fragments = Array.isArray(detail.fragments) ? detail.fragments : []
      const nineFilled = fragments.filter(row => String(row.source ?? '').startsWith('九点表单')).length

      const gateList = Array.isArray(detail.gates)
        ? detail.gates
        : Object.entries(detail.gates ?? {}).map(([key, value]) => ({ gate: key, ...(value ?? {}) }))
      const signed = key => gateList.some(gate => (gate.gate ?? gate.key ?? '') === key
        && (gate.status === 'SIGNED' || gate.decision === 'PASS'))

      if (kinds.has('attorney_feedback')) return stageOf('FEEDBACK')
      if (signed('DISCLOSURE_SIGN') || kinds.has('handoff_packages')) return stageOf('SEND')
      if (kinds.has('disclosure')) return stageOf('DRAFT')
      if (kinds.has('form_suggestions') || nineFilled > 0) return stageOf('FORM')
      if (kinds.has('idea_assessment')) return stageOf('ASSESS')
      return stageOf('IDEA')
    }

    /** 状态轨道：让用户一眼看到"Agent 认为我在第几步"。 */
    /** 已完成环节折叠行：只展示结果摘要，展开看细节。 */
    function StageFolds({ rows }) {
      const [open, setOpen] = React.useState({})
      if (!rows || !rows.length) return null
      return h('div', { className: 'v3-folds', 'aria-label': '已完成环节' },
        ...rows.map(row => h('div', { key: row.key, className: 'v3-fold' },
          h('span', { className: 'tick', 'aria-hidden': 'true' }, '\u2713'),
          h('span', { className: 'v3-fold-t' }, row.meta ? row.label + ' \u00b7 ' + row.meta : row.label),
          row.detail ? h('button', {
            type: 'button',
            onClick: () => setOpen(value => ({ ...value, [row.key]: !value[row.key] })),
          }, open[row.key] ? '收起' : '展开') : null,
          open[row.key] && row.detail ? h('div', { className: 'v3-fold-d' }, row.detail) : null)),
      )
    }

    function StageRail({ stage }) {
      if (!stage) return null
      const keys = ['IDEA', 'ASSESS', 'FORM', 'DRAFT', 'SEND', 'FEEDBACK']
      return h('div', { className: 'pa-rail' },
        ...keys.flatMap((key, index) => {
          const label = { IDEA: '想法', ASSESS: '评估', FORM: '补充九点', DRAFT: '交底书', SEND: '发律师', FEEDBACK: '回信修改' }[key]
          const state = index < stage.index ? 'done' : index === stage.index ? 'now' : 'next'
          const node = h('div', { key, className: `pa-rail-step ${state}` },
            h('span', { className: 'pa-rail-dot' }, state === 'done' ? '✓' : String(index + 1)),
            h('span', null, label))
          return index === keys.length - 1
            ? [node]
            : [node, h('span', { key: `bar-${key}`, className: 'pa-rail-bar' })]
        }))
    }

    function NineFormCard({ caseId, onReload, onDone, compact = false, defaultOpen = false, autoGenerate = false, canDraft = true, hideWhenMissing = false, reloadSignal = 0, onLoaded }) {
      const [sug, setSug] = React.useState(null)
      const [open, setOpen] = React.useState(Boolean(defaultOpen))
      const [busy, setBusy] = React.useState('')
      const [picks, setPicks, clearPicks] = useDraft(`nine:${caseId}:picks`, {})
      const [custom, setCustom, clearCustom] = useDraft(`nine:${caseId}:custom`, {})
      const [notice, setNotice] = React.useState('')
      const [loadError, setLoadError] = React.useState('')
      const [showHints, setShowHints] = React.useState(false)

      const load = React.useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/artifacts?kind=form_suggestions`)
          if (data?.artifact) {
            setSug(unwrapArtifact(data.artifact))
            setLoadError('')
            onLoaded?.(true)
            return
          }
          // 兜底：单条接口没给 artifact 时，从列表里挑
          const list = await api.get(`/kernel/api/cases/${caseId}/artifacts`)
          const found = (list?.artifacts ?? []).filter(item => item.kind === 'form_suggestions' && item.current).pop()
          setSug(unwrapArtifact(found))
          setLoadError(found ? '' : '案件里还没有九点候选（form_suggestions 产物缺失）')
          onLoaded?.(Boolean(found))
        } catch (cause) {
          setSug(null)
          setLoadError(String(cause?.message ?? cause))
          onLoaded?.(false)
        }
      }, [caseId, onLoaded])
      React.useEffect(() => { load() }, [load, reloadSignal])

      /* 自动生成：每个案件最多一次；带 only_if_missing，宿主已有产物就直接返回不烧模型 */
  React.useEffect(() => {
    if (!autoGenerate || !caseId || sug) return undefined
    if (NINE_AUTO_DONE.has(caseId)) return undefined
    NINE_AUTO_DONE.add(caseId)
    let alive = true
    setBusy('auto')
    ;(async () => {
      try {
        await api.post(`/kernel/api/cases/${caseId}/agents`, {
          agent: 'suggest_form',
          payload: { only_if_missing: true },
        })
      } catch (error) {
        if (alive) setLoadError(`自动生成失败：${error?.message ?? error}（可点「现在生成」重试）`)
      }
      if (alive) {
        await load()
        setBusy('')
      }
    })()
    return () => { alive = false }
  }, [autoGenerate, caseId, sug, load])

  /* 轮询兜底：生成是长请求，可能在请求结束前就渲染过了 */
  React.useEffect(() => {
    if (sug || !caseId) return undefined
    if (!NINE_AUTO_DONE.has(caseId)) return undefined
    let alive = true
    let ticks = 0
    const timer = setInterval(async () => {
      ticks += 1
      if (!alive || ticks > 20) { clearInterval(timer); return }
      await load()
    }, 1500)
    return () => { alive = false; clearInterval(timer) }
  }, [sug, caseId, load])

  const toggle = (key, value) => setPicks(current => {
        const list = new Set(current[key] ?? [])
        if (list.has(value)) list.delete(value)
        else list.add(value)
        return { ...current, [key]: [...list] }
      })

      const choose = (key, value) => setPicks(current => ({ ...current, [key]: value ? [value] : [] }))

      const assemble = () => {
        const fields = sug?.fields ?? []
        const out = []
        for (const field of fields) {
          const picked = picks[field.key] ?? []
          const extra = String(custom[field.key] ?? '').trim()
          const value = [...picked, extra].filter(Boolean).join('；')
          if (value) out.push({ key: field.key, label: field.label, value })
        }
        return out
      }

      const run = async (key, action) => {
        setBusy(key); setNotice('')
        try { await action() } catch (error) { setNotice(error.message) } finally { setBusy('') }
      }

      if (!caseId) {
        return h('div', { className: 'pa-nine-idle' },
          h('span', { className: 'pa-nine-hint' },
            '先让 Agent 立项（或在上方下拉里选一个案件），就能在这里逐项填九点。'))
      }

      if (!sug && !open) {
        return h('div', { className: 'pa-nine-idle' },
          h('button', {
            className: 'pa-ghost',
            title: '重跑九点候选：发明名称、技术领域、缺点等（不动立案评估）',
            onClick: () => run('gen', async () => {
              await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'suggest_form', payload: {} })
              await load(); setOpen(true)
            }),
          }, busy === 'gen' ? '生成中…' : '让 Agent 给九点候选'),
          h('span', { className: 'pa-nine-hint' }, '按发明名称/技术领域/现有技术…逐项给可勾选的具体取值'))
      }

      const fields = sug?.fields ?? []
      // 问答阶段不展示九点卡；生成完成后（reloadSignal 触发重新加载）才出现
      if (hideWhenMissing && !sug) return null
      return h('section', { className: 'pa-nine' },
        h('div', { className: 'pa-nine-head' },
          h('span', { className: 'pa-nine-title' }, '九点候选值'),
          busy === 'auto' ? h('span', { className: 'pa-nine-hint' }, 'Agent 正在生成…') : null,
          sug ? h('span', { className: 'pa-nine-ver' }, `v${sug.version}`) : null,
          sug?.meta?.repaired ? h('span', { className: 'pa-nine-badge' }, '已修复一轮') : null,
          sug?.meta?.problems?.length ? h('span', { className: 'pa-nine-warn' }, `${sug.meta.problems.length} 处待改`) : null,
          h('button', {
            className: 'pa-ghost', style: { marginLeft: 'auto' }, disabled: Boolean(busy),
            onClick: () => run('gen', async () => {
              await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'suggest_form', payload: {} })
              await load()
            }),
          }, busy === 'gen' ? '重算中…' : '重新建议'),
          h('button', {
            className: 'pa-ghost', style: { marginLeft: 6 },
            onClick: () => {
              const next = !open
              setOpen(next)
              if (next) load()
            },
          }, open ? '收起' : '展开')),

        open
          ? h('div', { className: 'pa-nine-body' },
            fields.length
              ? null
              : h('div', { className: 'pa-nine-empty' },
                loadError || '还没读到候选值（可能是生成时本卡片已打开）。',
                h('button', {
                  className: 'pa-ghost', style: { marginLeft: 8 },
                  onClick: () => run('gen', async () => {
                    await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'suggest_form', payload: {} })
                    await load()
                  }),
                }, '现在生成')),
            ...fields.map(field => h('div', { key: field.key, className: 'pa-nine-field' },
              h('div', { className: 'pa-nine-label' }, `${field.label}`, h('span', { className: 'pa-nine-key' }, field.key)),
              h('div', { className: 'pa-nine-opts' }, ...(field.options ?? []).map((option, index) => {
                const active = field.type === 'single'
                  ? (picks[field.key] ?? [])[0] === option.value
                  : (picks[field.key] ?? []).includes(option.value)
                return h('label', { key: index, className: `pa-nine-opt${active ? ' on' : ''}` },
                  h('input', {
                    type: field.type === 'single' ? 'radio' : 'checkbox',
                    name: `nine-${field.key}`,
                    checked: active,
                    onChange: () => (field.type === 'single' ? choose(field.key, option.value) : toggle(field.key, option.value)),
                  }),
                  h('span', { className: 'pa-nine-mark', 'aria-hidden': 'true' }),
                  h('span', { className: 'pa-nine-value' }, option.value),
                  option.recommended ? h('span', { className: 'pa-nine-reco' }, '推荐') : null,
                  null)
              })),
              field.free_hint ? h('div', { className: 'pa-nine-free' }, field.free_hint) : null,
              h('input', {
                className: 'pa-nine-custom', placeholder: '自己写一条（可留空）',
                value: custom[field.key] ?? '',
                onChange: event => setCustom(current => ({ ...current, [field.key]: event.target.value })),
              }))),
            // 缺口与追问已合并到评估卡的问题卡（勾选+填空），九点表不再重复展示
            h('div', { className: 'pa-toolbar', style: { marginTop: 10 } },
              h('button', {
                className: 'pa-ghost', disabled: Boolean(busy),
                title: '只把勾选的九点存成素材，不建树、不成文（省一次模型调用）',
                onClick: () => run('save', async () => {
                  const fields = assemble()
                  if (!fields.length) { setNotice('先勾选至少一项'); return }
                  const result = await api.post(`/kernel/api/cases/${caseId}/agents`, {
                    agent: 'from_nine', payload: { fields, only_fragments: true },
                  })
                  setNotice(`已写入 ${result?.result?.fragments ?? fields.length} 条字段素材（来源：九点表单·字段名）`)
                  clearPicks(); clearCustom()
                  onReload?.(); onDone?.()
                }),
              }, busy === 'save' ? '保存中…' : '写入素材'),
              h('button', {
                className: 'pa-primary', style: { marginLeft: 'auto' }, disabled: Boolean(busy),
                title: '写素材 + 建特征树 + 生成交底书（会调用模型，约 2 次）；草稿改好后可再确认开工',
                onClick: () => run('draft', async () => {
                  const fields = assemble()
                  if (!fields.length) { setNotice('先勾选至少一项'); return }
                  const result = await api.post(`/kernel/api/cases/${caseId}/agents`, {
                    agent: 'from_nine', payload: { fields },
                  })
                  const info = result?.result ?? {}
                  setNotice(`字段素材 ${info.fragments ?? fields.length} 条 · 树必要 ${info.tree?.necessary ?? 0} / 可选 ${info.tree?.optional ?? 0} · 交底书 v${info.disclosure?.version ?? '?'}`)
                  clearPicks(); clearCustom()
                  await load(); onDone?.(); onReload?.()
                }),
              }, busy === 'draft' ? '生成中（建树 + 成文）…' : '按九点生成交底书')),
            notice ? h('div', { className: 'pa-nine-notice' }, notice) : null)
          : null)
    }

    function DisclosurePane({ caseId, fallbackTitle, onReload }) {
      const [doc, setDoc] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [edit, setEdit] = React.useState('')
      const [buffer, setBuffer] = React.useState('')
      const [diff, setDiff] = React.useState(null)

      const load = useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/artifacts?kind=disclosure`)
          setDoc(data.artifact ?? null)
          setError('')
        } catch (cause) { setError(cause.message) }
      }, [caseId])
      useEffect(() => { load() }, [load])

      const rows = value => (Array.isArray(value) ? value : [])
      const content = doc?.content ?? null

      const run = async (key, action) => {
        setBusy(key); setError(''); setNotice('')
        try { return await action() } catch (cause) { setError(cause.message); return null } finally { setBusy('') }
      }

      const save = async (kind) => run('save', async () => {
        const next = { ...(content ?? {}) }
        next[kind] = buffer
        await api.post(`/kernel/api/cases/${caseId}/artifacts`, { kind: 'disclosure', content: next })
        setEdit(''); setNotice('已保存'); await load(); onReload?.()
      })

      const actions = h('div', { className: 'pa-toolbar', style: { marginBottom: 14 } },
        h('button', { className: 'pa-primary', disabled: Boolean(busy), onClick: () => run('gen', async () => {
          await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'draft', payload: {} })
          setNotice(doc ? '已重新生成' : '已生成交底书'); await load(); onReload?.()
        }) }, busy === 'gen' ? '生成中…' : (doc ? '重新生成' : '生成交底书')),
        h('button', { className: 'pa-ghost', disabled: !doc, onClick: () => downloadFile(`${PREFIX}/kernel/api/cases/${caseId}/export/disclosure.docx`, `disclosure-${caseId}.docx`).catch(error => setError(`导出失败：${error.message}`)) }, '导出 Word'),
        h('button', { className: 'pa-ghost', disabled: !doc || Boolean(busy), onClick: () => run('diff', async () => {
          setDiff(await api.get(`/kernel/api/cases/${caseId}/artifacts/diff?kind=disclosure`).catch(() => null))
        }) }, '对比上一版'),
        h('button', { className: 'pa-ghost', disabled: !doc, onClick: () => run('copy', async () => {
          await navigator.clipboard.writeText(toPlainText(content, fallbackTitle)); setNotice('全文已复制')
        }) }, '复制全文'),
        doc ? h('span', { className: 'pa-doc-ver' }, `v${doc.version}`) : null)

      if (!doc) {
        return h('div', { className: 'pa-pane' },
          h('div', { className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '技术交底书'),
            h('div', { className: 'pa-doc-empty', style: { marginBottom: 12 } },
              '还没有交底书。可以先让 Agent 出九点候选、点选后生成；也可以直接走特征树路径。'),
            h(NineFormCard, { caseId, onReload, onDone: load }),
            actions,
            error ? h('div', { className: 'pa-banner err', role: 'alert' }, error) : null))
      }

      const sectionHead = (num, title, field, kind) => h('div', { className: 'pa-doc-top' },
        h('span', { className: 'pa-doc-num' }, num),
        h('span', { className: 'pa-doc-title' }, title),
        kind ? h('button', {
          className: 'pa-ghost', style: { marginLeft: 'auto' },
          onClick: () => {
            if (edit === field) { setEdit(''); return }
            setEdit(field)
            setBuffer(String(content?.[field] ?? ''))
          },
        }, edit === field ? '取消' : '编辑') : null,
        kind && edit === field
          ? h('button', { className: 'pa-primary', style: { marginLeft: 6 }, disabled: busy === 'save', onClick: () => save(kind === 'claims' ? 'claims' : field) },
            busy === 'save' ? '保存中…' : '保存')
          : null)

      const textSection = (num, title, field) => h('section', { className: 'pa-doc-block' },
        sectionHead(num, title, field, 'text'),
        edit === field
          ? h('textarea', {
            className: 'pa-fld', rows: 6, style: { width: '100%', lineHeight: 1.8, marginTop: 8 },
            value: buffer, onChange: event => setBuffer(event.target.value),
          })
          : (content?.[field]
            ? h('div', { className: 'pa-doc-p' }, content[field])
            : h('div', { className: 'pa-doc-empty' }, '（还没写）')))

      const listSection = (num, title, items, render) => (items.length
        ? h('section', { className: 'pa-doc-block' },
          sectionHead(num, title),
          h('div', { className: 'pa-doc-list' }, ...items.map((item, index) => h('div', { className: 'pa-doc-item', key: index },
            h('span', { className: 'pa-doc-item-no' }, `${index + 1}`), render(item, index)))))
        : null)

      return h('div', { className: 'pa-pane' },
        h('div', { className: 'pa-doc' },
          h('div', { className: 'pa-doc-head' },
            h('div', { className: 'pa-doc-kicker' }, 'TECHNICAL DISCLOSURE'),
            h('h2', { className: 'pa-doc-name' }, content?.title || fallbackTitle || '技术交底书'),
            h('div', { className: 'pa-doc-meta' },
              `v${doc.version}`, content?.inferences?.length ? ` · ${content.inferences.length} 处推断` : '',
              Array.isArray(content?.self_check) ? ` · ${content.self_check.length} 条自检` : '')),
          actions,
          error ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginBottom: 10 } }, error) : null,
          notice ? h('div', { className: 'pa-doc-note' }, notice) : null,
      h(NineFormCard, { caseId, onReload, onDone: load }),

          textSection('01', '技术领域', 'technical_field'),
          textSection('02', '背景技术', 'background'),
          listSection('03', '现有技术的缺点', rows(content?.drawbacks), item => h('span', null,
            h('strong', null, item.a ?? ''), item.b ? `：${item.b}` : '')),
          listSection('04', '要解决的技术问题', rows(content?.problems), item => h('span', null, item.a ?? '')),
          textSection('05', '发明内容', 'invention_content'),
          listSection('06', '技术方案步骤', rows(content?.steps), item => h('span', null,
            h('strong', null, item.a ?? '步骤'), item.b ? h('span', { className: 'pa-doc-sub' }, `　${item.b}`) : null,
            item.c ? h('div', { className: 'pa-doc-param' }, item.c) : null)),
          listSection('07', '与现有技术相比的优点', rows(content?.benefits), item => h('span', null,
            h('strong', null, item.a ?? ''), item.b ? `。${item.b}` : '')),
          listSection('08', '技术关键点与保护点', rows(content?.keypoints), item => h('span', null, item.a ?? '')),
          textSection('09', '具体实施方式', 'embodiments'),
          listSection('10', '附图说明', rows(content?.figures), item => h('span', null,
            h('span', { className: 'pa-doc-fig' }, item.a ?? '图'), item.b ?? '')),
          textSection('11', '附图说明（文字）', 'drawings'),

          h('section', { className: 'pa-doc-block' },
        h('div', { className: 'pa-doc-top' },
          h('span', { className: 'pa-doc-num' }, '12'),
          h('span', { className: 'pa-doc-title' }, '关于权利要求')),
        h('div', { className: 'pa-doc-p' },
          '本交底书不包含权利要求书。权利要求由代理律师根据技术方案与保护点撰写；交底书里的任何表述都不构成权利要求文本。')),
      rows(content?.inferences).length
            ? h('section', { className: 'pa-doc-block' },
              sectionHead('A', '推断值清单（正文标 ※）'),
              h('div', { className: 'pa-doc-list' }, ...rows(content.inferences).map((item, index) => h('div', { className: 'pa-doc-item', key: index },
                h('span', { className: 'pa-doc-fig' }, item.id ?? '※'),
                h('span', null, String(item.value ?? ''), item.basis ? h('span', { className: 'pa-doc-sub' }, `　依据：${item.basis}`) : null)))))
            : null,

          rows(content?.self_check).length
            ? h('section', { className: 'pa-doc-block' },
              sectionHead('B', '自检清单'),
              h('div', { className: 'pa-doc-list' }, ...rows(content.self_check).map((item, index) => h('div', { className: 'pa-doc-item', key: index },
                h('span', { className: `pa-doc-status ${String(item.status ?? '').toLowerCase()}` }, item.status ?? ''),
                h('span', null, h('strong', null, item.item ?? ''),
                  item.detail ? h('span', { className: 'pa-doc-sub' }, `　${item.detail}`) : null,
                  item.from === 'rule' ? h('span', { className: 'pa-doc-tag' }, '规则') : null)))))
            : null,

          rows(content?.pending).length
            ? h('section', { className: 'pa-doc-block' },
              sectionHead('C', '待补充（须发明人确认）'),
              h('div', { className: 'pa-doc-list' }, ...rows(content.pending).map((item, index) => h('div', { className: 'pa-doc-item', key: index },
                h('span', { className: 'pa-doc-fig' }, '·'), h('span', null, String(item))))))
            : null,

          diff?.ok
            ? h('section', { className: 'pa-doc-block' },
              h('div', { className: 'pa-doc-top' },
                h('span', { className: 'pa-doc-num' }, 'D'),
                h('span', { className: 'pa-doc-title' }, `版本对比 v${diff.from.version} → v${diff.to.version}`),
                h('button', { className: 'pa-ghost', style: { marginLeft: 'auto' }, onClick: () => setDiff(null) }, '关闭')),
              h('div', { className: 'pa-doc-diff' }, ...diff.rows.slice(0, 120).map((row, index) => h('div', {
                key: index, className: `pa-doc-diff-row ${row.type}`,
              }, `${row.type === 'add' ? '+ ' : row.type === 'del' ? '- ' : '  '}${row.text}`))))
            : null)
      )
    }

    function toPlainText(content, fallbackTitle) {
      const rows = value => (Array.isArray(value) ? value : [])
      const lines = [content?.title || fallbackTitle || '技术交底书', '']
      const push = (title, body) => { if (body) lines.push(`【${title}】`, body, '') }
      push('技术领域', content?.technical_field)
      push('背景技术', content?.background)
      if (rows(content?.drawbacks).length) push('现有技术的缺点', rows(content.drawbacks).map((item, index) => `${index + 1}. ${item.a ?? ''}：${item.b ?? ''}`).join('\n'))
      if (rows(content?.problems).length) push('要解决的技术问题', rows(content.problems).map((item, index) => `${index + 1}. ${item.a ?? ''}`).join('\n'))
      push('发明内容', content?.invention_content)
      if (rows(content?.steps).length) push('技术方案', rows(content.steps).map((item, index) => `${index + 1}. ${item.a ?? ''}\n${item.b ?? ''}${item.c ? `\n参数：${item.c}` : ''}`).join('\n'))
      if (rows(content?.benefits).length) push('优点', rows(content.benefits).map((item, index) => `${index + 1}. ${item.a ?? ''}。${item.b ?? ''}`).join('\n'))
      if (rows(content?.keypoints).length) push('关键点', rows(content.keypoints).map((item, index) => `${index + 1}. ${item.a ?? ''}`).join('\n'))
      push('具体实施方式', content?.embodiments)
      if (rows(content?.figures).length) push('附图说明', rows(content.figures).map(item => `${item.a ?? '图'}　${item.b ?? ''}`).join('\n'))
      push('附图说明（文字）', content?.drawings)
      return lines.join('\n')
    }

    /** 版本清理：按 kind 保留最近 N 版，current 永远保留。 */
    function PruneCard({ caseId, artifacts, onReload }) {
      const [keep, setKeep] = React.useState(3)
      const [busy, setBusy] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [cleanupError, setCleanupError] = React.useState('')
      const counts = {}
      for (const item of artifacts ?? []) counts[item.kind] = (counts[item.kind] ?? 0) + 1
      const kinds = Object.entries(counts).sort((a, b) => b[1] - a[1])
      const waste = kinds.reduce((sum, [, n]) => sum + Math.max(0, n - keep), 0)

      const run = async (kind) => {
        setBusy(kind ?? 'all')
        setMessage('')
        setCleanupError('')
        try {
          const body = { keep }
          if (kind) body.kind = kind
          const result = await api.post(`/kernel/api/cases/${caseId}/artifacts/prune`, body)
          setMessage(result.deleted ? `已删除 ${result.deleted} 个旧版本` : '没有可清理的旧版本')
          await onReload?.()
        } catch (error) {
          setCleanupError(error.message)
        } finally {
          setBusy('')
        }
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '版本清理',
          h('span', { className: 'act' }, waste ? `可清理 ${waste} 个` : '已是最简')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
          '旧版本不会进入模型上下文（能力只读 current 版本），但会占数据库和版本列表。',
          h('br'),
          '每次清理按 kind 保留最近若干版，当前版本永远保留。'),
        h('div', { className: 'pa-toolbar', style: { marginBottom: 8 } },
          h('span', { style: { fontSize: 11, color: T.sub } }, '保留'),
          h('select', {
            className: 'pa-fld', style: { width: 90 }, value: keep,
            onChange: event => setKeep(Number(event.target.value)),
          },
            ...[1, 2, 3, 5, 10].map(n => h('option', { key: n, value: n }, `${n} 版`))),
          h('button', {
            className: 'pa-primary', disabled: Boolean(busy) || !waste,
            onClick: () => run(null),
          }, busy === 'all' ? '清理中…' : '清理全部')),
        h('div', { className: 'pa-case-list' },
          ...kinds.map(([kind, n]) => h('div', { key: kind, className: 'pa-case-row' },
            h('span', { className: 'pa-case-id' }, String(n)),
            h('span', { className: 'pa-case-name' }, kind),
            h('span', { className: 'pa-case-date' }, n > keep ? `可删 ${n - keep}` : '—'),
            h('button', {
              className: 'pa-ghost', disabled: Boolean(busy) || n <= keep,
              onClick: () => run(kind),
            }, busy === kind ? '清理中…' : '清理')))),
        cleanupError ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginTop: 8 } }, cleanupError) : null,
        message ? h('div', { className: 'pa-banner ok', style: { marginTop: 8 } }, message) : null)
    }

    function CasePane({ detail, busy, onReload, onAgent, onGate, onTransition, onFragment, onHandoffCheck, onHandoffAssemble, notice, error, onError, onNotice, onFeedback}) {
      const [tab, setTab] = useState('overview')
      const [agentId, setAgentId] = useState('capture')
      const [payloadText, setPayloadText] = useState('')
      const [noticeDate, setNoticeDate] = useState('')
      const [noticeType, setNoticeType] = useState('一通')
      const [artifactKind, setArtifactKind] = useState('')
      const [fragSource, setFragSource] = useState('实验记录')
      const [fragText, setFragText] = useState('')
      const [questions, setQuestions] = useState('')
      const [handoff, setHandoff] = useState(null)
      const [gateNote, setGateNote] = useState('')
      const [audit, setAudit] = useState(null)
      const [reviewBusy, setReviewBusy] = useState('')

      useEffect(() => {
        if (tab !== 'traceability' || audit || !detail?.id) return
        let alive = true
        api.get(`/kernel/api/cases/${detail.id}/traceability`)
          .then(data => { if (alive) setAudit(data && typeof data === 'object' ? data : null) })
          .catch(() => { /* no stored audit yet */ })
        return () => { alive = false }
      }, [tab, detail?.id, audit])

      // 切页签时清掉串页错误，避免交底书还挂着上一页的 OA 粉条
      useEffect(() => { onError?.('') }, [tab])

      if (!detail) {
        return h('div', { className: 'pa-pane', style: { alignItems: 'center', justifyContent: 'center' } },
          h('div', { style: { color: T.sub, fontSize: 12 } }, '左边选一个案件'))
      }

      const artifacts = detail.artifacts ?? []
      const gatesMap = detail.gates ?? {}
      const fragments = detail.fragments ?? []
      const runs = detail.runs ?? []
      const risk = detail.disclosure_check
      const kinds = [...new Set(artifacts.map(item => item.kind))]
      const current = artifacts.find(item => item.kind === (artifactKind || kinds[0]))
      const content = current?.content
      const chatPane = h(ChatPane, { detail, onError, onNotice })

      const tabs = [
        ['chat', '对话'],
        ['overview', '概览'],
        ['disclosure', '交底书'],
        ['materials', `素材 ${fragments.length}`],
        ['artifacts', `产物 ${artifacts.length}`],
        ['gates', 'Gate'],
        ['traceability', '溯源'],
        ['handoff', '交接包'],
      ]

      const searchPane = h(SearchCard, { caseId: detail.id, onError, onNotice, onReload })

      const overview = h('div', { className: 'pa-pane' },
        h(DeadlineCard, { caseId: detail.id, onError, onNotice }),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '案件',
            h('span', { className: 'act' }, detail.created_at || '')),
          h('div', { style: { fontSize: 15, fontWeight: 700, marginBottom: 6 } }, detail.title),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 } },
            h(StateChip, { state: detail.state }),
            h('span', { className: 'pa-chip' }, detail.tech_domain || '未填领域'),
            h('span', { className: 'pa-chip' }, detail.inventors || '未填发明人'),
            h('span', { className: 'pa-chip' }, `素材 ${fragments.length}`),
            h('span', { className: 'pa-chip' }, `产物 ${artifacts.length}`)),
          h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
            ...kinds.map(kind => h('span', { key: kind, className: 'pa-chip', style: { color: '#22d3ee' } }, kind)))),
        h(RiskCheckCard, {
          caseId: detail.id,
          risk,
          busy: Boolean(busy),
          onSaved: () => onReload?.(),
          onError,
          onNotice,
        }),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '状态推进',
            h('span', { className: 'act' }, '只能沿流程往前走；未签 Gate 会被 409 拒绝')),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
            ...['IDEA', 'SCREEN', 'DISCLOSURE', 'AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED'].map(state => {
              const allowed = Array.isArray(detail.next_states) ? detail.next_states : null
              const legal = !allowed || allowed.includes(state)
              return h('button', {
                key: state,
                className: 'pa-ghost',
                title: legal ? '' : `不能从 ${detail.state} 直接到 ${state}`,
                style: state === detail.state
                  ? { borderColor: '#7c5cff', color: '#7c5cff' }
                  : (legal ? undefined : { opacity: 0.35 }),
                disabled: Boolean(busy) || state === detail.state || !legal,
                onClick: () => onTransition(state),
              }, state)
            }))),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), 'Agent 调用记录',
            h('span', { className: 'act' }, `${runs.length} 次 · 约 ${runs.reduce((s, r) => s + Number(r.prompt_tokens || 0) + Number(r.completion_tokens || 0), 0)} tokens`)),
          runs.length
            ? h('table', { className: 'pa-table' },
              h('thead', null, h('tr', null, ...['时间', 'Agent', '模型', 'tokens', '状态'].map(t => h('th', { key: t }, t)))),
              h('tbody', null, ...runs.slice(0, 8).map((run, index) => h('tr', { key: index },
                h('td', { style: { color: T.sub, fontSize: 10.5 } }, String(run.created_at || '').slice(5, 16)),
                h('td', null, run.agent),
                h('td', { style: { color: T.sub } }, run.model || '—'),
                h('td', { style: { color: T.sub, fontSize: 10.5 } }, `${Number(run.prompt_tokens || 0) + Number(run.completion_tokens || 0)}` || '—'),
                h('td', { style: { color: run.status === 'OK' ? '#10b981' : '#ef4444' } }, run.status || '—')))))
            : h('div', { style: { fontSize: 11.5, color: T.sub } }, '还没有调用记录。')),
        notice ? h('div', { style: { fontSize: 12, color: '#10b981' } }, notice) : null,
      )

      const materials = h('div', { className: 'pa-pane' },
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '加素材',
            h('span', { className: 'act' }, fragments.length ? `${fragments.length} 条已入库` : '空池时 Agent 拒绝执行')),
          h('div', { className: 'pa-toolbar', style: { marginBottom: 8 } },
            h('select', {
              className: 'pa-fld', style: { width: 160 }, value: fragSource,
              onChange: event => setFragSource(event.target.value),
            },
              h('option', { value: '实验记录' }, '实验记录'),
              h('option', { value: 'code' }, '代码/提交'),
              h('option', { value: 'doc' }, '设计文档'),
              h('option', { value: 'im' }, '沟通记录'),
              h('option', { value: 'experiment' }, '实验数据'))),
          h('textarea', {
            className: 'pa-fld', style: { minHeight: 90 },
            placeholder: '粘贴素材原文。每条会自动分配 FR-xxxx 可引用 ID。',
            value: fragText, onChange: event => setFragText(event.target.value),
          }),
          h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
            h('button', {
              className: 'pa-primary', disabled: Boolean(busy) || !fragText.trim(),
              onClick: async () => {
                await onFragment(fragSource, fragText)
                setFragText('')
              },
            }, busy ? '提交中…' : '加为素材'))),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '素材池',
            h('span', { className: 'act' }, `${fragments.length} 条`)),
          fragments.length
            ? h(MaterialList, { fragments })
            : h('div', { style: { fontSize: 11.5, color: T.sub } }, '还没有素材。')),
      )

      const disclosurePane = h(DisclosurePane, { caseId: detail.id, fallbackTitle: detail.title, onReload })

      const artifactsPane = h('div', { className: 'pa-pane' },
        h(PruneCard, {
          caseId: detail.id,
          artifacts: detail.artifacts ?? [],
          onReload,
        }),
        searchPane,
        h(DiffCard, { caseId: detail.id, onError }),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '跑一个能力',
            h('span', { className: 'act' }, '真实调用模型')),
          h('div', { className: 'pa-toolbar', style: { marginBottom: 8 } },
            h('select', {
              className: 'pa-fld', style: { width: 200 }, value: agentId,
              onChange: event => setAgentId(event.target.value),
            },
              h('option', { value: 'capture' }, 'capture · Idea 捕获'),
              h('option', { value: 'draft_tree' }, 'draft_tree · 特征树'),
              h('option', { value: 'search' }, 'search · 检索策略'),
              h('option', { value: 'draft' }, 'draft · 交底书成文'),
              h('option', { value: 'review' }, 'review · 代理稿审核'),
              h('option', { value: 'prosecute' }, 'prosecute · OA 解读'))),
          (agentId === 'capture' || agentId === 'review' || agentId === 'prosecute')
            ? h('textarea', {
              className: 'pa-fld', style: { minHeight: 70 },
              placeholder: agentId === 'capture' ? '一句话想法原文' : agentId === 'review' ? '粘贴代理稿全文' : '粘贴 OA 通知书全文',
              value: payloadText, onChange: event => setPayloadText(event.target.value),
            })
            : null,
          agentId === 'prosecute'
            ? h('div', {
              className: 'pa-toolbar',
              style: { marginTop: 8, flexWrap: 'wrap', gap: 8, alignItems: 'center' },
            },
              h('label', { style: { fontSize: 11.5, color: T.sub, display: 'flex', gap: 6, alignItems: 'center' } },
                '发文日',
                h('input', {
                  className: 'pa-fld', type: 'text', inputMode: 'numeric', placeholder: 'YYYY-MM-DD（必填）',
                  lang: 'zh-CN', value: noticeDate, style: { width: 150 },
                  onChange: event => setNoticeDate(event.target.value.trim()),
                })),
              h('label', { style: { fontSize: 11.5, color: T.sub, display: 'flex', gap: 6, alignItems: 'center' } },
                '通知书',
                h('select', {
                  className: 'pa-fld', value: noticeType, style: { width: 120 },
                  onChange: event => setNoticeType(event.target.value),
                },
                  h('option', { value: '一通' }, '一通（+4 个月）'),
                  h('option', { value: '再通' }, '再通（+2 个月）'))),
              h('span', { style: { fontSize: 10.5, color: T.sub } }, '期限按发文日计算，不填发文日会直接失败'))
            : null,
          h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
            h('button', {
              className: 'pa-ghost',
              onClick: () => downloadFile(`${PREFIX}/kernel/api/cases/${detail.id}/export/disclosure.docx`, `disclosure-${detail.id}.docx`).catch(error => onNotice?.(error.message)),
            }, '导出交底书 Word'),
            h('button', {
              className: 'pa-primary',
              disabled: Boolean(busy) || (agentId === 'prosecute' && !/^\d{4}-\d{2}-\d{2}$/.test(noticeDate)),
              title: agentId === 'prosecute' && !/^\d{4}-\d{2}-\d{2}$/.test(noticeDate) ? '请先填写通知书发文日' : '',
              onClick: () => onAgent(agentId, payloadText, agentId === 'prosecute'
                ? {
                  notice_date: noticeDate,
                  notice_type: noticeType === '再通' ? '第二次审查意见通知书' : '第一次审查意见通知书',
                }
                : undefined),
            }, busy ? '执行中…' : '执行'),
            h('button', { className: 'pa-ghost', onClick: onReload }, '刷新产物'))),
        artifacts.length
          ? h('div', { className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '产物',
              h('span', { className: 'act' }, `${artifacts.length} 件`)),
            h('div', { className: 'pa-toolbar', style: { marginBottom: 10 } },
              ...kinds.map(kind => h('button', {
                key: kind,
                className: 'pa-tab',
                'aria-pressed': (artifactKind || kinds[0]) === kind,
                style: (artifactKind || kinds[0]) === kind
                  ? { background: T.layer2, color: T.text, borderColor: 'color-mix(in srgb, #7c5cff 40%, transparent)' }
                  : undefined,
                onClick: () => setArtifactKind(kind),
              }, kind))),
            content === undefined || content === null
              ? h('div', { style: { fontSize: 11.5, color: T.sub } }, '这个产物没有内容')
              : typeof content === 'string'
                ? h('div', { className: 'pa-doc' }, ...renderMarkdown(content))
                : h('pre', {
                  className: 'pa-doc',
                  style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 11.5, margin: 0 },
                }, JSON.stringify(content, null, 2)))
          : h('div', { className: 'pa-sec', style: { fontSize: 11.5, color: T.sub } },
            '还没有产物。空素材时 Agent 会拒绝执行——先到「素材」加两条。'),
      )

      const GATE_STAGE = {
        IDEA_CONFIRM: ['IDEA', 'SCREEN'],
        SCREEN_DECISION: ['IDEA', 'SCREEN'],
        DISCLOSURE_SIGN: ['SCREEN', 'DISCLOSURE'],
        FILING_SIGN: ['AGENCY', 'FILING'],
        RESPONSE_SIGN: ['EXAM', 'RESPONSE'],
        ARCHIVE_CONFIRM: ['EXAM', 'RESPONSE', 'CLOSED'],
      }
      const gatesPane = h('div', { className: 'pa-pane', style: { overflow: 'auto' } },
        h('div', { className: 'pa-banner warn', role: 'status' },
          h('div', null,
            h('div', { style: { fontWeight: 700, marginBottom: 2 } }, '6 个人工 Gate 是硬拦截'),
            h('div', { style: { color: T.sub } }, '未通过时推进状态返回 409，Agent 也绕不过去；决策只有 PASS / REJECT，签署权永远在人。卡片可滚动查看全部六门。'))),
        ...Object.entries(gatesMap).map(([key, gate]) => {
          const decision = gate.decision || 'PENDING'
          const color = decision === 'PASS' ? '#10b981' : decision === 'REJECT' ? '#ef4444' : '#f59e0b'
          const allowedStates = GATE_STAGE[key] || null
          const stageOk = !allowedStates || allowedStates.includes(detail.state)
          return h('div', { key, className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), key,
              h('span', {
                className: 'pa-chip',
                style: { marginLeft: 'auto', borderColor: `${color}66`, color },
              }, decision)),
            h('div', { style: { fontSize: 11.5, color: T.sub, marginBottom: 6 } }, gate.label || ''),
            gate.at
              ? h('div', { style: { fontSize: 10.5, color: T.sub, marginBottom: 6 } },
                `${gate.at}${gate.note ? ` · ${gate.note}` : ''}`)
              : null,
            h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
              h('input', {
                className: 'pa-fld', style: { maxWidth: 320 }, placeholder: '决策意见/备注（可空）',
                value: gateNote, onChange: event => setGateNote(event.target.value),
              }),
              h('button', {
                className: stageOk ? 'pa-primary' : 'pa-ghost',
                disabled: Boolean(busy) || !stageOk,
                title: stageOk ? '' : `当前阶段 ${detail.state} 不能签此门（需 ${ (allowedStates || []).join(' / ') }）`,
                onClick: () => {
                  // Gate 是这套系统唯一的人工卡点：单击即签太轻，先确认
                  const ok = askConfirm(`确认签署「${gate.label || key}」？\n\n` +
                    `案件 #${detail.id} · ${detail.title || ''}\n` +
                    (gateNote ? `备注：${gateNote}\n` : '') +
                    '\n签署即写入审计记录，之后推进不再拦这一步。')
                  if (ok) onGate(key, 'PASS', gateNote)
                },
              }, stageOk ? '通过' : '本阶段不可签'),
              h('button', {
                className: 'pa-ghost', disabled: Boolean(busy) || !stageOk,
                onClick: () => onGate(key, 'REJECT', gateNote),
              }, '驳回')))
        }),
      )

      const handoffPane = h('div', { className: 'pa-pane' },
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '交接包',
            h('span', { className: 'act' }, '5 组件缺一不可发')),
          h('div', { className: 'pa-toolbar', style: { marginBottom: 8 } },
            h('button', {
              className: 'pa-ghost', disabled: Boolean(busy),
              onClick: async () => setHandoff(await onHandoffCheck()),
            }, '检查组件')),
          handoff
            ? h('div', { style: { display: 'grid', gap: 5 } },
              ...Object.entries(handoff.components ?? {}).map(([key, item]) => h('div', {
                key,
                style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '4px 0' },
              },
                h('span', { style: { color: item.ready ? '#10b981' : '#ef4444', width: 14 } }, item.ready ? '✓' : '✗'),
                h('span', { style: { flex: 1 } }, item.label ?? key),
                h('span', { style: { color: T.sub, fontSize: 10.5 } }, item.ready ? '就绪' : '缺失'))),
              h('div', { style: { fontSize: 11, color: T.sub, marginTop: 6 } },
                handoff.ready_to_send ? '5 组件齐全，可以组装发送' : `${handoff.completeness ?? 0}/5 组件，不能发送`))
            : h('div', { style: { fontSize: 11.5, color: T.sub } }, '还没检查。')),
        h('div', { className: 'pa-sec' },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '组装'),
          h('div', { style: { fontSize: 11, color: T.sub, marginBottom: 6 } },
            ['IDEA', 'SCREEN'].includes(detail.state)
              ? `当前是 ${detail.state} 阶段。组装交接包请等到交底书定稿之后；现在先把特征树和交底书写好。`
              : '3 个重点问题必须由人提供，Agent 不编造。'),
          h('textarea', {
            className: 'pa-fld', style: { minHeight: 70 }, placeholder: '每行一个问题，共 3 行',
            value: questions, onChange: event => setQuestions(event.target.value),
          }),
          h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
            h('button', {
              className: ['IDEA', 'SCREEN'].includes(detail.state) ? 'pa-ghost' : 'pa-primary',
              disabled: Boolean(busy) || ['IDEA', 'SCREEN'].includes(detail.state),
              title: ['IDEA', 'SCREEN'].includes(detail.state) ? '想法/筛选阶段不要把组装交接包当主按钮' : '',
              onClick: async () => {
                const list = questions.split('\n').map(item => item.trim()).filter(Boolean)
                const result = await onHandoffAssemble(list, 'INTERNAL', false)
                if (result) setHandoff(await onHandoffCheck())
              },
            }, busy ? '组装中…' : '组装交接包'))),
      )

      const traceabilityPane = (() => {
        const hasTree = (detail.artifacts ?? []).some(item => item.kind === 'feature_tree' && item.current !== 0)
        const runTree = async () => {
          setReviewBusy('tree')
          try {
            await onAgent('draft_tree', '')
            onNotice?.('特征树已拆解，可以再点「跑一次锚定」')
          } catch (cause) {
            onError?.(humanError(cause.message))
          } finally {
            setReviewBusy('')
          }
        }
        const runAudit = async () => {
          if (!hasTree) {
            onError?.('请先执行特征树拆解。点下方「拆解特征树」生成后再锚定。')
            return
          }
          setReviewBusy('audit')
          try {
            const data = await api.post(`/kernel/api/cases/${detail.id}/traceability`, {})
            setAudit(data)
          } catch (cause) {
            onError?.(humanError(cause.message))
          } finally {
            setReviewBusy('')
          }
        }
        const runReview = async () => {
          setReviewBusy('review')
          try {
            const data = await api.post(`/kernel/api/cases/${detail.id}/traceability/review`, {})
            if (data.audit) setAudit(data.audit)
            onNotice?.(data.note || '复核完成')
          } catch (cause) {
            onError?.(humanError(cause.message))
          } finally {
            setReviewBusy('')
          }
        }
        const stateStyle = state => state === 'GROUNDED'
          ? { color: '#10b981', border: 'color-mix(in srgb, #10b981 55%, transparent)' }
          : state === 'INFERRED'
            ? { color: '#f59e0b', border: 'color-mix(in srgb, #f59e0b 55%, transparent)' }
            : { color: '#ef4444', border: 'color-mix(in srgb, #ef4444 55%, transparent)' }
        const summary = audit?.summary ?? {}
        return h('div', { className: 'pa-pane' },
          h('div', { className: 'pa-sec' },
            h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '特征树锚定溯源',
              h('span', { className: 'act' }, '证据挂在树节点上，不对权利要求打分')),
            h('div', { className: 'pa-toolbar', style: { marginBottom: 8, flexWrap: 'wrap' } },
              !hasTree
                ? h('button', {
                  className: 'pa-primary', disabled: Boolean(reviewBusy), onClick: runTree,
                }, reviewBusy === 'tree' ? '拆解中…' : '拆解特征树')
                : null,
              h('button', {
                className: hasTree ? 'pa-primary' : 'pa-ghost',
                disabled: Boolean(reviewBusy) || !hasTree,
                title: hasTree ? '' : '请先拆解特征树',
                onClick: runAudit,
              },
                reviewBusy === 'audit' ? '锚定中…' : audit ? '重新锚定' : '跑一次锚定'),
              h('button', {
                className: 'pa-ghost',
                disabled: Boolean(reviewBusy) || !audit || !(summary.missing > 0),
                onClick: runReview,
              }, reviewBusy === 'review' ? '复核中…' : '模型复核缺口'),
              audit
                ? h(React.Fragment, null,
                  h('span', { className: 'pa-chip' }, `特征 ${summary.total_features ?? 0}`),
                  h('span', { className: 'pa-chip ok' }, `锚定 ${summary.grounded ?? 0}`),
                  h('span', { className: 'pa-chip warn' }, `推断 ${summary.inferred ?? 0}`),
                  h('span', { className: `pa-chip ${summary.missing ? 'err' : 'ok'}` }, `缺口 ${summary.missing ?? 0}`),
                  h('span', { className: 'pa-chip' }, `锚定率 ${Math.round((summary.grounded_ratio ?? 0) * 100)}%`))
                : null),
            h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.7 } },
              'GROUNDED = 素材中逐字命中且锚点可程序化打开；INFERRED = 关键词分散命中，需发明人确认；MISSING = 无锚点，须补素材或删特征。权利要求草案不进溯源原文（不自证）。')),
          !audit
            ? h('div', { className: 'pa-sec', style: { fontSize: 11.5, color: T.sub, lineHeight: 1.7 } },
              hasTree
                ? '还没有锚定结果。特征树已就绪，点「跑一次锚定」。'
                : '还没有锚定结果。请先点「拆解特征树」，再锚定；交底书可选，用于反查权项。')
            : h(React.Fragment, null,
              ...(audit.tree_anchors ?? []).map(entry => h('div', {
                key: entry.feature_id,
                className: 'pa-sec',
                style: { borderLeft: `3px solid ${stateStyle(entry.anchor_state).color}` },
              },
                h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 5, flexWrap: 'wrap' } },
                  h('span', {
                    className: 'pa-chip',
                    style: { fontFamily: 'ui-monospace, monospace', fontSize: 9.5, ...stateStyle(entry.anchor_state) },
                  }, entry.feature_id),
                  h('span', { className: 'pa-chip', style: { fontSize: 9.5 } }, entry.tier),
                  h('span', {
                    className: 'pa-chip',
                    style: { fontSize: 9.5, ...stateStyle(entry.anchor_state) },
                  }, entry.anchor_state),
                  entry.reviewed_by_model
                    ? h('span', { className: 'pa-chip brand', style: { fontSize: 9.5 } }, '已复核')
                    : null,
                  h('span', { style: { marginLeft: 'auto', fontSize: 9.5, color: T.sub, fontFamily: 'ui-monospace, monospace' } },
                    `${entry.trace?.algorithm ?? ''}${entry.trace?.ratio !== undefined ? ` ${Math.round(entry.trace.ratio * 100)}%` : ''}`)),
                h('div', { style: { fontSize: 12.5, fontWeight: 600, marginBottom: 3 } }, entry.feature_label),
                (entry.claim_refs ?? []).length
                  ? h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 4 } },
                    h('span', { style: { fontSize: 10, color: T.sub } }, '写进了：'),
                    ...entry.claim_refs.map(ref => h('span', {
                      key: `${ref.no}-${ref.type}`,
                      className: 'pa-chip',
                      style: { fontSize: 9.5 },
                    }, `${ref.type} #${ref.no}`)))
                  : h('div', { style: { fontSize: 10, color: T.sub, marginBottom: 4 } }, '未写进任何权项'),
                entry.anchor_ref
                  ? h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.6 } },
                    `锚点：${entry.anchor_ref.ref_id}${entry.anchor_ref.offset === null || entry.anchor_ref.offset === undefined ? '' : ` · 偏移 ${entry.anchor_ref.offset}`}`,
                    h('br'),
                    `引文：${String(entry.anchor_ref.quote ?? '').slice(0, 160)}`)
                  : h('div', { style: { fontSize: 11, color: '#ef4444' } }, '无锚点：素材池找不到支撑'),
                entry.model_reason
                  ? h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 3 } }, `复核意见：${entry.model_reason}`)
                  : null)),
              (audit.gap_register ?? []).length
                ? h('div', { className: 'pa-sec' },
                  h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '缺口登记',
                    h('span', { className: 'act' }, `${audit.gap_register.length} 项`)),
                  ...audit.gap_register.map(gap => h('div', {
                    key: gap.gap_id,
                    style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 11.5, padding: '4px 0', flexWrap: 'wrap' },
                  },
                    h('span', { className: 'pa-chip err', style: { fontSize: 9.5, fontFamily: 'ui-monospace, monospace' } }, gap.gap_id),
                    h('span', {
                      className: `pa-chip ${gap.status === 'OPEN' ? 'warn' : 'ok'}`,
                      style: { fontSize: 9.5 },
                    }, gap.status),
                    h('span', { style: { flex: 1, minWidth: 200, color: T.sub } }, gap.detail),
                    (gap.blocks_claims ?? []).length
                      ? h('span', { style: { fontSize: 9.5, color: '#ef4444' } }, `阻断权项 ${gap.blocks_claims.join(',')}`)
                      : null)))
                : null),
          notice ? h('div', { style: { fontSize: 12, color: '#10b981' } }, notice) : null,
        )
      })()

      return h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 } },
        error
          ? h('div', {
            className: 'pa-banner err', role: 'alert',
            style: { margin: '8px 12px 0', display: 'flex', gap: 8, alignItems: 'flex-start', flexShrink: 0 },
          },
            h('span', { style: { flex: 1, wordBreak: 'break-word' } }, humanError(error)),
            h('button', {
              type: 'button',
              className: 'pa-banner-fb',
              onClick: () => onFeedback?.(humanError(error)),
            }, '反馈这个问题'),
            h('button', {
              className: 'pa-ghost', style: { padding: '4px 10px', flex: '0 0 auto' },
              onClick: () => onError?.(''),
            }, '关闭'))
          : null,
        h('div', { className: 'pa-tabs', role: 'tablist', 'aria-label': '案件视图' },
          ...tabs.map(entry => h('button', {
            key: entry[0],
            className: `pa-tab ${tab === entry[0] ? 'on' : ''}`,
            role: 'tab', 'aria-selected': tab === entry[0],
            onClick: () => setTab(entry[0]),
          }, entry[1])),
          h('span', { style: { flex: 1 } }),
          h('span', { style: { fontSize: 11, color: T.sub } }, `#${detail.id}`)),
        (tab === 'chat' ? chatPane
          : tab === 'overview' ? overview
          : tab === 'disclosure' ? disclosurePane
          : tab === 'materials' ? materials
            : tab === 'artifacts' ? artifactsPane
              : tab === 'gates' ? gatesPane
                : tab === 'traceability' ? traceabilityPane
                  : handoffPane))
    }

    /* ------------------------------------------------------------ orchestrate */

    const QUICK_ACTIONS = [
      ['拆解技术特征树', '拆解这个案子的技术特征树：分必要 / 可选 / 细节三层，给上位表述和等效替代'],
      ['写交底书 + 检索计划', '据此写一份技术交底书，并给出检索计划与特征映射模板'],
      ['诊断案件还缺什么', '诊断这个案子还缺什么：哪些材料没有、哪些 Gate 没签、下一步该做什么'],
      ['解读一份 OA 意见', '解读这份审查意见：逐条拆解质疑点、做特征映射、给出可争辩点'],
    ]

    // 面板切走会卸载组件（草稿、轨迹、落地卡都会丢）。这些是 UI 状态，放模块级缓存，
    // 切回来还在；真正的对话历史在数据库里，不受影响。
    const uiCache = { drafts: new Map(), launches: new Map() }

    // 机器小人输出框的推送收件箱：别的面板（发信、交接包…）也能往里投一行，
    // 切回入口时照样能看到最近几条。模块级存，不随组件卸载丢失。
    const OUTPUT_MAILBOX = { seq: 0, items: [], listeners: new Set() }
    /** 往机器小人的输出框里投一行（kind: mail / info / error）。 */
