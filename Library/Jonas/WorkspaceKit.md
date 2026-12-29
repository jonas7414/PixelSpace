# Workspace Kit

```space-lua
if not js or not js.window then return end
local win=js.window
local doc=win.document
local kit={}
jonasWorkspaceKit=kit
local function tr(zh,en)
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local app=active:find("CorgiSpace",1,true) and corgiSpace or jonasKB
  if app and app.tr then return app.tr(zh,en) end
  return zh
end
local strokes={
  projects="M3 4h18v16H3ZM9 4v16M15 4v16M5 8h2m4 3h2m4-3h2",
  database="M3 4h18v16H3ZM3 10h18M3 15h18M10 10v10",
  folder="M3 6h7l2 2h9v12H3Z M3 11h18",
  find="M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6",
  theme="M12 3a9 9 0 1 0 9 10 8 8 0 0 1-9-10Z",
  trash="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  sidebar="M3 4h18v16H3ZM15 4v16",
  add="M5 12h14M12 5v14",
  today="M3 5h18v16H3ZM3 10h18M8 3v4m8-4v4M8 15h3",
  style="M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  file="M7 12l8-8a4 4 0 0 1 6 6L10 21A6 6 0 0 1 2 13L13 2M7 12l-1 1a2 2 0 0 0 3 3l8-8",
  heart="M2 12h5l3-8 4 16 3-8h5",
  star="M12 3l3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1Z",
  clock="M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2",
  close="M6 6l12 12M6 18L18 6",
  ai="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"
}
function kit.icon(name)
  local ns="http://www.w3.org/2000/svg"
  local svg=doc.createElementNS(ns,"svg")
  svg.setAttribute("viewBox","0 0 24 24")
  svg.setAttribute("aria-hidden","true")
  svg.setAttribute("class","jwk-icon")
  local path=doc.createElementNS(ns,"path")
  path.setAttribute("d",strokes[name])
  svg.appendChild(path)
  return svg
end
function kit.button(name,label,action,cls)
  return dom.button{type="button",class=(cls or "").." jwk-btn",onclick=action,kit.icon(name),dom.text(label)}
end
local state="online"
local completed
local function status()
  local client=win.client
  local source=client.realtimeEvents and client.realtimeEvents.source
  local view=client.ui and client.ui.viewState
  local previous=completed and (" · "..tr("上次同步 ","Last sync ")..completed) or ""
  if win.navigator.onLine==false then return "offline",tr("裝置離線","Device offline")..previous end
  if view and view.isOnline==false then return "offline",tr("伺服器離線","Server unavailable")..previous end
  local git=client.lastSyncState
  if git and git.state=="conflicted" then return "error",tr("Git 衝突","Git conflict")..previous end
  if git and git.state=="error" then return "error",tr("Git 同步錯誤","Git sync error")..previous end
  if git and git.state=="paused" then return "error",tr("Git 已暫停","Git paused")..previous end
  if state=="error" then return state,tr("同步失敗","Sync failed")..previous end
  if state=="busy" then return state,tr("同步中","Syncing")..previous end
  if not source or source.readyState~=1 then return "unknown",tr("連線未確認","Connection unconfirmed")..previous end
  return completed and "done" or "online",tr("已連線","Connected")..previous
end
local function paint()
  local kind,label=status()
  if doc.querySelector("dialog.jwh[open]") then doc.dispatchEvent(js.new(win.Event,"jwk-connection")) end
  local nodes=doc.querySelectorAll(".jwk-status")
  for i=0,nodes.length-1 do
    local node=nodes.item(i)
    if node.getAttribute("data-phase")~=kind then node.setAttribute("data-phase",kind) end
    if node.textContent~=label then node.textContent=label end
  end
  local bars=doc.querySelectorAll("#psx-studio,#csx-studio")
  for i=0,bars.length-1 do
    local bar=bars.item(i)
    if bar.getAttribute("data-phase")~=kind then bar.setAttribute("data-phase",kind) end
    if bar.lastElementChild.title~=label then bar.lastElementChild.title=label end
  end
end
function kit.badge()
  local phase,label=status()
  return dom.small{class="jwk-status",role="status",["data-phase"]=phase,dom.text(label)}
end
local function change(s)
  state=s
  if s=="done" then completed=os.date("%H:%M") end
  paint()
end
local function connect()
  doc.dispatchEvent(js.new(win.Event,"jwk-stop"))
  -- No task reads or notification prompts unless explicitly enabled.
  pcall(function()
    local owner=win.client.bootConfig.shareOwnerId
    local base=js.new(win.URL,doc.baseURI).pathname
    if owner and win.localStorage.getItem("ps.reminders:"..base..owner) then
      kit.reminders(false)
    end
  end)
  local ctrl=js.new(win.AbortController)
  doc.addEventListener("jwk-stop",function() ctrl.abort() end,{once=true})
  win.addEventListener("online",paint,{signal=ctrl.signal})
  doc.addEventListener("visibilitychange",paint,{signal=ctrl.signal})
  win.addEventListener("offline",paint,{signal=ctrl.signal})
  local bars=doc.querySelectorAll("#psx-studio,#csx-studio")
  for i=0,bars.length-1 do bars.item(i).dispatchEvent(js.new(win.Event,"jwk-ready")) end
  paint()
end
local function bytes(n)
  if n>=1048576 then return string.format("%.1f MB",n/1048576) end
  if n>=1024 then return string.format("%.1f KB",n/1024) end
  return tostring(n).." B"
end
function kit.inventory(files,links)
  local refs,rows,total={}, {},0
  for _,r in ipairs(links) do if r.to then refs[r.to]=true end end
  for _,f in ipairs(files) do
    local n=f.name
    local lower=n:lower()
    if not lower:match("%.md$") and not lower:match("%.psbin$") and not lower:match("^library/") and
       not lower:match("^ps%-recycle/") and not lower:match("^_plug/") and not lower:match("^%.") and
       not lower:match("/%.") and not lower:find("@eadir",1,true) and not lower:find("[:%c]") then
      local size=tonumber(f.size) or 0
      total=total+size
      table.insert(rows,{name=n,size=size,used=refs[n] or false,image=(f.contentType or ""):match("^image/")~=nil})
    end
  end
  table.sort(rows,function(a,b) if a.size==b.size then return a.name<b.name end return a.size>b.size end)
  return rows,total
end
function kit.attachments()
  local title=tr("附件管理","Attachments")
  local modal
  modal=dom.dialog{class="jwk-files",["aria-label"]=title,onclose=function() modal.remove() end}
  -- Keep modal shortcuts out of the underlying editor.
  modal.onkeydown=function(e)
    e.stopPropagation()
    if e.key=="Escape" and not e.isComposing then
      e.preventDefault()
      modal.close()
    end
  end
  local close=kit.button("close",tr("關閉","Close"),function() modal.close() end)
  modal.appendChild(dom.div{class="jwk-row",dom.strong{dom.text(title)},close})
  doc.body.appendChild(modal)
  modal.showModal()
  local loading=dom.p{tr("讀取清單中…","Loading…")}
  modal.appendChild(loading)
  local ok,rows,total=pcall(function()
    local links=query[[from r=index.relations("mention") select {to=r.to}]]
    return kit.inventory(space.listFiles(),links)
  end)
  if not modal.open then return end
  if not ok then loading.textContent=tr("無法讀取清單，請稍後重試。","Could not list files. Try again later."); return end
  loading.remove()
  local field=dom.input{type="search",placeholder=tr("搜尋檔名或路徑","Search by file or path"),["aria-label"]=title}
  local filter=dom.select{["aria-label"]=tr("篩選","Filter"),
    dom.option{value="all",tr("全部","All")},dom.option{value="images",tr("圖片","Images")},
    dom.option{value="pdf","PDF"},dom.option{value="large",tr("10 MiB 以上","10 MiB or more")},
    dom.option{value="unused",tr("未見索引引用","No indexed links")}}
  local summary=dom.small{role="status"}
  local list=dom.div{class="jwk-list"}
  local more
  local matches={}
  local count=0
  local generation=0
  local function append(batch)
    if batch~=generation or not modal.isConnected then return end
    local start=count+1
    local finish=math.min(#matches,count+24)
    count=finish
    more.disabled=true
    for i=start,finish do
      if batch~=generation or not modal.isConnected then return end
      local f=matches[i]
      local b=kit.button("file",f.name,function()
        if not space.fileExists(f.name) then editor.flashNotification(tr("找不到附件","File unavailable"),"warning"); return end
        modal.close()
        editor.navigate({path=f.name})
      end)
      b.appendChild(dom.small{dom.text(bytes(f.size))})
      if batch~=generation then return end
      list.appendChild(b)
    end
    if batch~=generation then return end
    more.disabled=false
    more.hidden=count>=#matches
  end
  local function draw()
    generation=generation+1
    local batch=generation
    if more then more.remove() end
    more=kit.button("add",tr("顯示更多","Show more"),function() append(batch) end)
    modal.appendChild(more)
    list.replaceChildren()
    matches={}
    count=0
    local q=field.value:lower()
    for _,r in ipairs(rows) do
      if (filter.value=="all" or (filter.value=="images" and r.image) or (filter.value=="pdf" and r.name:lower():sub(-4)==".pdf") or (filter.value=="large" and r.size>=10485760) or (filter.value=="unused" and not r.used)) and r.name:lower():find(q,1,true) then table.insert(matches,r) end
    end
    summary.textContent=#matches.." / "..#rows.." · "..tr("總容量 ","Total ")..bytes(total)
    if #matches==0 then list.appendChild(dom.p{tr("沒有符合的附件","No matching files")}) end
    append(batch)
  end
  field.oninput=draw
  filter.onchange=draw
  modal.appendChild(dom.div{class="jwk-row",field,filter})
  modal.appendChild(summary)
  modal.appendChild(dom.p{tr("依容量排序。未見索引引用的檔案仍可能被外部或相對連結使用。","Largest first. External or relative links may be missing from the index.")})
  modal.appendChild(list)
  draw()
end
function kit.lazy(node,load)
  if not win.IntersectionObserver then win.requestAnimationFrame(load); return end
  local observer
  local loaded=false
  local function activate()
    if loaded or not node.isConnected then return end
    loaded=true
    observer.disconnect()
    load()
  end
  observer=js.new(win.IntersectionObserver,function(entries)
    if entries[1] and entries[1].isIntersecting then
      activate()
    end
  end,{rootMargin="320px"})
  observer.observe(node)
  win.setTimeout(function()
    if not node.isConnected then observer.disconnect() elseif not loaded and node.getBoundingClientRect().top<win.innerHeight+320 then activate() end
  end,5000)
end
function kit.dock(bar,app,auto)
  local scroll=win.client.editorView and win.client.editorView.scrollDOM
  local home=app.indexName and app.indexName()==editor.getCurrentPage()
  local active=home and 1 or 0
  local function select(n)
    for i=1,5 do
      local b=bar.children.item(i-1)
      if i==n then b.setAttribute("aria-current","true") else b.removeAttribute("aria-current") end
    end
  end
  select(active)
  bar.removeAttribute("data-away")
  local ctrl=js.new(win.AbortController)
  local opt={signal=ctrl.signal,passive=true}
  bar.addEventListener("focusin",function() bar.removeAttribute("data-away") end,opt)
  local function mark(i)
    bar.children.item(i-1).addEventListener("click",function()
      if i==3 then return end
      select(i)
      if i~=1 then win.setTimeout(function() if not ctrl.signal.aborted then select(active) end end,1200) end
    end,opt)
  end
  for i=1,5 do mark(i) end
  if scroll and auto and not home then
    local last=scroll.scrollTop
    local away=false
    scroll.addEventListener("scroll",function()
      if not bar.isConnected then ctrl.abort(); return end
      local y=scroll.scrollTop
      if y>12 and math.abs(y-last)<24 then return end
      local nextAway=y>100 and y>last and y+scroll.clientHeight<scroll.scrollHeight-20
      last=y
      if nextAway~=away or (nextAway and not bar.hasAttribute("data-away")) then
        away=nextAway
        if away then bar.setAttribute("data-away","true") else bar.removeAttribute("data-away") end
      end
    end,opt)
  end
  paint()
  return function() ctrl.abort() end
end
event.listen{name="system:ready",run=connect}
event.listen{name="service-worker:online-status",run=paint}
event.listen{name="revisions:snapshot",run=paint}
event.listen{name="service-worker:file-synced",run=function()
  if state~="busy" then change("busy") end
  local stamp=os.time()
  kit.lastProgress=stamp
  if not kit.watch then
    local function check()
      if jonasWorkspaceKit~=kit or state~="busy" then kit.watch=nil; return end
      if os.time()-kit.lastProgress>=15 then change("online"); kit.watch=nil
      else kit.watch=win.setTimeout(check,16000) end
    end
    kit.watch=win.setTimeout(check,16000)
  end
end}
event.listen{name="service-worker:file-sync-complete",run=function() if state=="busy" then change("online") end end}
event.listen{name="service-worker:space-sync-complete",run=function() change("done") end}
event.listen{name="service-worker:sync-error",run=function() change("error") end}
local function openDatabase(projectsOnly)
  local ok,tools=pcall(js.importFromSpace,"Library/Jonas/database-studio.js?v=records4")
  local hasCalculations,calculations=pcall(js.importFromSpace,"Library/Jonas/database-calculations.js?v=1")
  local hasIndex,indexes=pcall(js.importFromSpace,"Library/Jonas/database-index.js?v=1")
  if not ok or not tools or not tools.open or not hasCalculations or not calculations or not calculations.compute
    or not hasIndex or not indexes or not indexes.createIndex then
    editor.flashNotification(tr("無法載入資料庫，請重新整理。","Could not load Database Studio."),"warning")
    return
  end
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local app=active:find("CorgiSpace",1,true) and corgiSpace or jonasKB
  local preview=app and app.previewTables and app.previewTables()
  tools.open(win.client,tr("中","en")=="en",function(path)
    if type(path)=="string" and path:match("^Databases/[^/]+/R%-[a-f0-9%-]+$") and space.fileExists(path..".md") then
      editor.navigate({path=path..".md"})
    end
  end,projectsOnly,preview==true,calculations,indexes)
end
local desk
local function attachmentIndex()
  local ok,mod=pcall(js.importFromSpace,"Library/Jonas/attachment-index.js?v=1")
  if ok and mod and mod.pagesFor then return mod end
  editor.flashNotification(tr("本機附件索引未載入。","Local attachment index unavailable."),"warning")
  return nil
end
local function hub(health)
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local app=active:find("CorgiSpace",1,true) and corgiSpace or jonasKB
  local include=not app or not app.includeText or app.includeText()
  local ok,tools=pcall(js.importFromSpace,"Library/Jonas/workspace-hub.js?v=documents4")
  if not ok or not tools or not tools.openHub then
    editor.flashNotification(tr("請檢查工作區工具是否完整安裝。","Check Workspace Kit installation."),"warning")
    return
  end
  local function pagesWithTag(tag)
    if type(tag)~="string" or tag=="" then return nil end
    local pages=query[[
      from page = index.contentPages(tag)
      select page.name
    ]]
    return table.concat(pages,"\n")
  end
  local attachments=nil
  if not health then attachments=attachmentIndex() end
  local function openPDF(path,page)
    if type(path)~="string" or not path:lower():match("%.pdf$") or type(page)~="number" or
      page<1 or page>99999 or page~=math.floor(page) then return end
    local request=js.new(win.Object)
    request.path=path
    request.page=page
    desk("reference",request)
  end
  tools.openHub(win.client,tr("中","en")=="en",health,include,pagesWithTag,attachments,openPDF)
end
-- Read on request or at an opted-in reminder time. The existing boards own edits.
local function markdownTasks()
  local tasks=query[[
    from t = index.tasks()
    where t.done == false
    limit 1001
  ]]
  local rows=js.new(win.Array)
  for _,t in ipairs(tasks) do
    local row=js.new(win.Array)
    row.push(t.page or "",t.pos or -1,t.text or "",t.name or "",t.state or "",t.done==true,t.due or "",t.date or "")
    rows.push(row)
  end
  return rows
end
function kit.today()
  local ok,tools=pcall(js.importFromSpace,"Library/Jonas/today.js?v=1")
  if not ok or not tools or not tools.openToday then
    return editor.flashNotification(tr("請檢查今日總覽是否完整安裝。","Check Today installation."),"warning")
  end
  tools.openToday(win.client,tr("中","en")=="en",markdownTasks,function()
    editor.navigate({path="",scrollTop=0})
  end)
end
local function plan(mode,show)
  local ok=pcall(function()
    local client,en=win.client,tr("中","en")=="en"
    if mode=="organize" then
      local active=doc.documentElement.getAttribute("data-sb-theme") or ""
      local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
      local guard=js.importFromSpace("Library/Jonas/"..pack.."/export.js?v=2.6.39")
      local tool=js.importFromSpace("Library/Jonas/inbox-organizer.js?v=1")
      local app=pack=="CorgiSpace" and corgiSpace or jonasKB
      local board=js.importFromSpace("Library/Jonas/"..pack.."/projects.js?v="..app.version.."-3")
      tool.openOrganizer(client,en,guard.checkSharePaths,board.parseBoard)
      return
    end
    local today=js.importFromSpace("Library/Jonas/today.js?v=1")
    if mode=="reminders" then
      local tool=js.importFromSpace("Library/Jonas/reminders.js?v=1")
      tool.reminders(client,en,today.collectToday,markdownTasks,show)
    else
      local tool=js.importFromSpace("Library/Jonas/planner.js?v=1")
      local prefix=config.get("journal.enabled",true) and config.get("journal.prefix","Journal/") or ""
      tool.openPlanner(client,en,today.collectToday,markdownTasks,function()
        editor.navigate({path="",scrollTop=0})
      end,function() kit.reminders(true) end,prefix)
    end
  end)
  if not ok and show then editor.flashNotification(tr("請檢查工作區工具、權限與連線。","Check workspace tools, permissions and connection."),"warning") end
end
function kit.calendar() plan("calendar",true) end
function kit.reminders(show) plan("reminders",show) end
function kit.organize() plan("organize",true) end
command.define{name="Workspace: Calendar",run=kit.calendar}
command.define{name="Workspace: Task reminders",requireMode="rw",run=function() kit.reminders(true) end}
command.define{name="Workspace: Organize inbox",requireMode="rw",run=kit.organize}
local function inbox(draft)
  local client=win.client
  if client.isReadOnlyMode() then error(tr("唯讀工作區","Read-only space")) end
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
  local guard=js.importFromSpace("Library/Jonas/"..pack.."/export.js?v=2.6.39")
  local tools=js.importFromSpace("Library/Jonas/inbox.js?v=1")
  local en=tr("中","en")=="en"
  if not draft then return tools.openInbox(client,en,js.new(win.Object),guard.checkSharePaths) end
  local handles=js.new(win.Array)
  for _,file in ipairs(draft.files or {}) do
    local fields=js.new(win.Array)
    fields.push(file.handle,file.name,file.type,file.size)
    handles.push(fields)
  end
  return tools.openShared(client,en,draft.title or "",draft.text or "",draft.url or "",handles,guard.checkSharePaths)
end
function kit.inbox()
  local ok=pcall(inbox)
  if not ok then
    editor.flashNotification(tr("無法開啟快速收件匣，請檢查安裝及權限。","Check Quick inbox installation and permissions."),"warning")
  end
end
command.define{name="Workspace: Today",run=kit.today}
command.define{name="Workspace: Quick inbox",requireMode="rw",run=kit.inbox}
-- A failed or cancelled native capture must remain pending in Core.
if service and service.define then
  service.define{
    selector="capture",
    match=function(draft)
      if win.client.isReadOnlyMode() or #(draft.files or {})>4 then return nil end
      local limit=config.get("maximumDocumentSize",10)
      if type(limit)~="number" or limit<=0 then return nil end
      local total=0
      for _,f in ipairs(draft.files or {}) do
        if f.type~="image/png" and f.type~="image/jpeg" then return nil end
        if type(f.size)~="number" or f.size<=0 or f.size>limit*1048576 then return nil end
        total=total+f.size
      end
      if total>8388608 then return nil end
      return {name=tr("快速收件匣","Quick inbox"),description=tr("預覽後存到目前工作區的 Inbox","Preview and save to this Space's Inbox")}
    end,
    run=function(draft)
      if inbox(draft)~=true then error(tr("未儲存，請保留草稿。","Not saved. Retain the draft.")) end
    end
  }
end

desk=function(mode,request)
  local ok,tools=pcall(js.importFromSpace,"Library/Jonas/study-desk.js?v=pdf3")
  if not ok or not tools or not tools.openDesk then
    editor.flashNotification(tr("請確認已安裝參考工具。","Check Study Desk installation."),"warning")
    return
  end
  local guard=nil
  if mode=="archive" then
    local active=doc.documentElement.getAttribute("data-sb-theme") or ""
    local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
    local loaded,module=pcall(js.importFromSpace,"Library/Jonas/"..pack.."/export.js?v=2.6.39")
    if not loaded or not module or not module.checkSharePaths then
      return editor.flashNotification(tr("無法確認同步分享，請重新載入。","Cannot check live links. Reload and retry."),"warning")
    end
    guard=module.checkSharePaths
  end
  local attachments=nil
  local searchTools=nil
  if mode=="reference" or mode=="attachments" then attachments=attachmentIndex() end
  if mode=="attachments" then
    local ready,mod=pcall(js.importFromSpace,"Library/Jonas/workspace-hub.js?v=documents4")
    if not ready or not mod or not mod.findAttachments then
      editor.flashNotification(tr("請更新工作區搜尋工具。","Update Workspace search tools."),"warning")
      return
    end
    searchTools=mod
  end
  tools.openDesk(win.client,tr("中","en")=="en",mode,win.client.getIndexRef().path,guard,attachments,request,searchTools)
end
function kit.reference() desk("reference") end
function kit.research() desk("research") end
-- The workbench has no startup listeners. The assistant and live-share
-- checks use the same scoped adapters as the individual workspace tools.
local function workbench(tab)
  local ok=pcall(function()
    local board=js.importFromSpace("Library/Jonas/workspace-board.js?v=1")
    local deps=js.new(win.Object)
    deps.model=js.importFromSpace("Library/Jonas/workspace-model.js?v=1")
    deps.source=js.importFromSpace("Library/Jonas/curate.js?v=curate3")
    deps.today=js.importFromSpace("Library/Jonas/today.js?v=1")
    deps.tasks=markdownTasks
    deps.home=function() editor.navigate({path="",scrollTop=0}) end
    deps.checkShares=function(path)
      local active=doc.documentElement.getAttribute("data-sb-theme") or ""
      local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
      local guard=js.importFromSpace("Library/Jonas/"..pack.."/export.js?v=2.6.39")
      local paths=js.new(win.Array)
      paths.push(path)
      return guard.checkSharePaths(paths)
    end
    deps.study=function() return js.importFromSpace("Library/Jonas/study-desk.js?v=pdf3") end
    deps.research=function()
      local kit=js.new(win.Object)
      kit.docs=js.importFromSpace("Library/Jonas/ai-documents.js?v=1")
      kit.attachments=attachmentIndex()
      kit.suitable=js.importFromSpace("Library/Jonas/ai-insights.js?v=1").suitable
      kit.ask=js.importFromSpace("Library/Jonas/codex-tools.js?v=studio2-guard1").askScopedCodex
      return kit
    end
    board.openWorkbench(win.client,tr("中","en")=="en",tab,deps)
  end)
  if not ok then editor.flashNotification(tr("請同步工作台程式後再試。","Sync Workbench files and retry."),"warning") end
end
command.define{name="Workspace: Workbench",run=function() workbench("overview") end}
command.define{name="Workspace: Note views",run=function() workbench("query") end}
command.define{name="Workspace: Quick templates",requireMode="rw",run=function() workbench("actions") end}
command.define{name="Workspace: Week plan",run=function() workbench("week") end}
command.define{name="Workspace: Research topics",requireMode="rw",run=function() workbench("topics") end}

function kit.clip() desk("clip") end
function kit.searchAttachments() desk("attachments") end
command.define{name="Workspace: Web clip",run=kit.clip}
command.define{name="Workspace: Search attachments",run=kit.searchAttachments}
function kit.archive() desk("archive") end
command.define{name="Workspace: Reference pane",run=kit.reference}
command.define{name="Workspace: Research notes",run=kit.research}
command.define{name="Workspace: Archive folder",requireMode="rw",run=kit.archive}
function kit.search() hub(false) end
function kit.health() hub(true) end
local function workspaceTool(moduleName,action,pack)
  local version=moduleName=="curate" and "curate3" or moduleName=="knowledge-audit" and "audit2" or "safety1"
  local ok,tools=pcall(js.importFromSpace,"Library/Jonas/"..moduleName..".js?v="..version)
  if ok and tools and tools[action] then
    local opened=pcall(tools[action],win.client,tr("中","en")=="en",pack)
    if opened then return end
  end
  editor.flashNotification(tr("無法開啟，請確認工作區工具已更新。","Unable to open. Check Workspace Kit updates."),"warning")
end
command.define{name="Workspace: Offline center",run=function() workspaceTool("offline-center","openOffline") end}
command.define{name="Workspace: My shares",run=function() workspaceTool("share-center","openShares") end}
function kit.continuity()
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  workspaceTool("continuity","openContinuity",active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase")
end
function kit.dual() workspaceTool("dual-window","openDual") end
function kit.cards() workspaceTool("review-cards","openCards") end
function kit.audit() workspaceTool("knowledge-audit","openAudit") end
function kit.curate()
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
  local ok,guard=pcall(js.importFromSpace,"Library/Jonas/"..pack.."/export.js?v=2.6.39")
  if not ok or not guard or not guard.checkSharePaths then
    return editor.flashNotification(tr("無法確認同步分享。","Unable to check live links."),"warning")
  end
  workspaceTool("curate","openCurate",guard.checkSharePaths)
end
function kit.study()
  local choices={{name=tr("知識庫健康報告","Knowledge audit"),value="audit"}}
  if not win.client.isReadOnlyMode() then
    table.insert(choices,{name=tr("間隔複習與回顧","Review cards"),value="cards"})
    table.insert(choices,{name=tr("標籤與合併","Tags & merge"),value="curate"})
  end
  local pick=editor.filterBox(tr("知識整理與複習","Organize & review"),choices)
  if pick and pick.value=="audit" then kit.audit()
  elseif pick and pick.value=="cards" then kit.cards()
  elseif pick and pick.value=="curate" then kit.curate() end
end
command.define{name="Workspace: Review cards",requireMode="rw",run=kit.cards}
command.define{name="Workspace: Knowledge audit",run=kit.audit}
command.define{name="Workspace: Tags and merge",requireMode="rw",run=kit.curate}
command.define{name="Workspace: Organize and review",run=kit.study}
local function assist(mode)
  local function launch()
    local en=tr("中","en")=="en"
    local ai=js.importFromSpace("Library/Jonas/codex-tools.js?v=studio2-guard1")
    if not ai.askScopedCodex then error("Studio update required") end
    if mode=="documents" then
      local index=attachmentIndex()
      if not index then return end
      local tool=js.importFromSpace("Library/Jonas/ai-documents.js?v=1")
      return tool.openDocuments(win.client,en,index,ai.askScopedCodex)
    end
    local source=js.importFromSpace("Library/Jonas/curate.js?v=curate3")
    if mode=="insights" then
      local tool=js.importFromSpace("Library/Jonas/ai-insights.js?v=1")
      return tool.openInsights(win.client,en,source.noteAccess,ai.askScopedCodex)
    end
    local active=doc.documentElement.getAttribute("data-sb-theme") or ""
    local pack=active:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
    local guard=js.importFromSpace("Library/Jonas/"..pack.."/export.js?v=2.6.39")
    local tool=js.importFromSpace("Library/Jonas/ai-batch.js?v=1")
    tool.openBatch(win.client,en,source.noteAccess,ai.askScopedCodex,guard.checkSharePaths)
  end
  local ok=pcall(launch)
  if not ok then editor.flashNotification(tr("無法開啟 AI 知識助理，請確認已同步。","Cannot open assistant. Check sync."),"warning") end
end
function kit.assist()
  local items={{name=tr("文件引用問答","Document Q&A"),value="documents"}}
  if not win.client.isReadOnlyMode() then
    table.insert(items,{name=tr("分類、關聯與回顧","Insights & review"),value="insights"})
    table.insert(items,{name=tr("逐篇審查改寫","Review rewrites"),value="batch"})
  end
  local pick=editor.filterBox(tr("AI 知識助理","AI knowledge assistant"),items)
  if pick then assist(pick.value) end
end
command.define{name="Workspace: AI assistant",requireMode="rw",run=kit.assist}
command.define{name="Workspace: AI insights",requireMode="rw",run=function() assist("insights") end}
command.define{name="Workspace: AI batch",requireMode="rw",run=function() assist("batch") end}
command.define{name="Workspace: AI documents",requireMode="rw",run=function() assist("documents") end}
command.define{name="Workspace: Continue workspace",run=kit.continuity}
command.define{name="Workspace: Dual window",requireMode="rw",run=kit.dual}
command.define{name="Workspace: Archive recovery",run=function() desk("recovery") end}
command.define{name="Workspace: Review trash",requireMode="rw",run=function()
  local active=doc.documentElement.getAttribute("data-sb-theme") or ""
  local app=active:find("CorgiSpace",1,true) and corgiSpace or jonasKB
  if app and app.recycleBin then app.recycleBin() end
end}
command.define{name="Workspace: Unified Search",opensInput=true,key="Ctrl-Alt-k",mac="Cmd-Alt-k",run=kit.search}
command.define{name="Workspace: Sync and History",run=kit.health}
function kit.database() openDatabase(false) end
function kit.projects() openDatabase(true) end
command.define{name="Workspace: Project Studio",run=kit.projects}
command.define{name="Workspace: Database Studio",run=kit.database}
command.define{name="Workspace: Attachments",run=kit.attachments}
if win.client and win.client.systemReady then connect() end
```

