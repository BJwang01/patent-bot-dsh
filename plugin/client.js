/* Assembled from plugin/client/parts — run node .tools/assemble-client.mjs after edits */
window.__ModuleLoader__.load({
  id: 'patent-bot-dsh',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback } = React

    const PREFIX = '/api/patent-agent'

    /** 接口返回 { artifact: { id, version, content } }，状态里统一摊平成 content + version。 */
    function unwrapArtifact(artifact) {
      if (!artifact || !artifact.content) return null
      return { ...artifact.content, version: artifact.version }
    }

    /* 控制台与异常采集：白屏/报错自动落盘，不必再请用户打开 DevTools */
    try {
      if (typeof window !== 'undefined' && !window.__PA_ERROR_HOOK__) {
        window.__PA_ERROR_HOOK__ = true
        const seen = new Set()
        const send = (where, message, stack) => {
          const key = `${where}::${String(message).slice(0, 160)}`
          if (seen.has(key)) return
          seen.add(key)
          try {
            fetch('/api/patent-agent/kernel/api/client-error', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                where,
                message: String(message ?? '').slice(0, 500),
                stack: String(stack ?? '').slice(0, 1800),
              }),
            }).catch(() => {})
          } catch { /* 上报失败不能影响渲染 */ }
        }
        const describe = value => {
          // 鸭子类型：跨 realm/iframe 的 Error 用 instanceof 判定会失败
          if (value && typeof value === 'object' && typeof value.message === 'string') {
            return { message: value.message, stack: typeof value.stack === 'string' ? value.stack : '' }
          }
          if (typeof value === 'string') return { message: value, stack: '' }
          try { return { message: JSON.stringify(value).slice(0, 400), stack: '' } } catch { return { message: String(value), stack: '' } }
        }

        window.addEventListener('error', event => {
          if (event?.target && event.target !== window && (event.target.tagName === 'SCRIPT' || event.target.tagName === 'LINK')) {
            send('resource', `资源加载失败：${event.target.tagName} ${event.target.src || event.target.href || ''}`, '')
            return
          }
          const detail = describe(event?.error ?? event?.message)
          send('window.error', detail.message, detail.stack)
        }, true)
        window.addEventListener('unhandledrejection', event => {
          const detail = describe(event?.reason)
          send('unhandledrejection', detail.message, detail.stack)
        })

        const patch = level => {
          const original = console[level]?.bind(console)
          if (!original || original.__paPatched) return
          const wrapped = (...args) => {
            try {
              const detail = describe(args[0])
              const rest = args.slice(1).map(item => (typeof item === 'string' ? item : '')).filter(Boolean).join(' ')
              send(`console.${level}`, rest ? `${detail.message} ${rest}` : detail.message, detail.stack)
            } catch { /* ignore */ }
            original(...args)
          }
          wrapped.__paPatched = true
          console[level] = wrapped
        }
        patch('error')
        patch('warn')
      }
    } catch { /* ignore */ }

    async function request(path, options) {
      const response = await fetch(PREFIX + path, options)
      const text = await response.text()
      let data = null
      try { data = text ? JSON.parse(text) : null } catch { data = null }
      if (!response.ok) {
        throw new Error((data && (data.error || data.detail)) || `请求失败（${response.status}）`)
      }
      return data
    }

    /** 在面板内下载二进制文件：window.open 在 DSH webview 里会被拦截，改用 blob + a[download]。 */
    async function downloadFile(url, filename) {
      const response = await fetch(url)
      if (!response.ok) {
        let detail = ''
        try { detail = (await response.json())?.error ?? '' } catch { /* 非 JSON */ }
        throw new Error(detail || `导出失败（HTTP ${response.status}）`)
      }
      const blob = await response.blob()
      const href = URL.createObjectURL(blob)
      const anchorEl = document.createElement('a')
      anchorEl.href = href
      anchorEl.download = filename
      anchorEl.style.display = 'none'
      document.body.appendChild(anchorEl)
      anchorEl.click()
      anchorEl.remove()
      setTimeout(() => URL.revokeObjectURL(href), 5000)
    }

    const api = {
      get: path => request(path),
      post: (path, body) => request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      }),
      del: (path, body) => request(path, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      }),
    }

    /** 确认框：缺省拒绝。测试可注入 window.__PA_ASK_CONFIRM__；宿主有 window.confirm 时用之。 */
    const askConfirm = text => {
      if (typeof window !== 'undefined' && typeof window.__PA_ASK_CONFIRM__ === 'function') {
        return Boolean(window.__PA_ASK_CONFIRM__(text))
      }
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(text)
      }
      return false
    }

    /** 去掉 AgentError: 等开发者前缀，给用户看人话。 */
    const humanError = value => String(value ?? '')
      .replace(/^(Error|AgentError|TypeError|RangeError):\s*/i, '')
      .trim()

    /**
     * 表单草稿：切 tab / 切案件回来还在（只存在内存里，刷新即丢——不假装已保存）。
     * 目的是堵住"勾了六项、去看一眼概览，回来全空"。
     */
    const FORM_DRAFTS = new Map()
    function useDraft(key, initial) {
      const [value, setValueState] = React.useState(() => (FORM_DRAFTS.has(key) ? FORM_DRAFTS.get(key) : initial))
      const keyRef = React.useRef(key)
      React.useEffect(() => {
        if (keyRef.current === key) return
        keyRef.current = key
        setValueState(FORM_DRAFTS.has(key) ? FORM_DRAFTS.get(key) : initial)
      }, [key])
      const setValue = React.useCallback(next => {
        setValueState(prev => {
          const resolved = typeof next === 'function' ? next(prev) : next
          FORM_DRAFTS.set(key, resolved)
          return resolved
        })
      }, [key])
      const clear = React.useCallback(() => { FORM_DRAFTS.delete(key) }, [key])
      return [value, setValue, clear]
    }

    const T = {
      bg: 'var(--dsw-alias-bg-base)',
      layer1: 'var(--dsw-alias-bg-layer-1)',
      layer2: 'var(--dsw-alias-bg-layer-2)',
      border: 'var(--dsw-alias-border-l1)',
      border2: 'var(--dsw-alias-border-l2)',
      text: 'var(--dsw-alias-label-primary)',
      sub: 'var(--dsw-alias-label-secondary)',
    }

    const BOT_SVG = 'data:image/png;base64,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'

    const STATE_COLOR = {
      IDEA: '#8b6cff',
      SCREEN: '#5b8cff',
      DISCLOSURE: '#22d3ee',
      AGENCY: '#34d399',
      FILING: '#fbbf24',
      EXAM: '#f97316',
      RESPONSE: '#ec4899',
      CLOSED: '#6b7a99',
    }

    /* CLIENT_CSS: single stylesheet, original V3_* + PANEL + BLUEPRINT cascade concatenated
       in injection order: V3 → EXTRA → FIX → P1 → CARD → TUNE → PAGE → CHAT → ALIGN → SCROLL → COLOR → PANEL → BLUEPRINT.
       @media and later-layer overrides are kept as-is (a naive property-dedup pass hoisted mobile rules and broke the sidebar).
       Section and WorkbenchPage both use the full sheet. */
    const CLIENT_CSS = `/* === V3_CSS === */
.v3-root{
  --paper:#F6F5F2; --card:#FFFFFF; --sunk:#EFEDE7;
  --ink:#1C1B19; --ink-2:#6B6862;
  --hair:rgba(28,24,16,.09); --hair-2:rgba(28,24,16,.05);
  --accent:#0071E3; --accent-wash:#E8F1FD;
  --coral:#B94E26; --coral-wash:#FBECE4;
  --green:#12805C; --green-wash:#E3F5EC;
  --desk:#F8F8F5;
  --glass:rgba(251,252,254,.70);
  --chrome:rgba(255,255,255,.46);
  --sheen:rgba(255,255,255,.60);
  --glass-line:rgba(255,255,255,.90);
  --glass-shadow:0 0 0 .5px rgba(28,24,16,.07),0 1px 1px rgba(28,24,16,.05),0 14px 28px -16px rgba(28,24,16,.18),0 44px 88px -48px rgba(28,24,16,.34),inset 0 1px 0 rgba(255,255,255,1);
  --grain:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)' opacity='0.055'/%3E%3C/svg%3E");
  height:100%; display:flex; justify-content:center;
  color:var(--ink); font-size:13.5px; line-height:1.7;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased;
  background-color:var(--desk);
  background-image:var(--grain),linear-gradient(180deg,#F7F7F4 0%,#E9E9E4 100%);
}
html[data-theme="dark"] .v3-root, html.dark .v3-root{
  --paper:#1A1A1D; --card:#1E1E21; --sunk:#2A2A2E;
  --ink:#F4F3F0; --ink-2:#A5A29C;
  --hair:rgba(255,255,255,.14); --hair-2:rgba(255,255,255,.07);
  --accent:#0A84FF; --accent-wash:rgba(10,132,255,.16);
  --coral:#F08A63; --coral-wash:rgba(240,138,99,.15);
  --green:#3BD68A; --green-wash:rgba(59,214,138,.14);
  --desk:#0E0E10;
  --glass:rgba(40,40,45,.66);
  --chrome:rgba(36,36,42,.55);
  --sheen:rgba(255,255,255,.07);
  --glass-line:rgba(255,255,255,.11);
  --glass-shadow:0 0 0 .5px rgba(0,0,0,.6),0 1px 1px rgba(0,0,0,.5),0 16px 32px -18px rgba(0,0,0,.8),0 48px 90px -50px rgba(0,0,0,.95),inset 0 1px 0 rgba(255,255,255,.10);
  background-color:var(--desk);
  background-image:var(--grain),linear-gradient(180deg,#171719 0%,#07070A 100%);
}
.v3-root :where(h1,h2,h3,p,figure,dl,dd,dt){margin:0}
.v3-root :focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}

.v3-pane{
  width:100%;height:100%;padding:16px;max-width:1280px;margin:0 auto;
  display:grid;grid-template-columns:264px minmax(0,1fr);gap:14px;
  align-content:stretch;align-items:stretch;
}
.v3-side,.v3-main{
  background:linear-gradient(148deg,var(--sheen) 0%,rgba(255,255,255,0) 34%),var(--glass);
  -webkit-backdrop-filter:blur(36px) saturate(190%);
  backdrop-filter:blur(36px) saturate(190%);
  border:1px solid var(--glass-line);
  border-radius:16px;box-shadow:var(--glass-shadow);
  display:flex;flex-direction:column;min-height:0;overflow:hidden;
}

.v3-side-h{display:flex;align-items:center;gap:9px;padding:13px 13px 9px}
.v3-side-h .v3-mark{width:32px;height:32px;flex:0 0 auto;display:block}
.v3-side-t{font-size:13px;font-weight:500;line-height:1.3}
.v3-side-s{font-size:11px;color:var(--ink-2);margin-top:1px}

.v3-nav{padding:0 7px 6px}
.v3-nav-i{
  display:flex;align-items:center;gap:9px;width:100%;text-align:left;
  padding:6px 9px;border-radius:7px;font-size:12.5px;line-height:1.35;
  color:var(--ink);background:none;border:0;cursor:pointer;font:inherit;
}
.v3-nav-i:hover{background:var(--sunk)}
.v3-nav-i[aria-current="true"]{background:var(--accent-wash);color:var(--accent);font-weight:500}
.v3-nav-i .v3-ic{width:15px;height:15px;flex:0 0 auto;color:var(--ink-2)}
.v3-nav-i[aria-current="true"] .v3-ic{color:var(--accent)}
.v3-nav-i .v3-cnt{margin-left:auto;font-size:11px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.v3-nav-i[aria-current="true"] .v3-cnt{color:var(--accent)}

.v3-newbtn{margin-left:auto;flex:0 0 auto;white-space:nowrap;font-size:12.5px;font-weight:500;line-height:1.35;letter-spacing:.2px;color:#fff;background:var(--accent);border:0;border-radius:7px;padding:4px 10px;font-family:inherit}
.v3-newbtn:hover{background:var(--accent);filter:brightness(.94)}
.v3-newbtn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.v3-cur{padding:9px 10px;border:.5px solid var(--hair);border-radius:9px;background:var(--paper)}
.v3-cur-t{font-size:11.5px;font-weight:500;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.v3-cur-m{font-size:11px;color:var(--ink-2);margin-top:3px;font-variant-numeric:tabular-nums}
.v3-cur-bar{height:3px;border-radius:2px;background:var(--hair);margin-top:7px;overflow:hidden}
.v3-cur-bar i{display:block;height:100%;background:var(--accent);border-radius:2px}

.v3-side-list{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 7px 6px}
.v3-side-list .pa-side{
  background:transparent;border:0;padding:0;width:auto;max-width:none;height:auto;
  display:block;overflow:visible;
}
.v3-side-list .pa-side-head{padding:4px 4px 6px}
.v3-side-list .pa-side-head > div > div:first-child{font-size:11px!important;color:var(--ink-2);font-weight:400!important}
.v3-side-list .pa-side-head > div > div:last-child{display:none}
.v3-side-list .pa-ghost{font-size:11px;padding:3px 8px;border-radius:6px}
.v3-side-list .pa-list{display:grid;gap:2px;padding:0}
.v3-side-list .pa-card-btn{
  border:0;background:transparent;border-radius:7px;padding:6px 8px;text-align:left;width:100%;
  font-size:12px;color:var(--ink);box-shadow:none;
}
.v3-side-list .pa-card-btn:hover{background:var(--sunk)}
.v3-side-list .pa-card-btn.on{background:var(--accent-wash)}

.v3-side-f{
  display:flex;align-items:center;gap:6px;
  padding:9px 13px 11px;border-top:.5px solid var(--hair-2);
  font-size:11px;color:var(--ink-2);
}
.v3-dot{width:6px;height:6px;border-radius:50%;background:var(--hair);flex:0 0 auto}
.v3-dot.on{background:var(--green)}
.v3-ghost{
  margin-left:auto;font-size:11px;color:var(--ink-2);
  border:.5px solid var(--hair);border-radius:6px;padding:3px 8px;background:none;cursor:pointer;
}
.v3-ghost:hover{background:var(--sunk);color:var(--ink)}

.v3-top{position:relative;flex:0 0 auto;padding:12px 20px 14px;background:var(--chrome);border-bottom:.5px solid var(--hair)}
.v3-top-in{max-width:760px;margin:0 auto;display:flex;align-items:flex-start;gap:12px}
.v3-hd-id{min-width:0;flex:1}
.v3-crumb{font-family:var(--mono);font-size:10px;letter-spacing:.08em;color:var(--ink-2);opacity:.8;text-transform:uppercase;white-space:nowrap}
.v3-title-2{font-size:14px;font-weight:600;line-height:1.4;margin-top:3px;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.v3-stage{max-width:760px;margin:9px auto 0;display:flex;align-items:center;gap:8px}
.v3-chip-now{font-size:10.5px;color:var(--accent);background:var(--accent-wash);border-radius:9px;padding:1px 7px;white-space:nowrap}
.v3-pill{
  flex:0 0 auto;display:inline-flex;align-items:center;gap:5px;
  font-size:11.5px;padding:4px 10px;border-radius:70px;white-space:nowrap;
  background:var(--sunk);color:var(--ink-2);
}
.v3-pill[data-kind="wait"]{background:var(--coral-wash);color:var(--coral)}
.v3-pill[data-kind="run"]{background:var(--accent-wash);color:var(--accent)}
.v3-pill[data-kind="done"]{background:var(--green-wash);color:var(--green)}
.v3-pill .dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:0 0 auto}
.v3-prog{position:absolute;left:0;right:0;bottom:0;height:2px;display:flex;background:#E9E6DF}
html[data-theme="dark"] .v3-prog, html.dark .v3-prog{background:rgba(255,255,255,.10)}
.v3-prog i{flex:1;background:transparent}
.v3-prog i[data-on="1"],.v3-prog i[data-on="now"]{background:var(--accent)}

.v3-main .pa-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:0;margin:0;gap:0;overflow:hidden;background:none;border:0;box-shadow:none}
.v3-main .pa-main{display:flex;flex-direction:column;flex:1 1 auto;height:100%;min-height:0;padding:0;margin:0;overflow:hidden;background:none;border:0;box-shadow:none}
.v3-main .pa-pane{flex:1 1 auto;min-height:0;overflow-y:auto;padding:18px 22px 22px}
.v3-err{margin:10px 20px 0;padding:8px 11px;border-radius:8px;background:var(--coral-wash);color:var(--coral);font-size:12px}
.v3-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}

/* ---- LauncherPane 落进右卡 ---- */
.v3-main .pa-bp{background:transparent;padding:0;height:100%;display:flex;flex-direction:column;min-height:0;color:var(--ink)}
.v3-main .pa-bp .sheet{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-width:none;margin:0;padding:0;gap:0}
.v3-main .pa-bp .topbar,
.v3-main .pa-bp .hero,
.v3-main .pa-bp .pipeline-wrap,
.v3-main .pa-bp .pa-index-wrap,
.v3-main .pa-bp .pa-rail,
.v3-main .pa-bp .pa-console,
.v3-main .pa-bp .pa-stage-side .pa-flow-h{display:none!important}
.v3-main .pa-bp .pa-chat-wrap{flex:1 1 auto;min-height:0;overflow-y:auto;padding:20px 22px 12px;order:1;display:flex;flex-direction:column}
.v3-main .pa-bp .pa-chat-wrap::before{content:"";display:block;flex:1 1 0;min-height:0}
.v3-main .pa-bp .pa-stage{display:block;background:none;border:0;padding:0;order:2}
.v3-main .pa-bp .pa-stage-side{display:block;padding:0 22px 4px}
.v3-main .pa-bp .pa-stage-main{display:none!important}
.v3-main .pa-bp .pa-composer{order:3;position:static;background:var(--chrome);border-top:.5px solid var(--hair);border-radius:0;padding:12px 20px 16px}
.v3-main .pa-bp .pa-composer textarea{
  width:100%;background:var(--sunk);border:.5px solid transparent;border-radius:13px;
  padding:13px 15px;font-size:13.5px;line-height:1.6;color:var(--ink);min-height:46px;resize:none;
}
.v3-main .pa-bp .pa-composer textarea:focus{outline:none;border-color:var(--accent);background:var(--card)}
.v3-main .pa-bp .pa-composer-foot{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap}
.v3-main .pa-bp .pa-composer-chips{display:flex;gap:6px;flex-wrap:wrap}
.v3-main .pa-bp .pa-composer-chips button{
  font-size:11.5px;padding:4px 10px;border-radius:7px;border:.5px solid var(--hair);
  background:transparent;color:var(--ink-2);cursor:pointer;
}
.v3-main .pa-bp .pa-composer-chips button:hover{border-color:var(--accent);color:var(--accent)}
.v3-main .pa-bp .pa-primary{
  background:var(--accent);color:#fff;border:0;border-radius:9px;
  padding:7px 15px;font-size:12.5px;font-weight:500;cursor:pointer;
}
.v3-main .pa-bp .pa-primary[disabled]{background:var(--hair);color:var(--ink-2);cursor:not-allowed}
.v3-main .pa-bp .pa-chat-wrap .pa-msg-body{font-size:13.5px;line-height:1.8}
.v3-main .pa-bp .pa-chat-wrap .pa-msg.user .pa-msg-body{background:var(--accent);color:#fff;border-radius:13px 13px 4px 13px}
.v3-main .pa-bp .pa-flow-item{margin-bottom:16px}
.v3-main .pa-bp .pa-flow-item > *{
  background:rgba(255,255,255,.52);border:.5px solid rgba(255,255,255,.78);border-radius:13px;
  padding:16px 18px;box-shadow:0 0 0 .5px rgba(28,24,16,.05),0 12px 26px -20px rgba(28,24,16,.22);
}
@media (max-width:980px){
  .v3-pane{grid-template-columns:minmax(0,1fr);padding:0;gap:0}
  .v3-side{display:none}
  .v3-main{border:0;border-radius:0;box-shadow:none;max-height:none}
}
@media (prefers-reduced-motion:reduce){ .v3-root *{animation:none!important;transition:none!important} }

/* === V3_EXTRA_CSS === */
.v3-root{isolation:isolate;--desk:linear-gradient(180deg,#F7F7F4 0%,#E4E4DE 100%);--glass:rgba(251,252,254,.58)}
html[data-theme="dark"] .v3-root, html.dark .v3-root{--desk:linear-gradient(180deg,#171719 0%,#07070A 100%);--glass:rgba(40,40,45,.60)}
.v3-pane{gap:16px}
.v3-side,.v3-main{backdrop-filter:blur(36px) saturate(190%);-webkit-backdrop-filter:blur(36px) saturate(190%)}
.v3-foldbtn{margin-left:auto;width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--ink-2);flex:0 0 auto}
.v3-foldbtn:hover{background:var(--sunk);color:var(--ink)}
.v3-search{padding:0 11px 8px}
.v3-search input{width:100%;font:inherit;font-size:12px;color:var(--ink);background:var(--sunk);border:.5px solid transparent;border-radius:8px;padding:6px 9px}
.v3-search input::placeholder{color:var(--ink-2);opacity:1}
.v3-search input:focus{border-color:var(--accent);background:var(--card);outline:none}
.v3-nav{flex:0 1 auto;min-height:0;overflow-y:auto;padding:0 7px 6px}
.v3-nav-h{font-size:11px;color:var(--ink-2);padding:8px 9px 3px}
.v3-nav-i .cnt{margin-left:auto;font-size:11px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.v3-nav-i[aria-current="true"] .cnt{color:var(--accent)}
.v3-nav-i .cnt.hot{color:var(--coral)}
.v3-side-list{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 7px 8px}
.v3-side-list .pa-side{display:block;border:0;background:transparent;padding:0}
.v3-side-list .pa-side-head{display:none}
.v3-case-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:7px;align-items:center;width:100%;text-align:left;padding:6px 9px;border-radius:7px;border:.5px solid transparent;background:transparent;font:inherit;color:var(--ink)}
.v3-case-row:hover{background:var(--sunk)}
.v3-case-row.on{background:var(--accent-wash);border-color:rgba(0,113,227,.28)}
.v3-case-pin{width:100%;margin:2px 0 4px}
.v3-case-pin.current{background:var(--accent-wash);border-color:rgba(0,113,227,.28)}
.v3-case-draft{background:var(--accent-wash);border:.5px dashed rgba(0,113,227,.45);color:var(--accent);cursor:default}
.v3-case-draft .v3-case-t{color:var(--ink-2)}
.v3-side{display:flex;flex-direction:column}
.v3-side-f{margin-top:auto}
.v3-case-no{font-family:ui-monospace,monospace;font-size:10.5px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.v3-case-t{font-size:12.5px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.v3-case-dot{width:6px;height:6px;border-radius:50%;background:var(--hair);flex:0 0 auto}
.v3-case-dot[data-state="IDEA"]{background:#B7B4AC}
.v3-case-dot[data-state="SCREEN"]{background:#D9A038}
.v3-case-dot[data-state="DISCLOSURE"]{background:var(--accent)}
.v3-case-dot[data-state="AGENCY"],.v3-case-dot[data-state="FILING"]{background:var(--green)}
.v3-case-dot[data-state="EXAM"],.v3-case-dot[data-state="RESPONSE"]{background:var(--coral)}
.v3-case-dot[data-state="CLOSED"]{background:var(--ink-2)}
.v3-case-item{position:relative;display:flex;align-items:center;gap:2px}
.v3-case-item .v3-case-row{flex:1 1 auto;min-width:0}
.v3-case-archive{flex:0 0 auto;border:0;background:transparent;color:var(--ink-2);font:inherit;font-size:11px;padding:4px 6px;border-radius:6px;opacity:.45;transition:opacity .12s,background .12s,color .12s}
.v3-case-item:hover .v3-case-archive,.v3-case-archive:focus-visible{opacity:1}
.v3-case-archive:hover{background:var(--coral-wash);color:var(--coral)}
.v3-side-f .v3-side-stats{display:grid;gap:3px;margin-bottom:9px}
.v3-side-f .v3-side-stats div{display:flex;font-size:11px;color:var(--ink-2)}
.v3-side-f .v3-side-stats b{margin-left:auto;font-weight:500;color:var(--ink);font-variant-numeric:tabular-nums}
.v3-side-f p{margin:0 0 8px;font-size:11px;line-height:1.65;color:var(--ink-2)}
.v3-root[data-side="off"] .v3-side{display:none}
.v3-root[data-side="off"] .v3-pane{grid-template-columns:minmax(0,1fr)}
.v3-main .pa-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:0;background:transparent;border:0;box-shadow:none}
.v3-main .pa-main{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;width:100%;max-width:none;padding:0;background:transparent;border:0;box-shadow:none}

/* === V3_FIX_CSS === */
.v3-side-h{padding-left:16px}
.v3-top{display:flex;align-items:center;gap:16px}
.v3-top .v3-mark{width:72px;height:72px;flex:0 0 auto;display:block;border-radius:16px;object-fit:contain}
.v3-top-body{flex:1 1 auto;min-width:0}
.v3-top-in,.v3-stage{max-width:none;margin-left:0;margin-right:0}
.v3-side-h .v3-mark{display:none}
.v3-side-f{display:block}
.v3-side-f .v3-demo{display:flex;align-items:center;gap:6px}
.v3-side-f .v3-side-stats div{white-space:nowrap}
.v3-main .pa-bp .sheet{max-width:760px;margin:0 auto;padding:16px 0 0}
.v3-main .pa-bp .pa-chat{margin:0 0 6px}
.v3-main .pa-bp .pa-stage{width:100%}
.v3-main .pa-bp .pa-composer{margin-top:auto;margin-bottom:0}
.v3-main .pa-bp .pa-msg-role{display:none}
.v3-main .pa-bp .pa-msg-avatar{width:22px;height:22px;border-radius:6px;font-size:0}
.v3-main .pa-bp .pa-msg-avatar{background-image:var(--bot);background-size:100% 100%;background-repeat:no-repeat;background-color:transparent;box-shadow:none;border:0}
.v3-main .pa-bp .pa-msg-body{border-radius:13px 13px 13px 4px;box-shadow:0 1px 2px rgba(28,24,16,.04)}

/* === V3_P1_CSS === */
.v3-main .pa-bp .v3-folds{order:0}
.v3-main .pa-bp .pa-chat-wrap{order:1;margin:0}
.v3-main .pa-bp .pa-stage{order:2}
.v3-main .pa-bp .pa-composer{order:9}
.v3-folds{max-width:760px;margin:0 auto 12px;display:flex;flex-direction:column;gap:4px}
.v3-fold{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--ink-2);flex-wrap:wrap;margin:0}
.v3-fold .tick{color:var(--green)}
.v3-fold button{font-size:11.5px;color:var(--accent);padding:0;border:0;background:transparent}
.v3-fold button:hover{text-decoration:underline}
.v3-fold-d{flex-basis:100%;padding:2px 0 6px 18px;font-size:11.5px;line-height:1.7;color:var(--ink-2)}
.v3-main .pa-doc-card{border:0;background:transparent;box-shadow:none;padding:0}
.v3-main .pa-doc-card .pa-doc-card-text{max-height:none;overflow:visible;padding:0}
.v3-main .pa-doc-card .pa-doc-card-foot{border-top:.5px solid var(--hair);background:transparent;padding:12px 0 0;margin-top:14px;gap:8px}
.v3-main .pa-doc-card .v3-doc .pa-doc-card-p{font-size:13.5px;line-height:1.9;color:var(--ink)}
.v3-main .pa-flow{padding:16px 18px 17px}
.v3-main .pa-flow-h{display:none}
.v3-main .pa-flow-item > *{border:0;background:transparent;box-shadow:none}
.v3-main .pa-bp .pa-chat{margin-top:0}
.v3-main .pa-bp .pa-composer .pa-composer-foot{border-top:0}
.v3-main .pa-bp .pa-stage{gap:12px;padding-bottom:0}
.v3-main .pa-bp .pa-chat-wrap{display:flex;justify-content:flex-start}

/* === V3_CARD_CSS === */
.v3-card{background:rgba(255,255,255,.52);border:.5px solid rgba(255,255,255,.78);border-radius:13px;padding:16px 18px 17px;box-shadow:0 0 0 .5px rgba(28,24,16,.05),0 1px 2px rgba(28,24,16,.04),0 12px 26px -20px rgba(28,24,16,.22),inset 0 1px 0 rgba(255,255,255,.9)}
html[data-theme="dark"] .v3-card{background:rgba(56,56,63,.45);border-color:rgba(255,255,255,.09);box-shadow:0 0 0 .5px rgba(0,0,0,.5),0 12px 26px -20px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.06)}
.v3-card-h{display:flex;align-items:center;gap:8px;margin-bottom:2px}
.v3-card-t{font-size:13.5px;font-weight:500;line-height:1.5;letter-spacing:-.1px}
.v3-card-aside{margin-left:auto;font-size:11.5px;color:var(--ink-2);white-space:nowrap}
.v3-tag{font-size:11px;padding:2px 8px;border-radius:6px;white-space:nowrap;background:var(--sunk);color:var(--ink-2)}
.v3-tag[data-kind="ok"]{background:var(--green-wash);color:var(--green)}
.v3-tag[data-kind="wait"]{background:var(--coral-wash);color:var(--coral)}
.v3-tag[data-kind="info"]{background:var(--accent-wash);color:var(--accent)}
.v3-tabs{display:inline-flex;gap:2px;margin-top:12px;background:var(--sunk);border-radius:9px;padding:2px}
.v3-tab{font-size:11.5px;padding:4px 11px;border-radius:7px;color:var(--ink-2);white-space:nowrap;border:0;background:transparent}
.v3-tab:hover{color:var(--ink)}
.v3-tab[aria-selected="true"]{background:var(--paper);color:var(--ink);font-weight:500;box-shadow:0 1px 2px rgba(28,24,16,.10)}
html[data-theme="dark"] .v3-tab[aria-selected="true"]{background:#3C3C42;box-shadow:0 1px 2px rgba(0,0,0,.4)}
.v3-doc{margin-top:12px;font-size:13.5px;line-height:1.9;color:var(--ink)}
.v3-main .pa-doc-card .v3-doc{margin-top:14px}

/* === V3_TUNE_CSS === */
.v3-main .pa-bp .pa-chat-wrap::before{content:none;display:none}
.v3-main .pa-bp .pa-chat-wrap{display:block;padding:0;justify-content:flex-start}
.v3-main .pa-bp .pa-chat-wrap{flex:0 0 auto}
.v3-main .pa-bp .pa-composer{margin-top:auto;margin-bottom:0}
.v3-main .pa-bp .pa-stage{flex:0 0 auto;justify-content:flex-start;align-items:stretch}
.v3-main .pa-bp .pa-stage > .pa-flow{width:100%;max-width:760px;margin:0 auto}
.v3-main .pa-bp .pa-stage{padding:0;margin:0;gap:12px}
.v3-main .pa-bp .pa-flow{margin:0;padding:0;background:transparent;border:0;box-shadow:none}
.v3-main .pa-bp .pa-flow-item{margin:0;padding:0;border:0;background:transparent;box-shadow:none}
.v3-root .v3-tabs{display:inline-flex;gap:2px;margin-top:12px;background:var(--sunk);border-radius:9px;padding:2px;border:0}
.v3-root .v3-tab{font-size:11.5px;padding:4px 11px;border-radius:7px;color:var(--ink-2);white-space:nowrap;border:0;background:transparent;font-family:inherit;line-height:1.5}
.v3-root .v3-tab:hover{color:var(--ink)}
.v3-root .v3-tab[aria-selected="true"]{background:var(--paper);color:var(--ink);font-weight:500;box-shadow:0 1px 2px rgba(28,24,16,.10)}
html[data-theme="dark"] .v3-root .v3-tab[aria-selected="true"]{background:#3C3C42;box-shadow:0 1px 2px rgba(0,0,0,.4)}
.v3-root .v3-card-h{gap:8px}
.v3-root .v3-card-t{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.v3-main .pa-bp .pa-doc-card{padding:22px 24px 20px;border:.5px solid rgba(255,255,255,.78);background:rgba(255,255,255,.52);box-shadow:0 0 0 .5px rgba(28,24,16,.05),0 1px 2px rgba(28,24,16,.04),0 12px 26px -20px rgba(28,24,16,.22)}
html[data-theme="dark"] .v3-main .pa-bp .pa-doc-card{background:rgba(56,56,63,.45);border-color:rgba(255,255,255,.09)}
.v3-main .pa-bp .pa-doc-card-foot{padding:14px 0 0;margin-top:16px}

/* === V3_PAGE_CSS === */
.v3-main .pa-body.v3-page{flex:1 1 auto;min-height:0;overflow-y:auto;padding:22px 26px 36px;background:transparent}
.v3-main .pa-body.v3-page > .pa-main{max-width:900px;margin:0 auto;width:100%;display:block}
.v3-page .pa-pane{display:block}
.v3-page .pa-sec{background:rgba(255,255,255,.52);border:.5px solid rgba(255,255,255,.78);border-radius:13px;padding:16px 18px 17px;margin:0 0 16px;box-shadow:0 0 0 .5px rgba(28,24,16,.05),0 1px 2px rgba(28,24,16,.04),0 12px 26px -20px rgba(28,24,16,.22)}
html[data-theme="dark"] .v3-page .pa-sec{background:rgba(56,56,63,.45);border-color:rgba(255,255,255,.09)}
.v3-page .pa-sec-h{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:500;border:0;padding:0 0 10px;color:var(--ink);letter-spacing:0}
.v3-page .pa-sec-h .bar{display:none}
.v3-page .pa-sec-h .act{margin-left:auto;font-family:inherit;font-size:11.5px;color:var(--ink-2);letter-spacing:0}
.v3-page .pa-fld{font:inherit;font-size:12.5px;color:var(--ink);background:var(--paper);border:.5px solid var(--hair);border-radius:8px;padding:6px 9px}
.v3-page .pa-fld::placeholder{color:var(--ink-2)}
.v3-page .pa-fld:focus{border-color:var(--accent);outline:none}
.v3-page .pa-ghost{font-size:11.5px;color:var(--ink-2);border:.5px solid var(--hair);border-radius:7px;padding:4px 10px;background:transparent}
.v3-page .pa-ghost:hover{background:var(--sunk);color:var(--ink)}
.v3-page .pa-primary{font-size:11.5px;background:var(--accent);color:#fff;border:0;border-radius:7px;padding:6px 12px;box-shadow:none}
.v3-page .pa-primary:hover:not(:disabled){background:var(--accent)}
.v3-page .pa-primary:disabled{opacity:.45}
.v3-page .pa-chip{font-size:11px;padding:2px 8px;border-radius:6px;background:var(--sunk);color:var(--ink-2);border:0;font-family:inherit}
.v3-page .pa-chip.ok{background:var(--green-wash);color:var(--green)}
.v3-page .pa-chip.warn{background:var(--coral-wash);color:var(--coral)}
.v3-page .pa-banner{border-radius:10px;border:.5px solid var(--hair);background:var(--paper);font-size:12px;padding:10px 12px;margin:0 0 14px;box-shadow:none}
.v3-page .pa-banner.ok{background:var(--green-wash)}
.v3-page .pa-banner.warn{background:var(--coral-wash)}
.v3-page .pa-banner.err{background:var(--coral-wash)}
.v3-page .pa-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.v3-page .pa-kpi{background:var(--paper);border:.5px solid var(--hair);border-radius:10px;box-shadow:none}
.v3-page .pa-stat{border:.5px solid var(--hair);background:transparent;border-radius:9px}
.v3-root .v3-page .pa-tabs{display:inline-flex;gap:2px;padding:2px;background:var(--sunk);border-radius:9px;margin:0 0 16px;flex-wrap:wrap;border:0}
.v3-root .v3-page .pa-tabs button{border:0;background:transparent;border-radius:7px;padding:5px 11px;font-family:inherit;font-size:11.5px;color:var(--ink-2);box-shadow:none}
.v3-root .v3-page .pa-tabs button:hover{color:var(--ink)}
.v3-root .v3-page .pa-tabs button.on,.v3-root .v3-page .pa-tabs button[aria-selected="true"]{background:var(--paper);color:var(--ink);font-weight:500;box-shadow:0 1px 2px rgba(28,24,16,.10)}
.v3-page h2,.v3-page h3{margin:0}
.v3-page :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.v3-page .pa-mail-row{border:.5px solid var(--hair);background:var(--paper);border-radius:10px}

/* === V3_CHAT_CSS === */
.v3-main .pa-bp .pa-chat .pa-msg{position:relative;padding-left:54px;gap:0}
.v3-main .pa-bp .pa-chat .pa-msg .pa-msg-avatar{position:absolute;left:0;top:0;width:40px;height:40px;border-radius:12px}
.v3-main .pa-bp .pa-chat .pa-msg.user{padding-left:0;justify-content:flex-end}
.v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-avatar{position:static;order:2;margin-left:10px;width:40px;height:40px;border-radius:12px}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg-body{width:100%;max-width:none;padding:14px 16px;border-radius:13px;border:.5px solid rgba(255,255,255,.9);box-shadow:0 1px 2px rgba(28,24,16,.04),0 10px 24px -22px rgba(28,24,16,.35)}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-body{width:100%!important;max-width:none!important;margin-left:0!important;background:rgba(255,255,255,.72)!important;border:.5px solid rgba(255,255,255,.88)!important;border-radius:13px!important;color:var(--ink)!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-text{color:var(--ink)!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user{padding-left:0!important;justify-content:flex-start!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-avatar{position:absolute!important;left:-54px!important;top:0!important;order:0!important;margin-left:0!important}
.v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-h .who{color:var(--accent)}
.v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-body{box-shadow:0 1px 2px rgba(28,24,16,.04),0 10px 24px -22px rgba(28,24,16,.30)!important}
.v3-main .pa-bp .pa-chat .pa-msg-text{font-size:13.5px;line-height:1.8;white-space:normal}
.v3-main .pa-bp .pa-chat .pa-msg-text p{margin:0 0 8px}
.v3-main .pa-bp .pa-chat .pa-msg-text p:last-child{margin-bottom:0}
.v3-main .pa-bp .pa-chat .pa-msg-text ul{margin:2px 0 8px;padding-left:18px}
.v3-main .pa-bp .pa-chat .pa-msg-text li{margin:1px 0}
.v3-main .pa-bp .pa-chat .pa-msg-text .md-h{font-weight:600;margin:10px 0 2px}
.v3-main .pa-bp .pa-chat .pa-msg-text code{font-family:var(--mono);font-size:12px;background:var(--sunk);padding:1px 5px;border-radius:4px}
.v3-main .pa-bp .pa-msg-h{display:flex;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:.5px solid var(--hair)}
.v3-main .pa-bp .pa-msg-h .who{font-size:11.5px;color:var(--ink-2)}
.v3-main .pa-bp .pa-msg-h .meta{font-size:11px;color:var(--ink-2);font-variant-numeric:tabular-nums}
.v3-main .pa-bp .pa-msg-more{margin-top:8px;font:inherit;font-size:11.5px;color:var(--accent);background:none;border:0;padding:0;cursor:pointer}
.v3-main .pa-bp .pa-msg-more:hover{text-decoration:underline}
.v3-root .v3-main .pa-bp .pa-run{order:9;margin-top:auto;border-radius:13px;background:rgba(255,255,255,.72);border:.5px solid rgba(255,255,255,.9);padding:14px 16px;box-shadow:0 1px 2px rgba(28,24,16,.04),0 10px 24px -22px rgba(28,24,16,.45)}
.v3-main .pa-run-h{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600}
.v3-main .pa-run-h .pulse{width:7px;height:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 4px var(--accent-wash);animation:pa-pulse 1.4s ease-in-out infinite}
.v3-main .pa-run-h .time{margin-left:auto;font-family:var(--mono);font-size:11.5px;font-weight:400;color:var(--ink-2)}
@keyframes pa-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.v3-main .pa-run-bar{display:flex;gap:4px;margin:11px 0 12px}
.v3-main .pa-run-bar i{height:3px;border-radius:2px;flex:1;background:var(--hair)}
.v3-main .pa-run-bar i[data-on="1"]{background:var(--accent)}
.v3-main .pa-run-bar i[data-on="now"]{background:linear-gradient(90deg,var(--accent) 55%,var(--hair) 55%)}
.v3-main .pa-run-now{font-size:12.5px;margin-bottom:6px}
.v3-main .pa-run-step{display:flex;align-items:center;gap:8px;font-size:12px;padding:2px 0;color:var(--ink-2)}
.v3-main .pa-run-step .nm{font-size:12px}
.v3-main .pa-run-step .dt{margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--ink-2)}
.v3-main .pa-run-step.now{color:var(--ink)}
.v3-main .pa-run-step.now .st{color:var(--accent)}
.v3-main .pa-run-step .st{color:var(--green)}
.v3-main .pa-run-f{display:flex;align-items:center;gap:8px;margin-top:12px;padding-top:10px;border-top:.5px solid var(--hair)}
.v3-main .pa-run-f .hint{font-size:11.5px;color:var(--ink-2)}
.v3-main .pa-run-cancel{margin-left:auto;font:inherit;font-size:11.5px;color:var(--ink-2);border:.5px solid var(--hair);background:transparent;border-radius:7px;padding:4px 10px;cursor:pointer}
.v3-main .pa-run-cancel:hover{background:var(--coral-wash);color:var(--coral)}

/* === V3_ALIGN_CSS === */

/* 单一 760px 内容栏：会话、卡片、折叠行、输入条的左右边界一致 */
/* 让右卡自己的滚动条贴在卡片最右侧，而不是 760 内容栏的右边 */
.v3-main .pa-bp .sheet{width:100%!important;max-width:none!important;margin:0!important;padding:0 0 20px!important;min-height:0!important;height:100%!important;overflow-y:auto!important;overflow-x:hidden!important;scrollbar-gutter:stable!important;scrollbar-width:thin;scrollbar-color:rgba(28,24,16,.22) transparent}
.v3-main .pa-bp .sheet::-webkit-scrollbar{width:10px}
.v3-main .pa-bp .sheet::-webkit-scrollbar-track{background:transparent}
.v3-main .pa-bp .sheet::-webkit-scrollbar-thumb{background:rgba(28,24,16,.20);border-radius:6px;border:2px solid transparent;background-clip:content-box}
.v3-main .pa-bp .sheet::-webkit-scrollbar-thumb:hover{background:rgba(28,24,16,.34);background-clip:content-box}
/* 右卡结构：.pa-bp 是 flex 列，.sheet 是唯一滚动区，输入条在 sheet 之外贴底 */
.v3-main .pa-bp{display:flex!important;flex-direction:column!important;height:100%!important;min-height:0!important}
.v3-main .pa-bp .sheet{order:10!important;flex:1 1 auto!important;min-height:0!important;height:auto!important;max-height:none!important;overflow-y:auto!important;padding-bottom:8px!important}
.v3-main .pa-bp .pa-composer{order:20!important;flex:0 0 auto!important;margin:12px auto 0!important;position:static!important;width:760px!important;max-width:calc(100% - 44px)!important}
/* 右卡纵向顺序：折叠行 → 会话 → 卡片 → 输入条（不依赖 DOM 顺序） */
.v3-main .pa-bp .sheet{display:flex!important;flex-direction:column!important}
.v3-main .pa-bp .v3-folds{order:5!important}
.v3-main .pa-bp .pa-chat-wrap{order:10!important;flex:0 0 auto!important}
.v3-main .pa-bp .pa-stage{order:20!important}
.v3-main .pa-bp .pa-composer{order:99!important}
/* 右卡唯一滚动容器是卡片本身；输入条 sticky 贴底，内容可通过底部留白滚到它上面 */
.v3-main{overflow-y:auto!important;overflow-x:hidden!important;min-height:0!important}
.v3-main .pa-bp{display:flex!important;flex-direction:column!important;height:auto!important;min-height:100%!important}
.v3-main .pa-bp .sheet{order:0!important;flex:0 0 auto!important;height:auto!important;max-height:none!important;overflow:visible!important;padding-bottom:24px!important}
.v3-main .pa-bp .pa-chat-wrap{order:1!important;flex:0 0 auto!important;height:auto!important;max-height:none!important;overflow:visible!important}
.v3-main .pa-bp .pa-stage{order:2!important}
.v3-main .pa-bp .pa-composer{order:9!important;position:sticky!important;bottom:0!important;z-index:6!important;margin:16px auto 0!important;padding:12px 0 16px!important;background:var(--chrome)!important;backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;border:0!important;box-shadow:none!important;width:760px!important;max-width:calc(100% - 44px)!important}
/* 输入框不能吸底盖住发送卡：旧皮肤把它设成 sticky/absolute，v3 里必须回到文档流 */
.v3-root .v3-main .pa-bp .pa-composer{position:static!important;bottom:auto!important;left:auto!important;right:auto!important;z-index:auto!important;margin:16px auto 0!important;background:transparent!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
/* 卡片入场动画在部分状态下会把第二张卡停在半透明，直接关掉 */
.v3-main .pa-bp .pa-flow-item{animation:none!important;opacity:1!important;transform:none!important}
.v3-main .pa-bp .pa-stage{margin-bottom:16px!important}
/* 面板高度按 border-box 算：否则 16px 上下内边距会把卡片顶出面板，底部被窗口裁掉 */
.v3-pane{box-sizing:border-box!important}
.v3-root{overflow:hidden}
.v3-main .pa-bp .pa-chat-wrap{width:760px!important;max-width:none!important;margin:0 auto!important;padding:20px 0 12px!important;scrollbar-width:none;-ms-overflow-style:none}
.v3-main .pa-bp .pa-chat-wrap::-webkit-scrollbar{width:0;height:0}
.v3-main .pa-bp .pa-chat{max-width:none!important;width:100%!important;margin:0!important}
/* 对话卡之间留固定间距（卡片化后不再用气泡的 margin） */
.v3-main .pa-bp .pa-chat{display:flex!important;flex-direction:column!important;gap:16px!important}
.v3-main .pa-bp .pa-chat .pa-msg{margin:0!important}
.v3-main .pa-bp .pa-chat .pa-msg{padding-left:0!important}
.v3-main .pa-bp .pa-chat .pa-msg .pa-msg-avatar{left:-54px!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg-body{padding:14px 18px!important}
.v3-main .pa-bp .pa-stage{width:760px!important;max-width:none!important;margin:0 auto!important;padding:0!important;display:flex!important;flex-direction:column!important;gap:16px!important}
.v3-main .pa-bp .pa-stage-side{width:100%!important;padding:0!important;margin:0!important}
/* 阶段区不再自己滚动，统一交给右卡滚动，滚动条才会贴在卡片最右侧 */
.v3-main .pa-bp .pa-stage-side{overflow:visible!important;overflow-y:visible!important;max-height:none!important}
.v3-main .pa-bp .pa-flow{width:100%!important;max-width:none!important;margin:0!important;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important;display:flex!important;flex-direction:column!important;gap:16px!important}
.v3-main .pa-bp .pa-flow-item{width:100%!important;padding:16px 18px!important;margin:0!important;background:rgba(255,255,255,.55)!important;border:.5px solid rgba(255,255,255,.88)!important;border-radius:13px!important;box-shadow:0 1px 2px rgba(28,24,16,.04),0 10px 24px -22px rgba(28,24,16,.35)!important}
.v3-main .pa-bp .pa-flow-item > section,.v3-main .pa-bp .pa-flow-item > div{width:100%!important;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important}

/* 评估卡 / 九点候选：整体字号收一档，避免比对话卡大一圈 */
.v3-main .pa-bp .pa-flow-item{--bp-fs:13px;--bp-fs-2:12px;--bp-xs:10px}
.v3-main .pa-bp .pa-flow-item .pa-assess-line{font-size:14px!important;line-height:1.7!important}
.v3-main .pa-bp .pa-flow-item .pa-assess-verdict{font-size:13px!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-title{font-size:14px!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-label{font-size:12.5px!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-value{font-size:12.5px!important;line-height:1.55!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-free{font-size:11px!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-hints{margin:4px 0 2px}
.v3-main .pa-bp .pa-flow-item .pa-nine-hints-toggle{font:inherit;font-size:11.5px;color:var(--ink-2);background:none;border:0;padding:2px 0;cursor:pointer}
.v3-main .pa-bp .pa-flow-item .pa-nine-hints-toggle:hover{color:var(--accent)}
.v3-main .pa-bp .pa-flow-item .pa-nine-hints .pa-nine-gaps{margin-top:4px}
/* 发送确认卡：v3 里不再叠一层卡，但文字/按钮要清晰 */
.v3-main .pa-bp .pa-flow-item .pa-send{border:0!important;background:transparent!important;border-radius:0!important;overflow:visible!important}
.v3-main .pa-bp .pa-flow-item .pa-send-h{padding:0 0 10px!important;background:none!important;border-bottom:.5px solid var(--hair)!important}
.v3-main .pa-bp .pa-flow-item .pa-send-t{font-size:13.5px!important;font-weight:600!important;color:var(--ink)!important}
.v3-main .pa-bp .pa-flow-item .pa-send-pill{font-size:10.5px!important;padding:2px 8px!important;border:.5px solid var(--hair)!important;border-radius:6px!important;color:var(--ink-2)!important;background:var(--paper)!important;font-family:inherit!important}
.v3-main .pa-bp .pa-flow-item .pa-send-pill.ok{color:var(--green)!important;border-color:rgba(29,154,99,.4)!important;background:var(--green-wash)!important}
.v3-main .pa-bp .pa-flow-item .pa-send-parts{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 12px}
.v3-main .pa-bp .pa-flow-item .pa-send-part{font-size:11px;padding:2px 8px;border-radius:6px;background:var(--sunk);color:var(--ink-2)}
.v3-main .pa-bp .pa-flow-item .pa-send-part.ok{background:var(--green-wash);color:var(--green)}
.v3-main .pa-bp .pa-flow-item .pa-send-row{padding:0!important;grid-template-columns:48px minmax(0,1fr)!important;align-items:center!important}
.v3-main .pa-bp .pa-flow-item .pa-send-k{text-align:left!important;color:var(--ink-2)!important;font-size:11px!important}
.v3-main .pa-bp .pa-flow-item .pa-send-warn{margin:10px 0 0!important;color:var(--coral)!important;font-size:11.5px!important}
.v3-main .pa-bp .pa-flow-item .pa-send-foot{padding:12px 0 0!important;margin-top:12px!important;border-top:.5px solid var(--hair)!important}
.v3-main .pa-bp .pa-flow-item .pa-send-check{font-size:11.5px!important;color:var(--ink-2)!important}
.v3-main .pa-bp .pa-flow-item .pa-send-note{font-size:11.5px!important;color:var(--ink-2)!important;padding:8px 0 0!important}
.v3-main .pa-bp .pa-flow-item .pa-send-empty{padding:14px 16px!important;border:.5px dashed var(--hair)!important;border-radius:10px!important;background:var(--paper)!important;color:var(--ink-2)!important;font-size:12px!important}

.v3-main .pa-bp .pa-flow-item .pa-send-h{flex-wrap:wrap!important}
.v3-main .pa-bp .pa-flow-item .pa-send-send{margin-left:auto!important;flex:0 0 auto}
.v3-main .pa-bp .pa-flow-item .pa-send-questions{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.v3-main .pa-bp .pa-flow-item .pa-send-qtitle{font-size:11.5px;color:var(--ink-2);display:flex;align-items:center;gap:8px}
.v3-main .pa-bp .pa-flow-item .pa-send-qok{font-size:10.5px;color:var(--green);background:var(--green-wash);border-radius:5px;padding:1px 6px}
.v3-main .pa-bp .pa-flow-item .pa-send-q{font-size:12.5px!important}
.v3-main .pa-bp .pa-flow-item .pa-send-drawings{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:10px}
.v3-main .pa-bp .pa-flow-item .pa-send-upload{font-size:12px;color:var(--accent);background:var(--accent-wash);border-radius:8px;padding:5px 12px;cursor:pointer}
.v3-main .pa-bp .pa-flow-item .pa-send-upload:hover{filter:brightness(.97)}
.v3-main .pa-bp .pa-flow-item .pa-send-how{font-size:11px;color:var(--ink-2);line-height:1.7;margin-top:4px}
.v3-main .pa-bp .pa-flow-item .pa-send-extra{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px}
.v3-main .pa-bp .pa-flow-item .pa-send-extra .pa-send-input{flex:1 1 200px;min-width:0}
.v3-main .pa-bp .pa-flow-item .pa-send-note{padding-top:10px!important}.v3-main .pa-bp .pa-flow-item .pa-nine-custom{font-size:12.5px!important}
.v3-main .pa-bp .pa-flow-item .pa-nine-head{gap:7px!important}.v3-main .pa-bp .pa-doc-card{padding:0!important}
.v3-main .pa-bp .v3-folds{width:760px!important;max-width:none!important;margin:0 auto 12px!important;padding:0!important}
.v3-main .pa-bp .pa-composer{width:760px!important;max-width:none!important;margin:0 auto!important;padding:12px 0 16px!important;background:transparent!important;border:0!important}
.v3-main .pa-bp .pa-composer{border-top:0!important}
.v3-main .pa-bp .pa-composer-box{border:1px solid rgba(0,113,227,.28)!important;background:rgba(255,255,255,.94)!important;border-radius:20px!important;padding:14px 14px 10px!important;box-shadow:0 0 0 4px var(--accent-wash),0 2px 6px rgba(28,24,16,.04),0 18px 40px -30px rgba(28,24,16,.32)!important;transition:border-color .15s,box-shadow .15s}
.v3-main .pa-bp .pa-composer-box:focus-within{border-color:var(--accent)!important;box-shadow:0 0 0 4px rgba(0,113,227,.20),0 2px 6px rgba(28,24,16,.05),0 18px 40px -30px rgba(28,24,16,.32)!important}
html[data-theme="dark"] .v3-main .pa-bp .pa-composer-box{background:rgba(40,40,45,.92)!important;border-color:rgba(10,132,255,.38)!important;box-shadow:0 0 0 4px rgba(10,132,255,.18)!important}
.v3-main .pa-bp .pa-composer textarea{width:100%!important;min-height:76px;max-height:220px;resize:none;border:0!important;background:transparent!important;box-shadow:none!important;padding:4px 6px!important;font-size:13.5px!important;line-height:1.7!important;color:var(--ink)!important}
.v3-main .pa-bp .pa-composer textarea:focus{outline:none!important}
.v3-main .pa-bp .pa-composer textarea::placeholder{color:var(--ink-2)}
.v3-main .pa-bp .pa-composer-bar{display:flex;align-items:center;gap:8px;margin-top:6px;padding:0 4px}
.v3-main .pa-bp .pa-composer-hint{font-size:11.5px;color:var(--ink-2)}
.v3-main .pa-bp .pa-composer-send{margin-left:auto;width:34px;height:34px;border-radius:50%;border:0;background:var(--accent);color:#fff;font-size:16px;line-height:1;display:grid;place-items:center;cursor:pointer;transition:filter .12s,opacity .12s}
.v3-main .pa-bp .pa-composer-send:hover:not(:disabled){filter:brightness(1.06)}
.v3-main .pa-bp .pa-composer-send:disabled{background:var(--hair);color:rgba(28,24,16,.35);cursor:default}
.v3-main .pa-bp .pa-composer-send:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

/* === V3_SCROLL_CSS === */

/* 右卡：.sheet 是唯一滚动区，输入条是独立 footer（不在滚动区内，永不遮挡） */
.v3-main .pa-bp{display:flex!important;flex-direction:column!important;height:100%!important;min-height:0!important}
.v3-main .pa-bp .sheet{order:0!important;flex:1 1 auto!important;min-height:0!important;height:auto!important;max-height:none!important;overflow-y:auto!important;overflow-x:hidden!important;padding-bottom:24px!important;scrollbar-width:thin}
/* 滚动条改为 overlay：否则 sheet 内容会因滚动条宽度整体左移，
   和 sheet 之外的输入条错开 5px */
.v3-main .pa-bp .sheet{scrollbar-width:none;-ms-overflow-style:none}
.v3-main .pa-bp .sheet::-webkit-scrollbar{width:0;height:0}
.v3-main .pa-bp .pa-chat-wrap{flex:0 0 auto!important;height:auto!important;max-height:none!important;overflow:visible!important}
/* 统一纵向顺序：折叠行 → 会话 → 卡片 → 输入条 */
.v3-main .pa-bp .v3-folds{order:0!important}
.v3-main .pa-bp .pa-chat-wrap{order:1!important}
.v3-main .pa-bp .pa-stage{order:2!important}
.v3-main .pa-bp .pa-composer{order:9!important;flex:0 0 auto!important;position:static!important;bottom:auto!important;top:auto!important;z-index:auto!important;margin:12px auto 0!important;padding:12px 0 16px!important;background:var(--chrome)!important;border:0!important;box-shadow:none!important;width:760px!important;max-width:calc(100% - 44px)!important}

/* === V3_COLOR_CSS === */
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-body{background:#FBF4EA!important;border:1px solid rgba(176,124,58,.24)!important;box-shadow:0 1px 2px rgba(120,82,20,.05)!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-h .who{color:#A56B22!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-text{color:#3D3227!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.assistant .pa-msg-body{background:#F3F8FE!important;border:1px solid rgba(60,120,200,.22)!important;box-shadow:0 1px 2px rgba(30,70,130,.05)!important}
.v3-root .v3-main .pa-bp .pa-chat .pa-msg.assistant .pa-msg-h .who{color:#2C5F9E!important}
html[data-theme="dark"] .v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-body{background:#2A241B!important;border-color:rgba(192,138,62,.35)!important}
html[data-theme="dark"] .v3-root .v3-main .pa-bp .pa-chat .pa-msg.user .pa-msg-text{color:#EDE6DA!important}
html[data-theme="dark"] .v3-root .v3-main .pa-bp .pa-chat .pa-msg.assistant .pa-msg-body{background:#1B2430!important;border-color:rgba(76,134,214,.35)!important}
.v3-main .pa-bp .pa-flow-item{background:#FFFFFF!important;border:1px solid #E4E1D8!important;box-shadow:0 1px 2px rgba(28,24,16,.03)!important}
html[data-theme="dark"] .v3-main .pa-bp .pa-flow-item{background:#23231F!important;border-color:#34342E!important}
.v3-main .pa-bp .pa-doc-card .pa-doc-card-p{font-family:"SimSun","Songti SC","Noto Serif SC",serif!important;font-size:14px!important;line-height:1.9!important;text-align:justify!important;text-indent:2em!important;color:#1C1B18!important}
.v3-main .pa-bp .pa-doc-card .pa-doc-card-h{font-family:"SimSun","Songti SC","Noto Serif SC",serif!important;font-size:15px!important;font-weight:600!important;text-indent:0!important;margin:14px 0 8px!important}
.v3-main .pa-bp .pa-doc-card .v3-doc .pa-doc-card-p{font-size:14px!important;text-indent:2em!important}
html[data-theme="dark"] .v3-main .pa-bp .pa-doc-card .pa-doc-card-p{color:#E7E2D8!important}
.v3-bulk{max-width:900px;margin:0 auto}
.v3-bulk .pa-doc-name{margin-bottom:2px}
.v3-bulk-note{font-size:12px;color:var(--ink-2);line-height:1.8;margin:6px 0 14px;text-indent:0!important}
.v3-bulk-row{display:flex;gap:10px;align-items:center;margin:10px 0;flex-wrap:wrap}
.v3-bulk-k{font-size:12px;color:var(--ink-2);min-width:56px}
.v3-bulk-errors{margin:6px 0 0;padding:8px 10px;border-radius:8px;background:#FBF1EC;border:.5px solid rgba(196,87,58,.25);font-size:11.5px;color:#8A3B22;line-height:1.7;word-break:break-all}
.v3-bulk-results{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.v3-bulk-hit{border:.5px solid var(--hair);border-radius:10px;padding:10px 12px;background:var(--paper)}
.v3-bulk-hit-h{display:flex;align-items:center;gap:10px}
.v3-bulk-hit-h b{font-family:var(--mono);font-size:12px}
.v3-bulk-hit-t{flex:1;min-width:0;font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.v3-bulk-hit-m{font-size:11px;color:var(--ink-2);margin:4px 0}
.v3-bulk-hit-a{font-size:12px;color:var(--ink-2);line-height:1.7;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
/* 案件台账 · 交底书页：与导出的 Word 同一套排版 */
.v3-main .pa-doc{font-family:"SimSun","Songti SC","Noto Serif SC",serif!important;color:#1C1B18!important}
.v3-main .pa-doc .pa-doc-name{font-size:19px!important;line-height:1.4!important;font-weight:700!important;margin-bottom:6px!important}
.v3-main .pa-doc .pa-doc-p,.v3-main .pa-doc .pa-doc-item{font-size:14px!important;line-height:1.9!important;text-align:justify!important;color:#1C1B18!important}
.v3-main .pa-doc .pa-doc-p{text-indent:2em!important}
.v3-main .pa-doc .pa-doc-item{text-indent:0!important;gap:8px!important}
.v3-main .pa-doc .pa-doc-block{margin-bottom:18px!important}
.v3-main .pa-doc .pa-sec-h{font-family:"SimSun","Songti SC","Noto Serif SC",serif!important;font-size:14px!important;font-weight:600!important;letter-spacing:.01em;color:#1C1B18!important}
.v3-main .pa-doc .pa-doc-sub{font-size:13px!important;color:#4A4741!important}
.v3-main .pa-doc .pa-doc-meta,.v3-main .pa-doc .pa-doc-kicker{font-family:var(--mono)!important;font-size:10.5px!important;letter-spacing:.14em!important}
.v3-main .pa-doc .pa-doc-title{font-family:"SimSun","Songti SC","Noto Serif SC",serif!important;font-size:14px!important;font-weight:600!important;color:#1C1B18!important;letter-spacing:.01em}
.v3-main .pa-doc .pa-doc-num{font-family:ui-monospace,Consolas,"Courier New",monospace!important;font-size:11px!important;color:#6B6862!important;border:1px solid #DDD8CC!important;border-radius:4px!important;padding:0 5px!important;background:transparent!important}
.v3-main .pa-doc .pa-doc-top{margin:6px 0 10px!important}
/* 案件台账有内层滚动却没有滚动条：.pa-main 被固定高度 + overflow:hidden 裁掉，
   让包含交底书的 .pa-main 回到文档流，由外层 .pa-body.v3-page 滚动 */
.v3-main .pa-body.v3-page > .pa-main:has(.pa-doc){height:auto!important;max-height:none!important;min-height:0!important;overflow:visible!important;flex:0 0 auto!important}
@keyframes pa-dance{
  0%{transform:rotate(-14deg) translateY(0) scale(1.02)}
  20%{transform:rotate(12deg) translateY(-5px) scale(1.06)}
  40%{transform:rotate(-10deg) translateY(-2px) scale(1.03)}
  60%{transform:rotate(14deg) translateY(-6px) scale(1.07)}
  80%{transform:rotate(-8deg) translateY(-2px) scale(1.03)}
  100%{transform:rotate(-14deg) translateY(0) scale(1.02)}
}
@keyframes pa-glow{
  0%,100%{box-shadow:0 0 0 0 rgba(76,134,214,0)}
  50%{box-shadow:0 0 0 6px rgba(76,134,214,.22)}
}
.v3-main .pa-bp .pa-chat .pa-msg.thinking .pa-msg-avatar{animation:pa-dance 1.05s ease-in-out infinite,pa-glow 1.5s ease-in-out infinite;transform-origin:50% 85%}
@media (prefers-reduced-motion:reduce){.v3-main .pa-bp .pa-chat .pa-msg.thinking .pa-msg-avatar{animation:none}}
.v3-main .pa-bp .pa-chat .pa-msg-thinking{padding:12px 14px!important}
.v3-main .pa-bp .pa-chat .pa-msg-thinking .pa-run{border:0!important;background:transparent!important;box-shadow:none!important;padding:0!important}
.v3-main .pa-bp .pa-chat .pa-msg-thinking .pa-run-h{padding-bottom:8px!important;border-bottom:.5px solid rgba(60,120,200,.16)!important}
html[data-theme="dark"] .v3-main .pa-doc{color:#E7E2D8!important}
html[data-theme="dark"] .v3-main .pa-doc .pa-doc-p,html[data-theme="dark"] .v3-main .pa-doc .pa-doc-item{color:#E7E2D8!important}


/* === PANEL_CSS === */
      .pa-root {
        --ap-blue: #0071e3; --ap-blue-soft: #e8f2fd; --ap-coral: #e88a5a;
        --ap-ink: var(--dsw-alias-label-primary); --ap-ink-2: var(--dsw-alias-label-secondary);
        height: 100%; min-height: 380px; display: flex; flex-direction: column; overflow: hidden;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; }
      .pa-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; flex-wrap: wrap;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1); }
      .pa-brand { font-weight: 600; font-size: 14.5px; color: var(--dsw-alias-label-primary); }
      .pa-pill { font-size: 10px; padding: 1px 8px; border-radius: 999px; font-weight: 700;
        border: 1px solid color-mix(in srgb, var(--ap-blue) 45%, transparent); color: var(--ap-blue);
        background: color-mix(in srgb, var(--ap-blue) 10%, transparent); }
      .pa-body { flex: 1; display: flex; min-height: 0; }
      .pa-side { width: 320px; flex: 0 0 320px; display: flex; flex-direction: column; min-height: 0;
        border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
      .pa-side-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1); }
      .pa-list { flex: 1; overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; min-height: 0; }
      .pa-card-btn { text-align: left; cursor: pointer; font-family: inherit; font-size: 12px; padding: 8px 9px;
        border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary); transition: all .16s ease; }
      .pa-card-btn:hover { border-color: color-mix(in srgb, var(--ap-blue) 45%, transparent); transform: translateY(-1px); }
      .pa-card-btn.on { border-color: var(--ap-blue); background: color-mix(in srgb, var(--ap-blue) 10%, transparent); }
      .pa-main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
      .pa-toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      .pa-switch { display: flex; gap: 2px; padding: 2px; border-radius: 9px;
        border: 1px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-bg-base) 70%, transparent); }
      .pa-switch button { border: none; background: transparent; cursor: pointer; font-family: inherit; font-size: 12px;
        padding: 4px 13px; border-radius: 7px; color: var(--dsw-alias-label-secondary); }
      .pa-switch button.on { color: #fff; background: linear-gradient(135deg, var(--ap-blue), var(--ap-blue)); }
      .pa-primary { border: none; border-radius: 9px; padding: 7px 15px; font-family: inherit; font-size: 12.5px;
        font-weight: 650; color: #fff; cursor: pointer; background: linear-gradient(135deg, var(--ap-blue), var(--ap-blue));
         }
      .pa-primary:disabled { opacity: .4; cursor: default; box-shadow: none; }
      .pa-ghost { border-radius: 9px; padding: 6px 12px; font-family: inherit; font-size: 12px; cursor: pointer;
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2);
        border: 1px solid var(--dsw-alias-border-l2); }
      .pa-ghost:disabled { opacity: .45; cursor: default; }
      .pa-pane { flex: 1; overflow: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; scroll-padding-bottom: 24px; }
      .pa-sec { border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1); padding: 12px 14px; }
      .pa-sec-h { display: flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 600;
        letter-spacing: .06em; color: var(--dsw-alias-label-secondary); margin-bottom: 8px; }
      .pa-sec-h .bar { width: 3px; height: 12px; border-radius: 2px; background: linear-gradient(180deg, var(--ap-blue), var(--ap-coral)); }
      .pa-sec-h .act { margin-left: auto; font-size: 11px; font-weight: 500; letter-spacing: 0; }
      .pa-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; padding: 2px 8px;
        border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
      .pa-fld { width: 100%; box-sizing: border-box; font-family: inherit; font-size: 12.5px; line-height: 1.7;
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 7px 9px; }
      .pa-fld:focus { border-color: var(--ap-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ap-blue) 14%, transparent); }
      .pa-tabs { display: flex; align-items: center; gap: 3px; padding: 8px 12px; flex-wrap: wrap;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: linear-gradient(180deg, var(--dsw-alias-bg-layer-1), var(--dsw-alias-bg-base)); }
      .pa-tab { border: 1px solid transparent; border-radius: 8px; padding: 5px 11px; font-family: inherit;
        font-size: 12.5px; cursor: pointer; background: transparent; color: var(--dsw-alias-label-secondary); }
      .pa-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
      .pa-tab.on { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2);
        border-color: color-mix(in srgb, var(--ap-blue) 40%, var(--dsw-alias-border-l2)); }
      .pa-banner { border-radius: 12px; padding: 11px 13px; font-size: 12px; line-height: 1.65;
        display: flex; gap: 9px; align-items: flex-start; border: 1px solid; }
      .pa-banner.ok { border-color: color-mix(in srgb, #10b981 40%, transparent);
        background: color-mix(in srgb, #10b981 8%, transparent); }
      .pa-banner.warn { border-color: color-mix(in srgb, #f59e0b 45%, transparent);
        background: color-mix(in srgb, #f59e0b 9%, transparent); }
      .pa-banner.err { border-color: color-mix(in srgb, #ef4444 45%, transparent);
        background: color-mix(in srgb, #ef4444 8%, transparent); }
      .pa-log { display: flex; flex-direction: column; max-height: 460px; overflow: hidden; border-radius: 12px;
        border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
      .pa-log-body { flex: 1; overflow: auto; padding: 10px 12px; font-family: ui-monospace, Consolas, monospace;
        font-size: 11px; line-height: 1.8; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; }
      /* ---- 编排轨迹时间线 ---- */
      .pa-log-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .pa-log-dot { width: 7px; height: 7px; border-radius: 4px; display: inline-block; background: #10b981; }
      .pa-log-dot.run { background: #f59e0b; animation: pa-pulse 1.1s ease-in-out infinite; }
      .pa-log-live { font-size: 9.5px; padding: 1px 7px; border-radius: 999px; color: #f59e0b;
        border: 1px solid color-mix(in srgb, #f59e0b 45%, transparent);
        background: color-mix(in srgb, #f59e0b 12%, transparent); }
      .pa-tl { display: flex; flex-direction: column; gap: 2px; }
      .pa-tl-stage { font-size: 10px; color: var(--dsw-alias-label-secondary); opacity: .8;
        padding: 3px 0 3px 18px; position: relative; }
      .pa-tl-stage::before { content: ''; position: absolute; left: 6px; top: 9px; width: 4px; height: 4px;
        border-radius: 2px; background: currentColor; opacity: .5; }
      .pa-tl-node { display: flex; align-items: flex-start; gap: 9px; padding: 7px 8px; border-radius: 9px;
        position: relative; transition: background .18s ease; }
      .pa-tl-node + .pa-tl-node { margin-top: 1px; }
      .pa-tl-node.run { background: color-mix(in srgb, #f59e0b 6%, transparent); }
      .pa-tl-node.ok:hover, .pa-tl-node.bad:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
      .pa-tl-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 4px; flex: 0 0 8px;
        background: var(--dsw-alias-label-secondary); opacity: .35; }
      .pa-tl-dot.ok { background: #10b981; opacity: 1; }
      .pa-tl-dot.bad { background: #ef4444; opacity: 1; }
      .pa-tl-dot.run { background: #f59e0b; opacity: 1; box-shadow: 0 0 0 0 color-mix(in srgb, #f59e0b 60%, transparent);
        animation: pa-ripple 1.4s ease-out infinite; }
      .pa-tl-title { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary);
        display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
      .pa-tl-name { font-size: 9.5px; font-weight: 400; color: var(--dsw-alias-label-secondary);
        font-family: ui-monospace, Consolas, monospace; opacity: .75; }
      .pa-tl-hint { font-size: 10.5px; font-weight: 400; color: var(--dsw-alias-label-secondary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
      .pa-tl-status { font-size: 9.5px; flex: 0 0 auto; margin-top: 2px; color: var(--dsw-alias-label-secondary); }
      .pa-tl-status.ok { color: #10b981; }
      .pa-tl-status.bad { color: #ef4444; }
      .pa-tl-status.run { color: #f59e0b; }
      .pa-tl-err { font-size: 10.5px; color: #ef4444; margin-top: 2px; line-height: 1.6; }
      .pa-tl-text { font-size: 12px; line-height: 1.75; padding: 6px 8px 6px 17px;
        color: var(--dsw-alias-label-primary); border-left: 2px solid color-mix(in srgb, var(--ap-blue) 35%, transparent);
        margin: 4px 0 4px 0; }
      .pa-tl-error { font-size: 11.5px; color: #ef4444; padding: 6px 8px 6px 17px; }
      /* ---- 能力管线与动效 ---- */
      .pa-caps .pa-cap { font-family: ui-monospace, Consolas, monospace; font-size: 9.5px; letter-spacing: .12em;
        padding: 3px 9px; border-radius: 999px; color: var(--dsw-alias-label-secondary);
        border: 1px solid var(--dsw-alias-border-l2); transition: all .22s ease; }
      .pa-caps .pa-cap.done { color: #10b981; border-color: color-mix(in srgb, #10b981 45%, transparent); }
      .pa-caps .pa-cap.on { color: #fff; border-color: transparent;
        background: linear-gradient(90deg, var(--ap-blue), var(--ap-coral)); animation: pa-breath 1.6s ease-in-out infinite; }
      @keyframes pa-breath {
        0%, 100% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--ap-blue) 16%, transparent); }
        50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--ap-blue) 5%, transparent); }
      }
      .pa-now { display: flex; align-items: center; gap: 8px; padding: 6px 12px 2px; font-size: 11px; }
      .pa-now-label { color: var(--dsw-alias-label-secondary); }
      .pa-now-text { font-weight: 600; color: var(--ap-blue); }
      .pa-now-time { margin-left: auto; font-family: ui-monospace, Consolas, monospace;
        color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .pa-progress { height: 3px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
      .pa-progress-fill { height: 100%; width: 0; border-radius: 2px;
        background: linear-gradient(90deg, var(--ap-blue), var(--ap-coral)); transition: width .45s ease; }
      .pa-progress-fill.run { width: 35%; animation: pa-sweep 1.5s ease-in-out infinite; }
      @keyframes pa-sweep { 0% { transform: translateX(-110%); } 100% { transform: translateX(330%); } }
      .pa-tl { position: relative; }
      .pa-tl::before { content: ''; position: absolute; left: 12px; top: 8px; bottom: 8px; width: 1px;
        background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--ap-blue) 50%, transparent),
          color-mix(in srgb, var(--ap-coral) 45%, transparent), transparent);
        background-size: 100% 220%; animation: pa-flow 3.4s linear infinite; }
      @keyframes pa-flow { 0% { background-position: 0 -120%; } 100% { background-position: 0 120%; } }
      .pa-tl-node { animation: pa-enter .3s ease-out both; }
      @keyframes pa-enter { from { opacity: 0; transform: translateY(6px) scale(.99); } to { opacity: 1; transform: none; } }
      .pa-tl-node.run::after { content: ''; position: absolute; inset: 0; border-radius: 9px; pointer-events: none;
        background: linear-gradient(90deg, transparent, color-mix(in srgb, #f59e0b 16%, transparent), transparent);
        background-size: 220% 100%; animation: pa-shimmer 1.3s linear infinite; }
      @keyframes pa-shimmer { 0% { background-position: 160% 0; } 100% { background-position: -60% 0; } }

      /* ---- 长文排版（对话与落地卡） ---- */
      .pa-md { max-width: 760px; }
      .pa-md p { margin: 0 0 11px; }
      .pa-md p:last-child { margin-bottom: 0; }
      .pa-md h1, .pa-md h2 { font-size: 15px; font-weight: 600; margin: 18px 0 9px; letter-spacing: .01em; }
      .pa-md h3, .pa-md h4 { font-size: 13.5px; font-weight: 700; margin: 14px 0 7px; }
      .pa-md ul, .pa-md ol { margin: 0 0 11px; padding-left: 20px; }
      .pa-md li { margin-bottom: 5px; }
      .pa-md code { font-family: ui-monospace, Consolas, monospace; font-size: 11.5px;
        padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2); }
      .pa-md pre { margin: 0 0 12px; padding: 10px 12px; border-radius: 9px; overflow: auto;
        background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
      .pa-md pre code { padding: 0; background: transparent; }
      .pa-md table { margin: 0 0 12px; border-collapse: collapse; font-size: 12px; }
      .pa-md th, .pa-md td { padding: 5px 10px; border: 1px solid var(--dsw-alias-border-l1); }
      .pa-md th { background: var(--dsw-alias-bg-layer-2); text-align: left; }
      .pa-md blockquote { margin: 0 0 12px; padding: 6px 12px; color: var(--dsw-alias-label-secondary);
        border-left: 2px solid color-mix(in srgb, var(--ap-blue) 40%, transparent); }
      .pa-md hr { border: none; border-top: 1px solid var(--dsw-alias-border-l1); margin: 16px 0; }
      .pa-md strong { font-weight: 700; }
      /* ---- 流水线（HTML 版，清晰不糊） ---- */
      .pa-flow { position: relative; border-radius: 12px; overflow: hidden;
        border: 1px solid var(--dsw-alias-border-l1);
        background: linear-gradient(180deg, color-mix(in srgb, var(--ap-blue) 5%, var(--dsw-alias-bg-layer-1)),
          var(--dsw-alias-bg-layer-1));
        padding: 40px 12px 14px; }
      .pa-flow-track { position: absolute; left: 26px; right: 26px; top: 55px; height: 2px;
        background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--ap-blue) 45%, transparent) 0 8px, transparent 8px 16px);
        background-size: 16px 2px; }
      .pa-flow-track.run { animation: pa-flowmove 1s linear infinite; }
      @keyframes pa-flowmove { to { background-position: 16px 0; } }
      .pa-flow-row { position: relative; display: grid; grid-template-columns: repeat(6, 1fr); align-items: end; }
      .pa-flow-st { display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .pa-flow-dot { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
        font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums;
        color: var(--dsw-alias-label-secondary); border: 1.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-2); transition: all .25s ease; }
      .pa-flow-label { font-size: 10.5px; color: var(--dsw-alias-label-secondary); transition: color .25s ease; }
      .pa-flow-st.done .pa-flow-dot { border-color: #10b981; color: #10b981;
        background: color-mix(in srgb, #10b981 12%, var(--dsw-alias-bg-layer-2)); }
      .pa-flow-st.done .pa-flow-label { color: #10b981; }
      .pa-flow-st.active .pa-flow-dot { border-color: var(--ap-blue); color: #fff;
        background: linear-gradient(135deg, var(--ap-blue), var(--ap-coral));
        box-shadow: 0 0 0 4px color-mix(in srgb, var(--ap-blue) 16%, transparent); }
      .pa-flow-st.active .pa-flow-label { color: var(--ap-blue); font-weight: 700; }
      .pa-flow-agent { position: absolute; top: 6px; transform: translateX(-50%);
        transition: left .7s cubic-bezier(.34, 1.2, .64, 1); pointer-events: none; }
      .pa-flow-agent svg { display: block; overflow: visible; }
      .pa-flow-agent.work .pa-arm-l { animation: pa-armA .55s ease-in-out infinite alternate; }
      .pa-flow-agent.work .pa-arm-r { animation: pa-armB .55s ease-in-out infinite alternate; }
      .pa-flow-agent.work .pa-head { animation: pa-bob .9s ease-in-out infinite; }
      @keyframes pa-armA { from { transform: rotate(-8deg); } to { transform: rotate(20deg); } }
      @keyframes pa-armB { from { transform: rotate(8deg); } to { transform: rotate(-20deg); } }
      @keyframes pa-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.5px); } }

      /* ---- 流水线动画 ---- */
      .pa-line { border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1);
        background: linear-gradient(180deg, color-mix(in srgb, var(--ap-blue) 6%, var(--dsw-alias-bg-layer-1)),
          var(--dsw-alias-bg-layer-1)); padding: 4px 8px 0; overflow: hidden; }
      .pa-line svg { display: block; width: 100%; height: 104px; }
      .pa-belt { stroke: var(--dsw-alias-border-l2); stroke-width: 2; }
      .pa-belt-dash { stroke: color-mix(in srgb, var(--ap-blue) 55%, transparent); stroke-width: 2;
        stroke-dasharray: 8 8; }
      .pa-belt-dash.run { animation: pa-belt 1.1s linear infinite; }
      @keyframes pa-belt { to { stroke-dashoffset: -16; } }
      .pa-st-ring { fill: var(--dsw-alias-bg-layer-2); stroke: var(--dsw-alias-border-l2); stroke-width: 1.5; }
      .pa-st-ico { font-size: 13px; fill: var(--dsw-alias-label-secondary); }
      .pa-st-label { font-size: 10.5px; fill: var(--dsw-alias-label-secondary); }
      .pa-st.active .pa-st-ring { stroke: var(--ap-blue); fill: color-mix(in srgb, var(--ap-blue) 16%, var(--dsw-alias-bg-layer-2)); }
      .pa-st.active .pa-st-ico, .pa-st.active .pa-st-label { fill: var(--ap-blue); font-weight: 700; }
      .pa-st.active .pa-st-ring { animation: pa-st-glow 1.4s ease-in-out infinite; }
      @keyframes pa-st-glow {
        0%, 100% { stroke-opacity: .55; }
        50% { stroke-opacity: 1; }
      }
      .pa-st.done .pa-st-ring { stroke: #10b981; fill: color-mix(in srgb, #10b981 14%, var(--dsw-alias-bg-layer-2)); }
      .pa-st.done .pa-st-ico, .pa-st.done .pa-st-label { fill: #10b981; }
      .pa-pkg { fill: color-mix(in srgb, var(--ap-coral) 65%, transparent); animation: pa-pkg 3.2s linear infinite; }
      @keyframes pa-pkg { from { transform: translateX(20px); } to { transform: translateX(620px); } }
      .pa-agent { transition: transform .7s cubic-bezier(.34, 1.2, .64, 1); }
      .pa-head { fill: var(--ap-blue); }
      .pa-eye { fill: #fff; }
      .pa-body { fill: none; stroke: var(--ap-blue); stroke-width: 2.4; stroke-linecap: round; }
      .pa-arm { fill: none; stroke: var(--ap-blue); stroke-width: 2.2; stroke-linecap: round; transform-origin: 0 42px; }
      .pa-shadow { fill: color-mix(in srgb, var(--ap-blue) 22%, transparent); }
      .pa-agent.work .pa-arm-l { animation: pa-arm .55s ease-in-out infinite alternate; }
      .pa-agent.work .pa-arm-r { animation: pa-arm .55s ease-in-out infinite alternate-reverse; }
      @keyframes pa-arm { from { transform: rotate(-10deg); } to { transform: rotate(16deg); } }
      .pa-agent.work .pa-head { animation: pa-bob .9s ease-in-out infinite; }
      @keyframes pa-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.6px); } }
      .pa-spark { fill: #fbbf24; opacity: 0; }
      .pa-agent.work .pa-spark { animation: pa-spark 1.1s ease-out infinite; }
      @keyframes pa-spark {
        0% { opacity: 0; transform: translateY(0) scale(.6); }
        35% { opacity: .95; }
        100% { opacity: 0; transform: translateY(-9px) scale(1.1); }
      }

      @keyframes pa-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
      @keyframes pa-ripple {
        0% { box-shadow: 0 0 0 0 color-mix(in srgb, #f59e0b 55%, transparent); }
        70% { box-shadow: 0 0 0 7px transparent; }
        100% { box-shadow: 0 0 0 0 transparent; }
      }

      .pa-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 11.5px; }
      .pa-table th { text-align: left; font-weight: 600; color: var(--dsw-alias-label-secondary);
        padding: 6px 8px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
      .pa-table td { padding: 6px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); vertical-align: top; }
      .pa-grid2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: start; }
      @media (max-width: 1080px) { .pa-grid2 { grid-template-columns: 1fr; } }
      .pa-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 1000px) { .pa-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .pa-kpi { border-radius: 14px; padding: 14px; border: 1px solid var(--dsw-alias-border-l1);
        background: linear-gradient(135deg, color-mix(in srgb, var(--ap-blue) 12%, var(--dsw-alias-bg-layer-1)),
          var(--dsw-alias-bg-layer-1) 70%, color-mix(in srgb, var(--ap-coral) 10%, var(--dsw-alias-bg-layer-1))); }
      .pa-kpi .n { font-size: 26px; font-weight: 600; font-family: ui-monospace, Consolas, monospace; color: var(--ap-ink); }
      .pa-kpi .l { font-size: 11.5px; color: var(--dsw-alias-label-secondary); margin-top: 4px; }
      .pa-funnel-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 11.5px; }
      .pa-funnel-row .nm { width: 78px; flex: 0 0 auto; color: var(--dsw-alias-label-secondary); }
      .pa-funnel-bar { flex: 1; height: 8px; border-radius: 4px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
      .pa-funnel-bar > i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, var(--ap-blue), var(--ap-coral)); }
      .pa-doc { border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
        padding: 16px 20px; font-size: 12.5px; line-height: 1.85; }
      .pa-doc h4 { font-size: 13px; margin: 14px 0 6px; color: var(--ap-blue); }
      .pa-doc h4:first-child { margin-top: 0; }
      .pa-doc p { margin: 0 0 8px; }
      .pa-doc li { margin: 0 0 4px 18px; }
      @keyframes pa-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
      .pa-in { animation: pa-in .22s ease-out; }
      .pa-home { flex: 1; overflow: auto; display: flex; justify-content: center; padding: 40px 24px 64px; }
      .pa-home-in { width: 100%; max-width: 860px; display: flex; flex-direction: column; gap: 20px; }

      .pa-home-wide { max-width: 1400px; }
      .pa-cols { display: grid; grid-template-columns: minmax(0, 1fr) 440px; gap: 20px; align-items: start; }
      .pa-col-main { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
      .pa-col-side { display: flex; flex-direction: column; gap: 14px; min-width: 0;
        position: sticky; top: 4px; max-height: calc(100vh - 140px); overflow: auto; padding-right: 2px; }
      @media (max-width: 1180px) {
        .pa-cols { grid-template-columns: 1fr; }
        .pa-col-side { position: static; max-height: none; overflow: visible; }
      }
      .pa-ctx-card { padding: 14px 16px; }
      .pa-case-row { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 6px; }
      .pa-case-chip { flex: 0 0 auto; max-width: 250px; text-align: left; cursor: pointer;
        border-radius: 10px; padding: 8px 11px; display: flex; flex-direction: column; gap: 2px;
        border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary); font-family: inherit; transition: all .18s ease; }
      .pa-case-chip:hover { border-color: color-mix(in srgb, var(--ap-blue) 45%, transparent); transform: translateY(-1px); }
      .pa-case-chip.on { border-color: var(--ap-blue); background: color-mix(in srgb, var(--ap-blue) 10%, transparent);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--ap-blue) 12%, transparent); }
      .pa-case-chip-title { font-size: 12px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pa-case-chip-sub { font-size: 10px; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, Consolas, monospace; }
      .pa-rev { border-top: 1px solid var(--dsw-alias-border-l1); padding: 8px 0 2px; }
      .pa-rev-btn { border-radius: 8px; padding: 3px 11px; font-size: 10.5px; cursor: pointer; font-family: inherit;
        color: var(--dsw-alias-label-secondary); background: transparent;
        border: 1px solid var(--dsw-alias-border-l2); transition: all .15s ease; }
      .pa-rev-btn:hover { color: var(--dsw-alias-label-primary); }
      .pa-rev-btn.on { color: #fff; border-color: transparent; background: linear-gradient(135deg, var(--ap-blue), #22a5ff); }

      .pa-kicker { text-align: center; font-size: 10px; letter-spacing: .3em; color: var(--dsw-alias-label-secondary); }
      .pa-h1 { text-align: center; font-size: 30px; line-height: 1.4; font-weight: 600; letter-spacing: -.01em; }
      .pa-h1 em { font-style: normal; color: var(--ap-blue); }
      .pa-sub { text-align: center; font-size: 12.5px; line-height: 1.95; color: var(--dsw-alias-label-secondary); }
      .pa-ctx { border-radius: 10px; padding: 10px 12px;
        border: 1px solid color-mix(in srgb, var(--ap-blue) 32%, transparent);
        background: color-mix(in srgb, var(--ap-blue) 7%, transparent); }
      .pa-prompt { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden;
        background: var(--dsw-alias-bg-layer-1); transition: border-color .16s ease, box-shadow .16s ease; }
      .pa-prompt:focus-within { border-color: var(--ap-blue);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--ap-blue) 12%, transparent); }
      .pa-prompt textarea { display: block; width: 100%; box-sizing: border-box; border: none;
        resize: vertical; background: transparent; color: var(--dsw-alias-label-primary);
        font-family: inherit; font-size: 13px; line-height: 1.85; padding: 16px; }
      .pa-prompt-foot { display: flex; align-items: center; gap: 10px; padding: 10px 12px;
        border-top: 1px solid var(--dsw-alias-border-l1); }
      .pa-quick { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
      .pa-quick button { border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; cursor: pointer;
        background: var(--dsw-alias-bg-layer-1); padding: 7px 12px; font-family: inherit; font-size: 11.5px;
        color: var(--dsw-alias-label-secondary); transition: all .16s ease; }
      .pa-quick button:hover { border-color: var(--ap-blue); color: var(--ap-blue); transform: translateY(-1px); }
      .pa-caps { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
      .pa-caps span { font-family: ui-monospace, Consolas, monospace; font-size: 9.5px; letter-spacing: .12em;
        color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1);
        padding: 4px 10px; border-radius: 6px; }

/* === BLUEPRINT_CSS === */
.pa-bp{
  /* DSH 排版 token 桥接：字号跟随「内容字号」设置，等宽跟随代码字号 */
  --bp-fs: var(--dsh-content-font-size, 14px);
  --bp-fs-2: var(--dsh-content-font-size-secondary, calc(var(--bp-fs) - 1px));
  --bp-xs: max(10px, calc(var(--bp-fs) - 6px));
  --bp-sm: max(11px, calc(var(--bp-fs) - 3px));
  --bp-lg: calc(var(--bp-fs) + 5px);
  --bp-sans: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  --bp-mono: var(--ds-font-family-code, ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace);
  --paper:#F6F9FB;
  --surface:#FFFFFF;
  --sunk:#EDF3F7;
  --ink:#153A52;
  --ink-2:#547086;
  --ink-3:#5B7284;
  --focus:#0A6ED1;
  --bot-img:url('data:image/webp;base64,UklGRpQSAABXRUJQVlA4WAoAAAAQAAAAvwAAvwAAQUxQSPoHAAAB8EbbtrFJ2rbNtdcRyLJt27ZtV7Js27Zt27adzoyojGTZtuPYe80f4TzXPuryFRETgP9yKapS6RQAVKqbYNK11p8BkIomgl3fJb88uUGkmgUcS6ZE3h+qmWCuv1IkreQ60Cqm2ImJJEu7BEUVK7C/xTaR9yFUMcX6tDYlT0VRxQSz/EgjybQMQhULmP3nNsZygao25+9tSC5a1Wb/pYNFqtocv1W+36venH90sGhVm7fsYPHKt0Rla+1g8ao2918dLFbV5vyjg0Uq34JVba7fO1igqs39R9Wbp6OFK5CISAjatuiwvpjvrw6W1rqii6oaRCpD0CKge2du7WBRdLOoSv5CIWjbMMVM8yy+4mprbrjFTn0HDNhtj733PfjEu4ztv3bLJacefcC+Bx58yOGHH3bQbjtuv9X6K8wzdR0AqErORAOA2TY9/akh4z//8ffIifr3r1qev2D9KQCoZEsBzHfgMz+ws5ZSbFu2jR2lWHY6xpiM7X9087aTAponUTRsdM/PJFMZU7K2nIjNLMVoJCccNhUQMhSADcaSjNFYyykm8p09BJodRf2FxhSNtZ8i+eTc0MwUmONlWqKTKfLTzaBZKbDMByzpaKTtD82IYq1vWNLVZNwdmo2AVX5gpLMppQ2hmQhY8CtGupv46QwSsiDaOIiRDkfeA5UcBJzPki5H7ouQAcXyZTKfzH6aT4J/AU8z0unIG+CfYq2U6LXZb4sgeBfwCKNbjLwS6lzAPL+a+ZX4+VQQ3xSnMNLxxC2hrgl0mCXPIu9AcG7ar2ieJX48BcSzgJWTuWYsl0TwrMD+LOl64o5QzxSXehd5mncPMnp3j2sCGczk3SsQ14pm/wbCc4E2eZc4TCCeNYzxbyh8qx/tXeRAeC4oRv2jI3FkgHimzf69XfgWMtAUfKtr8W8I/rERmvwbLr5hmH/N6txw/0YVvoUm/5qdaxjr3xD4Vj/av8HwXKDN/g0DxLPQ5F+TOjfSv5a6qvd24VvDaP+agm91o/wbVecbhvrXUu8ZgIGM3o1trHrje7kmeMO/UXWuAYO8ixwEzwV4y7+XIY4h4DH/nkXwTHGVf3dDPStwjH9n+qbYjsm7Pig8C1iileaZsXVxBM8EU37qW+K7vSCeIeBBRs8ib4bCdcU6Zp4ZN/ZORAdb9CvZmEaIbyiwGx2LPAQK50UmH2fJq2SfTyfiHRS7MnpV8ggo3JdQ/wajT4nvTSniHwIW+sGSR5Z+XRkBOVT0YzR/LLI3FHkscCJL88YiT0WBTIriJkbzJSWeC5VcQASXkdERK8kjoIJ8imCfnxiTExbJL7eDCnIqAUs8S8bkgEUyXjUHFLlVoP/bpJXRashSjGT56MqAIr8BaOw/lG1jabVgMZHkF7euAGhAlhUI657y7Jes3b/G3tVveiAE5FoUAKZdrv/JzbSJzfjJodvN3wAgBORctAgAlv/QJr70y2EAtAjIuxSq9VjzDxoneiP3R6GASs4UbWf7kpE1aPHPpYCGAIR8KaY/5KHzFrmTJWsy8uXJTx434sAGhFwptvqA5B801qjFsSQ5cBFongrsRZYxsqZjSiU/WxSaI8UApkTSaimRZMl350DIj2LLMhl9jBwyWZDcBCzxIxO9LHk1NDMikzcz0s+SW0CzIip3M9LRxE9nlJATxSEs6Wrk9dCMBCz0QzJfLNkaCNmQgOcZ6WziwCJILhRbMdLdxB2hmRCZbAyTQ9bcKJIHxcFMdDhxV2gWROrGmkvRRjeK5EDRm4kuJ/aGZkBksnFeRXsNIv4pdmCiz2Z/Lgb1L+Bxi04x8rwMBCz6h5lXxo+ngHhX4EhGup24KdQ70dc8K3mFewGL/EXzK3FEAfFN0ZuJfht/mgvBt4BbGB2jcRuoawIZyuRZ5Dnu1bV4dz+Cc43vevcmIL41jPctcWy9d/Vju2AeWBdG13lXtHTB3WivQOCayOsWO2HpdQfSA8k6w5NRuAZFH5YdtfL+zZlqzMgVn2TZQUo/zorgm0h4jq3Wxkr+NPvaDpRzzfE1W61NKnkIFM4HmW0MGcsyksOXwzKRVmufTY1lW8gUo5EnI4h3CJj1jr9I8uPjJoFM822tRb6OgClO+YgkR/ZFQAYDsOgBF5+z/TSABjxnsbZKnosiAFNtuOeAFQoEZFEC2lVBgV1ZY8a1oRBFu4pchqIoVAAIpv7cUi1Fa24QASCqqoIMK85grCn2hyLrIrP8SKudxKb6gMwrepepZsy+X1I0cxKw2Z9mtfP5igiZCziPNNasMR0EzZkEuYGJtWzGXREypjiQpdUUU/p5AQnZCpj1u5RY4yVvQ74K7M3IHoydTT1g9ts8CLlSXGdlT0yskbtCcxXwJGMP/PnCC6+88vxTTz315NP3D6R1X2kno8jXgz1g/GEqdLI3y544MV+KC63sgbhEKEK79XpwTyRuDs3XxozdZz/PioB2C+xj3ZesuUEkVyL6Blu7q+SbImhfsSJL66bUyh2hyHbAIp8zlTGmLsZYluTm0A4QwgO0WMYYU6djLCN5FQIyHjD/0+zmr/ohoGORya74k9375WEQyRkCsOLxdzw/vGXcu++/99577707YfzYES89eOW+MyOgiwvtdv49Tzw3sGXs2Anvf/TRBxNahr3x+LV7zQhB5oOgXa1vbGhsbKivKwLaVXReAjoMoa5xskl71QnaVeQ/FCroogQtBF0ORRGCCDorQQtBZZTOooelY/y/iFZQOCB0CgAAMDoAnQEqwADAAD5hLpNGJCKhoSjzOuiADAlnbt1elVwuOudP4h/S98wH7Ab4d/ueoO59D2J/3Q/bT2i82C/tn4idyPuL+42gpRqsAK4L3nGud2bid47f8x4pEy/+wf8/1Qs8L05/5PcF/mf9e/5frVexn9zPZE/Wk3e2yFb3pVopr1biR9RL1ntsbC8Fzpo+MMr2tNZZ7FYkdyGdq8IA2nl01G9p5+R3rNPfy0AwAp0JRpvFo/ECrkOODra7oVCgPK5JypJdVPJ7PN2Nge2dryezRY6LPWHRm73x1iqvO4zMtOoJCsHLHiRHtgOXjnxpz72pqkfPKvDpyK5nrIAxr66dSIsnDXBxIBEA1EqouZpdhna8z5qgkvoNHIRScx+XoW3z1g2T45mouXhusfhSPMX56NmAY9avL+znGRx2nRuVLo0VzgZZBUOIBsQfoxlrrV2UO09O+6JL6iYoNclklce2Xk0Oy+rTL7PRfA89dnaH8DKDwZXO3F8lrWjTnWGL5FY+cnHv0/YpZKjmHUDsp/OUsTecik0kGzt4Yn4XdPRBtA4QkP0QtVwE8neKE9xF2CuJafk0983PXV8GPF6n7HahHgX3fcGNTDEfHVENVF0PYQcZGRkY92NgAP79NmgnvO/ZQ6pJxVPv3fWgc0fhlPjjjmi/r9pGn/zVCGmY8D//Bl6KMk8fxNlN5Qhv96qMX2nYLndyQMdD1fH1DoiPYgeXLfpdTpBFXK/7sRTvVDQkx1EtgAq0iUpNtmr0/uXMIvYrWmZJPpxaii3H2JuwOL6K39q+HSUdttk6AcmxvIIMVeixkj63bbAcoSfxpP7r+BhL5DGL4q/7zyuVP+uMgALz/o3CJflhA01Le0US//oBTiDKzdP7i0U5y6rfIl7BJ473sznh/kdJS/JdCMSR8ItfbogQeECeg4dgPmQNwQAF9v/51UZu70bza6xSzpaTJShOCbpQzxe3PYVhLiqw5cjp3IRiqTNwD/XCTIaJrXdg+/1Nn0Bl3hzw5tkgq2GVLm6XJi7pVcCG/yzFSKhP/HY4qNIhJ5O8PVcQX8WVzmOI4PP+z6sayRTZuCtru9h3+BY/9DuBUyv7kO4R3Vta9SkeDGkYgR29OYzMmz34IfkwX2YgllU79e+Hmn6KOVrBfitG5+1Av/kLSg92xix7l+NOh/mmW7bohYNogEMTEmpThLaBc5S89ffPTps0IRkXEK+36nYHcWzQxnLyCr/T/Ui/lmSLiP7ffb2bb1xbnhWrtJHeX2/bBz4QMTzD7nR5Ctx+zifCNavsj2V7tcepbpYQBLrgNmFwu8wtLKimjjOTCPOQ8icoZCcxRZ2MxJBBhc4uP+SosKwF611rkX/aPwhADUoYv3Ptg8I8WnJN3novmq/U6y4MATECtvwngV/7/3f/L2PNj2oYrI8bbLER5hnuY83PgjabqzsGk3R/64+5qvqZ6rcB9TqKuz8m65ikurIS8NiSxGVbX91dnQ4kvcsjXlmUvrbbLhWMI7T+mnT+EvxLnA7D6+W0Q4QUgvP+9L3PD3K4lifMzzl81u0WQ2+SzsHlbjiaMsvnv32HcKV/1vORHxEKT4OuRZLbkQRl5eej8x+77ahENtIgKwivNaIjuhbCVQ9Rw47aMRf+lXUZnp8RgAtfb2bphv/jEgad+sD8zhmwS+qAJn/AbBN/whUyBYwH6TEAGk30R0ycu5w7vErrx5vEQnTTPaovpzMR6srbsmet5OL9eQYdupZIk4ATkDjY5zU1N2hr3S4D3EItunqSwJmk5y+g/zyNFLrp8/kVD11kjb0vXbJdOqoupHvJ+gpXzqzdeU/ErUOW2V/4vqglXMu9EesOj3U73ScL7JxaoZS/9iN8WQ0zY6rBtkTqQfoWCgBNHx6MtO9QlWhJD0kbECuDnLI5rup9OjKQsOai1ZC11zfZXLYLrO+prTrD7h0wgDGvkDvI16YifnccSNhMzVPpShAwmFelqY/5XDBq+uqGOYVgrLwFiMC4S6L5xosN0WNPlFOYyayQDjVFGuyey3ByV7/Y7Mr3mdnjtq1wXzCRglwbZXv653AN3Tk5ki5PyQjmtuJWfTBwtAE3bkOaAInTb1qy+mk3LBy+zpc9RMa88HrZG2KZjY7ar/qMol+k1AhPfTLFBx8xPQih/GmhHl//crZXsp7bpHgpvq6TiJIiRcy7sD2lxp88evGRUfkLDxDBBMzzKSe4ed3hf7hj//3RL/+57f//uZ1FmH02SV6tP9+k5B1BmgWJcB3jT/hQx5YiEPy3v+nZK3UPiusBpn3MFg/tfo9e/w/bmjXo91bJuxmvSXIAk8ldzY8eWBQ14+/1Rqbv09HCJul8b1S8+hHtR9KsLQgKVhXiBni7aarXae99uMgpDXN6GnPcujzSjmxr++TqLIi3/0tijRMr9nz3QEIEB7qlCmQ82ZiscElWH6G9jxWgBxmV//3SVtN/YV9JPGcMayR8VfVLqSj6zQe3s3QhoA4GWOWGtctdVgaR04PV3tAAA6Zifpeb4B7/6m19Wr/+boca2Cx1pF7QZoynYAuyyPf6vwuwvBZ0RPNuxdfdOz9U2znMPkXtcVCMG38Cwz4XPbdAELxCANCpjjfqtJgLIMB7vBEwqCUn8MNe5u+m8tt5E5i4um8llwyXq4hlrX1LnzHZl6Dn34NCItbpPnlPL/EffAxNEqO+IPtcpcIzp7nyaOdN2NmAdyzEWkqVO8OZMKa6PiMdKWSGk7qGPGg/PSZLE5BFuDmTr/6ubeX+9/z/Lei/CcfvUDdne35n0nenbDEvL6c7afMZfwup5AwjX1At47qdOGtKGgeDqUUI0q/oPykRCW3LMdM8rUi3gulRCAWVGSpE2Sa8xgAGFsbtzhyI6YJBAPFb2KMh6KIpNzFnL4SeSbDni0mxFWMmrSsFsxplTwm3u8e6/mn+1ErPTVvK8oVa6u3NVHv8/3Q911wGPY38Ac5+fdJMWgBZmDRRd4Os3mUXtXoUi4SbUWyr8WowNIQPs8QXwgwy5bpNPUU0U4Oos+fLc4jQAS8vZMY2Z0nYMfPQyeEzUJWKfYDiTeQP6VqAhos07j4SbI4as4h9du8qjfLnT9JYcWaKP9eKD2eUTc7D11pcEMtl2M55YElY3MM07+6SUw7qQxZloMab5pN2KtQUgVVdbqhP2EnaOVBdGj40lc1Jb3V1id286VsTGzcwm4d3FysKPGTS0UqhubfX0S8r9hfYEs7/Y2nMPdvt/vDj+LXPu8PmflhO6/RRitJPF4Sx9wAArFatV1AyIBUL37Uzy4RG5J/ALb5D73njsQ4LOvb/u1VYe+AqyJzN2etL4GOymVu7qB9BHqHXsmCur/NXAGAo8soKrzMaM5NJviHWESn1THZpvENqgoLnCm60k8QPWLo8I9xd2g9ZVN+pK4FaJ/QHDI70Unvs9Wmdqnbmqno+jKzK1XNzpuf+438HxX/N+Wn1AzqqxOR24BunCp9dEgD9GGtku7Q2JksNX4HRR7h6/++3SN9ib4OoclnznEN6cHN2scsIiqVl/e4FNy4rCztWyao/BK3/EbjAAAAAAAAA');
  --rule:#D8E2E9;
  --rule-hard:#153A52;
  --red:#C8453A;
  --red-wash:#FCEDEA;
  --amber:#8A5C00;
  --amber-wash:#FCF4DF;
  --green:#2F7D5B;
  --shadow:#8898A6;
  --mono:ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
  --ease:cubic-bezier(.16,1,.3,1);
}
.pa-bp *{box-sizing:border-box;margin:0;padding:0}
.pa-bp{
  font-family:var(--sans);color:var(--ink);font-size: var(--bp-fs);line-height:1.6;
  background-color:var(--paper);
  min-height:100vh;-webkit-font-smoothing:antialiased;
}
.pa-bp button,.pa-bp textarea,.pa-bp select{font:inherit;color:inherit}
.pa-bp button{cursor:pointer}
.pa-bp :focus-visible{outline:2px solid var(--focus);outline-offset:2px;z-index:1}
.pa-bp .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
.pa-bp .mono{font-family:var(--mono)}
.pa-bp .sheet{max-width:1320px;margin:0 auto;padding:0 clamp(16px,3vw,44px) 104px;scroll-padding-block:16px 104px}
.pa-bp .topbar{
  display:flex;align-items:center;gap:22px;height:56px;
  border-bottom:1px solid var(--rule);margin-bottom:0;
}
.pa-bp .mark{display:flex;align-items:center;gap:10px}
.pa-bp .mark-box{
  width:22px;height:22px;border:2px solid var(--rule-hard);
  display:grid;place-items:center;font-family:var(--mono);
  font-size: var(--bp-sm);font-weight:700;line-height:1;
}
.pa-bp .mark-name{font-size: var(--bp-fs);font-weight:600;letter-spacing:.5px}
.pa-bp .doc-no{display:none}
.pa-bp .pa-bp-badge{font-family:var(--mono);font-size:var(--bp-xs);font-weight:600;color:#0071E3;background:#E8F2FD;border-radius:6px;padding:2px 8px}
.pa-bp .top-right{margin-left:auto;display:flex;align-items:center;gap:18px}
.pa-bp .live{font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:1px;color:var(--green);display:flex;align-items:center;gap:7px}
.pa-bp .live::before{content:"";width:7px;height:7px;background:var(--green)}
.pa-bp .figure{position:relative;border:1px solid var(--rule);background:var(--surface);border-radius:14px;overflow:hidden}
.pa-bp .figure::before,.pa-bp .figure::after{content:"";position:absolute;width:11px;height:11px;pointer-events:none;z-index:2}
.pa-bp .figure::before{display:none}
.pa-bp .figure::after{display:none}
.pa-bp .fig-label{
  font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:1.2px;
  color:var(--red);text-transform:uppercase;
  display:flex;align-items:center;gap:10px;margin:0 0 12px;
}
.pa-bp .fig-label::after{content:"";flex:1;height:1px;background:var(--rule)}
.pa-bp .hero{padding:clamp(48px,6.5vw,86px) 0 clamp(38px,5vw,64px);position:relative;text-align:center}
.pa-bp .hero-grid{position:relative}
.pa-bp .callout{position:absolute;left:0;top:10px;display:flex;flex-direction:column;align-items:center}
.pa-bp .callout-no{
  width:30px;height:30px;border:1.5px solid var(--rule-hard);border-radius:50%;
  display:grid;place-items:center;font-family:var(--mono);font-size: var(--bp-sm);background:var(--surface);
}
.pa-bp .callout-stem{width:1px;height:52px;background:var(--rule-hard)}
.pa-bp .callout-dot{width:5px;height:5px;border-radius:50%;background:var(--red)}
.pa-bp .hero h1{
  font-size:clamp(28px,4.6vw,64px);line-height:1.18;letter-spacing:-1.8px;
  font-weight:600;white-space:nowrap;display:inline-block;
}
.pa-bp .hero h1 em{font-style:normal;color:var(--red);position:relative}
.pa-bp .hero h1 em::after{content:"";position:absolute;left:0;right:0;bottom:-6px;height:5px;background:var(--red)}
.pa-bp .hero .lead{margin:26px auto 0;font-size: var(--bp-fs);color:var(--ink-2);max-width:560px;line-height:1.75}
.pa-bp .hero .lead b{font-weight:600;color:var(--ink)}
.pa-bp .coord{position:absolute;right:0;top:6px;font-family:var(--mono);font-size: var(--bp-xs);color:var(--ink-3);text-align:right;line-height:1.9;white-space:nowrap}
.pa-bp .cross{width:26px;height:26px;position:relative;margin:0 0 14px auto}
.pa-bp .cross::before,.pa-bp .cross::after{content:"";position:absolute;background:var(--ink-3)}
.pa-bp .cross::before{left:50%;top:0;bottom:0;width:1px}
.pa-bp .cross::after{top:50%;left:0;right:0;height:1px}
.pa-bp .pipeline-wrap{margin-bottom:26px}
.pa-bp .pipeline{display:grid;grid-template-columns:repeat(6,1fr);padding:20px 18px 18px}
.pa-bp .step{
  position:relative;background:none;border:none;padding:0 6px;
  display:flex;flex-direction:column;align-items:center;gap:9px;color:var(--ink-3);
}
.pa-bp .step:not(:last-child)::after{
  content:"";position:absolute;top:13px;left:calc(50% + 17px);right:calc(-50% + 17px);
  height:1px;background:repeating-linear-gradient(90deg,var(--rule) 0 5px,transparent 5px 9px);
}
.pa-bp .step-num{font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:.5px}
.pa-bp .step-dot{
  width:26px;height:26px;border:1.5px solid var(--rule);border-radius:50%;
  display:grid;place-items:center;font-family:var(--mono);font-size: var(--bp-sm);
  background:var(--surface);z-index:1;
}
.pa-bp .step-name{font-size: var(--bp-sm);letter-spacing:1px}
.pa-bp .step[data-state="done"] .step-dot{border-color:var(--ink-2);background:var(--ink-2);color:var(--surface)}
.pa-bp .step[data-state="done"] .step-name{color:var(--ink-2)}
.pa-bp .step[data-state="current"] .step-dot{width:30px;height:30px;background:var(--red);border-color:var(--red);color:#fff;font-weight:700}
.pa-bp .step[data-state="current"] .step-name{color:var(--red);font-weight:600}
.pa-bp .step[data-state="current"] .step-num{color:var(--red)}
.pa-bp .workbench{display:grid;grid-template-columns:minmax(0,.82fr) minmax(0,1.18fr);gap:22px;align-items:start}
.pa-bp .panel{padding:22px 22px 24px}
.pa-bp .panel-kicker{font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:1.4px;color:var(--red);margin-bottom:6px}
.pa-bp .panel h2{font-size: var(--bp-lg);font-weight:600;letter-spacing:-.4px;margin-bottom:4px}
.pa-bp .panel-sub{font-size: var(--bp-sm);color:var(--ink-2);margin-bottom:20px}
.pa-bp .console{
  background:var(--surface);border:1px solid var(--rule);border-radius:16px;
  position:sticky;top:18px;align-self:start;max-height:calc(100vh - 132px);overflow:auto;scroll-padding:18px;
  box-shadow:0 1px 3px rgba(0,0,0,.04);
}
.pa-bp .console .panel-kicker{color:var(--ink)}
.pa-bp .stat-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:16px}
.pa-bp .stat{border:1px solid var(--rule);background:var(--surface);padding:9px 5px 8px;text-align:center}
.pa-bp .stat-num{font-family:var(--mono);font-size: var(--bp-lg);font-weight:700;color:var(--ink);line-height:1.2}
.pa-bp .stat-num.alert{color:var(--red)}
.pa-bp .stat-label{font-family:var(--sans);font-size: var(--bp-xs);color:var(--ink-3);margin-top:3px}
.pa-bp .console-note{
  font-family:var(--mono);font-size: var(--bp-xs);color:var(--ink-3);letter-spacing:.5px;
  margin-top:12px;padding-top:10px;border-top:1px dashed var(--rule);
}
.pa-bp .case-box{border:1px solid var(--rule);border-radius:14px;padding:22px;background:var(--sunk)}
.pa-bp .case-row{display:flex;justify-content:space-between;gap:10px;align-items:center}
.pa-bp .case-no{font-family:var(--mono);font-size: var(--bp-sm);color:var(--focus);letter-spacing:.5px}
.pa-bp .case-select{
  border:1px solid var(--rule);background:var(--surface);
  font-family:var(--mono);font-size: var(--bp-sm);padding:6px 9px;color:var(--ink-2);max-width:150px;
}
.pa-bp .case-name{font-size: calc(var(--bp-fs) + 4px);font-weight:600;margin-top:14px;line-height:1.5}
.pa-bp .field-cap{
  font-family:var(--mono);font-size: var(--bp-sm);letter-spacing:1px;color:var(--ink-2);
  display:flex;align-items:center;gap:8px;margin:30px 0 12px;
}
.pa-bp .field-cap::after{content:"";flex:1;height:1px;background:var(--rule)}
.pa-bp textarea{
  width:100%;min-height:290px;resize:vertical;background:var(--surface);
  border:1px solid var(--rule);padding:20px 22px;font-size: calc(var(--bp-fs) + 1px);line-height:1.85;
}
.pa-bp textarea:focus{border-color:var(--focus);box-shadow:inset 0 0 0 1px var(--focus)}
.pa-bp .chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.pa-bp .chip{
  border:1px solid var(--rule);background:transparent;color:var(--ink-2);
  padding:6px 11px;font-size: var(--bp-sm);
}
.pa-bp .chip:hover{border-color:var(--red);color:var(--red);background:var(--red-wash)}
.pa-bp .input-foot{
  display:flex;justify-content:space-between;align-items:flex-end;gap:14px;
  margin-top:22px;padding-top:18px;border-top:1px solid var(--rule);
}
.pa-bp .mini{font-family:var(--mono);font-size: var(--bp-xs);color:var(--ink-3);line-height:1.8}
.pa-bp .btn-wrap{
  display:inline-flex;
  transition:transform 200ms var(--ease),box-shadow 200ms var(--ease);
}
.pa-bp .btn-solid{
  display:inline-flex;align-items:center;gap:10px;position:relative;
  border:none;background:var(--focus);color:#fff;border-radius:9px;
  padding:12px 24px;font-size: var(--bp-sm);font-weight:600;white-space:nowrap;
  box-shadow:0 2px 8px rgba(0,113,227,.18);
  transition:transform 200ms var(--ease),background 200ms var(--ease);
}
.pa-bp .btn-solid::before{
  content:"";width:0;height:0;flex:0 0 auto;
  border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:8px solid #fff;
}
.pa-bp .btn-solid::after{display:none}
.pa-bp .btn-wrap:hover{box-shadow:0 4px 12px rgba(0,113,227,.24);transform:translateY(-1px)}
.pa-bp .btn-wrap:hover .btn-solid{background:#0077ED}
.pa-bp .btn-wrap:active{filter:drop-shadow(0 0 0 var(--shadow));transform:translate(5px,5px)}
.pa-bp .btn-wrap:has(.btn-solid:focus-visible){filter:drop-shadow(6px 6px 0 var(--shadow))}
.pa-bp .btn-solid:focus-visible{background:#A9352C;outline:2px solid var(--focus);outline-offset:2px}
.pa-bp .review-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding-bottom:16px;border-bottom:1px solid var(--rule)}
.pa-bp .count{font-family:var(--mono);font-size: var(--bp-sm);text-align:right;color:var(--ink-2);white-space:nowrap}
.pa-bp .count b{font-size: calc(var(--bp-fs) + 5px);color:var(--red);font-weight:700}
.pa-bp .count span{color:var(--ink-3)}
.pa-bp .card{
  border:1px solid var(--rule);border-radius:14px;background:var(--surface);
  padding:16px 18px;margin-top:14px;position:relative;
  box-shadow:0 1px 3px rgba(0,0,0,.04);
  transition:opacity 260ms var(--ease);
  animation: bp-rise 420ms var(--ease) both;
}
.pa-bp .card.lvl-high{border-left:3px solid var(--red)}
.pa-bp .card.lvl-mid{border-left:3px solid var(--amber)}
.pa-bp .card[data-state="done"]{opacity:.5}
@keyframes bp-rise{from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}
.pa-bp .card-id{font-family:var(--mono);font-size: var(--bp-xs);color:var(--ink-3);letter-spacing:1px}
.pa-bp .card-head{display:flex;align-items:flex-start;gap:11px;margin-top:5px}
.pa-bp .prio{
  font-family:var(--mono);font-size: var(--bp-sm);font-weight:700;line-height:1;
  padding:4px 7px;border:1.5px solid;white-space:nowrap;
}
.pa-bp .prio.high{color:var(--red);border-color:var(--red);background:var(--red-wash)}
.pa-bp .prio.mid{color:var(--amber);border-color:var(--amber);background:var(--amber-wash)}
.pa-bp .prio.done{color:var(--green);border-color:var(--green);background:#E7F3EC}
.pa-bp .card-title{font-size: var(--bp-fs);font-weight:500;line-height:1.6;flex:1}
.pa-bp .card-src{font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:.5px;color:var(--ink-3);margin-top:8px}
.pa-bp .toggle{
  font-family:var(--mono);font-size: var(--bp-xs);color:var(--red);letter-spacing:.5px;
  background:none;border:none;border-bottom:1px dashed var(--red);padding:2px 0;white-space:nowrap;
}
.pa-bp .detail{
  display:none;margin-top:12px;padding:12px 14px;
  border:1px dashed var(--rule);background:var(--sunk);
  font-size: var(--bp-sm);color:var(--ink-2);line-height:1.75;
}
.pa-bp .card[data-open="true"] .detail{display:block}
.pa-bp .actions{display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap}
.pa-bp .act{
  border:1.5px solid var(--rule);background:transparent;color:var(--ink-2);
  padding:5px 13px;font-size: var(--bp-sm);
}
.pa-bp .act.primary{border-color:var(--rule-hard);color:var(--rule-hard);font-weight:600}
.pa-bp .act:hover{border-color:var(--red);color:var(--red)}
.pa-bp .edit-box{display:none;margin-top:12px}
.pa-bp .card[data-editing="true"] .edit-box{display:block}
.pa-bp .edit-box textarea{min-height:66px;font-size: var(--bp-sm)}
.pa-bp .edit-row{display:flex;gap:8px;margin-top:8px}
.pa-bp .decided-note{font-family:var(--mono);font-size: var(--bp-xs);color:var(--ink-2)}
.pa-bp .stamp{
  position:absolute;right:18px;top:38px;
  border:2px solid var(--green);color:var(--green);
  font-family:var(--mono);font-size: var(--bp-sm);font-weight:700;letter-spacing:2px;
  padding:4px 10px;transform:rotate(-9deg);opacity:.72;pointer-events:none;
}
.pa-bp .note-row{display:flex;gap:16px;padding:15px 0;border-bottom:1px solid var(--rule)}
.pa-bp .note-row:last-child{border-bottom:none}
.pa-bp .note-key{font-family:var(--mono);font-size: var(--bp-xs);letter-spacing:1px;color:var(--red);flex:0 0 92px;padding-top:3px}
.pa-bp .note-body{font-size: var(--bp-sm);color:var(--ink-2);line-height:1.75}
.pa-bp .note-body b{font-weight:600;color:var(--ink)}
.pa-bp .legend{
  font-family:var(--mono);font-size: var(--bp-xs);line-height:1.9;letter-spacing:.3px;
  color:var(--ink-3);margin-top:22px;padding-top:16px;border-top:1px solid var(--rule);
}
.pa-bp .empty{text-align:center;padding:56px 20px}
.pa-bp .empty-mark{
  width:44px;height:44px;border:2px solid var(--green);margin:0 auto 16px;
  display:grid;place-items:center;color:var(--green);font-family:var(--mono);font-size: var(--bp-lg);
}
.pa-bp .empty strong{font-size: calc(var(--bp-fs) + 1px);display:block;margin-bottom:5px;color:var(--ink)}
.pa-bp .empty span{font-size: var(--bp-sm);color:var(--ink-2)}
.pa-bp .toast{
  position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(14px);
  background:var(--rule-hard);color:var(--surface);font-family:var(--mono);font-size: var(--bp-sm);
  letter-spacing:.5px;padding:10px 18px;opacity:0;pointer-events:none;
  transition:opacity 240ms var(--ease),transform 240ms var(--ease);
}
.pa-bp .toast.show{opacity:1;transform:translateX(-50%) translateY(0)}



@media(max-width:960px){.pa-bp .workbench{grid-template-columns:1fr}
.pa-bp .hero h1{white-space:normal;max-width:100%;overflow-wrap:anywhere;font-size:clamp(calc(var(--bp-fs) * 1.6),4vw,calc(var(--bp-fs) * 2.1))}
.pa-bp .callout{display:none}
.pa-bp .coord{display:none}
.pa-bp .pipeline{grid-template-columns:repeat(3,1fr);row-gap:22px}
.pa-bp .step:nth-child(3)::after{display:none}}


@media(prefers-reduced-motion:reduce){.pa-bp *,.pa-root *{animation:none!important;transition:none!important}}

/* ============ 适配层：既有组件 → 图纸语言 ============ */
.pa-bp { background: var(--paper); color: var(--ink); font-family: var(--sans); }
.pa-bp .pa-home, .pa-bp .pa-home-wide { background: transparent; }
.pa-bp .pa-sec {
  position: relative; background: var(--surface); border: 1px solid var(--rule);
  padding: 16px 18px; margin-bottom: 18px; border-radius: 0;
}
.pa-bp .pa-sec-h {
  display: flex; align-items: baseline; gap: 9px;
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.2px; text-transform: uppercase;
  color: var(--ink-2); margin: 0 0 12px; padding-bottom: 10px; border-bottom: 1px solid var(--rule);
}
.pa-bp .pa-sec-h .bar { width: 6px; height: 6px; background: var(--red); display: inline-block; }
.pa-bp .pa-sec-h .act { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); text-transform: none; }

/* 输入区（沿用 pa-prompt 结构） */
.pa-bp .pa-prompt { border: 1.5px solid var(--rule-hard); background: var(--sunk); padding: 16px 18px; }
.pa-bp .pa-prompt textarea {
  width: 100%; border: 0; background: transparent; resize: vertical; min-height: 120px;
  color: var(--ink); font: inherit; font-size: var(--bp-fs); line-height: 1.75;
}
/* 进入卡片填写阶段后输入框变灰：一眼看出这里不能再输入 */
.pa-bp .pa-prompt textarea:disabled {
  opacity: .5; cursor: not-allowed; color: var(--ink-3);
  background: color-mix(in srgb, var(--ink) 4%, transparent);
}
.pa-bp .pa-prompt-foot { display: flex; align-items: flex-end; gap: 14px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--rule); }
.pa-bp .pa-prompt-foot span { font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .5px; color: var(--ink-3); }

/* 按钮 */
.pa-bp .pa-primary {
  background: var(--focus); color: #fff; border: 0; border-radius: 9px;
  font-family: var(--sans); font-size: var(--bp-sm); font-weight: 600;
  padding: 12px 24px; transition: background 200ms var(--ease), transform 200ms var(--ease);
}
.pa-bp .pa-primary:hover:not(:disabled) { background: #0077ED; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,113,227,.24); }
.pa-bp .pa-primary:disabled { opacity: .45; cursor: not-allowed; }
.pa-bp .pa-ghost, .pa-bp .pa-chip, .pa-bp .pa-rev-btn {
  background: var(--surface); border: 1px solid var(--rule); border-radius: 0; color: var(--ink-2);
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .4px; padding: 6px 11px;
}
.pa-bp .pa-ghost:hover, .pa-bp .pa-rev-btn:hover { border-color: var(--ink-2); color: var(--ink); }
.pa-bp .pa-rev-btn.on { background: var(--rule-hard); border-color: var(--rule-hard); color: #fff; }
.pa-bp .pa-chip.ok { border-color: rgba(47,125,91,.45); color: var(--green); }
.pa-bp .pa-chip.warn { border-color: rgba(168,116,0,.45); color: var(--amber); background: var(--amber-wash); }

/* 快捷指令 → chips */
.pa-bp .pa-quick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.pa-bp .pa-quick button {
  background: var(--surface); border: 1px solid var(--rule); border-radius: 0;
  font-family: var(--sans); font-size: var(--bp-sm); color: var(--ink-2); padding: 6px 11px;
}
.pa-bp .pa-quick button:hover { border-color: var(--ink-2); color: var(--ink); }

/* 流水线：pa-flow → 图纸工位 */
.pa-bp .pa-flow { position: relative; padding: 22px 10px 16px; }
.pa-bp .pa-flow-track {
  position: absolute; left: 9%; right: 9%; top: 40px; height: 1px;
  background: repeating-linear-gradient(to right, var(--rule) 0 4px, transparent 4px 8px);
}
.pa-bp .pa-flow-track.run { background: repeating-linear-gradient(to right, var(--red) 0 4px, transparent 4px 8px); }
.pa-bp .pa-flow-agent { display: none; }
.pa-bp .pa-flow-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.pa-bp .pa-flow-st { display: flex; flex-direction: column; align-items: center; gap: 9px; color: var(--ink-3); }
.pa-bp .pa-flow-dot {
  width: 26px; height: 26px; display: grid; place-items: center; position: relative; z-index: 1;
  border: 1px solid var(--rule); border-radius: 50%; background: var(--surface);
  font-family: var(--mono); font-size: var(--bp-xs);
}
.pa-bp .pa-flow-label { font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .8px; text-transform: uppercase; }
.pa-bp .pa-flow-st.done .pa-flow-dot { border-color: var(--ink-3); color: var(--ink-2); }
.pa-bp .pa-flow-st.done .pa-flow-label { color: var(--ink-2); }
.pa-bp .pa-flow-st.active .pa-flow-dot { background: var(--red); border-color: var(--red); color: #fff; box-shadow: 0 0 0 4px var(--red-wash); }
.pa-bp .pa-flow-st.active .pa-flow-label { color: var(--red); }

/* 字段 */
.pa-bp .pa-fld {
  background: var(--surface); border: 1px solid var(--rule); border-radius: 0; color: var(--ink);
  font-family: var(--sans); font-size: var(--bp-sm); padding: 8px 10px;
}
.pa-bp .pa-fld:focus { border-color: var(--ink-2); box-shadow: 0 0 0 2px rgba(21,58,82,.08); }
.pa-bp .pa-toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }

/* 修改意见卡 → .card */
.pa-bp .pa-rev {
  position: relative; counter-increment: pa-rev; background: var(--surface);
  border: 1px solid var(--rule); border-left: 5px solid var(--rule); padding: 14px 16px; margin-top: 14px;
  animation: bp-rise 420ms var(--ease) both;
}
.pa-bp .pa-col-side { counter-reset: pa-rev; }
.pa-bp .pa-rev::before {
  content: 'C-' counter(pa-rev, decimal-leading-zero);
  display: block; font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .8px; color: var(--ink-3); margin-bottom: 5px;
}
.pa-bp .pa-rev.high { border-left-color: var(--red); }
.pa-bp .pa-rev.mid { border-left-color: var(--amber); }

/* 轨迹 */
.pa-bp .pa-tl, .pa-bp .pa-tl * { font-family: var(--mono); font-size: var(--bp-xs); line-height: 1.9; }
.pa-bp .pa-tl-node { display: flex; gap: 8px; padding: 2px 0; }
.pa-bp .pa-tl-dot { width: 5px; height: 5px; margin-top: 8px; background: var(--ink-3); flex: 0 0 auto; }
.pa-bp .pa-tl-dot.run { background: var(--red); }
.pa-bp .pa-tl-stage { font-size: var(--bp-xs); letter-spacing: 1px; text-transform: uppercase; color: var(--ink-3); border-bottom: 1px dashed var(--rule); padding: 8px 0 4px; }
.pa-bp .pa-tl-text { font-family: var(--sans); font-size: var(--bp-sm); line-height: 1.8; }
.pa-bp .pa-tl-error, .pa-bp .pa-tl-err { color: var(--red); }

/* 统计格 */
.pa-bp .pa-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-top: 16px; }
.pa-bp .pa-stat { background: var(--surface); border: 1px solid var(--rule); padding: 10px 12px; }
.pa-bp .pa-stat-num { font-family: var(--mono); font-size: calc(var(--bp-fs) + 4px); font-weight: 700; letter-spacing: -.4px; line-height: 1.2; }
.pa-bp .pa-stat-num.alert { color: var(--red); }
.pa-bp .pa-stat-num small { font-size: var(--bp-sm); color: var(--ink-3); font-weight: 400; }
.pa-bp .pa-stat-label { font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .6px; color: var(--ink-3); text-transform: uppercase; }

/* 其他既有容器 */
.pa-bp .pa-cols { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); gap: 22px; align-items: start; }
@media (max-width: 1100px) { .pa-bp .pa-cols { grid-template-columns: 1fr; } }
.pa-bp .pa-ctx-card { border-left: 2px solid var(--rule-hard); }
.pa-bp .pa-banner.err { background: var(--red-wash); border: 1px solid rgba(200,69,58,.35); color: var(--red); }
.pa-bp .pa-md { color: var(--ink); }
.pa-bp .pa-md code { background: var(--sunk); border: 1px solid var(--rule); }

/* 深色：墨蓝纸 */
html[data-theme="dark"] .pa-bp, html.dark .pa-bp {
  --paper: #0E1C26; --surface: #12242F; --sunk: #0B1820;
  --ink: #E4EDF3; --ink-2: #8FA6B6; --ink-3: #5E7686;
  --rule: #24404F; --rule-hard: #8FA6B6;
  --red: #E4675B; --red-wash: rgba(228,103,91,.14);
  --amber: #D9A03A; --amber-wash: rgba(217,160,58,.14); --green: #4FA57C;
}


/* ============ 设计稿布局：单列对话流 + 底部输入条 ============ */
.pa-bp .sheet {
  display: flex; flex-direction: column; min-height: 100vh;
  max-width: 960px; padding-bottom: 0;
}
.pa-bp .hero { display: none !important; }
.pa-bp .topbar { order: 0; border-bottom: 1px solid var(--rule); }
.pa-bp .pa-stage-main { display: none !important; }
.pa-bp .pa-stage-side { width: 100% !important; animation: none !important; }
.pa-bp .pipeline-wrap { display: none !important; }
.pa-bp .pa-composer {
  display: block !important; margin-top: auto; width: 100%;
  border-top: 1px solid var(--rule); border-radius: 0 !important;
  box-shadow: 0 -2px 12px rgba(0,0,0,.04) !important;
  background: var(--surface) !important; backdrop-filter: none !important;
}
.pa-bp .pa-composer textarea { max-height: 100px; }
.pa-bp .pa-composer-foot { border-top: 0; }
.pa-bp .pa-flow { border: 1px solid var(--rule) !important; border-radius: 14px !important; box-shadow: 0 1px 3px rgba(0,0,0,.04) !important; }
.pa-bp .pa-flow-h { background: var(--sunk) !important; border-bottom: 1px solid var(--rule) !important; }
.pa-bp .pa-flow-done-chip { background: var(--sunk) !important; border-color: var(--rule) !important; color: var(--ink-3) !important; }

/* ============ 舞台：开工前居中，开工后左移 + 右侧滑入 ============ */
.pa-bp .pa-stage { display: flex; gap: 22px; align-items: flex-start; justify-content: center; }
.pa-bp .pa-stage-main { width: 100%; transition: width 620ms var(--ease); }
.pa-bp .pa-stage.work .pa-stage-main { width: 44%; }
.pa-bp .pa-stage-side { width: calc(56% - 22px); animation: bp-slide-in 520ms var(--ease) both; }
@keyframes bp-slide-in { from { opacity: 0; transform: translateX(26px); } to { opacity: 1; transform: none; } }

/* 居中态：与 FIG.01 卡片同宽，整体等比放大 */
.pa-bp .pa-stage:not(.work) .pa-stage-main { width: 100%; }
.pa-bp .pa-stage:not(.work) .pa-console { padding: 30px 34px 26px; }
.pa-bp .pa-stage:not(.work) .pa-console .case-name { font-size: calc(var(--bp-fs) + 8px); margin: 16px 0 18px; letter-spacing: -.2px; }
.pa-bp .pa-stage:not(.work) .pa-console .pa-prompt { padding: 20px 22px; margin-top: 4px; }
.pa-bp .pa-stage:not(.work) .pa-console .pa-prompt textarea { min-height: 0; height: 100%; font-size: calc(var(--bp-fs) + 1px); line-height: 1.9; }
.pa-bp .pa-stage:not(.work) .pa-prompt-foot { padding-top: 16px; }
.pa-bp .pa-stage:not(.work) .pa-primary { padding: 14px 30px; font-size: var(--bp-fs); }
.pa-bp .pa-stage:not(.work) .pa-quick { margin-top: 18px; gap: 10px; }
.pa-bp .pa-stage:not(.work) .pa-quick button { padding: 8px 13px; font-size: var(--bp-sm); }
.pa-bp .pa-stage:not(.work) .pa-stats { margin-top: 20px; gap: 10px; }
.pa-bp .pa-stage:not(.work) .pa-stat { padding: 14px 16px; }
.pa-bp .pa-stage:not(.work) .pa-stat-num { font-size: calc(var(--bp-fs) + 7px); }
.pa-bp .pa-stage:not(.work) .pa-stat-num small { font-size: var(--bp-fs-2); }
.pa-bp .pa-stage:not(.work) .pa-stat-label { font-size: var(--bp-xs); }

/* 对话卡片 */
.pa-bp .pa-console {
  position: relative; background: var(--surface); border: 1px solid var(--rule);
  padding: 22px 24px 20px; animation: bp-rise 460ms var(--ease) both;
}
.pa-bp .pa-console::before, .pa-bp .pa-console::after {
  content: ''; position: absolute; width: 8px; height: 8px;
  border-left: 1px solid var(--rule-hard); border-top: 1px solid var(--rule-hard);
}
.pa-bp .pa-console::before { left: -1px; top: -1px; }
.pa-bp .pa-console::after { right: -1px; bottom: -1px; border: 0; border-right: 1px solid var(--rule-hard); border-bottom: 1px solid var(--rule-hard); }
.pa-bp .pa-console .pa-prompt { border: 1px solid var(--rule); background: var(--sunk); padding: 14px 16px; }
.pa-bp .pa-console .case-name { font-size: calc(var(--bp-fs) + 5px); font-weight: 600; margin: 12px 0 14px; }

/* 案件索引条：细、单行、等宽 */
.pa-bp .pa-index { display: flex; align-items: center; gap: 10px; margin: 4px 0 20px; }
.pa-bp .pa-index::before {
  content: 'CASE INDEX /'; font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.2px;
  color: var(--ink-3); white-space: nowrap;
}
.pa-bp .pa-index .pa-ctx-card { border: 0; background: transparent; padding: 0; margin: 0; flex: 1; min-width: 0; }
.pa-bp .pa-index .pa-sec-h { display: none; }
.pa-bp .pa-index .pa-case-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.pa-bp .pa-index .pa-case-chip {
  background: var(--surface); border: 1px solid var(--rule); padding: 5px 10px; border-radius: 0;
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .3px; color: var(--ink-2); max-width: 260px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pa-bp .pa-index .pa-case-chip.on { background: var(--rule-hard); border-color: var(--rule-hard); color: #fff; }
.pa-bp .pa-index .pa-case-chip-sub { display: none; }

@media (max-width: 1100px) {
  .pa-bp .pa-stage, .pa-bp .pa-stage.work { flex-direction: column; }
  .pa-bp .pa-stage-main, .pa-bp .pa-stage.work .pa-stage-main, .pa-bp .pa-stage-side { width: 100%; }
}


/* 聚焦轮廓统一由 :focus-visible 提供；以下仅调整边框色，不隐藏轮廓 */
.pa-bp textarea:focus-visible, .pa-bp input:focus-visible, .pa-bp select:focus-visible {
  border-color: var(--focus);
}
.pa-bp .pa-console .pa-prompt:focus-within { border-color: var(--ink-2); box-shadow: 0 0 0 2px rgba(21,58,82,.07); }
.pa-bp .pa-fld:focus-visible { border-color: var(--focus); }

/* 索引条单行：超宽横向滚动，不再换行 */
.pa-bp .pa-index .pa-case-row { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; }
.pa-bp .pa-index .pa-case-row::-webkit-scrollbar { height: 3px; }


/* 分栏瞬间：右侧第一张卡闪一下，提示「立案评估出来了」 */
.pa-bp .pa-stage-side > .pa-sec:first-child { animation: bp-flash 1100ms var(--ease) both; }
@keyframes bp-flash {
  0% { box-shadow: 0 0 0 0 rgba(200, 69, 58, .34); border-color: var(--red); }
  45% { box-shadow: 0 0 0 7px rgba(200, 69, 58, 0); border-color: var(--red); }
  100% { box-shadow: 0 0 0 0 rgba(200, 69, 58, 0); border-color: var(--rule); }
}

/* 卡片左移时多一点"移动感"，而不是单纯收窄 */
.pa-bp .pa-stage.work .pa-stage-main { transform: translateX(-6px); transition: width 620ms var(--ease), transform 620ms var(--ease); }


/* 编排轨迹（居中态在宽卡片里展示）：沿用既有 pa-log 结构，换图纸配色 */
.pa-bp .pa-log { margin-top: 20px; padding-top: 14px; border-top: 1px dashed var(--rule); }
.pa-bp .pa-log-head {
  display: flex; align-items: center; gap: 9px;
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.1px; text-transform: uppercase; color: var(--ink-3);
}
.pa-bp .pa-log-dot { width: 6px; height: 6px; background: var(--green); }
.pa-bp .pa-log-dot.run { background: var(--red); animation: bp-blink 1.1s infinite; }
@keyframes bp-blink { 0%, 100% { opacity: 1 } 50% { opacity: .25 } }
.pa-bp .pa-log-live { color: var(--red); font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1px; }
.pa-bp .pa-now { display: flex; align-items: baseline; gap: 10px; margin: 10px 0 8px; font-family: var(--mono); font-size: var(--bp-xs); }
.pa-bp .pa-now-label { color: var(--ink-3); letter-spacing: .8px; }
.pa-bp .pa-now-text { color: var(--ink); }
.pa-bp .pa-now-time { margin-left: auto; color: var(--ink-3); }
.pa-bp .pa-progress { height: 2px; background: var(--rule); margin-bottom: 10px; }
.pa-bp .pa-progress-fill { height: 2px; background: var(--ink-3); transition: width 300ms var(--ease); }
.pa-bp .pa-progress-fill.run { background: var(--red); }
.pa-bp .pa-log-body { max-height: 240px; overflow: auto; }


/* ============ 输入框内双栏：左输入 / 右实时轨迹 ============ */
.pa-bp .pa-prompt-body { display: grid; grid-template-columns: 1fr; }
.pa-bp .pa-prompt-body.split { grid-template-columns: minmax(0, 1fr) minmax(0, 45%); gap: 16px; }
.pa-bp .pa-prompt-body.split > textarea { min-height: 0; height: 100%; resize: none; }
.pa-bp .pa-stage:not(.work) .pa-prompt-body.split { height: auto; min-height: 0; }

.pa-bp .pa-prompt-body .pa-log {
  margin: 0; padding: 0 4px 0 16px; border-top: 0; border-left: 1px dashed var(--rule);
  overflow: auto; max-height: none;
}
.pa-bp .pa-prompt-body .pa-log-body { max-height: none; }
.pa-bp .pa-prompt-body .pa-log-head { padding-top: 2px; }

/* 分栏后卡片只剩 44%：轨迹回到下方并限高 */
.pa-bp .pa-stage.work .pa-prompt-body.split { grid-template-columns: 1fr; height: auto; }
.pa-bp .pa-stage.work .pa-prompt-body.split .pa-log {
  border-left: 0; padding: 10px 0 0; margin: 10px 0 0; border-top: 1px dashed var(--rule); max-height: 190px;
}


/* ============ 像素机器人：流水线主角 ============ */
.pa-bp .pa-flow { padding: 72px 10px 16px; }
.pa-bp .pa-flow-track { top: 85px; }
.pa-bp .pa-flow-agent {
  display: block; position: absolute; top: -18px; width: 88px; height: 88px;
  transform: translateX(-50%); transition: left 520ms var(--ease);
  pointer-events: none; z-index: 2;
}
.pa-bp .pa-bot {
  display: block; width: 88px; height: 88px;
  background-repeat: no-repeat; background-position: center; background-size: contain;
}
.pa-bp .pa-bot.working { animation: bot-bob 1.3s ease-in-out infinite; }
.pa-bp .pa-bot.jump { animation: bot-jump 600ms var(--ease); }
@keyframes bot-bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-2px) } }
@keyframes bot-jump {
  0% { transform: translateY(0) scale(1, 1) }
  32% { transform: translateY(-24px) scale(1.04, .96) }
  58% { transform: translateY(0) scale(.95, 1.06) }
  76% { transform: translateY(-7px) scale(1, 1) }
  100% { transform: translateY(0) scale(1, 1) }
}

/* 到站：圆点向外扩一圈 */
.pa-bp .pa-flow-st.active .pa-flow-dot::after {
  content: ''; position: absolute; inset: -6px; border: 1px solid var(--red);
  border-radius: 50%; opacity: 0; animation: bp-land 900ms var(--ease) 1;
}
@keyframes bp-land { 0% { transform: scale(.6); opacity: .8 } 100% { transform: scale(1.5); opacity: 0 } }

/* 走过的工位打勾 */
.pa-bp .pa-flow-st.done .pa-flow-label::before { content: '✓ '; color: var(--green); }


/* 字体族接 token（后声明覆盖前面的写死值） */
.pa-bp {
  --sans: var(--bp-sans);
  --mono: var(--bp-mono);
  font-family: var(--bp-sans);
  font-size: var(--bp-fs);
}


/* 大标题与两侧制图标注的间距：字号调大后不再重叠 */
.pa-bp .hero-grid { padding-left: clamp(48px, 4vw, 72px); padding-right: clamp(120px, 12vw, 200px); }
@media (max-width: 1180px) {
  .pa-bp .hero-grid { padding: 0 16px; }
  .pa-bp .coord, .pa-bp .callout { display: none; }
}


/* 开工后（分栏态）不把整页撑出视口：两栏各自内部滚动 */
@media (min-width: 1101px) {
  .pa-bp .pa-stage.work .pa-stage-main,
  .pa-bp .pa-stage.work .pa-stage-side {
    max-height: calc(100vh - 230px);
    overflow-y: auto;
    padding-right: 6px;
    scrollbar-width: thin;
  }
  .pa-bp .pa-stage.work .pa-prompt-body.split { height: auto; }
  .pa-bp .pa-stage.work .pa-prompt textarea { min-height: 132px; }
}


/* ============ 整页高度自适应：入口卡片不再撑出视口 ============ */
.pa-bp .sheet {
  display: flex; flex-direction: column;
  max-height: calc(100vh - 96px);
  padding-bottom: 12px;
}
.pa-bp .hero { padding: clamp(18px, 2.6vw, 44px) 0 clamp(14px, 2vw, 28px); }
.pa-bp .pipeline-wrap { margin-bottom: 16px; }

/* 舞台吃掉剩余高度 */
.pa-bp .pa-stage { flex: 1 1 auto; min-height: 0; align-items: stretch; }
.pa-bp .pa-stage-main { min-height: 0; display: flex; flex-direction: column; }
.pa-bp .pa-console {
  min-height: 0; flex: 1 1 auto;
  display: flex; flex-direction: column;
}
.pa-bp .pa-console .case-row, .pa-bp .pa-console .case-name,
.pa-bp .pa-console .pa-quick, .pa-bp .pa-console .pa-stats { flex: 0 0 auto; }

/* 输入区可压缩：内部滚动，不再顶开页面 */
.pa-bp .pa-prompt { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.pa-bp .pa-prompt-body { flex: 1 1 auto; min-height: 0; }
.pa-bp .pa-prompt-body > textarea { height: 100%; min-height: 110px; }
.pa-bp .pa-prompt-foot { flex: 0 0 auto; }
.pa-bp .pa-stage:not(.work) .pa-prompt-body.split { height: auto; }

/* 右栏独立滚动 */
.pa-bp .pa-stage-side { min-height: 0; overflow-y: auto; }

/* 高度很小时（笔记本 768），进一步收紧 */
@media (max-height: 820px) {
  .pa-bp .hero { padding: 12px 0 10px; }
  .pa-bp .pa-h1 { font-size: clamp(calc(var(--bp-fs) * 1.4), 2.6vw, calc(var(--bp-fs) * 1.9)) !important; }
  .pa-bp .lead { font-size: var(--bp-sm); }
  .pa-bp .pa-prompt-body > textarea { min-height: 84px; }
}


/* 强制收缩：内容不能撑大容器，超出部分在输入区内部滚动 */
.pa-bp .pa-stage-main { overflow: hidden; }
.pa-bp .pa-console { overflow: hidden; }
.pa-bp .pa-console > .pa-prompt { overflow: hidden; }
.pa-bp .pa-prompt-body > textarea { overflow: auto; }


/* 矮屏（笔记本 768/900）：压缩标题与流水线，给卡片留出高度 */
@media (max-height: 900px) {
  .pa-bp .hero { padding: 10px 0 8px; }
  .pa-bp .pa-h1 { font-size: clamp(calc(var(--bp-fs) * 1.2), 2.6vw, calc(var(--bp-fs) * 1.6)); }
  .pa-bp .lead { font-size: var(--bp-xs); line-height: 1.6; margin-bottom: 8px; }
  .pa-bp .pa-lead-note { display: none; }
  .pa-bp .pa-index { margin: 2px 0 12px; }
  .pa-bp .pa-flow { padding: 46px 10px 10px; }
  .pa-bp .pa-flow-track { top: 60px; }
  .pa-bp .pa-flow-agent { top: -18px; transform: translateX(-50%) scale(.8); transform-origin: bottom center; }
  .pa-bp .pa-flow-dot { width: 20px; height: 20px; font-size: 9px; }
  .pa-bp .pa-flow-label { font-size: var(--bp-xs); }
  .pa-bp .pipeline-wrap { margin-bottom: 12px; }
}


/* 全局压缩头部：标题与流水线不该占掉大半个视口 */
.pa-bp .hero { padding: 14px 0 10px; }
.pa-bp .pa-h1 { font-size: clamp(calc(var(--bp-fs) * 1.4), 2.8vw, calc(var(--bp-fs) * 1.9)); }
.pa-bp .lead { margin-bottom: 8px; line-height: 1.7; }
.pa-bp .pa-index { margin: 2px 0 12px; }
.pa-bp .pa-flow { padding: 52px 10px 10px; }
.pa-bp .pa-flow-track { top: 66px; }
.pa-bp .pa-flow-agent { top: -14px; transform: translateX(-50%) scale(.82); transform-origin: bottom center; }
.pa-bp .pa-flow-dot { width: 22px; height: 22px; font-size: 10px; }
.pa-bp .pipeline-wrap { margin-bottom: 12px; }

/* 卡片最小高度：太挤时宁可整页轻微滚动，也不要 40px 的输入框 */
.pa-bp .pa-console { min-height: 360px; }
.pa-bp .pa-stage:not(.work) .pa-console { min-height: 380px; }


/* 最终收敛：头部更矮、流水线更扁、输入区保底高度；超高时面板内滚动而非被裁切 */
.pa-bp .sheet { overflow-y: auto; }
.pa-bp .hero { padding: 10px 0 6px; }
.pa-bp .pa-h1 { font-size: clamp(calc(var(--bp-fs) * 1.3), 2.5vw, calc(var(--bp-fs) * 1.6)); }
.pa-bp .lead { font-size: var(--bp-sm); margin-bottom: 6px; }
.pa-bp .pa-index { margin: 0 0 8px; }
.pa-bp .pa-flow { padding: 40px 10px 8px; }
.pa-bp .pa-flow-track { top: 52px; }
.pa-bp .pa-flow-agent { top: 6px; transform: translateX(-50%) scale(.7); transform-origin: bottom center; }
.pa-bp .pa-flow-dot { width: 20px; height: 20px; font-size: 9.5px; }
.pa-bp .pa-flow-label { font-size: var(--bp-xs); }
.pa-bp .pa-prompt-body > textarea { min-height: 96px; }
.pa-bp .pa-console { min-height: 340px; }


/* 输入区保底：卡片给到 520px，宁可面板内滚动也不把输入框压成一条线 */
.pa-bp .pa-console { min-height: 520px; }
.pa-bp .pa-prompt { min-height: 150px; }
.pa-bp .pa-prompt-body > textarea { min-height: 140px; }


/* 很矮的窗口（<820px）：让出空间给输入框，隐藏次要的快捷指令与统计 */
@media (max-height: 820px) {
  .pa-bp .pa-quick, .pa-bp .pa-stats { display: none; }
  .pa-bp .lead { display: none; }
  .pa-bp .pa-flow { padding: 30px 10px 6px; }
  .pa-bp .pa-flow-track { top: 42px; }
  .pa-bp .pa-flow-agent { top: 12px; transform: translateX(-50%) scale(.62); }
}


/* ============ 案件索引：下拉菜单 + 放大的卡片 ============ */
.pa-bp .pa-index {
  display: flex; align-items: center; gap: 12px;
  margin: 12px 0 16px; padding: 12px 14px;
  background: var(--surface); border: 1px solid var(--rule);
  position: relative;
}
.pa-bp .pa-index::before, .pa-bp .pa-index::after {
  content: ''; position: absolute; width: 7px; height: 7px; pointer-events: none;
}
.pa-bp .pa-index::before { left: -1px; top: -1px; border-left: 1px solid var(--rule-hard); border-top: 1px solid var(--rule-hard); }
.pa-bp .pa-index::after { right: -1px; bottom: -1px; border-right: 1px solid var(--rule-hard); border-bottom: 1px solid var(--rule-hard); }
.pa-bp .pa-index-label {
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.2px; color: var(--ink-3); white-space: nowrap;
}
.pa-bp .pa-index-select { flex: 1 1 auto; min-width: 0; }
.pa-bp .pa-case-select {
  width: 100%; border-radius: 0; color: var(--ink);
  font-family: var(--bp-sans); font-size: calc(var(--bp-fs) + 1px); line-height: 1.4;
  padding: 11px 34px 11px 13px;
  background-color: var(--sunk); border: 1px solid var(--rule);
  appearance: none; -webkit-appearance: none; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--ink-2) 50%), linear-gradient(135deg, var(--ink-2) 50%, transparent 50%);
  background-position: calc(100% - 18px) 55%, calc(100% - 13px) 55%;
  background-size: 6px 6px, 6px 6px; background-repeat: no-repeat;
}
.pa-bp .pa-case-select:focus { border-color: var(--focus); }
.pa-bp .pa-case-new {
  flex: 0 0 auto; border-radius: 0; cursor: pointer;
  font-family: var(--mono); font-size: var(--bp-sm); letter-spacing: .4px;
  padding: 10px 14px; color: var(--ink); background: var(--surface); border: 1px solid var(--rule);
}
.pa-bp .pa-case-new:hover { border-color: var(--ink-2); background: var(--sunk); }
.pa-bp .pa-case-meta {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); white-space: nowrap;
}
@media (max-width: 900px) {
  .pa-bp .pa-case-meta { display: none; }
  .pa-bp .pa-index-label { display: none; }
}

/* 没有引导语与坐标后，标题两侧留白收窄、头部更紧凑 */
.pa-bp .hero { padding: 16px 0 18px; }
.pa-bp .hero-grid { padding-left: clamp(40px, 3.4vw, 56px); padding-right: clamp(16px, 3vw, 48px); }


/* ============ 圆角卡片（替代原图纸直角 + 角标） ============ */
.pa-bp .pa-sec,
.pa-bp .pa-index,
.pa-bp .pa-console,
.pa-bp .pa-prompt,
.pa-bp .figure,
.pa-bp .case-box,
.pa-bp .pa-rev,
.pa-bp .pa-flow-st .pa-flow-dot { border-radius: 12px; }
.pa-bp .pa-rev { border-radius: 10px; }
.pa-bp .pa-flow-dot { border-radius: 50%; }
.pa-bp .pa-sec,
.pa-bp .pa-console,
.pa-bp .pa-index,
.pa-bp .figure { box-shadow: 0 1px 2px rgba(21, 58, 82, .04); }
.pa-bp .pa-sec::before, .pa-bp .pa-sec::after,
.pa-bp .pa-index::before, .pa-bp .pa-index::after,
.pa-bp .pa-console::before, .pa-bp .pa-console::after,
.pa-bp .figure::before, .pa-bp .figure::after { display: none; }

/* ============ 案件选择器（自定义下拉） ============ */
.pa-bp .pa-picker { position: relative; flex: 1 1 auto; min-width: 0; }
.pa-bp .pa-picker-trigger {
  width: 100%; display: flex; align-items: center; gap: 12px;
  padding: 12px 14px; text-align: left; cursor: pointer;
  background: var(--sunk); border: 1px solid var(--rule); border-radius: 10px;
  transition: border-color .18s var(--ease), background .18s var(--ease);
}
.pa-bp .pa-picker-trigger:hover { border-color: var(--ink-2); }
.pa-bp .pa-picker-trigger.open { background: var(--surface); border-color: var(--ink-2); }
.pa-bp .pa-picker-no {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .6px;
  color: var(--red); border: 1px solid currentColor; border-radius: 6px; padding: 2px 7px;
}
.pa-bp .pa-picker-title {
  flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: calc(var(--bp-fs) + 1px); font-weight: 600; color: var(--ink);
}
.pa-bp .pa-picker-meta {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
  border: 1px solid var(--rule); border-radius: 999px; padding: 2px 9px;
}
.pa-bp .pa-picker-caret { flex: 0 0 auto; color: var(--ink-2); font-size: 13px; line-height: 1; font-family: var(--bp-mono); }

.pa-bp .pa-picker-panel {
  position: absolute; z-index: 40; left: 0; right: 0; top: calc(100% + 8px);
  background: var(--surface); border: 1px solid var(--rule); border-radius: 14px;
  box-shadow: 0 18px 44px rgba(21, 58, 82, .16);
  padding: 8px; max-height: 320px; overflow: auto;
  animation: bp-pop 200ms var(--ease) both;
}
@keyframes bp-pop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
.pa-bp .pa-picker-item {
  width: 100%; display: flex; align-items: center; gap: 12px; text-align: left;
  padding: 10px 12px; border: 0; border-radius: 9px; background: transparent; cursor: pointer;
}
.pa-bp .pa-picker-item:hover { background: var(--sunk); }
.pa-bp .pa-picker-item.on { background: rgba(200, 69, 58, .08); }
.pa-bp .pa-picker-item-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pa-bp .pa-picker-item-title {
  font-size: var(--bp-fs-2); color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pa-bp .pa-picker-item-sub { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-picker-check { flex: 0 0 auto; color: var(--red); font-size: var(--bp-sm); }


/* 案件索引：网格布局保证下拉始终铺满整行 */
.pa-bp .pa-index { display: flex; align-items: center; gap: 12px; width: 100%; }
.pa-bp .pa-index-label { flex: 0 0 auto; }
.pa-bp .pa-picker { flex: 1 1 0%; width: auto; min-width: 0; }
.pa-bp .pa-picker-trigger { width: 100%; }
.pa-bp .pa-case-new { display: none; }


/* ============ CASE INDEX：标签移到框外上方 + 右上折角书页 ============ */
.pa-bp .pa-index-wrap { margin: 12px 0 18px; }
.pa-bp .pa-index-label {
  display: block; margin-bottom: 8px;
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.4px;
  color: var(--ink-3); text-transform: uppercase;
}
.pa-bp .pa-index {
  position: relative;
  width: 100%;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--rule);
  border-radius: 12px;
}
/* 折角：一片"翻起的纸角"，带阴影与斜边 */
.pa-bp .pa-index::after { display: none; }
.pa-bp .pa-index::before { display: none; }


/* 内部选择框：不要折角，宽度铺满 */
.pa-bp .pa-picker-trigger::before,
.pa-bp .pa-picker-trigger::after { content: none; display: none; }
.pa-bp .pa-picker,
.pa-bp .pa-picker-trigger { width: 100%; }


/* ============ 下拉指示更醒目 ============ */
.pa-bp .pa-index-hint {
  margin-left: 10px; font-family: var(--sans); font-size: var(--bp-xs);
  letter-spacing: .2px; color: var(--ink-3); text-transform: none;
}
.pa-bp .pa-picker-trigger {
  padding: 10px 10px 10px 14px; border-radius: 10px; cursor: pointer;
}
.pa-bp .pa-picker-trigger:hover { background: var(--surface); border-color: var(--ink-2); }
.pa-bp .pa-picker-trigger.open { background: var(--surface); border-color: var(--ink-2); }

/* 箭头做成一个方形按钮，明确「可点」 */
.pa-bp .pa-picker-caret {
  flex: 0 0 auto; width: 30px; height: 30px; display: grid; place-items: center;
  border: 1px solid var(--rule); border-radius: 8px;
  background: var(--surface); color: var(--ink-2);
  font-size: 12px; line-height: 1; font-family: var(--bp-mono);
  transition: background .18s var(--ease), color .18s var(--ease), border-color .18s var(--ease), transform .18s var(--ease);
}
.pa-bp .pa-picker-trigger:hover .pa-picker-caret {
  background: var(--ink); border-color: var(--ink); color: #fff;
}
.pa-bp .pa-picker-trigger.open .pa-picker-caret {
  background: var(--red); border-color: var(--red); color: #fff; transform: rotate(180deg);
}
.pa-bp .pa-picker-trigger:focus-visible { border-color: var(--focus); }


/* 下拉箭头：用 CSS 三角绘制，避免字体差异 */
.pa-bp .pa-picker-caret { font-size: 0; position: relative; }
.pa-bp .pa-picker-caret::after {
  content: ''; display: block; width: 0; height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 6px solid currentColor;
  transition: transform .18s var(--ease);
}
.pa-bp .pa-picker-trigger.open .pa-picker-caret::after { transform: rotate(180deg); }
.pa-bp .pa-picker-trigger.open .pa-picker-caret { transform: none; }


/* ============ 下拉箭头：更强的按钮质感 + 垂直居中 ============ */
.pa-bp .pa-picker-caret {
  width: 32px; height: 32px;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--rule); border-radius: 9px;
  background: linear-gradient(180deg, #FFFFFF 0%, var(--sunk) 100%);
  box-shadow: 0 1px 0 rgba(21, 58, 82, .10), inset 0 1px 0 rgba(255, 255, 255, .95);
  color: var(--ink-2);
  transition: background .16s var(--ease), color .16s var(--ease), border-color .16s var(--ease),
              box-shadow .16s var(--ease), transform .12s var(--ease);
}
.pa-bp .pa-picker-caret::after {
  content: ''; display: block; width: 0; height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 6px solid currentColor;
  transform: translateY(1px);   /* 三角视觉重心偏上，下移 1px 才像居中 */
  transition: transform .18s var(--ease);
}
.pa-bp .pa-picker-trigger:hover .pa-picker-caret {
  background: var(--ink); border-color: var(--ink); color: #fff;
  box-shadow: 0 3px 8px rgba(21, 58, 82, .24), inset 0 1px 0 rgba(255, 255, 255, .18);
}
.pa-bp .pa-picker-trigger:active .pa-picker-caret {
  transform: translateY(1px);
  box-shadow: inset 0 2px 4px rgba(21, 58, 82, .30);
}
.pa-bp .pa-picker-trigger.open .pa-picker-caret {
  background: var(--red); border-color: var(--red); color: #fff;
  box-shadow: 0 3px 8px rgba(200, 69, 58, .30), inset 0 1px 0 rgba(255, 255, 255, .20);
  transform: none;
}
.pa-bp .pa-picker-trigger.open .pa-picker-caret::after { transform: translateY(-1px) rotate(180deg); }


/* ============ FIG.01：机器小人输出框（BP b14） ============ */
.pa-bp .pa-botc {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  background: var(--surface);
}
.pa-bp .pa-botc-rail {
  position: relative;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  padding: 12px 8px 10px;
  background: linear-gradient(180deg, var(--surface) 0%, var(--sunk) 100%);
  border-right: 1px dashed var(--rule);
}
.pa-bp .pa-botc-screen {
  position: relative;
  width: 88px; height: 88px;
  display: grid; place-items: center;
  background: var(--paper);
  border: 1px solid var(--rule);
  box-shadow: inset 0 0 0 4px var(--surface);
}
.pa-bp .pa-botc-screen::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: repeating-linear-gradient(0deg, rgba(21, 58, 82, .06) 0 1px, transparent 1px 3px);
  opacity: .8;
}
.pa-bp .pa-botc-bot {
  width: 72px; height: 72px;
  background-repeat: no-repeat; background-position: center; background-size: 100% 100%;
  image-rendering: pixelated;
}
.pa-bp .pa-botc-bot.working { animation: bot-bob 1.15s ease-in-out infinite; }
.pa-bp .pa-botc-state {
  display: flex; align-items: center; gap: 6px;
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: .9px; color: var(--ink-3);
}
.pa-bp .pa-botc-state::before { content: ''; width: 6px; height: 6px; background: var(--ink-3); }
.pa-bp .pa-botc-state.live { color: var(--red); }
.pa-bp .pa-botc-state.live::before { background: var(--red); animation: botc-pulse 1.6s ease-in-out infinite; }
.pa-bp .pa-botc-cap { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); letter-spacing: .5px; }
/* 小人的「话头」：从工位指向右侧输出纸带 */
.pa-bp .pa-botc-rail::after {
  content: ''; position: absolute; right: -5px; top: 50%;
  width: 9px; height: 9px; margin-top: -5px;
  background: var(--surface);
  border-top: 1px solid var(--rule); border-right: 1px solid var(--rule);
  transform: rotate(45deg);
  z-index: 1;
}

.pa-bp .pa-botc-panel { display: flex; flex-direction: column; min-width: 0; }
.pa-bp .pa-botc-head {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 14px 7px;
  border-bottom: 1px solid var(--rule);
  background: var(--paper);
}
.pa-bp .pa-botc-title {
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.2px;
  color: var(--red); text-transform: uppercase;
}
.pa-bp .pa-botc-meta {
  margin-left: auto; display: flex; align-items: center; gap: 10px;
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.pa-bp .pa-botc-live { display: flex; align-items: center; gap: 6px; color: var(--ink-2); }
.pa-bp .pa-botc-live::before { content: ''; width: 6px; height: 6px; background: currentColor; }
.pa-bp .pa-botc-live.on { color: var(--red); }
.pa-bp .pa-botc-live.on::before { animation: botc-pulse 1.6s ease-in-out infinite; }
.pa-bp .pa-botc-body {
  flex: 1 1 auto; min-height: 0;
  max-height: 158px; overflow: auto;
  padding: 7px 14px 9px;
  font-family: var(--mono); font-size: var(--bp-sm); line-height: 1.75;
  color: var(--ink-2);
  background-image: linear-gradient(90deg, transparent 31px, rgba(21, 58, 82, .10) 31px, rgba(21, 58, 82, .10) 32px, transparent 32px);
}
.pa-bp .pa-botc-line { display: flex; gap: 8px; padding: 1px 0; }
.pa-bp .pa-botc-g { flex: 0 0 auto; width: 12px; text-align: center; color: var(--ink-3); }
.pa-bp .pa-botc-t { flex: 1 1 auto; min-width: 0; white-space: pre-wrap; word-break: break-word; }
.pa-bp .pa-botc-line.echo .pa-botc-t { color: var(--ink); font-weight: 600; }
.pa-bp .pa-botc-line.done .pa-botc-g { color: var(--green); }
.pa-bp .pa-botc-line.run .pa-botc-g, .pa-bp .pa-botc-line.run .pa-botc-t { color: var(--red); }
.pa-bp .pa-botc-line.error .pa-botc-g, .pa-bp .pa-botc-line.error .pa-botc-t { color: var(--red); font-weight: 600; }
.pa-bp .pa-botc-line.stage .pa-botc-t, .pa-bp .pa-botc-line.hint .pa-botc-t { color: var(--ink-3); }
.pa-bp .pa-botc-line.mail { background: var(--amber-wash); animation: botc-mail 420ms var(--ease) both; }
.pa-bp .pa-botc-line.mail .pa-botc-g, .pa-bp .pa-botc-line.mail .pa-botc-t { color: var(--amber); }
.pa-bp .pa-botc-line.info .pa-botc-g { color: var(--ink-2); }
.pa-bp .pa-botc-caret { color: var(--red); animation: botc-caret 1s steps(1) infinite; }

.pa-bp .pa-botc-foot {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 7px 14px 9px;
  border-top: 1px dashed var(--rule);
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
}
.pa-bp .pa-botc-foot .lbl { letter-spacing: .8px; }
.pa-bp .pa-botc-chip {
  border: 1px solid var(--rule); padding: 1px 6px; white-space: nowrap; color: var(--ink-3);
}
.pa-bp .pa-botc-chip.done { color: var(--green); border-color: color-mix(in srgb, var(--green) 34%, var(--rule)); }
.pa-bp .pa-botc-chip.done::before { content: '✓ '; }
.pa-bp .pa-botc-chip.active { color: #fff; background: var(--red); border-color: var(--red); }
.pa-bp .pa-botc-spacer { flex: 1 1 auto; }
.pa-bp .pa-botc-stat { font-variant-numeric: tabular-nums; }
@keyframes botc-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(200, 69, 58, .22); } 50% { box-shadow: 0 0 0 4px rgba(200, 69, 58, .06); } }
@keyframes botc-caret { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
@keyframes botc-mail { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }

html[data-theme="dark"] .pa-bp .pa-botc-screen::after { opacity: .35; }

@media (max-width: 760px) {
  .pa-bp .pa-botc { grid-template-columns: 96px minmax(0, 1fr); }
  .pa-bp .pa-botc-screen { width: 64px; height: 64px; }
  .pa-bp .pa-botc-bot { width: 52px; height: 52px; }
  .pa-bp .pa-botc-cap { display: none; }
  .pa-bp .pa-botc-body { max-height: 132px; }
}
@media (max-height: 820px) {
  .pa-bp .pa-botc-body { max-height: 112px; }
  .pa-bp .pa-botc-screen { width: 64px; height: 64px; }
  .pa-bp .pa-botc-bot { width: 52px; height: 52px; }
  .pa-bp .pa-botc-cap { display: none; }
}


/* ============ 立案评估：可读 + 可操作 ============ */
.pa-bp .pa-assess {
  display: flex; flex-direction: column; gap: 16px;
  background: var(--surface); border: 1px solid var(--rule); border-radius: 12px;
  padding: 18px 20px;
}
.pa-bp .pa-assess-top { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.pa-bp .pa-assess-verdict { font-size: calc(var(--bp-fs) + 1px); font-weight: 700; color: var(--red); }
.pa-bp .pa-assess-done {
  margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--green);
  border: 1px solid rgba(47,125,91,.45); border-radius: 999px; padding: 2px 9px;
}
.pa-bp .pa-assess-lead { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-assess-line { margin: 0; font-size: var(--bp-fs); line-height: 1.75; color: var(--ink); }

/* 评估卡的本地库预检索（立项参考，不出报告） */
.pa-bp .pa-assess-local {
  display: flex; flex-direction: column; gap: 4px;
  border: 1px dashed var(--rule); border-radius: 9px; padding: 9px 12px;
  background: color-mix(in srgb, var(--ink) 2%, transparent);
}
.pa-bp .pa-assess-local-h {
  display: flex; align-items: baseline; gap: 8px;
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-2);
}
.pa-bp .pa-assess-local-note { margin-left: auto; color: var(--ink-3); }
.pa-bp .pa-assess-local-hit { display: flex; gap: 8px; font-size: var(--bp-xs); color: var(--ink-2); line-height: 1.6; }
.pa-bp .pa-assess-local-id { font-family: var(--mono); color: var(--ink-3); flex: 0 0 auto; }

.pa-bp .pa-qcard {
  display: flex; flex-direction: column; gap: 12px;
  border: 1px solid var(--rule); border-radius: 10px; padding: 14px 16px;
  background: color-mix(in srgb, var(--accent) 4%, var(--surface));
  transition: opacity .24s ease, transform .24s ease, max-height .24s ease, margin .24s ease, padding .24s ease;
  max-height: 900px; overflow: hidden;
}
/* 九点卡出现时的退场：淡出 + 轻微上移 + 收起高度 */
.pa-bp .pa-qcard.leaving {
  opacity: 0; transform: translateY(-8px);
  max-height: 0; padding-top: 0; padding-bottom: 0; margin-top: -12px;
}
/* 九点卡入场，和问题卡的退场接上 */
@keyframes pa-nine-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
.pa-bp .pa-nine { animation: pa-nine-in .26s ease both; }
@media (prefers-reduced-motion: reduce) {
  .pa-bp .pa-qcard { transition: none; }
  .pa-bp .pa-nine { animation: none; }
}
.pa-bp .pa-qcard-h { display: flex; align-items: baseline; gap: 10px; }
.pa-bp .pa-qcard-t { font-size: var(--bp-fs); font-weight: 700; color: var(--ink); }
.pa-bp .pa-qcard-sub { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-qrow { display: flex; flex-direction: column; gap: 7px; }
.pa-bp .pa-qlabel { font-size: var(--bp-fs); line-height: 1.7; color: var(--ink); }
.pa-bp .pa-qopts { display: flex; flex-wrap: wrap; gap: 8px; }
.pa-bp .pa-qopt {
  display: inline-flex; align-items: center; gap: 6px;
  font: inherit; font-size: var(--bp-sm); line-height: 1.4;
  padding: 5px 10px; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--rule); background: var(--surface); color: var(--ink);
}
.pa-bp .pa-qopt:hover { border-color: var(--accent); }
.pa-bp .pa-qopt.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--surface)); font-weight: 600; }
.pa-bp .pa-qreco { font-family: var(--mono); font-size: 10px; color: var(--accent); border: 1px solid currentColor; border-radius: 999px; padding: 0 5px; }
.pa-bp .pa-qinput {
  font: inherit; font-size: var(--bp-sm); padding: 7px 10px;
  border: 1px solid var(--rule); border-radius: 8px; background: var(--surface); color: var(--ink);
}
.pa-bp .pa-qinput:focus { outline: none; border-color: var(--accent); }
.pa-bp .pa-qfoot { display: flex; align-items: center; gap: 10px; }
.pa-bp .pa-qhint { font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-qfoot .pa-primary { margin-left: auto; }

.pa-bp .pa-assess-block {
  display: flex; flex-direction: column; gap: 9px;
  border-top: 1px solid var(--rule); padding-top: 14px;
}
.pa-bp .pa-assess-h { display: flex; align-items: baseline; gap: 9px; }
.pa-bp .pa-assess-bar { width: 6px; height: 6px; background: var(--red); flex: 0 0 auto; }
.pa-bp .pa-assess-title { font-size: var(--bp-fs-2); font-weight: 600; color: var(--ink); }
.pa-bp .pa-assess-hint { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }

.pa-bp .pa-assess-row {
  display: flex; align-items: flex-start; gap: 10px; cursor: pointer;
  padding: 10px 12px; border: 1px solid var(--rule); border-radius: 9px; background: var(--surface);
  transition: border-color .16s var(--ease), background .16s var(--ease);
}
.pa-bp .pa-assess-row:hover { border-color: var(--ink-2); }
.pa-bp .pa-assess-row.on { border-color: var(--red); background: rgba(200, 69, 58, .06); }
.pa-bp .pa-assess-row input { position: absolute; opacity: 0; width: 0; height: 0; }
.pa-bp .pa-assess-box {
  flex: 0 0 auto; width: 17px; height: 17px; margin-top: 2px;
  border: 1px solid var(--rule); border-radius: 4px; background: #fff;
}
.pa-bp .pa-assess-row.on .pa-assess-box { background: var(--red); border-color: var(--red); position: relative; }
.pa-bp .pa-assess-box::after {
  content: ''; position: absolute; left: 5px; top: 1px;
  width: 5px; height: 9px; border-right: 2px solid #fff; border-bottom: 2px solid #fff;
  transform: rotate(45deg); opacity: 0; transition: opacity .12s var(--ease);
}
.pa-bp .pa-assess-row.on .pa-assess-box::after { opacity: 1; }
.pa-bp .pa-assess-radio {
  flex: 0 0 auto; width: 17px; height: 17px; margin-top: 2px; border-radius: 50%;
  border: 1px solid var(--rule); background: #fff;
}
.pa-bp .pa-assess-row.on .pa-assess-radio { border-color: var(--red); box-shadow: inset 0 0 0 4px var(--red); }
.pa-bp .pa-assess-text { font-size: var(--bp-fs); line-height: 1.7; color: var(--ink); }
.pa-bp .pa-assess-tag {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-2);
  border: 1px solid var(--rule); border-radius: 6px; padding: 1px 7px; margin-right: 8px;
}
.pa-bp .pa-assess-why { color: var(--ink-2); font-size: var(--bp-fs-2); }

.pa-bp .pa-assess-q { display: flex; gap: 10px; }
.pa-bp .pa-assess-q-no {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-fs-2); color: var(--red);
  padding-top: 2px; min-width: 14px;
}
.pa-bp .pa-assess-q-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 7px; }
.pa-bp .pa-assess-q-text { font-size: var(--bp-fs); line-height: 1.65; color: var(--ink); }
.pa-bp .pa-assess-input {
  width: 100%; min-height: 42px; resize: vertical;
  border: 1px solid var(--rule); border-radius: 8px; padding: 10px 12px;
  font-family: var(--sans); font-size: var(--bp-fs-2); line-height: 1.6; color: var(--ink);
  background: var(--sunk);
}
.pa-bp .pa-assess-input:focus { border-color: var(--focus); background: #fff; }
.pa-bp .pa-assess-input::placeholder { color: var(--ink-3); }

.pa-bp .pa-assess-foot {
  display: flex; align-items: center; gap: 12px;
  border-top: 1px solid var(--rule); padding-top: 14px;
}
.pa-bp .pa-assess-foot-note { font-size: var(--bp-xs); color: var(--ink-3); line-height: 1.6; }
.pa-bp .pa-assess-foot .pa-primary { margin-left: auto; }


/* 评估卡底部两个动作 */
.pa-bp .pa-assess-actions { margin-left: auto; display: flex; gap: 10px; align-items: center; }
.pa-bp .pa-assess-actions .pa-ghost {
  padding: 11px 16px; font-family: var(--sans); font-size: var(--bp-sm);
  border-radius: 8px; background: var(--surface);
}
.pa-bp .pa-assess-actions .pa-ghost:hover { background: var(--sunk); }
.pa-bp .pa-assess-actions .pa-primary { margin-left: 0; padding: 12px 20px; border-radius: 8px; }
@media (max-width: 760px) {
  .pa-bp .pa-assess-foot { flex-direction: column; align-items: stretch; }
  .pa-bp .pa-assess-actions { margin-left: 0; }
}


/* ============ 缺材料：逐条 + 推荐选项 + 自定义 ============ */
.pa-bp .pa-assess-mat {
  display: flex; flex-direction: column; gap: 10px;
  padding: 13px 14px; border: 1px solid var(--rule); border-radius: 10px; background: var(--surface);
}
.pa-bp .pa-assess-mat-head { display: flex; gap: 10px; align-items: baseline; }
.pa-bp .pa-assess-mat-no {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--red); letter-spacing: .5px;
}
.pa-bp .pa-assess-mat-text { font-size: var(--bp-fs); line-height: 1.7; color: var(--ink); }

.pa-bp .pa-assess-opts { display: flex; flex-wrap: wrap; gap: 8px; }
.pa-bp .pa-assess-opt {
  display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
  padding: 7px 11px 7px 9px; border: 1px solid var(--rule); border-radius: 999px;
  background: var(--sunk); transition: border-color .16s var(--ease), background .16s var(--ease);
}
.pa-bp .pa-assess-opt:hover { border-color: var(--ink-2); }
.pa-bp .pa-assess-opt.on { border-color: var(--red); background: rgba(200, 69, 58, .08); }
.pa-bp .pa-assess-opt input { position: absolute; opacity: 0; width: 0; height: 0; }
.pa-bp .pa-assess-opt-box {
  flex: 0 0 auto; width: 15px; height: 15px; border: 1px solid var(--rule); border-radius: 4px;
  background: #fff; position: relative;
}
.pa-bp .pa-assess-opt.on .pa-assess-opt-box { background: var(--red); border-color: var(--red); }
.pa-bp .pa-assess-opt.on .pa-assess-opt-box::after {
  content: ''; position: absolute; left: 4px; top: 0; width: 4px; height: 8px;
  border-right: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(45deg);
}
.pa-bp .pa-assess-opt-text { font-size: var(--bp-fs-2); color: var(--ink); line-height: 1.4; }
.pa-bp .pa-assess-reco {
  font-family: var(--mono); font-size: calc(var(--bp-xs) - 1px); letter-spacing: .3px;
  color: var(--amber); border: 1px solid rgba(168, 116, 0, .45); border-radius: 4px; padding: 0 4px;
  background: var(--amber-wash);
}

.pa-bp .pa-assess-custom { display: flex; align-items: center; gap: 10px; }
.pa-bp .pa-assess-custom-label {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
}
.pa-bp .pa-assess-input-inline {
  flex: 1 1 auto; min-width: 0;
  border: 1px dashed var(--rule); border-radius: 8px; padding: 9px 11px;
  font-family: var(--sans); font-size: var(--bp-fs-2); color: var(--ink); background: var(--surface);
}
.pa-bp .pa-assess-input-inline:focus { border-style: solid; border-color: var(--focus); }
.pa-bp .pa-assess-input-inline::placeholder { color: var(--ink-3); }


/* ============ EPO 自动检索区块 ============ */
.pa-bp .pa-epo {
  margin-top: 12px; padding: 12px 14px;
  border: 1px solid var(--rule); border-radius: 10px; background: var(--sunk);
  display: flex; flex-direction: column; gap: 10px;
}
.pa-bp .pa-epo-head { display: flex; align-items: center; gap: 9px; }
.pa-bp .pa-epo-dot { width: 7px; height: 7px; background: var(--ink-2); }
.pa-bp .pa-epo-name { font-size: var(--bp-fs-2); font-weight: 600; color: var(--ink); }
.pa-bp .pa-epo-state {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
  border: 1px solid var(--rule); border-radius: 999px; padding: 1px 8px;
}
.pa-bp .pa-epo-form { display: flex; flex-direction: column; gap: 8px; }
.pa-bp .pa-epo-form .pa-fld { width: 100%; }


/* ============ 交底书面板：阅读版式 ============ */
.pa-bp .pa-doc { max-width: 900px; margin: 0 auto; }
.pa-bp .pa-doc-head { margin-bottom: 16px; padding-bottom: 14px; border-bottom: 2px solid var(--rule-hard); }
.pa-bp .pa-doc-kicker {
  font-family: var(--mono); font-size: var(--bp-xs); letter-spacing: 1.6px; color: var(--red); margin-bottom: 6px;
}
.pa-bp .pa-doc-name { margin: 0 0 8px; font-size: calc(var(--bp-fs) + 8px); line-height: 1.35; font-weight: 700; color: var(--ink); }
.pa-bp .pa-doc-meta { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-doc-ver { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-doc-note {
  margin-bottom: 12px; padding: 8px 12px; border-radius: 8px;
  background: rgba(47, 125, 91, .10); color: var(--green); font-size: var(--bp-sm);
}

.pa-bp .pa-doc-block { margin-bottom: 22px; }
.pa-bp .pa-doc-top { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; }
.pa-bp .pa-doc-num {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--red);
  border: 1px solid rgba(200, 69, 58, .4); border-radius: 5px; padding: 1px 6px;
}
.pa-bp .pa-doc-title { font-size: calc(var(--bp-fs) + 1px); font-weight: 650; color: var(--ink); }
.pa-bp .pa-doc-p { font-size: var(--bp-fs); line-height: 1.9; color: var(--ink); white-space: pre-wrap; }
.pa-bp .pa-doc-empty { font-size: var(--bp-sm); color: var(--ink-3); }
.pa-bp .pa-doc-list { display: flex; flex-direction: column; gap: 10px; }
.pa-bp .pa-doc-item { display: flex; gap: 10px; font-size: var(--bp-fs); line-height: 1.85; color: var(--ink); }
.pa-bp .pa-doc-item-no { flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); padding-top: 4px; min-width: 14px; }
.pa-bp .pa-doc-step-h { font-weight: 650; margin-bottom: 2px; }
.pa-bp .pa-doc-param {
  margin-top: 4px; font-family: var(--mono); font-size: var(--bp-sm); color: var(--ink-2);
  background: var(--sunk); border-radius: 6px; padding: 4px 8px; display: inline-block;
}
.pa-bp .pa-doc-sub { color: var(--ink-2); font-size: var(--bp-fs-2); }
.pa-bp .pa-doc-fig { flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-sm); color: var(--ink-2); min-width: 34px; }

.pa-bp .pa-doc-claims { display: flex; flex-direction: column; gap: 10px; }
.pa-bp .pa-doc-claim { font-size: var(--bp-fs); line-height: 1.85; color: var(--ink); }
.pa-bp .pa-doc-claim-tag {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-2);
  border: 1px solid var(--rule); border-radius: 5px; padding: 1px 6px; margin-right: 8px;
}
.pa-bp .pa-doc-status {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); padding-top: 3px; min-width: 38px; font-weight: 600;
}
.pa-bp .pa-doc-status.pass { color: var(--green); }
.pa-bp .pa-doc-status.warn { color: var(--amber); }
.pa-bp .pa-doc-status.fail { color: var(--red); }
.pa-bp .pa-doc-tag {
  margin-left: 8px; font-family: var(--mono); font-size: calc(var(--bp-xs) - 1px);
  color: var(--ink-3); border: 1px dashed var(--rule); border-radius: 4px; padding: 0 4px;
}
.pa-bp .pa-doc-diff {
  max-height: 320px; overflow: auto; font-family: var(--mono); font-size: var(--bp-sm); line-height: 1.8;
  background: var(--sunk); border-radius: 8px; padding: 10px 12px;
}
.pa-bp .pa-doc-diff-row.add { color: var(--green); }
.pa-bp .pa-doc-diff-row.del { color: var(--red); }
.pa-bp .pa-doc-diff-row.same { color: var(--ink-3); }


/* ============ 九点候选值 ============ */
.pa-bp .pa-nine-idle { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.pa-bp .pa-nine-hint { font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-nine {
  margin-bottom: 20px; border: 1px solid var(--rule); border-radius: 12px;
  background: var(--surface); padding: 14px 16px;
}
.pa-bp .pa-nine-head { display: flex; align-items: center; gap: 9px; }
.pa-bp .pa-nine-title { font-size: var(--bp-fs-2); font-weight: 650; color: var(--ink); }
.pa-bp .pa-nine-badge {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--amber);
  border: 1px solid rgba(168,116,0,.45); border-radius: 999px; padding: 1px 8px;
}
.pa-bp .pa-nine-warn {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--red);
  border: 1px solid rgba(200,69,58,.4); border-radius: 999px; padding: 1px 8px;
}
.pa-bp .pa-nine-body { margin-top: 12px; display: flex; flex-direction: column; gap: 14px; }
.pa-bp .pa-nine-field { display: flex; flex-direction: column; gap: 8px; }
.pa-bp .pa-nine-label { font-size: var(--bp-fs-2); font-weight: 600; color: var(--ink); display: flex; gap: 8px; align-items: baseline; }
.pa-bp .pa-nine-key { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-nine-opts { display: flex; flex-wrap: wrap; gap: 8px; }
.pa-bp .pa-nine-opt {
  display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
  padding: 8px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--sunk);
}
.pa-bp .pa-nine-opt:hover { border-color: var(--ink-2); }
.pa-bp .pa-nine-opt.on { border-color: var(--red); background: rgba(200,69,58,.07); }
.pa-bp .pa-nine-opt input { position: absolute; opacity: 0; width: 0; height: 0; }
.pa-bp .pa-nine-mark {
  width: 15px; height: 15px; flex: 0 0 auto; border: 1px solid var(--rule); border-radius: 4px;
  background: #fff; position: relative;
}
.pa-bp .pa-nine-opt.on .pa-nine-mark { background: var(--red); border-color: var(--red); }
.pa-bp .pa-nine-opt.on .pa-nine-mark::after {
  content: ''; position: absolute; left: 4px; top: 0; width: 4px; height: 8px;
  border-right: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(45deg);
}
.pa-bp .pa-nine-value { font-size: var(--bp-fs-2); color: var(--ink); line-height: 1.5; max-width: 760px; }
.pa-bp .pa-nine-reco {
  font-family: var(--mono); font-size: calc(var(--bp-xs) - 1px); color: var(--amber);
  border: 1px solid rgba(168,116,0,.45); border-radius: 4px; padding: 0 4px; background: var(--amber-wash);
}
.pa-bp .pa-nine-todo {
  font-family: var(--mono); font-size: calc(var(--bp-xs) - 1px); color: var(--ink-3);
  border: 1px dashed var(--rule); border-radius: 4px; padding: 0 4px;
}
.pa-bp .pa-nine-free { font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-nine-custom {
  border: 1px dashed var(--rule); border-radius: 8px; padding: 9px 11px;
  font-family: var(--sans); font-size: var(--bp-fs-2); color: var(--ink); background: var(--surface);
}
.pa-bp .pa-nine-custom:focus { border-style: solid; border-color: var(--focus); }
.pa-bp .pa-nine-gaps { font-size: var(--bp-xs); color: var(--ink-3); line-height: 1.8; }
.pa-bp .pa-nine-notice { margin-top: 8px; font-size: var(--bp-sm); color: var(--green); }


.pa-bp .pa-banner.ok {
  background: rgba(47, 125, 91, .10); border: 1px solid rgba(47, 125, 91, .35);
  color: var(--green); border-radius: 8px; padding: 8px 12px; font-size: var(--bp-sm);
  margin-top: 8px; line-height: 1.6;
}


/* ============ 案件列表（看板） ============ */
.pa-bp .pa-case-list { display: flex; flex-direction: column; gap: 8px; }
.pa-bp .pa-case-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border: 1px solid var(--rule); border-radius: 9px; background: var(--surface);
}
.pa-bp .pa-case-row:hover { border-color: var(--ink-2); }
.pa-bp .pa-case-id { flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--red); min-width: 34px; }
.pa-bp .pa-case-name {
  flex: 1 1 auto; min-width: 0; font-size: var(--bp-fs-2); color: var(--ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pa-bp .pa-case-date { flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-ghost.danger { color: var(--red); border-color: rgba(200, 69, 58, .35); }
.pa-bp .pa-ghost.danger:hover { background: var(--red-wash); border-color: var(--red); }


.pa-bp .pa-nine-empty {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  font-size: var(--bp-xs); color: var(--ink-3); padding: 6px 0;
}
.pa-bp .pa-assess-stale {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--amber);
  border: 1px solid rgba(168, 116, 0, .45); border-radius: 999px; padding: 1px 8px;
  background: var(--amber-wash);
}


/* ============ 状态轨道 ============ */
.pa-bp .pa-rail {
  display: flex; align-items: center; gap: 0; flex-wrap: nowrap;
  background: rgba(255,255,255,.72); border: 1px solid var(--rule); border-radius: 14px;
  padding: 11px 16px; margin: 6px 0 14px; overflow-x: auto;
}
.pa-bp .pa-rail-step {
  display: flex; align-items: center; gap: 8px; white-space: nowrap;
  font-size: 11.5px; color: var(--ink-3);
}
.pa-bp .pa-rail-dot {
  width: 18px; height: 18px; border-radius: 50%; border: 1px solid var(--rule);
  display: grid; place-items: center; font-family: var(--mono); font-size: 9.5px;
  background: #fff; color: var(--ink-3); flex: 0 0 auto;
}
.pa-bp .pa-rail-step.done .pa-rail-dot { background: rgba(47,125,91,.12); border-color: rgba(47,125,91,.4); color: var(--green); }
.pa-bp .pa-rail-step.now { color: var(--ink); font-weight: 650; }
.pa-bp .pa-rail-step.now .pa-rail-dot {
  background: var(--focus); border-color: transparent; color: #fff;
  box-shadow: 0 2px 8px rgba(0,113,227,.2);
}
.pa-bp .pa-rail-bar {
  flex: 1 1 18px; min-width: 12px; height: 1px; margin: 0 8px;
  background: linear-gradient(90deg, var(--rule), rgba(216,226,233,.35));
}

/* ============ 历史对话 ============ */
.pa-bp .pa-history {
  border: 1px solid var(--rule); border-radius: 12px; background: var(--surface);
  padding: 10px 14px; margin-bottom: 14px;
}
.pa-bp .pa-history-h { display: flex; align-items: center; gap: 9px; margin-bottom: 8px; }
.pa-bp .pa-history-title { font-size: var(--bp-fs-2); font-weight: 650; }
.pa-bp .pa-history-count { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-history-row { display: flex; gap: 10px; padding: 5px 0; font-size: var(--bp-sm); line-height: 1.7; }
.pa-bp .pa-history-role {
  flex: 0 0 auto; font-family: var(--mono); font-size: var(--bp-xs);
  color: var(--ink-3); min-width: 38px;
}
.pa-bp .pa-history-row.user .pa-history-role { color: var(--red); }
.pa-bp .pa-history-text { color: var(--ink-2); }


/* ============ Agent 处理流（单列） ============ */
.pa-bp .pa-flow {
  display: flex; flex-direction: column; gap: 14px;
  border: 1px solid var(--rule); border-radius: 16px; background: var(--surface);
  padding: 14px 16px;
}
.pa-bp .pa-flow-h { display: flex; align-items: baseline; gap: 9px; padding-bottom: 10px; border-bottom: 1px solid var(--rule); }
.pa-bp .pa-flow-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--red); box-shadow: 0 0 0 4px rgba(200,69,58,.12); }
.pa-bp .pa-flow-title { font-size: var(--bp-fs-2); font-weight: 700; }
.pa-bp .pa-flow-step { margin-left: auto; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }

/* ============ 交底书文档卡 ============ */
.pa-bp .pa-doc-card { border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); overflow: hidden; }
.pa-bp .pa-doc-card-h {
  display: flex; align-items: center; gap: 9px; padding: 11px 14px;
  border-bottom: 1px solid var(--rule); background: linear-gradient(180deg, #FBFCFD, #F5F8FA);
}
.pa-bp .pa-doc-card-t { font-size: var(--bp-fs-2); font-weight: 700; }
.pa-bp .pa-doc-card-v { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-doc-card-body { display: grid; grid-template-columns: 132px minmax(0,1fr); }
.pa-bp .pa-doc-card-nav { border-right: 1px solid var(--rule); padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.pa-bp .pa-doc-card-tab {
  text-align: left; border: 0; background: transparent; border-radius: 7px;
  padding: 7px 9px; font-size: 12px; color: var(--ink-2); cursor: pointer; font-family: var(--sans);
}
.pa-bp .pa-doc-card-tab:hover { background: var(--sunk); }
.pa-bp .pa-doc-card-tab.on { background: #E8F2FD; color: #0071E3; font-weight: 600; }
.pa-bp .pa-doc-card-text { padding: 12px 14px; max-height: 220px; overflow: auto; }
.pa-bp .pa-doc-card-p { font-size: var(--bp-sm); line-height: 1.9; color: var(--ink); white-space: pre-wrap; }
.pa-bp .pa-doc-card-foot {
  display: flex; align-items: center; gap: 8px; padding: 10px 14px;
  border-top: 1px solid var(--rule); background: #FBFCFD; flex-wrap: wrap;
}
.pa-bp .pa-doc-card-note { font-size: var(--bp-xs); color: var(--ink-3); }


/* ============ 发送确认卡 ============ */
.pa-bp .pa-send { border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); overflow: hidden; }
.pa-bp .pa-send-h {
  display: flex; align-items: center; gap: 9px; padding: 11px 14px;
  border-bottom: 1px solid var(--rule); background: linear-gradient(180deg, #FBFCFD, #F5F8FA);
}
.pa-bp .pa-send-t { font-size: var(--bp-fs-2); font-weight: 700; }
.pa-bp .pa-send-pill {
  font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3);
  border: 1px solid var(--rule); border-radius: 999px; padding: 1px 8px;
}
.pa-bp .pa-send-pill.ok { color: var(--green); border-color: rgba(47,125,91,.4); background: rgba(47,125,91,.07); }
.pa-bp .pa-send-row { display: grid; grid-template-columns: 62px minmax(0,1fr); gap: 10px; align-items: center; padding: 12px 14px 0; }
.pa-bp .pa-send-k { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); text-align: right; }
.pa-bp .pa-send-input { width: 100%; }
.pa-bp .pa-send-warn { margin: 8px 14px 0; font-size: var(--bp-xs); color: var(--amber); }
.pa-bp .pa-send-foot { display: flex; align-items: center; gap: 10px; padding: 12px 14px; flex-wrap: wrap; }
.pa-bp .pa-send-check { display: inline-flex; align-items: center; gap: 7px; font-size: var(--bp-xs); color: var(--ink-2); }
.pa-bp .pa-send-note { padding: 0 14px 12px; font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-send-empty {
  display: flex; align-items: center; gap: 10px; padding: 12px 14px;
  border: 1px dashed var(--rule); border-radius: 12px; font-size: var(--bp-sm); color: var(--ink-3);
}


/* ============ 来信提醒卡 ============ */
.pa-bp .pa-inbox {
  border: 1px solid rgba(200,69,58,.32); border-radius: 12px; background: #FDF5F4;
  padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
}
.pa-bp .pa-inbox-h { display: flex; align-items: center; gap: 8px; }
.pa-bp .pa-inbox-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--red); box-shadow: 0 0 0 4px rgba(200,69,58,.12); }
.pa-bp .pa-inbox-t { font-size: var(--bp-fs-2); font-weight: 700; color: var(--red); }
.pa-bp .pa-inbox-row {
  display: flex; align-items: center; gap: 9px;
  background: var(--surface); border: 1px solid var(--rule); border-radius: 9px; padding: 9px 11px;
}
.pa-bp .pa-inbox-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 auto; }
.pa-bp .pa-inbox-subject {
  font-size: var(--bp-sm); color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pa-bp .pa-inbox-meta { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-inbox-note { font-size: var(--bp-xs); color: var(--ink-3); }


/* ============================================================
   视觉方向 v2：更"智能体"的观感
   - 背景用柔和径向渐变，卡片统一 16px 圆角 + 轻阴影
   - 主色深蓝渐变（信任），暖红只保留给强调信息
   - 顶部大标题收小，把空间让给对话与处理流
   ============================================================ */
.pa-bp {
  background:
    radial-gradient(900px 520px at 10% -12%, #E7EEF6 0%, transparent 62%),
    radial-gradient(760px 460px at 104% -6%, #F4EAE7 0%, transparent 58%),
    #F4F6F9;
}

/* 顶部标题：从"海报"改成"页首" */
.pa-bp .hero { padding: 2px 0 4px; margin: 0 0 8px; }
.pa-bp .hero h1 {
  font-size: clamp(20px, 2.3vw, 29px);
  line-height: 1.3;
  letter-spacing: -.2px;
  font-weight: 800;
}
.pa-bp .hero .callout { display: none; }
.pa-bp .hero-grid { gap: 0; }
.pa-bp .fig-label { margin: 10px 0 8px; letter-spacing: 1.1px; }

/* 卡片统一语言 */
.pa-bp .pa-console,
.pa-bp .pa-stage-side > .pa-flow,
.pa-bp .pa-sec {
  border-radius: 16px;
  border-color: #E1E8EF;
  box-shadow: 0 10px 28px rgba(15, 36, 56, .07), 0 1px 0 rgba(15, 36, 56, .03);
  background: #FFFFFF;
}
.pa-bp .pa-sec-h { padding-bottom: 10px; }
.pa-bp .pa-sec-h .bar { border-radius: 50%; box-shadow: 0 0 0 3px rgba(200, 69, 58, .12); }

/* 按钮：主按钮改为深蓝渐变，危险/决策仍用暖红 */
.pa-bp .pa-primary {
  background: var(--focus);
  border: 0;
  border-radius: 9px;
  box-shadow: 0 2px 8px rgba(0,113,227,.18);
  transition: transform .16s var(--ease), box-shadow .16s var(--ease), filter .16s var(--ease);
}
.pa-bp .pa-primary:hover:not(:disabled) {
  background: #0077ED;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0,113,227,.24);
}
.pa-bp .pa-ghost {
  border-radius: 10px;
  background: #FFFFFF;
  border-color: #DDE6EE;
  transition: border-color .16s var(--ease), background .16s var(--ease);
}
.pa-bp .pa-ghost:hover:not(:disabled) { border-color: #B9CBD8; background: #F7FAFC; }

/* 输入区 */
.pa-bp .pa-fld,
.pa-bp textarea,
.pa-bp input[type="password"] {
  border-radius: 10px;
  border-color: #DDE6EE;
  background: #FBFCFE;
}
.pa-bp .pa-fld:focus,
.pa-bp textarea:focus {
  border-color: var(--focus);
  box-shadow: 0 0 0 3px rgba(0, 113, 227, .16);
  background: #FFFFFF;
}

/* 状态轨道：药丸容器 */
.pa-bp .pa-rail {
  border-radius: 999px;
  background: rgba(255, 255, 255, .78);
  border-color: #E1E8EF;
  box-shadow: 0 8px 22px rgba(15, 36, 56, .06);
  padding: 10px 18px;
}
.pa-bp .pa-rail-bar { height: 2px; border-radius: 2px; }

/* 处理流卡片层次 */
.pa-bp .pa-flow { border-radius: 16px; }
.pa-bp .pa-flow-dot {
  width: 9px; height: 9px;
  box-shadow: 0 0 0 5px rgba(0, 113, 227, .12);
}
.pa-bp .pa-assess,
.pa-bp .pa-doc-card,
.pa-bp .pa-send,
.pa-bp .pa-nine,
.pa-bp .pa-inbox {
  border-radius: 14px;
  box-shadow: 0 4px 14px rgba(15, 36, 56, .05);
}

/* 机器小人输出：弱化为"运行轨迹" */
.pa-bp .pa-console { padding: 18px 20px; }
.pa-bp .pa-console .case-name { font-size: calc(var(--bp-fs) + 2px); }


/* 工作态：去掉海报标题与重复标题，把空间还给对话 */
.pa-bp .hero { display: none; }
.pa-bp .pa-stage.work .pa-console { padding: 16px 18px; }
.pa-bp .pa-stage.work .pa-console .case-name { display: none; }
.pa-bp .pa-stage.work .pa-prompt-body > textarea {
  height: 132px;
  min-height: 132px;
  font-size: var(--bp-fs-2);
}
.pa-bp .pa-stage.work .pa-prompt-body.split > textarea { height: 132px; }
/**
 * 工作态：左栏是"输入 + 轨迹"，右栏是"处理流"
 */


/* 左栏高度贴合内容，不再出现大片空白 */
.pa-bp .pa-stage.work { align-items: flex-start; }
.pa-bp .pa-stage.work .pa-console {
  align-self: flex-start;
  height: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pa-bp .pa-stage.work .pa-prompt-body { flex: 0 0 auto; }
.pa-bp .pa-stage.work .pa-prompt-body > textarea { height: 132px; }


/* 左栏卡片化：输入区白底描边，灰色大底块去掉 */
.pa-bp .pa-stage.work .pa-prompt {
  border: 1px solid #DDE6EE;
  background: #FFFFFF;
  border-radius: 14px;
  padding: 12px 14px;
  box-shadow: 0 4px 14px rgba(15, 36, 56, .05);
}
.pa-bp .pa-stage.work .pa-prompt-body { background: transparent; }
.pa-bp .pa-stage.work .pa-prompt-body > textarea {
  background: #FFFFFF;
  border: 0;
  box-shadow: none;
  padding: 4px 2px;
  color: var(--ink);
  height: 120px;
  min-height: 120px;
  line-height: 1.85;
}
.pa-bp .pa-stage.work .pa-prompt-body > textarea::placeholder { color: #A9B8C4; }
.pa-bp .pa-stage.work .pa-prompt-foot {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #E6EDF3;
}
.pa-bp .pa-stage.work .pa-prompt-foot span { font-size: 10px; color: #9DB0BE; }

/* 机器人：容器给足空间，避免像素图被裁 */
.pa-bp .pa-stage.work .pa-bot { width: 76px; height: 76px; flex: 0 0 auto; }
.pa-bp .pa-stage.work .pa-botc-bot { width: 76px; height: 76px; }

/* 能力轨道（拆解/解析/规划…）：弱化为辅助信息 */
.pa-bp .pa-stage.work .pa-lane,
.pa-bp .pa-stage.work .pa-tools {
  border-top: 1px dashed #E6EDF3;
  padding-top: 8px;
  opacity: .78;
  font-size: 11px;
}


/* 左栏收敛：只保留"输入 + 快捷动作 + 轨迹"，去掉台账式统计块 */
.pa-bp .pa-stage.work .pa-stats { display: none; }

.pa-bp .pa-stage.work .pa-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.pa-bp .pa-stage.work .pa-quick button {
  border: 1px solid #DDE6EE;
  background: #FFFFFF;
  color: var(--ink-2);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 11.5px;
  line-height: 1.4;
  transition: border-color .16s var(--ease), color .16s var(--ease), background .16s var(--ease);
}
.pa-bp .pa-stage.work .pa-quick button:hover {
  border-color: #B9CBD8;
  background: #F7FAFC;
  color: var(--ink);
}

/* 输入区高度收敛 */
.pa-bp .pa-stage.work .pa-prompt-body > textarea {
  height: 96px;
  min-height: 96px;
  font-size: 13px;
}

/* 轨迹块：白底卡片，跟右侧同语言 */
.pa-bp .pa-stage.work .pa-log {
  border: 1px solid #E6EDF3;
  border-radius: 12px;
  background: #FBFCFE;
  padding: 10px 12px;
}
.pa-bp .pa-stage.work .pa-prompt-body.split { gap: 12px; }

/* 左栏顶部卡（机器人 + 输出）与右栏同圆角 */
.pa-bp .pa-stage.work .pa-console { border-radius: 16px; }


/* 轨迹卡：白底、细边，与右栏卡统一 */
.pa-bp .pa-stage.work .pa-console {
  background: #FFFFFF;
  border-color: #E6EDF3;
  box-shadow: 0 4px 14px rgba(15, 36, 56, .05);
}
.pa-bp .pa-stage.work .pa-console .pa-sec-h {
  font-size: 10.5px;
  letter-spacing: 1.2px;
  color: #8CA0B0;
  padding-bottom: 8px;
}
.pa-bp .pa-stage.work .pa-console .pa-sec-h .bar { background: #C8453A; }
.pa-bp .pa-stage.work .pa-console .pa-lane { gap: 6px; }
.pa-bp .pa-stage.work .pa-console .pa-lane span,
.pa-bp .pa-stage.work .pa-console .pa-lane button {
  border: 1px solid #E6EDF3;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 10.5px;
  color: var(--ink-3);
  background: #FBFCFE;
}

/* ============================================================
   气泡化重构 v2（P6）
   DOM 事实：.pa-console 包住 机器人 + 输出 + 输入 + 快捷动作 + 统计
   所以：单列流 = 卡片区（评估/九点/文档/发送） → Agent 气泡（输出 + 输入）
   ============================================================ */
.pa-bp .pa-stage.work {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 980px;
  margin: 0 auto;
  align-items: stretch;
}
.pa-bp .pa-stage.work > .pa-stage-main { width: 100%; display: block; }
.pa-bp .pa-stage.work > .pa-stage-side {
  width: 100%;
  order: -1;
  animation: none;
}
.pa-bp .pa-stage.work > .pa-stage-main { order: 0; }

/* Agent 气泡：机器人浮在左上，正文与输入排在右侧 */
.pa-bp .pa-stage.work .pa-console {
  background: #FFFFFF;
  border: 1px solid #E6EDF3;
  border-radius: 18px 18px 18px 6px;
  box-shadow: 0 8px 22px rgba(15, 36, 56, .06);
  padding: 16px 18px 14px;
  display: block;
  overflow: hidden;
}
.pa-bp .pa-stage.work .pa-console .pa-botc {
  float: left;
  width: 72px;
  margin: 2px 14px 8px 0;
}
.pa-bp .pa-stage.work .pa-console .pa-botc-rail,
.pa-bp .pa-stage.work .pa-console .pa-botc-bot { width: 72px; }
.pa-bp .pa-stage.work .pa-console .case-row { padding-top: 2px; }
.pa-bp .pa-stage.work .pa-console .case-name { display: none; }
.pa-bp .pa-stage.work .pa-console .pa-sec-h {
  font-size: 10px; letter-spacing: 1.4px; color: #9DB0BE;
  border-bottom: 1px dashed #EDF2F6; padding-bottom: 6px; margin-bottom: 8px;
}
.pa-bp .pa-stage.work .pa-console .pa-lane { display: none; }
.pa-bp .pa-stage.work .pa-console .pa-stats { display: none; }

/* 气泡内的输入：贴底、无外框 */
.pa-bp .pa-stage.work .pa-console .pa-prompt {
  clear: both;
  border: 1px solid #E6EDF3;
  border-radius: 12px;
  background: #FBFCFE;
  padding: 10px 12px;
  margin-top: 10px;
  box-shadow: none;
}
.pa-bp .pa-stage.work .pa-console .pa-prompt-body > textarea {
  background: transparent;
  height: 84px;
  min-height: 84px;
  font-size: 13px;
}
.pa-bp .pa-stage.work .pa-console .pa-prompt-foot {
  border-top: 1px dashed #E6EDF3;
  margin-top: 8px;
  padding-top: 8px;
}
.pa-bp .pa-stage.work .pa-console .pa-prompt-foot span { display: none; }

/* 快捷建议紧跟输入框之下，作为气泡内的 chips */
.pa-bp .pa-stage.work .pa-console .pa-quick {
  clear: both;
  display: flex; flex-wrap: wrap; gap: 6px;
  margin-top: 10px;
}
.pa-bp .pa-stage.work .pa-console .pa-quick button {
  border: 1px solid #DDE6EE;
  background: #FFFFFF;
  color: var(--ink-2);
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 11.5px;
}
.pa-bp .pa-stage.work .pa-console .pa-quick button:hover { border-color: #B9CBD8; color: var(--ink); }

/* 卡片区：作为"Agent 的交付物"排在气泡上方 */
.pa-bp .pa-stage.work > .pa-stage-side > .pa-flow {
  border-radius: 16px;
  border: 1px solid #E6EDF3;
  box-shadow: 0 8px 22px rgba(15, 36, 56, .06);
  padding: 16px 18px;
  background: #FFFFFF;
}
.pa-bp .pa-stage.work .pa-flow-h { padding-bottom: 10px; }


/* composer 去重：底部输入卡不再重复 ID / HUMAN REVIEW */
.pa-bp .pa-stage.work .pa-console .case-row { display: none; }
.pa-bp .pa-stage.work .pa-console {
  border-radius: 18px;
  padding: 14px 16px;
}
.pa-bp .pa-stage.work .pa-console .pa-prompt { margin-top: 0; }
/* 气泡卡（顶部输出）与 composer 之间留出卡片区 */
.pa-bp .pa-stage.work > .pa-stage-side { margin: 0; }


/* 排序：卡片区 → 快捷建议 → 输入（吸底） */
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-quick { order: 2; }
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-prompt { order: 3; }
.pa-bp .pa-stage.work > .pa-stage-side { order: 1; }

/* composer：吸底常驻，滚动时始终可见 */
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-prompt {
  position: sticky;
  bottom: 10px;
  z-index: 6;
  margin-top: 2px;
  border: 1px solid #DDE6EE;
  border-radius: 16px;
  background: rgba(255, 255, 255, .96);
  backdrop-filter: blur(8px);
  box-shadow: 0 14px 34px rgba(15, 36, 56, .14);
  padding: 12px 14px;
}
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-prompt .pa-prompt-body > textarea {
  background: transparent;
  border: 0;
  box-shadow: none;
  height: 76px;
  min-height: 76px;
  font-size: 13px;
}
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-prompt .pa-prompt-foot {
  border-top: 1px dashed #E6EDF3;
  margin-top: 6px;
  padding-top: 8px;
}
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console > .pa-prompt .pa-prompt-foot span { display: none; }


/* ============================================================
   ComposerBar：工作态底部输入条（不依赖 DOM 排序）
   ============================================================ */
.pa-bp .pa-composer { display: none; }
.pa-bp .pa-stage.work .pa-composer {
  display: block;
  position: sticky;
  bottom: 10px;
  z-index: 6;
  background: rgba(255, 255, 255, .96);
  backdrop-filter: blur(8px);
  border: 1px solid #E8E8ED;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(0,0,0,.06);
  padding: 12px 14px;
}
.pa-bp .pa-composer textarea {
  width: 100%;
  border: 0;
  resize: none;
  background: transparent;
  font-family: var(--sans);
  font-size: 13px;
  line-height: 1.85;
  color: var(--ink);
  min-height: 64px;
}
.pa-bp .pa-composer textarea::placeholder { color: #6E6E73; }
.pa-bp .pa-composer-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  border-top: 1px dashed #E6EDF3;
  margin-top: 8px;
  padding-top: 8px;
}
.pa-bp .pa-composer-chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.pa-bp .pa-composer-chips button {
  border: 1px solid #DDE6EE;
  background: #FFFFFF;
  color: var(--ink-2);
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 11.5px;
  line-height: 1.4;
  white-space: nowrap;
}
.pa-bp .pa-composer-chips button:hover { border-color: #B9CBD8; color: var(--ink); }

/* 工作态：旧的输入与快捷动作隐藏 */
.pa-bp .pa-stage.work .pa-console .pa-prompt,
.pa-bp .pa-stage.work .pa-console .pa-quick { display: none; }


/* composer 收紧：一行提示 + 紧凑输入 + 按钮靠右 */
.pa-bp .pa-composer { padding: 10px 14px; }
.pa-bp .pa-composer textarea { min-height: 54px; height: 54px; }
.pa-bp .pa-composer-foot { margin-top: 6px; padding-top: 6px; }
.pa-bp .pa-composer-foot > .pa-primary { margin-left: auto; }


/* ============================================================
   按环节出卡：已完成压成一行，当前环节只出一张主卡
   ============================================================ */
.pa-bp .pa-flow-done {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 0 0 12px;
  margin-bottom: 4px;
  border-bottom: 1px dashed #EDF2F6;
}
.pa-bp .pa-flow-done-label {
  font-family: var(--mono);
  font-size: 9.5px;
  letter-spacing: 1.2px;
  color: #9DB0BE;
}
.pa-bp .pa-flow-done-chip {
  font-size: 11px;
  color: var(--green);
  background: rgba(79, 165, 124, .10);
  border: 1px solid rgba(79, 165, 124, .30);
  border-radius: 999px;
  padding: 2px 9px;
}
.pa-bp .pa-flow-item { display: block; }
.pa-bp .pa-flow-item + .pa-flow-item { margin-top: 12px; }


/* composer 排在卡片之后并吸底：滚长卡片时输入框仍可见 */
.pa-bp .pa-stage.work > .pa-composer {
  position: sticky;
  bottom: 8px;
  margin-top: 2px;
}


/* composer 基础样式：不依赖祖先类，内联 display 控制显隐 */
.pa-bp .pa-composer {
  border: 1px solid #DDE6EE;
  border-radius: 16px;
  background: rgba(255, 255, 255, .97);
  backdrop-filter: blur(8px);
  box-shadow: 0 12px 30px rgba(15, 36, 56, .12);
  padding: 10px 14px;
  margin: 2px auto 0;
  max-width: 980px;
  position: sticky;
  bottom: 8px;
  z-index: 6;
}


/* 工作态：console 的功能区已搬走（输出在上方气泡、输入在底部 composer），
   残留的空壳会变成一条细边——直接隐藏 */
.pa-bp .pa-stage.work > .pa-stage-main > .pa-console { display: none; }


/* ============================================================
   气泡序列：删除"机器小人输出"整块，改为对话气泡
   ============================================================ */
.pa-bp .pipeline-wrap { display: none !important; }

.pa-bp .pa-chat {
  max-width: 980px;
  margin: 10px auto 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pa-bp .pa-msg {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  animation: pa-msg-in 260ms var(--ease) both;
}
.pa-bp .pa-msg.user { flex-direction: row-reverse; }
.pa-bp .pa-msg-avatar {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-family: var(--mono);
  font-size: 0;
  background-color: #F5F5F7;
  background-image: var(--bot-img);
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  border: 1px solid var(--rule);
}
.pa-bp .pa-msg.user .pa-msg-avatar {
  background: #E8F2FD;
  color: var(--ink-2);
  font-size: 10px;
  box-shadow: none;
  border: 1px solid var(--rule);
}
.pa-bp .pa-msg-body {
  max-width: min(78%, 720px);
  background: #FFFFFF;
  border: 1px solid #E8E8ED;
  border-radius: 16px 16px 16px 6px;
  box-shadow: 0 6px 18px rgba(15, 36, 56, .05);
  padding: 10px 14px;
}
.pa-bp .pa-msg.user .pa-msg-body {
  border-radius: 16px 16px 6px 16px;
  background: #0071E3;
  border-color: #0071E3;
  box-shadow: 0 2px 8px rgba(0,113,227,.18);
}
.pa-bp .pa-msg-role {
  display: block;
  font-family: var(--mono);
  font-size: 9px;
  letter-spacing: 1.1px;
  color: var(--ink-3);
  margin-bottom: 3px;
}
.pa-bp .pa-msg.user .pa-msg-role { color: rgba(255, 255, 255, .72); }
.pa-bp .pa-msg-text {
  font-size: 13px;
  line-height: 1.85;
  color: var(--ink);
  white-space: pre-wrap;
}
.pa-bp .pa-msg.user .pa-msg-text { color: #F4F8FB; }
.pa-bp .pa-msg.fresh { animation-delay: 40ms; }

/* 卡片入场：换环节时淡入上移 */
.pa-bp .pa-flow-item,
.pa-bp .pa-flow-done {
  animation: pa-msg-in 280ms var(--ease) both;
}
.pa-bp .pa-flow-item:nth-child(2) { animation-delay: 40ms; }

@keyframes pa-msg-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}


/* ============================================================
   侧边导航 + 统一内容宽度
   ============================================================ */
.pa-root {
  display: grid;
  grid-template-columns: 156px minmax(0, 1fr);
  grid-template-rows: auto auto auto 1fr;
  column-gap: 20px;
  align-items: start;
}
.pa-root .pa-side {
  grid-column: 1;
  grid-row: 1 / -1;
  position: sticky;
  top: 0;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 10px 16px;
  background: rgba(255, 255, 255, .72);
  border-right: 1px solid #E6EDF3;
  border-radius: 0 16px 16px 0;
  min-height: 100%;
}
.pa-root .pa-side-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 6px 12px;
  border-bottom: 1px dashed #E6EDF3;
  margin-bottom: 6px;
}
.pa-warm-note {
  display: flex; align-items: center; gap: 8px;
  margin-top: 8px; font-size: 11px; color: var(--ink-3);
}
.pa-warm-note img { width: 22px; height: 22px; object-fit: contain; }

.pa-root .pa-side-bot {
  width: 30px;
  height: 30px;
  object-fit: contain;
  flex: 0 0 30px;
}
.pa-root .pa-side-name { font-size: 12.5px; font-weight: 700; }
.pa-root .pa-side-nav { display: flex; flex-direction: column; gap: 2px; }
.pa-root .pa-side-nav button {
  text-align: left;
  width: 100%;
  border: 0;
  background: transparent;
  border-radius: 9px;
  padding: 8px 10px;
  font-size: 12.5px;
  color: var(--ink-2);
  font-family: var(--sans);
  transition: background .16s var(--ease), color .16s var(--ease);
}
.pa-root .pa-side-nav button:hover { background: #F1F5F9; color: var(--ink); }
.pa-root .pa-side-nav button.on {
  background: linear-gradient(140deg, #0F2C46, #1C4A6E);
  color: #FFFFFF;
  font-weight: 650;
  box-shadow: 0 6px 16px rgba(15, 44, 70, .20);
}
.pa-root .pa-side-foot { margin-top: auto; padding-top: 10px; border-top: 1px dashed #E6EDF3; }
.pa-root .pa-side-action {
  width: 100%;
  text-align: left;
  border: 1px solid #DDE6EE;
  background: #FFFFFF;
  border-radius: 9px;
  padding: 7px 10px;
  font-size: 12px;
  color: var(--ink-3);
}

/* head 只剩状态信息 */
.pa-root .pa-head {
  grid-column: 2;
  padding: 10px 2px 8px;
  border-bottom: 2px solid var(--ink);
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.pa-root .pa-head-note {
  font-size: 10.5px;
  letter-spacing: .6px;
  color: var(--ink-3);
}
.pa-root .pa-banner { grid-column: 2; }
.pa-root .pa-body { grid-column: 2; }

/* 窄屏回退：侧栏变顶部横条 */
@media (max-width: 900px) {
  .pa-root { display: block; }
  .pa-root .pa-side {
    position: static;
    flex-direction: row;
    align-items: center;
    border-right: 0;
    border-bottom: 1px solid #E6EDF3;
    border-radius: 0;
    min-height: 0;
    padding: 8px 10px;
    margin-bottom: 8px;
    overflow-x: auto;
  }
  .pa-root .pa-side-brand { border: 0; margin: 0; padding: 0 8px 0 0; }
  .pa-root .pa-side-nav { flex-direction: row; gap: 4px; }
  .pa-root .pa-side-nav button { white-space: nowrap; }
  .pa-root .pa-side-foot { margin: 0; padding: 0 0 0 8px; border: 0; }
}

/* ============================================================
   统一内容宽度：气泡、卡片、composer 同一条 900px 栏
   ============================================================ */
.pa-bp .pa-chat,
.pa-bp .pa-stage.work,
.pa-bp .pa-composer,
.pa-bp .pa-pipeline-wrap { max-width: 900px; margin-left: auto; margin-right: auto; }
.pa-bp .pa-stage.work > .pa-stage-side { width: 100%; }
.pa-bp .pa-stage.work > .pa-stage-side > .pa-flow { width: 100%; }
.pa-bp .pa-flow-item { width: 100%; }
.pa-bp .pa-flow-item > * { width: 100%; box-sizing: border-box; }

/* 卡片内部留白/标题统一 */
.pa-bp .pa-flow { padding: 16px 18px; }
.pa-bp .pa-doc-card-h, .pa-bp .pa-send-h { padding: 12px 14px; }
.pa-bp .pa-doc-card-t, .pa-bp .pa-send-t { font-size: 13.5px; }
.pa-bp .pa-assess-verdict { font-size: 14px; }


/* 侧栏宽度锁定 + 头部与内容对齐 */
.pa-root {
  display: grid !important;
  grid-template-columns: 156px minmax(0, 1fr) !important;
  column-gap: 20px !important;
  align-items: start !important;
}
.pa-root .pa-side {
  width: 156px !important;
  max-width: 156px !important;
  box-sizing: border-box;
  grid-column: 1 !important;
}
.pa-root .pa-head,
.pa-root .pa-body,
.pa-root .pa-banner { grid-column: 2 !important; }
.pa-root .pa-head { padding-left: 2px; }


/* 品牌只在侧栏出现一次：外层状态条与内层 topbar 的 logo 都收掉 */
.pa-root .pa-head { display: none; }
.pa-bp .topbar .mark { display: none; }
.pa-bp .topbar { padding-bottom: 8px; margin-bottom: 8px; }

/* 吸底 composer 不遮内容 */
.pa-bp .pa-stage.work { padding-bottom: 104px; }


/* ============================================================
   排版契约 v1
   参考 GitHub 上的 AI UI 设计技能（8pt 网格 / 字号阶梯 / 圆角阶梯 / 区块隔离）：
   - rashoodkhan/ui-stack（8px 间距网格、间距刻度）
   - Jaywalker-not-a-whitewalker/DesignSystem（8pt 严格网格、层级、区块隔离）
   - JuanEliasJabib02/ui-design-skill（间距/字号/颜色/状态系统化）
   规则：
     间距 0/4/8/12/16/24/32；圆角 8/12/16；字号 11/12/13/15/20
     所有区块同一条 960px 内容栏；区块之间 16px，卡片内 12–16px
   ============================================================ */
.pa-root {
  --sp-1: 4px;  --sp-2: 8px;  --sp-3: 12px;
  --sp-4: 16px; --sp-5: 24px; --sp-6: 32px;
  --r-sm: 8px;  --r-md: 12px; --r-lg: 16px;
  --col: 960px;
}

/* 内容栏：左对齐、单一宽度，不再各自居中 */
.pa-bp .sheet {
  max-width: var(--col);
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}
.pa-root .pa-body { padding: 0 var(--sp-5) var(--sp-6); }

/* 区块全宽铺满内容栏 */
.pa-bp .topbar,
.pa-bp .pa-index-wrap,
.pa-bp .pa-rail,
.pa-bp .pa-chat,
.pa-bp .pa-stage.work,
.pa-bp .pa-composer {
  width: 100%;
  max-width: none;
  margin-left: 0;
  margin-right: 0;
}

/* 纵向节奏：区块之间 16，卡片之间 12 */
.pa-bp .pa-stage.work { gap: var(--sp-3); min-height: 0 !important; height: auto !important; }
.pa-bp .pa-chat { gap: var(--sp-2); }
.pa-bp .pa-flow { padding: var(--sp-4); }
.pa-bp .pa-flow-item + .pa-flow-item { margin-top: var(--sp-3); }

/* 顶部条：与内容同栏、下边距收窄 */
.pa-bp .topbar {
  padding: 0 0 var(--sp-2);
  margin: 0;
  border-bottom: 2px solid var(--ink);
}
.pa-bp .pa-index-wrap { margin: 0; }
.pa-bp .pa-rail { margin: 0; }

/* 气泡对齐：Agent 贴左，我方贴右；最大宽度按内容栏比例 */
.pa-bp .pa-msg-body { max-width: min(72%, 640px); }
.pa-bp .pa-msg.user { justify-content: flex-end; }

/* 吸底 composer 与内容栏同宽，不再单独居中 */
.pa-bp .pa-composer {
  border-radius: var(--r-lg);
  padding: var(--sp-3) var(--sp-4);
}
.pa-bp .pa-stage.work { padding-bottom: 88px; }

/* 卡片圆角/标题统一 */
.pa-bp .pa-flow { border-radius: var(--r-lg); }
.pa-bp .pa-doc-card,
.pa-bp .pa-assess,
.pa-bp .pa-nine,
.pa-bp .pa-send,
.pa-bp .pa-inbox { border-radius: var(--r-md); }
.pa-bp .pa-flow-title { font-size: 13.5px; }
.pa-bp .pa-flow-step { font-size: 11px; }


/* v3：布局由 .v3-main 内的规则唯一决定，这里不再设 flex/height 兜底 */
.pa-bp .pa-main, .pa-bp .pa-body { overflow: visible; }
.pa-root .pa-body { overflow: auto; }


/* 去双重边框：流程卡里再嵌卡片时，内层不再重复描边 */
.pa-bp .pa-flow-item .pa-doc-card,
.pa-bp .pa-flow-item .pa-assess,
.pa-bp .pa-flow-item .pa-nine,
.pa-bp .pa-flow-item .pa-send,
.pa-bp .pa-flow-item .pa-inbox {
  border: 0;
  box-shadow: none;
  background: transparent;
}
.pa-bp .pa-flow-item .pa-doc-card-h { padding-left: 0; padding-right: 0; background: transparent; }
.pa-bp .pa-flow-item .pa-doc-card-foot { background: transparent; padding-left: 0; padding-right: 0; }
.pa-bp .pa-doc-card-body { grid-template-columns: 128px minmax(0, 1fr); }

/* 纵向节奏收口 */
.pa-bp .pa-stage.work { padding-bottom: 72px; }
.pa-bp .pa-chat { margin-bottom: 4px; }




/* composer 贴底：它是 sheet 的最后一员，.pa-body 是滚动容器 */
.pa-root .pa-body { overflow: auto; }
.pa-root .pa-bp .pa-composer {
  position: sticky;
  bottom: 0;
  top: auto;
  margin: 8px 0 0;
  z-index: 8;
}
.pa-bp .pa-stage.work { padding-bottom: 8px; }


/* composer 固定底部：始终可见，宽度与内容栏对齐 */
.pa-root .pa-bp .pa-composer {
  position: fixed;
  left: 180px;
  bottom: 12px;
  width: min(960px, calc(100vw - 208px));
  margin: 0;
  z-index: 50;
}
.pa-bp .sheet { padding-bottom: 104px; }
@media (max-width: 900px) {
  .pa-root .pa-bp .pa-composer {
    left: 12px;
    right: 12px;
    width: auto;
    bottom: 8px;
  }
}


/* ============================================================
   面板内布局 v2（回退"自带侧栏 + fixed 输入框"）
   DSH 已提供全局侧栏，插件内不再重复导航；
   所有定位都限制在插件面板内，不越界到 DSH 界面。
   ============================================================ */

/* 根容器：竖向 flex，内容区自己滚动 */
.pa-root {
  display: flex !important;
  flex-direction: column !important;
  height: 100% !important;
  max-height: 100%;
  overflow: hidden !important;
  background: #F4F6F9;
}

/* 导航条回到顶部横排（宽度自适应，不再占 156px） */
.pa-root .pa-side {
  position: static !important;
  top: auto !important;
  width: auto !important;
  max-width: none !important;
  grid-column: auto !important;
  grid-row: auto !important;
  display: flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 10px;
  padding: 8px 20px !important;
  min-height: 0 !important;
  background: #FFFFFF !important;
  border-right: 0 !important;
  border-bottom: 1px solid #E6EDF3 !important;
  border-radius: 0 !important;
  overflow-x: auto;
  flex: 0 0 auto;
}
.pa-root .pa-side-brand {
  border: 0 !important;
  margin: 0 6px 0 0 !important;
  padding: 0 !important;
}
.pa-root .pa-side-nav {
  flex-direction: row !important;
  gap: 2px !important;
}
.pa-root .pa-side-nav button {
  width: auto !important;
  white-space: nowrap;
  padding: 6px 12px !important;
  border-radius: 999px !important;
  font-size: 12.5px;
}
.pa-root .pa-side-foot {
  margin: 0 0 0 auto !important;
  padding: 0 !important;
  border: 0 !important;
}
.pa-root .pa-side-action {
  width: auto !important;
  border-radius: 999px !important;
  padding: 5px 12px !important;
}

/* 状态条与内容区 */
.pa-root .pa-head {
  display: flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 10px;
  padding: 8px 20px 6px !important;
  border-bottom: 1px solid #E6EDF3 !important;
  background: #FFFFFF;
  flex: 0 0 auto;
}
.pa-root .pa-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto !important;
  padding: 16px 20px 20px !important;
}

/* 内容栏：面板内居中，读起来不偏 */
.pa-bp .sheet {
  max-width: 1080px !important;
  margin: 0 auto !important;
  padding-bottom: 8px !important;
  gap: 12px !important;
}

/* composer：回到文档流底部并贴住面板底部（不再 fixed 到窗口） */
.pa-root .pa-bp .pa-composer {
  position: sticky !important;
  left: auto !important;
  right: auto !important;
  bottom: 0 !important;
  width: auto !important;
  max-width: none !important;
  margin: 12px 0 0 !important;
  z-index: 6;
}
.pa-bp .pa-stage.work { padding-bottom: 0 !important; }


/* 面板内定位 v3：composer 用 absolute 限定在插件面板内（不是窗口 fixed） */
.pa-root { position: relative !important; }
.pa-root .pa-head { display: none !important; }
.pa-root .pa-bp { width: 100% !important; }
.pa-root .pa-body {
  display: block !important;
  padding: 14px 24px 132px !important;
}
.pa-bp .sheet {
  max-width: 1040px !important;
  margin: 0 auto !important;
  padding-bottom: 0 !important;
}
.pa-root .pa-bp .pa-composer {
  position: absolute !important;
  left: 24px !important;
  right: 24px !important;
  bottom: 14px !important;
  width: auto !important;
  max-width: 1040px !important;
  margin: 0 auto !important;
  top: auto !important;
}


/* composer 归位：普通文档流，不再用 fixed/absolute/sticky */
.pa-root .pa-bp .pa-composer {
  position: static !important;
  left: auto !important;
  right: auto !important;
  top: auto !important;
  bottom: auto !important;
  width: auto !important;
  max-width: none !important;
  margin: 4px 0 0 !important;
  background: #FFFFFF !important;
  border: 1px solid #DDE6EE !important;
  border-radius: 16px !important;
  box-shadow: 0 8px 20px rgba(15, 36, 56, .07) !important;
}
.pa-root .pa-body { padding: 14px 24px 24px !important; }


/* 内容区撑满面板宽度，内部内容栏再居中 */
.pa-root .pa-body,
.pa-root .pa-main,
.pa-root .pa-bp { width: 100% !important; align-self: stretch !important; }
.pa-root .pa-main { display: block !important; }


/* composer 吸底 v4：面板内滚动容器 + sticky bottom */
.pa-root .pa-bp .pa-composer {
  position: sticky !important;
  bottom: 10px !important;
  top: auto !important;
  left: auto !important;
  right: auto !important;
  margin: 10px 0 0 !important;
  z-index: 8;
}
.pa-root .pa-body { overflow: auto !important; }


/* composer：绝对定位在插件面板底部（相对 .pa-root，不会跑出面板） */
.pa-root { position: relative !important; }
.pa-root .pa-bp .pa-composer {
  position: absolute !important;
  left: 24px !important;
  right: 24px !important;
  bottom: 12px !important;
  top: auto !important;
  max-width: 1040px !important;
  margin: 0 auto !important;
  width: auto !important;
  z-index: 9;
}
.pa-root .pa-body { padding-bottom: 150px !important; }


/* ============================================================
   面板滚动区 v5：内容区滚动 + composer 粘在滚动区底部
   - .pa-body 撑满面板并成为 flex 列
   - .sheet 成为滚动容器（sticky 在此生效）
   - composer 用 sticky 而不是 absolute：内容短时紧跟卡片，长时贴底
   ============================================================ */
.pa-root .pa-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex !important;
  flex-direction: column !important;
  padding: 0 !important;
  overflow: hidden !important;
}
.pa-root .pa-main { flex: 1 1 auto; min-height: 0; display: flex !important; }
.pa-root .pa-bp {
  flex: 1 1 auto;
  min-height: 0;
  display: flex !important;
  flex-direction: column !important;
  width: 100% !important;
}
.pa-root .pa-bp .sheet {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 14px 24px 0;
  max-width: none;
}
.pa-root .pa-bp .sheet > * { flex: 0 0 auto; }

/* 内容栏在滚动区内居中 */
.pa-root .pa-bp .sheet { scrollbar-gutter: stable; }
.pa-root .pa-bp .sheet > .topbar,
.pa-root .pa-bp .sheet > .pa-index-wrap,
.pa-root .pa-bp .sheet > .pa-rail,
.pa-root .pa-bp .sheet > .pa-chat,
.pa-root .pa-bp .sheet > .pa-stage,
.pa-root .pa-bp .sheet > .pa-composer { width: 100%; max-width: 1040px; margin-left: auto; margin-right: auto; }

.pa-root .pa-bp .pa-composer {
  position: sticky !important;
  bottom: 0 !important;
  top: auto !important;
  left: auto !important;
  right: auto !important;
  width: auto !important;
  max-width: none !important;
  margin: 12px auto 12px !important;
  z-index: 9;
}


/* composer 静态归位 v6：不做任何定位，跟随文档流（rail 之后、气泡之前） */
.pa-root .pa-bp .pa-composer {
  position: static !important;
  top: auto !important; bottom: auto !important;
  left: auto !important; right: auto !important;
  width: auto !important;
  max-width: 1040px !important;
  margin: 8px auto 4px !important;
  z-index: auto !important;
}
.pa-root .pa-bp .sheet { padding-bottom: 24px; }


/* ============================================================================
   LAYOUT FINAL —— 面板布局的唯一权威定义（压过此前所有补丁）
   结构：.pa-root（竖排）
         ├ .pa-side（顶栏）
         ├ .pa-head（状态，隐藏）
         └ .pa-body（剩余高度）
              └ .pa-main > .pa-bp > .sheet（唯一滚动区）
   ============================================================================ */
.pa-root {
  display: flex !important;
  flex-direction: column !important;
  height: 100% !important;
  min-height: 0 !important;
  overflow: hidden !important;
  position: relative !important;
  background: #F4F6F9 !important;
}
.pa-root .pa-side {
  position: static !important;
  flex: 0 0 auto !important;
  display: flex !important;
  flex-direction: row !important;
  align-items: center !important;
  gap: 8px !important;
  width: auto !important;
  max-width: none !important;
  min-height: 0 !important;
  padding: 8px 20px !important;
  background: #FFFFFF !important;
  border: 0 !important;
  border-bottom: 1px solid #E6EDF3 !important;
  border-radius: 0 !important;
  overflow-x: auto !important;
}
.pa-root .pa-side-nav { flex-direction: row !important; gap: 2px !important; }
.pa-root .pa-side-nav button { width: auto !important; white-space: nowrap !important; }
.pa-root .pa-head { display: none !important; }

/* ===== 统一布局骨架（唯一一套，DOM 顺序决定呈现） ===== */
.pa-root .pa-head { display: none !important; }
.pa-root .pa-body {
  flex: 1 1 auto !important; min-height: 0 !important;
  display: flex !important; padding: 0 !important; overflow: hidden !important;
}
.pa-root .pa-main { flex: 1 1 auto !important; min-height: 0 !important; display: flex !important; width: 100% !important; }
.pa-root .pa-bp {
  flex: 1 1 auto !important; min-height: 0 !important; height: 100% !important;
  display: flex !important; flex-direction: column !important; width: 100% !important;
}
.pa-root .pa-bp .sheet {
  display: block !important;
  width: 100% !important; max-width: 100% !important; margin: 0 !important;
  padding: 12px 24px 20px !important;
  overflow-y: auto !important; overflow-x: hidden !important;
}
.pa-root .pa-bp .sheet > * { flex: 0 0 auto !important; width: 100% !important; max-width: 100% !important; margin-left: 0 !important; margin-right: 0 !important; }
.pa-root .pa-bp .sheet > .pa-chat-wrap { flex: 0 0 auto !important; min-height: 0 !important; overflow: visible !important; }
.pa-root .pa-bp .sheet > .pa-stage { width: 100% !important; }
.pa-root .pa-bp .pa-composer {
  position: static !important; top: auto !important; bottom: auto !important;
  left: auto !important; right: auto !important;
  width: 100% !important; margin: 8px 0 0 !important;
  background: var(--surface) !important; border: 1px solid var(--rule) !important;
  border-radius: 14px !important; box-shadow: 0 1px 3px rgba(0,0,0,.04) !important;
  padding: 10px 14px !important;
}
.pa-bp .pa-stage.work .pa-stage-side { width: 100% !important; }

/* ============ 来信列表 ============ */
.pa-bp .pa-mail-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--rule);
  border-radius: 10px;
  background: var(--surface);
  margin-bottom: 8px;
}
.pa-bp .pa-mail-main { flex: 1 1 auto; min-width: 0; }
.pa-bp .pa-mail-subject { display: flex; align-items: center; gap: 8px; font-size: var(--bp-fs); }
.pa-bp .pa-mail-link {
  border: 0; background: transparent; padding: 0; text-align: left; cursor: pointer;
  color: var(--ink); font-size: var(--bp-fs); font-family: inherit;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pa-bp .pa-mail-link:hover { text-decoration: underline; }
.pa-bp .pa-mail-meta { margin-top: 3px; font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-mail-body {
  margin-top: 8px; padding: 8px 10px; border: 1px dashed var(--rule); border-radius: 8px;
  font-size: var(--bp-sm); line-height: 1.8; color: var(--ink-2); white-space: pre-wrap;
  max-height: 220px; overflow: auto;
}
.pa-bp .pa-mail-actions { display: flex; flex-direction: column; gap: 6px; flex: 0 0 auto; }
/* 检索报告（特征 × 对比文件矩阵） */
.pa-bp .pa-report {
  margin-top: 10px; border: 1px solid var(--rule); border-radius: 10px;
  padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
  background: color-mix(in srgb, var(--accent) 3%, var(--surface));
}
.pa-bp .pa-report-h { display: flex; align-items: baseline; gap: 8px; }
.pa-bp .pa-report-t { font-size: var(--bp-fs); font-weight: 700; color: var(--ink); }
.pa-bp .pa-report-v { font-family: var(--mono); font-size: var(--bp-xs); color: var(--ink-3); }
.pa-bp .pa-report-concl { font-size: var(--bp-sm); color: var(--ink); line-height: 1.7; }
.pa-bp .pa-report-table { width: 100%; border-collapse: collapse; font-size: var(--bp-xs); }
.pa-bp .pa-report-table th, .pa-bp .pa-report-table td {
  border: 1px solid var(--rule); padding: 4px 6px; text-align: left; vertical-align: top;
}
.pa-bp .pa-report-table th { font-family: var(--mono); font-weight: 600; color: var(--ink-2); background: color-mix(in srgb, var(--ink) 4%, transparent); }
.pa-bp .pa-report-table td.hit { color: var(--red); font-weight: 650; }
.pa-bp .pa-report-table td.part { color: var(--amber); font-weight: 600; }
.pa-bp .pa-report-table td.miss { color: var(--ink-3); }
.pa-bp .pa-report-note { font-size: var(--bp-xs); color: var(--ink-2); line-height: 1.7; }

/* === HELP: tutorial + contact === */
.v3-side .pa-help-tip{margin:8px 4px 4px;padding:10px 12px;border-radius:12px;background:var(--card,#fff);border:1px solid rgba(0,113,227,.30);box-shadow:0 6px 18px -10px rgba(28,24,16,.25)}
.v3-side .pa-help-tip .tip-h{font-size:12.5px;font-weight:600;display:flex;align-items:center;gap:6px;color:var(--ink)}
.v3-side .pa-help-tip .tip-badge{font-size:10px;color:#fff;background:var(--accent);border-radius:5px;padding:0 5px;line-height:16px}
.v3-side .pa-help-tip .tip-b{font-size:11.5px;color:var(--ink-2);line-height:1.55;margin-top:3px}
.v3-side .pa-help-tip .tip-a{display:flex;align-items:center;gap:12px;margin-top:8px}
.v3-side .pa-help-tip .tip-btn{font:inherit;font-size:11.5px;color:#fff;background:var(--accent);border:0;border-radius:7px;padding:3px 10px;cursor:pointer}
.v3-side .pa-help-tip .tip-skip{font:inherit;font-size:11.5px;color:var(--ink-2);background:transparent;border:0;padding:0;cursor:pointer}
.v3-side .pa-help-tip .tip-skip:hover{color:var(--ink)}
.v3-top .v3-stage-note{margin-left:6px;font-size:10.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v3-top.help-top .v3-prog{display:none}
.pa-banner .pa-banner-fb{flex:0 0 auto;font:inherit;font-size:12px;font-weight:500;color:var(--coral,#B94E26);background:var(--card,#fff);border:1px solid rgba(185,78,38,.35);border-radius:7px;padding:3px 10px;cursor:pointer}
.pa-banner .pa-banner-fb:hover{background:var(--coral-wash,#FBECE4)}
.pa-help{overflow-y:auto}
.pa-help .pa-primary{background:var(--accent,#0071E3);background-image:none;color:#fff;border:0}
.pa-help .pa-primary:hover:not(:disabled){background:#0077ED;background-image:none}
.pa-help-content{width:min(900px,100%);margin:0 auto;padding:22px 4px 28px}
.pa-help-content.contact{width:min(920px,100%)}
.pa-help-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px}
.pa-help-hero h1{font-size:24px;font-weight:700;line-height:1.3;letter-spacing:.2px;margin:0;color:var(--ink)}
.pa-help-hero .sub{font-size:14px;color:var(--ink-2);margin-top:6px}
.pa-help-hero .sub b{color:var(--ink);font-weight:600}
.pa-help-hero .time{flex:0 0 auto;display:flex;align-items:center;gap:6px;font-size:12px;color:var(--accent);background:var(--accent-wash);border-radius:70px;padding:4px 12px}
.pa-help-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:20px}
.pa-help-step{background:var(--card,#fff);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:12px;padding:14px 14px 16px;display:flex;flex-direction:column;box-shadow:0 1px 2px rgba(28,24,16,.04);min-width:0}
.pa-help-step .step-h{display:flex;align-items:center;gap:8px}
.pa-help-step .step-n{width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.pa-help-step .step-t{font-size:15px;font-weight:600;color:var(--ink)}
.pa-help-step p{font-size:12.5px;color:var(--ink-2);line-height:1.65;margin:12px 0 0}
.pa-help-step p b{color:var(--ink);font-weight:500}
.pa-help-step .nw{white-space:nowrap}
.pa-help-thumb{margin-top:12px;height:236px;border-radius:10px;background:var(--paper,#F6F5F2);border:1px solid var(--hair-2,rgba(28,24,16,.05));position:relative;overflow:hidden;padding:10px}
.pa-help-thumb.t1{display:flex;flex-direction:column}
.pa-help-thumb .side-mini{display:flex;align-items:center;gap:8px;margin-bottom:8px;background:rgba(255,255,255,.8);border:1px solid var(--hair-2,rgba(28,24,16,.05));border-radius:8px;padding:5px 8px}
.pa-help-thumb .nb{font-size:10.5px;color:#fff;background:var(--accent);border-radius:6px;padding:2px 8px;white-space:nowrap}
.pa-help-thumb .ln{height:5px;width:60px;border-radius:3px;background:var(--sunk,#EFEDE7)}
.pa-help-thumb .ln.s{width:36px}
.pa-help-thumb.t1 .box{flex:1;display:flex;flex-direction:column;background:#fff;border:1.5px solid #B8D7F7;border-radius:10px;padding:9px 11px;font-size:11.5px;color:var(--ink);line-height:1.6;box-shadow:0 0 0 3px rgba(232,241,253,.8);min-height:0}
.pa-help-thumb.t1 .typed{flex:1;overflow:hidden}
.pa-help-thumb.t1 .bx-foot{display:flex;align-items:center;margin-top:6px;font-size:9.5px;color:var(--ink-2)}
.pa-help-thumb.t1 .send{margin-left:auto;width:18px;height:18px;border-radius:50%;background:var(--accent);color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center}
.pa-help-thumb.t2 .card{background:#fff;border:1px solid rgba(0,113,227,.16);border-radius:10px;padding:9px 10px}
.pa-help-thumb.t2 .ch{display:flex;font-size:11px;font-weight:600;color:var(--ink)}
.pa-help-thumb.t2 .ch span{margin-left:auto;font-weight:400;color:var(--ink-2);font-size:10px}
.pa-help-thumb.t2 .q{font-size:10.5px;margin-top:7px;color:var(--ink)}
.pa-help-thumb .chips{display:flex;gap:5px;margin-top:5px;flex-wrap:wrap}
.pa-help-thumb .chip{font-size:10px;padding:2px 7px;border-radius:7px;border:1px solid var(--hair,rgba(28,24,16,.09));background:#fff;color:var(--ink)}
.pa-help-thumb .chip.on{border:1.5px solid var(--accent);background:var(--accent-wash);color:var(--accent);font-weight:500}
.pa-help-thumb .chip .rec{font-size:9px;margin-left:3px;border:1px solid rgba(0,113,227,.4);border-radius:4px;padding:0 3px}
.pa-help-thumb.t2 .inp{margin-top:6px;font-size:9.5px;color:#9A978F;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:6px;padding:3px 7px;background:#fff}
.pa-help-thumb.t3{display:flex;flex-direction:column}
.pa-help-thumb.t3 .done{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--ink-2);padding:3px 2px}
.pa-help-thumb.t3 .done .v3-ic{width:11px;height:11px;color:var(--green,#12805C)}
.pa-help-thumb.t3 .card{margin-top:6px;flex:1;background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:10px;padding:8px 10px}
.pa-help-thumb.t3 .ct{display:flex;align-items:center;font-size:11px;font-weight:600;color:var(--ink)}
.pa-help-thumb.t3 .tag{font-size:9px;color:var(--coral,#B94E26);background:var(--coral-wash,#FBECE4);border-radius:5px;padding:0 5px;margin-left:6px;font-weight:400}
.pa-help-thumb.t3 .lines{margin-top:5px;display:grid;gap:3px}
.pa-help-thumb.t3 .lines i{display:block;height:4px;border-radius:2px;background:var(--sunk,#EFEDE7)}
.pa-help-thumb.t3 .sign{display:flex;align-items:center;gap:6px;margin-top:8px}
.pa-help-thumb.t3 .sb{font-size:10.5px;color:#fff;background:var(--accent);border-radius:6px;padding:4px 10px;white-space:nowrap}
.pa-help-thumb.t3 .btn-ghost-mini{font-size:10.5px;color:var(--accent);white-space:nowrap}
.pa-help-thumb.t3 .gate-note{margin-top:8px;font-size:10px;color:var(--ink-2);display:flex;align-items:center;gap:5px}
.pa-help-thumb.t3 .gate-note .v3-ic{width:11px;height:11px}
.pa-help-cta{display:flex;align-items:center;gap:12px;margin-top:20px;flex-wrap:wrap}
.pa-help-cta .pa-primary,.pa-help-cta .pa-ghost{font-size:13px;padding:7px 16px;border-radius:9px}
.pa-help-cta .note{font-size:12px;color:var(--ink-2)}
.pa-help-fold{margin-top:18px;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:12px;background:rgba(255,255,255,.7)}
.pa-help-fold .fold-h{display:flex;align-items:center;gap:8px;padding:11px 16px;font:inherit;font-size:13px;color:var(--ink);width:100%;background:transparent;border:0;cursor:pointer;text-align:left}
.pa-help-fold .chev{display:inline-flex;width:14px;color:var(--ink-2);transition:transform .15s ease}
.pa-help-fold .chev.open{transform:rotate(90deg)}
.pa-help-fold .mini-flow{margin-left:8px;font-size:12px;color:var(--ink-2);flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pa-help-fold .rt{margin-left:auto;font-size:11.5px;color:var(--ink-2);flex:0 0 auto}
.pa-help-fold .flow-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 18px;padding:2px 16px 14px;font-size:12px;color:var(--ink-2)}
.pa-help-fold .flow-grid b{color:var(--ink);font-weight:600;margin-right:8px}
.pa-help-link{margin-top:14px;display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--ink-2);flex-wrap:wrap}
.pa-help-link .lnk{display:inline-flex;align-items:center;gap:5px;color:var(--accent);font-weight:500;font:inherit;font-size:12.5px;background:transparent;border:0;padding:0;cursor:pointer}
.pa-help-link .lnk .v3-ic{color:var(--accent);width:14px;height:14px}
.pa-help-disc{margin-top:14px;font-size:11.5px;color:var(--ink-2);line-height:1.6}
.pa-help-author{display:flex;gap:18px;align-items:flex-start;background:var(--card,#fff);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:16px;padding:18px 20px;box-shadow:0 1px 2px rgba(28,24,16,.04)}
.pa-help-author .avatar{width:64px;height:64px;border-radius:15px;flex:0 0 auto;object-fit:cover;background:#111}
.pa-help-author .main{flex:1;min-width:0}
.pa-help-author .a-name{display:flex;align-items:center;gap:10px}
.pa-help-author .a-name b{font-size:18px;font-weight:700;color:var(--ink)}
.pa-help-author .a-role{font-size:11.5px;color:var(--accent);background:var(--accent-wash);border-radius:6px;padding:1px 8px}
.pa-help-author .a-quote{font-size:13.5px;line-height:1.7;margin-top:6px;color:var(--ink)}
.pa-help-author .a-meta{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.pa-help-author .meta{font-size:11.5px;color:var(--ink-2);background:var(--sunk,#EFEDE7);border-radius:6px;padding:2px 8px}
.pa-help-author .meta b{color:var(--ink);font-weight:500;font-family:var(--mono)}
.pa-help-author .a-promise{margin-left:auto;flex:0 0 auto;width:250px;border-left:1px solid var(--hair,rgba(28,24,16,.09));padding-left:18px;font-size:12px;color:var(--ink-2);line-height:1.65}
.pa-help-author .a-promise b{display:block;color:var(--ink);font-weight:600;font-size:12.5px;margin-bottom:2px}
.pa-help-sec{display:flex;align-items:baseline;gap:10px;margin-top:20px;flex-wrap:wrap}
.pa-help-sec h2{font-size:15px;font-weight:600;margin:0;color:var(--ink)}
.pa-help-sec span{font-size:12px;color:var(--ink-2)}
.pa-help-intents{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:10px}
.pa-help-intents .intent{display:flex;gap:10px;align-items:flex-start;background:var(--card,#fff);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:12px;padding:12px 14px;text-align:left;font:inherit;color:inherit;cursor:pointer;width:100%}
.pa-help-intents .intent.on{border:1.5px solid var(--accent);background:var(--accent-wash);padding:11.5px 13.5px}
.pa-help-intents .ii{width:30px;height:30px;border-radius:9px;background:var(--sunk,#EFEDE7);display:flex;align-items:center;justify-content:center;flex:0 0 auto;color:var(--ink-2)}
.pa-help-intents .intent.on .ii{background:#fff;color:var(--accent)}
.pa-help-intents .ii .v3-ic{width:16px;height:16px}
.pa-help-intents b{font-size:13.5px;font-weight:600;display:block;line-height:1.4;color:var(--ink)}
.pa-help-intents p{font-size:11.5px;color:var(--ink-2);line-height:1.5;margin:1px 0 0}
.pa-help-intents .tick{margin-left:auto;color:var(--accent);font-size:11px;font-weight:600;flex:0 0 auto}
.pa-help-cols{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;margin-top:14px}
.pa-help-cols .panel{background:var(--card,#fff);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:12px;padding:14px 16px;min-width:0}
.pa-help-cols .panel-h{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;color:var(--ink)}
.pa-help-cols .panel-h .rt{margin-left:auto;font-size:11.5px;color:var(--ink-2);font-weight:400}
.pa-help-cols .tmpl{margin-top:10px;width:100%;box-sizing:border-box;background:var(--paper,#F6F5F2);border:1px solid var(--hair-2,rgba(28,24,16,.05));border-radius:8px;padding:10px 12px;font:inherit;font-size:12.5px;line-height:1.85;color:var(--ink);resize:vertical;min-height:140px}
.pa-help-cols .tmpl.fallback{min-height:160px;font-family:var(--mono);font-size:11.5px}
.pa-help-cols .send{margin-top:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pa-help-cols .send .pa-primary,.pa-help-cols .send .pa-ghost{display:inline-flex;align-items:center;gap:6px;font-size:13px;padding:7px 14px;border-radius:9px}
.pa-help-cols .send .v3-ic{width:14px;height:14px}
.pa-help-cols .send .pa-primary .v3-ic{color:#fff}
.pa-help-cols .send-note{margin-top:10px;font-size:12px;color:var(--ink-2);line-height:1.65;background:var(--paper,#F6F5F2);border-radius:8px;padding:8px 12px}
.pa-help-cols .send-note b{color:var(--ink);font-weight:500}
.pa-help-cols .copy-note{margin-top:8px;font-size:12px;color:var(--green,#12805C)}
.pa-help-cols .diag-btn{margin-top:10px;display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:12.5px;font-weight:500;color:var(--accent);border:1px solid rgba(0,113,227,.35);background:var(--accent-wash);border-radius:8px;padding:5px 12px;cursor:pointer}
.pa-help-cols .diag-btn .v3-ic{color:var(--accent);width:14px;height:14px}
.pa-help-cols .diag{margin-top:10px;border:1px dashed var(--hair,rgba(28,24,16,.09));border-radius:8px;padding:8px 12px;font-family:var(--mono);font-size:11.5px;line-height:1.8;color:var(--ink);white-space:pre-wrap;margin-bottom:0}
.pa-help-cols .diag.empty{color:var(--ink-2);font-family:inherit}
.pa-help-cols .priv{margin-top:10px;display:grid;gap:4px;font-size:11.5px;line-height:1.6;color:var(--ink)}
.pa-help-cols .priv div{display:flex;gap:6px;align-items:flex-start}
.pa-help-cols .priv .ok{color:var(--green,#12805C);flex:0 0 auto}
.pa-help-cols .priv .no{color:var(--coral,#B94E26);flex:0 0 auto}
@media (max-width:980px){
  .pa-help-steps,.pa-help-intents,.pa-help-cols,.pa-help-fold .flow-grid{grid-template-columns:1fr}
  .pa-help-author{flex-direction:column}
  .pa-help-author .a-promise{width:auto;margin-left:0;border-left:0;padding-left:0;border-top:1px solid var(--hair,rgba(28,24,16,.09));padding-top:12px}
  .pa-help-thumb{height:auto;min-height:180px}
  .v3-top .v3-stage-note{display:none}
}
html[data-theme="dark"] .pa-help-step,
html.dark .pa-help-step,
html[data-theme="dark"] .pa-help-author,
html.dark .pa-help-author,
html[data-theme="dark"] .pa-help-cols .panel,
html.dark .pa-help-cols .panel,
html[data-theme="dark"] .pa-help-intents .intent,
html.dark .pa-help-intents .intent,
html[data-theme="dark"] .v3-side .pa-help-tip,
html.dark .v3-side .pa-help-tip{background:rgba(56,56,63,.45);border-color:rgba(255,255,255,.09)}
html[data-theme="dark"] .pa-help-fold,
html.dark .pa-help-fold{background:rgba(40,40,45,.55)}
html[data-theme="dark"] .pa-help-thumb,
html.dark .pa-help-thumb{background:rgba(30,30,34,.7);border-color:rgba(255,255,255,.08)}
html[data-theme="dark"] .pa-help-thumb.t1 .box,
html.dark .pa-help-thumb.t1 .box,
html[data-theme="dark"] .pa-help-thumb.t2 .card,
html.dark .pa-help-thumb.t2 .card,
html[data-theme="dark"] .pa-help-thumb.t3 .card,
html.dark .pa-help-thumb.t3 .card,
html[data-theme="dark"] .pa-help-thumb .side-mini,
html.dark .pa-help-thumb .side-mini,
html[data-theme="dark"] .pa-help-thumb .chip,
html.dark .pa-help-thumb .chip,
html[data-theme="dark"] .pa-help-thumb.t2 .inp,
html.dark .pa-help-thumb.t2 .inp,
html[data-theme="dark"] .pa-help-intents .intent.on .ii,
html.dark .pa-help-intents .intent.on .ii{background:rgba(40,40,45,.92);border-color:rgba(255,255,255,.12);color:var(--ink)}
html[data-theme="dark"] .pa-help-cols .tmpl,
html.dark .pa-help-cols .tmpl,
html[data-theme="dark"] .pa-help-cols .send-note,
html.dark .pa-help-cols .send-note{background:rgba(30,30,34,.7);border-color:rgba(255,255,255,.08);color:var(--ink)}
html[data-theme="dark"] .pa-banner .pa-banner-fb,
html.dark .pa-banner .pa-banner-fb{background:rgba(40,40,45,.92)}

/* === VAULT_PAGE_LAYOUT === */
.pa-vault-parts{display:contents}
.v3-page .pa-pane.pa-vault-page{display:flex;flex-direction:column;gap:0}
.pa-vault-page > .pa-vault-parts > .pa-vault-intro{order:1}
.pa-vault-page > .pa-vault-parts > .pa-vault-quick{order:2}
.pa-vault-page > .pa-mail-card{order:3}
.pa-vault-page > .pa-vault-parts > .pa-vault-audit{order:4}
.v3-main .pa-pane.pa-vault-page{height:100%!important;max-height:100%!important;min-height:0!important;overflow-y:auto!important;box-sizing:border-box!important}
/* 卡片底色原本是半透明白，外阴影会透进卡片里；改成不透明白，阴影才落在卡片外面，有悬浮感 */
.v3-page .pa-vault-page > .pa-mail-card,
.pa-vault-page > .pa-mail-card{
  background:#FFFFFF;
  box-shadow:0 1px 2px rgba(28,24,16,.06),0 10px 22px -8px rgba(28,24,16,.16),0 26px 50px -16px rgba(28,24,16,.22);
  border-color:rgba(28,24,16,.06);
}
html[data-theme="dark"] .v3-page .pa-vault-page > .pa-mail-card{box-shadow:0 2px 4px rgba(0,0,0,.3),0 16px 34px -12px rgba(0,0,0,.55)}
.v3-page .pa-vault-page .pa-mail-card > .pa-sec-h.pa-mail-title{font-size:17px;font-weight:700;color:var(--ink);letter-spacing:.01em;padding-bottom:12px}
.pa-vault-page .pa-mail-card > .pa-sec-h.pa-mail-title{font-size:17px;font-weight:700}

/* === CNIPA_BULK_GUIDE === 数据页下方的国知局下载导入教程 */
.pa-bulk-guide{margin-top:26px;padding-top:22px;border-top:1px solid var(--hair,rgba(28,24,16,.09));width:min(900px,100%);margin-left:auto;margin-right:auto;overflow:visible}
.pa-bulk-guide .pa-help-content{padding-top:0}
.pa-bulk-guide .pa-help-thumb{display:flex;flex-direction:column;gap:6px}
.pa-bulk-guide .cn-folder{background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px}
.pa-bulk-guide .cn-fh{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:600;color:var(--ink);padding-bottom:5px;border-bottom:1px solid var(--hair-2,rgba(28,24,16,.05));font-family:var(--mono)}
.pa-bulk-guide .cn-folder-ic{width:14px;height:10px;border-radius:2px;background:#F2C14E;position:relative;flex:0 0 auto}
.pa-bulk-guide .cn-folder-ic::before{content:'';position:absolute;left:0;top:-3px;width:6px;height:4px;border-radius:2px 2px 0 0;background:#F2C14E}
.pa-bulk-guide .cn-file{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--ink)}
.pa-bulk-guide .cn-ic{font-size:8px;font-weight:700;color:#fff;background:#8A8790;border-radius:3px;padding:1px 4px;letter-spacing:.3px}
.pa-bulk-guide .cn-ic.tail{background:var(--accent)}
.pa-bulk-guide .cn-name{font-family:var(--mono);flex:1;min-width:0}
.pa-bulk-guide .cn-kind{font-size:9.5px;color:var(--ink-2)}
.pa-bulk-guide .cn-dots{font-size:11px;color:var(--ink-2);line-height:.6;padding-left:4px}
.pa-bulk-guide .cn-ok,.pa-bulk-guide .cn-done{margin-top:auto;font-size:10.5px;white-space:nowrap;color:var(--green,#12805C);background:rgba(18,128,92,.08);border-radius:7px;padding:5px 8px}
.pa-bulk-guide .cn-kicker{font-size:9px;letter-spacing:.08em;color:var(--ink-2)}
.pa-bulk-guide .cn-title{font-size:13px;font-weight:600;color:var(--ink)}
.pa-bulk-guide .cn-meta{font-size:10px;color:var(--ink-2);margin-bottom:4px}
.pa-bulk-guide .cn-row{display:flex;align-items:center;gap:6px}
.pa-bulk-guide .cn-input{flex:1;min-width:0;font-size:10.5px;color:var(--ink);background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:7px;padding:5px 8px;font-family:var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-bulk-guide .cn-limit{width:26px;text-align:center;font-size:10.5px;color:var(--ink);background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:7px;padding:5px 0}
.pa-bulk-guide .cn-btn{font-size:10.5px;color:#fff;background:var(--accent);border-radius:7px;padding:5px 10px;white-space:nowrap}
.pa-bulk-guide .cn-hint{display:flex;justify-content:space-between;font-size:9.5px;color:var(--accent);padding:0 2px}
.pa-bulk-guide .cn-hint span:nth-child(2){margin-left:auto;margin-right:8px}
.pa-bulk-guide .cn-hit{background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:9px;padding:7px 9px}
.pa-bulk-guide .cn-hit-h{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--ink)}
.pa-bulk-guide .cn-hit-h b{font-family:var(--mono);font-size:10px;white-space:nowrap}
.pa-bulk-guide .cn-hit-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pa-bulk-guide .cn-mini{font-size:9.5px;color:var(--ink);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:6px;padding:2px 7px;background:#fff;white-space:nowrap}
.pa-bulk-guide .cn-lines{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.pa-bulk-guide .cn-lines i{display:block;height:4px;border-radius:2px;background:var(--sunk,#EFEDE7)}
.pa-bulk-guide .cn-case{margin-top:auto}
html[data-theme="dark"] .pa-bulk-guide .cn-folder,
html.dark .pa-bulk-guide .cn-folder,
html[data-theme="dark"] .pa-bulk-guide .cn-input,
html.dark .pa-bulk-guide .cn-input,
html[data-theme="dark"] .pa-bulk-guide .cn-limit,
html.dark .pa-bulk-guide .cn-limit,
html[data-theme="dark"] .pa-bulk-guide .cn-hit,
html.dark .pa-bulk-guide .cn-hit,
html[data-theme="dark"] .pa-bulk-guide .cn-mini,
html.dark .pa-bulk-guide .cn-mini{background:rgba(56,56,63,.6);border-color:rgba(255,255,255,.1)}

/* === VAULT_MAIL_GUIDE === 密码箱页：用发信账户 / IMAP 收信教程替换「快速添加」 */
.pa-vault-page > .pa-vault-parts > .pa-mail-guide{order:2;width:100%;overflow:visible;margin:4px 0 18px}
.pa-mail-guide .pa-help-content{width:100%;padding:14px 0 0}
.pa-mail-guide .pa-help-thumb{display:flex;flex-direction:column;gap:8px;height:236px}
.pa-mail-guide .ml-card{background:#fff;border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:7px}
.pa-mail-guide .ml-h{display:flex;align-items:center;font-size:12px;font-weight:700;color:var(--ink)}
.pa-mail-guide .ml-badge{margin-left:auto;font-size:9.5px;font-weight:500;color:var(--green,#12805C);background:rgba(18,128,92,.1);border-radius:999px;padding:1px 7px}
.pa-mail-guide .ml-count{margin-left:auto;font-size:9.5px;font-weight:400;color:var(--ink-2)}
.pa-mail-guide .ml-grid3{display:grid;grid-template-columns:1.3fr .9fr 1.1fr;gap:6px}
.pa-mail-guide .ml-grid2{display:grid;grid-template-columns:1.3fr 1fr;gap:6px}
.pa-mail-guide .ml-row{display:flex;gap:6px;align-items:center}
.pa-mail-guide .ml-fld{display:flex;flex-direction:column;gap:3px;min-width:0}
.pa-mail-guide .ml-k{font-size:9px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-mail-guide .ml-v{display:block;font-size:10px;color:var(--ink);background:var(--paper,#F6F5F2);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:6px;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1}
.pa-mail-guide .ml-v.muted{color:#9A978F}
.pa-mail-guide .ml-btns{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.pa-mail-guide .ml-btn{font-size:9.5px;color:#fff;background:var(--accent);border-radius:6px;padding:3px 8px;white-space:nowrap}
.pa-mail-guide .ml-ghost{font-size:9.5px;color:var(--ink);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:6px;padding:3px 8px;background:#fff;white-space:nowrap}
.pa-mail-guide .ml-chips{display:flex;gap:5px;flex-wrap:wrap}
.pa-mail-guide .ml-chip{font-size:9.5px;color:var(--ink);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:999px;padding:2px 8px;background:var(--paper,#F6F5F2)}
.pa-mail-guide .ml-ok{margin-top:auto;font-size:10.5px;color:var(--green,#12805C);background:rgba(18,128,92,.08);border-radius:7px;padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html[data-theme="dark"] .pa-mail-guide .ml-card,
html.dark .pa-mail-guide .ml-card,
html[data-theme="dark"] .pa-mail-guide .ml-ghost,
html.dark .pa-mail-guide .ml-ghost{background:rgba(56,56,63,.6);border-color:rgba(255,255,255,.1)}

.pa-mail-guide .ml-line{display:flex;align-items:center;gap:8px}
.pa-mail-guide .ml-lk{flex:0 0 64px;font-size:10px;color:var(--ink-2);white-space:nowrap}
.pa-mail-guide .ml-lv{flex:1;min-width:0;font-size:10.5px;color:var(--ink);background:var(--paper,#F6F5F2);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:6px;padding:3px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-mail-guide .ml-lv.muted{color:#9A978F}

.pa-mail-guide .ml-flow{gap:3px;flex:1;justify-content:center}
.pa-mail-guide .ml-node{display:flex;align-items:baseline;justify-content:space-between;gap:6px;background:var(--paper,#F6F5F2);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:7px;padding:5px 8px;min-width:0}
.pa-mail-guide .ml-nt{font-size:10.5px;font-weight:700;color:var(--ink);white-space:nowrap}
.pa-mail-guide .ml-ns{font-size:9.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-mail-guide .ml-arrow{display:flex;align-items:center;gap:6px;padding:0 4px 0 10px;line-height:1.2}
.pa-mail-guide .ml-arrow span{font-size:11px;color:var(--accent)}
.pa-mail-guide .ml-arrow em{font-style:normal;font-size:9.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-mail-guide .ml-gate{display:grid;grid-template-columns:16px 1fr;column-gap:6px;row-gap:1px;align-items:center;background:var(--paper,#F6F5F2);border:1px solid var(--hair,rgba(28,24,16,.09));border-radius:7px;padding:6px 8px}
.pa-mail-guide .ml-gn{grid-row:1/3;width:16px;height:16px;border-radius:50%;background:var(--accent);color:#fff;font-size:9.5px;display:flex;align-items:center;justify-content:center}
.pa-mail-guide .ml-gt{font-size:10.5px;font-weight:700;color:var(--ink)}
.pa-mail-guide .ml-gs{font-size:9.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pa-mail-guide .ml-drop{font-size:10px;color:#9A5B12;background:#FFF7E8;border:.5px solid rgba(180,120,20,.3);border-radius:7px;padding:5px 8px;text-align:center}
`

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
        book: 'M8 4.2C6.8 3.2 5 3 2.6 3.2v9.2C5 12.2 6.8 12.4 8 13.4c1.2-1 3-1.2 5.4-1V3.2C11 3 9.2 3.2 8 4.2zM8 4.2v9.2',
        chat: 'M3 3.4h10v7.2H7.2L4.4 13v-2.4H3z',
        check: 'M3.5 8.3 6.5 11l6-6.5',
        bug: 'M5 6.5a3 3 0 0 1 6 0V10a3 3 0 0 1-6 0zM8 6.5V13M2.6 8h2.4M11 8h2.4M3.2 4.6l1.9 1.6M12.8 4.6 10.9 6.2M3.4 12.4l1.8-1.4M12.6 12.4l-1.8-1.4',
        bulb: 'M8 2.2a4 4 0 0 0-2.3 7.3c.5.4.8.9.8 1.5h3c0-.6.3-1.1.8-1.5A4 4 0 0 0 8 2.2zM6.6 13.4h2.8',
        copy: 'M5.5 5.5h7.5v7.5H5.5zM3 10.5V3h7.5',
        external: 'M9 3h4v4M13 3 7.5 8.5M11.5 9.5V13h-8.5V4.5H6.5',
        shield: 'M8 2.2 3.2 4v3.8c0 3 2 5.2 4.8 6 2.8-.8 4.8-3 4.8-6V4zM5.9 8l1.5 1.5 2.8-3',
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

    /* ============================================================ help panes
       「使用教程」与「联系我」。仓库已公开，「去 GitHub 提 Issue」已打开。 */

    const PLUGIN_VERSION = '0.13.3'
    const PLUGIN_BUILD = 'BP b156'
    const PLUGIN_REPO = 'BJwang01/patent-bot-dsh'
    const HELP_TUTORIAL_SEEN_KEY = 'pa-help-tutorial-seen'
    /** 仓库已公开，放出「去 GitHub 提 Issue」。 */
    const SHOW_GITHUB_ISSUE_BUTTON = true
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

    if (typeof window !== 'undefined' && window.__PA_TEST__) {
      window.__PA_COMPONENTS__ = { NineFormCard, QuestionsCard, AssessmentCard, DisclosurePane, DocumentCard, SendCard, SearchCard, StageRail, BulkPane, computeStage, cardsForStage, unwrapArtifact, LauncherPane, WorkbenchPage, Section, InboxCard, ComposerBar, ChatBubbles, AgentReply, RunProgress, MailInboxPane, CasePane, BoardPane, KernelPane, AmbientPane, VaultPanel, MailPanel, ImapPanel, TutorialPane, ContactPane, Section }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const layout = ctx.get('layout')
        if (layout && typeof layout.selectPanel === 'function') {
          selectPanel = panelId => layout.selectPanel(panelId)
        }
        ctx.effect(() => {
          const offMain = ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main', key: 'patent-agent',
          }, PanelRoot))
          const offNav = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: 'patent-agent', order: 20, label: () => '专利智能体',
          }, PatentIcon))
          const offSection = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: 'patent-agent', order: 32, label: () => '专利智能体',
          }, Section))
          return () => { offMain(); offNav(); offSection() }
        }, 'patent-agent ui')
      },
    }
  },
})
