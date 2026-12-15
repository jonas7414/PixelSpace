-- Isolated, disposable binary inventory. This file has no live syscalls.
local docs,mutate,badCopy,failed,action={},false,false,false,"one"
local pickPath,confirmResult,manual=nil,true,nil
local lastMsg,choice,lastPath,selectedLine,selectAnswer,dialog
local savedTime=os.time
local now=1700000000
os.time=function() return now end
local function add(name,data) docs[name]=data end
local function list()
  local rows={}
  for name,data in pairs(docs) do
    table.insert(rows,{name=name,size=#data,lastModified=1,perm="rw"})
  end
  return rows
end
local function archive(path)
  for name,_ in pairs(docs) do
    if name:match("^PS%-Recycle/") and name:sub(-#path-6)==path..".psbin" then return name end
  end
end
local page="Home"
editor={
 getCurrentEditor=function() return "page" end,
 getCurrentPage=function() return page end,
 getText=function() return "---\n# fake\n---\n# Hello\n```lua\n# fake\n```\n~~~\n# fake\n~~~\n###### End" end,
 filterBox=function(title,items)
   if title=="本頁目錄" then assert(#items==2); return items[2] end
   if title=="回收桶 · 選擇原路徑" then
     for _,v in ipairs(items) do if v.name==pickPath then return v end end
     return nil
   end
   if title=="刪除資料夾" then return {value="Notes"} end
   if title=="收藏筆記或資料夾" then return {value=selectAnswer} end
   return {value=action}
 end,
 flashNotification=function(msg) lastMsg=msg end,
 confirm=function() return confirmResult end,
 prompt=function() return manual or "Notes" end,
 moveCursorToLine=function(line) selectedLine=line end,
 navigate=function(ref) lastPath=ref end,
 copyToClipboard=function(value) choice=value end,
 save=function() end
}
system={listCommands=function() return {} end,getMode=function() return "rw" end,getConfig=function() return "index" end,
 invokeFunction=function(cmd,args)
   assert(cmd=="index.renamePageCommand")
   docs[args.page..".md"]=docs[args.oldPage..".md"]
   docs[args.oldPage..".md"]=nil
   return true
 end}
space={listFiles=list,fileExists=function(path) return docs[path]~=nil end}
local originalNew=js.new
installBinaryMock()
space.readFile=function(path) return assert(docs[path]) end
space.writeFile=function(path,bytes)
  assert(not docs[path])
  if failed and path:find("b.png",1,true) then error("disk full") end
  docs[path]=badCopy and "damaged" or bytes
  if mutate then docs["Notes/a.md"]="edit" end
end
space.deleteFile=function(path) assert(docs[path]); docs[path]=nil end
space.readPage=function(name) return docs[name..".md"] end
space.writePage=function(name,value) assert(not docs[name..".md"]); docs[name..".md"]=value end
event.dispatch=function() end
local function setup()
  docs={["Notes/a.md"]="abc",["Notes/b.png"]="\0\255",["Notes2/c.md"]="keep"}
end
setup()
failed=true; app.deleteFolder(); assert(docs["Notes/a.md"]=="abc" and docs["Notes/b.png"]=="\0\255")
failed=false; setup(); badCopy=true; app.trashNote("Notes/a.md"); assert(docs["Notes/a.md"]=="abc")
badCopy=false; setup(); mutate=true; app.trashNote("Notes/a.md"); assert(docs["Notes/a.md"]=="edit")
mutate=false; setup(); app.deleteFolder()
assert(not docs["Notes/a.md"] and not docs["Notes/b.png"] and docs["Notes2/c.md"]=="keep",lastMsg)
local a,b=archive("Notes/a.md"),archive("Notes/b.png")
assert(docs[a]=="abc" and docs[b]=="\0\255")
assert(not app.folderDeletePlan(list(),"PS-Recycle","index"))
pickPath="Notes/a.md"; action="all"
add("Notes/b.png","conflict"); app.recycleBin()
assert(not docs["Notes/a.md"] and docs["Notes/b.png"]=="conflict" and docs[a] and docs[b])
docs["Notes/b.png"]=nil; docs[b]="corrupt"; app.recycleBin()
assert(not docs["Notes/a.md"] and docs[a] and docs[b])
docs[b]="\0\255"; app.recycleBin()
assert(docs["Notes/a.md"]=="abc" and docs["Notes/b.png"]=="\0\255" and not docs[a] and not docs[b],lastMsg)
app.trashNote("Notes/a.md"); action="one"; app.recycleBin(); assert(docs["Notes/a.md"]=="abc")
app.trashNote("Notes/a.md"); a=archive("Notes/a.md"); action="purge"; app.recycleBin(); assert(docs[a])
now=now+30*86400; confirmResult=false; app.recycleBin(); assert(docs[a])
confirmResult=true; app.recycleBin(); assert(not docs[a])
os.time=savedTime
print("PASS: binary round trip, batch failure, corruption, concurrent edit, collision, retention and cancellation")
setup()
app.outline(); assert(selectedLine==11)
action="star"; app.pageMenu("Notes/a.md")
local shelf=app.shelf(function(path) lastPath=path end)
shelf[2][1][1].onclick(); assert(lastPath.path=="Notes/a.md")
action="pin"; app.pageMenu("Notes/")
shelf=app.shelf(function(path) lastPath=path end)
shelf[2][1][1].onclick(); assert(lastPath=="Notes")
action="copy"; app.pageMenu("Notes/a.md"); assert(choice=="Notes/a.md")
action="duplicate"; manual="New"; app.pageMenu("Notes/a.md"); assert(docs["New.md"]=="abc")
manual="Notes2/c"; app.pageMenu("Notes/a.md"); assert(docs["Notes2/c.md"]=="keep")
action="move"; manual="Moved"; app.pageMenu("New.md"); assert(docs["Moved.md"]=="abc" and not docs["New.md"])
assert(not app.canManageNote("Library/a.md") and not app.canManageNote("PS-Recycle/abc.md"))
page="Moved"; app.tabs()
page="Notes/a"; local strip=app.tabs(); strip[1][1].onclick(); assert(lastPath.path=="Moved.md")
strip[1][2].onclick(); assert(app.tabs()[1][1].title=="Notes/a.md")
local oldAppend=document.body.appendChild
document.body.appendChild=function(el)
  dialog=el
  el.showModal=function() el.visible=true end
  el.close=function() el.onclose() end
end
dom.textarea=function(t) t.focus=function() end; return t end
app.quickNote()
dialog[2].value="quick"; dialog[3].value="多行\n測試"
dialog[4][2].onclick(); assert(docs["Inbox/quick.md"]=="多行\n測試" and not dialog.isConnected)
app.quickNote(); dialog[2].value="../escape"; dialog[3].value="x"; dialog[4][2].onclick()
assert(dialog.isConnected and not docs["Inbox/../escape.md"])
markdown={renderToDom=function(text) return {rendered=text} end}
app.readMode(); assert(dialog.visible and dialog[2][1].rendered==editor.getText())
dialog[1][2].onclick(); assert(not dialog.isConnected)
do
  local old=dom.article
  local buttons,printed
  local pre=node{textContent="one\ntwo",className="language-lua",querySelector=function() end,
    before=function(v) buttons=v end}
  local photos={node{currentSrc="a"},node{currentSrc="b"}}
  local quote=node{textContent="[!NOTE]"}
  dom.article=function(t)
    local v=old(t)
    v.querySelectorAll=function(key)
      local list=({img=photos,pre={pre},blockquote={quote}})[key]
      return {length=#list,item=function(i) return list[i+1] end}
    end
    return v
  end
  js.window.print=function() printed=true end
  action="Moved.md"; app.compare()
  assert(dialog[3][1].rendered=="abc" and quote["data-ps-callout"]=="NOTE")
  dialog[1][3].onclick(); assert(printed)
  buttons[3].onclick(); assert(choice=="one\ntwo")
  buttons[2].onclick(); assert(not pre[2].hidden and pre[2][1]=="1\n2")
  photos[1].click({preventDefault=function() end})
  assert(dialog[3][1].src=="a")
  dialog[1][1].onclick(); assert(dialog[3][1].src=="b")
  dialog[2].value="200"; dialog[2].input(); assert(dialog[3][1].style.width=="200%")
  dom.article=old
  print("PASS: reading comparison, print dispatch, code, callout style, gallery and zoom")
end
document.body.appendChild=oldAppend
print("PASS: outline, favorites, pinned folder, copy, rename, tabs, quick notes and reading dialog")

js.new=originalNew
document.documentElement["data-sb-theme"]=themeName.."/Light"
page="Notes/a"
events["editor:pageLoaded"](); frame()
assert(ids[hostId][1].class=="psw-row psw-tabs")
assert(ids[hostId][2].role=="toolbar")
app.writingOptions()[3].onclick()
assert(ids[hostId][1].role=="toolbar")
print("PASS: integrated page tabs and editor toolbars")
