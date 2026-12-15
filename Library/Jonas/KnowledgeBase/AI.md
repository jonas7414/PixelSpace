---
description: Optional silverbullet-ai controls and chat styles for PixelSpace.
pageDecoration:
  hide: true
---

# PixelSpace AI

```space-lua
jonasKB = jonasKB or {}

-- Do not inspect provider settings, chat history or API keys.
local openAI = "AI: Open Assistant"
local actions = {
  {"AI 助理", openAI},
  {"全螢幕", "AI: Open Assistant (Full Screen)"},
  {"模型", "AI: Select Text Model from Config"},
  {"Agent", "AI: Select Agent"},
  {"提示範本", "AI: Execute AI Prompt from Custom Template"},
  {"AI 搜尋", "AI: Search"}
}

local function available()
  if not system or not system.listCommands or not editor or not editor.invokeCommand then return {} end
  local ok, commands = pcall(system.listCommands)
  if ok and type(commands) == "table" then return commands end
  return {}
end

local function control(item, css)
  local name = item[2]
  return dom.button {
    type = "button", class = css, title = name,
    onclick = function()
      if not available()[name] then
        editor.flashNotification("AI 指令未載入，請檢查 silverbullet-ai。", "warning")
        return
      end
      local ok = pcall(editor.invokeCommand, name)
      if not ok then editor.flashNotification("無法開啟 AI 功能，請執行 AI: Connectivity Test。", "error") end
    end,
    item[1]
  }
end

function jonasKB.aiControls(compact)
  local commands = available()
  if not commands[openAI] then return nil end
  if compact then return control(actions[1], "jkb-action ps-ai-open") end
  local buttons = {}
  for _, item in ipairs(actions) do
    if commands[item[2]] then
      table.insert(buttons, control(item, "ps-ai-button"))
    end
  end
  return dom.div { class = "ps-ai-tools", table.unpack(buttons) }
end
```

```space-style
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
