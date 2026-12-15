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
})
config.set("ai.defaultEmbeddingModel","openrouter:openai/text-embedding-3-small")
config.set("ai.indexEmbeddings",true)
]==])
docs[root.."Instructions"]=page([==[
local rules = [[原有規則]]
config.set("ai.chat.userInstructions",rules)
]==])
local writes,last,confirmed=0,"",false
space={
 fileExists=function(path) return docs[path:sub(1,-4)]~=nil end,
 readPage=function(path) return assert(docs[path]) end,
 writePage=function(path,value) assert(docs[path]); writes=writes+1; docs[path]=value end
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
get(adapter.aiControls(true),"AI 設定").onclick()
local form=adapter.aiProfile()
get(form,"walk-all")
local function field(name) return assert(get(form,"ps-field-"..name),name) end
local function click(label) assert(get(form,label),label).onclick() end
assert(field("default").value=="openrouter:openai/old")
field("default").value="openrouter:google/new"
click("儲存連線")
assert(writes==1,last)
assert(docs[root.."Settings"]:find('apiKey="fixture-sensitive"',1,true))
assert(docs[root.."Settings"]:find('openrouter:google/new',1,true))
field("url").value="https://example.com/"
click("儲存連線"); assert(writes==1)
field("models").value="openai/old"
click("儲存模型"); assert(writes==1)
field("models").value="google/new\nopenai/next"
field("index").value="false"
click("儲存模型"); assert(writes==2,last)
field("index").value="true"
click("儲存模型"); assert(writes==2)
confirmed=true
click("儲存模型"); assert(writes==3)
field("info").value="測試"
local content="new ]] ]=] rules\n用繁體中文"
field("rules").value=content
click("儲存指令"); assert(writes==4,last)
assert(docs[root.."Instructions"]:find('config.set("ai.chat.userInstructions",rules)',1,true))
form=adapter.aiProfile()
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
assert(not get(adapter.aiProfile(),"儲存指令"))
click("重新載入"); assert(last=="System: Reload")
click("刷新 AI"); assert(last=="AI: Refresh Config")