```space-style
#sb-main:has(> #jsd-reference) #sb-editor { min-width:0; }
.jsd { font:14px/1.55 var(--ui-font); color:var(--root-color); background:var(--root-background-color); box-sizing:border-box; padding:14px; overflow-wrap:anywhere; }
dialog.jsd { border:1px solid var(--ui-surface-border-color); border-radius:16px; width:min(720px,95vw); max-height:86dvh; overflow:auto; }
dialog.jsd::backdrop { background:#0005; }
#jsd-reference { flex:0 0 var(--pane,40%); min-width:0; overflow:auto; border-inline-start:1px solid var(--ui-surface-border-color); }
.jsd-row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-block:6px; }
.jsd-row strong { flex:1; min-width:70px; }
.jsd :is(input,button) { min-width:0; font:inherit; color:inherit; background:var(--subtle-background-color); border:1px solid var(--ui-surface-border-color); padding:6px 10px; border-radius:8px; }
.jsd input:not([type=checkbox]) { flex:1 1 96px; }
.jsd button { cursor:pointer; text-align:start; }
.jsd button:hover { border-color:var(--ui-accent-color); }
.jsd button:disabled { opacity:.5; cursor:default; }
.jsd-list { overflow:auto; max-height:32dvh; }
#jsd-reference .jsd-list { max-height:65dvh; }
.jsd-list :is(button,label) { display:block; width:100%; padding:7px; background:transparent; box-sizing:border-box; }
.jsd :is(pre,.jsd-answer) { white-space:pre-wrap; overflow-wrap:anywhere; padding:10px; line-height:1.7; }
.jsd-view pre { max-height:40dvh; overflow:auto; }
#jsd-reference pre { max-height:65dvh; font-family:inherit; }
#jsd-reference object { width:100%; height:55dvh; }
.jsd-answer:not(:empty) { border-inline-start:3px solid var(--ui-accent-color); }
@media(max-width:760px) {
  #jsd-reference { position:fixed; inset:auto 0 0; height:var(--pane,42%); border-top:1px solid var(--ui-surface-border-color); z-index:30; }
  #jsd-reference object { height:32dvh; }
}
@media print { #jsd-reference { display:none; } }
.jwk-files.jwh { width:min(720px,94vw); }
.jwh .jwk-row strong { font-size:15px; overflow-wrap:anywhere; }
.jwh-results { overflow:auto; max-height:53dvh; overscroll-behavior:contain; }
.jwh-results button { display:block; width:100%; text-align:start; overflow-wrap:anywhere; border-color:transparent; background:transparent; }
.jwh-results button:is(.active,:focus-visible,:hover) { background:color-mix(in srgb,var(--ui-accent-color) 12%,transparent); }
.jwh-results small { display:block; margin-top:3px; }
.jwh-results mark { color:inherit; background:#e9ad3644; }
.jwh button:disabled { opacity:.55; cursor:default; }
.jwk-icon { width:18px; height:18px; stroke:currentColor; fill:none; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; flex:none; }
.jwk-btn:not([hidden]) { display:inline-flex; align-items:center; gap:7px; justify-content:center; }
.jwk-btn .jwk-icon { color:var(--ui-accent-color); }
.jwk-status { display:inline-flex; align-items:center; gap:5px; color:var(--subtle-color); font:12px/1.5 system-ui; }
.jwk-status::before { content:""; background:var(--tone-info); width:7px; height:7px; border-radius:50%; }
.jwk-status[data-phase=done]::before { background:var(--tone-success); }
.jwk-status:is([data-phase=error],[data-phase=offline]) { color:var(--tone-danger); }
.jwk-status:is([data-phase=error],[data-phase=offline])::before { background:currentColor; }
.jwk-files { width:min(580px,94vw); max-height:84dvh; overflow:auto; box-sizing:border-box; padding:16px; border:1px solid var(--ui-surface-border-color); border-radius:14px; background:var(--root-background-color); color:var(--root-color); font:14px/1.5 var(--ui-font); }
.jwk-files::backdrop { background:#0006; }
.jwk-files :is(input,select,button) { min-height:44px; padding:7px 10px; color:inherit; background:var(--subtle-background-color); border:1px solid var(--ui-surface-border-color); border-radius:8px; font:inherit; min-width:0; }
.jwk-files :is(input,select) { font-size:16px; }
.jwk-files input { flex:1 1 150px; }
.jwk-files button { cursor:pointer; }
.jwk-files :is(p,small) { color:var(--subtle-color); font-size:13px; }
.jwk-row { display:flex; gap:8px; justify-content:space-between; align-items:center; flex-wrap:wrap; margin-bottom:10px; }
.jwk-row strong { font-size:18px; }
.jwk-list .jwk-btn { width:100%; text-align:start; justify-content:flex-start; margin-bottom:6px; overflow-wrap:anywhere; }
.jwk-list small { margin-inline-start:auto; flex:none; }
:is(#psx-studio,#csx-studio) button[aria-current=true] { background:color-mix(in srgb,var(--ui-accent-color) 14%,transparent); box-shadow:inset 0 2px var(--ui-accent-color); }
:is(#psx-studio,#csx-studio)[data-away=true]:not(:focus-visible):not(:has(:focus-visible)) { transform:translateY(105%); margin-bottom:-48px; }
:is(#psx-studio,#csx-studio):is([data-phase=offline],[data-phase=error]) button:last-child { position:relative; }
:is(#psx-studio,#csx-studio):is([data-phase=offline],[data-phase=error]) button:last-child::after { content:"!"; position:absolute; right:10%; top:0; background:var(--tone-danger); color:var(--root-background-color); border-radius:50%; width:15px; height:15px; }
@media (prefers-reduced-motion:no-preference) {
  :is(#psx-studio,#csx-studio) { transition:transform .16s ease; }
}
@media (max-width:360px) {
  .jwk-btn:not([hidden]) { gap:4px; }
  .jwk-btn .jwk-icon { width:16px; height:16px; }
}
```

