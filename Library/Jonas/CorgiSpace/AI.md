---
description: Optional Codex Studio controls for CorgiSpace.
pageDecoration:
  hide: true
---

# CorgiSpace Codex Studio

```space-lua
corgiSpace=corgiSpace or {}
local app=corgiSpace
local tr=app.tr or function(zh) return zh end
local studioPath="Library/Jonas/codex-studio.js"
function app.codexAvailable()
  if not (js and js.importFromSpace and space and space.fileExists) then return false end
  local ok,exists=pcall(space.fileExists,studioPath)
  return ok and exists==true
end

function app.openCodex()
  local ok=pcall(function()
    local base=js.window.location.pathname:match("^/[^/]+/") or "/"
    js.importFromSpace(studioPath).openStudio(system.getProfile().username,base)
  end)
  if not ok then editor.flashNotification(tr("請確認已安裝本 Space 的 Codex Studio。","Check the Codex Studio installation for this Space."),"warning") end
end

-- Keep the full note and the user's long-running Studio chat separate.
function app.codexAsk(request)
  assert(request.useTools==false and type(request.systemPrompt)=="string")
  local items=request.messages
  local selected={}
  for _,item in ipairs(items) do
    assert(item.role=="user" or item.role=="assistant")
    table.insert(selected,(#items>1 and item.role.."\n" or "")..item.content)
  end
  local bridge=js.importFromSpace("Library/Jonas/codex-tools.js?v=studio2")
  local answer=bridge.askCodex(js.window.client,request.systemPrompt,table.concat(selected,"\n\n"))
  return {response=answer}
end

function app.aiControls(compact)
  if not app.codexAvailable() then return nil end
  local button=dom.button{type="button",class=compact and "corgispace-button ps-ai-open" or "ps-ai-button",
    title="Codex Studio",onclick=app.openCodex,"Codex"}
  if jonasWorkspaceKit and jonasWorkspaceKit.icon then
    local icon=jonasWorkspaceKit.icon("ai")
    icon.style.color="inherit"
    button.classList.add("jwk-btn")
    button.prepend(icon)
  end
  if compact then return button end
  return dom.div{class="ps-ai-tools",button}
end
if command and command.define then command.define{name="CorgiSpace: Codex Studio",run=app.openCodex} end
```

```space-style
.ps-ai-tools { display:flex; gap:6px; margin-top:12px; }
.ps-ai-button { font:inherit; color:var(--root-color); border:1px solid var(--ui-surface-border-color); background:var(--panel-background-color); border-radius:6px; padding:7px 12px; cursor:pointer; }
.ps-ai-button:focus-visible { outline:2px solid var(--ui-accent-color); }
```
