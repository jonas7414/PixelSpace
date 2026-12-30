local docText,sel,tx,history,review,changed,called
local page,mode,active,configHome="Work/Test","rw","page","Start"
local function prepare(value,a,b)
  docText=value
  sel={from=a or 0,to=b or #value,text=value:sub((a or 0)+1,b or #value)}
  tx=nil
end
editor={
 getCurrentPage=function() return page end,getCurrentEditor=function() return active end,
 getSelection=function() return sel end,getText=function() return docText end,
 dispatch=function(t)
   local c=t.changes
   local text=docText:sub(1,c.from)..c.insert..docText:sub(c.to+1)
   prepare(text,t.selection.anchor,t.selection.head)
   tx=t
 end,
 focus=function() end,flashNotification=function() end,
 confirm=function() return review end,prompt=function() return "https://example.org/a b" end,
 undo=function() history="undo" end,redo=function() history="redo" end,
 indentMore=function() history="indent" end,indentLess=function() history="outdent" end
}
system={getMode=function() return mode end,getConfig=function() return configHome end,
 listCommands=function() error("should not enumerate commands") end}
app.codexAvailable=function() return true end
app.codexAsk=function(args)
  assert(not args.useTools and args.messages[1].content=="abc")
  called=true
  if changed then docText="other" end
  return {response="新內容"}
 end
local perform=app.formatSelection
for k,v in pairs({bold="**",italic="_",highlight="==",strike="~~",code=string.char(96)}) do
  prepare("x繁中y",1,7); perform(k)
  assert(docText=="x"..v.."繁中"..v.."y" and sel.text=="繁中",k)
  perform(k); assert(docText=="x繁中y" and sel.text=="繁中")
end
local list="- Build\n  - [Image](https://example.org)\n\n  - 部署  \n"
local struck="- ~~Build~~\n  - ~~[Image](https://example.org)~~\n\n  - ~~部署~~  \n"
prepare(list.."tail",0,#list); perform("strike"); assert(docText==struck.."tail",docText)
perform("strike"); assert(docText==list.."tail")
prepare("1. ~~A~~\n\t* [x] B"); perform("strike"); assert(docText=="1. ~~A~~\n\t* [x] ~~B~~")
prepare("~~- A\n- B~~"); perform("strike"); assert(docText=="- ~~A~~\n- ~~B~~")
prepare("abc",1,1); perform("bold"); assert(docText=="a****bc" and sel.from==3 and sel.to==3)
prepare("a\n## old\ntail",4,4); perform("h6"); assert(docText=="a\n###### old\ntail",docText)
perform("h0"); assert(docText=="a\nold\ntail",docText)
prepare("x\nA\nB\ny",2,6); perform("number"); assert(docText=="x\n1. A\n2. B\ny",docText)
perform("task"); assert(docText=="x\n- [ ] A\n- [ ] B\ny",docText)
perform("bullet"); assert(docText=="x\n- A\n- B\ny")
prepare("* [x] done\n2. [x] keep\n  - [>] waiting\n\n1. new"); perform("task")
assert(docText=="* [x] done\n2. [x] keep\n  - [>] waiting\n\n- [ ] new",docText)
prepare(""); perform("task"); assert(docText=="- [ ] " and sel.from==6)
prepare("  ",2,2); assert(app.insertEmptyTask() and docText=="  - [ ] " and sel.from==8)
prepare("existing",8,8); assert(not app.insertEmptyTask() and docText=="existing")
prepare("abc"); perform("quote"); assert(docText=="> abc")
prepare("abc"); perform("link"); assert(docText=="[abc](<https://example.org/a b>)")
prepare("abc"); perform("image"); assert(docText=="![abc](<https://example.org/a b>)")
prepare("abc"); perform("block"); assert(docText=="```\nabc\n```\n" and sel.text=="abc")
prepare("abc"); perform("table"); assert(docText:find("abc\n\n| 欄位一",1,true))
prepare("abc"); perform("rule"); assert(docText=="abc\n\n---\n")
for _,k in ipairs({"undo","redo","indent","outdent"}) do perform(k); assert(history==k) end
for _,p in ipairs({"index","Home","Start","Library/Settings","Jonas/Home","Corgi/Home","corgispace:home"}) do
 page=p; prepare("abc"); perform("bold"); assert(not tx)
end
page="Work/Test"; mode="ro"; perform("bold"); assert(not tx)
mode="rw"; active="pdf"; perform("bold"); assert(not tx)
active="page"; review=false; perform("summary"); assert(not tx and not called)
review=true; changed=true; perform("explain"); assert(not tx and called)
changed=false; prepare("abc"); perform("rewrite"); assert(docText=="新內容")

events["system:ready"](); frame()
local hostId=ownerName.."-writing"
local function row() return assert(ids[hostId])[1] end
assert(row().role=="toolbar" and document.body[1].hidden)
local pop=document.body[1]
pop.offsetHeight=36
pop.offsetWidth=350
local content=node()
content.contains=function(v) return v==content end
document.activeElement=content
pop.contains=function() return false end
col.querySelector=function() return content end
col.getBoundingClientRect=function() return {left=0,right=390,width=390,top=20,bottom=720} end
ids[hostId].offsetHeight=50
local range={getBoundingClientRect=function() return {left=2,right=55,top=77,bottom=95,height=18} end}
local selection={anchorNode=content,focusNode=content,rangeCount=1,isCollapsed=false,getRangeAt=function() return range end}
js.window.getSelection=function() return selection end
js.window.innerWidth=390; js.window.innerHeight=720
frame()
assert(pop.hidden==false and pop.style.left=="8px" and pop.style.top=="102px")
selection.isCollapsed=true; document.selectionchange(); frame(); assert(pop.hidden)
selection.isCollapsed=false; selection.focusNode={}; document.selectionchange(); frame(); assert(pop.hidden)
local function openMenu(group)
  group[1].getBoundingClientRect=function() return {left=310,bottom=110} end
  group[2].beforetoggle({newState="open"})
end
local function control(title)
 local function find(node)
   if type(node)~="table" then return end
   if node.title==title then return node end
   if node[2] and type(node[2])=="table" and node[2].popover=="auto" then openMenu(node) end
   for _,v in ipairs(node) do
     local hit=find(v)
     if hit then return hit end
   end
 end
 return assert(find(row()),title)
end
local menus={}
for _,group in ipairs(row()) do
  if group.tag=="div" and group[2] and group[2].popover=="auto" then
    assert(group[1].popovertarget==group[2].id)
    assert(#group[2]==0,"menu built during navigation")
    openMenu(group)
    local count=#group[2]
    openMenu(group)
    assert(count>0 and #group[2]==count,"duplicate menu entries")
    menus[group[1].title]=group[2]
  end
end
assert(menus["插入"] and menus["段落與清單"] and menus["更多格式與設定"])
assert(#row()<=15,"keep top level compact")
for _,label in ipairs({"匯出 PDF 或 HTML","項目符號","待辦事項","程式碼區塊","警告","移除末欄","側邊目錄","薄荷底"}) do
  assert(control(label).onclick)
end
control("字級").onchange({target={value="22"}})
assert(attributes["--ps-text-size"]=="22px")
control("字型").onchange({target={value="mono"}})
assert(attributes["--ps-typeface"]:find("JetBrains",1,true))
control("切換工具列").onclick(); assert(#row()==1)
control("切換工具列").onclick(); assert(#row()>=6 and #row()<=9)
local prefs=app.writingOptions()
prefs[1].onclick(); assert(not row() and prefs[1]["aria-pressed"]=="false")
prefs[2].onclick(); assert(prefs[2]["aria-pressed"]=="false")
prefs[1].onclick(); assert(row().role=="toolbar")
page="Library/Config"; events["editor:pageLoaded"](); frame()
assert(not ids[hostId] and not attributes["--ps-typeface"])
page="Work/Test"; events["editor:pageLoaded"](); frame()
assert(attributes["--ps-text-size"]=="22px")
do
  local original,commands=js.window.client,system.listCommands
  local available=false
  local function hasButton()
    for _,group in ipairs(row()) do
      if group.tag=="div" and group[1] and group[1].title=="AI 文字工具" then return true end
    end
    return false
  end
  assert(hasButton(),"compatibility fallback should show assistant")
  app.codexAvailable=function() return available end
  events["editor:pageLoaded"](); frame()
  assert(not hasButton(),"removed assistant should disappear")
  available=true
  events["editor:pageLoaded"](); frame()
  assert(hasButton(),"new assistant should appear")
  js.window.client,system.listCommands=original,commands
end
print("PASS: "..ownerName.." Markdown, history, guards, AI confirmation, toolbar settings and navigation")

do
  local oldDiv,clock=dom.div,os.time
  local now=1700000000
  os.time=function() return now end
  local manager={lastKnownDiskModified=now*1000}
  js.window.client={currentName=function() return page end,contentManager=manager,ui={viewState={unsavedChanges=false}}}
  dom.div=function(t)
    local el=oldDiv(t)
    if t.class=="ps-writing" then el.querySelector=function() end end
    return el
  end
  events["editor:pageLoaded"](); frame()
  local host=ids[hostId]
  local badge=host[#host]
  assert(badge.class=="ps-save-status")
  local function check(state,text)
    events["cron:secondPassed"]()
    local details=badge[1]
    assert(badge["data-state"]==state and details[2].textContent==text,text)
    local short={saved="已存",new="未存",dirty="待存",saving="儲存中",unknown="待確認",offline="離線",["local"]="本機"}
    assert(details[3].textContent==short[state] and details["aria-label"],state)
  end
  check("saved","剛剛")
  now=now+59;check("saved","59 秒前")
  now=now+1;check("saved","1 分鐘前")
  now=now+3540;check("saved","1 小時前")
  now=now+82800;check("saved","1 天前")
  events["editor:pageModified"]()
  check("dirty","待儲存")
  events["editor:pageSaving"]()
  check("saving","儲存中")
  events["editor:pageSaved"]({data="Other"})
  events["editor:pageSaved"]({data={page,{name="Other"}}})
  check("saving","儲存中")
  now=now+11;check("unknown","儲存未確認")
  events["editor:pageSaving"]()
  events["editor:pageModified"]()
  events["editor:pageSaved"]()
  check("dirty","待儲存")
  events["editor:pageSaving"]()
  manager.lastKnownDiskModified=now*1000
  events["editor:pageSaved"]()
  check("saved","剛剛")
  assert(badge[2].hidden)
  badge[2].onclick()
  assert(not copied)
  manager.lastKnownDiskModified=nil
  -- Space Lua can construct a Date even though the static parse method is absent.
  local ctor=js.new
  js.window.Date={}
  js.new=function(kind,value)
    if kind~=js.window.Date then return ctor(kind,value) end
    return {getTime=function() return value=="2023-11-15T22:12:31Z" and (now-60)*1000 or 0/0 end}
  end
  local function loadMeta(value)
    js.window.client.currentPageMeta=function() return {lastModified=value} end
    events["editor:pageLoaded"]();frame()
    host=ids[hostId];badge=host[#host]
  end
  loadMeta("2023-11-15T22:12:31Z");check("saved","1 分鐘前")
  loadMeta("invalid");check("new","尚未儲存")
  loadMeta("");check("new","尚未儲存")
  js.new=function(kind,...)
    if kind==js.window.Date then error("Date unavailable") end
    return ctor(kind,...)
  end
  loadMeta("2023-11-15T22:12:31Z");check("new","尚未儲存")
  js.window.client.currentPageMeta=nil
  js.window.Date=nil
  js.new=ctor
  events["editor:pageLoaded"]();frame()
  host=ids[hostId]; badge=host[#host]
  check("new","尚未儲存")
  local oldSync=sync
  local requests=0
  sync={performFileSync=function(path)
    assert(path==page..".md")
    requests=requests+1
  end}
  local win=js.window
  local writes=0
  win.navigator={onLine=false,serviceWorker={controller={}},
    clipboard={writeText=function(text) assert(text==docText); writes=writes+1 end}}
  win.client.currentPath=function() return page..".md" end
  events["editor:pageLoaded"]();frame()
  host=ids[hostId];badge=host[#host]
  events["editor:pageSaved"]()
  check("offline","離線 · 本機")
  local copy=badge[2]
  assert(not copy.hidden and writes==0)
  copy.onclick({isTrusted=false})
  assert(writes==0)
  copy.onclick({isTrusted=true})
  assert(writes==1)
  win.navigator.onLine=true
  win.client.ui.viewState.unsavedChanges=true
  win.online()
  assert(requests==0)
  win.client.ui.viewState.unsavedChanges=false
  win.client.isReadOnlyMode=function() return true end
  win.online()
  assert(requests==0)
  win.client.isReadOnlyMode=nil
  win.online();win.online()
  assert(requests==1)
  check("local","本機已存 · 剛剛")
  assert(copy.hidden)
  copy.onclick({isTrusted=true})
  assert(writes==1)
  win.navigator.onLine=false
  events["editor:pageSaved"]()
  local reconnect=win.online
  events["editor:pageLoaded"]();frame()
  win.navigator.onLine=true
  reconnect();win.online()
  assert(requests==1)
  win.navigator=nil
  sync=oldSync
  js.window.client=nil
  dom.div,os.time=oldDiv,clock
  print("PASS: save status timing, unknown write, newer edit, wrong page and missing timestamp")
end
document.documentElement["data-sb-theme"]="Library/Other/Light"
events["editor:pageLoaded"](); frame()
assert(not ids[hostId] and not attributes["--ps-text-size"])
for k,tag in pairs({note="NOTE",warning="WARNING",error="CAUTION",success="TIP",important="IMPORTANT"}) do
  prepare("a\nb"); perform(k); assert(docText=="> [!"..tag.."]\n> a\n> b\n")
end
local grid="before\n| a | b |\n| --- | :---: |\n| 1 | 2 |\nafter"
prepare(grid,21,21); perform("row"); assert(docText:find("|  |  |\nafter",1,true),docText)
perform("col"); assert(docText:find("| a | b | 新欄位 |",1,true))
review=false; local before=docText; perform("dropRow"); assert(docText==before)
review=true; perform("dropCol"); perform("dropRow"); assert(docText==grid,docText)
prepare("| a |\n| --- |\n| a | b |",1,1); perform("col"); assert(not tx)
print("PASS: callouts, column alignment, append/remove, cancellation and malformed tables")
