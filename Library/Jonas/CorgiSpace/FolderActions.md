---
description: CorgiSpace note and folder deletion with explicit confirmation.
pageDecoration:
  hide: true
---

# CorgiSpace folder actions

```space-lua
corgiSpace = corgiSpace or {}
local tr=corgiSpace.tr or function(zh) return zh end

-- Space file names are relative paths. Refuse hidden, ambiguous or system paths.
local function validPath(path)
  if type(path) ~= "string" or path == "" or path:sub(1,1) == "/" or path:sub(-1) == "/" or
     path:find("//",1,true) or path:find("\\",1,true) or path:find(":",1,true) or path:find("[%c]") then return false end
  for part in path:gmatch("[^/]+") do
    if part:sub(1,1) == "." or part:lower()=="_plug" or part:lower()=="@eadir" then return false end
  end
  return true
end

local function under(path, folder)
  return path:sub(1,#folder+1) == folder .. "/"
end

local function protected(path, indexPage)
  local lower = path:lower()
  if lower=="ps-recycle" or under(lower,"ps-recycle") or lower=="home.md" then return true end
  if lower == "library" or under(lower,"library") or lower == "clay/home.md" or lower == "corgi/home.md" or lower == "jonas/home.md" or lower == "index.md" or lower == "config.md" then return true end
  if type(indexPage) == "string" and indexPage ~= "" then
    local index = indexPage:lower()
    if index:sub(-3) ~= ".md" then index = index .. ".md" end
    if lower == index then return true end
  end
  return false
end

-- Reject the entire deletion if any file is protected, malformed or not writable.
-- Never silently skip files inside a selected folder.
function corgiSpace.folderDeletePlan(rows, folder, indexPage)
  if not validPath(folder) or protected(folder,indexPage) or type(rows) ~= "table" then return nil,"不允許此資料夾。" end
  local result, seen, notes = {}, {}, 0
  for _, row in ipairs(rows) do
    if type(row) ~= "table" or type(row.name) ~= "string" then return nil,"無法辨識檔案清單。" end
    if under(row.name,folder) then
      local path = row.name
      if not validPath(path) or protected(path,indexPage) or row.perm ~= "rw" or seen[path] then
        return nil,"資料夾含受保護或無法安全刪除的檔案：" .. path
      end
      seen[path] = true
      result[#result+1] = {name=path, modified=tostring(row.lastModified or ""), size=tostring(row.size or "")}
      if path:lower():sub(-3) == ".md" then notes=notes+1 end
    end
  end
  table.sort(result,function(a,b) return a.name < b.name end)
  if #result == 0 then return nil,"此資料夾沒有檔案。" end
  return {files=result, notes=notes}
end

local function samePlan(a,b)
  if not a or not b or #a.files ~= #b.files then return false end
  for i,file in ipairs(a.files) do
    local other=b.files[i]
    if file.name ~= other.name or file.modified ~= other.modified or file.size ~= other.size then return false end
  end
  return true
end

function corgiSpace.folderDeleteChoices(rows, indexPage)
  local counts={}
  if type(rows) ~= "table" then return {} end
  for _, row in ipairs(rows) do
    if type(row) ~= "table" or type(row.name) ~= "string" then return {} end
    local parent=row.name:match("^(.*)/[^/]+$")
    while parent do
      local c=counts[parent] or {files=0, blocked=false}
      counts[parent]=c
      c.files=c.files+1
      if not validPath(row.name) or not validPath(parent) or protected(row.name,indexPage) or row.perm~="rw" then c.blocked=true end
      parent=parent:match("^(.*)/[^/]+$")
    end
  end
  local result={}
  for path,c in pairs(counts) do
    if not c.blocked and not protected(path,indexPage) then
      result[#result+1]={name=path,value=path,description=tostring(c.files) .. tr(" 個檔案"," files")}
    end
  end
  table.sort(result,function(a,b) return a.name<b.name end)
  return result
end

local function indexName()
  if corgiSpace.indexName then return corgiSpace.indexName() end
  return nil
end

local function canDelete()
  return system and system.getMode and system.getMode()=="rw" and
    space and space.listFiles and space.deleteFile and space.fileExists and
    editor.getCurrentPage and indexName()~=nil
end

local function readFiles()
  local ok,rows=pcall(space.listFiles)
  if not ok or type(rows)~="table" then
    editor.flashNotification("無法取得檔案清單，未執行刪除。","error")
    return nil
  end
  return rows
end

local function refresh()
  if event and event.dispatch then event.dispatch("jonas.corgiSpace.foldersChanged",{}) end
end

-- A batch is self-describing; .psbin keeps archived Markdown out of the page index.
local binRoot="PS-Recycle/"
local transferring=false
local function digest(bytes)
  local win=js.window
  local sum=win.crypto.subtle.digest("SHA-256",bytes)
  return js.new(win.Uint8Array,sum).join("-")
end

local function safeTarget(path)
  local index=indexName()
  local current=editor.getCurrentPage()
  return canDelete() and index and type(current)=="string" and validPath(path) and
    not protected(path,index) and current~=path and current..".md"~=path
end

local function withTransfer(fn)
  if transferring then editor.flashNotification("回收桶作業進行中。","warning"); return end
  transferring=true
  local ok=pcall(fn)
  transferring=false
  refresh()
  if not ok then editor.flashNotification("作業已停止。請檢查原路徑與回收桶，部分檔案可能同時保留兩份。","error") end
end

local function verifiedCopy(dest,bytes,hash)
  assert(space.fileExists(dest)==false)
  assert(space.writeFile(dest,bytes)~=false)
  assert(digest(space.readFile(dest))==hash)
end

local function recycle(plan)
  local paths={}
  for _,f in ipairs(plan.files) do table.insert(paths,f.name) end
  if corgiSpace.sharePathsAllowed and not corgiSpace.sharePathsAllowed(paths) then return end
  withTransfer(function()
    local batch=binRoot..tostring(os.time()).."-"..js.window.crypto.randomUUID().."/"
    local staged={}
    local snapshot={}
    for _,row in ipairs(space.listFiles()) do snapshot[row.name]=row end
    -- No original is removed until every copy can be read back.
    for _,f in ipairs(plan.files) do
      local meta=snapshot[f.name]
      assert(safeTarget(f.name) and meta and meta.perm=="rw")
      assert(tostring(meta.lastModified or "")==tostring(f.modified or "") and tostring(meta.size or "")==tostring(f.size or ""))
      local bytes=space.readFile(f.name)
      local hash=digest(bytes)
      local dest=batch..hash.."/"..f.name..".psbin"
      verifiedCopy(dest,bytes,hash)
      table.insert(staged,{path=f.name,copy=dest,hash=hash})
    end
    for _,f in ipairs(staged) do
      assert(safeTarget(f.path) and digest(space.readFile(f.copy))==f.hash)
      assert(digest(space.readFile(f.path))==f.hash)
      assert(space.deleteFile(f.path)~=false and space.fileExists(f.path)==false)
    end
    editor.flashNotification("已移至回收桶，共 "..tostring(#staged).." 個檔案。")
  end)
end

local function archived(row)
  if type(row)~="table" or type(row.name)~="string" or row.perm~="rw" then return end
  local id,hash,path=row.name:match("^PS%-Recycle/([%dA-Fa-f%-]+)/([%d%-]+)/(.+)%.psbin$")
  if not id or not validPath(path) or protected(path,indexName()) then return end
  local time=tonumber(id:match("^(%d+)%-") or "")
  if not time or time<1 or time>os.time()+86400 then return end
  return {id=id,time=time,path=path,copy=row.name,hash=hash}
end

function corgiSpace.recycleBin()
  if not canDelete() then editor.flashNotification("目前無法操作回收桶。","warning"); return end
  local rows=readFiles()
  if not rows then return end
  local files,items={},{}
  for _,row in ipairs(rows) do
    local f=archived(row)
    if f then
      local days=math.floor((os.time()-f.time)/86400)
      files[f.copy]=f
      table.insert(items,{name=f.path,value=f.copy,description=os.date("%Y-%m-%d %H:%M",f.time)..(days>=30 and " · 可清理" or "")})
    end
  end
  if #items==0 then editor.flashNotification("回收桶沒有可還原的檔案。"); return end
  table.sort(items,function(a,b) return a.value>b.value end)
  local pick=editor.filterBox("回收桶 · 選擇原路徑",items)
  local selected=pick and files[pick.value]
  if not selected then return end
  local batch={}
  for _,f in pairs(files) do if f.id==selected.id then table.insert(batch,f) end end
  local options={{name=tr("還原此檔案","Restore this file"),value="one"}}
  if #batch>1 then table.insert(options,{name=tr("還原同批 ","Restore batch of ")..#batch..tr(" 個檔案"," files"),value="all"}) end
  local expired=os.time()-selected.time>=30*86400
  if expired then table.insert(options,{name=tr("永久清除此檔案","Delete permanently"),value="purge"}) end
  local action=editor.filterBox(selected.path,options)
  if not action then return end
  if action.value=="purge" and expired then
    if not editor.confirm("永久清除回收桶中的「"..selected.path.."」？無法還原。",{destructive=true}) then return end
    withTransfer(function()
      assert(canDelete() and digest(space.readFile(selected.copy))==selected.hash)
      assert(space.deleteFile(selected.copy)~=false and space.fileExists(selected.copy)==false)
      editor.flashNotification("已永久清除該回收檔案。")
    end)
    return
  end
  if action.value~="one" and action.value~="all" then return end
  local chosen=action.value=="one" and {selected} or batch
  local paths={}
  for _,f in ipairs(chosen) do table.insert(paths,f.path) end
  if corgiSpace.sharePathsAllowed and not corgiSpace.sharePathsAllowed(paths) then return end
  local preview={}
  for _,f in ipairs(chosen) do table.insert(preview,f.path) end
  table.sort(preview)
  local prompt=tr("還原至下列原路徑？同名檔案不會覆寫。","Restore to these original paths? Existing files will not be overwritten.")
  if not editor.confirm(prompt.." ("..#chosen..")\n"..table.concat(preview,"\n")) then return end
  withTransfer(function()
    local seen={}
    for _,row in ipairs(space.listFiles()) do seen[row.name:lower()]=true end
    for _,f in ipairs(chosen) do
      if seen[f.path:lower()] or not safeTarget(f.path) or space.fileExists(f.path)~=false then
        editor.flashNotification("路徑已存在、受保護或正在使用，未還原："..f.path,"warning")
        return
      end
      seen[f.path:lower()]=true
      assert(digest(space.readFile(f.copy))==f.hash)
    end
    for _,f in ipairs(chosen) do
      local bytes=space.readFile(f.copy)
      assert(safeTarget(f.path) and digest(bytes)==f.hash)
      verifiedCopy(f.path,bytes,f.hash)
      assert(canDelete() and digest(space.readFile(f.copy))==f.hash)
      assert(space.deleteFile(f.copy)~=false and space.fileExists(f.copy)==false)
    end
    editor.flashNotification("已還原 "..#chosen.." 個檔案。")
  end)
end

function corgiSpace.deleteFolder()
  if not canDelete() then editor.flashNotification("目前沒有刪除權限或系統 API 不支援。","warning"); return end
  local rows=readFiles()
  if not rows then return end
  local choices=corgiSpace.folderDeleteChoices(rows,indexName())
  if #choices==0 then editor.flashNotification("沒有可刪除的資料夾。","info"); return end
  local selected=editor.filterBox(tr("刪除資料夾","Delete folder"),choices)
  if not selected then return end
  local folder=selected.value
  if not validPath(folder) then return end
  -- Only allow a value actually offered by the picker.
  local permitted=false
  for _,c in ipairs(choices) do if c.value==folder then permitted=true; break end end
  if not permitted then return end
  local current=editor.getCurrentPage()
  if type(current)=="string" and (current==folder or under(current,folder)) then
    editor.flashNotification("請先離開此資料夾中的筆記，再執行刪除。","warning"); return
  end
  local plan,reason=corgiSpace.folderDeletePlan(rows,folder,indexName())
  if not plan then editor.flashNotification(reason,"warning"); return end
  local message="將「" .. folder .. "」及全部子資料夾移至回收桶？\n" ..
    tostring(plan.notes) .. " 篇筆記、" .. tostring(#plan.files-plan.notes) .. " 個其他檔案。\n" ..
    "包含附件。30 天後可手動清理。"
  if not editor.confirm(message,{destructive=true}) then return end
  if editor.prompt("請輸入完整資料夾路徑以確認移至回收桶：" .. folder,"")~=folder then return end
  if not canDelete() then editor.flashNotification("權限已變更，未執行刪除。","warning"); return end
  local latest=readFiles()
  if not latest then return end
  local checked=corgiSpace.folderDeletePlan(latest,folder,indexName())
  current=editor.getCurrentPage()
  if not samePlan(plan,checked) or (type(current)=="string" and (current==folder or under(current,folder))) then
    editor.flashNotification("檔案或頁面已變更，請重新確認刪除。","warning"); return
  end
  recycle(checked)
end

-- Only exact writable Markdown paths from the current inventory may be deleted.
local function noteInventory(rows)
  local choices,seen,plans={},{},{}
  local index,current=indexName(),editor.getCurrentPage()
  if type(index)~="string" or type(current)~="string" then return {},{} end
  for _,row in ipairs(rows) do
    if type(row)~="table" or type(row.name)~="string" or seen[row.name] then return {},{} end
    local path=row.name
    seen[path]=true
    if row.perm=="rw" and validPath(path) and not protected(path,index) and
       path:sub(-3)==".md" and current~=path and current~=path:sub(1,-4) then
      choices[#choices+1]={name=path:sub(1,-4),value=path}
      plans[path]={files={{name=path,modified=row.lastModified,size=row.size}}}
    end
  end
  return choices,plans
end

function corgiSpace.canManagePath(path)
  local index=indexName()
  return canDelete() and index and validPath(path) and not protected(path,index)
end

function corgiSpace.canManageNote(path)
  return corgiSpace.canManagePath(path) and path:sub(-3)==".md"
end

local function deleteNote(target)
  if not canDelete() then return end
  local rows=readFiles()
  if not rows then return end
  local choices,offered=noteInventory(rows)
  table.sort(choices,function(a,b) return a.name<b.name end)
  if #choices==0 then editor.flashNotification("沒有可刪除的筆記，請先離開正在編輯的筆記。","info"); return end
  local pick=target and {value=target} or editor.filterBox(tr("刪除單篇筆記","Delete note"),choices)
  if not pick then return end
  local path=pick.value
  local before=offered[path]
  if not before then return end
  if not editor.confirm("將「"..path.."」移至回收桶？\n只移動此筆記，保留附件與同名資料夾。",{destructive=true}) then return end
  if not canDelete() then editor.flashNotification("權限已變更，未刪除。","warning"); return end
  local latest=readFiles()
  if not latest then return end
  local _,checked=noteInventory(latest)
  if not samePlan(before,checked[path]) then
    editor.flashNotification("筆記、權限或目前頁面已變更，未刪除。","warning"); return
  end
  recycle(checked[path])
end

function corgiSpace.trashNote(path)
  if corgiSpace.canManageNote(path) then deleteNote(path) end
end

function corgiSpace.deleteItem()
  if not canDelete() then editor.flashNotification("目前無法刪除。","warning"); return end
  local pick=editor.filterBox(tr("刪除筆記或資料夾","Delete note or folder"),{
    {name=tr("單篇筆記","Single note"),description=tr("保留附件和資料夾","Keep attachments and folders"),value="note"},
    {name=tr("整個資料夾","Entire folder"),description=tr("包含子資料夾、筆記及附件","Include subfolders, notes and attachments"),value="folder"}
  })
  if not pick then return end
  if pick.value=="note" then deleteNote()
  elseif pick.value=="folder" then corgiSpace.deleteFolder() end
end

-- A per-device preference, isolated from the other library and its Space.
local widthKey="jonas.CorgiSpace.pageWidth.v1"
local widthAttr="data-corgispace-width"
local function widthMode()
  local mode=clientStore.get(widthKey)
  if mode=="wide" then return "wide" end
  return "narrow"
end

local function applyWidth(mode)
  if js and js.window and js.window.document then
    js.window.document.documentElement.setAttribute(widthAttr,mode)
  end
end

if event and event.listen then
  event.listen{name="system:ready",run=function() applyWidth(widthMode()) end}
end

function corgiSpace.widthTools()
  local narrow,wide
  local function choose(mode)
    clientStore.set(widthKey,mode)
    applyWidth(mode)
    narrow.setAttribute("aria-pressed",tostring(mode=="narrow"))
    wide.setAttribute("aria-pressed",tostring(mode=="wide"))
  end
  local mode=widthMode()
  applyWidth(mode)
  narrow=dom.button{type="button",["aria-pressed"]=tostring(mode=="narrow"),onclick=function() choose("narrow") end,tr("窄版","Narrow")}
  wide=dom.button{type="button",["aria-pressed"]=tostring(mode=="wide"),onclick=function() choose("wide") end,tr("寬版","Wide")}
  return dom.div{class="ps-width-tools",role="group",["aria-label"]=tr("頁面寬度","Page width"),narrow,wide}
end

function corgiSpace.fileTools()
  return dom.div{class="ps-file-tools",
    dom.button{type="button",onclick=function() editor.invokeCommand("Navigate: Tree") end,tr("資料夾樹","Folder tree")},
    dom.button{type="button",onclick=corgiSpace.deleteItem,tr("刪除筆記或資料夾","Delete note or folder")},
    dom.button{type="button",onclick=corgiSpace.recycleBin,tr("回收桶","Trash")}}
end

if command and command.define then
  command.define {name="CorgiSpace: Delete",run=corgiSpace.deleteItem}
  command.define {name="CorgiSpace: Delete Folder",run=corgiSpace.deleteFolder}
end
```

