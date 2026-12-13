    function RiskCheckCard({ caseId, risk, busy, onSaved, onError, onNotice }) {
      const [paper, setPaper] = useState(Boolean(risk?.paper))
      const [product, setProduct] = useState(Boolean(risk?.product))
      const [opensource, setOpensource] = useState(Boolean(risk?.opensource))
      const [exhibition, setExhibition] = useState(Boolean(risk?.exhibition))
      const [note, setNote] = useState(String(risk?.note ?? ''))
      const [saving, setSaving] = useState(false)

      useEffect(() => {
        setPaper(Boolean(risk?.paper))
        setProduct(Boolean(risk?.product))
        setOpensource(Boolean(risk?.opensource))
        setExhibition(Boolean(risk?.exhibition))
        setNote(String(risk?.note ?? ''))
      }, [risk?.paper, risk?.product, risk?.opensource, risk?.exhibition, risk?.note, caseId])

      const flagged = paper || product || opensource || exhibition
      const save = async () => {
        setSaving(true)
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/risk`, {
            paper, product, opensource, exhibition, note,
          })
          onNotice?.(result.warning || (flagged ? '已登记公开风险' : '公开风险检查已保存：未命中'))
          onSaved?.()
        } catch (cause) {
          onError?.(humanError(cause.message))
        } finally {
          setSaving(false)
        }
      }

      const row = (label, value, setValue) => h('label', {
        style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' },
      },
        h('input', {
          type: 'checkbox', checked: value, disabled: Boolean(busy) || saving,
          onChange: event => setValue(event.target.checked),
        }),
        label)

      return h('div', {
        className: `pa-banner ${risk ? (flagged ? 'err' : 'ok') : 'warn'}`,
        role: 'status',
      },
        h('div', { style: { fontWeight: 700, marginBottom: 4 } },
          risk
            ? (flagged ? '已命中公开风险' : '公开风险检查：未命中')
            : '还没有做公开风险检查'),
        h('div', { style: { color: T.sub, fontSize: 11.5, lineHeight: 1.7, marginBottom: 8 } },
          '这是唯一「错过就永久损失」的检查项：是否已投稿 / 发布产品 / 开源 / 参展。'),
        h('div', { style: { display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 8 } },
          row('已投稿论文', paper, setPaper),
          row('已发布产品', product, setProduct),
          row('已开源', opensource, setOpensource),
          row('已参展/演示', exhibition, setExhibition)),
        h('input', {
          className: 'pa-fld',
          style: { width: '100%', marginBottom: 8 },
          placeholder: '备注（可空），例如：拟投稿但尚未投',
          value: note,
          onChange: event => setNote(event.target.value),
        }),
        h('button', {
          className: 'pa-primary',
          style: { minHeight: 34, padding: '7px 14px' },
          disabled: Boolean(busy) || saving,
          onClick: save,
        }, saving ? '保存中…' : (risk ? '更新公开风险检查' : '提交公开风险检查')))
    }

    /** 按发文日推算 OA 答复到期日：一通 +4 个月，再通 +2 个月。 */
    function oaDueFromNotice(noticeDate, noticeType) {
      const raw = String(noticeDate ?? '').trim()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return ''
      const parts = raw.split('-').map(Number)
      let [year, month, day] = parts
      const subsequent = /二次|再通|第\s*[2-9二三四五六七八九十]|N\s*次/i.test(String(noticeType ?? ''))
      const months = subsequent ? 2 : 4
      month += months
      while (month > 12) { month -= 12; year += 1 }
      const stamp = Date.UTC(year, month - 1, day)
      const due = new Date(stamp)
      if (due.getUTCMonth() !== month - 1) {
        const last = new Date(Date.UTC(year, month, 0))
        year = last.getUTCFullYear(); month = last.getUTCMonth() + 1; day = last.getUTCDate()
      } else {
        day = due.getUTCDate()
      }
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }

    /** 期限提醒：OA 答复等法定期限，红=14 天内，橙=30 天内。 */
    function DeadlineCard({ caseId, onError, onNotice }) {
      const [rows, setRows] = useState([])
      const [noticeDate, setNoticeDate] = useState('')
      const [noticeType, setNoticeType] = useState('一通')
      const [due, setDue] = useState('')
      const [busy, setBusy] = useState(false)

      const load = useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/deadlines`)
          setRows(data.deadlines ?? [])
        } catch (cause) {
          onError?.(humanError(cause.message))
        }
      }, [caseId])

      useEffect(() => { load() }, [load])

      useEffect(() => {
        const computed = oaDueFromNotice(noticeDate, noticeType === '再通' ? '第二次审查意见通知书' : '第一次审查意见通知书')
        if (computed) setDue(computed)
      }, [noticeDate, noticeType])

      const add = async () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) { onError?.('请填写到期日（YYYY-MM-DD）'); return }
        setBusy(true)
        try {
          const months = noticeType === '再通' ? 2 : 4
          const label = noticeDate
            ? `答复${noticeType === '再通' ? '再通' : '一通'}（按发文日 ${noticeDate} +${months} 个月）`
            : 'OA 答复期限'
          await api.post(`/kernel/api/cases/${caseId}/deadlines`, {
            kind: 'OA_REPLY', due_date: due, label,
            note: noticeDate ? `发文日 ${noticeDate}` : '',
          })
          setDue('')
          setNoticeDate('')
          await load()
          onNotice?.('已添加期限')
        } catch (cause) {
          onError?.(humanError(cause.message))
        } finally {
          setBusy(false)
        }
      }

      const complete = async id => {
        setBusy(true)
        try {
          await api.post(`/kernel/api/cases/${caseId}/deadlines/complete`, { id })
          await load()
        } catch (cause) {
          onError?.(humanError(cause.message))
        } finally {
          setBusy(false)
        }
      }

      const active = rows.filter(row => !row.completed_at)
      const nearest = active.length ? active[0] : null

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '期限',
          h('span', { className: 'act' }, active.length ? `${active.length} 项待处理` : '无')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.7, marginBottom: 8 } },
          'OA 答复期限按通知书发文日计算：一通 +4 个月，再通 +2 个月。不要从今天起算。'),
        nearest
          ? h('div', {
            style: {
              padding: '8px 10px', borderRadius: 8, marginBottom: 8,
              background: nearest.days_left <= 14 ? 'rgba(239,68,68,0.10)' : nearest.days_left <= 30 ? 'rgba(245,158,11,0.10)' : 'rgba(127,127,127,0.06)',
              border: `1px solid ${nearest.days_left <= 14 ? 'rgba(239,68,68,0.35)' : nearest.days_left <= 30 ? 'rgba(245,158,11,0.35)' : 'rgba(127,127,127,0.2)'}`,
            },
          },
            h('div', { style: { fontSize: 12, fontWeight: 650 } },
              `${nearest.label}`,
              h('span', {
                style: {
                  marginLeft: 8, fontWeight: 700,
                  color: nearest.days_left <= 14 ? '#ef4444' : nearest.days_left <= 30 ? '#f59e0b' : T.sub,
                },
              }, nearest.days_left >= 0 ? `还剩 ${nearest.days_left} 天` : `已过期 ${Math.abs(nearest.days_left)} 天`)),
            h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 2 } },
              `到期日 ${nearest.due_date}${nearest.note ? ` · ${nearest.note}` : ''}`))
          : null,
        ...active.map(row => h('div', {
          key: row.id,
          style: { display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 11.5, padding: '3px 0', color: T.sub },
        },
          h('span', { style: { flex: 1 } }, `${row.due_date}　${row.label}`),
          h('button', { className: 'pa-rev-btn', disabled: busy, onClick: () => complete(row.id) }, '完成'))),
        h('div', { style: { display: 'grid', gap: 8, marginTop: 8 } },
          h('div', { className: 'pa-toolbar', style: { flexWrap: 'wrap', gap: 8 } },
            h('label', { style: { fontSize: 11, color: T.sub, display: 'flex', alignItems: 'center', gap: 6 } },
              '发文日',
              h('input', {
                className: 'pa-fld', type: 'text', inputMode: 'numeric', placeholder: 'YYYY-MM-DD',
                lang: 'zh-CN', value: noticeDate, style: { width: 132 },
                onChange: event => setNoticeDate(event.target.value.trim()),
              })),
            h('select', {
              className: 'pa-fld', value: noticeType, style: { width: 100 },
              onChange: event => setNoticeType(event.target.value),
              'aria-label': '通知书类型',
            },
              h('option', { value: '一通' }, '一通 +4 月'),
              h('option', { value: '再通' }, '再通 +2 月')),
            h('label', { style: { fontSize: 11, color: T.sub, display: 'flex', alignItems: 'center', gap: 6 } },
              '到期日',
              h('input', {
                className: 'pa-fld', type: 'text', inputMode: 'numeric', placeholder: 'YYYY-MM-DD',
                lang: 'zh-CN', value: due, style: { width: 132 },
                onChange: event => setDue(event.target.value.trim()),
              }))),
          h('button', {
            className: 'pa-primary',
            style: { minHeight: 36, padding: '8px 16px', alignSelf: 'start' },
            disabled: busy || !due,
            onClick: add,
          }, busy ? '添加中…' : '添加答复期限')),
      )
    }

    /* -------------------------------------------------------------- diff card */

    /** 产物版本对比：只看改动，不解释语义。 */
    function DiffCard({ caseId, onError }) {
      const [diff, setDiff] = useState(null)
      const [busy, setBusy] = useState(false)

      const load = async () => {
        setBusy(true)
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/artifacts/diff?kind=disclosure`)
          setDiff(data)
        } catch (cause) {
          onError?.(cause.message)
        } finally {
          setBusy(false)
        }
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '版本对比',
          h('span', { className: 'act' }, diff?.ok ? `v${diff.from.version} → v${diff.to.version}` : '')),
        h('div', { className: 'pa-toolbar' },
          h('button', { className: 'pa-ghost', disabled: busy, onClick: load },
            busy ? '对比中…' : '对比上一版交底书'),
          diff?.ok
            ? h('span', { style: { fontSize: 10.5, color: T.sub } }, `新增 ${diff.added} 行，删除 ${diff.removed} 行`)
            : null),
        diff?.ok
          ? h('div', {
            style: {
              marginTop: 8, maxHeight: 260, overflow: 'auto', fontSize: 11,
              fontFamily: 'ui-monospace, Consolas, monospace', lineHeight: 1.7,
              background: 'rgba(127,127,127,0.05)', borderRadius: 8, padding: '8px 10px',
            },
          },
            ...diff.rows.slice(0, 120).map((row, index) => h('div', {
              key: index,
              style: {
                color: row.type === 'add' ? '#10b981' : row.type === 'del' ? '#ef4444' : T.sub,
                whiteSpace: 'pre-wrap',
              },
            }, `${row.type === 'add' ? '+ ' : row.type === 'del' ? '- ' : '  '}${row.text}`)))
          : null,
      )
    }

    /* ---------------------------------------------------------- response card */

    /** 答复意见书：修改对照表 + 意见陈述（草案）。 */
    function ResponseCard({ caseId, onError, onNotice, caseState = '' }) {
      const [plan, setPlan] = useState(null)
      const [busy, setBusy] = useState(false)
      const oaStage = ['EXAM', 'RESPONSE'].includes(String(caseState || ''))

      const load = useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/response`)
          setPlan(data.plan ?? null)
        } catch (cause) {
          onError?.(humanError(cause.message))
        }
      }, [caseId])

      useEffect(() => { load() }, [load])

      const generate = async () => {
        setBusy(true)
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/response/draft`, {})
          setPlan(result)
          onNotice?.(`已生成：修改 ${result.amendments?.length ?? 0} 项，论证 ${result.arguments?.length ?? 0} 条`)
        } catch (cause) {
          onError?.(humanError(cause.message))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '答复意见书',
          h('span', { className: 'act' }, plan ? '草案' : (oaStage ? '未生成' : '答复阶段可用'))),
        !plan
          ? h('div', null,
            h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
              oaStage
                ? '基于 OA 解读生成：修改对照表（含修改依据）+ 意见陈述 + 风险点。需要先有 OA 解读。'
                : `当前是 ${caseState || 'IDEA'} 阶段。生成答复意见书请等到审查 / 答复阶段；现在请先做特征树与交底书。`),
            h('button', {
              className: oaStage ? 'pa-primary' : 'pa-ghost',
              disabled: busy || !oaStage,
              title: oaStage ? '' : 'IDEA / 交底阶段不要把答复意见书当主按钮',
              onClick: generate,
            },
              busy ? '生成中…' : '生成答复意见书'))
          : h('div', null,
            ...(plan.amendments ?? []).map((item, index) => h('div', { key: `a${index}`, className: 'pa-rev' },
              h('div', { style: { fontWeight: 650, fontSize: 11.5 } }, item.claim),
              h('div', { style: { fontSize: 11, color: T.sub, marginTop: 2 } }, `原文：${item.original || '—'}`),
              h('div', { style: { fontSize: 11.5, marginTop: 2 } }, `改为：${item.amended}`),
              h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 2 } }, `依据：${item.basis || '待确认'}`))),
            ...(plan.arguments ?? []).map((item, index) => h('div', { key: `g${index}`, className: 'pa-rev' },
              h('div', { style: { fontWeight: 650, fontSize: 11.5 } }, item.our_position || item.examiner_claim),
              h('div', { style: { fontSize: 11, color: T.sub, marginTop: 2 } }, item.examiner_claim),
              h('div', { style: { fontSize: 11.5, marginTop: 2 } }, item.reasoning),
              item.evidence
                ? h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 2 } }, `证据：${item.evidence}`)
                : null)),
            plan.conclusion
              ? h('div', { style: { fontSize: 11, color: T.sub, marginTop: 6 } }, `结论：${plan.conclusion}`)
              : null,
            h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
              h('button', { className: 'pa-ghost', disabled: busy, onClick: generate }, '重新生成'),
              h('button', {
                className: 'pa-ghost',
                onClick: () => downloadFile(`${PREFIX}/kernel/api/cases/${caseId}/export/response.docx`, `response-${caseId}.docx`).catch(error => setNotice?.(error.message)),
              }, '导出答复稿 Word'))),
      )
    }

    /* ------------------------------------------------------------ search card */

    /** 检索结果导入：本系统不接专利库，检索由人在国知局/EPO 执行后粘贴进来。 */
    function SearchCard({ caseId, onError, onNotice, onReload }) {
      const [hits, setHits] = useState([])
      const [sources, setSources] = useState([])
      const [text, setText] = useState('')
      const [busy, setBusy] = useState('')
      const [open, setOpen] = useState(false)
      const [epo, setEpo] = useState(null)
      const [epoOpen, setEpoOpen] = useState(false)
      const [epoForm, setEpoForm] = useState({ key: '', secret: '', limit: 25 })
      const [report, setReport] = useState(null)

      const load = useCallback(async () => {
        try {
          const [hitData, sourceData, epoData, reportData] = await Promise.all([
            api.get(`/kernel/api/cases/${caseId}/search/hits`),
            api.get(`/kernel/api/cases/${caseId}/search/sources`),
            api.get(`/kernel/api/cases/${caseId}/search/source`).catch(() => null),
            api.get(`/kernel/api/cases/${caseId}/artifacts?kind=research_report`).catch(() => null),
          ])
          setHits(hitData.hits ?? [])
          setSources(sourceData.sources ?? [])
          setEpo(epoData)
          setReport(reportData?.artifact ?? null)
        } catch (cause) {
          onError?.(cause.message)
        }
      }, [caseId])

      useEffect(() => { load() }, [load])

      const run = async (key, action) => {
        setBusy(key)
        try {
          const result = await action()
          await load()
          onNotice?.(result?.note ?? '完成')
          return result
        } catch (cause) {
          onError?.(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '检索结果',
          h('span', { className: 'act' }, hits.length ? `已导入 ${hits.length} 条` : '未导入')),
        h('div', { style: { fontSize: 11, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
          '本系统不直连专利库。在国知局检索系统或 EPO 上检索后，把结果（CSV/TSV 或「公开号 | 标题 | 日期 | 申请人」）粘贴到这里。',
          h('br'),
          '导入后可以让 Agent 生成检索报告：特征 × 对比文件矩阵。'),
        h('div', { className: 'pa-epo' },
          h('div', { className: 'pa-epo-head' },
            h('span', { className: 'pa-epo-dot' }),
            h('span', { className: 'pa-epo-name' }, 'EPO OPS 自动检索'),
            h('span', { className: 'pa-epo-state' },
              epo?.configured ? '已配置' : '未配置'),
            h('button', {
              className: 'pa-ghost', style: { marginLeft: 'auto' },
              onClick: () => setEpoOpen(value => !value),
            }, epoOpen ? '收起' : '配置')),
        epoOpen
          ? h('div', { className: 'pa-epo-form' },
            h('input', {
              className: 'pa-fld', placeholder: 'Consumer Key',
              value: epoForm.key,
              onChange: event => setEpoForm(current => ({ ...current, key: event.target.value })),
            }),
            h('input', {
              className: 'pa-fld', type: 'password', placeholder: epo?.hasSecret ? 'Secret（留空则沿用已存的）' : 'Consumer Secret',
              value: epoForm.secret,
              onChange: event => setEpoForm(current => ({ ...current, secret: event.target.value })),
            }),
            h('div', { className: 'pa-toolbar' },
              h('span', { style: { fontSize: 10.5, color: T.sub } },
                epo?.key ? `当前：${epo.key}` : '在 developers.epo.org 免费注册'),
              h('button', {
                className: 'pa-primary', style: { marginLeft: 'auto' }, disabled: Boolean(busy) || !canDraft,
                onClick: () => run('epo-save', async () => {
                  await api.post(`/kernel/api/cases/${caseId}/search/source`, epoForm)
                  setEpoForm(current => ({ ...current, secret: '' }))
                  return { note: 'EPO 凭据已保存（Secret 存密码箱）' }
                }),
              }, busy === 'epo-save' ? '保存中…' : '保存')))
          : null,
        h('div', { className: 'pa-toolbar' },
          h('button', {
            className: 'pa-ghost', disabled: Boolean(busy) || !epo?.configured,
            onClick: () => run('epo-run', () => api.post(`/kernel/api/cases/${caseId}/search/run`, { limit: epo?.limit ?? 25 })),
          }, busy === 'epo-run' ? '检索中…' : '开始自动检索'),
          h('span', { style: { fontSize: 10.5, color: T.sub } },
            epo?.configured ? '按检索计划的关键词 + IPC 召回，结果直接入库' : '未配置时请用下面的手动导入'))),

        h('div', { className: 'pa-toolbar' },
          h('button', { className: 'pa-ghost', onClick: () => setOpen(value => !value) },
            open ? '收起导入框' : '导入检索结果'),
          h('button', {
            className: 'pa-primary', disabled: Boolean(busy) || !hits.length,
            onClick: () => run('report', () => api.post(`/kernel/api/cases/${caseId}/search/report`, {})),
          }, busy === 'report' ? '生成中…' : '生成检索报告')),
        open
          ? h('div', { style: { marginTop: 8 } },
            h('textarea', {
              className: 'pa-fld', rows: 6,
              style: { width: '100%', lineHeight: 1.7 },
              placeholder: '公开号,标题,摘要,申请人,公开日\nCN112345678A,一种退避对时方法,先短间隔再逐级拉长间隔,某公司,2020-06-01',
              value: text,
              onChange: event => setText(event.target.value),
            }),
            h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
              h('button', {
                className: 'pa-primary', disabled: Boolean(busy) || !text.trim(),
                onClick: async () => {
                  const result = await run('import', () => api.post(`/kernel/api/cases/${caseId}/search/import`, { text }))
                  if (result) setText('')
                },
              }, busy === 'import' ? '导入中…' : '导入'),
              h('span', { style: { fontSize: 10.5, color: T.sub } },
                sources.map(source => source.name).join(' / ') || 'manual')))
          : null,
        report?.content
          ? (() => {
            const content = report.content
            const docs = (Array.isArray(content.hits) ? content.hits : []).slice(0, 6)
            const rows = Array.isArray(content.rows) ? content.rows : []
            return h('div', { className: 'pa-report' },
              h('div', { className: 'pa-report-h' },
                h('span', { className: 'pa-report-t' }, '检索报告'),
                h('span', { className: 'pa-report-v' },
                  `v${report.version} · ${(content.hits ?? []).length} 篇对比文件`),
                h('button', {
                  className: 'pa-ghost', style: { marginLeft: 'auto' },
                  onClick: () => downloadFile(`${PREFIX}/kernel/api/cases/${caseId}/export/search-report.docx`, `search-report-${caseId}.docx`)
                    .catch(error => onError?.(error.message)),
                }, '导出 Word')),
              h('div', { className: 'pa-report-concl' }, `结论：${content.conclusion ?? '需进一步检索'}`),
              content.no_hits
                ? h('div', { className: 'pa-report-note' },
                  `本次检索 0 命中${content.search_error ? `（${content.search_error}）` : ''}；检索式已记录在报告里，可直接随交接包发出`)
                : rows.length && docs.length
                ? h('table', { className: 'pa-report-table' },
                  h('thead', null, h('tr', null,
                    h('th', null, '特征'),
                    ...docs.map(doc => h('th', { key: doc.doc_id, title: doc.title ?? '' }, doc.doc_id)))),
                  h('tbody', null, ...rows.map(row => h('tr', { key: row.feature_id },
                    h('td', null, `${row.feature_id ?? ''} ${String(row.feature_name ?? '').slice(0, 18)}`),
                    ...docs.map(doc => {
                      const cell = (Array.isArray(row.cells) ? row.cells : []).find(item => item.doc_id === doc.doc_id)
                      const status = cell?.status ?? '未公开'
                      return h('td', {
                        key: doc.doc_id,
                        className: status === '未公开' ? 'miss' : status === '部分公开' ? 'part' : 'hit',
                        title: cell?.evidence ? `证据：${cell.evidence}` : '',
                      }, status)
                    })))))
                : h('div', { className: 'pa-report-note' }, '报告里没有可展示的矩阵'),
              Array.isArray(content.risk_notes) && content.risk_notes.length
                ? h('div', { className: 'pa-report-note' }, '风险提示：' + content.risk_notes.join('；'))
                : null,
              Array.isArray(content.next_queries) && content.next_queries.length
                ? h('div', { className: 'pa-report-note' }, '建议补充检索式：' + content.next_queries.join('；'))
                : null)
          })()
          : null,
        hits.length
          ? h('div', { style: { marginTop: 8, display: 'grid', gap: 4 } },
            ...hits.slice(0, 8).map(hit => h('div', {
              key: hit.doc_id,
              style: { fontSize: 11, color: T.sub, fontFamily: 'ui-monospace, Consolas, monospace' },
            }, `${hit.doc_id}  ${String(hit.title ?? '').slice(0, 34)}`)))
          : null,
      )
    }

    /* ---------------------------------------------------------- feedback card */

    /** 律师/代理人意见：粘贴或上传 .docx → 结构化修改项 → 生成修改任务。 */
    function FeedbackCard({ caseId, onError, onNotice, onSend }) {
      const [plan, setPlan] = useState(null)
      const [decisions, setDecisions] = useState([])
      const [text, setText] = useState('')
      const [busy, setBusy] = useState('')
      const [open, setOpen] = useState(false)
      const fileRef = React.useRef(null)

      const load = useCallback(async () => {
        try {
          const data = await api.get(`/kernel/api/cases/${caseId}/feedback`)
          setPlan(data.plan ?? null)
          setDecisions(data.decisions ?? [])
        } catch (cause) {
          onError?.(cause.message)
        }
      }, [caseId])

      useEffect(() => { load() }, [load])

      const decisionOf = itemId => (decisions.find(row => row.item_id === itemId)?.decision) ?? ''

      const decide = async (itemId, decision) => {
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/revisions/decide`, { item_id: itemId, decision })
          setDecisions(result.decisions ?? [])
        } catch (cause) {
          onError?.(cause.message)
        }
      }

      const run = async (key, action) => {
        setBusy(key)
        try {
          const result = await action()
          await load()
          return result
        } catch (cause) {
          onError?.(cause.message)
          return null
        } finally {
          setBusy('')
        }
      }

      const upload = file => {
        if (!file) return
        const reader = new FileReader()
        reader.onload = async () => {
          const result = await run('upload', () => api.post(`/kernel/api/cases/${caseId}/feedback/upload`, {
            filename: file.name,
            base64: String(reader.result ?? ''),
          }))
          if (result) onNotice?.(`已解析 ${result.items?.length ?? 0} 条意见`)
        }
        reader.readAsDataURL(file)
      }

      return h('div', { className: 'pa-sec' },
        h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '律师意见',
          h('span', { className: 'act' }, plan?.items?.length ? `${plan.items.length} 条` : '未导入')),
        !plan?.items?.length
          ? h('div', null,
            h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.8, marginBottom: 8 } },
              '把代理人/律师的意见原文粘进来，或直接上传他们回的 .docx；Agent 会拆成可追踪的修改项。'),
            h('div', { className: 'pa-toolbar' },
              h('button', { className: 'pa-ghost', onClick: () => setOpen(value => !value) },
                open ? '收起' : '粘贴意见'),
              h('button', {
                className: 'pa-ghost', disabled: Boolean(busy),
                onClick: () => fileRef.current?.click(),
              }, busy === 'upload' ? '解析中…' : '上传 .docx'),
              h('input', {
                ref: fileRef, type: 'file', accept: '.docx',
                style: { display: 'none' },
                onChange: event => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  upload(file)
                },
              })))
          : h('div', null,
            plan.summary
              ? h('div', { style: { fontSize: 11.5, color: T.sub, marginBottom: 8 } }, plan.summary)
              : null,
            ...plan.items.map(item => {
              const decided = decisionOf(item.id)
              const color = item.severity === '高' ? '#ef4444' : item.severity === '中' ? '#f59e0b' : '#10b981'
              return h('div', { key: item.id, className: 'pa-rev' },
                h('div', { style: { display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' } },
                  h('span', { style: { color, fontWeight: 700, flex: '0 0 auto' } }, item.severity),
                  h('span', { style: { fontWeight: 650 } }, item.title),
                  item.target ? h('span', { className: 'pa-chip', style: { fontSize: 9.5 } }, item.target) : null,
                  decided
                    ? h('span', {
                      className: `pa-chip ${decided === 'ADOPTED' ? 'ok' : decided === 'IGNORED' ? 'warn' : ''}`,
                      style: { fontSize: 9.5, marginLeft: 'auto' },
                    }, decided === 'ADOPTED' ? '已采纳' : decided === 'IGNORED' ? '已忽略' : '我来改')
                    : null),
                h('div', { style: { fontSize: 11.5, lineHeight: 1.75, marginTop: 2 } }, item.suggestion),
                item.source_quote
                  ? h('div', { style: { fontSize: 10.5, color: T.sub, marginTop: 3, fontStyle: 'italic' } },
                    `“${item.source_quote}”`)
                  : null,
                h('div', { className: 'pa-toolbar', style: { marginTop: 5 } },
                  h('button', { className: `pa-rev-btn${decided === 'ADOPTED' ? ' on' : ''}`, onClick: () => decide(item.id, 'ADOPTED') }, '采纳'),
                  h('button', { className: `pa-rev-btn${decided === 'SELF' ? ' on' : ''}`, onClick: () => decide(item.id, 'SELF') }, '我来改'),
                  h('button', { className: `pa-rev-btn${decided === 'IGNORED' ? ' on' : ''}`, onClick: () => decide(item.id, 'IGNORED') }, '忽略')))
            }),
            h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
              h('button', {
                className: 'pa-primary', disabled: Boolean(busy),
                onClick: async () => {
                  const result = await run('build', () => api.post(`/kernel/api/cases/${caseId}/feedback/build`, {}))
                  if (result?.goal) {
                    onSend?.(result.goal)
                    onNotice?.('已生成修改任务，填进输入框；确认后发送')
                  }
                },
              }, busy === 'build' ? '生成中…' : '用采纳的意见修改'),
              h('button', {
                className: 'pa-ghost', style: { marginLeft: 'auto' },
                onClick: () => setOpen(value => !value),
              }, '再加意见'))),
        open
          ? h('div', { style: { marginTop: 8 } },
            h('textarea', {
              className: 'pa-fld', rows: 5,
              style: { width: '100%', lineHeight: 1.7 },
              placeholder: '粘贴律师邮件或批注意见…',
              value: text,
              onChange: event => setText(event.target.value),
            }),
            h('div', { className: 'pa-toolbar', style: { marginTop: 6 } },
              h('button', {
                className: 'pa-primary', disabled: Boolean(busy) || !text.trim(),
                onClick: async () => {
                  const result = await run('ingest', () => api.post(`/kernel/api/cases/${caseId}/feedback/ingest`, { text }))
                  if (result) {
                    setText('')
                    setOpen(false)
                    onNotice?.(`已解析 ${result.items?.length ?? 0} 条意见`)
                  }
                },
              }, busy === 'ingest' ? '解析中…' : '解析并导入')))
          : null,
      )
    }

    /** 案件对话：历史气泡 + 实时轨迹 + 输入框（复用内嵌 agent 的 SSE）。 */
