from pathlib import Path
import re, yaml, ctypes as C
import os, shutil, argparse
parser=argparse.ArgumentParser()
parser.add_argument("--browser", help="Path to a working Chromium binary")
args=parser.parse_args()
package=Path(__file__).resolve().parents[1]
root=package
lib=root/'Library/Jonas/KnowledgeBase'
def front(p):
 return yaml.safe_load(p.read_text().split('---',2)[1])
manifest=front(root/'Library/Jonas/KnowledgeBase.md')
assert all((root/'Library/Jonas'/f).is_file() for f in manifest['files'])
for n, other in [('Dark','Light'),('Light','Dark')]:
 p=lib/f'{n}.md'; f=front(p)
 assert f['scheme']==n.lower() and f['tags']=='meta/theme'
 assert f['counterpart']==f'[[Library/Jonas/KnowledgeBase/{other}]]'
print('PASS: manifest, YAML frontmatter, reciprocal counterpart, all paths')
def block(p,kind):
 return re.search(r'```'+kind+r'\n(.*?)\n```',p.read_text(),re.S).group(1)
lua='\n'.join(block(lib/f'{name}.md','space-lua') for name in ['Workspace','AI','FolderActions','Westie','Dashboard'])
pre='''
local fixtures = {}
local result
local last, saved, dispatched, prompt, picked
local registered, commands = {}, {}
corgiSpace = {sentinel="untouched"}
local function copy(t)
 local o={}; for k,v in pairs(t) do o[k]=v end; return o
end
local widthSetting
clientStore={get=function(k) if k:find(".workspace.v1.",1,true) then return {} end; if k=="jonas.PixelSpace.pageWidth.v1" then return widthSetting end; assert(k=="jonas.PixelSpace.westie.motion.v1"); return saved end,
 set=function(k,v) if k=="jonas.PixelSpace.pageWidth.v1" then widthSetting=v; return end; assert(k=="jonas.PixelSpace.westie.motion.v1"); saved=v end}
event={dispatch=function(k,_) dispatched=k end}
view={define=function(v) registered[v.name]=v end,open=function(n) last=n end}
command={define=function(v) commands[v.name]=v end}
function query(q) assert(q:find("index.contentPages",1,true)); return fixtures end
dom = setmetatable({}, {__index = function(_, tag) return function(spec) spec.tag = tag; return spec end end})
widget={new=function(n) return n end}
editor={navigate=function(p) last=p end,open=function(p) last=p end,invokeCommand=function(p) last=p end,openCommandPalette=function() last="palette" end, prompt=function() return prompt end, filterBox=function() return picked end, flashNotification=function(n) last=n end}
theme={setDeviceTheme=function(p) last=p end}
local function find(node, cls, out)
 if type(node) ~= "table" then return end
 if node.class == cls then table.insert(out,node) end
 for _, child in ipairs(node) do find(child,cls,out) end
end
'''
post='''
local function nodes(node, cls)
 local out = {}; find(node, cls, out); return out
end
local home = registered["jonas.pixelspace.dashboard"]
assert(home.dock=="page-top" and home.frame=="minimal" and home.defaultOpen)
commands["PixelSpace: Home"].run()
assert(last=="Library/Jonas/KnowledgeBase/Home")
local current, body = last, "<!-- pixelspace-home -->"
editor.getCurrentPage=function() return current end
editor.getText=function() return body end
assert(home.content().class=="jkb-dashboard")
assert(home.refreshOn[1]=="jonas.pixelSpace.foldersChanged" and home.refreshOn[2]=="jonas.pixelSpace.westieChanged")
current="Corgi/Home"; assert(home.content()==nil)
current="Notes/A"; assert(home.content()==nil)
current="Jonas/Home"; assert(home.content().class=="jkb-dashboard")
body="My own home"; assert(home.content()==nil)
body="${jonasKB.dashboard()}"; assert(home.content()==nil)
current=last; assert(home.content()==nil)
body=""; assert(home.content().class=="jkb-dashboard")
result=jonasKB.dashboard().content()
assert(#nodes(result,"jkb-empty")==2)
assert(#nodes(result,"jkb-action")==5)
assert(#nodes(result,"jkb-pixel-scene")==1)
assert(nodes(result,"jkb-pixel-scene")[1]["aria-hidden"]=="true")
assert(#nodes(result,"jkb-pixel-cat")==1)
nodes(result,"jkb-action")[1].onclick(); assert(last=="Navigate: Tree")
nodes(result,"jkb-action")[2].onclick(); assert(last=="palette")
nodes(result,"jkb-action")[3].onclick(); assert(last=="Theme: Toggle Light/Dark")
assert(nodes(result,"jkb-action")[4][1]=="刪除筆記或資料夾")
assert(corgiSpace.sentinel=="untouched")
assert(#nodes(result,"jkb-westie-sprite")==1)
assert(jonasKB.dashboard().refreshOn[1]=="jonas.pixelSpace.foldersChanged")
assert(jonasKB.dashboard().refreshOn[2]=="jonas.pixelSpace.westieChanged")
nodes(result,"jkb-action")[5].onclick(); assert(last=="jonas.pixelspace.westie")
local panel=registered["jonas.pixelspace.westie"]
assert(panel.dock=="rhs" and panel.command=="PixelSpace: Westie")
assert(jonasKB.westieMotion())
nodes(panel.content(),"jkb-westie-control")[1].onclick()
assert(not jonasKB.westieMotion() and dispatched=="jonas.pixelSpace.westieChanged")
assert(jonasKB.westieNode(false).class:find("jkb%-westie%-still"))
assert(not jonasKB.setWestieMotion("invalid"))
nodes(panel.content(),"jkb-westie-control")[1].onclick()
assert(jonasKB.westieMotion())
for i=1,12 do fixtures[i]={name="F"..i.."/Note"..i,lastModified="2026-12-15T01:00:00Z"} end
fixtures[13]={name="F1/Second",lastModified="2026-12-14T01:00:00Z"}
fixtures[14]={name="Root note"}
result=jonasKB.dashboard().content()
assert(#nodes(result,"jkb-folder")==12)
assert(#nodes(result,"jkb-note ")==10)
assert(nodes(result,"jkb-stat-value")[1][1]=="14")
assert(nodes(result,"jkb-stat-value")[2][1]=="12")

nodes(result,"jkb-note ")[3].onclick(); assert(last=="F3/Note3")
assert(nodes(result,"jkb-folder")[1][2][1]=="2 個檔案")
fixtures={{name="根目錄筆記"}}
result=jonasKB.dashboard().content()
assert(#nodes(result,"jkb-note ")==1)
assert(#nodes(result,"jkb-folder")==0)
assert(nodes(result,"jkb-date")[1][1]=="")
-- Test optional AI against the actual dashboard and companion DOM.
do
  local previousSystem = system
  system = nil
  assert(jonasKB.aiControls(true)==nil)
  local names = {"AI: Open Assistant", "AI: Open Assistant (Full Screen)", "AI: Select Text Model from Config", "AI: Select Agent", "AI: Execute AI Prompt from Custom Template", "AI: Search"}
  local registry = {}
  system = {listCommands=function() return registry end}
  assert(jonasKB.aiControls(false)==nil)
  registry[names[1]] = {}
  assert(#jonasKB.aiControls(false)==2)
  for _,name in ipairs(names) do registry[name]={} end
  local launch=nodes(jonasKB.dashboard().content(),"jkb-action ps-ai-open")
  assert(#launch==1)
  launch[1].onclick(); assert(last==names[1])
  local controls=nodes(jonasKB.westiePanel(),"ps-ai-button")
  assert(#controls==6)
  for i,control in ipairs(controls) do control.onclick(); assert(last==names[i]) end
  local entry=nodes(jonasKB.aiControls(false),"ps-profile-entry")
  assert(#entry==1 and entry[1].tag=="details")
  local profile=registered["jonas.PixelSpace.aiProfile"]
  assert(profile and profile.dock=="rhs" and profile.command=="PixelSpace: AI Profile")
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
  assert(info.value=="I am an Embedded Linux and BSP engineer." and instructions.value:find("繁體中文") and writes==0)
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
  assert(jonasKB.aiControls(true)==nil)
  system=previousSystem
end
-- Folder deletion regression: every write targets the in-memory mock only.
local function file(name,perm,modified)
  return {name=name,perm=perm or "rw",lastModified=modified or 1,size=20}
end
local inventory={file("Notes/a.md"),file("Notes/Sub/b.md"),file("Notes/Sub/photo.png"),file("Notes2/keep.md"),
  file("Library/Jonas/Theme.md"),file("Corgi/Home.md"),file("Jonas/Home.md"),file("Private/locked.md","ro"),file("System/start.md")}
local choices=jonasKB.folderDeleteChoices(inventory,"System/start")
local offered={}
for _,c in ipairs(choices) do offered[c.value]=c end
assert(offered.Notes and offered["Notes/Sub"] and offered.Notes2)
assert(not offered.Library and not offered.Corgi and not offered.Jonas and not offered.Private and not offered.System)
local plan=jonasKB.folderDeletePlan(inventory,"Notes","System/start")
assert(plan.notes==2 and #plan.files==3)
assert(not jonasKB.folderDeletePlan(inventory,"Library","System/start"))
assert(not jonasKB.folderDeletePlan(inventory,"Corgi","System/start"))
assert(not jonasKB.folderDeletePlan(inventory,"Private","System/start"))
assert(not jonasKB.folderDeletePlan(inventory,"System","System/start"))
assert(not jonasKB.folderDeletePlan(inventory,"../Notes","System/start"))
assert(not jonasKB.folderDeletePlan(inventory,"Notes/","System/start"))
assert(not jonasKB.folderDeletePlan({file("Notes/.hidden")},"Notes","System/start"))
assert(not jonasKB.folderDeletePlan({{name="Notes/unknown.md"}},"Notes","System/start"))
assert(not jonasKB.folderDeletePlan({file("Notes/dup.md"),file("Notes/dup.md")},"Notes","System/start"))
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
nodes(result,"jkb-action")[4].onclick(); assert(next(removed)==nil)
commands["PixelSpace: Delete Folder"].run(); assert(next(removed)==nil)
prompt="Notes";confirmChoice=false
jonasKB.deleteFolder(); assert(next(removed)==nil)
confirmChoice=true;mode="ro"
jonasKB.deleteFolder(); assert(next(removed)==nil)
mode="rw";currentPage="Notes/a"
jonasKB.deleteFolder(); assert(next(removed)==nil)
currentPage="corgispace:home";change=true;reading=0
jonasKB.deleteFolder(); assert(next(removed)==nil)
change=false;fail=true;reading=0
jonasKB.deleteFolder(); assert(removed["Notes/Sub/b.md"] and not removed["Notes/Sub/photo.png"] and not removed["Notes/a.md"])
removed={};fail=false;reading=0
jonasKB.deleteFolder()
assert(removed["Notes/a.md"] and removed["Notes/Sub/b.md"] and removed["Notes/Sub/photo.png"])
assert(not removed["Notes2/keep.md"] and not removed["Library/Jonas/Theme.md"])
assert(dispatched=="jonas.pixelSpace.foldersChanged")

'''
pre += '\nlocal function indexRows() return fixtures end\n' + (root/'tests/folder_dom.lua').read_text() + '\n' + (root/'tests/recycle_mock.lua').read_text() + '\n'
post += '\nlocal adapter=jonasKB\n' + 'local prefix="jkb"\n' + (root/'tests/folder_index.lua').read_text() + '\n' + (root/'tests/toolbar.lua').read_text() + '\n' + (root/'tests/managed_ai.lua').read_text() + '\n'
L=C.CDLL('liblua5.4.so.0')
L.luaL_newstate.restype=C.c_void_p
L.luaL_openlibs.argtypes=[C.c_void_p]
L.luaL_loadstring.argtypes=[C.c_void_p,C.c_char_p]; L.luaL_loadstring.restype=C.c_int
L.lua_pcallk.argtypes=[C.c_void_p,C.c_int,C.c_int,C.c_int,C.c_longlong,C.c_void_p]; L.lua_pcallk.restype=C.c_int
L.lua_tolstring.argtypes=[C.c_void_p,C.c_int,C.c_void_p]; L.lua_tolstring.restype=C.c_char_p
L.lua_close.argtypes=[C.c_void_p]
s=L.luaL_newstate(); L.luaL_openlibs(s)
status=L.luaL_loadstring(s,(pre+lua+post).encode()) or L.lua_pcallk(s,0,0,0,0,None)
if status: raise RuntimeError(L.lua_tolstring(s,-1,None).decode())
L.lua_close(s)
print('PASS: Lua 5.4 syntax, dashboard callbacks, Westie sidebar and device settings, deletion safety and recursive mock deletion')
css=block(lib/'Dashboard.md','space-style')+'\n'+block(lib/'Westie.md','space-style')
assert all(f'--jkb-westie-{pose}:' in css for pose in ('idle','blink','step','sleep'))
assert 'jkb-westie-hop' in css and 'jkb-westie-still' in css
def fixture():
 return """<div class="jkb-dashboard"><div class="jkb-hero"><div class="jkb-pixel-scene" aria-hidden="true"><span class="jkb-pixel-monitor"></span><span class="jkb-pixel-plant"></span><span class="jkb-pixel-cat"></span><span class="jkb-pixel-spark"></span></div><h1>PixelSpace</h1><div class="jkb-subtitle">技術筆記與專案知識</div><div class="jkb-actions"><button class="jkb-action">資料夾</button><button class="jkb-action">指令搜尋</button><button class="jkb-action">切換深淺色</button><button class="jkb-action">刪除筆記或資料夾</button><button class="jkb-action">功能欄</button></div></div><div class="jkb-summary-row"><div class="jkb-stats"><div class="jkb-stat"><div class="jkb-muted">筆記</div><div class="jkb-stat-value">42</div></div><div class="jkb-stat"><div class="jkb-muted">頂層資料夾</div><div class="jkb-stat-value">5</div></div></div><div class="jkb-westie-scene"><span class="jkb-westie-rug"></span><span class="jkb-westie-ball"></span><details class="jkb-westie-pet"><summary><span class="jkb-westie-sprite"></span></summary><span class="jkb-westie-spark"></span></details></div></div><h2>資料夾</h2><div class="jkb-muted jkb-section-caption">依最新修改排序；點選可開啟該資料夾最近更新的筆記。</div><div class="jkb-grid">"""+''.join(f'<button class="jkb-folder"><span class="jkb-folder-title">{n}</span><span class="jkb-muted">8 篇筆記</span><span class="jkb-folder-hint">開啟最近更新</span></button>' for n in ['Embedded Linux','Yocto','SBOM','Kernel Driver','Projects'])+'</div><h2>最近更新</h2><div class="jkb-list">'+''.join(f'<button class="jkb-note"><span class="jkb-note-text"><span class="jkb-note-title">{n}</span><span class="jkb-muted">Embedded Linux</span></span><span class="jkb-date">2026-12-15</span></button>' for n in ['Device Tree','Kernel Configuration','A_very_long_page_name_that_must_wrap_on_a_mobile_screen_0123456789','Docker deployment'])+'</div></div>'
