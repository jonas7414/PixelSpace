---
description: Dashboard component for PixelSpace.
---

# Jonas Dashboard

```space-lua
jonasKB = jonasKB or {}


local function noteButton(page, extraClass)
  local name = page.name
  local title = name:match("([^/]+)$") or name
  local folder = name:match("^(.*)/[^/]+$") or "根目錄"
  local changed = (page.lastModified or ""):sub(1, 10)
  return dom.button {
    type = "button",
    class = "jkb-note " .. (extraClass or ""),
    onclick = function() editor.open(name) end,
    dom.span {
      class = "jkb-note-text",
      dom.span { class = "jkb-note-title", title },
      dom.span { class = "jkb-muted", folder }
    },
    dom.span { class = "jkb-date", changed }
  }
end

local function action(label, callback)
  return dom.button {
    type = "button",
    class = "jkb-action",
    onclick = callback,
    label
  }
end

local function stat(label, value)
  return dom.div {
    class = "jkb-stat",
    dom.div { class = "jkb-muted", label },
    dom.div { class = "jkb-stat-value", tostring(value) }
  }
end

function jonasKB.dashboardNode()
  local rows = query[[
    from p = index.contentPages()
    where p.name ~= "Jonas/Home"
    order by p.lastModified desc
    select {name = p.name, lastModified = p.lastModified}
  ]]
  local folders, folderOrder, recent = {}, {}, {}
  for _, page in ipairs(rows) do
    if #recent < 10 then
      table.insert(recent, noteButton(page))
    end
    local folder = page.name:match("^([^/]+)/")
    if folder then
      if not folders[folder] then
        folders[folder] = { count = 0, latest = page }
        table.insert(folderOrder, folder)
      end
      folders[folder].count = folders[folder].count + 1
    end
  end

  local cards = {}
  for i = 1, math.min(#folderOrder, 8) do
    local folder = folderOrder[i]
    local data = folders[folder]
    local target = data.latest.name
    table.insert(cards, dom.button {
      class = "jkb-folder",
      type = "button",
      onclick = function() editor.open(target) end,
      dom.span { class = "jkb-folder-title", folder },
      dom.span { class = "jkb-muted", tostring(data.count) .. " 篇筆記" },
      dom.span { class = "jkb-folder-hint", "開啟最近更新" }
    })
  end
  if #cards == 0 then
    table.insert(cards, dom.div { class = "jkb-empty", "尚未建立資料夾；可透過左側 Space Tree 建立筆記。" })
  end
  if #recent == 0 then
    table.insert(recent, dom.div { class = "jkb-empty", "尚無筆記，或索引仍在建立中。" })
  end

  return dom.div {
    class = "jkb-dashboard",
    dom.div {
      class = "jkb-hero",
    dom.div {
      class = "jkb-pixel-scene",
      ["aria-hidden"] = "true",
      dom.span { class = "jkb-pixel-monitor" },
      dom.span { class = "jkb-pixel-plant" },
      dom.span { class = "jkb-pixel-cat" },
      dom.span { class = "jkb-pixel-spark" }
    },
      dom.h1 { "PixelSpace" },
      dom.div { class = "jkb-subtitle", "技術筆記與專案知識" },
      dom.div {
        class = "jkb-actions",
        action("資料夾", function() editor.invokeCommand("Navigate: Tree") end),
        action("指令搜尋", function() editor.openCommandPalette() end),
        action("切換深淺色", function() editor.invokeCommand("Theme: Toggle Light/Dark") end),
        action("套用 PixelSpace Dark", function() theme.setDeviceTheme("Library/Jonas/KnowledgeBase/Dark") end),
        action("刪除資料夾", function() jonasKB.deleteFolder() end),
        action("西高地側欄", function() if view and view.open then view.open("jonas.pixelspace.westie") else editor.flashNotification("此版本不支援側欄。","warning") end end),
        jonasKB.aiControls and jonasKB.aiControls(true) or nil
      }
    },
    dom.div {
      class = "jkb-summary-row",
      dom.div { class = "jkb-stats", stat("筆記", #rows), stat("頂層資料夾", #folderOrder) },
      jonasKB.westieNode(false)
    },
    dom.h2 { "資料夾" },
    dom.div { class = "jkb-muted jkb-section-caption", "依最新修改排序；點選可開啟該資料夾最近更新的筆記。" },
    dom.div { class = "jkb-grid", table.unpack(cards) },
    dom.h2 { "最近更新" },
    dom.div { class = "jkb-list", table.unpack(recent) }
  }
end

local dashboardEvents = {"jonas.pixelSpace.foldersChanged", "jonas.pixelSpace.westieChanged"}
local homePage = "Library/Jonas/KnowledgeBase/Home"

-- Keep existing inline dashboards usable without injecting a second view.
function jonasKB.dashboard()
  return widget.new { display = "block", content = jonasKB.dashboardNode,
    refreshOn = dashboardEvents }
end

function jonasKB.homeContent()
  local page = editor.getCurrentPage()
  if page ~= homePage and page ~= "Jonas/Home" then return nil end
  local source = editor.getText()
  if type(source) ~= "string" or source:find("jonasKB.dashboard", 1, true) then return nil end
  if page == "Jonas/Home" and not source:find("<!-- pixelspace-home -->", 1, true) then return nil end
  return jonasKB.dashboardNode()
end

if view and view.define then
  view.define {
    name = "jonas.pixelspace.dashboard", title = "PixelSpace",
    dock = "page-top", frame = "minimal", defaultOpen = true,
    content = jonasKB.homeContent, refreshOn = dashboardEvents
  }
end

if command and command.define then
  command.define {
    name = "PixelSpace: Home",
    run = function() editor.navigate(homePage) end
  }
end
```

