---
description: Dashboard component for PixelSpace.
---

# Jonas Dashboard

```space-lua
jonasKB = jonasKB or {}
local tr=jonasKB.tr or function(zh) return zh end


local function noteButton(page, extraClass)
  local name = page.name
  local title = name:match("([^/]+)$") or name
  local folder = name:match("^(.*)/[^/]+$") or tr("根目錄","Root")
  local changed = (page.lastModified or ""):sub(1, 10)
  return dom.button {
    type = "button",
    class = "jkb-note " .. (extraClass or ""),
    oncontextmenu=jonasKB.context and jonasKB.context(name..".md") or nil,
    onclick = function() editor.open(name) end,
    dom.span {
      class = "jkb-note-text",
      dom.span { class = "jkb-note-title", dom.text(title) },
      dom.span { class = "jkb-muted", dom.text(folder) }
    },
    dom.span { class = "jkb-date", changed }
  }
end

local function action(icon, label, callback)
  if jonasWorkspaceKit then return jonasWorkspaceKit.button(icon,label,callback,"jkb-action") end
  return dom.button {
    type = "button",
    class = "jkb-action",
    onclick = callback,
    label
  }
end

local function stat(label, value)
  return dom.div {
    class = "jkb-stat",
    dom.div { class = "jkb-muted", label },
    dom.div { class = "jkb-stat-value", tostring(value) }
  }
end

local prefix = "jkb"
local current = ""
local function visible(path)
  if path:sub(1,1)=="/" or path:find("[:%c]") then return false end
  local lower=path:lower()
  if lower:find("^ps%-recycle/") or lower:find("^library/") or lower=="config.md" or lower=="index.md" or lower=="home.md" then return false end
  -- Match whole path components without a Lua loop per directory level.
  local parts="/"..path.."/"
  return not (parts:find("/.",1,true) or parts:find("/_plug/",1,true) or parts:find("/@eaDir/",1,true))
end

local function contents(path,entries,dirs)
  local base=path=="" and "" or path.."/"
  local folders,counts,files={},{},{}
  for _,entry in ipairs(entries) do
    local key=entry.name
    if type(key)=="string" and (base=="" or key:sub(1,#base)==base) and visible(key) then
      local rest=base=="" and key or key:sub(#base+1)
      local child=rest:match("^([^/]+)/")
      if child then
        if not counts[child] then table.insert(folders,child); counts[child]=0 end
        counts[child]=counts[child]+1
      elseif rest~="" then table.insert(files,rest) end
    end
  end
  for _,dir in ipairs(dirs or {}) do
    if type(dir)=="string" and (base=="" or dir:sub(1,#base)==base) and visible(dir.."/") then
      local child=dir:sub(#base+1):match("^([^/]+)")
      if child and not counts[child] then table.insert(folders,child); counts[child]=0 end
    end
  end
  return {folders=folders,counts=counts,files=files}
end

local function fileRow(base,name)
  local path=base..name
  local note=name:sub(-3)==".md"
  local label=note and name:sub(1,-4) or name
  local kind=note and tr("筆記","Notes") or (name:match("%.([%w]+)$") or tr("檔案","File")):upper()
  return dom.button{type="button",class="jfi-file",oncontextmenu=jonasKB.context and jonasKB.context(path) or nil,onclick=function()
    if not space.fileExists(path) then editor.flashNotification("檔案已移動，請重新整理索引。","warning"); return end
    editor.navigate({path=path})
  end,dom.span{class="jfi-type",dom.text(kind)},dom.span{dom.text(label)}}
end

-- Only build the visible batch. Each button stays bound to the original
-- listing and is discarded with its parent when the folder changes.
-- Keep only counts for expanded directories in this theme runtime.
-- A refresh must never reuse the file inventory or DOM of an old view.
local expanded={}
local function appendBatch(container,items,key,render)
  local offset=0
  local function append(limit)
    local last=math.min(#items,limit)
    for i=offset+1,last do container.appendChild(render(items[i])) end
    offset=last
  end
  append(expanded[key] or 50)
  if offset>=#items then return nil end
  local more
  local function label()
    return tr("顯示更多","Show more").." · "..offset.." / "..#items
  end
  more=dom.button{class="jfi-load",type="button",dom.text(label()),onclick=function()
    local first=offset
    append(offset+50)
    expanded[key]=offset
    more.textContent=label()
    if offset==#items then more.remove() end
    if container.children then
      local card=container.children.item(first)
      if card then
        local target=card.querySelector("button") or card
        target.focus({preventScroll=true})
      end
    end
  end}
  return more
end

local function folderIndex(inventory,dirs,top)
  local host=dom.div{class="jfi"}
  local show
  local function nav(label,target)
    return dom.button{type="button",onclick=function() show(target) end,dom.text(label)}
  end
  local function card(base,name,count)
    return dom.button{type="button",class=prefix.."-folder",title=tr("查看檔案清單","View files"),
      oncontextmenu=jonasKB.context and jonasKB.context(base..name.."/") or nil,
      onclick=function() show(base..name) end,
      dom.strong{class=prefix.."-folder-title",dom.text(name)},
      dom.span{class=prefix.."-muted",tostring(count)..tr(" 個檔案",count==1 and " file" or " files")}}
  end
  show=function(path,initial)
    local listing=initial or contents(path,space.listFiles(),space.listFolders and space.listFolders())
    local folders,counts,files=listing.folders,listing.counts,listing.files
    -- Statistics only need the counts. Sort the directory actually opened.
    table.sort(folders)
    table.sort(files)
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
    rows.appendChild(jonasKB.indexHeading(base,true))
    local cards=dom.div{class=prefix.."-grid"}
    if #folders>0 then
      local more=appendBatch(cards,folders,"folders:"..base,function(name)
        return jonasKB.indexCard(card(base,name,counts[name]),base..name.."/")
      end)
      rows.appendChild(cards)
      if more then rows.appendChild(more) end
    end
    if #folders==0 then rows.appendChild(dom.p{class=prefix.."-empty",tr("尚無資料夾。","No folders yet.")}) end
    rows.appendChild(jonasKB.indexHeading(base,false))
    local list=dom.div{class="jfi-list"}
    local more=appendBatch(list,files,"files:"..base,function(name)
      return jonasKB.indexCard(fileRow(base,name),base..name)
    end)
    if #files==0 then list.appendChild(dom.p{class="jfi-count",tr("本層尚無筆記或檔案。","No notes or files here yet.")}) end
    rows.appendChild(list)
    if more then rows.appendChild(more) end
    current=path
    host.replaceChildren(rows)
  end
  show(current,current=="" and top or contents(current,inventory,dirs))
  if jonasKB.shelf then
    return dom.div{class="psw-index",jonasKB.shelf(function(path) show(path) end),host}
  end
  return host
end

function jonasKB.defaultHomeHeading()
  return "PixelSpace",tr("技術筆記與專案知識","Technical notes and projects")
end

function jonasKB.dashboardNode(nativeHome,forceListing)
  if not forceListing and jonasKB.pendingHome then
    local pending=jonasKB.pendingHome(nativeHome)
    if pending then return pending end
  end
  -- Keep both syscall dependencies. Space Lua resolves independent
  -- right-hand expressions together in a multiple assignment.
  local inventory,dirs
  inventory,dirs=space.listFiles(),space.listFolders and space.listFolders() or {}
  local rows = jonasKB.homeRows(inventory,true,forceListing)
  local title,subtitle,homeOptions=(jonasKB.homeHeading or jonasKB.defaultHomeHeading)()
  local top = contents("",inventory,dirs)
  if jonasKB.rememberHome then jonasKB.rememberHome(#rows,#top.folders) end
  return dom.div {
    class = "jkb-dashboard",
    dom.div {
      class = "jkb-hero",
    dom.div {
      class = "jkb-pixel-scene",
      ["aria-hidden"] = "true",
      dom.span { class = "jkb-pixel-monitor" },
      dom.span { class = "jkb-pixel-plant" },
      dom.span { class = "jkb-pixel-cat" },
      dom.span { class = "jkb-pixel-spark" }
    },
      dom.h1 { dom.text(title) },
      dom.div { class = "jkb-subtitle", dom.text(subtitle) },
      dom.div {
        class = "jkb-actions",
        action("folder",tr("資料夾","Folders"), function() editor.invokeCommand("Navigate: Tree") end),
        action("find",tr("指令搜尋","Commands"), function() editor.openCommandPalette() end),
        action("theme",tr("切換深淺色","Toggle theme"), function() editor.invokeCommand("Theme: Toggle Light/Dark") end),
        action("trash",tr("回收桶","Trash"), function() jonasKB.recycleBin() end),
        action("sidebar",tr("功能欄","Sidebar"), function() if view and view.open then view.open("jonas.pixelspace.westie") else editor.flashNotification("此版本不支援側欄。","warning") end end),
        jonasKB.aiControls and jonasKB.aiControls(true) or nil
      }
    },
    dom.div {
      class = "jkb-summary-row",
      dom.div { class = "jkb-stats", stat(tr("筆記","Notes"), #rows), stat(tr("頂層資料夾","Top-level folders"), #top.folders) },
      jonasKB.westieNode(false)
    },
    jonasKB.layout(function()
      return dom.div{folderIndex(inventory,dirs,top)}
    end,function()
      local recent = {}
      for i,row in ipairs(jonasKB.homeRecent(rows)) do recent[i]=jonasKB.indexCard(noteButton(row),row.name..".md") end
      if #recent == 0 then
        table.insert(recent, dom.div { class = "jkb-empty", tr("尚無筆記，或索引仍在建立中。","No notes yet or indexing in progress.") })
      end
      return dom.div {
        dom.h2 { tr("最近更新","Recently updated") },
        dom.div { class = "jkb-list", table.unpack(recent) }
      }
    end, rows, nativeHome, homeOptions)
  }
end
```

