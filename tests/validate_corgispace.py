"""Package and native Lua unit checks; optional Chromium fixture (not a live SB server)."""
import argparse
import ctypes as C
import re
import tempfile
from pathlib import Path
import yaml

root = Path(__file__).resolve().parents[1]
lib = root / "Library/Jonas/CorgiSpace"
ap = argparse.ArgumentParser()
ap.add_argument("--browser")
args = ap.parse_args()

def front(p):
    return yaml.safe_load(p.read_text().split("---", 2)[1])

def block(p, kind):
    return re.search(r"```" + kind + r"\n(.*?)\n```", p.read_text(), re.S).group(1)

manifest = front(lib.with_suffix(".md"))
assert manifest["name"] == "Library/Jonas/CorgiSpace"
assert manifest["tags"] == "meta/library"
# An install requires the shared Studio assets and the matching mobile theme.
for package, mobile in (("CorgiSpace", "CorgiSpaceMobile.md"), ("KnowledgeBase", "PixelSpaceMobile.md")):
    folder = lib.parent / package
    listed = front(folder.with_suffix(".md"))["files"]
    shared = {mobile, "save-status.js", "database-studio.js", "workspace-hub.js", "study-desk.js", "WorkspaceKit.md", "EditorStudio.md"}
    expected = shared | {f"{package}/{p.name}" for p in folder.iterdir() if p.suffix in {".md", ".js"}}
    assert len(listed) == len(set(listed)), f"Duplicate file in {package}"
    assert set(listed) == expected, (package, expected ^ set(listed))
    assert all((lib.parent / f).is_file() for f in listed)
    for required in ("Editor.md", "Studio.md", "Dashboard.md", "Workspace.md", "block-drag.js",
                     "flow-editor.js", "projects.js", "export.js", "image-tools.js", "pele-1.13.0.js"):
        assert f"{package}/{required}" in listed, (package, required)
themes = {}
for mode, other in [("Dark", "Light"), ("Light", "Dark")]:
    file = lib / f"{mode}.md"
    fm = front(file)
    assert fm["tags"] == "meta/theme" and fm["scheme"] == mode.lower()
    assert fm["counterpart"] == f"[[Library/Jonas/CorgiSpace/{other}]]"
    assert fm["displayName"] == f"CorgiSpace {mode}"
    themes[mode] = block(file, "space-style")
    assert f'html[data-sb-theme="Library/Jonas/CorgiSpace/{mode}"]' in themes[mode]
for f in [lib/"Home.md", root/"examples/CorgiHome.md"]:
    assert f.read_text().strip().endswith("<!-- corgispace-home -->")
catalog = (root/"REPO.md").read_text()
assert "github:jonas7414/PixelSpace@main/Library/Jonas/KnowledgeBase.md" in catalog
assert "github:jonas7414/PixelSpace@main/Library/Jonas/CorgiSpace.md" in catalog
assert "```space-lua" not in (lib/"Settings.md").read_text()
assert "```space-lua" not in (lib/"Home.md").read_text()
assert "${corgiSpace.launcher()}" in lib.with_suffix(".md").read_text()
assert "[[Library/Jonas/CorgiSpace/Dark" not in lib.with_suffix(".md").read_text()
print("PASS: independent manifest, exact file closure, theme metadata, counterpart, catalog, UI-only pages and launcher")

css = block(lib / "Companion.md", "space-style")
for sheet in [css, *themes.values()]:
    assert sheet.count("{") == sheet.count("}")
    assert "http://" not in sheet and "https://" not in sheet and "url(" not in sheet
assert "prefers-reduced-motion: reduce" in css
assert "max-width: 650px" in css and "max-width: 430px" in css
assert all(f"--cs-dog-{pose}:" in css for pose in ("idle", "blink", "step", "sleep"))
# Namespaced global selectors; all other UI CSS must use a corgispace class.
for match in re.finditer(r"(?:^|\})\s*([^{}]+)\{", css, re.M):
    sel = match.group(1).strip()
    if sel.startswith(("@", "/*")) or re.match(r"^(?:\d|from|to)", sel):
        continue
    assert ".corgispace-" in sel, sel
print("PASS: CSS scope, balanced blocks, no external assets, reduced-motion and responsive rules")

