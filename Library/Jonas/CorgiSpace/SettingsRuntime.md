---
description: Internal CorgiSpace settings and navigation implementation.
pageDecoration:
  hide: true
---

# CorgiSpace internal settings

```space-lua
corgiSpace = corgiSpace or {}
local function control(label, value, action)
  return dom.div { class = "corgispace-setting",
    dom.div { dom.strong { label }, dom.span { class = "corgispace-muted", dom.text(value) } },
    dom.button { type = "button", class = "corgispace-button", onclick = action, "變更" }
  }
end
function corgiSpace.settingsNode()
  local p = corgiSpace.preferences()
  local labels = {off = "靜態", gentle = "輕度", active = "活潑"}
  return dom.div { class = "corgispace-ui corgispace-settings",
    corgiSpace.scene(p, true),
    control("柯基名稱", p.name, function()
      local name = editor.prompt("柯基名稱", p.name)
      if name and not corgiSpace.setPreference("name", name) then editor.flashNotification("請輸入有效名稱（最多 96 UTF-8 bytes）", "warning") end
    end),
    control("動畫頻率", labels[p.motion], function()
      local picked = editor.filterBox("動畫頻率", {{name = "靜態", value = "off"}, {name = "輕度", value = "gentle"}, {name = "活潑", value = "active"}})
      if picked then corgiSpace.setPreference("motion", picked.value) end
    end),
    control("柯基陪伴", p.companion and "開啟" or "關閉", function() corgiSpace.setPreference("companion", not corgiSpace.preferences().companion) end),
    control("日夜場景", p.daylight and "跟隨本機時間" or "固定白天", function() corgiSpace.setPreference("daylight", not corgiSpace.preferences().daylight) end),
    control("專注模式", p.focus and "開啟" or "關閉", function() corgiSpace.setPreference("focus", not corgiSpace.preferences().focus) end),
    dom.div { class = "corgispace-actions",
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Light") end, "淺色" },
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Dark") end, "深色" },
      dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme(nil) end, "跟隨 Space" },
      dom.button { type = "button", class = "corgispace-button", onclick = function()
        if editor.confirm("恢復 CorgiSpace 的裝置偏好？") then corgiSpace.resetPreferences() end
      end, "還原設定" }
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

function corgiSpace.openHome()
  if virtualPage and virtualPage.define then
    editor.navigate("corgispace:home")
  else
    editor.navigate("Library/Jonas/CorgiSpace/Home")
  end
end

function corgiSpace.launcher()
  return dom.div {
    class = "corgispace-ui corgispace-actions",
    dom.button { type = "button", class = "corgispace-button", onclick = corgiSpace.openHome, "開啟首頁" },
    dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Light") end, "淺色主題" },
    dom.button { type = "button", class = "corgispace-button", onclick = function() theme.setDeviceTheme("Library/Jonas/CorgiSpace/Dark") end, "深色主題" },
    dom.button { type = "button", class = "corgispace-button", onclick = corgiSpace.openSettings, "陪伴設定" }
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
    run = function() return "${corgiSpace.dashboard()}" end
  }
end
if command and command.define then
  command.define { name = "CorgiSpace: Home", run = corgiSpace.openHome }
end
```
