-- Exercise both dashboards with the same in-memory Space.
do
  local oldSpace,oldNavigate,oldFlash=space,editor.navigate,editor.flashNotification
  local opened,warned=nil,false
  local files={
    {name="開發/通用/Linux/[筆記].md"},{name="開發/通用/Linux/manual.pdf"},
    {name="開發/直屬.md"},{name="開發二/other.md"},{name="附件/a.png"},
    {name="PS-Recycle/backup/x.md.psbin"},{name="Library/private.md"},{name=".hidden/a.md"},{name="開發/@eaDir/x"},
    {name="_plug/x.js"},{name="開發/.hidden.md"},{name="Home.md"},{name="Config.md"},
    {name="開發/_plug/helper.md"},{name="開發/通用/.private/note.md"},
    {name="開發/通用/@eaDir"},{name="/absolute.md"},{name="https://invalid/path"}
  }
  space={listFiles=function() return files end,fileExists=function(path)
    for _,f in ipairs(files) do if f.name==path then return true end end
    return false
  end}
  editor.navigate=function(ref) opened=ref.path end
  editor.flashNotification=function() warned=true end
  local dash=adapter.dashboardNode()
  assert(#nodes(dash,"psw-shelf")==1)
  local function list(cls) return nodes(dash,cls) end
  local function enter(name)
    for _,b in ipairs(list(prefix.."-folder")) do
      if b[1][1]==name then b.onclick(); return end
    end
    error("Missing folder "..name)
  end
  local function nav(label)
    for _,b in ipairs(list("jfi-nav")[1]) do
      if b.tag=="button" and b[1]==label then b.onclick(); return end
    end
    error("Missing navigation")
  end
  assert(#list(prefix.."-folder")==3 and #list("jfi")==1)
  assert(list(prefix.."-folder")[1][2][1]=="3 個檔案")
  enter("開發")
  assert(#list("jfi-file")==1 and list("jfi-file")[1][2][1]=="直屬")
  enter("通用"); enter("Linux")
  assert(not opened and #list("jfi-file")==2)
  local note=list("jfi-file")[1]
  assert(note[2][1]=="[筆記]")
  note.onclick(); assert(opened=="開發/通用/Linux/[筆記].md")
  list("jfi-file")[2].onclick(); assert(opened=="開發/通用/Linux/manual.pdf")
  table.remove(files,1)
  note.onclick(); assert(warned and opened=="開發/通用/Linux/manual.pdf")
  nav("重新整理"); assert(#list("jfi-file")==1)
  nav("上一層"); enter("Linux"); nav("開發"); assert(#list("jfi-file")==1)
  nav("全部資料夾"); enter("附件"); assert(list("jfi-file")[1][1][1]=="PNG")
  nav("全部資料夾")
  space,editor.navigate,editor.flashNotification=oldSpace,oldNavigate,oldFlash
  print("PASS: folder drilldown, breadcrumbs, filters, literal labels, attachments and stale file guards")
end

-- The add buttons use the displayed directory, including empty folders.
do
  local oldSpace,oldSystem,oldEditor=space,system,editor
  local dirs,files,answer,opened,mode,choice={}, {},nil,nil,"rw",nil
  space={
    listFolders=function() return dirs end,
    listFiles=function() return files end,
    createFolder=function(path) table.insert(dirs,path) end,
    fileExists=function(path)
      for _,file in ipairs(files) do if file.name==path then return true end end
      return false
    end,
    deleteFile=function() error("unexpected deletion") end,
    writePage=function(name,text)
      assert(text=="" and not space.fileExists(name..".md"))
      table.insert(files,{name=name..".md",perm="rw"})
    end
  }
  system={getMode=function() return mode end,getConfig=function() return "index" end}
  editor={getCurrentPage=function() return "index" end,prompt=function() return answer end,
    flashNotification=function() end,navigate=function(ref) opened=ref.path end,
    filterBox=function(_,items) choice=items[1].value end}
  local function readIndex() return nodes(adapter.dashboardNode(),"jfi")[1] end
  local panel=readIndex()
  local add=nodes(panel,"jfi-add")
  assert(#add==2 and add[1].title=="新增資料夾" and add[2].title=="新增筆記")
  for _,bad in ipairs({"../test","Library","Home","index","a/b",".private","PS-Recycle","a.md"," "}) do
    answer=bad
    add[1].onclick()
    add[2].onclick()
  end
  assert(#files==0 and #dirs==0)
  answer="分類"
  add[1].onclick()
  add[1].onclick()
  assert(#dirs==1 and dirs[1]=="分類")
  panel=readIndex()
  nodes(panel,"jfi-more")[1].onclick()
  assert(choice=="renameFolder" and not opened)
  nodes(panel,prefix.."-folder")[1].onclick()
  answer="新筆記"
  nodes(panel,"jfi-add")[2].onclick()
  assert(opened=="分類/新筆記.md")
  nodes(panel,"jfi-add")[2].onclick()
  assert(#files==1)
  panel=readIndex()
  nodes(panel,"jfi-more")[1].onclick()
  assert(choice=="edit")
  mode="ro"
  answer="不可寫入"
  nodes(panel,"jfi-add")[1].onclick()
  assert(#dirs==1 and #nodes(readIndex(),"jfi-add")==0)
  nodes(panel,"jfi-nav")[1][1].onclick()
  space,system,editor=oldSpace,oldSystem,oldEditor
  print("PASS: empty folders, scoped creation, menus, protected names, conflicts and read-only mode")
end

-- A directory with many children should only construct the first batch.
do
  local old=space
  local entries={}
  for i=1,103 do
    table.insert(entries,{name=string.format("Page%03d.md",i)})
    table.insert(entries,{name=string.format("Folder%03d/Page.md",i)})
  end
  local fileCalls,dirCalls=0,0
  space={listFiles=function() fileCalls=fileCalls+1; return entries end,
    listFolders=function() dirCalls=dirCalls+1;return {"Folder001","_plug","Library","Hidden/.private"} end}
  local panel=nodes(adapter.dashboardNode(),"jfi")[1]
  assert(fileCalls==1 and dirCalls==1,"one pair of listing calls per dashboard")

  local buttons=nodes(panel,"jfi-load")
  assert(#buttons==2 and #nodes(panel,"jfi-file")==50 and #nodes(panel,prefix.."-folder")==50)
  for i,b in ipairs(buttons) do
    local cls=i==1 and prefix.."-folder" or "jfi-file"
    local finished=false
    b.remove=function() finished=true end
    b.onclick()
    assert(not finished and #nodes(panel,cls)==100)
    b.onclick()
    assert(finished and #nodes(panel,cls)==103)
  end
  assert(nodes(panel,"jfi-file")[103][2][1]=="Page103")
  assert(fileCalls==1 and dirCalls==1,"no extra listing calls to expand")
  entries[#entries+1]={name="Newest.md"}
  local updated=nodes(adapter.dashboardNode(),"jfi")[1]
  assert(#nodes(updated,"jfi-file")==103 and #nodes(updated,"jfi-load")==1)
  assert(nodes(updated,"jfi-file")[1][2][1]=="Newest","refresh uses a fresh inventory")
  space=old
  print("PASS: folder and file lists render in independent batches")
end
