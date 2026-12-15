-- Exercise both dashboards with the same in-memory Space.
do
  local oldSpace,oldNavigate,oldFlash=space,editor.navigate,editor.flashNotification
  local opened,warned=nil,false
  local files={
    {name="開發/通用/Linux/[筆記].md"},{name="開發/通用/Linux/manual.pdf"},
    {name="開發/直屬.md"},{name="開發二/other.md"},{name="附件/a.png"},
    {name="PS-Recycle/backup/x.md.psbin"},{name="Library/private.md"},{name=".hidden/a.md"},{name="開發/@eaDir/x"},
    {name="_plug/x.js"},{name="開發/.hidden.md"},{name="Home.md"},{name="Config.md"}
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
