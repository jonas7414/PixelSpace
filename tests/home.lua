-- Exercise the real page dock callbacks with a disposable editor, storage and event bus.
do
  local isCorgi=ownerName=="corgispace"
  local id="jonas."..ownerName..".dashboard"
  local home=views[id]
  local pkg=themeName.."/Home"
  local marker="<!-- "..ownerName.."-home -->"
  local personal=isCorgi and "Clay/Home" or "Jonas/Home"
  local change=isCorgi and "jonas.corgiSpace.foldersChanged" or "jonas.pixelSpace.foldersChanged"
  assert(app.version=="2.6.1" and home.dock=="page-top" and home.defaultOpen and home.frame=="minimal")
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
  assert(original and #original==5 and original[1][2][1]=="v2.6.1")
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
