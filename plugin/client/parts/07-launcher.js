    function robotSay(kind, text) {
      const value = String(text ?? '').trim()
      if (!value) return null
      const item = { id: `o${++OUTPUT_MAILBOX.seq}`, kind, text: value, at: Date.now() }
      OUTPUT_MAILBOX.items = [...OUTPUT_MAILBOX.items, item].slice(-24)
      for (const listener of OUTPUT_MAILBOX.listeners) {
        try { listener(OUTPUT_MAILBOX.items) } catch { /* 订阅方可能正在卸载 */ }
      }
      return item
    }

    /** 案件选择器：自定义下拉，支持编号、标题、状态与素材数。 */
    function CasePicker({ cases, value, onChange }) {
      const [open, setOpen] = useState(false)
      const [focusIndex, setFocusIndex] = useState(0)
      const boxRef = React.useRef(null)
      const current = cases.find(item => String(item.id) === String(value))
      const isNew = String(value) === 'new'
      const optionIds = ['case-opt-new', ...cases.map(item => `case-opt-${item.id}`)]

      useEffect(() => {
        if (!open) return undefined
        const onDown = event => {
          if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false)
        }
        const onKey = event => {
          if (event.key === 'Escape') { setOpen(false); return }
          const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
          if (!keys.includes(event.key)) return
          event.preventDefault()
          const total = optionIds.length
          setFocusIndex(current => {
            if (event.key === 'Home') return 0
            if (event.key === 'End') return total - 1
            return event.key === 'ArrowDown'
              ? (current + 1) % total
              : (current - 1 + total) % total
          })
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const pick = next => { onChange(next); setOpen(false) }

      const renderRow = (key, no, title, sub, active, onClick, index) => h('button', {
        key, type: 'button', role: 'option', 'aria-selected': active,
        id: `case-opt-${key === 'new' ? 'new' : key.replace(/^case-opt-/, '')}`,
        tabIndex: -1,
        className: `pa-picker-item${active ? ' on' : ''}`,
        onClick,
      },
        h('span', { className: 'pa-picker-no' }, no),
        h('span', { className: 'pa-picker-item-main' },
          h('span', { className: 'pa-picker-item-title' }, title),
          h('span', { className: 'pa-picker-item-sub' }, sub)),
        active ? h('span', { className: 'pa-picker-check' }, '✓') : null)

      return h('div', { className: 'pa-picker', ref: boxRef },
        h('button', {
          type: 'button',
          className: `pa-picker-trigger${open ? ' open' : ''}`,
          onClick: () => setOpen(state => !state),
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
        },
          h('span', { className: 'pa-picker-no' }, isNew ? 'NEW' : `#${value}`),
          h('span', { className: 'pa-picker-title' },
            isNew ? '新想法：一句话开始' : (current?.title ?? '未命名案件')),
          h('span', { className: 'pa-picker-meta' },
            isNew ? '将新建' : `${current?.state ?? '—'} · ${Array.isArray(current?.fragments) ? current.fragments.length : Number(current?.fragments ?? 0) || 0}`),
          h('span', { className: 'pa-picker-caret', 'aria-hidden': 'true' }, open ? '▴' : '▾')),
        open
          ? h('div', { className: 'pa-picker-panel', role: 'listbox', 'aria-activedescendant': optionIds[focusIndex] },
            renderRow('new', 'NEW', '新想法', '说一句就开新案', isNew, () => pick('new'), 0),
            ...cases.map(item => renderRow(
              String(item.id),
              `#${item.id}`,
              item.title,
              `${item.state} · ${item.fragments ?? 0} 条素材`,
              String(item.id) === String(value),
              () => pick(String(item.id)),
              cases.indexOf(item) + 1,
            )))
          : null)
    }

    /** 立案评估卡：把一堆文字变成可勾选 / 可填写 / 可选方向的结构化面板。 */
    /** 立案评估卡：缺什么材料 → 勾推荐选项或自定义；选方向；答问题。 */
    /**
     * 立案评估卡：结论 + 九点候选表。
     * 缺材料/方向/三问这些旧字段不再展示——九点表就是"人填补充"的正式形态。
     */
    /**
     * 评估的问题卡：3 个问题，勾选 + 填空 + 推荐值。
     * 用户填完点「生成交底书评估」，LLM 才据此生成九点候选——九点不再自动出现。
     */
    function QuestionsCard({ caseId, assessment, busy, setBusy, onReload, onError, onGenerated, leaving = false }) {
      const raw = Array.isArray(assessment?.questions) ? assessment.questions : []
      const questions = raw.map((item, index) => {
        if (typeof item === 'string') return { text: item, options: [], recommended: '' }
        return {
          text: String(item?.text ?? item?.question ?? `问题 ${index + 1}`),
          options: Array.isArray(item?.options) ? item.options.map(String).filter(Boolean).slice(0, 5) : [],
          recommended: String(item?.recommended ?? ''),
        }
      }).filter(item => item.text)

      const seed = {}
      questions.forEach((item, index) => { seed[index] = { choice: item.recommended || '', note: '' } })
      const [answers, setAnswers, clearAnswers] = useDraft(`q:${caseId}`, seed)
      const [error, setError] = React.useState('')
      if (!questions.length) return null

      const pick = (index, value) => setAnswers(current => ({
        ...current,
        [index]: { ...(current[index] ?? {}), choice: current[index]?.choice === value ? '' : value },
      }))
      const note = (index, value) => setAnswers(current => ({
        ...current,
        [index]: { ...(current[index] ?? {}), note: value },
      }))
      const filled = questions.filter((item, index) => (answers[index]?.choice ?? '') || (answers[index]?.note ?? '').trim()).length

      const submit = async () => {
        setError('')
        const payload = questions.map((item, index) => {
          const row = answers[index] ?? {}
          const answer = [String(row.choice ?? '').trim(), String(row.note ?? '').trim()].filter(Boolean).join('；')
          return { question: item.text, answer }
        }).filter(item => item.answer)
        if (!payload.length) { setError('至少回答一个问题，再生成九点'); return }
        setBusy('questions')
        try {
          await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'suggest_form', payload: { answers: payload } })
          clearAnswers()
          onGenerated?.()
          await onReload?.()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      return h('div', { className: `pa-qcard${leaving ? ' leaving' : ''}`, 'aria-hidden': leaving ? 'true' : undefined },
        h('div', { className: 'pa-qcard-h' },
          h('span', { className: 'pa-qcard-t' }, '先回答这 3 个问题'),
          h('span', { className: 'pa-qcard-sub' }, `已填 ${filled}/${questions.length}`)),
        ...questions.map((item, index) => h('div', { key: index, className: 'pa-qrow' },
          h('div', { className: 'pa-qlabel' }, item.text),
          item.options.length
            ? h('div', { className: 'pa-qopts' }, ...item.options.map(option => h('button', {
              key: option,
              type: 'button',
              className: `pa-qopt${(answers[index]?.choice ?? '') === option ? ' on' : ''}`,
              onClick: () => pick(index, option),
            }, option, item.recommended && item.recommended === option
              ? h('span', { className: 'pa-qreco' }, '推荐')
              : null)))
            : null,
          h('input', {
            className: 'pa-qinput',
            placeholder: item.options.length ? '也可以自己写（会覆盖勾选）' : '写下你的回答',
            value: answers[index]?.note ?? '',
            onChange: event => note(index, event.target.value),
          }))),
        error ? h('div', { className: 'pa-banner err', role: 'alert', style: { marginTop: 8 } }, error) : null,
        h('div', { className: 'pa-qfoot' },
          h('span', { className: 'pa-qhint' }, '回答会作为素材参与九点生成'),
          h('button', {
            className: 'pa-primary', disabled: busy === 'questions',
            onClick: submit,
          }, busy === 'questions' ? '生成中…' : '生成交底书评估（九点）')))
    }

    function AssessmentCard({ caseId, assessment, confirmed, onError, onReassess, onReload }) {
      const [busy, setBusy] = React.useState('')
      const [formSignal, setFormSignal] = React.useState(0)
      const [hasForm, setHasForm] = React.useState(false)
      const [leaving, setLeaving] = React.useState(false)
      const leaveTimer = React.useRef(null)
      const seenForm = React.useRef(false)

      // 九点卡第一次出现时：问题卡播退场动画，~420ms 后卸载，之后只保留九点卡
      const handleFormLoaded = React.useCallback(next => {
        setHasForm(Boolean(next))
        if (next && !seenForm.current) {
          seenForm.current = true
          setLeaving(true)
          clearTimeout(leaveTimer.current)
          leaveTimer.current = setTimeout(() => setLeaving(false), 420)
        }
      }, [])
      React.useEffect(() => () => clearTimeout(leaveTimer.current), [])

      if (!assessment) return null

      return h('section', { className: 'pa-assess' },
        h('div', { className: 'pa-assess-top' },
          h('div', { className: 'pa-assess-verdict' }, assessment.verdict ?? '待评估'),
          assessment.prompt_version === undefined || assessment.prompt_version < 2
            ? h('span', { className: 'pa-assess-stale' }, '旧版评估 · 建议重新评估')
            : null,
          onReassess
            ? h('button', {
              className: 'pa-ghost', style: { marginLeft: 'auto' },
              title: '重跑立案评估：结论、方向、追问（不动九点候选）',
              disabled: Boolean(busy),
              onClick: async () => {
                setBusy('assess')
                try { await onReassess() } catch (error) { onError?.(error.message) } finally { setBusy('') }
              },
            }, busy === 'assess' ? '评估中…' : '重新评估')
            : null,
          confirmed
            ? h('span', { className: 'pa-assess-done' }, '已确认立项')
            : null),

        assessment.one_line ? h('p', { className: 'pa-assess-line' }, assessment.one_line) : null,

        assessment.local_preview?.hits?.length
          ? h('div', { className: 'pa-assess-local' },
            h('div', { className: 'pa-assess-local-h' },
              `本地国知局库 ${assessment.local_preview.library_total} 篇 · 相近 ${assessment.local_preview.hits.length} 篇`,
              h('span', { className: 'pa-assess-local-note' }, '仅标题/摘要匹配，供立项参考')),
            ...assessment.local_preview.hits.map(hit => h('div', { key: hit.doc_id, className: 'pa-assess-local-hit' },
              h('span', { className: 'pa-assess-local-id' }, hit.doc_id),
              h('span', null, String(hit.title ?? '').slice(0, 48)))))
          : null,

        (!hasForm || leaving)
          ? h(QuestionsCard, {
            caseId, assessment, busy, setBusy, onReload, onError, leaving,
            onGenerated: () => setFormSignal(value => value + 1),
          })
          : null,

        h(NineFormCard, {
          caseId,
          onReload,
          onDone: onReload,
          defaultOpen: true,
          canDraft: true,
          hideWhenMissing: true,
          reloadSignal: formSignal,
          onLoaded: handleFormLoaded,
        }),

        confirmed
          ? h('div', { className: 'pa-assess-foot' },
            h('span', { className: 'pa-assess-foot-note' }, '已确认立项，当前处于评估阶段'))
          : null)
    }
    /** 工作态底部输入条：卡片区之外的独立 composer。 */
    /** 输入条：一整块大卡 + 圆形发送键，参考 DSH 原生输入框。 */
    /** 输入条：一整块大卡 + 圆形发送键（参考 DSH 原生输入框）。 */
    function ComposerBar({ goal, setGoal, start, running, inputRef }) {
      const canSend = !running && String(goal).trim().length > 0
      return h('div', { className: 'pa-composer' },
        h('div', { className: 'pa-composer-box' },
          h('textarea', {
            ref: inputRef,
            rows: 3,
            placeholder: running ? 'Agent 正在思考，稍等…' : '继续和 Agent 说：换个方向、补数据、或者让它重写某一章…',
            value: goal,
            disabled: running,
            'aria-label': '\u7ed9 Agent \u7684\u6d88\u606f',
            onChange: event => setGoal(event.target.value),
            onKeyDown: event => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) start()
            },
          }),
          h('div', { className: 'pa-composer-bar' },
            h('span', { className: 'pa-composer-hint' },
              running ? '\u7f16\u6392\u4e2d\uff0c\u5b8c\u6210\u540e\u53ef\u4ee5\u7ee7\u7eed\u8865\u5145' : 'Ctrl+Enter \u53d1\u9001 \u00b7 \u6211\u4f1a\u5148\u6574\u7406\u518d\u52a8\u624b'),
            h('button', {
              className: 'pa-composer-send',
              type: 'button',
              disabled: !canSend,
              'aria-label': running ? '\u7f16\u6392\u4e2d' : '\u8ba9 Agent \u5f00\u5de5',
              onClick: () => start(),
            },
              h('span', { className: 'pa-send-arrow', 'aria-hidden': 'true' }, running ? '\u2026' : '\u2191')))))
    }

    function PixelBot({ working, jumping }) {
      return h('div', {
        className: `pa-bot${working ? ' working' : ''}${jumping ? ' jump' : ''}`,
        'aria-hidden': 'true',
        style: { backgroundImage: `url("${BOT_SVG}")` },
      })
    }

    const LINE_STATIONS = [
      { key: 'PARSE', label: '解析' },
      { key: 'PLAN', label: '规划' },
      { key: 'READ', label: '读取' },
      { key: 'ACT', label: '执行' },
      { key: 'CHECK', label: '校验' },
      { key: 'SETTLE', label: '落地' },
    ]


    function Pipeline({ activeKey, doneKeys, running, stations }) {
      const list = Array.isArray(stations) && stations.length ? stations : LINE_STATIONS
      const done = doneKeys ?? new Set()
      const index = Math.max(0, list.findIndex(item => item.key === activeKey))
      const [hop, setHop] = useState(false)
      const lastIndex = React.useRef(index)
      useEffect(() => {
        if (lastIndex.current === index) return undefined
        lastIndex.current = index
        setHop(true)
        const timer = setTimeout(() => setHop(false), 620)
        return () => clearTimeout(timer)
      }, [index])
      const left = `${((index + 0.5) / list.length) * 100}%`
      return h('div', { className: 'pa-flow' },
        h('div', { className: `pa-flow-track${running ? ' run' : ''}` }),
        h('div', { className: 'pa-flow-row' },
          ...list.map((station, i) => h('div', {
            key: station.key,
            className: `pa-flow-st${station.key === activeKey && running ? ' active' : ''}${done.has(station.key) && station.key !== activeKey ? ' done' : ''}`,
          },
            h('div', { className: 'pa-flow-dot' }, String(i + 1)),
            h('div', { className: 'pa-flow-label' }, station.label)))),
        h('div', { className: `pa-flow-agent${running ? ' work' : ''}`, style: { left } },
          h(PixelBot, { working: running, jumping: hop })))
    }

    /**
     * 机器小人输出框：像素小人守在左侧，右侧一行行打出「这一轮在干什么」——
     * 编排轨迹、当前动作，以及邮件推送这类外部消息；底部芯片是计划/阶段进度。
     */
    function RobotConsole({
      goal, running, elapsed, landing, planSteps, planActive,
      traceSteps, notices, settled, totalTools, nowLabel,
      stations, activeKey, doneKeys, textOf, labelOf, progressText,
    }) {
      const feedRef = React.useRef(null)
      const clip = (value, size) => {
        const text = String(value ?? '').replace(/\s+/g, ' ').trim()
        return text.length > size ? `${text.slice(0, size)}…` : text
      }
      const lines = []
      const push = (kind, gutter, text, key) => {
        const body = text === undefined || text === null ? '' : String(text)
        if (body) lines.push({ kind, gutter, text: body, key })
      }
      const started = Boolean(running || (Array.isArray(traceSteps) && traceSteps.length) || landing)
      if (!started) {
        push('idle', '$', '我在。说一句专利工作，我就开工。', 'i0')
        push('hint', '·', '拆特征树 · 写交底书 · 查案件缺什么 · 处理修改意见', 'i1')
        push('hint', '·', '30 个领域工具已装载；6 个人工 Gate，签署权在人。', 'i2')
      } else {
        push('echo', '$', clip(goal || (landing?.case_id ? `案件 #${landing.case_id}` : '继续这个案子'), 66), 'echo')
        const trace = Array.isArray(traceSteps) ? traceSteps.slice(-4) : []
        for (const [index, step] of trace.entries()) {
          if (step.kind === 'stage') push('stage', '—', clip(textOf(step.label), 60), `s${index}`)
          else if (step.kind === 'error') push('error', '!', clip(textOf(step.text), 70), `e${index}`)
          else if (step.kind === 'text') push('text', '»', clip(textOf(step.text), 56), `t${index}`)
          else if (step.kind === 'tool') {
            const failed = step.ok === false
            const done = step.ok === true
            const detail = failed && step.detail ? ` · ${clip(step.detail, 30)}` : ''
            push(failed ? 'error' : done ? 'done' : 'run', failed ? '!' : done ? '✓' : '▸',
              `${labelOf(step.name)}${detail}`, `x${index}`)
          }
        }
        if (running) push('run', '▸', `正在${nowLabel || '推进'}`, 'now')
        if (!running && landing) push('done', '✓', `本轮落地：案件 #${landing.case_id ?? '-'} · ${landing.turns ?? 0} 轮`, 'land')
      }
      if (Array.isArray(notices) && notices.length) {
        const stamp = at => {
          try { return new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
        }
        for (const item of notices.slice(-3)) {
          const time = stamp(item.at)
          push(item.kind === 'mail' ? 'mail' : 'info', item.kind === 'mail' ? '✉' : 'ℹ',
            clip(time ? `${time} ${item.text}` : item.text, 68), `n${item.id}`)
        }
      }
      const working = Boolean(running)
      useEffect(() => {
        const node = feedRef.current
        if (node) node.scrollTop = node.scrollHeight
      }, [lines.length, running, notices?.length])
      return h('div', { className: 'pa-botc' },
        h('div', { className: 'pa-botc-rail' },
          h('div', { className: 'pa-botc-screen' },
            h('div', {
              className: `pa-botc-bot${working ? ' working' : ''}`,
              style: { backgroundImage: `url("${BOT_SVG}")` },
            })),
          h('div', { className: `pa-botc-state${working ? ' live' : ''}` }, working ? 'WORKING' : 'STANDBY'),
          h('div', { className: 'pa-botc-cap' }, '机器小人')),
        h('div', { className: 'pa-botc-panel' },
          h('div', { className: 'pa-botc-head' },
            h('span', { className: 'pa-botc-title' }, 'OUTPUT / 本轮输出'),
            h('div', { className: 'pa-botc-meta' },
              h('span', { className: `pa-botc-live${working ? ' on' : ''}` },
                working ? 'RUNNING' : landing ? 'DONE' : 'ONLINE'),
              h('span', null, `${settled}/${totalTools} 工具`),
              h('span', null, `${elapsed}s`))),
          h('div', { ref: feedRef, className: 'pa-botc-body' },
            ...lines.map(line => h('div', { key: line.key, className: `pa-botc-line ${line.kind}` },
              h('span', { className: 'pa-botc-g' }, line.gutter),
              h('span', { className: 'pa-botc-t' }, line.text,
                line.key === 'now' ? h('span', { className: 'pa-botc-caret' }, '▌') : null)))),
          h('div', { className: 'pa-botc-foot' },
            h('span', { className: 'lbl' }, '编排阶段'),
            ...(Array.isArray(stations) ? stations : []).map(station => h('span', {
              key: `f${station.key}`,
              className: `pa-botc-chip${station.key === activeKey && running ? ' active' : ''}${doneKeys && doneKeys.has(station.key) && station.key !== activeKey ? ' done' : ''}`,
            }, station.label)),
            h('span', { className: 'pa-botc-spacer' }),
            h('span', { className: 'pa-botc-stat' }, progressText || (landing ? '本轮结束' : '待命')))))
    }

    const PHASES = LINE_STATIONS.map(station => station.key)

    /** Unified entry: one sentence in, real orchestration out (kernel SSE). */
    function LauncherPane({ cases, selectedId, draft, onDone, onOpenCase, onNewIdea }) {
      // 打开面板默认停在「新想法」；已选案件通过下拉手动切换
      const initialKey = 'new'
      const [goal, setGoal] = useState(() => uiCache.drafts.get('launcher:goal') ?? '')
      const [target, setTarget] = useState(initialKey)
      const [running, setRunning] = useState(false)
      const [cancelling, setCancelling] = useState(false)
      const [pendingUser, setPendingUser] = useState('')
      const runIdRef = React.useRef('')
      const [events, setEvents] = useState(() => uiCache.launches.get(initialKey)?.events ?? [])
      const [landing, setLanding] = useState(() => uiCache.launches.get(initialKey)?.landing ?? null)
      const [revPlan, setRevPlan] = useState(null)
      const [revDecisions, setRevDecisions] = useState([])
      const [revNote, setRevNote] = useState('')
      const [revBusy, setRevBusy] = useState('')
      const [lastProgress, setLastProgress] = useState('')
      const [assessment, setAssessment] = useState(null)
      const [planDoc, setPlanDoc] = useState(null)
      const [ideaConfirmed, setIdeaConfirmed] = useState(false)
      const [stageDetail, setStageDetail] = useState(null)
      const [caseMessages, setCaseMessages] = useState([])
      const [reloadTick, setReloadTick] = useState(0)

      // 选中案件时带出立案评估与确认状态
      useEffect(() => {
        const caseId = target === 'new' ? null : Number(target)
        if (!caseId) { setAssessment(null); setIdeaConfirmed(false); setStageDetail(null); setCaseMessages([]); return undefined }
        let alive = true
        Promise.all([
          api.get(`/kernel/api/cases/${caseId}/artifacts?kind=idea_assessment`).catch(() => null),
          api.get(`/kernel/api/cases/${caseId}/gates`).catch(() => null),
          api.get(`/kernel/api/cases/${caseId}/plan`).catch(() => null),
          api.get(`/kernel/api/cases/${caseId}`).catch(() => null),
          api.get(`/kernel/api/cases/${caseId}/messages`).catch(() => null),
        ]).then(([artifact, gates, plan, summary, messages]) => {
          setPlanDoc(plan?.plan ?? null)
          if (!alive) return
          setAssessment(artifact?.artifact?.content ?? null)
          setIdeaConfirmed(gates?.gates?.IDEA_CONFIRM?.decision === 'PASS')
          setStageDetail(summary ?? null)
          setCaseMessages(Array.isArray(messages?.messages) ? messages.messages : [])
        })
        return () => { alive = false }
      }, [target, landing?.case_id, reloadTick])

      const confirmIdea = async () => {
        const caseId = landing?.case_id ?? (target === 'new' ? null : Number(target))
        if (!caseId) return
        try {
          await api.post(`/kernel/api/cases/${caseId}/gates`, { gate: 'IDEA_CONFIRM', decision: 'PASS', note: '用户确认开工' })
          setIdeaConfirmed(true)
          setNotice('已确认立项，可以让 Agent 继续了')
        } catch (cause) {
          setError(cause.message)
        }
      }

      // 案件被删除后，下拉里的旧 id 必须回落到「新想法」，否则开工只会撞外键
      useEffect(() => {
        if (target === 'new') return
        if (!Array.isArray(cases)) return
        if (!cases.some(item => String(item.id) === String(target))) setTarget('new')
      }, [cases, target])

      // 选中案件时带出上次进展，接话不用重新回忆
      useEffect(() => {
        if (target === 'new') { setLastProgress(''); return undefined }
        let alive = true
        api.get(`/kernel/api/cases/${target}/messages`)
          .then(data => {
            if (!alive) return
            const list = data.messages ?? []
            for (let index = list.length - 1; index >= 0; index -= 1) {
              if (list[index].role === 'assistant') {
                setLastProgress(String(list[index].content).replace(/\s+/g, ' ').slice(0, 110))
                return
              }
            }
            setLastProgress('')
          })
          .catch(() => {})
        return () => { alive = false }
      }, [target])
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [elapsed, setElapsed] = useState(0)
      const inputRef = React.useRef(null)
      const logRef = React.useRef(null)
      // 机器小人输出框里的推送行（邮件、交接包…），由模块级收件箱供数
      const [outputs, setOutputs] = useState(() => OUTPUT_MAILBOX.items)
      useEffect(() => {
        const listener = items => setOutputs(items)
        OUTPUT_MAILBOX.listeners.add(listener)
        return () => { OUTPUT_MAILBOX.listeners.delete(listener) }
      }, [])

      // 草稿与最近一次编排结果都留在缓存里
      useEffect(() => { uiCache.drafts.set('launcher:goal', goal) }, [goal])

      // 目标切换：先把旧目标的轨迹存回去，再恢复新目标的轨迹。
      // 旧写法在同一个渲染里把「旧 events」写进「新 target」，切换案件会显示上一个案件的流程。
      const targetRef = React.useRef(target)
      const eventsRef = React.useRef(events)
      const landingRef = React.useRef(landing)
      const justSwitched = React.useRef(false)
      useEffect(() => { eventsRef.current = events }, [events])
      useEffect(() => { landingRef.current = landing }, [landing])
      useEffect(() => {
        const prev = targetRef.current
        if (prev === target) return
        uiCache.launches.set(prev, { events: eventsRef.current, landing: landingRef.current })
        targetRef.current = target
        justSwitched.current = true
        const snapshot = uiCache.launches.get(target)
        setEvents(snapshot?.events ?? [])
        setLanding(snapshot?.landing ?? null)
        setRunning(false)
      }, [target])
      useEffect(() => {
        // 刚切换目标的那一帧不写：此时 events/landing 还是上一个案件的值
        if (justSwitched.current) { justSwitched.current = false; return }
        uiCache.launches.set(target, { events, landing })
      }, [target, events, landing])

      // 编排结束后（或切到某个案件时）看这个案件有没有修改意见
      useEffect(() => {
        const caseId = landing?.case_id ?? (target === 'new' ? null : Number(target))
        if (!caseId) { setRevPlan(null); setRevDecisions([]); return undefined }
        let alive = true
        api.get(`/kernel/api/cases/${caseId}/revisions`)
          .then(data => {
            if (!alive) return
            setRevPlan(data.plan ?? null)
            setRevDecisions(data.decisions ?? [])
          })
          .catch(() => {})
        return () => { alive = false }
      }, [landing?.case_id, target])

      const decideRevision = async (itemId, decision) => {
        const caseId = landing?.case_id ?? (target === 'new' ? null : Number(target))
        if (!caseId) return
        try {
          const result = await api.post(`/kernel/api/cases/${caseId}/revisions/decide`, { item_id: itemId, decision })
          setRevDecisions(result.decisions ?? [])
        } catch (cause) {
          setError(cause.message)
        }
      }
      const decisionOf = itemId => (revDecisions.find(row => row.item_id === itemId)?.decision) ?? ''

      // 运行中每 0.5s 走一次，给"正在推进"一个真实的时间分量
      useEffect(() => {
        if (!running) return undefined
        const startedAt = Date.now()
        setElapsed(0)
        const timer = setInterval(() => {
          setElapsed(Math.round((Date.now() - startedAt) / 1000))
        }, 500)
        return () => clearInterval(timer)
      }, [running])

      useEffect(() => {
        setTarget(selectedId ? String(selectedId) : 'new')
      }, [selectedId])

      useEffect(() => {
        if (draft) setTarget('new')
      }, [draft])

      useEffect(() => {
        const node = logRef.current
        if (node) node.scrollTop = node.scrollHeight
      }, [events.length])

      const cancelRun = async () => {
        setCancelling(true)
        try {
          await api.post('/kernel/api/orchestrate/cancel', { run_id: runIdRef.current, case_id: target === 'new' ? undefined : Number(target) })
        } catch (cause) {
          setError(cause.message)
          setCancelling(false)
        }
      }

      const start = async override => {
        const text = String(override ?? goal).trim()
        if (!text || running) return
        setRunning(true)
        setPendingUser(text)
        setEvents([])
        setLanding(null)
        setError('')
        setNotice('')
        try {
          // 缺模型时先说人话，避免 200 SSE 后静默 / 只丢气泡
          try {
            const meta = await api.get('/kernel/api/meta')
            if (meta && meta.llm_ready === false) {
              throw new Error('宿主尚未选好默认模型（本预览无宿主时也会出现）。请在 DSH 里选好默认模型后再开工。')
            }
          } catch (probe) {
            if (/宿主尚未选好默认模型/.test(String(probe?.message ?? ''))) throw probe
            // meta 探针失败不阻断，交给编排本身报错
          }
          const runId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : ('run-' + Date.now())
          runIdRef.current = runId
          setCancelling(false)
          const body = target === 'new' ? { goal: text, run_id: runId } : { goal: text, case_id: Number(target), run_id: runId }
          let response
          try {
            response = await fetch(`${PREFIX}/kernel/api/orchestrate/stream`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            })
          } catch (cause) {
            throw new Error(`连不上内核（${cause?.message ?? cause}）：插件进程可能刚重启或崩溃，重启 DSH 后再试`)
          }

          if (!response.ok || !response.body) throw new Error(`编排接口返回 ${response.status}`)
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
              let payload = null
              try { payload = JSON.parse(line.slice(5).trim()) } catch { continue }
              setEvents(list => [...list, payload])
              if (payload.type === 'notice' || payload.type === 'mail' || payload.type === 'email') {
                const isMail = payload.type === 'mail' || payload.type === 'email'
                robotSay(isMail ? 'mail' : 'info', payload.text ?? payload.message ?? '推送')
              }
              if (payload.type === 'done') {
                setCancelling(false)
                setLanding(payload)
                setRunning(false)
                // 新想法跑出案件后自动选中它：否则评估卡不出现，用户没法签 IDEA_CONFIRM
                if (target === 'new' && payload?.case_id) setTarget(String(payload.case_id))
                onDone(payload)
              }
              if (payload.type === 'error') {
                setCancelling(false)
                setError(humanError(payload.message || '编排失败'))
                setRunning(false)
                // 保留用户那句话在对话里，不要静默清空
              }
            }
          }
        } catch (cause) {
          setError(humanError(cause.message))
        } finally {
          setRunning(false)
        }
      }

      const TOOL_LABEL = {
        patent_idea: '案件操作',
        patent_get_case_state: '读取案件状态',
        patent_get_gate_status: '查询 Gate',
        patent_add_fragment: '登记素材',
        patent_capture_idea: '整理 Idea 卡',
        patent_build_feature_tree: '拆解特征树',
        patent_plan_search: '生成检索计划',
        patent_draft_disclosure: '撰写交底书',
        patent_review_draft: '审核代理稿',
        patent_diff_agency_draft: '比对代理稿',
        patent_analyze_oa: '解读 OA',
        patent_check_disclosure_risk: '登记公开风险',
        patent_transition_state: '推进状态',
        patent_resolve_source_ref: '打开溯源引用',
        patent_audit_traceability: '锚定溯源',
        patent_answer_clarification: '回答澄清',
        patent_add_scan_root: '授权扫描目录',
        patent_scan_signals: '扫描变更信号',
        patent_list_ideas: '查看收件箱',
        patent_triage_idea: '处理候选',
        patent_vector_dedup: '内部查重',
        patent_find_blind_spots: '查找盲区',
      }

      // 事件里的字段可能是字符串、内容块数组或对象；统一转成可显示文本，
      // 否则会渲染成 “[object Object]”。
      const asText = value => {
        if (value === null || value === undefined) return ''
        if (typeof value === 'string') return value
        if (Array.isArray(value)) {
          const joined = value
            .map(item => (item && typeof item === 'object' && typeof item.text === 'string' ? item.text : ''))
            .join('')
          return joined || JSON.stringify(value).slice(0, 600)
        }
        if (typeof value === 'object') return JSON.stringify(value).slice(0, 600)
        return String(value)
      }

      const argHint = args => {
        if (!args || typeof args !== 'object') return ''
        const clip = (text, size) => {
          const value = asText(text)
          return value.length > size ? `${value.slice(0, size)}…` : value
        }
        if (args.raw_text) return `“${clip(args.raw_text, 34)}”`
        if (args.text) return `“${clip(args.text, 34)}”`
        if (args.state) return `→ ${args.state}`
        if (args.action) return String(args.action)
        if (args.ref_id) return String(args.ref_id)
        if (args.question) return `“${clip(args.question, 28)}”`
        if (args.draft) return `代理稿 ${clip(args.draft, 24)}`
        if (args.oa_text) return `通知书 ${clip(args.oa_text, 24)}`
        if (args.path) return clip(args.path, 36)
        if (args.case_id) return `案件 #${args.case_id}`
        return ''
      }

      // Derive a timeline from the raw SSE stream: tool_start opens a node and the
      // matching tool_end settles it, so each call animates from running to done.
      const traceSteps = (() => {
        const steps = []
        for (const event of events) {
          if (event.type === 'tool_start') {
            steps.push({ kind: 'tool', name: event.name, args: event.args, ok: null, detail: '' })
          } else if (event.type === 'tool_end') {
            for (let index = steps.length - 1; index >= 0; index -= 1) {
              const step = steps[index]
              if (step.kind === 'tool' && step.ok === null && step.name === event.name) {
                step.ok = event.ok
                step.detail = event.detail ?? ''
                break
              }
            }
          } else if (event.type === 'stage') {
            steps.push({ kind: 'stage', label: event.label ?? event.stage })
          } else if (event.type === 'assistant') {
            steps.push({ kind: 'text', text: event.text })
          } else if (event.type === 'error') {
            steps.push({ kind: 'error', text: event.message })
          }
        }
        return steps
      })()

      const toolSteps = traceSteps.filter(step => step.kind === 'tool')

      // 本轮计划：优先取本次运行里的 patent_plan_steps 调用，其次取已存产物
      const planCall = [...toolSteps].reverse().find(step => /(^|_)plan_steps$/.test(step.name ?? '') && step.ok !== false)
      const planFromRun = (() => {
        const raw = planCall?.args?.steps
        if (!Array.isArray(raw)) return null
        const steps = raw.map((step, index) => ({
          title: String(step?.title ?? `步骤 ${index + 1}`).trim(),
          tools: Array.isArray(step?.tools) ? step.tools.map(String) : [],
        })).filter(step => step.title)
        return steps.length >= 2 ? steps.slice(0, 8) : null
      })()
      const planSteps = planFromRun ?? (Array.isArray(planDoc?.steps) && planDoc.steps.length >= 2 ? planDoc.steps : null)
      const planMode = Boolean(planSteps)
      const planStations = planMode
        ? planSteps.map((step, index) => ({
          key: `P${index}`,
          label: step.title.length > 7 ? `${step.title.slice(0, 7)}…` : step.title,
        }))
        : null
      const planActive = planMode
        ? (() => {
          if (!running && landing) return planSteps.length - 1
          const hit = planSteps.findIndex((step) => {
            if (!step.tools.length) return false
            return !step.tools.some(name => toolSteps.some(item => item.name === name && item.ok !== null))
          })
          if (hit >= 0) return hit
          const started = planSteps.findIndex(step => step.tools.some(name => toolSteps.some(item => item.name === name)))
          return started >= 0 ? started : 0
        })()
        : 0
      const planDone = planMode ? new Set(planStations.slice(0, planActive).map(station => station.key)) : null
      const settled = toolSteps.filter(step => step.ok !== null).length

      // 工具 → 能力段，用来点亮顶部的管线
      /** 工具 → 编排阶段：读现状 / 产出 / 校验 / 收尾各归位。 */
      const PHASE_OF = {
        // 读取现状
        patent_get_case_state: 'READ',
        patent_get_gate_status: 'READ',
        patent_list_ideas: 'READ',
        // 产出类
        patent_assess_idea: 'ACT',
        patent_capture_idea: 'ACT',
        patent_add_fragment: 'ACT',
        patent_check_disclosure_risk: 'ACT',
        patent_triage_idea: 'ACT',
        patent_plan_search: 'ACT',
        patent_import_search: 'ACT',
        patent_build_feature_tree: 'ACT',
        patent_draft_disclosure: 'ACT',
        patent_ingest_feedback: 'ACT',
        patent_draft_response: 'ACT',
        patent_add_scan_root: 'ACT',
        patent_scan_signals: 'ACT',
        patent_vector_dedup: 'ACT',
        patent_find_blind_spots: 'ACT',
        // 校验类
        patent_review_draft: 'CHECK',
        patent_diff_agency_draft: 'CHECK',
        patent_audit_traceability: 'CHECK',
        patent_resolve_source_ref: 'CHECK',
        patent_answer_clarification: 'CHECK',
        patent_analyze_oa: 'CHECK',
        patent_build_search_report: 'CHECK',
        patent_propose_revisions: 'CHECK',
        // 收尾
        patent_transition_state: 'SETTLE',
      }
      const currentStep = [...toolSteps].reverse().find(step => step.ok === null)
      const lastStep = [...toolSteps].reverse()[0]
      /** 事件 → 编排阶段：读现状、产出、校验、收尾分归四处。 */
      const phaseOfTool = name => {
        const fixed = PHASE_OF[name]
        if (fixed) return fixed
        if (/_(get|list|status|hits|sources)$/.test(name ?? '')) return 'READ'
        if (/(review|audit|diff|propose|resolve|answer|check|report)/.test(name ?? '')) return 'CHECK'
        if (/(transition|complete|handoff|send|export)/.test(name ?? '')) return 'SETTLE'
        return 'ACT'
      }
      const phaseIndex = key => LINE_STATIONS.findIndex(station => station.key === key)
      const activePhase = !running && landing
        ? 'SETTLE'
        : toolSteps.length === 0
          ? (running ? 'PLAN' : 'PARSE')
          : phaseOfTool((currentStep ?? lastStep)?.name)
      const donePhases = new Set(
        LINE_STATIONS.slice(0, Math.max(0, phaseIndex(activePhase))).map(station => station.key),
      )
      for (const step of toolSteps) {
        const phase = phaseOfTool(step.name)
        if (phase && phaseIndex(phase) < phaseIndex(activePhase)) donePhases.add(phase)
      }
      const nowLabel = running
        ? (currentStep ? (TOOL_LABEL[currentStep.name] ?? currentStep.name) : '思考中')
        : '本轮结束'
      // 输出框底部的进度读数：本轮有计划就读计划步，没有就读编排阶段
      const progressText = !running && !landing
        ? '待命'
        : planMode
          ? `计划 ${Math.min(Math.max(planActive, 0) + 1, planSteps.length)}/${planSteps.length}`
          : `阶段 ${Math.max(1, phaseIndex(activePhase) + 1)}/6`

      const renderStep = (step, index) => {
        if (step.kind === 'stage') {
          const label = asText(step.label)
          if (!label) return null
          return h('div', { key: `s${index}`, className: 'pa-tl-stage' }, label)
        }
        if (step.kind === 'text') {
          const body = asText(step.text)
          if (!body || body === '[object Object]') return null
          return h('div', { key: `t${index}`, className: 'pa-tl-text pa-md' }, ...renderMarkdown(body))
        }
        if (step.kind === 'error') {
          return h('div', { key: `e${index}`, className: 'pa-tl-error' }, step.text)
        }
        const label = TOOL_LABEL[step.name] ?? step.name
        const hint = argHint(step.args)
        const status = step.ok === null ? 'run' : step.ok ? 'ok' : 'bad'
        return h('div', { key: `x${index}`, className: `pa-tl-node ${status}` },
          h('span', { className: `pa-tl-dot ${status}` }),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { className: 'pa-tl-title' },
              label,
              step.name !== label ? h('span', { className: 'pa-tl-name' }, step.name) : null,
              hint ? h('span', { className: 'pa-tl-hint' }, hint) : null),
            step.ok === false && step.detail ? h('div', { className: 'pa-tl-err' }, step.detail) : null),
          h('span', { className: `pa-tl-status ${status}` }, status === 'run' ? '执行中' : status === 'ok' ? '完成' : '失败'))
      }

      const stageRail = h(StageRail, { stage: computeStage(stageDetail), messages: caseMessages })

      const GREETING = '我在。说一句专利工作，我就开工：拆特征树 · 写交底书 · 查案件缺什么 · 处理修改意见。'
      const replyMeta = landing
        ? (landing.cancelled
          ? '已取消 · ' + toolSteps.length + ' 个工具'
          : '本轮完成 ' + toolSteps.length + ' 个工具 · ' + elapsed + 's')
        : null
      const userAlready = pendingUser && caseMessages.some(item => item.role === 'user'
        && String(item.content ?? '').trim() === String(pendingUser).trim())
      useEffect(() => { if (userAlready) setPendingUser('') }, [userAlready])
      const chatBubbles = h('div', { className: 'pa-chat-wrap' }, h(ChatBubbles, {
        messages: pendingUser && !userAlready
          ? [...caseMessages, { id: 'pending-user', role: 'user', content: pendingUser }]
          : caseMessages,
        lastReply: landing?.reply ?? (events.length ? null : null),
        greeting: GREETING,
        replyMeta,
        thinking: running
          ? h(RunProgress, {
            elapsed,
            nowLabel,
            cancelling,
            onCancel: cancelRun,
            steps: traceSteps.map(step => step.kind === 'tool' ? { ...step, label: TOOL_LABEL[step.name] ?? step.name } : step),
          })
          : null,
      }))

      const foldRows = []
      if (assessment) {
        foldRows.push({ key: 'assess', label: '立案评估', meta: assessment.verdict ?? '已完成', detail: assessment.one_line ?? '' })
      }
      const nineCount = (Array.isArray(stageDetail?.fragments) ? stageDetail.fragments : []).filter(item => String(item.source ?? '').startsWith('九点表单')).length
      if (nineCount) {
        foldRows.push({ key: 'nine', label: '补九点', meta: nineCount + ' 项', detail: '九项候选与自定义内容已写入素材池。' })
      }
      const kinds = new Set((Array.isArray(stageDetail?.artifacts) ? stageDetail.artifacts : []).filter(item => item.current).map(item => item.kind))
      if (kinds.has('feature_tree')) {
        foldRows.push({ key: 'tree', label: '特征树', meta: '已拆解', detail: '三层特征树已生成，检索与撰写都复用它。' })
      }
      const disclosure = (Array.isArray(stageDetail?.artifacts) ? stageDetail.artifacts : []).find(item => item.kind === 'disclosure' && item.current)
      if (disclosure) {
        foldRows.push({ key: 'doc', label: '交底书', meta: 'v' + disclosure.version, detail: '在下方文档卡里可逐章编辑与定稿。' })
      }
      const stageFolds = foldRows.length ? h(StageFolds, { rows: foldRows }) : null

      const contextBar = h('div', { className: 'pa-index-wrap' },
        h('div', { className: 'pa-index-label' }, 'CASE INDEX',
          h('span', { className: 'pa-index-hint' }, '点击切换案件')),
        h('div', { className: 'pa-index' },
          h(CasePicker, {
            cases,
            value: target,
            onChange: next => setTarget(next),
          })))

      // 手动选中案件时以 target 为准；landing 只用于「新想法」刚建案的情况
      const activeCaseId = target === 'new' ? (landing?.case_id ?? null) : Number(target)

      const refreshCase = useCallback(() => setReloadTick(tick => tick + 1), [])

      // 交底书改完后的一次性确认：连推两级 IDEA → SCREEN → DISCLOSURE。
      // 注意顺序：DISCLOSURE_SIGN 只能在 SCREEN/DISCLOSURE 签，所以必须先推进到 SCREEN 再签。
      const confirmProject = async () => {
        const caseId = activeCaseId
        if (!caseId) throw new Error('先选一个案件，或直接点「立刻让 Agent 开工」自动建案')
        const note = '确认立项并进入交底书阶段'
        let state = String(stageDetail?.state ?? 'IDEA')
        const sign = async gate => {
          if (gatePassed(gate)) return
          await api.post(`/kernel/api/cases/${caseId}/gates`, { gate, decision: 'PASS', note })
        }
        await sign('IDEA_CONFIRM')
        await sign('SCREEN_DECISION')
        if (state === 'IDEA') {
          await api.post(`/kernel/api/cases/${caseId}/transition`, { state: 'SCREEN' })
          state = 'SCREEN'
        }
        await sign('DISCLOSURE_SIGN')
        if (state === 'SCREEN') {
          await api.post(`/kernel/api/cases/${caseId}/transition`, { state: 'DISCLOSURE' })
        }
        setIdeaConfirmed(true)
        await refreshCase()
        setNotice('已确认立项并进入交底书阶段')
      }

      const reassess = async () => {
        const caseId = activeCaseId
        if (!caseId) throw new Error('先让 Agent 立项，或在下拉里选一个案件')
        await api.post(`/kernel/api/cases/${caseId}/agents`, { agent: 'assess', payload: {} })
        const data = await api.get(`/kernel/api/cases/${caseId}/artifacts?kind=idea_assessment`)
        setAssessment(data.artifact?.content ?? null)
      }

      const flowStage = computeStage(stageDetail)
      // 交底书签署门只在 SCREEN/DISCLOSURE 阶段可签；IDEA 阶段应禁用并说明原因
      const caseState = String(stageDetail?.state ?? 'IDEA')
      // gates 可能是数组，也可能是 { GATE: {...} } 映射，两种都兼容
      const gatesRaw = stageDetail?.gates
      const gateList = Array.isArray(gatesRaw)
        ? gatesRaw
        : Object.entries(gatesRaw ?? {}).map(([gate, value]) => ({ gate, ...(value ?? {}) }))
      const disclosureSignGate = gateList.find(item => item.gate === 'DISCLOSURE_SIGN')
      const disclosureSigned = disclosureSignGate?.status === 'SIGNED' || disclosureSignGate?.decision === 'PASS'
      const canSignDisclosure = ['SCREEN', 'DISCLOSURE'].includes(caseState)
      const gatePassed = name => {
        const hit = gateList.find(item => item.gate === name)
        return hit?.status === 'SIGNED' || hit?.decision === 'PASS'
      }

      // 交底书生成后真正缺的是"下一步"：签对应的门并推进状态，一步到位
      const advanceTo = async (gate, to) => {
        const caseId = activeCaseId
        if (!caseId) return
        if (gate && !gatePassed(gate)) {
          await api.post(`/kernel/api/cases/${caseId}/gates`, {
            gate, decision: 'PASS', note: '在交底书卡片中推进',
          })
        }
        if (to) await api.post(`/kernel/api/cases/${caseId}/transition`, { state: to })
        await refreshCase()
      }

      const nextStep = caseState === 'IDEA'
        ? { label: '确认立项并进入交底书阶段', onClick: confirmProject }
        : caseState === 'SCREEN'
          ? { label: '下一步：进入交底书阶段（DISCLOSURE）', onClick: () => advanceTo('DISCLOSURE_SIGN', 'DISCLOSURE') }
          : null

      const signHint = disclosureSigned ? ''
        : canSignDisclosure ? ''
          : `交底书签署（DISCLOSURE_SIGN）只能在 SCREEN / DISCLOSURE 阶段签，当前是 ${caseState}`
      const assessmentCard = h(AssessmentCard, {
        caseId: activeCaseId,
        assessment,
        confirmed: ideaConfirmed,
        onError: message => setError(message),
        onReassess: reassess,
        onReload: refreshCase,
      })

      const revisionCard = revPlan?.items?.length
            ? h('div', {
              className: 'pa-sec',
              style: { marginBottom: 10, borderColor: 'color-mix(in srgb, #f59e0b 45%, transparent)' },
            },
              h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), `修改意见 ${revPlan.items.length} 条`,
                h('span', { className: 'act' }, `高 ${revPlan.summary?.high ?? 0} · 勾选后直接继续开工`)),
              ...revPlan.items.map(item => {
                const decided = decisionOf(item.id)
                const color = item.severity === '高' ? '#ef4444' : item.severity === '中' ? '#f59e0b' : '#10b981'
                return h('div', { key: item.id, className: 'pa-rev' },
                  h('div', { style: { display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' } },
                    h('span', { style: { color, fontWeight: 700, flex: '0 0 auto' } }, item.severity),
                    h('span', { style: { fontWeight: 650 } }, item.title),
                    item.target ? h('span', { className: 'pa-chip', style: { fontSize: 9.5 } }, item.target) : null),
                  h('div', { style: { fontSize: 11.5, color: T.sub, lineHeight: 1.75, marginTop: 2 } }, item.suggestion),
                  h('div', { className: 'pa-toolbar', style: { marginTop: 5 } },
                    h('button', {
                      className: `pa-rev-btn${decided === 'ADOPTED' ? ' on' : ''}`,
                      onClick: () => decideRevision(item.id, 'ADOPTED'),
                    }, '采纳'),
                    h('button', {
                      className: `pa-rev-btn${decided === 'SELF' ? ' on' : ''}`,
                      onClick: () => decideRevision(item.id, 'SELF'),
                    }, '我来改'),
                    h('button', {
                      className: `pa-rev-btn${decided === 'IGNORED' ? ' on' : ''}`,
                      onClick: () => decideRevision(item.id, 'IGNORED'),
                    }, '忽略')))
              }),
              h('textarea', {
                className: 'pa-fld',
                rows: 2,
                style: { marginTop: 8, lineHeight: 1.7 },
                placeholder: '补充要求（可选），例如：独权保留 O2 作为退路，别删',
                value: revNote,
                onChange: event => setRevNote(event.target.value),
              }),
              h('div', { className: 'pa-toolbar', style: { marginTop: 8 } },
                h('button', {
                  className: 'pa-primary',
                  disabled: Boolean(revBusy) || Boolean(running),
                  onClick: async () => {
                    const caseId = landing?.case_id ?? (target === 'new' ? null : Number(target))
                    if (!caseId) return
                    setRevBusy('build')
                    try {
                      const result = await api.post(`/kernel/api/cases/${caseId}/revisions/build`, {})
                      const extra = revNote.trim() ? `\n\n补充要求：${revNote.trim()}` : ''
                      setRevNote('')
                      setRevBusy('')
                      await start(result.goal + extra)
                    } catch (cause) {
                      setError(cause.message)
                      setRevBusy('')
                    }
                  },
                }, revBusy === 'build' ? '生成中…' : '用勾选的继续开工'),
                h('span', { style: { fontSize: 10.5, color: T.sub } }, '在同一个会话里执行，不用去工作台')))
            : null

      const landingCard = landing
        ? h('div', { className: 'pa-sec', style: { borderColor: 'color-mix(in srgb, #10b981 45%, transparent)' } },
          h('div', { className: 'pa-sec-h' }, h('span', { className: 'bar' }), '已完成编排',
            h('span', { className: 'act' }, `${landing.turns ?? 0} 轮 · 案件 #${landing.case_id ?? target}`)),
          h('div', { className: 'pa-md', style: { fontSize: 13, lineHeight: 1.95, marginBottom: 12 } },
            ...renderMarkdown(asText(landing.reply) || '（没有文字回复）')),
          h('div', { className: 'pa-toolbar' },
            h('button', { className: 'pa-primary', onClick: () => onOpenCase(landing.case_id ?? Number(target)) }, '进入案件工作台 →'),
            h('button', {
              className: 'pa-ghost',
              onClick: () => {
                if (landing.case_id) setTarget(String(landing.case_id))
                setLanding(null)
                inputRef.current?.focus()
              },
            }, '继续完善这个案子'),
            h('button', {
              className: 'pa-ghost',
              onClick: () => {
                setTarget('new')
                setLanding(null)
                setGoal('')
                setEvents([])
                onNewIdea()
                inputRef.current?.focus()
              },
            }, '我有个新想法')))
        : null

      const currentCase = cases.find(item => String(item.id) === String(target))
      const stageOrder = ['IDEA', 'SCREEN', 'DISCLOSURE', 'AGENCY', 'FILING', 'EXAM', 'RESPONSE', 'CLOSED']
      const stageIndex = Math.max(0, stageOrder.indexOf(currentCase?.state ?? 'IDEA'))
      const stageNo = Math.min(6, Math.max(1, Math.round((stageIndex + 1) / 8 * 6)))
      const pendingCount = Math.max(0, (revPlan?.items ?? []).length - revDecisions.filter(row => row.decision && row.decision !== 'PENDING').length)

      // 分栏时机：编排结束后才左移；一旦分栏就保持，避免再点开工时来回跳
      const shouldSplit = Boolean(assessment) || Boolean(landing) || Boolean(revPlan?.items?.length)
      const [splitOnce, setSplitOnce] = useState(false)
      useEffect(() => {
        if (shouldSplit && !running) setSplitOnce(true)
      }, [shouldSplit, running])
      const inWork = splitOnce || (!running && shouldSplit)
      // 切换案件/新想法时，分栏状态与上一案件的事件都要清掉，否则会停在左侧窄卡片
      useEffect(() => {
        if (running) return
        setSplitOnce(false)
        setRevPlan(null)
        setRevDecisions([])
        // 「+ 新想法」从零开始：不恢复上一次的结果，避免一进来就分栏
        const cached = target === 'new' ? null : uiCache.launches.get(target)
        setEvents(cached?.events ?? [])
        setLanding(cached?.landing ?? null)
      }, [target])

      return h('div', { className: 'pa-bp' },
        h('div', { className: 'sheet' },
          h('header', { className: 'topbar' },
            h('div', { className: 'mark' },
              h('span', { className: 'mark-box' }, 'P'),
              h('span', { className: 'mark-name' }, '专利智能体')),
            h('span', { className: 'doc-no' },
              target === 'new' ? 'CASE No. NEW' : `CASE No. ${String(target).padStart(2, '0')} / ${new Date().getFullYear()}`),
            h('div', { className: 'top-right' },
              h('span', { className: 'doc-no' }, 'DWG. 01 — WORKSPACE'),
            h('span', { className: 'pa-bp-badge' }, 'BP b156'),
              h('span', { className: 'live' }, running ? 'RUNNING' : 'ONLINE'))),
          h('section', { className: 'hero' },
            h('div', { className: 'hero-grid' },
              h('div', { className: 'callout', 'aria-hidden': 'true' },
                h('span', { className: 'callout-no' }, '10'),
                h('span', { className: 'callout-stem' }),
                h('span', { className: 'callout-dot' })),
              h('h1', null, '说出你要做的专利工作，', h('em', null, 'Agent 自己开工')),

              )),
          contextBar,
        stageRail,

        stageFolds,
        chatBubbles,
          h('section', { className: 'pipeline-wrap' },
            h('div', { className: 'fig-label' }, 'FIG. 01 / 机器小人输出'),
            h('div', { className: 'figure' },
              h(RobotConsole, {
                goal,
                running,
                elapsed,
                landing,
                planSteps: planMode ? planSteps : null,
                planActive,
                traceSteps,
                notices: outputs,
                settled,
                totalTools: toolSteps.length,
                nowLabel,
                stations: planMode ? planStations : LINE_STATIONS,
                activeKey: planMode
                  ? (planStations[Math.min(Math.max(planActive, 0), planStations.length - 1)]?.key ?? '')
                  : activePhase,
                doneKeys: planMode
                  ? (!running && landing ? new Set(planStations.map(station => station.key)) : planDone)
                  : donePhases,
                textOf: asText,
                labelOf: name => TOOL_LABEL[name] ?? String(name ?? '').replace(/^patent_/, ''),
                progressText,
              }))),
          h('div', { className: inWork ? 'pa-stage work' : 'pa-stage' },
            h('div', { className: 'pa-stage-main' },
              h('div', { className: 'pa-console' },
              h('div', { className: 'case-row' },
                h('span', { className: 'case-no' },
                  target === 'new' ? 'ID / NEW' : `ID / ${String(target).padStart(2, '0')}`),
                h('span', { className: 'mini' }, running ? 'RUNNING' : 'HUMAN REVIEW / ON')),
              h('div', { className: 'case-name' },
                (cases.find(item => String(item.id) === String(target))?.title) ?? '新想法：一句话开始'),
              h('div', { className: 'pa-prompt' },
            h('div', { className: (running || events.length) ? 'pa-prompt-body split' : 'pa-prompt-body' },
            h('textarea', {
              ref: inputRef,
              rows: 5,
              placeholder: '例：我做了个弱网退避对时方法，时钟漂移消失了，续航稳定在 19 个月。帮我从这段描述拆出技术特征树，再写一份交底书草案。',
              value: goal,
              disabled: running,
              onChange: event => setGoal(event.target.value),
              onKeyDown: event => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) start()
              },
            }),
              (running || events.length)
                ? h('div', { className: 'pa-log' },
                  h('div', { className: 'pa-log-head' },
                    h('span', { className: `pa-log-dot ${running ? 'run' : 'ok'}` }),
                    'Agent 编排轨迹',
                    running ? h('span', { className: 'pa-log-live' }, '运行中') : null,
                    h('span', { style: { marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' } },
                      toolSteps.length ? `${settled}/${toolSteps.length} 个工具` : '准备中')),
                  h('div', { className: 'pa-now' },
                    h('span', { className: 'pa-now-label' }, running ? '正在' : '结果'),
                    h('span', { className: 'pa-now-text' }, nowLabel),
                    h('span', { className: 'pa-now-time' }, `${elapsed}s`)),
                  h('div', { className: 'pa-progress' },
                    h('div', {
                      className: `pa-progress-fill ${running ? 'run' : ''}`,
                      style: running ? undefined : { width: toolSteps.length ? `${Math.round((settled / toolSteps.length) * 100)}%` : '100%' },
                    })),
                  h('div', {
                      ref: logRef, className: 'pa-log-body',
                      role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions text', 'aria-label': 'Agent 执行轨迹',
                    },
                    h('div', { className: 'pa-tl' },
                      ...traceSteps.map(renderStep),
                      running
                        ? h('div', { className: 'pa-tl-node run' },
                          h('span', { className: 'pa-tl-dot run' }), h('span', { className: 'sr-only' }, '执行中'),
                          h('div', { style: { flex: 1 } },
                            h('div', { className: 'pa-tl-title' }, 'Agent 思考中',
                              h('span', { className: 'pa-tl-name' }, '下一轮决策'))),
                          h('span', { className: 'pa-tl-status run' }, '执行中'))
                        : null)))
                : null,
            ),
            error
              ? h('div', { className: 'pa-banner err', role: 'alert', style: { margin: '8px 0 0', display: 'flex', gap: 8, alignItems: 'flex-start' } },
                h('span', { style: { flex: 1, wordBreak: 'break-word' } }, error),
                h('button', { className: 'pa-ghost', style: { padding: '0 8px' }, onClick: () => setError('') }, '知道了'))
              : null,
            h('div', { className: 'pa-prompt-foot' },
              h('span', { style: { fontSize: 10.5, color: T.sub } },
                '30 TOOLS LOADED · HUMAN REVIEW / ON'),
              h('button', {
                className: 'pa-primary',
                style: { marginLeft: 'auto' },
                disabled: running || !goal.trim(),
                onClick: () => start(),
              }, running ? '编排中…' : '让 Agent 开工 →'))),
          h('div', { className: 'pa-quick' },
            ...QUICK_ACTIONS.map(([label, prompt]) => h('button', {
              key: label,
              onClick: () => {
                setGoal(current => current.trim() ? `${current.trim()}；${prompt}` : prompt)
                inputRef.current?.focus()
              },
            }, label))),
          h('div', { className: 'pa-stats' },
            h('div', { className: 'pa-stat' },
              h('div', { className: 'pa-stat-num' }, String(stageNo).padStart(2, '0'), h('small', null, '/06')),
              h('div', { className: 'pa-stat-label' }, '当前阶段')),
            h('div', { className: 'pa-stat' },
              h('div', { className: `pa-stat-num${pendingCount ? ' alert' : ''}` }, String(pendingCount).padStart(2, '0')),
              h('div', { className: 'pa-stat-label' }, '待裁决')),
            h('div', { className: 'pa-stat' },
              h('div', { className: 'pa-stat-num' }, '30'),
              h('div', { className: 'pa-stat-label' }, '领域工具'))),
              ),

          ),

            inWork ? h('div', { className: 'pa-stage-side' },
              h('div', { className: 'pa-flow' },
                h('div', { className: 'pa-flow-h' },
                  h('span', { className: 'pa-flow-dot' }),
                  h('span', { className: 'pa-flow-title' }, flowStage.label),
                  h('span', { className: 'pa-flow-step' }, `第 ${flowStage.index + 1} 步 / ${flowStage.total}`)),
                ...(() => {
                  /* 只出当前环节需要的信息：走到哪一步，就只弹哪一步的卡片 */
                  const stageKey = flowStage.key
                  const cards = cardsForStage(stageKey)
                  const done = []
                  if (['FORM', 'DRAFT', 'SEND', 'FEEDBACK'].includes(stageKey)) done.push('评估完成')
                  if (['DRAFT', 'SEND', 'FEEDBACK'].includes(stageKey)) done.push('九点已填')
                  if (['SEND', 'FEEDBACK'].includes(stageKey)) done.push('交底书已定稿')

                  const items = []
                  if (done.length) {
                    items.push(h('div', { className: 'pa-flow-done', key: 'done' },
                      h('span', { className: 'pa-flow-done-label' }, '已完成'),
                      ...done.map(label => h('span', { key: label, className: 'pa-flow-done-chip' }, label))))
                  }

                  if (cards.includes('assess')) {
                    items.push(h('div', { key: 'assess', className: 'pa-flow-item' }, assessmentCard))
                  }
                  if (cards.includes('doc') && !cards.includes('send')) {
                    items.push(h('div', { key: 'doc', className: 'pa-flow-item' },
                      h(DocumentCard, { caseId: activeCaseId, canSign: canSignDisclosure && !disclosureSigned, signed: disclosureSigned, signHint, nextStep, onReload: refreshCase })))
                  }
                  if (cards.includes('send')) {
                    items.push(h('div', { key: 'doc', className: 'pa-flow-item' },
                      h(DocumentCard, { caseId: activeCaseId, canSign: false, signed: disclosureSigned, signHint, nextStep, onReload: refreshCase })))
                    items.push(h('div', { key: 'send', className: 'pa-flow-item' },
                      h(SendCard, { caseId: activeCaseId, onReload: refreshCase })))
                  }
                  if (cards.includes('revision')) {
                    items.push(h('div', { key: 'inbox', className: 'pa-flow-item' },
                      h(InboxCard, { caseId: activeCaseId, onReload: refreshCase })))
                    items.push(h('div', { key: 'rev', className: 'pa-flow-item' }, revisionCard))
                  }
                  return items
                })())) : null),
        ),

        h(ComposerBar, {
            visible: true,
            goal,
            setGoal,
            start,
            running,
            inputRef,
            onQuick: (label, prompt) => {
              setGoal(current => (current.trim() ? `${current.trim()}；${prompt}` : prompt))
              inputRef.current?.focus()
            },
        })
      )
    }

    /* ---------------------------------------------------------------- board */
