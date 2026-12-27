---
description: Optional silverbullet-ai controls and chat styles for PixelSpace.
pageDecoration:
  hide: true
---

# PixelSpace AI

```space-lua
jonasKB = jonasKB or {}
local tr=jonasKB.tr or function(zh) return zh end

-- Keep Gateway credentials out of the UI and notifications.
local openAI = "AI: Open Assistant"
local actions = {
  {tr("AI 助理","AI assistant"), openAI},
  {tr("全螢幕","Full screen"), "AI: Open Assistant (Full Screen)"},
  {tr("模型","Model"), "AI: Select Text Model from Config"},
  {"Agent", "AI: Select Agent"},
  {tr("提示範本","Prompt templates"), "AI: Execute AI Prompt from Custom Template"},
  {tr("AI 搜尋","AI search"), "AI: Search"}
}

local function canInvoke()
  return system and system.listCommands and editor and editor.invokeCommand
end

local function available()
  if not canInvoke() then return {} end
  local ok, commands = pcall(system.listCommands)
  if ok and type(commands) == "table" then return commands end
  return {}
end

-- The home button only needs a boolean. Read the live registry on each
-- render and keep the public API check in the click handler.
local function hasAssistant()
  if not canInvoke() then return false end
  local ok, found = pcall(function()
    local client = js and js.window and js.window.client
    local sys = client and client.clientSystem
    local hook = sys and sys.commandHook
    if hook and hook.buildAllCommands then
      local commands = hook.buildAllCommands()
      if commands and commands.has then return commands.has(openAI) end
    end
  end)
  if ok and type(found) == "boolean" then return found end
  return available()[openAI]
end

local function control(item, css)
  local name = item[2]
  local button = dom.button {
    type = "button", class = css, title = name,
    onclick = function()
      if not available()[name] then
        editor.flashNotification("尚未載入功能 "..name.."，請確認 SilverBullet 和 silverbullet-ai 已載入。", "warning")
        return
      end
      local ok = pcall(editor.invokeCommand, name)
      if not ok then editor.flashNotification("無法開啟 "..name, "error") end
    end,
    item[1]
  }
  if name == openAI and jonasWorkspaceKit and jonasWorkspaceKit.icon then
    local icon = jonasWorkspaceKit.icon("ai")
    icon.style.color = "inherit"
    button.classList.add("jwk-btn")
    button.prepend(icon)
  end
  return button
end

local profileView = "jonas.PixelSpace.aiProfile"
local infoKey = "ai.chat.userInformation"
local instructionsKey = "ai.chat.userInstructions"
local exampleInfo = "I am an Embedded Linux and BSP engineer."
local exampleInstructions = [[請使用繁體中文回答。
優先參考知識庫中的筆記。
保持技術內容精確。
回答時盡可能附上相關筆記名稱。
程式碼不要加入 Emoji。]]

local function profileButton(label, callback, css)
  return dom.button { type = "button", class = css or "ps-profile-action", onclick = callback, label }
end

-- Parse only literal values in executable fences. Never evaluate page text.
local prefix = "Library/justyns/AI"
-- SilverBullet 3.0.1 assert checks its argument but returns no value.
local function requiredValue(value)
  assert(value)
  return value
end

local function tokens(src)
  local list, fence, pos = {}, string.rep(string.char(96),3), 1
  while true do
    local first, start = src:find(fence.."space%-lua[ \t]*\r?\n",pos)
    if not first then break end
    local stop = requiredValue(src:find("\n"..fence,start+1,true))
    local i = start+1
    while i < stop do
      local c = src:sub(i,i)
      local comment = src:sub(i,i+1)=="--"
      if comment then i=i+2 end
      local eq = src:sub(i,i+80):match("^%[(=*)%[")
      local last,value,kind
      if eq then
        local a,b = src:find("]"..eq.."]",i+#eq+2,true)
        last=requiredValue(b)
        value=src:sub(i+#eq+2,a-1):gsub("^\r?\n","")
        kind="long"
      elseif comment then
        last=requiredValue(src:find("\n",i,true))-1
      elseif c=='"' or c=="'" then
        last=i+1
        while last<stop and src:sub(last,last)~=c do
          if src:sub(last,last)=="\\" then last=last+1 end
          last=last+1
        end
        value=src:sub(i+1,last-1)
        kind="quoted"
      elseif c:match("[%a_]") then
        local _,e=src:find("[%a_][%w_]*",i)
        last=e
      else last=i end
      assert(last<stop)
      if not comment and not c:match("%s") then
        table.insert(list,{a=i,b=last,key=src:sub(i,last),value=value,kind=kind})
      end
      i=last+1
    end
    table.insert(list,{key="END"})
    pos=stop+1+#fence
  end
  return list
end

local function field(t,name)
  local found
  for i,x in ipairs(t) do
    local nextKey=t[i+1] and t[i+1].key
    local n
    if x.key==name and nextKey=="=" and t[i+2].key~="=" then
      if name~="rules" or (i>1 and t[i-1].key=="local") then n=i+2 end
    elseif x.value and (x.value==name or x.value:sub(-#name-1)=="."..name) then
      if nextKey=="," and i>1 and t[i-1].key=="(" then n=i+2 end
      if nextKey=="]" and t[i+2].key=="=" then n=i+3 end
    end
    if n then assert(not found); found=n end
  end
  if not found then return nil end
  local x=t[found]
  local j=found+1
  if name=="preferredModels" then
    assert(x.key=="{")
    local models={}
    while t[j].key~="}" do
      table.insert(models,requiredValue(t[j].value))
      j=j+1
      if t[j].key=="," then j=j+1 else assert(t[j].key=="}") end
    end
    x.b=t[j].b
    x.value=table.concat(models,"\n")
    j=j+1
  elseif name=="indexEmbeddings" then
    assert(x.key=="true" or x.key=="false")
    x.value=x.key
  else
    assert(x.value and (x.kind=="long" or not x.value:find("\\",1,true)))
  end
  local after=t[j].key
  assert(after=="," or after=="}" or after==")" or after==";" or after=="END" or after:match("^[%a_]"))
  return x
end

local function parsePage(part,src)
  local t=tokens(src)
  if part=="Settings" then
    return {url=requiredValue(field(t,"baseUrl")),model=requiredValue(field(t,"defaultTextModel"))}
  elseif part=="Models" then
    return {models=requiredValue(field(t,"preferredModels")),embedding=requiredValue(field(t,"defaultEmbeddingModel")),index=requiredValue(field(t,"indexEmbeddings"))}
  end
  return {rules=requiredValue(field(t,"rules")),info=field(t,"userInformation")}
end

local function longText(s)
  assert(not s:find(string.rep(string.char(96),3),1,true) and not s:find("%z"))
  local eq="="
  while (s.."]"):find("]"..eq.."]",1,true) do eq=eq.."=" end
  return "["..eq.."[\n"..s.."]"..eq.."]"
end

local function edit(src,fields,changes)
  local patches={}
  for k,v in pairs(changes) do
    local x=requiredValue(fields[k])
    table.insert(patches,{a=x.a,b=x.b,value=v})
  end
  table.sort(patches,function(a,b) return a.a>b.a end)
  for _,p in ipairs(patches) do src=src:sub(1,p.a-1)..p.value..src:sub(p.b+1) end
  return src
end

local function modelList(lines)
  local ids,seen={},{}
  for id in lines:gmatch("[^\r\n]+") do
    id=id:match("^%s*(.-)%s*$")
    if id~="" then
      assert(id:match("^[%w_.%-]+/[%w_.:/%-]+$") and not seen[id])
      seen[id]=true
      table.insert(ids,id)
    end
  end
  assert(#ids>0)
  return ids,seen
end

local function managedPanel()
  local function read(part)
    local src=space.readPage(prefix..part)
    return src,parsePage(part,src)
  end
  local busy=false
  local function section(part,title,build)
    local ok,node=pcall(function()
      local src,f=read(part)
      local function save(make)
        if busy then return end
        busy=true
        local reason="欄位格式有誤，未儲存。"
        local success=pcall(function()
          local function check(test,msg)
            if not test then reason=msg; error("invalid") end
          end
          check(not system.getMode or system.getMode()=="rw",tr("目前為唯讀。","Read-only mode."))
          check(not editor.getCurrentPage or editor.getCurrentPage()~=prefix..part,"請先關閉正在編輯的設定筆記。")
          local updated=make(f,src,check)
          check(updated~=src,"設定沒有變更。")
          local parsed=parsePage(part,updated)
          reason="設定已變更或無法讀取，請重新開啟面板。"
          assert(space.readPage(prefix..part)==src)
          reason="無法確認儲存結果，請重新開啟面板。"
          assert(space.writePage(prefix..part,updated)~=false)
          assert(space.readPage(prefix..part)==updated)
          src,f=updated,parsed
        end)
        busy=false
        if success then editor.flashNotification("已儲存「"..title.."」。完成編輯後按「重新載入」。")
        else editor.flashNotification(reason,"warning") end
      end
      return build(f,save)
    end)
    if not ok then node=dom.p{"無法讀取或辨識 AI"..part..".md，已停用此區寫入。"} end
    return dom.details{class="ps-section",dom.summary{title},node}
  end
  local function input(key,value,rows)
    local el=dom.textarea{class="ps-field-"..key,rows=tostring(rows),spellcheck="false"}
    el.value=value
    return el
  end
  local function submit(label,save,make)
    return profileButton(label,function() save(make) end,"ps-profile-save")
  end
  local settings=section("Settings",tr("連線與預設模型","Connection and default model"),function(f,save)
    assert(f.url.value:match("^http://127%.0%.0%.1:%d+/api/v1$"))
    local url=input("url",f.url.value,2)
    local _,m=read("Models")
    local ids,initial=modelList(m.models.value)
    local options={}
    for _,id in ipairs(ids) do
      table.insert(options,dom.option{value="openrouter:"..id,selected=f.model.value=="openrouter:"..id and "selected" or nil,id})
    end
    if not initial[f.model.value:match("^openrouter:(.+)$")] then
      table.insert(options,1,dom.option{value="",selected="selected","請選擇清單內的模型"})
    end
    local model=dom.select{class="ps-field-default",table.unpack(options)}
    model.value=initial[f.model.value:match("^openrouter:(.+)$")] and f.model.value or ""
    return dom.div{class="ps-section-body",
      dom.label{tr("預設對話模型","Default chat model"),model},dom.label{"OpenRouter Gateway",url},
      dom.p{tr("僅限 NAS 本機 Gateway。變更連接埠會改變憑證接收服務，請確認目的地可信。","Use the local NAS gateway only. Changing the port changes which service receives credentials. Verify the destination first.")},
      submit(tr("儲存連線","Save connection"),save,function(old,src,check)
        local _,latest=read("Models")
        local _,allowed=modelList(latest.models.value)
        check(allowed[model.value:match("^openrouter:(.+)$")],"請重新開啟面板並選擇清單內的模型。")
        local port=tonumber(url.value:match("^http://127%.0%.0%.1:(%d+)/api/v1$") or "")
        check(port and port>0 and port<=65535,"僅接受 http://127.0.0.1:連接埠/api/v1。")
        local changes={}
        if model.value~=old.model.value then changes.model='"'..model.value..'"' end
        if url.value~=old.url.value then
          check(editor.confirm("確認此 NAS 連接埠由可信任的 Gateway 使用？"),"已取消。")
          changes.url='"'..url.value..'"'
        end
        return edit(src,old,changes)
      end)}
  end)
  local models=section("Models",tr("模型清單與向量索引","Models and embedding index"),function(f,save)
    local list=input("models",f.models.value,6)
    local embedding=input("embedding",f.embedding.value,2)
    local index=dom.select{class="ps-field-index",dom.option{value="false",selected=f.index.value=="false" and "selected" or nil,tr("關閉","Disabled")},dom.option{value="true",selected=f.index.value=="true" and "selected" or nil,tr("啟用","Enabled")}}
    index.value=f.index.value
    return dom.div{class="ps-section-body",
      dom.label{tr("對話模型，每行一個 ID","Chat models, one ID per line"),list},dom.p{tr("新增後須由 Gateway 允許。儲存後重新開啟面板即可選取。","The gateway must allow each model. Save and reopen this panel to select it.")},
      dom.label{tr("向量模型","Embedding model"),embedding},dom.label{tr("向量索引","Embedding index"),index},
      dom.p{tr("開關只代表設定。索引可能傳送筆記並產生費用。","This switch only changes the setting. Indexing may send notes to the provider and incur charges.")},
      submit(tr("儲存模型","Save models"),save,function(old,src,check)
        local ids,allowed=modelList(list.value)
        local _,settingsNow=read("Settings")
        check(allowed[settingsNow.model.value:match("^openrouter:(.+)$")],"請先切換預設模型，再移除目前使用的模型。")
        assert(embedding.value:match("^openrouter:[%w_.%-]+/[%w_.:/%-]+$"))
        assert(index.value=="true" or index.value=="false")
        local changes={}
        if table.concat(ids,"\n")~=old.models.value then
          check(not src:sub(old.models.a,old.models.b):find("--",1,true),"清單內有註解，已停止覆寫。")
          changes.models='{"'..table.concat(ids,'", "')..'"}'
        end
        if embedding.value~=old.embedding.value then changes.embedding='"'..embedding.value..'"' end
        if index.value~=old.index.value then changes.index=index.value end
        if index.value=="true" and (changes.index or changes.embedding) then
          check(editor.confirm("索引可能將筆記送至模型服務並產生費用。確認繼續？"),"已取消。")
        end
        return edit(src,old,changes)
      end)}
  end)
  local instructions=section("Instructions",tr("個人資料與全域指令","Profile and global instructions"),function(f,save)
    local original=f.info and f.info.value or config.get(infoKey,"")
    local info=input("info",original,3)
    local rules=input("rules",f.rules.value,12)
    return dom.div{class="ps-section-body",
      dom.label{tr("關於我","About me"),info},dom.label{tr("回答、搜尋與歸檔規則","Response, search and filing rules"),rules},
      dom.p{tr("保留原有載入邏輯。請勿輸入憑證。","Existing loading rules are preserved. Do not enter credentials.")},
      profileButton(tr("套用職業範例","Use sample profile"),function() info.value=exampleInfo end),
      submit(tr("儲存指令","Save instructions"),save,function(old,src,check)
        local changes={}
        local append=""
        if rules.value~=old.rules.value then changes.rules=longText(rules.value) end
        if old.info then
          if info.value~=old.info.value then changes.info=longText(info.value) end
        elseif info.value~=original then
          check(not src:find("userInformation",1,true),"個人資料載入方式不明，未寫入。")
          local fence=string.rep(string.char(96),3)
          append="\n\n"..fence.."space-lua\nconfig.set(\"ai.chat.userInformation\", "..longText(info.value)..")\n"..fence.."\n"
        end
        return edit(src,old,changes)..append
      end)}
  end)
  return dom.div{class="ps-profile",dom.p{tr("僅修改目前 Space。各區分別儲存，關閉面板會捨棄未儲存的內容。","Changes apply to this Space. Save each section before closing to keep your changes.")},
    settings,models,instructions,
    dom.p{tr("全部儲存後先重新載入，再開啟此面板刷新 AI，並開始新對話。","After saving, reload, reopen this panel to refresh AI, and start a new chat.")},
    dom.div{class="ps-profile-row",control({tr("重新載入","Reload"),"System: Reload"},"ps-profile-action"),
      control({tr("刷新 AI","Refresh AI"),"AI: Refresh Config"},"ps-profile-action")}}
end

local function buildProfile()
  if space and space.readPage then
    if not space.fileExists then return managedPanel() end
    for _,part in ipairs({"Settings","Models","Instructions"}) do
      local ok,exists=pcall(space.fileExists,prefix..part..".md")
      if not ok or exists then return managedPanel() end
    end
  end
  -- Legacy profile for spaces without any managed files.
  if not config or not config.get or not config.persist then
    return dom.p { tr("此版本缺少 config.persist，請更新 SilverBullet。","Update SilverBullet to use config.persist.") }
  end
  local originalInfo = config.get(infoKey, "")
  local originalInstructions = config.get(instructionsKey, "")
  if type(originalInfo) ~= "string" or type(originalInstructions) ~= "string" then
    return dom.p { tr("AI 設定格式異常，請檢查 Library/Config。","Invalid AI settings. Check Library/Config.") }
  end
  local info = dom.textarea { class = "ps-profile-info", rows = "3", placeholder = tr("職業、專長或常用技術","Job, expertise or tools") }
  local instructions = dom.textarea { class = "ps-profile-instructions", rows = "9", placeholder = tr("回答語言、格式與偏好","Response language, format and preferences") }
  local function fill(a, b)
    info.value = a
    instructions.value = b
  end
  fill(originalInfo, originalInstructions)
  local busy = false
  local function save()
    if busy then return end
    local a,b = info.value,instructions.value
    if type(a) ~= "string" or type(b) ~= "string" then
      editor.flashNotification("無法讀取欄位，未儲存。","error")
      return
    end
    if system and system.getMode and system.getMode() ~= "rw" then
      editor.flashNotification("目前無法寫入此 Space。","warning")
      return
    end
    if config.get(infoKey,"") ~= originalInfo or config.get(instructionsKey,"") ~= originalInstructions then
      editor.flashNotification("設定已變更，請重新開啟面板再編輯。","warning")
      return
    end
    if a == originalInfo and b == originalInstructions then
      editor.flashNotification("設定沒有變更。","info")
      return
    end
    busy = true
    local ok = pcall(function()
      if a ~= originalInfo then config.persist(infoKey,a) end
      if b ~= originalInstructions then config.persist(instructionsKey,b) end
    end)
    busy = false
    if not ok or config.get(infoKey,"") ~= a or config.get(instructionsKey,"") ~= b then
      editor.flashNotification("設定可能只儲存了一部分，請檢查 Library/Config 是否有重複設定，再重新開啟面板。","error")
      return
    end
    originalInfo,originalInstructions = a,b
    if available()["AI: Refresh Config"] and pcall(editor.invokeCommand,"AI: Refresh Config") then
      editor.flashNotification("已儲存並重新載入 AI 設定。")
    else
      editor.flashNotification("已儲存，請執行 AI: Refresh Config。","warning")
    end
  end
  return dom.div { class = "ps-profile",
    dom.p { tr("同一 Space 共用。聊天時會傳送給模型，請勿填入密鑰。","Shared within this Space and sent to the model during chat. Do not enter secrets.") },
    dom.label { tr("關於我","About me"), info },
    dom.label { tr("回覆指示","Response instructions"), instructions },
    dom.div { class = "ps-profile-row",
      profileButton(tr("套用範例","Use example"),function() fill(exampleInfo,exampleInstructions) end),
      profileButton(tr("還原編輯","Revert edits"),function() fill(originalInfo,originalInstructions) end)
    },
    profileButton(tr("儲存設定","Save settings"),save,"ps-profile-save")
  }
end

function jonasKB.aiProfile()
  -- The navigator tracks readPage AND fileExists until content returns.
  -- Do both in a DOM callback after that scope closes. The form stays
  -- mounted across its own writes; the original source still guards saves.
  if not (js and js.window and js.window.requestAnimationFrame) then
    return buildProfile()
  end
  local host=dom.div{class="ps-profile-host sb-nav-native",dom.p{tr("讀取 AI 設定中…","Loading AI settings…")}}
  js.window.requestAnimationFrame(function()
    local ok,form=pcall(buildProfile)
    if not ok then
      form=dom.p{tr("無法建立設定面板。請關閉後重新開啟。","Could not load settings. Close and reopen this panel.")}
    end
    host.replaceChildren(form)
  end)
  return host
end

if view and view.define then
  view.define {
    name = profileView, title = tr("AI 設定","AI settings"), command = "PixelSpace: AI Profile",
    dock = "rhs", content = jonasKB.aiProfile
  }
end

-- The toolbar owns this form. Collapse keeps edits until the dock closes.
local function inlineProfile()
  local body=dom.div{class="ps-inline-body"}
  local mounted=false
  return dom.details{class="ps-profile-entry",
    ontoggle=function(e)
      if mounted or not e.target.open then return end
      mounted=true
      body.replaceChildren(jonasKB.aiProfile())
    end,
    dom.summary{tr("AI 設定","AI settings")},body}
end

function jonasKB.aiControls(compact)
  if compact then
    if not hasAssistant() then return nil end
    return control(actions[1],"jkb-action ps-ai-open")
  end
  local commands = available()
  if not commands[openAI] then return nil end
  local buttons = {}
  for _, item in ipairs(actions) do
    if commands[item[2]] then
      table.insert(buttons, control(item, "ps-ai-button"))
    end
  end
  table.insert(buttons, inlineProfile())
  return dom.div { class = "ps-ai-tools", table.unpack(buttons) }
end
```

