    function NavIcon({ kind }) {
      const d = {
        spark: 'M8 2.2v2.4M8 11.4v2.4M2.2 8h2.4M11.4 8h2.4M4 4l1.7 1.7M10.3 10.3 12 12M12 4l-1.7 1.7M5.7 10.3 4 12',
        list: 'M3 4.5h10M3 8h10M3 11.5h6',
        grid: 'M2.6 3h4.6v4.6H2.6zM8.8 3h4.6v4.6H8.8zM2.6 8.4h4.6V13H2.6zM8.8 8.4h4.6V13H8.8z',
        mail: 'M2.4 4.4h11.2v7.6H2.4zM2.8 5.2 8 9l5.2-3.8',
        lock: 'M3.2 7h9.6v6.2H3.2zM5.6 7V5.6a2.4 2.4 0 0 1 4.8 0V7',
        chip: 'M4.6 4.6h6.8v6.8H4.6zM8 1.8v2.4M8 11.8v2.4M1.8 8h2.4M11.8 8h2.4',
        radar: 'M8 2.4a5.6 5.6 0 1 0 5.6 5.6M8 5.6a2.4 2.4 0 1 0 2.4 2.4M8 8l4.6-4.6',
        db: 'M3 4c0-1 2.2-1.6 5-1.6S13 3 13 4v8c0 1-2.2 1.6-5 1.6S3 13 3 12zM3 4c0 1 2.2 1.6 5 1.6S13 5 13 4M3 8c0 1 2.2 1.6 5 1.6S13 9 13 8',
      }
      return h('svg', { className: 'v3-ic', viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('path', { d: d[kind] || d.list, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }


    function renderMarkdown(source) {
      const lines = String(source ?? '').split(/\r?\n/)
      const out = []
      let list = []
      const flush = () => {
        if (!list.length) return
        out.push(h('ul', { key: `ul-${out.length}` }, ...list.map((item, index) => h('li', { key: index }, item))))
        list = []
      }
      lines.forEach((raw, index) => {
        const line = raw.replace(/\*\*/g, '').trimEnd()
        if (/^#{1,4}\s+/.test(line)) {
          flush()
          out.push(h('h4', { key: index }, line.replace(/^#{1,4}\s+/, '')))
          return
        }
        if (/^[-*]\s+/.test(line)) {
          list.push(line.replace(/^[-*]\s+/, ''))
          return
        }
        if (!line.trim()) {
          flush()
          return
        }
        flush()
        out.push(h('p', { key: index }, line))
      })
      flush()
      return out
    }

    function StateChip({ state }) {
      const color = STATE_COLOR[state] || '#7c5cff'
      return h('span', {
        className: 'pa-chip',
        style: { borderColor: `${color}66`, color, fontWeight: 700 },
      }, state || '—')
    }

    /* ------------------------------------------------------------- side rail */

    function CasesRail({ cases, selectedId, onSelect, onCreate, onArchive, busy, filterActive = false, totalCount = null }) {
      const [title, setTitle] = useState('')
      const [domain, setDomain] = useState('')
      const [open, setOpen] = useState(false)
      const allCount = totalCount == null ? cases.length : Number(totalCount)
      return h('div', { className: 'pa-side' },
        h('div', { className: 'pa-side-head' },
          h('div', { style: { flex: 1 } },
            h('div', { style: { fontSize: 13, fontWeight: 700 } }, '案件'),
            h('div', { style: { fontSize: 10.5, color: T.sub } }, filterActive
              ? `匹配 ${cases.length} / ${allCount} 件`
              : `内核 · ${allCount} 件`)),
          h('button', { className: 'pa-ghost', style: { padding: '4px 9px' }, onClick: () => setOpen(v => !v) },
            open ? '取消' : '+ 新建')),
        open
          ? h('div', { style: { padding: 10, borderBottom: `1px solid ${T.border}`, display: 'grid', gap: 6 } },
            h('input', {
              className: 'pa-fld', placeholder: '案件标题（如：一种缓存预取方法）', value: title,
              onChange: event => setTitle(event.target.value),
            }),
            h('input', {
              className: 'pa-fld', placeholder: '技术领域（可空）', value: domain,
              onChange: event => setDomain(event.target.value),
            }),
            h('button', {
              className: 'pa-primary', disabled: Boolean(busy) || !title.trim(),
              onClick: async () => {
                await onCreate(title.trim(), domain.trim())
                setTitle('')
                setDomain('')
                setOpen(false)
              },
            }, busy ? '创建中…' : '创建案件'))
          : null,
        h('div', { className: 'pa-list' },
          cases.length
            ? cases.map(item => h('div', { key: item.id, className: 'v3-case-item' },
              h('button', {
                className: 'v3-case-row' + (item.id === selectedId ? ' on' : ''),
                onClick: () => onSelect(item.id),
                title: item.title ?? '',
              },
                h('span', { className: 'v3-case-no' }, '#' + item.id),
                h('span', { className: 'v3-case-t' }, item.title ?? '未命名案件'),
                h('span', { className: 'v3-case-dot', 'data-state': item.state ?? 'IDEA', 'aria-hidden': 'true' })),
              h('button', {
                className: 'v3-case-archive',
                'aria-label': '归档案件 #' + item.id + '（不是删除）',
                title: '归档（不是删除）。归档后从左侧消失，可在「案件看板」恢复。',
                onClick: event => { event.stopPropagation(); onArchive?.(item.id) },
              }, '归档')))
            : h('div', { style: { fontSize: 11.5, color: T.sub, padding: 10, lineHeight: 1.7 } },
              filterActive
                ? '没有匹配的案件。试试别的关键词，或清空搜索。'
                : '内核里还没有案件。点「+ 新想法」，或到「Agent」里用一句话让 Agent 建案。')),
      )
    }

    /* -------------------------------------------------------------- case pane */

    /* ----------------------------------------------------------------- chat */

    /* ---------------------------------------------------------- deadline card */

    function MaterialList({ fragments }) {
      const [openId, setOpenId] = useState(null)
      return h('div', { style: { display: 'grid', gap: 7 } },
        ...fragments.map(fragment => {
          const open = openId === fragment.id
          const body = String(fragment.text || '')
          return h('button', {
            key: fragment.id,
            type: 'button',
            onClick: () => setOpenId(open ? null : fragment.id),
            style: {
              border: `1px solid ${T.border}`, borderRadius: 9, padding: '8px 10px', background: T.bg,
              textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', width: '100%',
            },
          },
            h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 } },
              h('span', { className: 'pa-chip', style: { color: '#7c5cff', fontFamily: 'ui-monospace, monospace' } }, fragment.id),
              h('span', { className: 'pa-chip' }, fragment.source),
              h('span', { style: { marginLeft: 'auto', fontSize: 9.5, color: T.sub } },
                String(fragment.created_at || '').slice(5, 16)),
              h('span', { style: { fontSize: 10, color: T.sub } }, open ? '收起' : '展开')),
            h('div', { style: { fontSize: 11.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' } },
              open ? body : body.slice(0, 180) + (body.length > 180 ? '…' : '')))
        }))
    }

    /** 公开风险检查：投稿 / 产品 / 开源 / 参展。这是唯一错过就永久损失的项。 */
