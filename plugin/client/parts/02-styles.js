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
