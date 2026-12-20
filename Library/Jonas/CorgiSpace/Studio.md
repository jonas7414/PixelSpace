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
  {"autoDock","閱讀時隱藏導覽列","Hide navigation while reading"},
  {"memory","記住閱讀位置","Remember reading position"},
  {"compact","緊湊首頁","Compact dashboard"}
}
local historyKey=key..".reading"
local function eligible(n)
  return type(n)=="string" and n~="" and not n:find("^/") and not n:find("[:%c]") and
    not n:lower():match("^library/") and not n:lower():match("^ps%-recycle/")
end
local function remember(list,name,y)
  local result={{name=name,y=math.max(0,math.floor(y or 0))}}
  for _,r in ipairs(list) do
    if r.name~=name and #result<20 then table.insert(result,r) end
  end
  return result
end
local detach,undock
local function track()
  if detach then detach(); detach=nil end
  local bar=doc.getElementById(id)
  if undock then undock(); undock=nil end
  if not bar then return end
  local settings=prefs()
  if jonasWorkspaceKit then undock=jonasWorkspaceKit.dock(bar,corgiSpace,settings.autoDock~=false) end
  if settings.memory==false then return end
  local name=editor.getCurrentPage()
  if not eligible(name) or not corgiSpace.indexName or name==corgiSpace.indexName() or editor.getCurrentEditor()~="page" then return end
  local view=win.client.editorView
  if not view or not view.scrollDOM then return end
  local sc=view.scrollDOM
  local list=clientStore.get(historyKey) or {}
  local y=0
  for _,r in ipairs(list) do if r.name==name then y=r.y end end
  clientStore.set(historyKey,remember(list,name,y))
  local timer
  local function save()
    if bar.isConnected and name==editor.getCurrentPage() then
      clientStore.set(historyKey,remember(clientStore.get(historyKey) or {},name,sc.scrollTop))
    end
  end
  local function moved()
    if not bar.isConnected or name~=editor.getCurrentPage() then sc.removeEventListener("scroll",moved) return end
    if timer then win.clearTimeout(timer) end
    timer=win.setTimeout(save,250)
  end
  sc.addEventListener("scroll",moved)
  detach=function() sc.removeEventListener("scroll",moved); if timer then win.clearTimeout(timer) end end
end
local function button(label,fn)
  return dom.button{type="button",onclick=fn,dom.text(label)}
end
local function sheet(title)
  local panel
  panel=dom.dialog{class=id.."-panel",["aria-label"]=title,onclose=function() panel.remove() end,
    dom.strong{dom.text(title)},button(tr("關閉","Close"),function() panel.close() end)}
  doc.body.appendChild(panel)
  panel.showModal()
  return panel
end
local function entry(panel,label,name,y)
  panel.appendChild(button(label,function()
    if not eligible(name) or not space.fileExists(name..".md") then
      editor.flashNotification(tr("找不到筆記","Note unavailable"),"warning") return
    end
    panel.close()
    editor.navigate({path=name..".md",scrollTop=y or 0})
  end))
end
local function reading(stars)
  local panel=sheet(stars and tr("收藏筆記","Favorites") or tr("接續閱讀","Resume reading"))
  local count=0
  if stars then
    for _,path in ipairs(clientStore.get("jonas.CorgiSpace.workspace.v1.stars") or {}) do
      local name=path:match("^(.*)%.md$")
      if eligible(name) then entry(panel,name,name); count=count+1 end
    end
  else
    for _,r in ipairs(clientStore.get(historyKey) or {}) do
      if eligible(r.name) then entry(panel,r.name,r.name,r.y); count=count+1 end
    end
    if count>0 then panel.appendChild(button(tr("清除閱讀紀錄","Clear history"),function()
      clientStore.set(historyKey,{})
      panel.close()
    end)) end
  end
  if count==0 then panel.appendChild(dom.p{tr("目前沒有筆記","No notes yet")}) end
