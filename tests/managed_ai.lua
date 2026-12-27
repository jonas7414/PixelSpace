view={open=function(name) assert(name:find("aiProfile",1,true)) end,define=function() end}
local root="Library/justyns/AI"
local docs={}
local function page(code)
  return "# 設定\n\n```space-lua\n"..code.."\n```\n"
end
docs[root.."Settings"]=page([==[
-- baseUrl="comment"
config.set("ai.providers", {openrouter={
  apiKey="fixture-sensitive",baseUrl="http://127.0.0.1:18847/api/v1",
  useProxy=true,fetchModels=false
}})
config.set("ai.defaultTextModel", "openrouter:openai/old")
]==])
docs[root.."Models"]=page([==[
config.set("ai.providers.openrouter.preferredModels", {
  "openai/old",
  "google/new",
  "openai/third", "google/fourth", "anthropic/fifth",
})
config.set("ai.defaultEmbeddingModel","openrouter:openai/text-embedding-3-small")
config.set("ai.indexEmbeddings",true)
]==])
docs[root.."Instructions"]=page([==[
local rules = [[原有規則]]
config.set("ai.chat.userInstructions",rules)
]==])
local originalSettings=docs[root.."Settings"]
local writes,last,confirmed=0,"",false
-- Model SB 3.0.1: successful assert has no return value. Keep the
-- harness's own assertions and fixture reads on stock Lua.
local check=assert
local tracking,dependencies,pending=false,{},nil
local function track(path)
  if tracking then dependencies[path]=true end
end
js={window={requestAnimationFrame=function(callback)
  check(not pending)
  pending=callback
end}}
local function mount()
  dependencies={}
  tracking=true
  local shell=adapter.aiProfile()
  tracking=false
  if pending then
    local callback=pending
    pending=nil
    shell.replaceChildren=function(child) shell[1]=child end
    callback()
  end
  return shell
end
space={
 fileExists=function(path) track(path); return docs[path:sub(1,-4)]~=nil end,
 readPage=function(path) track(path..".md"); return check(docs[path]) end,
 writePage=function(path,value) check(docs[path]); writes=writes+1; docs[path]=value end
}
system={listCommands=function() return {["AI: Open Assistant"]={},["AI: Refresh Config"]={},["System: Reload"]={}} end}
editor={invokeCommand=function(s) last=s end,flashNotification=function(s) last=s end,confirm=function() return confirmed end}
config={get=function(_,d) return d end}
local function get(node,k)
  if type(node)=="string" then assert(not node:find("fixture-sensitive",1,true)) end
  if type(node)~="table" then return end
  if node.value then assert(not node.value:find("fixture-sensitive",1,true)) end
  if node.class==k or (node.tag=="button" and node[1]==k) then return node end
  for _,child in ipairs(node) do local v=get(child,k); if v then return v end end
end
assert(not get(adapter.aiControls(true),"AI 設定"))
do
  local name="AI: Open Assistant"
  local list=system.listCommands
  local copies,lookups,loaded=0,0,false
  system.listCommands=function()
    copies=copies+1
    if loaded then return list() end
    return {}
  end
  local hook={buildAllCommands=function()
    lookups=lookups+1
    local present=loaded
    return {has=function(key) assert(key==name); return present end}
  end}
  js.window.client={clientSystem={commandHook=hook}}
  assert(adapter.aiControls(true)==nil and copies==0)
  loaded=true
  local button=adapter.aiControls(true)
  assert(button and button.title==name and copies==0 and lookups==2)
  loaded=false
  button.onclick()
  assert(last:find("尚未載入功能",1,true),"removed command must not run")
  assert(adapter.aiControls(true)==nil and lookups==3)
  loaded=true
  button.onclick()
  assert(last==name)
  copies=0
  hook.buildAllCommands=function() return {} end
  assert(adapter.aiControls(true) and copies==1,"missing has must use public API")
  hook.buildAllCommands=function() error("hook unavailable") end
  assert(adapter.aiControls(true) and copies==2,"hook errors must use public API")
  system.listCommands=function() error("not ready") end
  assert(adapter.aiControls(true)==nil)
  js.window.client=nil
  system.listCommands=list
  print("PASS: compact AI live command lookup, click recheck and fallback")
