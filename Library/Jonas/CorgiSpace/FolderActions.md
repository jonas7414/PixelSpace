---
description: CorgiSpace note and folder deletion with explicit confirmation.
pageDecoration:
  hide: true
---

# CorgiSpace folder actions

```space-lua
corgiSpace = corgiSpace or {}

-- Space file names are relative paths. Refuse hidden, ambiguous or system paths.
local function validPath(path)
  if type(path) ~= "string" or path == "" or path:sub(1,1) == "/" or path:sub(-1) == "/" or
     path:find("//",1,true) or path:find("\\",1,true) or path:find(":",1,true) or path:find("[%c]") then return false end
  for part in path:gmatch("[^/]+") do
    if part:sub(1,1) == "." then return false end
  end
  return true
end

local function under(path, folder)
  return path:sub(1,#folder+1) == folder .. "/"
end

local function protected(path, indexPage)
  local lower = path:lower()
  if lower == "library" or under(lower,"library") or lower == "corgi/home.md" or lower == "jonas/home.md" or lower == "index.md" or lower == "config.md" then return true end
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
      result[#result+1]={name=path,value=path,description=tostring(c.files) .. " 個檔案"}
    end
  end
  table.sort(result,function(a,b) return a.name<b.name end)
  return result
end

local function indexName()
  -- Current 3.x config API exposes the index page. Fail closed if unavailable.
  if not system or not system.getConfig then return nil end
  local ok,value=pcall(system.getConfig,"indexPage","index")
  if ok and type(value)=="string" and value~="" then return value end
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

function corgiSpace.deleteFolder()
  if not canDelete() then editor.flashNotification("目前沒有刪除權限或系統 API 不支援。","warning"); return end
  local rows=readFiles()
  if not rows then return end
  local choices=corgiSpace.folderDeleteChoices(rows,indexName())
  if #choices==0 then editor.flashNotification("沒有可刪除的資料夾。","info"); return end
  local selected=editor.filterBox("刪除資料夾",choices)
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
  local message="永久刪除「" .. folder .. "」及全部子資料夾？\n" ..
    tostring(plan.notes) .. " 篇筆記、" .. tostring(#plan.files-plan.notes) .. " 個其他檔案。\n" ..
    "此操作會刪除附件，沒有內建垃圾桶。請先確認備份。"
  if not editor.confirm(message,{destructive=true}) then return end
  if editor.prompt("請輸入完整資料夾路徑以確認永久刪除：" .. folder,"")~=folder then return end
  if not canDelete() then editor.flashNotification("權限已變更，未執行刪除。","warning"); return end
  local latest=readFiles()
  if not latest then return end
  local checked=corgiSpace.folderDeletePlan(latest,folder,indexName())
  current=editor.getCurrentPage()
  if not samePlan(plan,checked) or (type(current)=="string" and (current==folder or under(current,folder))) then
    editor.flashNotification("檔案或頁面已變更，請重新確認刪除。","warning"); return
  end
  local deleted=0
  for _,file in ipairs(checked.files) do
    local ok,value=pcall(space.deleteFile,file.name)
    local verified,exists=pcall(space.fileExists,file.name)
    if not ok or value==false or not verified or exists~=false then
      refresh()
      editor.flashNotification("刪除已停止；已確認刪除 " .. deleted .. " 個檔案，請檢查：" .. file.name,"error")
      return
    end
    deleted=deleted+1
  end
  refresh()
  editor.flashNotification("已刪除 " .. folder .. "（" .. deleted .. " 個檔案）")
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

local function deleteNote()
  if not canDelete() then return end
  local rows=readFiles()
  if not rows then return end
  local choices,offered=noteInventory(rows)
  table.sort(choices,function(a,b) return a.name<b.name end)
  if #choices==0 then editor.flashNotification("沒有可刪除的筆記，請先離開正在編輯的筆記。","info"); return end
  local pick=editor.filterBox("刪除單篇筆記",choices)
  if not pick then return end
  local path=pick.value
  local before=offered[path]
  if not before then return end
  if not editor.confirm("永久刪除「"..path.."」？\n只刪除此筆記，保留附件與同名資料夾。此操作無法復原。",{destructive=true}) then return end
  if not canDelete() then editor.flashNotification("權限已變更，未刪除。","warning"); return end
  local latest=readFiles()
  if not latest then return end
  local _,checked=noteInventory(latest)
  if not samePlan(before,checked[path]) then
    editor.flashNotification("筆記、權限或目前頁面已變更，未刪除。","warning"); return
  end
  local ok,value=pcall(space.deleteFile,path)
  local verified,exists=pcall(space.fileExists,path)
  refresh()
  if not ok or value==false or not verified or exists~=false then
    editor.flashNotification("無法確認刪除結果，請檢查 "..path,"error"); return
  end
  editor.flashNotification("已刪除筆記 "..path)
end

function corgiSpace.deleteItem()
  if not canDelete() then editor.flashNotification("目前無法刪除。","warning"); return end
  local pick=editor.filterBox("刪除筆記或資料夾",{
    {name="單篇筆記",description="保留附件和資料夾",value="note"},
    {name="整個資料夾",description="包含子資料夾、筆記及附件",value="folder"}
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
  narrow=dom.button{type="button",["aria-pressed"]=tostring(mode=="narrow"),onclick=function() choose("narrow") end,"窄版"}
  wide=dom.button{type="button",["aria-pressed"]=tostring(mode=="wide"),onclick=function() choose("wide") end,"寬版"}
  return dom.div{class="ps-width-tools",role="group",["aria-label"]="頁面寬度",narrow,wide}
end

function corgiSpace.fileTools()
  return dom.div{class="ps-file-tools",
    dom.button{type="button",onclick=function() editor.invokeCommand("Navigate: Tree") end,"資料夾樹"},
    dom.button{type="button",onclick=corgiSpace.deleteItem,"刪除筆記或資料夾"}}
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
.ps-file-tools button:last-child:is(:hover,:focus-visible) { outline-color:#ce6868; background:color-mix(in srgb,#ce6868 12%,var(--panel-background-color)); }
```
