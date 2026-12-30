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
do
  local current=page
  for _,name in ipairs({"Config","CONFIG","Sample/Config","Sample/Child/cOnFiG","Library/Config"}) do
    page=name
    lastMsg=nil
    app.shareNote()
    assert(lastMsg=="請先開啟可編輯的一般筆記。",lastMsg)
  end
  page=current
  print("PASS: root and nested Config cannot be shared directly")
end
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
do
  local guard=app.sharePathsAllowed
  local checked=0
  app.sharePathsAllowed=function(paths)
    checked=checked+1
    assert(table.concat(paths," "):find("Notes/a.md",1,true))
    return false
  end
  action="move"; manual="Moved"; app.pageMenu("Notes/a.md")
  manual=nil; app.trashNote("Notes/a.md"); app.deleteFolder()
  assert(checked==3 and docs["Notes/a.md"]=="abc" and not docs["Moved.md"] and not archive("Notes/a.md"))
  app.sharePathsAllowed=guard; action="one"
  print("PASS: live link prevents page move and note or folder recycling")
end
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
page="Moved"
do
  local get=clientStore.get
  local tabs,pins=0,0
  clientStore.get=function(key)
    if key:match("%.tabs$") then tabs=tabs+1 end
    if key:match("%.tabPins$") then pins=pins+1 end
    return get(key)
  end
  app.tabs()
  clientStore.get=get
  assert(tabs==1 and pins==1,"opening a tab should read each list once")
end
page="Notes/a"; local strip=app.tabs(); strip[2][1][1].onclick(); assert(lastPath.path=="Moved.md")
strip[2][1][2].onclick(); assert(app.tabs()[2][1][1].title=="Notes/a.md")
-- Simulate a slow read completing after a newer navigation or a close
-- from the previous, still-visible tab strip. No clocks or real storage.
do
  local get,set=clientStore.get,clientStore.set
  local history={}
  clientStore.get=function(k) return history[k] end
  clientStore.set=function(k,v) history[k]=v end
  page="Old"
  local stale=app.tabs(nil,function() return false end)
  assert(not stale and next(history)==nil,"retired mount wrote tabs")
  app.tabs()
  page="Current"
  local previous=app.tabs()
  local closed=false
  page="Next"
  clientStore.get=function(k)
    local value=history[k]
    if not closed and k:match("%.tabs$") then
      closed=true
      previous[2][1][2].onclick()
    end
    return value
  end
  local fresh=app.tabs()
  assert(closed and #fresh[2]==2 and fresh[2][1][1].title=="Current.md" and fresh[2][2][1].title=="Next.md",
    "old snapshot reopened a closed tab")
  clientStore.get,clientStore.set=get,set
  page="Notes/a"
end
-- Tab order can differ from the order the user visited the notes.
do
  local get,set=clientStore.get,clientStore.set
  local history={}
  clientStore.get=function(k) return history[k] end
  clientStore.set=function(k,v) history[k]=v end
  page="Notes/a"; app.tabs()
  page="Moved"; app.tabs()
  page="Missing"; app.tabs()
  page="Notes2/c"; app.tabs()[2][4][2].onclick()
  assert(type(lastPath)=="table" and lastPath.path=="Moved.md","skip stale tabs before returning home")
  page="Moved"; app.tabs()[2][3][2].onclick()
  page="Notes/a"; app.tabs()
  page="Notes2/c"; app.tabs()[2][3][2].onclick()
  assert(lastPath.path=="Notes/a.md","prefer previous active note over rightmost tab")
  page="Notes/a"; lastPath=nil; app.tabs()[2][2][2].onclick()
  assert(lastPath==nil,"closing a background tab navigated")
  app.tabs()[2][1][2].onclick()
  assert(lastPath=="index","closing final tab did not return home")
  clientStore.get,clientStore.set=get,set
end
local oldAppend=document.body.appendChild
document.body.appendChild=function(el)
  dialog=el
  el.showModal=function() el.visible=true end
  el.close=function() el.onclose() end