```space-style
.ps-profile-entry { min-width:0; border:1px solid var(--ui-surface-border-color); border-radius:6px; }
.ps-profile-entry > summary { padding:12px; cursor:pointer; color:var(--root-color); font:600 14px/1.5 system-ui,sans-serif; background:var(--panel-background-color); }
.ps-profile-entry > summary::marker { color:var(--ui-accent-color); }
.ps-profile-entry > summary:focus-visible { outline:2px solid var(--ui-accent-color); outline-offset:-2px; }
.ps-inline-body .ps-profile { padding:8px; gap:10px; }
.ps-inline-body .ps-section-body { padding:8px; }
.ps-section { border:1px solid var(--ui-surface-border-color); border-radius:8px; min-width:0; overflow:hidden; }
.ps-section summary { cursor:pointer; padding:12px; font-weight:600; background:var(--panel-background-color); }
.ps-section summary::marker { color:var(--ui-accent-color); }
.ps-section-body { display:grid; gap:12px; padding:12px; grid-template-columns:minmax(0,1fr); }
.ps-profile select { box-sizing:border-box; min-height:42px; width:100%; min-width:0; border-radius:6px; padding:6px; color:inherit; background:var(--root-background-color); border:1px solid var(--ui-surface-border-color); font:inherit; }
.ps-profile :is(summary,select):focus-visible { outline:2px solid var(--ui-accent-color); outline-offset:-2px; }
.ps-profile { display:grid; grid-template-columns:minmax(0,1fr); gap:14px; padding:12px; color:var(--root-color); font:14px/1.55 system-ui,sans-serif; }
.ps-profile p { margin:0; font-size:12px; color:var(--subtle-color); }
.ps-profile label { display:grid; min-width:0; gap:6px; font-weight:600; }
.ps-profile textarea { box-sizing:border-box; width:100%; min-width:0; resize:vertical; padding:10px; border:1px solid var(--ui-surface-border-color); border-radius:6px; background:var(--root-background-color); color:inherit; font:400 14px/1.6 system-ui,sans-serif; }
.ps-profile-row { display:flex; gap:6px; flex-wrap:wrap; }
.ps-profile button { flex:1; font:inherit; min-height:40px; padding:6px; border-radius:5px; background:var(--panel-background-color); border:1px solid var(--ui-surface-border-color); color:inherit; cursor:pointer; }
.ps-profile .ps-profile-save { background:var(--ui-accent-color); color:var(--ui-accent-contrast-color); font-weight:600; }
.ps-profile :is(button,textarea):focus-visible { outline:2px solid var(--ui-accent-color); outline-offset:1px; }
.ps-ai-tools .ps-profile-entry { grid-column:1/-1; }
@media (pointer:coarse) { .ps-profile textarea { font-size:16px; } .ps-profile button { min-height:44px; } }
.jkb-westie-panel .ps-ai-tools {
  display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,104px),1fr));
  gap:6px; margin-top:12px; padding-top:12px; border-top:1px solid var(--ui-surface-border-color);
}
.jkb-westie-panel .ps-ai-button {
  font:500 13px/1.4 system-ui,sans-serif; color:var(--root-color);
  background:var(--panel-background-color); padding:7px 4px; min-height:38px;
  border:1px solid var(--ui-surface-border-color); border-radius:5px; cursor:pointer;
}
.jkb-westie-panel .ps-ai-button:first-child, .jkb-dashboard .ps-ai-open {
  color:var(--ui-accent-contrast-color); background:var(--ui-accent-color);
}
.jkb-westie-panel .ps-ai-button:is(:hover,:focus-visible), .jkb-dashboard .ps-ai-open:is(:hover,:focus-visible) {
  outline:2px solid var(--ui-accent-color); outline-offset:1px;
}
@media (pointer:coarse) { .jkb-westie-panel .ps-ai-button { min-height:44px; } }

/* The plug loads Space Styles inside its panel. Theme scoping also permits both packages in one space. */
html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel {
  --ai-line: var(--ui-surface-border-color);
  --ai-surface: var(--panel-background-color);
  --ai-mark: var(--ui-accent-color);
  color:var(--root-color); background:var(--root-background-color);
  font:14px/1.65 system-ui,"Noto Sans TC",sans-serif; min-height:0;
}
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-header {
    display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px 8px;
    background:var(--ai-surface); border-bottom:1px solid var(--ai-line); padding:10px 12px;
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .header-title { min-width:0; gap:6px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .header-title::before {
    content:""; display:block; flex:none; width:6px; height:6px; margin:0 6px 3px 0;
    background:var(--ai-mark); box-shadow:4px 4px 0 color-mix(in srgb,var(--ai-mark) 45%,transparent);
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #panel-title { font:600 14px/1.5 system-ui; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-actions { grid-column:2; grid-row:1; gap:5px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-actions button { font-size:13px; padding:5px 8px; border-radius:5px; min-height:32px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .header-status { grid-row:2; grid-column:1/-1; margin:0; gap:8px; flex-wrap:wrap; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .model-display { max-width:100%; font-size:12px; color:var(--ai-mark); }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .overflow-menu, html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .autocomplete-dropdown {
    background:var(--ai-surface); color:var(--root-color); border:1px solid var(--ai-line);
    min-width:min(150px,calc(100vw - 56px)); max-width:calc(100vw - 56px); overflow-wrap:anywhere; border-radius:7px; box-shadow:0 6px 18px #0002;
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-messages { padding:16px 13px; gap:16px; min-height:0; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .empty-state { margin:auto; color:var(--subtle-color); padding:12px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .empty-state p { display:none; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .empty-state h4 { font:500 13px/1.5 system-ui; color:var(--subtle-color); }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .empty-state::before {
    content:""; display:block; width:4px; height:4px; margin:0 auto 32px;
    background:var(--ai-mark); box-shadow:-4px 0 var(--ai-mark),4px 0 var(--ai-mark),
    -8px 0 var(--ai-mark),8px 0 var(--ai-mark),-12px 4px var(--ai-mark),12px 4px var(--ai-mark),
    -12px 8px var(--ai-mark),12px 8px var(--ai-mark),-4px 8px var(--ai-mark),4px 8px var(--ai-mark),
    -12px 12px var(--ai-mark),12px 12px var(--ai-mark),-8px 16px var(--ai-mark),
    -4px 16px var(--ai-mark),0 16px var(--ai-mark),4px 16px var(--ai-mark),8px 16px var(--ai-mark),-8px 20px var(--ai-mark);
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message { min-width:0; font-size:14px; line-height:1.7; overflow-wrap:anywhere; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.user {
    max-width:92%; padding:9px 12px; border-radius:9px 9px 2px 9px;
    background:color-mix(in srgb,var(--ai-mark) 14%,var(--root-background-color));
    color:var(--root-color); border:1px solid color-mix(in srgb,var(--ai-mark) 32%,transparent);
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.assistant { background:transparent; width:100%; max-width:100%; padding:0 2px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.assistant pre {
    background:var(--editor-code-background-color); padding:12px; border-radius:6px;
    border:1px solid var(--ai-line); overflow-x:auto; white-space:pre; max-width:100%;
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.assistant code { font:13px/1.55 ui-monospace,Consolas,monospace; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.assistant table { display:block; overflow-x:auto; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.assistant img { max-width:100%; height:auto; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.streaming::after { content:""; display:inline-block; width:6px; height:10px; background:var(--ai-mark); }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-input {
    align-items:flex-end; gap:6px; background:var(--ai-surface); border:1px solid var(--ai-line);
    border-radius:9px; margin:8px 10px 12px; padding:6px;
  }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-input:focus-within { border-color:var(--ai-mark); }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .input-wrapper { min-width:0; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #user-input { background:transparent; border:0; font-size:14px; line-height:1.5; padding:8px; min-height:40px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #send-btn { background:var(--ai-mark); color:var(--ui-accent-contrast-color); padding:8px 12px; min-height:38px; font:600 13px system-ui; border-radius:6px; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #send-btn:disabled { opacity:.5; }
  html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel button:focus-visible { outline:2px solid var(--ai-mark); outline-offset:1px; }
  @media (max-width:480px) {
    html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .header-status { display:flex; grid-column:1/-1; justify-content:flex-start; }
    html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .header-status > :not(.model-display) { display:none; }
    html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .model-display { max-width:100%; font:12px/1.6 ui-monospace,monospace; padding:2px 6px; cursor:pointer; }
  }
  @media (pointer:coarse) {
    html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #user-input { font-size:16px; }
    html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel #send-btn, html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .ai-chat-actions button { min-height:44px; }
  }
  @media (prefers-reduced-motion:reduce) { html[data-sb-theme^="Library/Jonas/KnowledgeBase/"] .ai-chat-panel .message.streaming::after { animation:none; } }
```
