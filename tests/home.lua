-- Exercise the real page dock callbacks with a disposable editor, storage and event bus.
do
  local isCorgi=ownerName=="corgispace"
  local id="jonas."..ownerName..".dashboard"
  local home=views[id]
  local pkg=themeName.."/Home"
  local marker="<!-- "..ownerName.."-home -->"
  local personal=isCorgi and "Clay/Home" or "Jonas/Home"
  local change=isCorgi and "jonas.corgiSpace.foldersChanged" or "jonas.pixelSpace.foldersChanged"
  assert(app.version=="2.6.2" and home.dock=="page-top" and home.defaultOpen and home.frame=="minimal")
  local docks=0
  for _,v in pairs(views) do if v.dock=="page-top" then docks=docks+1 end end
  assert(docks==1 and home.refreshOn[1]==change and app.dashboard().refreshOn[1]==change)
  for _,e in ipairs(home.refreshOn) do assert(e~="cron:minutePassed") end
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
  local mounted=home.content()
  assert(mounted and reads==1)
  local function layout(root)
    for _,child in ipairs(root) do
      if type(child)=="table" and child.class=="psw-layout-root" then return child end
    end
  end
  local original=layout(mounted)
  assert(original and #original==5 and original[1][2][1]=="v2.6.2")
  local fired=0
  event.dispatch=function(key)
    assert(key==change)
    fired=fired+1
    mounted=home.content()
  end
  original[1][1].onclick()
  dialog[2][1][1][2].onclick()
  dialog[3][3].onclick()
  assert(fired==1 and #layout(mounted)==4 and reads==2)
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
  local inventory={{name="Team/Start.md"},{name="Library/Secret.md"},{name=".hidden.md"},{name="PS-Recycle/X.md"},{name="Home.md"},{name="Work/B.md",lastModified=1700000000000},{name="Work/A.md",lastModified=1700000010}}
  for _,probe in ipairs({function() return {} end,function() error("index not ready") end}) do
    query=probe
    local recent=app.homeRows(inventory)
    assert(#recent==2 and recent[1].name=="Work/A" and recent[2].name=="Work/B")
    assert(layout(home.content()))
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
  docs["Library/Jonas/SpaceHomepage.md"]="fixture"
  local legacy=layout(app.dashboardNode())
  local swapped=nil
  legacy.replaceWith=function(fresh) swapped=fresh end
  event.dispatch=function(key) assert(key==change) end
  legacy[1][1].onclick()
  dialog[3][1].onclick(); dialog[3][3].onclick()
  assert(swapped and #swapped==5)
  page=pkg
  query=function() page="Away"; return {} end
  assert(not home.content())
  print("PASS: "..ownerName.." native home, refresh on save, adapter fallback, stale navigation and inline guards")
end
