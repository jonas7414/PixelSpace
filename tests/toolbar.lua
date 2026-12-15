do
  local panel=registered["jonas.pixelspace.westie"] or registered["jonas.corgispace.companion"]
  assert(panel.title=="功能欄")
  local toolbar=panel.content()
  local widths=nodes(toolbar,"ps-width-tools")[1]
  local files=nodes(toolbar,"ps-file-tools")[1]
  assert(files[2][1]=="刪除筆記或資料夾")
  local applied
  js={window={document={documentElement={setAttribute=function(k,v) applied=v end}}}}
  for i=1,2 do
    local b=widths[i]
    b.setAttribute=function(key,v) b[key]=v end
  end
  widths[2].onclick()
  assert(applied=="wide" and widths[2]["aria-pressed"]=="true")
  assert(adapter.widthTools()[2]["aria-pressed"]=="true")
  widths[1].onclick()
  assert(applied=="narrow" and widths[2]["aria-pressed"]=="false")
  local deleted,selection,ok,mutate,opened,readOnly
  local target="工作/記事.md"
  system={getMode=function() return readOnly and "ro" or "rw" end,getConfig=function() return "Start" end}
  local inventory={}
  for _,name in ipairs({target,"工作/記事/image.jpg","工作/記事/a.md","Library/secret.md","Start.md","Jonas/Home.md","Corgi/Home.md","locked.md",".hidden.md","Readme.md"}) do
    table.insert(inventory,{name=name,perm=name=="locked.md" and "ro" or "rw",size=4,lastModified=10})
  end
  space={listFiles=function() return inventory end,deleteFile=function(name) assert(not deleted); deleted=name end,
    fileExists=function(name) return deleted~=name end}
  editor.getCurrentPage=function() return opened or "Start" end
  editor.confirm=function(_,opts) assert(opts.destructive); if mutate then mutate() end; return ok end
  editor.filterBox=function(_,items) return {value=table.remove(selection,1)} end
  installBinaryMock()
  local function run(path)
    selection={"note",path}
    files[2].onclick()
  end
  ok=true
  for _,name in ipairs({"工作/記事/image.jpg","Library/secret.md","Start.md","Jonas/Home.md","Corgi/Home.md","locked.md",".hidden.md","../test.md","missing.md"}) do
    run(name); assert(not deleted)
  end
  ok=false; run(target); assert(not deleted)
  ok=true; opened="工作/記事"; run(target); assert(not deleted)
  opened=nil
  mutate=function() inventory[1].lastModified=11 end
  run(target); assert(not deleted)
  mutate=function() readOnly=true end
  run(target); assert(not deleted)
  mutate=function() opened="工作/記事" end
  readOnly=false; run(target); assert(not deleted)
  opened=nil; mutate=nil
  selection={"folder",nil}
  files[2].onclick(); assert(not deleted and #selection==0)
  run(target); assert(deleted==target)
  print("PASS: toolbar width, note selection, protected paths, cancellation, concurrent change and exact deletion")
end