def luminance(color):
    rgb = [int(color[i:i+2],16)/255 for i in (1,3,5)]
    rgb = [v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in rgb]
    return sum(v*w for v,w in zip(rgb,(.2126,.7152,.0722)))

for mode, sheet in themes.items():
    variables = dict(re.findall(r"--([\w-]+): (#[0-9A-Fa-f]{6});",sheet))
    for fg,bg in [("root-color","root-background-color"),("subtle-color","root-background-color"),("subtle-color","panel-background-color"),("link-color","root-background-color"),("ui-accent-contrast-color","ui-accent-color"),("ui-accent-strong-contrast-color","ui-accent-strong-color"),("editor-code-color","editor-code-background-color")]:
        a,b=sorted([luminance(variables[fg]),luminance(variables[bg])])
        assert (b+.05)/(a+.05)>=4.5,(mode,fg,bg,(b+.05)/(a+.05))
    for key in ("root-background-color","panel-background-color","ui-accent-color"):
        value=variables[key]
        assert int(value[5:7],16)>int(value[1:3],16),(mode,key,value)
visible_code = (lib/"Dashboard.md").read_text()+(lib/"Companion.md").read_text()
for filler in ("Welcome home.","你的筆記與日常小角落","在這裡陪你","陪你一起寫筆記","今天也辛苦了"):
    assert filler not in visible_code
assert "corgispace-pet-spark" in css
print("PASS: blue-gray palette, primary text contrast >= 4.5:1, decorative copy removed")


