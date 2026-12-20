# CorgiSpace Theme Studio

Run **CorgiSpace: Theme Studio** or use the mobile settings button. Options are stored on this device. Folder accents follow dashboard order. Tags use prefixes 重要/urgent, 生活/life, 學習/learn and 待整理/todo. Native admonitions such as > [!TIP] use theme colors.

```space-lua
if not js or not js.window then return end
local win=js.window
local doc=win.document
local key="CorgiSpace.studio.v1"
local id="csx-studio"
local function tr(zh,en)
  return corgiSpace.tr and corgiSpace.tr(zh,en) or zh
end
local function prefs()
  local p=clientStore.get(key)
  return type(p)=="table" and p or {}
end
local options={
  {"dock","手機底部導覽","Mobile navigation"},
  {"folders","資料夾色條","Folder accents"},
  {"tags","彩色標籤","Tag colors"},
  {"alerts","提示區塊","Callouts"},
  {"compact","緊湊首頁","Compact dashboard"}
}
local function apply(p)
  for _,v in ipairs(options) do
    local enabled=p[v[1]]
    if enabled==nil then enabled=v[1]~="compact" end
    doc.documentElement.classList.toggle(id.."-"..v[1],enabled)
  end
end
local function studio()
  local panel
  local p=prefs()
  panel=dom.dialog{class=id.."-panel",["aria-label"]="Theme Studio",
    onclose=function() panel.remove() end,dom.strong{"Theme Studio"}}
  for _,v in ipairs(options) do
    local name=v[1]
    local check=dom.input{type="checkbox"}
    check.checked=doc.documentElement.classList.contains(id.."-"..name)
    check.onchange=function()
      p[name]=check.checked
      clientStore.set(key,p)
      apply(p)
    end
    panel.appendChild(dom.label{check,tr(v[2],v[3])})
  end
  panel.appendChild(dom.button{type="button",onclick=function()
    panel.close()
    editor.invokeCommand("Theme: Toggle Light/Dark")
  end,tr("切換深淺色","Toggle light/dark")})
  panel.appendChild(dom.button{type="button",onclick=function() panel.close() end,tr("完成","Done")})
  doc.body.appendChild(panel)
  panel.showModal()
end
local function mount()
  local root=doc.querySelector("#sb-root")
  if not root then return end
  local old=doc.getElementById(id)
  if old then old.remove() end
  apply(prefs())
  local paths={
    Home="M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
    Folders="M3 6a1 1 0 0 1 1-1h6l2 2h8a1 1 0 0 1 1 1v11H3Z M3 10h18",
    New="M5 12h14M12 5v14",
    Search="M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6",
    Style="M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z"
  }
  local function item(zh,en,action)
    local ns="http://www.w3.org/2000/svg"
    local svg=doc.createElementNS(ns,"svg")
    svg.setAttribute("viewBox","0 0 24 24")
    local path=doc.createElementNS(ns,"path")
    path.setAttribute("d",paths[en])
    svg.appendChild(path)
    return dom.button{type="button",onclick=action,dom.span{["aria-hidden"]="true",svg},dom.text(tr(zh,en))}
  end
  local bar=dom.nav{id=id,["aria-label"]="CorgiSpace",
    item("首頁","Home",function() corgiSpace.openHome() end),
    item("資料夾","Folders",function() editor.invokeCommand("Navigate: Tree") end),
    item("新增","New",function() corgiSpace.addChild("",false) end),
    item("搜尋","Search",function() editor.invokeCommand("Space: Search") end),
    item("外觀","Style",studio)}
  root.appendChild(bar)
  local view=win.visualViewport
  if view then
    local function resize()
      if not bar.isConnected then view.removeEventListener("resize",resize) return end
      bar.hidden=win.innerHeight-view.height>130
    end
    view.addEventListener("resize",resize)
    resize()
  end
end
command.define{name="CorgiSpace: Theme Studio",run=studio}
event.listen{name="system:ready",run=mount}
if win.client and win.client.systemReady then mount() end
```