end
_G.assert=function(value,message) check(value,message) end
local assert=check
local inline=get(adapter.aiControls(false),"ps-profile-entry")
local attached
inline[2].replaceChildren=function(child) attached=child end
inline.open=true
inline.ontoggle({target=inline})
assert(attached and pending and attached.class=="ps-profile-host sb-nav-native")
local callback=pending
pending=nil
attached.replaceChildren=function(child) attached[1]=child end
callback()
local form=attached
get(form,"walk-all")
local function field(name) return assert(get(form,"ps-field-"..name),name) end
local function click(label) assert(get(form,label),label).onclick() end
assert(#field("default")==5,"expected five model options")
assert(not next(dependencies),"file dependency would remount this panel on save")
local draft=field("rules")
draft.value="未儲存草稿"
inline.open=false
inline.ontoggle({target=inline})
inline.open=true
inline.ontoggle({target=inline})
assert(form==attached and not pending)
local section=form[1][4]
assert(section.class=="ps-section" and get(section,"ps-field-rules")==draft)
section.open=true
local function unchanged()
  assert(not next(dependencies) and not pending)
  assert(section.open and section==form[1][4])
  assert(field("rules")==draft and draft.value=="未儲存草稿")
end
assert(field("default").value=="openrouter:openai/old")
field("default").value="openrouter:google/new"
click("儲存連線")
assert(writes==1,last)
unchanged()
assert(docs[root.."Settings"]==originalSettings:gsub("openrouter:openai/old","openrouter:google/new"))
assert(docs[root.."Settings"]:find('apiKey="fixture-sensitive"',1,true))
assert(docs[root.."Settings"]:find('openrouter:google/new',1,true))
field("url").value="https://example.com/"
click("儲存連線"); assert(writes==1)
field("models").value="openai/old"
click("儲存模型"); assert(writes==1)
field("models").value="google/new\nopenai/next"
field("index").value="false"
click("儲存模型"); assert(writes==2,last)
unchanged()
field("index").value="true"
click("儲存模型"); assert(writes==2)
confirmed=true
click("儲存模型"); assert(writes==3)
field("info").value="測試"
local content="new ]] ]=] rules\n用繁體中文"
field("rules").value=content
click("儲存指令"); assert(writes==4,last)
assert(docs[root.."Instructions"]:find('config.set("ai.chat.userInstructions",rules)',1,true))
form=mount()
assert(field("rules").value==content and field("info").value=="測試")
assert(field("models").value=="google/new\nopenai/next")
field("rules").value="bad\n```space-lua"
click("儲存指令"); assert(writes==4)
docs[root.."Instructions"]=docs[root.."Instructions"].."\nother"
field("rules").value="conflicting"
click("儲存指令"); assert(writes==4)
system.getMode=function() return "ro" end
field("index").value="false"
click("儲存模型"); assert(writes==4)
docs[root.."Instructions"]=page("local rules=loadElsewhere()")
assert(not get(mount(),"儲存指令"))
docs[root.."Settings"]=page('local baseUrl=getUrl()')
docs[root.."Models"]=page('local preferredModels={badVariable}')
local invalid=mount()
assert(not get(invalid,"儲存模型") and not get(invalid,"儲存連線"))
assert(writes==4)
-- A separate space opens a fresh form; no prior draft or credential is reused.
docs={[root.."Settings"]=originalSettings:gsub("fixture%-sensitive","other-fake"),
  [root.."Instructions"]=page("local rules=[[獨立設定]]"),
  [root.."Models"]=page('local preferredModels={"openai/old"};local defaultEmbeddingModel="openrouter:openai/other";local indexEmbeddings=false')}
local other=mount()
assert(get(other,"ps-field-rules").value=="獨立設定")
assert(get(other,"ps-field-default").value=="openrouter:openai/old")
assert(not other[1][4].open)
assert(not next(dependencies))
click("重新載入"); assert(last=="System: Reload")
click("刷新 AI"); assert(last=="AI: Refresh Config")

_G.assert=check
print("PASS: SB assert semantics, five models, untracked reads, drafts, sequential saves, stale/invalid data and credential checks")
