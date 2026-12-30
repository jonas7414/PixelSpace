-- Exercise the real page dock callbacks with a disposable editor, storage and event bus.
do
  local isCorgi=ownerName=="corgispace"
  local id="jonas."..ownerName..".dashboard"
  local home=views[id]
  local pkg=themeName.."/Home"
  local marker="<!-- "..ownerName.."-home -->"
  local personal=isCorgi and "Clay/Home" or "Jonas/Home"
  local change=isCorgi and "jonas.corgiSpace.foldersChanged" or "jonas.pixelSpace.foldersChanged"
  assert(app.version=="2.6.39" and home.dock=="page-top" and home.defaultOpen and home.frame=="minimal")
  local docks=0
  for _,v in pairs(views) do if v.dock=="page-top" then docks=docks+1 end end
  assert(docks==1 and home.refreshOn[1]==change and app.dashboard().refreshOn[1]==change)
  for _,e in ipairs(home.refreshOn) do assert(e~="cron:minutePassed") end
  -- SilverBullet resolves index inside the query's lexical scope. The Lua
  -- fixture must fail if the host function binds a local with that name.
  local baseQuery=query
  local function scopeQuery(source)
    assert(source:find("index.contentPages()",1,true))
    for level=2,12 do
      local info=debug.getinfo(level,"f")
      if not info then break end
      if info.func==app.homeRows then
        local slot=1
        while true do
          local name=debug.getlocal(level,slot)
          if not name then break end
          if name=="index" then error("shadowed query namespace") end
          slot=slot+1
        end
        return {{name="IndexedOnly",lastModified="2026-12-16"}}
      end
    end
    error("homeRows stack frame missing")
  end
  query=scopeQuery
  local indexed=app.homeRows({})
  assert(#indexed==1 and indexed[1].name=="IndexedOnly","index namespace hidden or inventory used")
  query=baseQuery
  print("PASS: "..ownerName.." unshadowed query scope and empty inventory")
  local reads=0
  query=function() reads=reads+1; return {} end
  local body=marker
  editor.getText=function() return body end
  page="Ordinary"
  assert(home.content()==nil and reads==0)
  page=pkg
  body=nil
  assert(home.content()==nil and reads==0)
  body=marker
  do
    local win=js.window
    local oldNew,oldMO,oldQuery,oldSet,oldClear=js.new,win.MutationObserver,col.querySelector,win.setTimeout,win.clearTimeout
    local change,expire,loaded
    win.MutationObserver={}
    js.new=function(ctor,cb)
      assert(ctor==win.MutationObserver)
      change=cb
      return {observe=function() end,disconnect=function() end}
    end
    col.querySelector=function(sel) return loaded and sel:find("psw-layout-root",1,true) end
    win.setTimeout=function(fn) expire=fn;return 17 end
    win.clearTimeout=function() end
    win.client={widgetReadyDispatched=false,fullIndexCompleted=true,currentName=function() return page end}
    events["system:ready"]()
    local row=col[#col]
    assert(row and row.class=="psw-row psw-home-loading" and row.isConnected and row["data-ps-home-reserve"]=="true","marked warm home should reserve space")
    loaded=true
    change()
    assert(not row.isConnected,"hidden folders must not block loader removal")
    loaded=false
    events["system:ready"]()
    row=col[#col]
    page="Ordinary"
    change()
    assert(not row.isConnected,"leaving the home must release the space")
    local count=#col
    events["system:ready"]()
    assert(#col==count,"ordinary notes must not reserve space")
    page=pkg
    events["system:ready"]()
    row=col[#col]
    expire()
    assert(not row.isConnected,"failed dashboard must release the space")
    js.new,win.MutationObserver,col.querySelector,win.setTimeout,win.clearTimeout=oldNew,oldMO,oldQuery,oldSet,oldClear
    win.client=nil
  end
  js.window.client={widgetReadyDispatched=false}
  assert(home.content()==nil and reads==0,"avoid rendering into pre-rebuild host")
  js.window.client.widgetReadyDispatched=true
  local mounted=home.content()
  js.window.client=nil
  assert(mounted and reads==1)
  local function layout(root)
    for _,child in ipairs(root) do
      if type(child)=="table" and child.class=="psw-layout-root" then return child end
    end
  end
  do
    local key="jonas."..(isCorgi and "CorgiSpace" or "PixelSpace")..".workspace.v1.layout"
    local before=clientStore.get(key)
    local built=0
    local function build() built=built+1;return dom.div{} end
    clientStore.set(key,{order={"folders","recent"},hidden={folders=true,recent=true}})
    app.layout(build,build,{},true)
    assert(built==0,"hidden blocks must skip their DOM builders")
    clientStore.set(key,{order={"folders","recent"},hidden={folders=true}})
    app.layout(build,build,{},true)
    assert(built==1,"only the visible block is built")
    clientStore.set(key,before)
  end
  do
    local key="jonas."..(isCorgi and "CorgiSpace" or "PixelSpace")..".workspace.v1.tools.v1"
    local get=clientStore.get
    local originalQuery=query
    query=function() return {} end
    local reads=0
    clientStore.get=function(k)
      if k~=key then return get(k) end
      reads=reads+1
      return {folders={{name="Pin "..reads,path="",tag="",days=0,pin=true}}}
    end
    local function pin()
      local actions=layout(app.dashboardNode(true))[1]
      for _,v in ipairs(actions) do
        if v.class=="psw-pins" then return v[1][1] end
      end
    end
    assert(pin()=="Pin 1" and reads==1,"read smart folder and heading preferences once per dashboard")
    assert(pin()=="Pin 2" and reads==2,"a new dashboard must reread preferences")
    clientStore.get=get
    query=originalQuery
  end
  local original=layout(mounted)
  assert(original and #original==6 and original[1][2][1]=="v2.6.39")
  local fired=0
  event.dispatch=function(key)
    assert(key==change)
    fired=fired+1
    mounted=home.content()
  end
  original[1][1].onclick()
  dialog[2][1][1][2].onclick()
  dialog[3][3].onclick()
  assert(fired==1 and #layout(mounted)==5 and reads==2)
  page=personal
  body="personal"; assert(not home.content())
  body=marker.."\n${ "..(isCorgi and "corgiSpace" or "jonasKB")..".dashboard()}"
  assert(not home.content())
  body=marker; assert(home.content())
  if isCorgi then
    page="corgispace:home";assert(home.content())
    page="Corgi/Home";assert(home.content())
  end
  -- Match the 3.0.1 navigator, even when Lua config still reports "index".
  system.getConfig=function() return "index" end
  local runtimePath="Home.md"
  js.window.client={getIndexRef=function() return {path=runtimePath} end,
    bootConfig={indexPage="Other/Start"}}
  page="Home"
  assert(home.content(),"root Home should use the actual navigator ref")
  runtimePath="Team/Start.md"; page="Team/Start"
  assert(home.content(),"nested home should match the navigator ref")
  body="ordinary"; assert(not home.content()); body=marker
  page="index"; assert(not home.content())
  assert(not app.canManageNote("Team/Start.md"))
  local protected={{name="Team/Start.md",perm="rw",lastModified=1,size=20}}
  assert(not app.folderDeletePlan(protected,"Team",app.indexName()))
  docs["Team/Start.md"]="fixture"
  assert(not app.catalog().map["Team/Start.md"])
  page="Team/Start"
  local oldQuery=query
  do
    local node=dom.button{}
    for _,part in ipairs({".secret","_Plug","@eaDir","..","."}) do
      for _,path in ipairs({part,part.."/","A/"..part,"A/"..part.."/B.md"}) do
        assert(app.indexCard(node,path)==node,"protected menu "..path)
      end
    end
    for _,path in ipairs({"A/@eaDir.md","Foo/_plug-in/","hello.world.md","A/B @eaDir/C.md"}) do
      assert(app.indexCard(node,path)~=node,"ordinary menu "..path)
    end
    local files,expected={},{}
    local function file(name,allow)
      table.insert(files,{name=name})
      if allow then expected[name:sub(1,-4)]=true end
    end
    for _,prefix in ipairs({"","A/","A/B/","目錄/分類/"}) do
      for _,name in ipairs({"Draft.md","Draft 2.md","家庭.md","homework.md","Config.sample.md","index.md.md"}) do
        file(prefix..name,true)
      end
      for _,name in ipairs({"Home.md","Index.md","CONFIG.md","SYSTEM.md","SeTTings.md","_private.md",".private.md","@eaDir/a.md","_plug/x.md","a//b.md","a:b.md","a\\b.md","a.MD","a.png"}) do
        file(prefix..name,false)
      end
    end
    for _,prefix in ipairs({"Library/","Ps-Recycle/","Other/_private/","Other/.private/","Other/CONFIG/","Other/@EADIR/","Other/System/","Other//","/"}) do
      file(prefix.."X.md",false)
      file(prefix.."Y.md",false)
    end
    file("TEAM/start.md",false)
    file("TEAM/other.md",true)
    query=function() return {} end
    local gmatch,calls=string.gmatch,0
    string.gmatch=function(s,pattern)
      if pattern=="[^/]+" then calls=calls+1 end
      return gmatch(s,pattern)
    end
    local rows=app.homeRows(files,true)
    string.gmatch=gmatch
    query=oldQuery
    for _,row in ipairs(rows) do
      assert(expected[row.name],"unexpected preview note "..row.name)
      expected[row.name]=nil
    end
    assert(not next(expected),"missing preview note")
    assert(calls<=#files,"avoid repeatedly walking the same directory components")
    print("PASS: "..ownerName.." preview directory filtering and bounded component scans")
  end
  local inventory={{name="Team/Start.md"},{name="Library/Secret.md"},{name=".hidden.md"},{name="PS-Recycle/X.md"},{name="Home.md"},{name="Work/B.md",lastModified=1700000000000},{name="Work/A.md",lastModified=1700000010}}
  do
    -- The first index pass can have nonempty but still incomplete results.
    local client=js.window.client
    local oldList,oldLayout=space.listFiles,app.layout
    local calls,lists,shown=0,0
    local files={table.unpack(inventory)}
    for _,name in ipairs({"Config.md","Work/Config.md","Work/.private/X.md","Work/_plug/A.md",
      "Work/@eaDir/A.md","Work/_hidden.md","Work/A.pdf","Jonas/Home.md","Clay/Home.md"}) do
      table.insert(files,{name=name})
    end
    space.listFiles=function() lists=lists+1; return files end
    app.layout=function(folders,recent,rows,native)
      shown=rows
      return oldLayout(folders,recent,rows,native)
    end
    query=function() calls=calls+1; return {{name="IndexedOnly",lastModified="2026-12-16"}} end
    client.pageListSource="listing"
    client.fullIndexCompleted=false
    assert(layout(app.dashboardNode(true,true)))
    local recent=app.homeRecent(shown)
    assert(calls==0 and lists==1 and #shown==2 and recent[1].name=="Work/A" and recent[2].name=="Work/B",
      "cold preview must use the filtered file listing once, even with a partial index")
    assert(app.homeRows({})[1].name=="IndexedOnly" and calls==1)
    assert(app.homeRows(files,true)[1].name=="IndexedOnly" and calls==2)
    client.fullIndexCompleted=nil
    assert(layout(app.dashboardNode(true,true)) and calls==3 and shown[1].name=="IndexedOnly")
    client.fullIndexCompleted=true
    assert(layout(app.dashboardNode(true,true)) and calls==4 and shown[1].name=="IndexedOnly")
    client.fullIndexCompleted=false
    space.listFiles=function()
      client.pageListSource="index"
      return files
    end
    assert(layout(app.dashboardNode(true,true)) and calls==5 and shown[1].name=="IndexedOnly",
      "a source transition during the listing must select the index")
    client.fullIndexCompleted=true
    assert(layout(home.content()) and calls==6 and #shown==1 and shown[1].name=="IndexedOnly",
      "the indexed mount must replace the listing preview")
    client.pageListSource,client.fullIndexCompleted=nil,nil
    space.listFiles,app.layout,query=oldList,oldLayout,oldQuery
    print("PASS: "..ownerName.." filtered incomplete-index preview, direct queries and index handoff")
  end
  for _,probe in ipairs({function() return {} end,function() error("index not ready") end}) do
    query=probe
    local recent=app.homeRows(inventory)
    assert(#recent==2 and recent[1].name=="Work/A" and recent[2].name=="Work/B")
    assert(layout(home.content()))
  end
  do
    local many={}
    for i=1,501 do
      local t=1700000000+(i*19)%43
      many[i]={name="Books/"..i..".md",lastModified=i%2==0 and t*1000 or t}
    end
    many[#many+1]={name="Books/cover.pdf"}
    many[#many+1]={name="Books/NoDate.md"}
    query=function() return {} end
    local sorted=app.homeRows(many)
    local originalDate,calls=os.date,0
    os.date=function(...) calls=calls+1; return originalDate(...) end
    local lazy=app.homeRows(many,true)
    assert(#sorted==502 and #lazy==#sorted and calls==0)
    local newest=app.homeRecent(lazy)
    os.date=originalDate
    assert(#newest==10 and calls==10)
    for i,row in ipairs(newest) do
      assert(row.name==sorted[i].name and row.lastModified==sorted[i].lastModified)
    end
    local indexed={{name="Zulu",lastModified="2026-01-01"},{name="Alpha",lastModified="2026-01-01"}}
    assert(app.homeRecent(indexed)[1].name=="Zulu","retain indexed order on ties")
    assert(#app.homeRecent({})==0)
    print("PASS: "..ownerName.." fallback dates formatted for only the top ten, index order preserved")
  end
  do
    -- Only a matching parent note makes a file a subnote. A directory
    -- alone, a partial prefix and a removed parent must remain visible.
    local paths={"專案/進度/小事","專案/進度","專案/筆記","專案","專案二/進度","目錄/一般"}
    for i=1,12 do table.insert(paths,"目錄/補位"..i) end
    local indexed,files={},{}
    for i,name in ipairs(paths) do
      indexed[i]={name=name,lastModified="2026-12-01"}
      files[i]={name=name..".md",lastModified=1700000000-i}
    end
    for _,useIndex in ipairs({true,false}) do
      query=function() return useIndex and indexed or {} end
      local all=app.homeRows(files,true)
      local visible=app.homeRecent(all)
      assert(#all==#paths and #visible==10,"subnotes count towards totals but not the ten cards")
      for i=1,10 do assert(visible[i].name==paths[i+3],"subnotes leaked into recent notes") end
    end
    assert(app.homeRecent({{name="專案/進度"}})[1].name=="專案/進度")
    print("PASS: "..ownerName.." nested notes, ordinary folders and recent card backfill")
  end
  query=function() return {{name="Team/Start"},{name="Ready"}} end
  assert(app.homeRows(inventory)[1].name=="Ready")
  query=oldQuery
  print("PASS: "..ownerName.." index empty, unavailable, restored and private-path filtering")
  page="Team/Start"; writeMock("test"); perform("bold"); assert(not tx)
  editor.getText=function() return body end
  js.window.client.getIndexRef=function() error("not available") end
  js.window.client.bootConfig.indexPage="Team/Start"
  assert(home.content())
  js.window.client=nil
  assert(not home.content())
  print("PASS: "..ownerName.." runtime index, config mismatch, editor, deletion and AI guards")
  page="Other/Home"; assert(not home.content())
  system.getConfig=function() return "Other/Home.md" end
  assert(home.content())
  page=personal
  -- Simulate the listing-only phase without timing sleeps. The next indexed
  -- mount owns the page, even if the old fallback fires later.
  local savedSet,savedClear=js.window.setTimeout,js.window.clearTimeout
  local timeout,cleared,replacement
  js.window.setTimeout=function(fn,ms) assert(ms==10000); timeout=fn; return 42 end
  js.window.clearTimeout=function(id) assert(id==42); cleared=true end
  js.window.client={widgetReadyDispatched=true,pageListSource="listing"}
  local waiting=home.content()
  assert(waiting.class=="psw-row psw-home-loading" and not layout(waiting))
  waiting.replaceWith=function(node) replacement=node end
  waiting[2].onclick()
  assert(cleared and layout(replacement),"manual listing fallback")
  local old=app.dashboardNode()
  old.replaceWith=function() error("replaced detached adapter") end
  old.isConnected=false
  js.window.client.pageListSource="index"
  assert(layout(home.content()),"index rebuild should display immediately")
  timeout()
  js.window.client.pageListSource="listing"
  local fallback=app.dashboardNode()
  replacement=nil
  fallback.replaceWith=function(node) replacement=node end
  timeout()
  assert(layout(replacement),"stalled index must not leave the page empty")
  local stale=home.content()
  stale.replaceWith=function() error("mounted after navigation") end
  page="Away"; timeout(); page=personal
  -- A page-top replacement must reuse the editor-owned status and redirect
  -- the button to the most recent mount, without retaining note data.
  local savedWindow,savedNew=js.window,js.new
  local row,observe,closed,complete
  local editorHost={
    prepend=function(v) assert(not row); row=v end,
    querySelector=function(selector)
      if selector==".sb-page-slot-page-top" then
        return {prepend=function(v) assert(v==replacement); v.isConnected=true end}
      end
      return complete
    end
  }
  js.window={
    client={pageListSource="index",currentName=function() return page end},
    requestAnimationFrame=function(fn) fn() end,
    setTimeout=savedWindow.setTimeout,clearTimeout=savedWindow.clearTimeout,
    document={getElementById=function(id) if id=="sb-editor" then return editorHost end end},
    MutationObserver=true
  }
  js.new=function(_,fn)
    observe=fn
    return {observe=function() end,disconnect=function() closed=true end}
  end
  app.rememberHome(17,3)
  js.window.client.pageListSource="listing"
  local first=app.dashboardNode()
  assert(first.class=="psw-home-anchor" and row[1].textContent:find("17",1,true))
  local previousBody=body
  body=""
  assert(not home.content() and row.isConnected,"unmarked adapter owns its progress")
  body=previousBody
  first.isConnected=false
  local second=app.dashboardNode()
  second.replaceWith=function(v) replacement=v end
  replacement=nil
  row[2].onclick()
  assert(layout(replacement) and row.isConnected)
  complete=true
  observe()
  assert(closed and not row.isConnected)
  row=nil;complete=nil;closed=nil
  local pending=home.content()
  pending.replaceWith=function(v) replacement=v end
  local div=dom.div
  dom.div=function(t)
    local v=div(t)
    v.classList={add=function(name) assert(name=="psw-home-preview") end}
    return v
  end
  observe() -- attached page-top must not wait for a click or timeout
  dom.div=div
  assert(layout(replacement) and not row.isConnected)
  replacement.isConnected=false
  observe()
  assert(replacement.isConnected and not closed,"retain fallback during slot rebuild")
  complete=true
  observe()
  assert(closed and not replacement.isConnected,"retire preview after indexed mount")
  row=nil;complete=nil;closed=nil
  app.dashboardNode()
  page="Away";observe()
  assert(closed and not row.isConnected)
  page=personal
  js.window,js.new=savedWindow,savedNew
  js.window.client=nil
  js.window.setTimeout,js.window.clearTimeout=savedSet,savedClear
  print("PASS: "..ownerName.." persistent home status, cached counts and observer cleanup")
  print("PASS: "..ownerName.." listing, indexed mount, manual and timeout fallback, detached and stale pages")
  local fileExists=space.fileExists
  local probes,swaps=0,0
  space.fileExists=function(path)
    if path=="Library/Jonas/SpaceHomepage.md" then probes=probes+1 end
    return fileExists(path)
  end
  local native=layout(home.content())
  native.replaceWith=function() swaps=swaps+1 end
  native[1][1].onclick()
  dialog[3][3].onclick()
  assert(swaps==0 and probes==0 and fired==2)
  -- No file probe, even for an adapter installed under a different name.

  local legacy=layout(app.dashboardNode())
  local swapped=nil
  legacy.replaceWith=function(fresh) swapped=fresh end
  event.dispatch=function(key) assert(key==change) end
  legacy[1][1].onclick()
  dialog[3][1].onclick(); dialog[3][3].onclick()
  assert(swapped and #swapped==6 and probes==0)
  space.fileExists=fileExists
  print("PASS: "..ownerName.." boot gate, native save and adapter save without file probes")
  page=pkg
  query=function() page="Away"; return {} end
  assert(not home.content())
  print("PASS: "..ownerName.." native home, refresh on save, adapter fallback, stale navigation and inline guards")
end