```space-style
html[data-sb-theme^="Library/Jonas/CorgiSpace/"][data-corgispace-width="wide"] { --editor-width: 100%; }
html[data-corgispace-width="wide"] .corgispace-dashboard { max-width:100%; }
html[data-corgispace-width="narrow"] .corgispace-dashboard { max-width:min(100%,920px); margin-inline:auto; }
.ps-width-tools { display:grid; grid-template-columns:1fr 1fr; gap:3px; padding:3px; margin-top:12px; border-radius:8px; background:var(--subtle-background-color); }
.ps-width-tools button { min-height:40px; padding:4px; border:0; border-radius:6px; font:600 14px system-ui,sans-serif; background:transparent; color:var(--root-color); cursor:pointer; }
.ps-width-tools button[aria-pressed="true"] { color:var(--ui-accent-contrast-color); background:var(--ui-accent-color); }
.ps-width-tools button:focus-visible { outline:2px solid var(--ui-accent-color); outline-offset:1px; }
@media(pointer:coarse) { .ps-width-tools button { min-height:44px; } }
.ps-file-tools { display:grid; gap:6px; margin-block:10px; grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr)); }
.ps-file-tools button { min-height:44px; padding:6px; border-radius:6px; border:1px solid var(--ui-surface-border-color); background:var(--panel-background-color); color:var(--root-color); font:500 13px/1.5 system-ui,sans-serif; cursor:pointer; }
.ps-file-tools button:is(:hover,:focus-visible) { outline:2px solid var(--ui-accent-color); outline-offset:1px; }
.ps-file-tools button:nth-child(2):is(:hover,:focus-visible) { outline-color:#ce6868; background:color-mix(in srgb,#ce6868 12%,var(--panel-background-color)); }
```
