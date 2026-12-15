---
description: Dynamic note dashboard for CorgiSpace.
pageDecoration:
  hide: true
---

# CorgiSpace Dashboard

```space-lua
corgiSpace = corgiSpace or {}

local function button(label, callback)
  return dom.button { type = "button", class = "corgispace-button", onclick = callback, label }
end

local function noteButton(p)
  local name = p.name
  return dom.button {
    type = "button", class = "corgispace-note", onclick = function() editor.navigate(name) end,
    dom.span { class = "corgispace-note-text",
      dom.strong { dom.text(name:match("([^/]+)$") or name) },
      dom.span { class = "corgispace-muted", dom.text(name:match("^(.*)/[^/]+$") or "根目錄") }
    },
    dom.span { class = "corgispace-date", dom.text(tostring(p.lastModified or ""):sub(1, 10)) }
  }
end

function corgiSpace.dashboardNode()
  local prefs = corgiSpace.preferences()
  local rows = query[[
    from p = index.contentPages()
    where p.name ~= "Corgi/Home"
    order by p.lastModified desc
    select {name = p.name, lastModified = p.lastModified}
  ]]
  local folders, order, recent = {}, {}, {}
  for _, p in ipairs(rows) do
    if #recent < 10 then recent[#recent + 1] = noteButton(p) end
    local folder = p.name:match("^([^/]+)/")
    if folder then
      if not folders[folder] then
        folders[folder] = {count = 0, latest = p.name}
        order[#order + 1] = folder
      end
      folders[folder].count = folders[folder].count + 1
    end
  end
  local cards = {}
  for i = 1, math.min(#order, 8) do
    local folder = order[i]
    local latest = folders[folder].latest
    cards[#cards + 1] = dom.button {
      type = "button", class = "corgispace-folder", onclick = function() editor.navigate(latest) end,
      dom.strong { dom.text(folder) },
      dom.span { class = "corgispace-muted", tostring(folders[folder].count) .. " 篇筆記" },
      dom.span { class = "corgispace-muted", "最近更新" }
    }
  end
  if #cards == 0 then cards[1] = dom.p { class = "corgispace-muted", "尚無資料夾。" } end
  if #recent == 0 then recent[1] = dom.p { class = "corgispace-muted corgispace-empty", "尚無筆記，或索引仍在建立中。" } end
  return dom.div {
    class = "corgispace-dashboard corgispace-ui",
    dom.div { class = "corgispace-hero",
      dom.div { class = "corgispace-intro",
        dom.h1 { "Welcome home." },
        dom.p { class = "corgispace-muted", "你的筆記與日常小角落" },
        dom.p { class = "corgispace-greeting", dom.text(prefs.name .. " 在這裡陪你。") }
      },
      corgiSpace.scene(prefs, false)
    },
    dom.div { class = "corgispace-actions",
      button("資料夾", function() editor.invokeCommand("Navigate: Tree") end),
      button("新增 / 開啟筆記", function()
        local name = editor.prompt("筆記名稱（可包含資料夾）", "")
        if name and name:match("%S") then editor.navigate(name) end
      end),
      button("今日筆記", function() editor.navigate("Journal/" .. os.date("%Y-%m-%d")) end),
      button("切換深淺色", function()
        local active = theme.getActive()
        theme.setDeviceTheme("Library/Jonas/CorgiSpace/" .. (active and active.scheme == "dark" and "Light" or "Dark"))
      end),
      button("柯基側欄", function()
        if view and view.open then view.open("jonas.corgispace.companion") else editor.flashNotification("此版本未提供側欄 API，仍可使用首頁柯基。") end
      end),
      button("設定", function() corgiSpace.openSettings() end)
    },
    dom.div { class = "corgispace-stats",
      dom.div { class = "corgispace-stat", dom.span { class = "corgispace-muted", "筆記" }, dom.strong { tostring(#rows) } },
      dom.div { class = "corgispace-stat", dom.span { class = "corgispace-muted", "頂層資料夾" }, dom.strong { tostring(#order) } }
    },
    dom.h2 { "資料夾" },
    dom.div { class = "corgispace-grid", table.unpack(cards) },
    dom.h2 { "最近筆記" },
    dom.div { class = "corgispace-list", table.unpack(recent) }
  }
end

function corgiSpace.dashboard()
  return widget.new {
    display = "block",
    content = function() return corgiSpace.dashboardNode() end,
    refreshOn = {"jonas.corgiSpace.preferences", "cron:minutePassed"}
  }
end
```