```space-style
.jds {
  --line:var(--ui-surface-border-color); --soft:var(--subtle-background-color);
  --accent:var(--ui-accent-color);
  color:var(--root-color); background:var(--root-background-color);
  width:min(1060px,95vw); height:min(790px,90dvh); padding:0;
  border:1px solid var(--line); border-radius:16px; box-shadow:0 20px 70px #0004;
  font:14px/1.5 var(--ui-font,system-ui),"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif; overflow:hidden;
}
.jds[open] { display:flex; flex-direction:column; }
.jds::backdrop { background:#080e1688; }
.jds * { box-sizing:border-box; }
.jds header,.jds-row { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
.jds header { flex-wrap:nowrap; border-bottom:1px solid var(--line); padding:12px 20px; }
.jds header strong { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:18px; }
.jds .jds-close { font-size:22px; line-height:1; }
.jds section { padding:18px 20px 40px; overflow:auto; min-height:0; flex:1; overscroll-behavior:contain; }
.jds :is(button,input,select) { background:var(--root-background-color); color:inherit; border:1px solid var(--line); border-radius:8px; font:inherit; padding:7px 10px; min-height:36px; max-width:100%; }
.jds button { cursor:pointer; overflow-wrap:anywhere; }
.jds button:hover,.jds button[aria-pressed=true] { background:var(--soft); border-color:var(--accent); }
.jds button[aria-pressed=true] { color:var(--accent); font-weight:650; }
.jds button.jds-primary { background:var(--accent); color:var(--ui-accent-contrast-color); font-weight:650; }
.jds :focus-visible { outline:2px solid var(--accent); outline-offset:1px; }
.jds input[type=checkbox] { min-height:0; height:22px; width:22px; accent-color:var(--accent); }
.jds input[type=search] { flex:1 1 160px; min-width:0; }
.jds small,.jds p { color:var(--subtle-color); }
.jds .jds-status:not(:empty),.jds small.jds-warning { color:var(--tone-danger); padding:8px 18px; overflow-wrap:anywhere; }
.jds-library,.jds-form { max-width:560px; margin:2vh auto; display:grid; gap:14px; }
.jds-library :is(p,h2) { margin:0; }
.jds .jds-db { text-align:left; padding:14px; border-inline-start:4px solid var(--accent); }
.jds label { display:grid; gap:5px; }
.jds label[hidden],.jds button[hidden] { display:none; }
.jds-rules { display:grid; gap:10px; }
.jds-rules input,.jds-rules select { min-width:80px; flex:1 1 95px; }
.jds .jds-row { margin-bottom:10px; }
.jds-tools { padding-bottom:4px; }
.jds-output { min-width:0; }
.jds .jds-links { display:grid; gap:6px; min-width:0; }
.jds .jds-links select[multiple] { width:100%; height:auto; min-height:8em; }
.jds [data-db-link],.jds [data-db-value] { max-width:22em; white-space:normal; overflow-wrap:anywhere; }
.jds [data-db-value] { display:block; font-variant-numeric:tabular-nums; }
.jds .jds-form [hidden],.jds .jds-row[hidden] { display:none!important; }
.jds .jds-page { display:grid; gap:6px; min-width:0; }
.jds .jds-day .jds-row { gap:2px; flex-wrap:wrap; font-size:.86em; }
.jds-scroll { overflow:auto; max-height:54dvh; border:1px solid var(--line); border-radius:10px; }
.jds table { border-spacing:0; width:100%; margin:0; text-align:left; }
.jds :is(th,td) { padding:5px; border:0; border-bottom:1px solid var(--line); min-width:119px; }
.jds th { position:sticky; top:0; background:var(--soft); text-align:left; z-index:1; padding:10px; }
.jds td:first-child { min-width:155px; }
.jds td:last-child { position:sticky; right:0; background:var(--root-background-color); min-width:80px; }
.jds td .jds-row { margin:0; }
.jds td :is(select,input:not([type=checkbox])) { width:100%; border-color:transparent; }
.jds .jds-dirty td,.jds td :is(input,select):hover { background:var(--soft); }
.jds-gallery { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,215px),1fr)); gap:10px; }
.jds-board { display:flex; gap:10px; overflow:auto; }
.jds-lane { flex:1 0 216px; max-width:320px; background:var(--soft); padding:10px; border-radius:12px; }
.jds-lane .jds-row { justify-content:space-between; overflow-wrap:anywhere; }
.jds-tile { margin-bottom:9px; background:var(--root-background-color); border-radius:9px; }
.jds-tile select { width:100%; }
.jds .jds-card { display:flex; flex-direction:column; text-align:left; gap:6px; width:100%; padding:14px; }
.jds-gallery .jds-card { border-top:3px solid var(--accent); min-height:110px; }
.jds-calendar { display:grid; grid-template-columns:repeat(7,minmax(88px,1fr)); min-width:620px; gap:1px; background:var(--line); }
.jds-calendar>* { background:var(--root-background-color); text-align:center; padding:4px; }
.jds-day { min-height:83px; }
.jds-day button { border:0; min-height:26px; padding:3px; font-size:13px; }
.jds-day .jds-event { width:100%; text-align:left; background:var(--soft); border-left:3px solid var(--accent); margin-bottom:2px; }
@media(max-width:600px){
 .jds { width:100vw; max-width:100vw; height:100dvh; max-height:100dvh; border-radius:0; padding-block:env(safe-area-inset-top) env(safe-area-inset-bottom); }
 .jds header,.jds section { padding:10px; }
 .jds :is(input,select) { font-size:16px; }
 .jds :is(button,select,input:not([type=checkbox])) { min-height:44px; }
 .jds .jds-row { gap:5px; }
 .jds button { padding-inline:8px; }
 .jds input[type=search] {flex-basis:100%}
 .jds .jds-lane { flex-basis:74vw; }
 .jds .jds-form,.jds .jds-library { grid-template-columns:minmax(0,1fr); }
}
```

