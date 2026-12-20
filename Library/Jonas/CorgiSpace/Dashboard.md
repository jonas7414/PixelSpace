---
description: Dynamic note dashboard for CorgiSpace.
pageDecoration:
  hide: true
---

# CorgiSpace Dashboard

```space-lua
corgiSpace = corgiSpace or {}
local tr=corgiSpace.tr or function(zh) return zh end

local function button(icon, label, callback)
  if jonasWorkspaceKit then return jonasWorkspaceKit.button(icon,label,callback,"corgispace-button") end
  return dom.button { type = "button", class = "corgispace-button", onclick = callback, label }
end

local function noteButton(p)
  local name = p.name
  return dom.button {
    type = "button", class = "corgispace-note", oncontextmenu=corgiSpace.context and corgiSpace.context(name..".md") or nil, onclick = function() editor.navigate(name) end,
    dom.span { class = "corgispace-note-text",
      dom.strong { dom.text(name:match("([^/]+)$") or name) },
      dom.span { class = "corgispace-muted", dom.text(name:match("^(.*)/[^/]+$") or tr("根目錄","Root")) }
    },
    dom.span { class = "corgispace-date", dom.text(tostring(p.lastModified or ""):sub(1, 10)) }
  }
end

local prefix = "corgispace"
local current = ""
local function visible(path)
  if type(path)~="string" or path:find("^/") or path:find("[%c]") or path:find(":",1,true) then return false end
  local lower=path:lower()
  if lower:find("^ps%-recycle/") or lower:find("^library/") or lower=="config.md" or lower=="index.md" or lower=="home.md" then return false end
  for part in path:gmatch("[^/]+") do
    if part:sub(1,1)=="." or part=="_plug" or part=="@eaDir" then return false end
  end
  return true
end

local function contents(path,entries,dirs)
  local base=path=="" and "" or path.."/"
  local folders,counts,files={},{},{}
  for _,entry in ipairs(entries) do
    local key=entry.name
    if visible(key) and (base=="" or key:sub(1,#base)==base) then
      local rest=key:sub(#base+1)
      local child=rest:match("^([^/]+)/")
      if child then
        if not counts[child] then table.insert(folders,child); counts[child]=0 end
        counts[child]=counts[child]+1
      elseif rest~="" then table.insert(files,rest) end
    end
  end
  for _,dir in ipairs(dirs or {}) do
    if visible(dir.."/") and dir:sub(1,#base)==base then
      local child=dir:sub(#base+1):match("^([^/]+)")
      if child and not counts[child] then table.insert(folders,child); counts[child]=0 end
    end
  end
  table.sort(folders)
  table.sort(files)
  return folders,counts,files
end

local function fileRow(base,name)
  local path=base..name
  local note=name:sub(-3)==".md"
  local label=note and name:sub(1,-4) or name
  local kind=note and tr("筆記","Notes") or (name:match("%.([%w]+)$") or tr("檔案","File")):upper()
  return dom.button{type="button",class="jfi-file",oncontextmenu=corgiSpace.context and corgiSpace.context(path) or nil,onclick=function()
    if not space.fileExists(path) then editor.flashNotification("檔案已移動，請重新整理索引。","warning"); return end
    editor.navigate({path=path})
  end,dom.span{class="jfi-type",dom.text(kind)},dom.span{dom.text(label)}}
end

local function folderIndex(inventory,dirs)
  local host=dom.div{class="jfi"}
  local show
  local function nav(label,target)
    return dom.button{type="button",onclick=function() show(target) end,dom.text(label)}
  end
  local function card(base,name,count)
    return dom.button{type="button",class=prefix.."-folder",title=tr("查看檔案清單","View files"),
      oncontextmenu=corgiSpace.context and corgiSpace.context(base..name.."/") or nil,
      onclick=function() show(base..name) end,
      dom.strong{class=prefix.."-folder-title",dom.text(name)},
      dom.span{class=prefix.."-muted",tostring(count)..tr(" 個檔案",count==1 and " file" or " files")}}
  end
  show=function(path,initial)
    local entries=initial or space.listFiles()
    local folders,counts,files=contents(path,entries,initial and dirs or (space.listFolders and space.listFolders()))
    local base=path=="" and "" or path.."/"
    local rows=dom.div{class="jfi-content"}
    local bar=dom.div{class="jfi-nav"}
    if path~="" then
      bar.appendChild(nav(tr("上一層","Up"),path:match("^(.*)/[^/]+$") or ""))
      bar.appendChild(nav(tr("全部資料夾","All folders"),""))
      local part=""
      for name in path:gmatch("[^/]+") do
        part=part=="" and name or part.."/"..name
        bar.appendChild(dom.span{"／"})
        bar.appendChild(nav(name,part))
      end
      bar.appendChild(nav(tr("重新整理","Refresh"),path))
      rows.appendChild(bar)
    end
    rows.appendChild(corgiSpace.indexHeading(base,true))
    local cards=dom.div{class=prefix.."-grid"}
    for _,name in ipairs(folders) do cards.appendChild(corgiSpace.indexCard(card(base,name,counts[name]),base..name.."/")) end
    if #folders>0 then rows.appendChild(cards) end
    if #folders==0 then rows.appendChild(dom.p{class=prefix.."-empty",tr("尚無資料夾。","No folders yet.")}) end
    rows.appendChild(corgiSpace.indexHeading(base,false))
    local list=dom.div{class="jfi-list"}
    for _,name in ipairs(files) do
      list.appendChild(corgiSpace.indexCard(fileRow(base,name),base..name))
    end
    if #files==0 then list.appendChild(dom.p{class="jfi-count",tr("本層尚無筆記或檔案。","No notes or files here yet.")}) end
    rows.appendChild(list)
    current=path
    host.replaceChildren(rows)
  end
  show(current,inventory)
  if corgiSpace.shelf then
    return dom.div{class="psw-index",corgiSpace.shelf(function(path) show(path) end),host}
  end
  return host
end

function corgiSpace.dashboardNode(nativeHome,forceListing)
  if not forceListing and corgiSpace.pendingHome then
    local pending=corgiSpace.pendingHome(nativeHome)
    if pending then return pending end
  end
  local prefs = corgiSpace.preferences()
  local inventory = space.listFiles()
  local rows = corgiSpace.homeRows(inventory)
  local recent = {}
  for i=1,math.min(#rows,10) do recent[i]=corgiSpace.indexCard(noteButton(rows[i]),rows[i].name..".md") end
  local dirs=space.listFolders and space.listFolders() or {}
  local topFolders = contents("",inventory,dirs)
  if corgiSpace.rememberHome then corgiSpace.rememberHome(#rows,#topFolders) end
  if #recent == 0 then recent[1] = dom.p { class = "corgispace-muted corgispace-empty", tr("尚無筆記，或索引仍在建立中。","No notes yet or indexing in progress.") } end
  return dom.div {
    class = "corgispace-dashboard corgispace-ui",
    dom.div { class = "corgispace-hero",
      dom.div { class = "corgispace-stats",
        dom.div { class = "corgispace-stat", dom.span { class = "corgispace-muted", tr("筆記","Notes") }, dom.strong { tostring(#rows) } },
        dom.div { class = "corgispace-stat", dom.span { class = "corgispace-muted", tr("頂層資料夾","Top-level folders") }, dom.strong { tostring(#topFolders) } }
      },
      corgiSpace.scene(prefs, false)
    },
    dom.div { class = "corgispace-actions",
      button("folder",tr("資料夾","Folders"), function() editor.invokeCommand("Navigate: Tree") end),
      button("add",tr("新增 / 開啟筆記","New or open note"), function()
        local name = editor.prompt(tr("筆記名稱（可包含資料夾）","Note name (may include folders)"), "")
        if name and name:match("%S") then editor.navigate(name) end
      end),
      button("today",tr("今日筆記","Daily note"), function() editor.navigate("Journal/" .. os.date("%Y-%m-%d")) end),
      button("theme",tr("切換深淺色","Toggle theme"), function()
        local active = theme.getActive()
        theme.setDeviceTheme("Library/Jonas/CorgiSpace/" .. (active and active.scheme == "dark" and "Light" or "Dark"))
      end),
      button("sidebar",tr("功能欄","Sidebar"), function()
        if view and view.open then view.open("jonas.corgispace.companion") else editor.flashNotification("此版本未提供側欄 API，仍可使用首頁柯基。") end
      end),
      button("style",tr("設定","Settings"), function() corgiSpace.openSettings() end),
      button("trash",tr("刪除筆記或資料夾","Delete note or folder"), function() corgiSpace.deleteItem() end),
      corgiSpace.aiControls and corgiSpace.aiControls(true) or nil
    },
    corgiSpace.layout(dom.div {
    folderIndex(inventory,dirs)
    }, dom.div {
    dom.h2 { tr("最近筆記","Recent notes") },
    dom.div { class = "corgispace-list", table.unpack(recent) }
    }, rows, nativeHome)
  }
end
```

```space-style
.jfi { margin-bottom:24px; min-width:0; overflow-wrap:anywhere; }
.jfi .jfi-nav { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:0 0 12px; }
.jfi .jfi-nav button,.jfi .jfi-file { font:inherit; color:var(--root-color); background:var(--panel-background-color); cursor:pointer; border:1px solid var(--ui-surface-border-color); border-radius:6px; padding:8px 12px; text-align:left; min-width:0; max-width:100%; overflow-wrap:anywhere; }
.jfi .jfi-nav button { font-size:14px; }
.jfi .jfi-nav button:last-child { margin-inline-start:auto; }
.jfi .jfi-count { margin:14px 0 8px; font-size:13px; color:var(--subtle-color); }
.jfi .jfi-list { display:grid; grid-template-columns:minmax(0,1fr); gap:5px; }
.jfi .jfi-file { display:flex; align-items:center; gap:12px; min-height:44px; font-size:15px; }
.jfi .jfi-type { flex:none; min-width:3em; text-align:center; font-size:12px; color:var(--ui-accent-color); }
.jfi .jfi-file:hover,.jfi .jfi-nav button:hover,.jfi button:focus-visible { outline:1px solid var(--ui-accent-color); }
```
