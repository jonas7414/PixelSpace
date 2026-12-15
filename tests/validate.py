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
lua=block(lib/'Dashboard.md','space-lua')
pre='''
local fixtures = {}
local result
local last
function query(q) assert(q:find("index.contentPages",1,true)); return fixtures end
dom = setmetatable({}, {__index = function(_, tag) return function(spec) spec.tag = tag; return spec end end})
widget={htmlBlock=function(n) return n end}
editor={open=function(p) last=p end,invokeCommand=function(p) last=p end,openCommandPalette=function() last="palette" end}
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
result=jonasKB.dashboard()
assert(#nodes(result,"jkb-empty")==2)
assert(#nodes(result,"jkb-action")==4)
assert(#nodes(result,"jkb-pixel-scene")==1)
assert(nodes(result,"jkb-pixel-scene")[1]["aria-hidden"]=="true")
assert(#nodes(result,"jkb-pixel-cat")==1)
nodes(result,"jkb-action")[1].onclick(); assert(last=="Navigate: Tree")
nodes(result,"jkb-action")[2].onclick(); assert(last=="palette")
nodes(result,"jkb-action")[3].onclick(); assert(last=="Theme: Toggle Light/Dark")
nodes(result,"jkb-action")[4].onclick(); assert(last=="Library/Jonas/KnowledgeBase/Dark")
for i=1,12 do fixtures[i]={name="F"..i.."/Note"..i,lastModified="2026-12-15T01:00:00Z"} end
fixtures[13]={name="F1/Second",lastModified="2026-12-14T01:00:00Z"}
fixtures[14]={name="Root note"}
result=jonasKB.dashboard()
assert(#nodes(result,"jkb-folder")==8)
assert(#nodes(result,"jkb-note ")==10)
assert(nodes(result,"jkb-stat-value")[1][1]=="14")
assert(nodes(result,"jkb-stat-value")[2][1]=="12")
nodes(result,"jkb-folder")[2].onclick(); assert(last=="F2/Note2")
nodes(result,"jkb-note ")[3].onclick(); assert(last=="F3/Note3")
assert(nodes(result,"jkb-folder")[1][2][1]=="2 篇筆記")
fixtures={{name="根目錄筆記"}}
result=jonasKB.dashboard()
assert(#nodes(result,"jkb-note ")==1)
assert(#nodes(result,"jkb-folder")==0)
assert(nodes(result,"jkb-date")[1][1]=="")
'''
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
print('PASS: Lua 5.4 syntax, mock DOM callbacks, empty state, folder counts, limits, root note, missing date')
css=block(lib/'Dashboard.md','space-style')
def fixture():
 return """<div class="jkb-dashboard"><div class="jkb-hero"><div class="jkb-pixel-scene" aria-hidden="true"><span class="jkb-pixel-monitor"></span><span class="jkb-pixel-plant"></span><span class="jkb-pixel-cat"></span><span class="jkb-pixel-spark"></span></div><h1>PixelSpace</h1><div class="jkb-subtitle">技術筆記與專案知識</div><div class="jkb-actions"><button class="jkb-action">資料夾</button><button class="jkb-action">指令搜尋</button><button class="jkb-action">切換深淺色</button><button class="jkb-action">套用 PixelSpace Dark</button></div></div><div class="jkb-stats"><div class="jkb-stat"><div class="jkb-muted">筆記</div><div class="jkb-stat-value">42</div></div><div class="jkb-stat"><div class="jkb-muted">頂層資料夾</div><div class="jkb-stat-value">5</div></div></div><h2>資料夾</h2><div class="jkb-muted jkb-section-caption">依最新修改排序；點選可開啟該資料夾最近更新的筆記。</div><div class="jkb-grid">"""+''.join(f'<button class="jkb-folder"><span class="jkb-folder-title">{n}</span><span class="jkb-muted">8 篇筆記</span><span class="jkb-folder-hint">開啟最近更新</span></button>' for n in ['Embedded Linux','Yocto','SBOM','Kernel Driver','Projects'])+'</div><h2>最近更新</h2><div class="jkb-list">'+''.join(f'<button class="jkb-note"><span class="jkb-note-text"><span class="jkb-note-title">{n}</span><span class="jkb-muted">Embedded Linux</span></span><span class="jkb-date">2026-12-15</span></button>' for n in ['Device Tree','Kernel Configuration','A_very_long_page_name_that_must_wrap_on_a_mobile_screen_0123456789','Docker deployment'])+'</div></div>'
for mode in ['Dark','Light']:
 theme=block(lib/f'{mode}.md','space-style')
 for stylesheet in (theme,css):
  assert stylesheet.count('{')==stylesheet.count('}')
  assert 'http://' not in stylesheet and 'https://' not in stylesheet
assert 'prefers-reduced-motion' in css and 'max-width: 600px' in css
assert 'prefers-reduced-motion: reduce' in css and 'jkb-idle' in css and 'jkb-twinkle' in css
assert (root/'examples/Home.md').read_text().strip().endswith('${jonasKB.dashboard()}')
assert (lib/'Home.md').read_text().strip().endswith('${jonasKB.dashboard()}')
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
