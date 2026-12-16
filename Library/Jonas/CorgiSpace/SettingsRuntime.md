---
description: Internal CorgiSpace settings and navigation implementation.
pageDecoration:
  hide: true
---

# CorgiSpace internal settings

```space-lua
corgiSpace = corgiSpace or {}
local tr=corgiSpace.tr or function(zh) return zh end
local function control(label, value, action)
  return dom.div { class = "corgispace-setting",
    dom.div { dom.strong { label }, dom.span { class = "corgispace-muted", dom.text(value) } },
    dom.button { type = "button", class = "corgispace-button", onclick = action, tr("變更","Change") }
  }
end
function corgiSpace.settingsNode()
  local p = corgiSpace.preferences()
  local labels = {off = tr("靜態","Still"), gentle = tr("輕度","Gentle"), active = tr("活潑","Active")}
  return dom.div { class = "corgispace-ui corgispace-settings",
    corgiSpace.scene(p, true),
    control(tr("柯基名稱","Corgi name"), p.name, function()
      local name = editor.prompt(tr("柯基名稱","Corgi name"), p.name)
      if name and not corgiSpace.setPreference("name", name) then editor.flashNotification("請輸入有效名稱（最多 96 UTF-8 bytes）", "warning") end
    end),
    control(tr("動畫頻率","Animation frequency"), labels[p.motion], function()
      local picked = editor.filterBox(tr("動畫頻率","Animation frequency"), {{name = tr("靜態","Still"), value = "off"}, {name = tr("輕度","Gentle"), value = "gentle"}, {name = tr("活潑","Active"), value = "active"}})
      if picked then corgiSpace.setPreference("motion", picked.value) end
    end),
    control(tr("柯基陪伴","Show Corgi"), p.companion and tr("開啟","On") or tr("關閉","Off"), function() corgiSpace.setPreference("companion", not corgiSpace.preferences().companion) end),
    control(tr("日夜場景","Day and night"), p.daylight and tr("跟隨本機時間","Local time") or tr("固定白天","Always daytime"), function() corgiSpace.setPreference("daylight", not corgiSpace.preferences().daylight) end),
    control(tr("專注模式","Focus mode"), p.focus and tr("開啟","On") or tr("關閉","Off"), function() corgiSpace.setPreference("focus", not corgiSpace.preferences().focus) end),
    dom.div { class = "corgispace-actions",
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Light") end, tr("淺色","Light") },
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Dark") end, tr("深色","Dark") },
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme(nil) end, tr("跟隨 Space","Use Space default") },
      dom.button { type = "button", class = "corgispace-button", onclick = function()
        if editor.confirm(tr("恢復 CorgiSpace 的裝置偏好？","Reset CorgiSpace preferences on this device?")) then corgiSpace.resetPreferences() end
      end, tr("還原設定","Reset preferences") }
    }
  }
end
function corgiSpace.settings()
  return widget.new {display = "block", content = function() return corgiSpace.settingsNode() end, refreshOn = {"jonas.corgiSpace.preferences", "cron:minutePassed"}}
end

-- Use a native view rather than navigating into a source-containing page.
function corgiSpace.openSettings()
  if view and view.open then
    if view.open("jonas.corgispace.settings") then return end
  end
  editor.navigate("Library/Jonas/CorgiSpace/Settings")
end

function corgiSpace.launcher()
  return dom.div {
    class = "corgispace-ui corgispace-actions",
    dom.button { type = "button", class = "corgispace-button", onclick = function() corgiSpace.openHome() end, "開啟首頁" },
    dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Light") end, "淺色主題" },
    dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Dark") end, "深色主題" },
    dom.button { type = "button", class = "corgispace-button", onclick = corgiSpace.openSettings, tr("陪伴設定","Companion settings") }
  }
end

if view and view.define then
  view.define {
    name = "jonas.corgispace.settings",
    title = "CorgiSpace 設定",
    command = "CorgiSpace: Settings",
    dock = "rhs",
    content = function() return corgiSpace.settingsNode() end,
    refreshOnOpen = true,
    refreshOn = {"jonas.corgiSpace.preferences", "cron:minutePassed"}
  }
end

-- Read-only virtual page: regular cursor navigation will not reveal source.
if virtualPage and virtualPage.define then
  virtualPage.define {
    pattern = "^corgispace:(home)$",
    run = function() return "<!-- corgispace-home -->" end
  }
end
```
