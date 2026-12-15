---
description: PixelSpace folder deletion with explicit confirmation.
pageDecoration:
  hide: true
---

# PixelSpace folder actions

```space-lua
jonasKB = jonasKB or {}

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
function jonasKB.folderDeletePlan(rows, folder, indexPage)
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

function jonasKB.folderDeleteChoices(rows, indexPage)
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
  if event and event.dispatch then event.dispatch("jonas.pixelSpace.foldersChanged",{}) end
end

function jonasKB.deleteFolder()
  if not canDelete() then editor.flashNotification("目前沒有刪除權限或系統 API 不支援。","warning"); return end
  local rows=readFiles()
  if not rows then return end
  local choices=jonasKB.folderDeleteChoices(rows,indexName())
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
  local plan,reason=jonasKB.folderDeletePlan(rows,folder,indexName())
  if not plan then editor.flashNotification(reason,"warning"); return end
  local message="永久刪除「" .. folder .. "」及全部子資料夾？\n" ..
    tostring(plan.notes) .. " 篇筆記、" .. tostring(#plan.files-plan.notes) .. " 個其他檔案。\n" ..
    "此操作會刪除附件，沒有內建垃圾桶。請先確認備份。"
  if not editor.confirm(message,{destructive=true}) then return end
  if editor.prompt("請輸入完整資料夾路徑以確認永久刪除：" .. folder,"")~=folder then return end
  if not canDelete() then editor.flashNotification("權限已變更，未執行刪除。","warning"); return end
  local latest=readFiles()
  if not latest then return end
  local checked=jonasKB.folderDeletePlan(latest,folder,indexName())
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

if command and command.define then
  command.define {name="PixelSpace: Delete Folder",run=jonasKB.deleteFolder}
end
```