end
local function scan(pages,links)
  local known,connected,missing,empty,alone,seen={},{},{},{},{},{}
  for _,p in ipairs(pages) do known[p.name]=true end
  for _,r in ipairs(links) do
    local a,b=r.page,r.to
    if eligible(a) and known[a] and eligible(b) and a~=b then
      if known[b] then connected[a]=true; connected[b]=true
      elseif not seen[a.."\n"..b] and not b:match("%.[%w]+$") then
        seen[a.."\n"..b]=true
        table.insert(missing,{a,b})
      end
    end
  end
  for _,p in ipairs(pages) do
    if eligible(p.name) then
      if p.size==0 then table.insert(empty,p.name)
      elseif not connected[p.name] then table.insert(alone,p.name) end
    end
  end
  table.sort(empty); table.sort(alone)
  return {missing,empty,alone}
end
local function health()
  local panel=sheet(tr("知識庫健康檢查","Note health"))
  local pages=query[[from p=index.pages() select {name=p.name,size=p.size}]]
  local links=query[[from r=index.relations("mention") select {page=r.page,to=r.to}]]
  local groups=scan(pages,links)
  local titles={tr("疑似失效連結","Unresolved links"),tr("空白頁面","Empty pages"),tr("孤立筆記","Isolated notes")}
  for i,rows in ipairs(groups) do
    local section=dom.details{dom.summary{dom.text(titles[i].." · "..#rows)}}
    panel.appendChild(section)
    for _,r in ipairs(rows) do
      local name=i==1 and r[1] or r
      local label=i==1 and (name.." → "..r[2]) or name
      section.appendChild(button(label,function()
        if space.fileExists(name..".md") then panel.close(); editor.navigate(name) end
      end))
    end
  end
end
local choices={
  {"phone","手機字級","Mobile size",{"14","15","16","17","18","19","20"}},
  {"desktop","桌面字級","Desktop size",{"14","15","16","17","18","19","20","22","24"}},
  {"leading","行距","Line height",{"1.4","1.5","1.6","1.7","1.8","2"}},
  {"accent","強調色","Accent",{"Sage","Ocean","Lilac","Amber"}}
}
local function appearance(p)
  local el=doc.documentElement
  for _,v in ipairs(choices) do
    local value
    for _,item in ipairs(v[4]) do if p[v[1]]==item then value=item end end
    local attr="data-"..id.."-"..v[1]
    if value then
      el.setAttribute(attr,value)
      if v[1]~="accent" then el.style.setProperty("--"..id.."-"..v[1],value..(v[1]=="leading" and "" or "px")) end
    else
      el.removeAttribute(attr)
      el.style.removeProperty("--"..id.."-"..v[1])
    end
  end
end
local function apply(p)
  appearance(p)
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
  if jonasWorkspaceKit then
    panel.appendChild(jonasWorkspaceKit.badge())
    panel.appendChild(jonasWorkspaceKit.button("file",tr("附件管理","Attachments"),function() panel.close(); jonasWorkspaceKit.attachments() end))
  end
  local function tool(icon,label,fn)
    if jonasWorkspaceKit then return jonasWorkspaceKit.button(icon,label,fn) end
    return button(label,fn)
  end
  for _,v in ipairs(choices) do
    local field=v[1]
    local select=dom.select{["aria-label"]=tr(v[2],v[3]),dom.option{value="auto",tr("預設","Default")}}
    for _,value in ipairs(v[4]) do select.appendChild(dom.option{value=value,dom.text(value)}) end
    select.value=p[field] or "auto"
    select.onchange=function()
      p[field]=select.value
      clientStore.set(key,p)
      appearance(p)
    end
    panel.appendChild(dom.label{dom.text(tr(v[2],v[3])),select})
  end
  panel.appendChild(tool("clock",tr("接續閱讀","Resume reading"),function() panel.close(); reading(false) end))
  panel.appendChild(tool("star",tr("收藏筆記","Favorites"),function() panel.close(); reading(true) end))
  panel.appendChild(tool("heart",tr("知識庫健康檢查","Note health"),function() panel.close(); health() end))
  panel.appendChild(dom.small{tr("長按首頁看收藏、資料夾做檢查、搜尋看紀錄、外觀切換深淺色。","Hold Home for favorites, Folders for health, Search for history, Style for light/dark.")})
  for _,v in ipairs(options) do
    local name=v[1]
    local check=dom.input{type="checkbox"}
    check.checked=doc.documentElement.classList.contains(id.."-"..name)
    check.onchange=function()
      p[name]=check.checked
      clientStore.set(key,p)
      apply(p)
      if name=="memory" or name=="autoDock" then track() end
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
  if old then old.dispatchEvent(js.new(win.Event,"jwk-retire")); old.remove() end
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
    local actions={Home=function() reading(true) end,Folders=health,Search=function() reading(false) end,
      Style=function() editor.invokeCommand("Theme: Toggle Light/Dark") end}
    local timer,x,y,held
    local b=dom.button{type="button",onclick=function(e)
      if held and e.detail~=0 then e.preventDefault(); held=false; return end
      action()
    end,dom.span{["aria-hidden"]="true",svg},dom.text(tr(zh,en))}
    if actions[en] then
      local function cancel()
        if timer then win.clearTimeout(timer); timer=nil end
      end
      b.onpointerdown=function(e)
        cancel()
        held=false
        if e.button~=0 or not e.isPrimary then return end
        x=e.clientX; y=e.clientY
        timer=win.setTimeout(function()
          timer=nil
          if b.isConnected then held=true; actions[en]() end
        end,550)
      end
      b.onpointermove=function(e)
        if timer and (math.abs(e.clientX-x)>10 or math.abs(e.clientY-y)>10) then cancel() end
      end
      b.onpointercancel=cancel
      b.onpointerleave=cancel
      b.onpointerup=cancel
      b.oncontextmenu=function(e) e.preventDefault() end
    end
    return b
  end
  local bar=dom.nav{id=id,["aria-label"]="CorgiSpace",
    item("首頁","Home",function() corgiSpace.openHome() end),
    item("資料夾","Folders",function() editor.invokeCommand("Navigate: Tree") end),
    item("新增","New",function() corgiSpace.addChild("",false) end),
    item("搜尋","Search",function() editor.invokeCommand("Space: Search") end),
    item("外觀","Style",studio)}
  root.appendChild(bar)
  local view=win.visualViewport
  local function refreshDock()
    if bar.isConnected then track() end
  end
  bar.addEventListener("jwk-ready",refreshDock)
  bar.addEventListener("jwk-retire",function()
    if detach then detach(); detach=nil end
    if undock then undock(); undock=nil end
  end,{once=true})
  win.requestAnimationFrame(refreshDock)
  if view then
    local function resize()
      if not bar.isConnected then view.removeEventListener("resize",resize) return end
      bar.hidden=win.innerHeight-view.height>130
    end
    bar.addEventListener("jwk-retire",function() view.removeEventListener("resize",resize) end,{once=true})
    view.addEventListener("resize",resize)
    resize()
  end
end
command.define{name="CorgiSpace: Theme Studio",run=studio}
command.define{name="CorgiSpace: Note Health",run=health}
command.define{name="CorgiSpace: Resume Reading",run=function() reading(false) end}
event.listen{name="editor:pageLoaded",run=track}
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
.csx-studio-panel select { margin-inline-start:auto; font:16px system-ui; color:inherit; background:var(--subtle-background-color); border:1px solid var(--ui-surface-border-color); border-radius:6px; padding:6px; min-height:40px; }
.csx-studio-panel summary { padding:12px 0; cursor:pointer; }
.csx-studio-panel button { overflow-wrap:anywhere; }
.csx-studio-panel small { display:block; margin:10px 0; color:var(--subtle-color); }
#csx-studio button { touch-action:manipulation; user-select:none; -webkit-touch-callout:none; }
html[data-sb-theme^="Library/Jonas/CorgiSpace/"] {
  &[data-csx-studio-accent="Sage"] { --ui-accent-color:light-dark(#326944,#9bdaad); }
  &[data-csx-studio-accent="Ocean"] { --ui-accent-color:light-dark(#12619c,#89cbff); }
  &[data-csx-studio-accent="Lilac"] { --ui-accent-color:light-dark(#724599,#ceabff); }
  &[data-csx-studio-accent="Amber"] { --ui-accent-color:light-dark(#89520b,#ffc779); }
  &[data-csx-studio-leading] #sb-main #sb-editor > .cm-editor .cm-content { line-height:var(--csx-studio-leading); }
  @media (max-width:600px) {
    &[data-csx-studio-phone] #sb-main #sb-editor > .cm-editor { font-size:var(--csx-studio-phone); }
  }
  @media (min-width:601px) {
    &[data-csx-studio-desktop] #sb-main #sb-editor > .cm-editor { font-size:var(--csx-studio-desktop); }
  }
}
```