lua = "\n".join(block(lib / f"{name}.md", "space-lua") for name in ["Workspace", "AI", "Companion", "Dashboard", "FolderActions", "SettingsRuntime"])
pre = r'''
local rows = {}
jonasKB = {sentinel = "PixelSpace stays untouched"}
local saved = nil
local last, dispatched, prompt, picked
local registered, virtualRegistered, commands = {}, {}, {}
local active = {scheme="dark"}
local function copy(t)
  if type(t) ~= "table" then return t end
  local o = {}; for k,v in pairs(t) do o[k]=v end; return o
end
function query(q) assert(q:find("index.contentPages",1,true)); return rows end
dom = setmetatable({text=function(s) return tostring(s) end}, {__index=function(_,tag) return function(n) n.tag=tag; return n end end})
widget = {new=function(n) return n end}
local widthSetting
clientStore = {get=function(k) if k:find(".workspace.v1.",1,true) then return {} end; if k=="jonas.CorgiSpace.pageWidth.v1" then return widthSetting end; assert(k=="jonas.CorgiSpace.prefs.v1"); return copy(saved) end,
  set=function(k,v) if k=="jonas.CorgiSpace.pageWidth.v1" then widthSetting=v; return end; assert(k=="jonas.CorgiSpace.prefs.v1"); saved=copy(v) end,
  delete=function(k) assert(k=="jonas.CorgiSpace.prefs.v1"); saved=nil end}
event = {dispatch=function(k,_) assert(k=="jonas.corgiSpace.preferences" or k=="jonas.corgiSpace.foldersChanged"); dispatched=k end}
view = {define=function(v) registered[v.name]=v end,open=function(n) last=n; return registered[n]~=nil end}
virtualPage={define=function(v) virtualRegistered[v.pattern]=v end}
command={define=function(v) commands[v.name]=v end}
editor = {navigate=function(n) last=n end,invokeCommand=function(n) last=n end,
  prompt=function() return prompt end,filterBox=function() return picked end,
  flashNotification=function(n) last=n end,confirm=function() return true end}
theme = {getActive=function() return active end,setDeviceTheme=function(n) last=n end}
local function nodes(n,cls,out)
  out=out or {}; if type(n)~="table" then return out end
  if n.class==cls then out[#out+1]=n end
  for _,v in ipairs(n) do nodes(v,cls,out) end
  return out
end
local function hasTag(n,tag)
  if type(n)~="table" then return false end
  if n.tag==tag then return true end
  for _,v in ipairs(n) do if hasTag(v,tag) then return true end end
  return false
end
'''
post = r'''
assert(jonasKB.sentinel=="PixelSpace stays untouched")
local companion=registered["jonas.corgispace.companion"]
assert(companion and companion.dock=="rhs" and companion.command=="CorgiSpace: Companion")
assert(companion.content().class=="corgispace-panel corgispace-ui")
local settingsView=registered["jonas.corgispace.settings"]
assert(settingsView and settingsView.dock=="rhs" and settingsView.command=="CorgiSpace: Settings")
assert(settingsView.content().class=="corgispace-ui corgispace-settings")
assert(virtualRegistered["^corgispace:(home)$"].run()=="<!-- corgispace-home -->")
commands["CorgiSpace: Home"].run(); assert(last=="Library/Jonas/CorgiSpace/Home")
corgiSpace.openSettings(); assert(last=="jonas.corgispace.settings")
local launch=nodes(corgiSpace.launcher(),"corgispace-button")
assert(#launch==4)
launch[1].onclick(); assert(last=="Library/Jonas/CorgiSpace/Home")
launch[2].onclick(); assert(last=="Library/Jonas/CorgiSpace/Light")
launch[3].onclick(); assert(last=="Library/Jonas/CorgiSpace/Dark")
launch[4].onclick(); assert(last=="jonas.corgispace.settings")
local p=corgiSpace.preferences()
assert(p.name=="Corgi" and p.companion and p.daylight and not p.focus and p.motion=="gentle")
assert(corgiSpace.setPreference("companion",false))
assert(corgiSpace.preferences().companion==false)
assert(not hasTag(corgiSpace.scene(corgiSpace.preferences(),false),"details"))
assert(corgiSpace.setPreference("daylight",false))
assert(corgiSpace.preferences().daylight==false)
assert(not corgiSpace.isNight(corgiSpace.preferences(),23))
assert(corgiSpace.setPreference("daylight",true))
assert(corgiSpace.isNight(corgiSpace.preferences(),19))
assert(corgiSpace.isNight(corgiSpace.preferences(),5))
assert(not corgiSpace.isNight(corgiSpace.preferences(),6))
assert(not corgiSpace.setPreference("motion","invalid"))
assert(not corgiSpace.setPreference("name","  "))
assert(not corgiSpace.setPreference("name","a\nb"))
assert(not corgiSpace.setPreference("extra",true))
assert(corgiSpace.setPreference("name","  短腿  "))
assert(corgiSpace.preferences().name=="短腿")
assert(corgiSpace.setPreference("companion",true))
assert(hasTag(corgiSpace.scene(corgiSpace.preferences(),false),"details"))
assert(corgiSpace.setPreference("focus",true))
assert(corgiSpace.scene(corgiSpace.preferences(),true).class:find("motion%-off"))
assert(dispatched=="jonas.corgiSpace.preferences")
local controls=nodes(corgiSpace.settings().content(),"corgispace-button")
assert(#controls==9)
prompt="Max"; controls[1].onclick(); assert(corgiSpace.preferences().name=="Max")
picked={value="active"}; controls[2].onclick(); assert(corgiSpace.preferences().motion=="active")
controls[3].onclick(); assert(not corgiSpace.preferences().companion)
controls[6].onclick(); assert(last=="Library/Jonas/CorgiSpace/Light")
controls[7].onclick(); assert(last=="Library/Jonas/CorgiSpace/Dark")
controls[8].onclick(); assert(last==nil)
controls[9].onclick(); assert(corgiSpace.preferences().name=="Corgi" and corgiSpace.preferences().companion)
local dash=corgiSpace.dashboard().content()
assert(#nodes(dash,"corgispace-empty")==1) -- empty folder list
assert(#nodes(dash,"corgispace-folder")==0)
assert(#nodes(dash,"corgispace-note")==0)
local actions=nodes(dash,"corgispace-button")
assert(#actions==7)
actions[1].onclick(); assert(last=="Navigate: Tree")
prompt="Journal/test"; actions[2].onclick(); assert(last=="Journal/test")
actions[3].onclick(); assert(last:match("^Journal/%d%d%d%d%-%d%d%-%d%d$"))
actions[4].onclick(); assert(last=="Library/Jonas/CorgiSpace/Light")
active={scheme="light"}; actions[4].onclick(); assert(last=="Library/Jonas/CorgiSpace/Dark")
actions[5].onclick(); assert(last=="jonas.corgispace.companion")
actions[6].onclick(); assert(last=="jonas.corgispace.settings")
for i=1,12 do rows[i]={name="Folder"..i.."/Note"..i,lastModified="2026-12-15T01:00:00Z"} end
rows[13]={name="Folder1/Another"}
rows[14]={name="<script>literal & long note name</script>"}
dash=corgiSpace.dashboard().content()
assert(#nodes(dash,"corgispace-folder")==13)
assert(#nodes(dash,"corgispace-note")==10)

nodes(dash,"corgispace-note")[3].onclick(); assert(last=="Folder3/Note3")
assert(nodes(dash,"corgispace-stat")[1][2][1]=="14")
assert(nodes(dash,"corgispace-stat")[2][2][1]=="13") -- slash in literal name is a folder separator
rows={{name="Root note"}}
dash=corgiSpace.dashboard().content()
assert(#nodes(dash,"corgispace-folder")==0)
assert(nodes(dash,"corgispace-date")[1][1]=="")

-- Test optional AI against the actual dashboard and companion DOM.
do
  local previousSystem = system
  system = nil
  assert(corgiSpace.aiControls(true)==nil)
  local names = {"AI: Open Assistant", "AI: Open Assistant (Full Screen)", "AI: Select Text Model from Config", "AI: Select Agent", "AI: Execute AI Prompt from Custom Template", "AI: Search"}
  local registry = {}
  system = {listCommands=function() return registry end}
  assert(corgiSpace.aiControls(false)==nil)
  registry[names[1]] = {}
  assert(#corgiSpace.aiControls(false)==2)
  for _,name in ipairs(names) do registry[name]={} end
  local launch=nodes(corgiSpace.dashboard().content(),"corgispace-button ps-ai-open")
  assert(#launch==1)
  launch[1].onclick(); assert(last==names[1])
  local controls=nodes(corgiSpace.companion(),"ps-ai-button")
  assert(#controls==6)
  for i,control in ipairs(controls) do control.onclick(); assert(last==names[i]) end
  local entry=nodes(corgiSpace.aiControls(false),"ps-profile-entry")
  assert(#entry==1 and entry[1].tag=="details")
  local profile=registered["jonas.CorgiSpace.aiProfile"]
  assert(profile and profile.dock=="rhs" and profile.command=="CorgiSpace: AI Profile")
  local originalConfig=config
  local infoKey,instKey="ai.chat.userInformation","ai.chat.userInstructions"
  local values={[infoKey]="existing",[instKey]="previous",["ai.chat.enableTools"]=true}
  local writes=0
  config={get=function(k,d) return values[k] or d end,persist=function(k,v)
    assert(k==infoKey or k==instKey)
    writes=writes+1
    values[k]=v
  end}
  registry["AI: Refresh Config"]={}
  local invoke,refreshed=editor.invokeCommand,false
  editor.invokeCommand=function(n) refreshed=n=="AI: Refresh Config" end
  local form=profile.content()
  local info=nodes(form,"ps-profile-info")[1]
  local instructions=nodes(form,"ps-profile-instructions")[1]
  local actions=nodes(form,"ps-profile-action")
  local save=nodes(form,"ps-profile-save")[1]
  assert(info.value=="existing" and instructions.value=="previous")
  actions[1].onclick()
  assert(info.value=="I am a data analyst." and instructions.value:find("繁體中文") and writes==0)
  assert(instructions.value:find("指標定義") and instructions.value:find("因果關係"))
  actions[2].onclick()
  assert(info.value=="existing" and instructions.value=="previous")
  actions[1].onclick()
  save.onclick()
  assert(writes==2 and refreshed and values["ai.chat.enableTools"])
  assert(nodes(profile.content(),"ps-profile-instructions")[1].value==instructions.value)
  instructions.value='line one'..string.char(10)..'繁體中文 "quotes" ]]'
  save.onclick()
  assert(writes==3 and values[instKey]==instructions.value)
  info.value=""
  system.getMode=function() return "ro" end
  save.onclick(); assert(writes==3)
  system.getMode=nil
  save.onclick(); assert(writes==4 and values[infoKey]=="")
  values[instKey]="another edit"
  save.onclick(); assert(writes==4)
  editor.invokeCommand=invoke
  config=originalConfig
  registry[names[1]]=nil
  controls[1].onclick(); assert(last:find("silverbullet-ai",1,true))
  system.listCommands=function() error("not ready") end
  assert(corgiSpace.aiControls(true)==nil)
  system=previousSystem
end
-- Folder deletion regression: every write targets the in-memory mock only.
local function file(name,perm,modified)
  return {name=name,perm=perm or "rw",lastModified=modified or 1,size=20}
end
local inventory={file("Notes/a.md"),file("Notes/Sub/b.md"),file("Notes/Sub/photo.png"),file("Notes2/keep.md"),
  file("Library/Jonas/Theme.md"),file("Corgi/Home.md"),file("Private/locked.md","ro"),file("System/start.md")}
local choices=corgiSpace.folderDeleteChoices(inventory,"System/start")
local offered={}
for _,c in ipairs(choices) do offered[c.value]=c end
assert(offered.Notes and offered["Notes/Sub"] and offered.Notes2)
assert(not offered.Library and not offered.Corgi and not offered.Private and not offered.System)
local plan=corgiSpace.folderDeletePlan(inventory,"Notes","System/start")
assert(plan.notes==2 and #plan.files==3)
assert(not corgiSpace.folderDeletePlan(inventory,"Library","System/start"))
assert(not corgiSpace.folderDeletePlan(inventory,"Corgi","System/start"))
assert(not corgiSpace.folderDeletePlan(inventory,"Private","System/start"))
assert(not corgiSpace.folderDeletePlan(inventory,"System","System/start"))
assert(not corgiSpace.folderDeletePlan(inventory,"../Notes","System/start"))
assert(not corgiSpace.folderDeletePlan(inventory,"Notes/","System/start"))
assert(not corgiSpace.folderDeletePlan({file("Notes/.hidden")},"Notes","System/start"))
assert(not corgiSpace.folderDeletePlan({{name="Notes/unknown.md"}},"Notes","System/start"))
assert(not corgiSpace.folderDeletePlan({file("Notes/dup.md"),file("Notes/dup.md")},"Notes","System/start"))
local removed, reading, change, fail, mode, currentPage, confirmChoice={},0,false,false,"rw","corgispace:home",true
system={getMode=function() return mode end,getConfig=function(k,_) assert(k=="indexPage"); return "System/start" end}
space={
  listFiles=function()
    reading=reading+1
    local out={}
    for _,f in ipairs(inventory) do if not removed[f.name] then out[#out+1]=copy(f) end end
    if change and reading%2==0 then out[#out+1]=file("Notes/new.md") end
    return out
  end,
  deleteFile=function(name)
    assert(name:sub(1,6)=="Notes/")
    if fail and name=="Notes/Sub/photo.png" then error("simulated failure") end
    removed[name]=true
  end,
  fileExists=function(name) return not removed[name] end
}
installBinaryMock()
editor.getCurrentPage=function() return currentPage end
editor.confirm=function(_,opts) assert(opts.destructive); return confirmChoice end
picked={value="Notes"};prompt="wrong"
commands["CorgiSpace: Delete Folder"].run(); assert(next(removed)==nil)
prompt="Notes";confirmChoice=false
corgiSpace.deleteFolder(); assert(next(removed)==nil)
confirmChoice=true;mode="ro"
corgiSpace.deleteFolder(); assert(next(removed)==nil)
mode="rw";currentPage="Notes/a"
corgiSpace.deleteFolder(); assert(next(removed)==nil)
currentPage="corgispace:home";change=true;reading=0
corgiSpace.deleteFolder(); assert(next(removed)==nil)
change=false;fail=true;reading=0
corgiSpace.deleteFolder(); assert(removed["Notes/Sub/b.md"] and not removed["Notes/Sub/photo.png"] and not removed["Notes/a.md"])
removed={};fail=false;reading=0
corgiSpace.deleteFolder()
assert(removed["Notes/a.md"] and removed["Notes/Sub/b.md"] and removed["Notes/Sub/photo.png"])
assert(not removed["Notes2/keep.md"] and not removed["Library/Jonas/Theme.md"])
assert(dispatched=="jonas.corgiSpace.foldersChanged")

-- Verify old runtime without the optional view API degrades safely.
view=nil
nodes(dash,"corgispace-button")[5].onclick()
assert(last:find("API"))
corgiSpace.openSettings(); assert(last=="Library/Jonas/CorgiSpace/Settings")
virtualPage=nil
corgiSpace.openHome(); assert(last=="Library/Jonas/CorgiSpace/Home")
-- Render actual mocked Lua DOM, not hand-written dashboard markup.
local function escape(s)
 return tostring(s):gsub("&","&amp;"):gsub("<","&lt;"):gsub(">","&gt;"):gsub('"',"&quot;")
end
local function html(n)
 if type(n)=="string" then return escape(n) end
 if type(n)~="table" then return "" end
 local attrs=""
 for k,v in pairs(n) do
   if type(k)=="string" and k~="tag" and type(v)=="string" then attrs=attrs.." "..k..'="'..escape(v)..'"' end
 end
 local out="<"..n.tag..attrs..">"
 for _,v in ipairs(n) do out=out..html(v) end
 return out.."</"..n.tag..">"
end
for i=1,15 do rows[i]={name="Journal/Very_long_note_title_"..string.rep("long",12)..i,lastModified="2026-12-15T01:00:00Z"} end
local f=assert(io.open(FIXTURE,"w"))
f:write(html(corgiSpace.dashboardNode()),html(corgiSpace.companion()),html(corgiSpace.settingsNode()))
f:close()
'''
pre += '\nlocal function indexRows() return rows end\n' + (root/'tests/folder_dom.lua').read_text() + '\n' + (root/'tests/recycle_mock.lua').read_text() + '\n'
post += '\nlocal adapter=corgiSpace\n' + 'local prefix="corgispace"\n' + (root/'tests/folder_index.lua').read_text() + '\n' + (root/'tests/toolbar.lua').read_text() + '\n' + (root/'tests/managed_ai.lua').read_text() + '\n'
L = C.CDLL("liblua5.4.so.0")
L.luaL_newstate.restype = C.c_void_p
L.luaL_openlibs.argtypes=[C.c_void_p]
L.luaL_loadstring.argtypes=[C.c_void_p,C.c_char_p]; L.luaL_loadstring.restype=C.c_int
L.lua_pcallk.argtypes=[C.c_void_p,C.c_int,C.c_int,C.c_int,C.c_longlong,C.c_void_p]; L.lua_pcallk.restype=C.c_int
L.lua_tolstring.argtypes=[C.c_void_p,C.c_int,C.c_void_p]; L.lua_tolstring.restype=C.c_char_p
L.lua_close.argtypes=[C.c_void_p]
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/"fixture.html"
    s=L.luaL_newstate(); L.luaL_openlibs(s)
    code=f'FIXTURE="{path}"\n'+pre+lua+post
    status=L.luaL_loadstring(s,code.encode()) or L.lua_pcallk(s,0,0,0,0,None)
    if status:
        err=L.lua_tolstring(s,-1,None).decode()
        L.lua_close(s)
        raise RuntimeError(err)
    L.lua_close(s)
    fixture=path.read_text()
    assert "<details" in fixture and "<script>" not in fixture
    print("PASS: Lua 5.4, mocks of documented APIs, preference persistence, false values, callbacks, day/night, focus, empty/root notes, limits and fallback")
    if args.browser:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser,args=["--no-sandbox"])
            for mode in themes:
                for width in [360,390,768,1280]:
                    page=browser.new_page(viewport={"width":width,"height":950},reduced_motion="reduce")
                    page.set_content(f'<html data-sb-theme="Library/Jonas/CorgiSpace/{mode}"><style>{themes[mode]}\n{css}\nbody{{background:var(--root-background-color);margin:0;padding:12px}}</style><main>{fixture}</main></html>')
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    assert page.locator(".corgispace-dog").first.evaluate("(e)=>getComputedStyle(e).animationName")=="none"
                    page.locator(".corgispace-pet").first.click()
                    assert page.locator(".corgispace-pet-toggle").first.evaluate("(e)=>e.open")
                    page.close()
            browser.close()
        print("PASS: Chromium fixture, both themes, 4 widths, native pet interaction and reduced motion")
    else:
        print("SKIP: Chromium fixture (--browser required); no actual SilverBullet server tested")