end
assert(not app.quickNote and strip[3].title=="新增筆記")
space.listFolders=function() return {} end
manual="New tab"; strip[3].onclick()
assert(docs["Notes/New tab.md"]=="" and lastPath.path=="Notes/New tab.md")
manual="a"; strip[3].onclick(); assert(docs["Notes/a.md"]=="abc")
manual="../escape"; strip[3].onclick(); assert(not docs["Notes/../escape.md"])
do
  local filter,prompt,mode=editor.filterBox,editor.prompt,system.getMode
  local original=docs
  docs={["Notes/a.md"]="parent",["Notes/a/子.md"]="child",["Notes/a/子/孫.md"]="deep",
    ["Notes/a/cover.png"]="image",["Notes/a/.hidden.md"]="hidden",["Notes/a2/子.md"]="other"}
  local seen,answer
  editor.filterBox=function(label,rows)
    seen={}
    for _,item in ipairs(rows) do seen[item.value]=item.name end
    if answer then assert(seen[answer]); return {value=answer} end
  end
  page="Notes/a"; answer="Notes/a/子.md"; app.subnotes()
  assert(lastPath.path==answer and seen[answer]=="子" and seen.new)
  assert(not seen["Notes.md"] and not seen["Notes/a/子/孫.md"] and not seen["Notes/a2/子.md"])
  assert(not seen["Notes/a/cover.png"] and not seen["Notes/a/.hidden.md"])
  page="Notes/a/子"; answer="Notes/a.md"; app.subnotes()
  assert(lastPath.path==answer and seen["Notes/a/子/孫.md"])
  page="Notes/a"; answer="new"; manual="新"; app.subnotes()
  assert(docs["Notes/a/新.md"]=="" and docs["Notes/a.md"]=="parent" and lastPath.path=="Notes/a/新.md")
  manual="子"; app.subnotes(); assert(docs["Notes/a/子.md"]=="child")
  manual="../逃逸"; app.subnotes(); assert(not docs["Notes/a/../逃逸.md"])
  editor.prompt=function() page="Elsewhere"; return "離開" end
  app.subnotes(); assert(not docs["Notes/a/離開.md"])
  page="Notes/a"; editor.prompt=function() docs["Notes/a.md"]=nil; return "孤兒" end
  app.subnotes(); assert(not docs["Notes/a/孤兒.md"])
  docs["Notes/a.md"]="parent"; manual="唯讀"; editor.prompt=prompt
  system.getMode=function() return "ro" end
  app.addSubnote(); assert(not docs["Notes/a/唯讀.md"])
  do
    local insert=assert(slash[ownerName.."-subnote"])
    local text,selection,dispatch,focus=editor.getText,editor.getSelection,editor.dispatch,editor.focus
    local source,cursor,savedPath="left right",5,lastPath
    editor.getText=function() return source end
    editor.getSelection=function() return {from=cursor,to=cursor,text=""} end
    editor.focus=function() end
    editor.dispatch=function(tx)
      local change=tx.changes
      assert(change.from==cursor and change.to==cursor)
      assert(tx.selection.anchor==cursor+#change.insert and tx.selection.head==tx.selection.anchor)
      source=source:sub(1,cursor)..change.insert..source:sub(cursor+1)
    end
    insert(); assert(not docs["Notes/a/唯讀.md"])
    system.getMode=mode
    for _,name in ipairs({"子","../逃逸","X]]","X#Y","X@0","X$A","A.png","config"}) do
      manual=name; insert()
      assert(source=="left right" and (name=="子" or not docs["Notes/a/"..name..".md"]))
    end
    editor.prompt=function() cursor=3; return "錯位" end
    insert(); assert(not docs["Notes/a/錯位.md"])
    editor.prompt=function() page="Elsewhere"; return "切頁" end
    insert(); assert(not docs["Notes/a/切頁.md"])
    page="Notes/a"; cursor=5; editor.prompt=prompt
    local write=space.writePage
    space.writePage=function() return false end
    manual="失敗"; insert(); assert(not docs["Notes/a/失敗.md"] and source=="left right")
    space.writePage=function(...) write(...); source="external" end
    manual="已變更"; insert()
    assert(source=="external" and docs["Notes/a/已變更.md"]=="" and lastMsg:find("已建立",1,true))
    space.writePage=write
    source="left right"; manual="會議"; insert()
    assert(source=="left [[Notes/a/會議]]right" and lastPath==savedPath)
    assert(docs["Notes/a/會議.md"]=="" and docs["Notes/a/子.md"]=="child")
    editor.getText,editor.getSelection,editor.dispatch,editor.focus=text,selection,dispatch,focus
  end
  editor.filterBox,system.getMode=filter,mode
  docs=original
  print("PASS: subnote picker, parent, file boundaries, collisions, permissions and stale page")
end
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
  assert(pre[2].hidden and not pre[2][1])
  buttons[2].onclick(); assert(not pre[2].hidden and pre[2].textContent=="1\n2")
  photos[1].click({preventDefault=function() end})
  assert(dialog[3][1].src=="a")
  dialog[1][1].onclick(); assert(dialog[3][1].src=="b")
  dialog[2].value="200"; dialog[2].input(); assert(dialog[3][1].style.width=="200%")
  dom.article=old
  print("PASS: reading comparison, print dispatch, code, callout style, gallery and zoom")
end
do
  local originalFilter,originalInvoke=editor.filterBox,app.codexAsk
  local sent,requests=nil,0
  docs={["Notes/a.md"]="kernel driver",["Notes/Sub/b.md"]="kernel driver",["Notes2/c.md"]="kernel forbidden",
    ["Library/settings.md"]="kernel forbidden",["Notes/.private/a.md"]="kernel forbidden",["Notes/Config.md"]="kernel forbidden"}
  editor.filterBox=function(title,items)
    if title=="知識工具" then return {value=action} end
    return {value="Notes/"}
  end
  app.codexAsk=function(args)
    assert(args.useTools==false)
    sent=args.messages[1].content
    requests=requests+1
    return {response="answer [1]"}
  end
  action="duplicates"; app.knowledge(); assert(#dialog[3]==2 and requests==0)
  local previous=docs
  docs={}
  for i=1,98 do docs[string.format("A/%03d.md",i)]="different "..i end
  docs["Z/old1.md"]="same contents"; docs["Z/old2.md"]="same contents"
  action="duplicates"; app.knowledge(); assert(#dialog[3]==0)
  action="allDuplicates"; app.knowledge(); assert(#dialog[3]==2 and requests==0)
  docs["A/blank.md"]=""; docs["B/blank.md"]="not blank"
  docs["Templates/test.md"]=""; docs["Library/test.md"]=""; docs["CONFIG.md"]=""
  action="inventory"; app.knowledge()
  local summary=dialog[2][1]
  assert(summary:find("A/blank.md",1,true) and summary:find("B/blank.md",1,true))
  assert(not summary:find("test.md",1,true) and not summary:find("CONFIG",1,true))
  assert(docs["A/blank.md"]=="" and docs["B/blank.md"]=="not blank" and requests==0)
  docs=previous
  local oldText=editor.getText
  editor.getText=function() return "driver" end
  action="related"; app.knowledge(); assert(#dialog[3]==1 and dialog[3][1].title=="Notes/Sub/b.md")
  action="ask"; manual="kernel"; confirmResult=false; app.knowledge(); assert(requests==0)
  confirmResult=true; app.knowledge()
  assert(requests==1 and not sent:find("forbidden") and #dialog[3]==2 and dialog[2][1]=="answer [1]")
  manual="absent"; app.knowledge(); assert(requests==1)
  action="tags"; app.knowledge(); assert(requests==2 and docs["Notes/a.md"]=="kernel driver")
  app.codexAsk=function() error("offline") end
  app.knowledge()
  action="usage"; app.knowledge(); assert(dialog[2][1]:find("3 次，失敗 1 次",1,true))
  editor.getText=oldText
  editor.filterBox,app.codexAsk=originalFilter,originalInvoke
  print("PASS: related, exact duplicate, nested folder boundary, cancellation, no matches, tags and usage")
end

do
  local previous=docs
  local prompt,choose,approve,invoke,native=editor.prompt,editor.filterBox,editor.confirm,app.codexAsk,search
  local options,allowed,payload,preview,requests={},true,nil,nil,0
  local get=clientStore.get
  clientStore.get=function(k)
    if k:find("tools.v1",1,true) then return options end
    return get(k)
  end
  docs={}
  for i=1,80 do docs[string.format("Dev/Entry%02d.md",i)]="unrelated" end
  docs["Dev/Z/target.md"]=string.rep("x",8200).." needletest"
  docs["Dev/Config.md"]="needletest forbidden"
  docs["Dev/secret.md"]="needletest API_KEY forbidden"
  docs["Dev/snippet.md"]="needletest space-lua forbidden"
  docs["Dev/oversized.md"]="needletest forbidden"..string.rep("x",131072)
  docs["Dev2/entry.md"]="needletest forbidden"
  docs["Library/Dev.md"]="needletest forbidden"
  editor.filterBox=function(title)
    return {value=title=="知識工具" and "ask" or "Dev/"}
  end
  editor.prompt=function() return "needletest" end
  editor.confirm=function(s) preview=s; return allowed end
  app.codexAsk=function(args)
    assert(args.useTools==false)
    payload=args.messages[1].content
    assert(not payload:find("forbidden") and #payload<1800)
    requests=requests+1
    return {response="test"}
  end
  search={status=function() return {ready=true} end,find=function(text,opts)
    assert(opts.scope=="pages" and opts.mode=="words" and opts.limit==40 and text=="needletest")
    local found=false
    for _,name in ipairs(opts.include) do
      assert(name:sub(1,4)=="Dev/" and name~="Dev/Config" and name~="Dev/oversized")
      if name=="Dev/Z/target" then found=true end
    end
    assert(found)
    return {items={{page="Dev2/entry"},{page="Dev/Config"},{page="Dev/Z/target",excerpt="forbidden"},
      {page="Dev/Z/target"},{page="Dev/secret"},{page="Dev/snippet"}}}
  end}
  app.knowledge()
  assert(requests==1 and payload:find("Dev/Z/target") and preview:find("原生索引") and #dialog[3]==1)
  dialog[3][1].onclick()
  assert(lastPath.path=="Dev/Z/target.md" and lastPath.details.pos==8201)
  local function partial() return {partial=true,items={{page="Dev/Entry01"}}} end
  for _,fn in ipairs({partial,function()return {items={}} end,function()error("unavailable") end}) do
    search.find=fn
    app.knowledge()
    assert(preview:find("本機全文") and payload:find("target.md"))
  end
  assert(requests==4)
  search.status=function() return {ready=false} end
  app.knowledge()
  assert(requests==5 and payload:find("target.md"))
  options={localOnly=true,limit=1}
  local tried=false
  search.status=function()tried=true;return {ready=true} end
  docs["Dev/Entry02.md"]="needletest"
  app.knowledge()
  assert(not tried and #dialog[3]==1 and requests==6)
  allowed=false
  app.knowledge()
  assert(requests==6 and preview:find("將送出 1 段"))
  local rule={name="Dev",path="Dev/",tag="",days=0}
  options.folders={rule}
  local count=0
  editor.filterBox=function(title,items)
    if title=="智慧資料夾" then return {value="1"} end
    count=#items
    for _,item in ipairs(items) do
      assert(item.value:sub(1,4)=="Dev/" and item.value~="Dev/Config.md")
    end
  end
  app.smartFolders()
  assert(count==84)
  docs["Dev/New.md"]="added later"
  app.smartFolders()
  assert(count==85)
  clientStore.get=get
  editor.prompt,editor.filterBox,editor.confirm,app.codexAsk,search=prompt,choose,approve,invoke,native
  docs=previous
  print("PASS: live smart folders, 81st page, long excerpts, native allow-list, fallback, source position, limit and confirmation")
end
do
  local oldTime=os.time
  local clock=1700000000
  os.time=function() return clock end
  local date=os.date("%Y-%m-%d",clock)
  local function layout()
    return app.layout("folders","recent",{{lastModified=date},{lastModified=date},{}})
  end
  local oldWidth=js.window.innerWidth
  js.window.innerWidth=390
  local narrow=layout()
  assert(narrow[2]=="recent" and narrow[3]=="folders" and narrow[4].class=="ps-projects")
  do
    local prevKit,prevImport,prevFrame,prevClient=jonasWorkspaceKit,js.importFromSpace,js.window.requestAnimationFrame,js.window.client
    local observed,mounted,callbacks=0,{},{}
    jonasWorkspaceKit={
      lazy=function(_,load) observed=observed+1; load() end,
      button=function() return {} end,badge=function() return {} end
    }
    js.window.client={}
    js.importFromSpace=function()
      return {mount=function(_,host) table.insert(mounted,host) end}
    end
    js.window.requestAnimationFrame=function(fn) table.insert(callbacks,fn) end
    local first=layout()[4]
    local replacement=layout()[4]
    for _,run in ipairs(callbacks) do run() end
    assert(observed==1 and #mounted==2 and mounted[1]==first and mounted[2]==replacement)
    local oldIO=js.window.IntersectionObserver
    js.window.IntersectionObserver={}
    local wake
    jonasWorkspaceKit.lazy=function(node,load)
      assert(node.class=="psw-heat" and #node==0)
      wake=load
    end
    local grid=layout()[5][3]
    assert(#grid==0 and wake,"below-fold activity grid should wait")
    wake()
    assert(#grid==56 and grid[56].title==date.." · 2 篇")
    js.window.IntersectionObserver=oldIO
    jonasWorkspaceKit,js.importFromSpace,js.window.requestAnimationFrame,js.window.client=prevKit,prevImport,prevFrame,prevClient
    print("PASS: mobile board remount without another intersection")
  end
  js.window.innerWidth=1366
  local home=layout()
  assert(home[2]=="recent" and home[3]=="folders" and home[4].class=="ps-projects")
  local heat=home[5][3]
  assert(#heat==56 and heat[56].title==date.." · 2 篇" and heat[1].class=="psw-level-0")
  home[1][1].onclick()
  dialog[2][1][1][4].onclick()
  dialog[2][1][2][2].onclick()
  dialog[3][3].onclick()
  home=layout()
  assert(home[2]=="folders" and #home==5)
  js.window.innerWidth=390
  assert(layout()[2]=="folders")
  js.window.innerWidth=oldWidth
  app.customize(); dialog[3][1].onclick(); dialog[3][2].onclick()
  assert(layout()[2]=="folders" and #layout()==5)
  app.customize(); dialog[3][1].onclick(); dialog[3][3].onclick()
  assert(layout()[2]=="recent" and layout()[4].class=="ps-projects" and #layout()==6)
  local intervals={}
  js.window.setInterval=function(fn,ms) assert(ms==1000); table.insert(intervals,fn);return #intervals end
  js.window.clearInterval=function(id) intervals[id]=false end
  app.focusClock()
  local timer=dialog[1]
  timer[2].onclick(); assert(timer[1].textContent=="專注 25:00")
  clock=clock+62; intervals[1](); assert(timer[1].textContent=="專注 23:58")
  timer[1].isConnected=false; intervals[1](); assert(not intervals[1])
  timer=app.timer(); assert(timer[1].textContent=="專注 23:58")
  clock=clock+1500; intervals[2](); assert(timer[1].textContent=="專注結束" and not intervals[2])
  timer[3].onclick(); assert(timer[1].textContent=="休息 05:00")
  timer[4].onclick(); assert(not intervals[3] and timer[1].textContent=="專注 25:00")
  local cb
  js.window.setTimeout=function(fn) cb=fn;return 1 end
  js.window.clearTimeout=function() cb=nil end
  local attr="data-"..ownerName.."-action"
  events["editor:pageModified"](); assert(document.documentElement[attr]=="typing")
  events["editor:pageSaved"](); assert(document.documentElement[attr]=="saved")
  cb(); assert(not document.documentElement[attr])
  os.time=oldTime
  print("PASS: home order, visibility, cancel/reset, 56 days, countdown resume/cleanup, pet events")
end
document.body.appendChild=oldAppend
print("PASS: outline, favorites, pinned folder, copy, rename, tabs, new sibling notes and reading dialog")

js.new=originalNew
document.documentElement["data-sb-theme"]=themeName.."/Light"
page="Notes/a"
events["editor:pageLoaded"](); frame()
assert(ids[hostId][1].class=="psw-row psw-tabs")
assert(ids[hostId][2].role=="toolbar")
app.writingOptions()[3].onclick()
assert(ids[hostId][1].role=="toolbar")
print("PASS: integrated page tabs and editor toolbars")
