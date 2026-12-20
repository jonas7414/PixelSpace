# CorgiSpace 手機版

```space-style
@media screen and (max-width: 600px) {
  html[data-sb-theme^="Library/Jonas/CorgiSpace/"] {
    .corgispace-dashboard { padding-bottom:calc(16px + env(safe-area-inset-bottom,0px)); }
    .corgispace-dashboard .corgispace-hero { grid-template-columns:minmax(0,1fr) 35%; gap:6px; padding-bottom:10px; align-items:stretch; }
    .corgispace-hero .corgispace-stats { gap:6px; }
    .corgispace-stats .corgispace-stat { padding:10px 5px; font-size:13px; overflow-wrap:anywhere; display:grid; align-content:center; }
    .corgispace-stat strong { font-size:22px; }
    .corgispace-hero .corgispace-scene { height:108px; box-sizing:border-box; }
    .corgispace-hero .corgispace-room { zoom:.6; }
    .corgispace-dashboard .corgispace-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; margin:10px 0; }
    .corgispace-actions .corgispace-button { padding:6px 3px; min-width:0; font-size:14px; white-space:normal; overflow-wrap:anywhere; }
    .ps-projects .pt-top { flex-wrap:wrap; }
    .pt-top .pt-actions { flex:1 1 100%; justify-content:flex-start; }
    .pt-top .pt-actions button { flex:1 0 auto; }
    .corgispace-dashboard button:not(.psw-heat button), .psw-row button, .pt-dialog button,
    .psw-tabs.psw-row button, .ps-write-row :is(button,select), .ps-write-menu button { min-height:44px; }
    .ps-projects button.pt-more, .psw-tabs.psw-row button, .ps-write-row :is(button,select) { min-width:44px; }
    .pt-items label { min-height:44px; box-sizing:border-box; }
    .pt-items input[type=checkbox] { width:21px; height:21px; }
    .ps-write-row, .psw-tabs.psw-row { padding:2px 4px; }
    .psw-heat { grid-auto-columns:minmax(0,1fr); max-width:100%; }
    .psw-heat button { width:100%; aspect-ratio:1; }
    .psw-tabs .psw-tab-list { flex:1 1 auto; }
    .psw-tab-list, .ps-write-row { scroll-padding-inline:8px; }
    :is(.pt-dialog,.ps-write-menu,.ps-writing-options,.ps-projects) :is(input,textarea,select) { font-size:16px; }
    dialog.pt-dialog { max-width:calc(100vw - 24px); max-height:85dvh; box-sizing:border-box; overflow:auto; }
  }
}
@media screen and (max-width:600px) {
  html[data-sb-theme^="Library/Jonas/CorgiSpace/"] {
    #sb-editor > .cm-editor { font-size:var(--ps-text-size,min(var(--editor-font-size),max(15px,calc(var(--editor-font-size) - 1px)))); }
    .corgispace-dashboard .corgispace-hero h1, .corgispace-dashboard .corgispace-stat :is(strong,.corgispace-stat-value) { font-size:20px; }
    .corgispace-dashboard h2 { font-size:16px; }
    .corgispace-dashboard :is(.corgispace-folder-title,.jfi-file) { font-size:14px; }
    .corgispace-dashboard .corgispace-actions button { font-size:13px; }
    .corgispace-dashboard .jfi-card > button.corgispace-note:first-child { height:auto; min-height:56px; }
    #csx-studio button span { font-size:20px; }
    .csx-studio-panel { font-size:14px; }
  }
}
```
