# PixelSpace 手機版

```space-style
@media screen and (max-width: 600px) {
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] {
    .jkb-dashboard { padding-bottom:calc(16px + env(safe-area-inset-bottom,0px)); }
    .jkb-dashboard .jkb-hero { grid-template-columns:minmax(0,1fr) 105px; gap:2px 6px; padding:10px 0 12px; }
    .jkb-hero h1 { margin:0; font-size:22px; line-height:1.3; overflow-wrap:anywhere; }
    .jkb-hero .jkb-subtitle { font-size:13px; margin:0; overflow-wrap:anywhere; }
    .jkb-hero .jkb-pixel-scene { grid-column:2; grid-row:1 / 3; margin:0; zoom:.7; align-self:center; }
    .jkb-hero .jkb-actions { grid-row:3; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; margin-top:8px; }
    .jkb-actions .jkb-action { padding:6px 3px; min-width:0; font-size:14px; white-space:normal; overflow-wrap:anywhere; }
    .jkb-dashboard .jkb-summary-row { grid-template-columns:minmax(0,1fr) 30%; margin:12px 0; gap:6px; }
    .jkb-summary-row .jkb-stats { gap:6px; }
    .jkb-stats .jkb-stat { padding:8px 5px; font-size:12px; overflow-wrap:anywhere; }
    .jkb-stat .jkb-stat-value { font-size:22px; }
    .jkb-summary-row .jkb-westie-scene { min-height:86px; }
    .ps-projects .pt-top { flex-wrap:wrap; }
    .pt-top .pt-actions { flex:1 1 100%; justify-content:flex-start; }
    .pt-top .pt-actions button { flex:1 0 auto; }
    .jkb-dashboard button:not(.psw-heat button), .psw-row button, .pt-dialog button,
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
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] {
    #sb-editor > .cm-editor { font-size:var(--ps-text-size,min(var(--editor-font-size),max(15px,calc(var(--editor-font-size) - 1px)))); }
    .jkb-dashboard .jkb-hero h1, .jkb-dashboard .jkb-stat :is(strong,.jkb-stat-value) { font-size:20px; }
    .jkb-dashboard h2 { font-size:16px; }
    .jkb-dashboard :is(.jkb-folder-title,.jfi-file) { font-size:14px; }
    .jkb-dashboard .jkb-actions button { font-size:13px; }
    .jkb-dashboard .jfi-card > button.jkb-note:first-child { height:auto; min-height:56px; }
    #psx-studio button span { font-size:20px; }
    .psx-studio-panel { font-size:14px; }
  }
}
```