```space-style
#csx-studio { display:none; }
.csx-studio-panel {
  background:var(--root-background-color); color:var(--root-color);
  border:1px solid var(--ui-surface-border-color); border-radius:14px;
  width:min(320px,84vw); max-height:80dvh; overflow:auto; padding:18px; box-sizing:border-box;
  font:15px/1.5 var(--ui-font);
}
.csx-studio-panel::backdrop { background:#0006; }
.csx-studio-panel label { display:flex; gap:10px; align-items:center; min-height:46px; cursor:pointer; }
.csx-studio-panel input { width:20px; height:20px; accent-color:var(--ui-accent-color); }
.csx-studio-panel button { width:100%; min-height:44px; margin-top:6px; font:inherit; color:inherit; background:var(--subtle-background-color); border:0; border-radius:8px; }
@media screen and (max-width:600px) {
  html[data-sb-theme^="Library/Jonas/CorgiSpace/"].csx-studio-dock #csx-studio:not([hidden]) {
    display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); flex:none;
    background:var(--root-background-color); border-top:1px solid var(--ui-surface-border-color);
    padding:3px 4px max(3px,env(safe-area-inset-bottom));
  }
  #csx-studio button { display:grid; place-items:center; min-width:0; min-height:50px; padding:2px 0; font:12px/1.2 var(--ui-font); background:transparent; color:var(--root-color); border:0; border-radius:8px; }
  #csx-studio svg { display:block; width:1em; height:1em; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
  #csx-studio span { font:22px/1 system-ui; color:var(--ui-accent-color); }
  #csx-studio button:nth-child(3) span { background:var(--ui-accent-strong-color); color:var(--ui-accent-strong-contrast-color); padding:2px 9px; border-radius:10px; }
  #csx-studio button:active { background:var(--subtle-background-color); }
}
html[data-sb-theme^="Library/Jonas/CorgiSpace/"] {
  &.csx-studio-folders .jfi-card .corgispace-folder { border-inline-start:4px solid var(--tone-info); }
  &.csx-studio-folders .jfi-card:nth-child(4n+2) .corgispace-folder { border-inline-start-color:var(--tone-success); }
  &.csx-studio-folders .jfi-card:nth-child(4n+3) .corgispace-folder { border-inline-start-color:var(--tone-warning); }
  &.csx-studio-folders .jfi-card:nth-child(4n) .corgispace-folder { border-inline-start-color:var(--tone-accent); }
  &.csx-studio-tags #sb-main .cm-editor .sb-hashtag[data-tag-name] {
    --studio-tone:var(--tone-info);
    color:var(--root-color); background:color-mix(in srgb,var(--studio-tone) 20%,var(--root-background-color));
    box-shadow:inset 0 -2px var(--studio-tone); border-radius:5px;
    &:is([data-tag-name^="重要"],[data-tag-name^="urgent" i]) { --studio-tone:var(--tone-danger); }
    &:is([data-tag-name^="生活"],[data-tag-name^="life" i]) { --studio-tone:var(--tone-success); }
    &:is([data-tag-name^="學習"],[data-tag-name^="learn" i]) { --studio-tone:var(--tone-accent); }
    &:is([data-tag-name^="待整理"],[data-tag-name^="todo" i]) { --studio-tone:var(--tone-warning); }
  }
  &.csx-studio-alerts #sb-main .cm-editor .sb-admonition {
    --studio-tone:var(--tone-info);
    border-inline-start:4px solid var(--studio-tone);
    background:color-mix(in srgb,var(--studio-tone) 10%,var(--root-background-color));
    &:is([admonition="warning" i],[admonition="caution" i]) { --studio-tone:var(--tone-warning); }
    &:is([admonition="tip" i],[admonition="success" i]) { --studio-tone:var(--tone-success); }
    &:is([admonition="danger" i],[admonition="error" i]) { --studio-tone:var(--tone-danger); }
    &[admonition="important" i] { --studio-tone:var(--tone-accent); }
  }
  &.csx-studio-compact .corgispace-dashboard :is(.corgispace-hero,.corgispace-stats,.corgispace-actions,.jfi-list,.pt-groups) { gap:3px; }
  &.csx-studio-compact .corgispace-dashboard :is(.ps-projects,.jfi,.corgispace-actions) { margin-block:6px; }
}
```