```space-style
.jkb-dashboard {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--root-color);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
.jkb-dashboard *, .jkb-dashboard *::before, .jkb-dashboard *::after { box-sizing: border-box; }
.jkb-hero {
  padding: 20px 0 18px;
  border-bottom: 1px solid var(--ui-surface-border-color);
}
.jkb-kicker {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .16em;
  color: var(--subtle-color);
}
.jkb-dashboard h1 {
  margin: 8px 0 4px;
  font-size: clamp(24px, 4vw, 36px);
  line-height: 1.16;
  font-weight: 700;
  letter-spacing: -.025em;
  overflow-wrap: anywhere;
}
.jkb-subtitle, .jkb-muted, .jkb-date, .jkb-folder-hint { color: var(--subtle-color); }
.jkb-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.jkb-dashboard button {
  font: inherit;
  color: var(--root-color);
  cursor: pointer;
  border: 1px solid var(--ui-surface-border-color);
  background: var(--root-background-color);
  border-radius: 2px;
  text-align: left;
  min-width: 0;
}
.jkb-dashboard button:focus-visible {
  outline: 2px solid var(--ui-accent-color);
  outline-offset: 2px;
}
.jkb-dashboard button:hover { background: var(--subtle-background-color); border-color: var(--subtle-color); }
.jkb-dashboard button:active { opacity: .82; }
.jkb-action { min-height: 38px; padding: 7px 12px; }
.jkb-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 20px 0 26px; }
.jkb-stat { border: 1px solid var(--ui-surface-border-color); border-radius: 3px; background: var(--panel-background-color); padding: 16px; }
.jkb-stat-value { font-size: 29px; font-weight: 650; letter-spacing: -.025em; font-variant-numeric: tabular-nums; }
.jkb-dashboard h2 { font-size: 18px; font-weight: 650; letter-spacing: -.02em; margin: 26px 0 7px; }
.jkb-section-caption { font-size: 12px; margin-bottom: 12px; }
.jkb-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); gap: 10px; }
.jkb-folder { display: flex; flex-direction: column; gap: 5px; min-height: 105px; padding: 14px; }
.jkb-folder-title { font-weight: 650; font-size: 15px; overflow-wrap: anywhere; }
.jkb-folder-hint { font-size: 11px; margin-top: auto; }
.jkb-list { border: 1px solid var(--ui-surface-border-color); border-radius: 3px; overflow: hidden; }
.jkb-dashboard .jkb-note {
  display: flex; width: 100%; align-items: center; gap: 12px; justify-content: space-between;
  min-height: 56px; padding: 10px 14px; border: 0;
  border-bottom: 1px solid var(--ui-surface-border-color); border-radius: 0;
}
.jkb-dashboard .jkb-note:last-child { border-bottom: 0; }
.jkb-note-text { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.jkb-note-title { font-weight: 600; }
.jkb-note-text .jkb-muted, .jkb-date { font-size: 12px; }
.jkb-date { flex: 0 0 auto; font-variant-numeric: tabular-nums; }
.jkb-empty { padding: 14px; color: var(--subtle-color); overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .jkb-hero { padding-top: 12px; }
  .jkb-actions { gap: 6px; }
  .jkb-action { min-height: 44px; flex: 1 1 42%; }
  .jkb-stat { padding: 12px; }
  .jkb-stat-value { font-size: 25px; }
  .jkb-dashboard .jkb-note { flex-wrap: wrap; gap: 3px; padding: 10px; }
  .jkb-note-text { flex-basis: 100%; }
}
@media (prefers-reduced-motion: no-preference) {
  .jkb-dashboard button { transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease; }
}

/* Pixel workspace: artwork is CSS-only, no images or external requests. */
.jkb-dashboard {
  --jkb-scene: var(--jkb-pixel-scene, var(--panel-background-color));
  --jkb-line: var(--jkb-pixel-line, var(--ui-surface-border-color));
  --jkb-green: var(--jkb-pixel-green, var(--ui-accent-color));
  --jkb-ink: var(--jkb-pixel-ink, var(--root-color));
  --jkb-leaf: var(--jkb-pixel-leaf, #83A486);
  --jkb-pot: var(--jkb-pixel-pot, #A88C6E);
  --jkb-cat: var(--jkb-pixel-cat, var(--root-color));
  --jkb-screen: var(--jkb-pixel-screen, var(--subtle-background-color));
}
.jkb-hero { display: grid; grid-template-columns: minmax(0, 1fr) 150px; gap: 2px 16px; align-items: start; }
.jkb-hero h1, .jkb-subtitle { grid-column: 1; }
.jkb-hero h1 { grid-row: 1; }
.jkb-subtitle { grid-row: 2; }
.jkb-actions { grid-column: 1 / -1; margin-top: 14px; }
.jkb-pixel-scene {
  position: relative; grid-column: 2; grid-row: 1 / 3;
  width: 150px; height: 78px; overflow: hidden;
  background: var(--jkb-scene);
  border: 1px solid var(--jkb-line);
  pointer-events: none; user-select: none;
}
.jkb-pixel-scene::after {
  content: ""; position: absolute; left: 10px; right: 10px; bottom: 12px;
  height: 2px; background: var(--jkb-line);
}
.jkb-pixel-scene span { position: absolute; display: block; width: 3px; height: 3px; background: transparent; z-index: 1; }
.jkb-pixel-monitor { left: 14px; top: 38px; }
.jkb-pixel-plant { left: 104px; top: 33px; }
.jkb-pixel-cat { left: 57px; top: 38px; }
.jkb-pixel-spark { left: 89px; top: 14px; }
.jkb-pixel-spark::before { content: ""; position: absolute; width: 3px; height: 3px; background: var(--jkb-green); box-shadow: -3px 0 var(--jkb-green), 3px 0 var(--jkb-green), 0 -3px var(--jkb-green), 0 3px var(--jkb-green); }
.jkb-stat { position: relative; border-left: 3px solid var(--jkb-green); }
.jkb-stat-value { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-weight: 650; }
.jkb-dashboard h2 { display: flex; align-items: center; gap: 8px; }
.jkb-dashboard h2::before { content: ""; display: inline-block; width: 8px; height: 8px; background: var(--jkb-green); box-shadow: 3px 3px 0 var(--jkb-line); flex: none; }
.jkb-folder::before {
  content: ""; display: block; width: 21px; height: 16px;
  background: var(--jkb-green); margin-bottom: 2px;
  clip-path: polygon(0 3px, 3px 3px, 3px 0, 10px 0, 10px 3px, 21px 3px, 21px 16px, 0 16px);
}
.jkb-note-title::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 7px; border: 2px solid var(--jkb-green); }
.jkb-dashboard button:hover { border-color: var(--jkb-green); }
.jkb-dashboard .jkb-folder:hover { box-shadow: 3px 3px 0 var(--jkb-line); }
@media (max-width: 430px) {
  .jkb-hero { grid-template-columns: minmax(0, 1fr); }
  .jkb-hero h1 { grid-column: 1; grid-row: 1; }
  .jkb-subtitle { grid-row: 2; }
  .jkb-pixel-scene { grid-column: 1; grid-row: 3; margin-top: 9px; }
  .jkb-actions { grid-row: 4; }
}
@media (prefers-reduced-motion: no-preference) {
  .jkb-pixel-cat { animation: jkb-idle 5s steps(1, end) infinite; }
  .jkb-pixel-spark { animation: jkb-twinkle 3s steps(1, end) infinite; }
  .jkb-folder { transition: transform 135ms ease, box-shadow 135ms ease, background-color 135ms ease; }
  .jkb-folder:hover { transform: translateY(-2px); }
  .jkb-dashboard button:active { transform: translateY(1px); }
}
@keyframes jkb-idle { 0%, 86%, 100% { transform: translateY(0); } 90%, 94% { transform: translateY(-3px); } }
@keyframes jkb-twinkle { 0%, 84%, 100% { opacity: .85; } 88%, 96% { opacity: .2; } }
@media (prefers-reduced-motion: reduce) {
  .jkb-dashboard *, .jkb-dashboard *::before, .jkb-dashboard *::after { animation: none !important; transition: none !important; }
}
.jkb-pixel-monitor { box-shadow: 0px 0px 0 var(--jkb-ink), 3px 0px 0 var(--jkb-ink), 6px 0px 0 var(--jkb-ink), 9px 0px 0 var(--jkb-ink), 12px 0px 0 var(--jkb-ink), 15px 0px 0 var(--jkb-ink), 18px 0px 0 var(--jkb-ink), 21px 0px 0 var(--jkb-ink), 24px 0px 0 var(--jkb-ink), 27px 0px 0 var(--jkb-ink), 30px 0px 0 var(--jkb-ink), 33px 0px 0 var(--jkb-ink), 0px 3px 0 var(--jkb-ink), 3px 3px 0 var(--jkb-screen), 6px 3px 0 var(--jkb-screen), 9px 3px 0 var(--jkb-screen), 12px 3px 0 var(--jkb-screen), 15px 3px 0 var(--jkb-screen), 18px 3px 0 var(--jkb-screen), 21px 3px 0 var(--jkb-screen), 24px 3px 0 var(--jkb-screen), 27px 3px 0 var(--jkb-screen), 30px 3px 0 var(--jkb-screen), 33px 3px 0 var(--jkb-ink), 0px 6px 0 var(--jkb-ink), 3px 6px 0 var(--jkb-screen), 6px 6px 0 var(--jkb-green), 9px 6px 0 var(--jkb-green), 12px 6px 0 var(--jkb-screen), 15px 6px 0 var(--jkb-screen), 18px 6px 0 var(--jkb-screen), 21px 6px 0 var(--jkb-screen), 24px 6px 0 var(--jkb-screen), 27px 6px 0 var(--jkb-screen), 30px 6px 0 var(--jkb-screen), 33px 6px 0 var(--jkb-ink), 0px 9px 0 var(--jkb-ink), 3px 9px 0 var(--jkb-screen), 6px 9px 0 var(--jkb-screen), 9px 9px 0 var(--jkb-green), 12px 9px 0 var(--jkb-green), 15px 9px 0 var(--jkb-screen), 18px 9px 0 var(--jkb-screen), 21px 9px 0 var(--jkb-screen), 24px 9px 0 var(--jkb-screen), 27px 9px 0 var(--jkb-screen), 30px 9px 0 var(--jkb-screen), 33px 9px 0 var(--jkb-ink), 0px 12px 0 var(--jkb-ink), 3px 12px 0 var(--jkb-screen), 6px 12px 0 var(--jkb-green), 9px 12px 0 var(--jkb-green), 12px 12px 0 var(--jkb-green), 15px 12px 0 var(--jkb-green), 18px 12px 0 var(--jkb-screen), 21px 12px 0 var(--jkb-screen), 24px 12px 0 var(--jkb-screen), 27px 12px 0 var(--jkb-screen), 30px 12px 0 var(--jkb-screen), 33px 12px 0 var(--jkb-ink), 0px 15px 0 var(--jkb-ink), 3px 15px 0 var(--jkb-screen), 6px 15px 0 var(--jkb-screen), 9px 15px 0 var(--jkb-screen), 12px 15px 0 var(--jkb-screen), 15px 15px 0 var(--jkb-screen), 18px 15px 0 var(--jkb-screen), 21px 15px 0 var(--jkb-screen), 24px 15px 0 var(--jkb-screen), 27px 15px 0 var(--jkb-screen), 30px 15px 0 var(--jkb-screen), 33px 15px 0 var(--jkb-ink), 0px 18px 0 var(--jkb-ink), 3px 18px 0 var(--jkb-ink), 6px 18px 0 var(--jkb-ink), 9px 18px 0 var(--jkb-ink), 12px 18px 0 var(--jkb-ink), 15px 18px 0 var(--jkb-ink), 18px 18px 0 var(--jkb-ink), 21px 18px 0 var(--jkb-ink), 24px 18px 0 var(--jkb-ink), 27px 18px 0 var(--jkb-ink), 30px 18px 0 var(--jkb-ink), 33px 18px 0 var(--jkb-ink), 15px 21px 0 var(--jkb-ink), 18px 21px 0 var(--jkb-ink), 9px 24px 0 var(--jkb-ink), 12px 24px 0 var(--jkb-ink), 15px 24px 0 var(--jkb-ink), 18px 24px 0 var(--jkb-ink), 21px 24px 0 var(--jkb-ink), 24px 24px 0 var(--jkb-ink); }
.jkb-pixel-plant { box-shadow: 6px 0px 0 var(--jkb-leaf), 21px 0px 0 var(--jkb-leaf), 6px 3px 0 var(--jkb-leaf), 9px 3px 0 var(--jkb-leaf), 18px 3px 0 var(--jkb-leaf), 21px 3px 0 var(--jkb-leaf), 9px 6px 0 var(--jkb-leaf), 12px 6px 0 var(--jkb-leaf), 15px 6px 0 var(--jkb-leaf), 18px 6px 0 var(--jkb-leaf), 0px 9px 0 var(--jkb-leaf), 3px 9px 0 var(--jkb-leaf), 12px 9px 0 var(--jkb-leaf), 15px 9px 0 var(--jkb-leaf), 24px 9px 0 var(--jkb-leaf), 27px 9px 0 var(--jkb-leaf), 3px 12px 0 var(--jkb-leaf), 6px 12px 0 var(--jkb-leaf), 9px 12px 0 var(--jkb-leaf), 12px 12px 0 var(--jkb-leaf), 15px 12px 0 var(--jkb-leaf), 18px 12px 0 var(--jkb-leaf), 21px 12px 0 var(--jkb-leaf), 24px 12px 0 var(--jkb-leaf), 9px 15px 0 var(--jkb-leaf), 12px 15px 0 var(--jkb-leaf), 15px 15px 0 var(--jkb-leaf), 18px 15px 0 var(--jkb-leaf), 12px 18px 0 var(--jkb-leaf), 15px 18px 0 var(--jkb-leaf), 6px 21px 0 var(--jkb-pot), 9px 21px 0 var(--jkb-pot), 12px 21px 0 var(--jkb-pot), 15px 21px 0 var(--jkb-pot), 18px 21px 0 var(--jkb-pot), 21px 21px 0 var(--jkb-pot), 6px 24px 0 var(--jkb-pot), 9px 24px 0 var(--jkb-pot), 12px 24px 0 var(--jkb-pot), 15px 24px 0 var(--jkb-pot), 18px 24px 0 var(--jkb-pot), 21px 24px 0 var(--jkb-pot), 9px 27px 0 var(--jkb-pot), 12px 27px 0 var(--jkb-pot), 15px 27px 0 var(--jkb-pot), 18px 27px 0 var(--jkb-pot), 9px 30px 0 var(--jkb-pot), 12px 30px 0 var(--jkb-pot), 15px 30px 0 var(--jkb-pot), 18px 30px 0 var(--jkb-pot); }
.jkb-pixel-cat { box-shadow: 6px 0px 0 var(--jkb-cat), 9px 0px 0 var(--jkb-cat), 24px 0px 0 var(--jkb-cat), 27px 0px 0 var(--jkb-cat), 6px 3px 0 var(--jkb-cat), 9px 3px 0 var(--jkb-cat), 12px 3px 0 var(--jkb-cat), 21px 3px 0 var(--jkb-cat), 24px 3px 0 var(--jkb-cat), 27px 3px 0 var(--jkb-cat), 6px 6px 0 var(--jkb-cat), 9px 6px 0 var(--jkb-cat), 12px 6px 0 var(--jkb-cat), 15px 6px 0 var(--jkb-cat), 18px 6px 0 var(--jkb-cat), 21px 6px 0 var(--jkb-cat), 24px 6px 0 var(--jkb-cat), 27px 6px 0 var(--jkb-cat), 6px 9px 0 var(--jkb-cat), 9px 9px 0 var(--jkb-ink), 12px 9px 0 var(--jkb-cat), 15px 9px 0 var(--jkb-cat), 18px 9px 0 var(--jkb-cat), 21px 9px 0 var(--jkb-ink), 24px 9px 0 var(--jkb-cat), 27px 9px 0 var(--jkb-cat), 6px 12px 0 var(--jkb-cat), 9px 12px 0 var(--jkb-cat), 12px 12px 0 var(--jkb-cat), 15px 12px 0 var(--jkb-cat), 18px 12px 0 var(--jkb-cat), 21px 12px 0 var(--jkb-cat), 24px 12px 0 var(--jkb-cat), 27px 12px 0 var(--jkb-cat), 12px 15px 0 var(--jkb-cat), 15px 15px 0 var(--jkb-cat), 18px 15px 0 var(--jkb-cat), 21px 15px 0 var(--jkb-cat), 24px 15px 0 var(--jkb-cat), 27px 15px 0 var(--jkb-cat), 30px 15px 0 var(--jkb-cat), 6px 18px 0 var(--jkb-cat), 9px 18px 0 var(--jkb-cat), 12px 18px 0 var(--jkb-cat), 15px 18px 0 var(--jkb-cat), 18px 18px 0 var(--jkb-cat), 21px 18px 0 var(--jkb-cat), 24px 18px 0 var(--jkb-cat), 27px 18px 0 var(--jkb-cat), 30px 18px 0 var(--jkb-cat), 33px 18px 0 var(--jkb-cat), 3px 21px 0 var(--jkb-cat), 6px 21px 0 var(--jkb-cat), 9px 21px 0 var(--jkb-cat), 12px 21px 0 var(--jkb-cat), 15px 21px 0 var(--jkb-cat), 18px 21px 0 var(--jkb-cat), 21px 21px 0 var(--jkb-cat), 24px 21px 0 var(--jkb-cat), 27px 21px 0 var(--jkb-cat), 30px 21px 0 var(--jkb-cat), 33px 21px 0 var(--jkb-cat), 36px 21px 0 var(--jkb-cat), 3px 24px 0 var(--jkb-cat), 6px 24px 0 var(--jkb-cat), 9px 24px 0 var(--jkb-cat), 12px 24px 0 var(--jkb-cat), 15px 24px 0 var(--jkb-cat), 18px 24px 0 var(--jkb-cat), 21px 24px 0 var(--jkb-cat), 24px 24px 0 var(--jkb-cat), 27px 24px 0 var(--jkb-cat), 30px 24px 0 var(--jkb-cat); }
```