```space-style
.jfi { margin-bottom:24px; min-width:0; overflow-wrap:anywhere; }
.jfi .jfi-nav { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:0 0 12px; }
.jfi .jfi-load { margin-top:8px; min-height:44px; width:100%; cursor:pointer; }
.jfi .jfi-nav button,.jfi .jfi-file,.jfi .jfi-load { font:inherit; color:var(--root-color); background:var(--panel-background-color); cursor:pointer; border:1px solid var(--ui-surface-border-color); border-radius:6px; padding:8px 12px; text-align:left; min-width:0; max-width:100%; overflow-wrap:anywhere; }
.jfi .jfi-nav button { font-size:14px; }
.jfi .jfi-nav button:last-child { margin-inline-start:auto; }
.jfi .jfi-count { margin:14px 0 8px; font-size:13px; color:var(--subtle-color); }
.jfi .jfi-list { display:grid; grid-template-columns:minmax(0,1fr); gap:5px; }
.jfi .jfi-file { display:flex; align-items:center; gap:12px; min-height:44px; font-size:15px; }
.jfi .jfi-type { flex:none; min-width:3em; text-align:center; font-size:12px; color:var(--ui-accent-color); }
.jfi .jfi-file:hover,.jfi .jfi-nav button:hover,.jfi button:focus-visible { outline:1px solid var(--ui-accent-color); }
.jkb-dashboard {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--root-color);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
.jkb-dashboard *, .jkb-dashboard *::before, .jkb-dashboard *::after { box-sizing: border-box; }
.jkb-hero {
  padding: 20px 0 18px;
  border-bottom: 1px solid var(--ui-surface-border-color);
}
.jkb-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .16em;
  color: var(--subtle-color);
}
.jkb-dashboard h1 {
  margin: 8px 0 4px;
  font-size: clamp(24px, 4vw, 36px);
  line-height: 1.16;
  font-weight: 700;
  letter-spacing: -.025em;
  overflow-wrap: anywhere;
}
.jkb-subtitle, .jkb-muted, .jkb-date, .jkb-folder-hint { color: var(--subtle-color); }
.jkb-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.jkb-dashboard button {
  font: inherit;
  color: var(--root-color);
  cursor: pointer;
  border: 1px solid var(--ui-surface-border-color);
  background: var(--root-background-color);
  border-radius: 2px;
  text-align: left;
  min-width: 0;
}
.jkb-dashboard button:focus-visible {
  outline: 2px solid var(--ui-accent-color);
  outline-offset: 2px;
}
.jkb-dashboard button:hover { background: var(--subtle-background-color); border-color: var(--subtle-color); }
.jkb-dashboard button:active { opacity: .82; }
.jkb-action { min-height: 38px; padding: 7px 12px; }
.jkb-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 20px 0 26px; }
.jkb-stat { border: 1px solid var(--ui-surface-border-color); border-radius: 3px; background: var(--panel-background-color); padding: 16px; }
.jkb-stat-value { font-size: 29px; font-weight: 650; letter-spacing: -.025em; font-variant-numeric: tabular-nums; }
.jkb-dashboard h2 { font-size: 18px; font-weight: 650; letter-spacing: -.02em; margin: 26px 0 7px; }
.jkb-section-caption { font-size: 12px; margin-bottom: 12px; }
.jkb-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 10px; }
.jkb-folder { display: flex; flex-direction: column; gap: 5px; min-height: 105px; padding: 14px; }
.jkb-folder-title { font-weight: 650; font-size: 15px; overflow-wrap: anywhere; }
.jkb-folder-hint { font-size: 11px; margin-top: auto; }
.jkb-list { border: 1px solid var(--ui-surface-border-color); border-radius: 3px; overflow: hidden; }
.jkb-dashboard .jkb-note {
  display: flex; width: 100%; align-items: center; gap: 12px; justify-content: space-between;
  min-height: 56px; padding: 10px 14px; border: 0;
  border-bottom: 1px solid var(--ui-surface-border-color); border-radius: 0;
}
.jkb-dashboard .jkb-note:last-child { border-bottom: 0; }
.jkb-note-text { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.jkb-note-title { font-weight: 600; }
.jkb-note-text .jkb-muted, .jkb-date { font-size: 12px; }
.jkb-date { flex: 0 0 auto; font-variant-numeric: tabular-nums; }
.jkb-empty { padding: 14px; color: var(--subtle-color); overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .jkb-hero { padding-top: 12px; }
  .jkb-actions { gap: 6px; }
  .jkb-action { min-height: 44px; flex: 1 1 42%; }
  .jkb-stat { padding: 12px; }
  .jkb-stat-value { font-size: 25px; }
  .jkb-dashboard .jkb-note { flex-wrap: wrap; gap: 3px; padding: 10px; }
  .jkb-note-text { flex-basis: 100%; }
}
@media (prefers-reduced-motion: no-preference) {
  .jkb-dashboard button { transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease; }
}

/* Pixel workspace: artwork is CSS-only, no images or external requests. */
.jkb-dashboard {
  --jkb-scene: var(--jkb-pixel-scene, var(--panel-background-color));
  --jkb-line: var(--jkb-pixel-line, var(--ui-surface-border-color));
  --jkb-green: var(--jkb-pixel-green, var(--ui-accent-color));
  --jkb-ink: var(--jkb-pixel-ink, var(--root-color));
  --jkb-leaf: var(--jkb-pixel-leaf, #83A486);
  --jkb-pot: var(--jkb-pixel-pot, #A88C6E);
  --jkb-cat: var(--jkb-pixel-cat, var(--root-color));
  --jkb-screen: var(--jkb-pixel-screen, var(--subtle-background-color));
}
.jkb-hero { display: grid; grid-template-columns: minmax(0, 1fr) 150px; gap: 2px 16px; align-items: start; }
.jkb-hero h1, .jkb-subtitle { grid-column: 1; min-width: 0; overflow-wrap: anywhere; }
.jkb-hero h1 { grid-row: 1; }
.jkb-subtitle { grid-row: 2; }
.jkb-actions { grid-column: 1 / -1; margin-top: 14px; }
.jkb-pixel-scene {
  position: relative; grid-column: 2; grid-row: 1 / 3;
  width: 150px; height: 78px; overflow: hidden;
  background: var(--jkb-scene);
  border: 1px solid var(--jkb-line);
  pointer-events: none; user-select: none;
}
.jkb-pixel-scene::after {
  content: ""; position: absolute; left: 10px; right: 10px; bottom: 12px;
  height: 2px; background: var(--jkb-line);
}
.jkb-pixel-scene span { position: absolute; display: block; width: 3px; height: 3px; background: transparent; z-index: 1; }
.jkb-pixel-monitor { left: 14px; top: 38px; }
.jkb-pixel-plant { left: 104px; top: 33px; }
.jkb-pixel-cat { left: 57px; top: 38px; }
.jkb-pixel-spark { left: 89px; top: 14px; }
.jkb-pixel-spark::before { content: ""; position: absolute; width: 3px; height: 3px; background: var(--jkb-green); box-shadow: -3px 0 var(--jkb-green), 3px 0 var(--jkb-green), 0 -3px var(--jkb-green), 0 3px var(--jkb-green); }
.jkb-stat { position: relative; border-left: 3px solid var(--jkb-green); }
.jkb-stat-value { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-weight: 650; }
.jkb-dashboard h2 { display: flex; align-items: center; gap: 8px; }
.jkb-dashboard h2::before { content: ""; display: inline-block; width: 8px; height: 8px; background: var(--jkb-green); box-shadow: 3px 3px 0 var(--jkb-line); flex: none; }
.jkb-folder::before {
  content: ""; display: block; width: 21px; height: 16px;
  background: var(--jkb-green); margin-bottom: 2px;
  clip-path: polygon(0 3px, 3px 3px, 3px 0, 10px 0, 10px 3px, 21px 3px, 21px 16px, 0 16px);
}
.jkb-note-title::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 7px; border: 2px solid var(--jkb-green); }
.jkb-dashboard button:hover { border-color: var(--jkb-green); }
.jkb-dashboard .jkb-folder:hover { box-shadow: 3px 3px 0 var(--jkb-line); }
@media (max-width: 430px) {
  .jkb-hero { grid-template-columns: minmax(0, 1fr); }
  .jkb-hero h1 { grid-column: 1; grid-row: 1; }
  .jkb-subtitle { grid-row: 2; }
  .jkb-pixel-scene { grid-column: 1; grid-row: 3; margin-top: 9px; }
  .jkb-actions { grid-row: 4; }
}
@media (prefers-reduced-motion: no-preference) {
  .jkb-pixel-cat { animation: jkb-idle 5s steps(1, end) infinite; }
  .jkb-pixel-spark { animation: jkb-twinkle 3s steps(1, end) infinite; }
  .jkb-folder { transition: transform 135ms ease, box-shadow 135ms ease, background-color 135ms ease; }
  .jkb-folder:hover { transform: translateY(-2px); }
  .jkb-dashboard button:active { transform: translateY(1px); }
}
@keyframes jkb-idle { 0%, 86%, 100% { transform: translateY(0); } 90%, 94% { transform: translateY(-3px); } }
@keyframes jkb-twinkle { 0%, 84%, 100% { opacity: .85; } 88%, 96% { opacity: .2; } }
@media (prefers-reduced-motion: reduce) {
  .jkb-dashboard *, .jkb-dashboard *::before, .jkb-dashboard *::after { animation: none !important; transition: none !important; }
}
.jkb-pixel-monitor { box-shadow: 0px 0px 0 var(--jkb-ink), 3px 0px 0 var(--jkb-ink), 6px 0px 0 var(--jkb-ink), 9px 0px 0 var(--jkb-ink), 12px 0px 0 var(--jkb-ink), 15px 0px 0 var(--jkb-ink), 18px 0px 0 var(--jkb-ink), 21px 0px 0 var(--jkb-ink), 24px 0px 0 var(--jkb-ink), 27px 0px 0 var(--jkb-ink), 30px 0px 0 var(--jkb-ink), 33px 0px 0 var(--jkb-ink), 0px 3px 0 var(--jkb-ink), 3px 3px 0 var(--jkb-screen), 6px 3px 0 var(--jkb-screen), 9px 3px 0 var(--jkb-screen), 12px 3px 0 var(--jkb-screen), 15px 3px 0 var(--jkb-screen), 18px 3px 0 var(--jkb-screen), 21px 3px 0 var(--jkb-screen), 24px 3px 0 var(--jkb-screen), 27px 3px 0 var(--jkb-screen), 30px 3px 0 var(--jkb-screen), 33px 3px 0 var(--jkb-ink), 0px 6px 0 var(--jkb-ink), 3px 6px 0 var(--jkb-screen), 6px 6px 0 var(--jkb-green), 9px 6px 0 var(--jkb-green), 12px 6px 0 var(--jkb-screen), 15px 6px 0 var(--jkb-screen), 18px 6px 0 var(--jkb-screen), 21px 6px 0 var(--jkb-screen), 24px 6px 0 var(--jkb-screen), 27px 6px 0 var(--jkb-screen), 30px 6px 0 var(--jkb-screen), 33px 6px 0 var(--jkb-ink), 0px 9px 0 var(--jkb-ink), 3px 9px 0 var(--jkb-screen), 6px 9px 0 var(--jkb-screen), 9px 9px 0 var(--jkb-green), 12px 9px 0 var(--jkb-green), 15px 9px 0 var(--jkb-screen), 18px 9px 0 var(--jkb-screen), 21px 9px 0 var(--jkb-screen), 24px 9px 0 var(--jkb-screen), 27px 9px 0 var(--jkb-screen), 30px 9px 0 var(--jkb-screen), 33px 9px 0 var(--jkb-ink), 0px 12px 0 var(--jkb-ink), 3px 12px 0 var(--jkb-screen), 6px 12px 0 var(--jkb-green), 9px 12px 0 var(--jkb-green), 12px 12px 0 var(--jkb-green), 15px 12px 0 var(--jkb-green), 18px 12px 0 var(--jkb-screen), 21px 12px 0 var(--jkb-screen), 24px 12px 0 var(--jkb-screen), 27px 12px 0 var(--jkb-screen), 30px 12px 0 var(--jkb-screen), 33px 12px 0 var(--jkb-ink), 0px 15px 0 var(--jkb-ink), 3px 15px 0 var(--jkb-screen), 6px 15px 0 var(--jkb-screen), 9px 15px 0 var(--jkb-screen), 12px 15px 0 var(--jkb-screen), 15px 15px 0 var(--jkb-screen), 18px 15px 0 var(--jkb-screen), 21px 15px 0 var(--jkb-screen), 24px 15px 0 var(--jkb-screen), 27px 15px 0 var(--jkb-screen), 30px 15px 0 var(--jkb-screen), 33px 15px 0 var(--jkb-ink), 0px 18px 0 var(--jkb-ink), 3px 18px 0 var(--jkb-ink), 6px 18px 0 var(--jkb-ink), 9px 18px 0 var(--jkb-ink), 12px 18px 0 var(--jkb-ink), 15px 18px 0 var(--jkb-ink), 18px 18px 0 var(--jkb-ink), 21px 18px 0 var(--jkb-ink), 24px 18px 0 var(--jkb-ink), 27px 18px 0 var(--jkb-ink), 30px 18px 0 var(--jkb-ink), 33px 18px 0 var(--jkb-ink), 15px 21px 0 var(--jkb-ink), 18px 21px 0 var(--jkb-ink), 9px 24px 0 var(--jkb-ink), 12px 24px 0 var(--jkb-ink), 15px 24px 0 var(--jkb-ink), 18px 24px 0 var(--jkb-ink), 21px 24px 0 var(--jkb-ink), 24px 24px 0 var(--jkb-ink); }
.jkb-pixel-plant { box-shadow: 6px 0px 0 var(--jkb-leaf), 21px 0px 0 var(--jkb-leaf), 6px 3px 0 var(--jkb-leaf), 9px 3px 0 var(--jkb-leaf), 18px 3px 0 var(--jkb-leaf), 21px 3px 0 var(--jkb-leaf), 9px 6px 0 var(--jkb-leaf), 12px 6px 0 var(--jkb-leaf), 15px 6px 0 var(--jkb-leaf), 18px 6px 0 var(--jkb-leaf), 0px 9px 0 var(--jkb-leaf), 3px 9px 0 var(--jkb-leaf), 12px 9px 0 var(--jkb-leaf), 15px 9px 0 var(--jkb-leaf), 24px 9px 0 var(--jkb-leaf), 27px 9px 0 var(--jkb-leaf), 3px 12px 0 var(--jkb-leaf), 6px 12px 0 var(--jkb-leaf), 9px 12px 0 var(--jkb-leaf), 12px 12px 0 var(--jkb-leaf), 15px 12px 0 var(--jkb-leaf), 18px 12px 0 var(--jkb-leaf), 21px 12px 0 var(--jkb-leaf), 24px 12px 0 var(--jkb-leaf), 9px 15px 0 var(--jkb-leaf), 12px 15px 0 var(--jkb-leaf), 15px 15px 0 var(--jkb-leaf), 18px 15px 0 var(--jkb-leaf), 12px 18px 0 var(--jkb-leaf), 15px 18px 0 var(--jkb-leaf), 6px 21px 0 var(--jkb-pot), 9px 21px 0 var(--jkb-pot), 12px 21px 0 var(--jkb-pot), 15px 21px 0 var(--jkb-pot), 18px 21px 0 var(--jkb-pot), 21px 21px 0 var(--jkb-pot), 6px 24px 0 var(--jkb-pot), 9px 24px 0 var(--jkb-pot), 12px 24px 0 var(--jkb-pot), 15px 24px 0 var(--jkb-pot), 18px 24px 0 var(--jkb-pot), 21px 24px 0 var(--jkb-pot), 9px 27px 0 var(--jkb-pot), 12px 27px 0 var(--jkb-pot), 15px 27px 0 var(--jkb-pot), 18px 27px 0 var(--jkb-pot), 9px 30px 0 var(--jkb-pot), 12px 30px 0 var(--jkb-pot), 15px 30px 0 var(--jkb-pot), 18px 30px 0 var(--jkb-pot); }
.jkb-pixel-cat { box-shadow: 6px 0px 0 var(--jkb-cat), 9px 0px 0 var(--jkb-cat), 24px 0px 0 var(--jkb-cat), 27px 0px 0 var(--jkb-cat), 6px 3px 0 var(--jkb-cat), 9px 3px 0 var(--jkb-cat), 12px 3px 0 var(--jkb-cat), 21px 3px 0 var(--jkb-cat), 24px 3px 0 var(--jkb-cat), 27px 3px 0 var(--jkb-cat), 6px 6px 0 var(--jkb-cat), 9px 6px 0 var(--jkb-cat), 12px 6px 0 var(--jkb-cat), 15px 6px 0 var(--jkb-cat), 18px 6px 0 var(--jkb-cat), 21px 6px 0 var(--jkb-cat), 24px 6px 0 var(--jkb-cat), 27px 6px 0 var(--jkb-cat), 6px 9px 0 var(--jkb-cat), 9px 9px 0 var(--jkb-ink), 12px 9px 0 var(--jkb-cat), 15px 9px 0 var(--jkb-cat), 18px 9px 0 var(--jkb-cat), 21px 9px 0 var(--jkb-ink), 24px 9px 0 var(--jkb-cat), 27px 9px 0 var(--jkb-cat), 6px 12px 0 var(--jkb-cat), 9px 12px 0 var(--jkb-cat), 12px 12px 0 var(--jkb-cat), 15px 12px 0 var(--jkb-cat), 18px 12px 0 var(--jkb-cat), 21px 12px 0 var(--jkb-cat), 24px 12px 0 var(--jkb-cat), 27px 12px 0 var(--jkb-cat), 12px 15px 0 var(--jkb-cat), 15px 15px 0 var(--jkb-cat), 18px 15px 0 var(--jkb-cat), 21px 15px 0 var(--jkb-cat), 24px 15px 0 var(--jkb-cat), 27px 15px 0 var(--jkb-cat), 30px 15px 0 var(--jkb-cat), 6px 18px 0 var(--jkb-cat), 9px 18px 0 var(--jkb-cat), 12px 18px 0 var(--jkb-cat), 15px 18px 0 var(--jkb-cat), 18px 18px 0 var(--jkb-cat), 21px 18px 0 var(--jkb-cat), 24px 18px 0 var(--jkb-cat), 27px 18px 0 var(--jkb-cat), 30px 18px 0 var(--jkb-cat), 33px 18px 0 var(--jkb-cat), 3px 21px 0 var(--jkb-cat), 6px 21px 0 var(--jkb-cat), 9px 21px 0 var(--jkb-cat), 12px 21px 0 var(--jkb-cat), 15px 21px 0 var(--jkb-cat), 18px 21px 0 var(--jkb-cat), 21px 21px 0 var(--jkb-cat), 24px 21px 0 var(--jkb-cat), 27px 21px 0 var(--jkb-cat), 30px 21px 0 var(--jkb-cat), 33px 21px 0 var(--jkb-cat), 36px 21px 0 var(--jkb-cat), 3px 24px 0 var(--jkb-cat), 6px 24px 0 var(--jkb-cat), 9px 24px 0 var(--jkb-cat), 12px 24px 0 var(--jkb-cat), 15px 24px 0 var(--jkb-cat), 18px 24px 0 var(--jkb-cat), 21px 24px 0 var(--jkb-cat), 24px 24px 0 var(--jkb-cat), 27px 24px 0 var(--jkb-cat), 30px 24px 0 var(--jkb-cat); }
```