for mode in ['Dark','Light']:
 theme=block(lib/f'{mode}.md','space-style')
 for stylesheet in (theme,css):
  assert stylesheet.count('{')==stylesheet.count('}')
  assert 'http://' not in stylesheet and 'https://' not in stylesheet
assert 'prefers-reduced-motion' in css and 'max-width: 600px' in css
assert 'prefers-reduced-motion: reduce' in css and 'jkb-idle' in css and 'jkb-twinkle' in css
assert (root/'examples/Home.md').read_text().strip().endswith('<!-- pixelspace-home -->')
assert (lib/'Home.md').read_text().strip().endswith('<!-- pixelspace-home -->')
print('PASS: CSS structural checks, local-only styles, mobile/reduced-motion rules, dashboard reference')
if args.browser:
 from playwright.sync_api import sync_playwright
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
  for mode in ['Dark','Light']:
   theme=block(lib/f'{mode}.md','space-style')
   for w in [360,390,768,1280]:
    page=browser.new_page(viewport={'width':w,'height':950},reduced_motion='reduce')
    page.set_content(f'<meta charset="utf-8"><style>{theme}\n{css}\nbody{{background:var(--root-background-color);margin:0;padding:16px}} main{{max-width:960px;margin:auto;}}</style><main>{fixture()}</main>')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(mode,w)
    assert page.locator('.jkb-dashboard').evaluate('(el) => el.scrollWidth <= el.clientWidth + 1'),(mode,w)
    assert page.locator('.jkb-action').first.evaluate('(el) => getComputedStyle(el).transitionDuration')=='0s'
    assert page.evaluate('Array.from(document.styleSheets[0].cssRules).length')>25
    page.close()
  browser.close()
 print('PASS: Chromium mock layout, both themes, 360/390/768/1280px, reduced motion, no horizontal overflow')
