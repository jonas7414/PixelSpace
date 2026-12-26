"""Run actual Space Lua blocks against a local, in-memory editor and DOM."""
import ctypes as C
import hashlib
from pathlib import Path
import re
import yaml

root=Path(__file__).resolve().parents[1]
tests=root/'tests'
lib=root/'Library/Jonas'
L=C.CDLL("liblua5.4.so.0")
L.luaL_newstate.restype=C.c_void_p
L.luaL_openlibs.argtypes=[C.c_void_p]
L.luaL_loadstring.argtypes=[C.c_void_p,C.c_char_p]
L.lua_pcallk.argtypes=[C.c_void_p,C.c_int,C.c_int,C.c_int,C.c_longlong,C.c_void_p]
L.lua_tolstring.argtypes=[C.c_void_p,C.c_int,C.c_void_p]
L.lua_tolstring.restype=C.c_char_p
L.lua_close.argtypes=[C.c_void_p]
for name,api,owner in [('KnowledgeBase','jonasKB','pixelspace'),('CorgiSpace','corgiSpace','corgispace')]:
    manifest=yaml.safe_load((lib/(name+'.md')).read_text().split('---',2)[1])
    assert name+'/Editor.md' in manifest['files']
    asset='pele-1.13.0.js'
    assert name+'/'+asset in manifest['files']
    assert hashlib.sha256((lib/name/asset).read_bytes()).hexdigest()=='a5157aee9e6db970c53181f26010a5d5fa3334c95e875634ac6593443ac4e3ef'
    src=(lib/name/'Editor.md').read_text()
    # ESM uses the full URL as its cache key. Reading, editing and sharing
    # must reference the same module, including its query string.
    workspace=(lib/name/'Workspace.md').read_text()
    version=re.search(r'app.version="([0-9.]+)"',workspace)[1]
    for text in [src,workspace]:
        assert set(re.findall(r'export[.]js([^"]*)"',text))=={'?v='+version}

    lua=re.search(r'```space-lua\n(.*?)\n```',src,re.S)[1]
    css=re.search(r'```space-style\n(.*?)\n```',src,re.S)[1]
    assert css.count('{')==css.count('}') and 'overflow-x:auto' in css
    fixture=(tests/'editor.lua').read_text()
    code='\n'.join([f'local themeName="Library/Jonas/{name}"',f'local ownerName="{owner}"',
         (tests/'editor_dom.lua').read_text(),'do',lua,'end',f'local app={api}',fixture])
    code+="\nlocal slash={}\nslashCommand={define=function(v) slash[v.name]=v.run end}\n"
    code+="""
local views={}
view={define=function(v) assert(not views[v.name]); views[v.name]=v end}
command={define=function() end}
widget={new=function(v) return v end}
"""
    pet="Westie" if name=="KnowledgeBase" else "Companion"
    for page in ("FolderActions","Workspace","Core",pet,"Dashboard"):
        assert name+'/'+page+'.md' in manifest['files']
        block=(lib/name/(page+'.md')).read_text()
        if page=="Core":
            style=re.search(r'```space-style\n(.*?)\n```',block,re.S)[1]
            assert style.count('{')==style.count('}') and 'url(' not in style
            assert block.count('```')==4
        code+='\ndo\n'+re.search(r'```space-lua\n(.*?)\n```',block,re.S)[1]+'\nend\n'
    code+='\n'+(tests/'recycle_mock.lua').read_text()+'\n'+(tests/'workspace.lua').read_text()
    code+='\n'+(tests/'core.lua').read_text()
    code+='\n'+(tests/'home.lua').read_text()
    state=L.luaL_newstate()
    L.luaL_openlibs(state)
    try:
        if L.luaL_loadstring(state,code.encode()) or L.lua_pcallk(state,0,0,0,0,None):
            msg=L.lua_tolstring(state,-1,None).decode()
            match=re.search(r":(\d+):",msg)
            if not match:
                raise RuntimeError(msg)
            line=int(match[1])
            raise RuntimeError(msg+'\n'+code.splitlines()[line-1])
    finally:
        L.lua_close(state)