```space-style
.jps-overview { display:flex; align-items:center; flex-wrap:wrap; gap:7px; padding:12px; background:var(--soft); border-radius:12px; margin-bottom:12px; }
.jps-progress { display:grid; flex:1 1 170px; grid-template-columns:auto minmax(70px,1fr); align-items:center; gap:0 12px; margin-right:10px; }
.jps-progress strong { font-size:22px; grid-row:span 2; font-variant-numeric:tabular-nums; }
.jps-progress progress { width:100%; height:10px; accent-color:var(--accent); }
.jps-badges { display:flex; gap:5px; flex-wrap:wrap; }
.jps-badges span { font-size:12px; font-weight:600; padding:2px 7px; border-radius:8px; background:var(--soft); }
.jds .jps-late,.jds .jps-overdue input[type=date] { color:var(--tone-danger); }
.jds .jps-done { color:var(--tone-success); }
.jds .jps-high { color:var(--tone-warning); }
.jds .jps-today { color:var(--tone-info); }
.jds .jps-target { box-shadow:inset 0 0 0 2px var(--accent); }
.jds .jps-moving { opacity:.5; }
.jds .jds-board .jds-card { cursor:grab; }
.jds .jds-board .jds-card:active { cursor:grabbing; }
@media(max-width:600px){
 .jds .jps-progress { flex-basis:100%; }
 .jds .jps-overview button { flex:1 1 40%; }
}
```

```space-style
/* Desktop layout follows the available editor and dialog width. */
@media screen and (min-width:801px) {
  #sb-editor .cm-content:has(.sb-page-slot :is(.jkb-dashboard,.corgispace-dashboard)) {
    max-width:min(100%,clamp(1040px,84vw,1480px));
  }
  #sb-editor .sb-page-slot :is(.jkb-dashboard,.corgispace-dashboard) {
    max-width:100%; container:desktop-home / inline-size;
  }
  .psw-layout-root > .psw-row:first-child { gap:6px; }
  .psw-layout-root > .psw-row:first-child :is(button,select) { min-height:36px; }
  .psw-layout-root > .psw-row:first-child button.jwk-btn { min-height:36px; }
  :is(.jkb-actions,.corgispace-actions) .jwk-btn { min-height:40px; gap:7px; }
  :is(.jkb-dashboard,.corgispace-dashboard) .psw-heat { max-width:360px; }
  .jwk-btn .jwk-icon { width:17px; height:17px; align-self:center; }
  .jds[open] { width:min(94vw,1540px); height:min(92dvh,1140px); max-height:96dvh; }
  .jds header { padding:9px 16px; }
  .jds section { padding:14px 16px 16px; }
  .jds section:has(>.jds-tools) { display:flex; flex-direction:column; }
  .jds .jds-tools { flex:none; }
  .jds .jds-output { display:flex; flex-direction:column; min-height:160px; flex:1; }
  .jds-output > :not(.jds-scroll,.jds-board,.jds-gallery) { flex:none; }
  .jds .jds-scroll,.jds .jds-board,.jds .jds-gallery { overflow:auto; min-height:88px; max-height:none; overscroll-behavior:contain; }
  .jds .jds-board { align-items:flex-start; gap:10px; }
  .jds .jds-lane { flex:1 0 175px; max-width:none; min-width:0; min-height:100%; padding:0 9px 8px; }
  .jds .jds-lane > .jds-row { position:sticky; top:0; z-index:1; background:var(--soft); margin:0; padding:7px 0; }
  .jds .jds-lane > .jds-row strong { min-width:0; flex:1; }
  .jds .jds-board .jds-card { padding:10px; gap:3px; }
  .jds .jds-tile select { min-height:32px; padding:4px 8px; }
  .jds th:last-child { right:0; z-index:2; }
  .jds .jds-calendar > small { position:sticky; top:0; z-index:1; background:var(--soft); }
  .jds .jds-calendar { grid-auto-rows:minmax(0,auto); }
  .jds .jds-gallery { align-content:start; }
  .jds .jds-tools .jds-row,.jds .jds-output > .jds-row { margin-bottom:8px; }
  .jds .jps-overview { margin-bottom:8px; padding:8px 10px; }
  .jds .jds-output > button { align-self:center; margin-top:6px; }
  #sb-main .jes-columns { grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr)); }
  .jes-dialog:has(.jes-pair) { width:min(840px,90vw); }
  .jes-dialog:has(.jes-pair) textarea { min-height:260px; }
}
@container desktop-home (min-width:1040px) {
  .psw-layout-root { display:grid; grid-template-columns:minmax(0,1.18fr) minmax(0,1fr); gap:0 26px; align-items:start; }
  .psw-layout-root > * { min-width:0; grid-column:1/-1; }
  .psw-layout-root > div:has(> .psw-index):has(+ div > :is(.jkb-list,.corgispace-list)),
  .psw-layout-root > div:has(> .psw-index) + div:has(> :is(.jkb-list,.corgispace-list)),
  .psw-layout-root > div:has(> :is(.jkb-list,.corgispace-list)):has(+ div > .psw-index),
  .psw-layout-root > div:has(> :is(.jkb-list,.corgispace-list)) + div:has(> .psw-index) { grid-column:auto; }
}
@media screen and (min-width:801px) and (max-height:780px) {
  .jds[open] { height:95dvh; }
  .jds header { padding-block:5px; }
  .jds section { padding:9px 12px; }
  .jds .jds-tools { display:flex; flex-wrap:wrap; gap:0 8px; }
  .jds .jds-tools .jds-row:last-child { flex:1 1 390px; }
  .jds .jds-tools input[type=search] { flex:1 1 90px; }
  .jds .jds-tools :is(button,select,input) { min-height:32px; padding:5px 7px; font-size:13px; }
  .jds .jds-tools .jds-row { margin-bottom:5px; }
  .jds .jps-overview { padding:4px 8px; }
  .jds .jds-day { min-height:62px; }
  #sb-editor .jkb-hero { padding-block:10px; }
  #sb-editor .jkb-summary-row { margin-block:10px; }
  #sb-editor .corgispace-hero { padding-bottom:8px; }
  #sb-editor .corgispace-hero .corgispace-scene { height:134px; }
  #sb-editor .ps-projects { margin-block:10px; }
}
@container desktop-home (max-width:640px) {
  .jkb-dashboard .jkb-hero { grid-template-columns:minmax(0,1fr) 108px; gap:4px 8px; }
  .jkb-hero .jkb-pixel-scene { zoom:.7; }
  .corgispace-dashboard .corgispace-hero { grid-template-columns:minmax(0,1fr) 36%; gap:6px; }
  .corgispace-hero .corgispace-stats,.jkb-summary-row .jkb-stats { gap:5px; }
  .corgispace-hero .corgispace-stat,.jkb-summary-row .jkb-stat { padding:8px 5px; overflow-wrap:anywhere; }
  .corgispace-hero .corgispace-scene { height:110px; }
  .corgispace-hero .corgispace-room { zoom:.6; }
  .jkb-dashboard .jkb-summary-row { grid-template-columns:minmax(0,1fr) 30%; gap:6px; }
  :is(.jkb-dashboard,.corgispace-dashboard) :is(.jkb-actions,.corgispace-actions) { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr)); gap:5px; }
  :is(.jkb-actions,.corgispace-actions) .jwk-btn { font-size:13px; white-space:normal; padding-inline:4px; }
  .psw-layout-root .pt-top { flex-wrap:wrap; }
  .psw-layout-root .pt-actions { flex-wrap:wrap; }
  .psw-layout-root > .psw-row:first-child .jwk-btn { flex:1 1 auto; }
}

/* Keep recent work within reach. Saved section order stays in the DOM. */
:is(.jkb-dashboard,.corgispace-dashboard):has(> .psw-layout-root) {
  display:flex;flex-direction:column;min-width:0;
}
.jkb-dashboard > .jkb-summary-row,.corgispace-dashboard > .corgispace-hero {order:2;margin-top:20px}
.psw-layout-root > .psw-row:first-child {padding-block:8px;gap:7px}
.psw-layout-root > .psw-row:first-child > small:not(.jwk-status) {display:none}
.psw-layout-root > .psw-row:first-child > select {margin-left:0}
.psw-layout-root > .psw-row:first-child > button[data-action="create"] {
  background:var(--ui-accent-color);color:var(--ui-accent-contrast-color);border-color:transparent
}
@media (max-width:700px) {
  :is(.jkb-dashboard,.corgispace-dashboard) > .psw-layout-root {order:-1}
  .psw-layout-root > .psw-row:first-child {display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .psw-layout-root > .psw-row:first-child > :is(button,select,.jwk-btn) {margin:0;min-width:0;min-height:40px}
  .psw-layout-root > .psw-row:first-child > :is(button,select) {font-size:13px}
  .psw-layout-root > .psw-row:first-child > [data-action] {order:-1}
  .psw-layout-root > .psw-row:first-child > .jwk-status {grid-column:1/-1}
}
```
