---
description: Original pixel-art companion and device settings for CorgiSpace.
pageDecoration:
  hide: true
---

# CorgiSpace Companion

```space-lua
corgiSpace = corgiSpace or {}
local tr=corgiSpace.tr or function(zh) return zh end

local key = "jonas.CorgiSpace.prefs.v1"
local defaults = {name = "Corgi", motion = "gentle", companion = true, daylight = true, focus = false}
function corgiSpace.preferences()
  local saved = clientStore.get(key)
  if type(saved) ~= "table" then saved = {} end
  local out = {}
  for k, v in pairs(defaults) do
    if type(saved[k]) == type(v) then out[k] = saved[k] else out[k] = v end
  end
  if out.motion ~= "off" and out.motion ~= "gentle" and out.motion ~= "active" then out.motion = "gentle" end
  if out.name == "" then out.name = defaults.name end
  return out
end

function corgiSpace.setPreference(k, v)
  if defaults[k] == nil or type(v) ~= type(defaults[k]) then return false end
  if k == "motion" and v ~= "off" and v ~= "gentle" and v ~= "active" then return false end
  if k == "name" then
    v = v:match("^%s*(.-)%s*$")
    if v == "" or #v > 96 or v:find("[%c]") then return false end
  end
  local prefs = corgiSpace.preferences()
  prefs[k] = v
  clientStore.set(key, prefs)
  event.dispatch("jonas.corgiSpace.preferences", {})
  return true
end

function corgiSpace.resetPreferences()
  clientStore.delete(key)
  event.dispatch("jonas.corgiSpace.preferences", {})
end

function corgiSpace.isNight(prefs, hour)
  if not prefs.daylight then return false end
  hour = hour or tonumber(os.date("%H")) or 12
  return hour >= 19 or hour < 6
end

function corgiSpace.scene(prefs, compact)
  local night = corgiSpace.isNight(prefs)
  local mode = prefs.focus and "off" or prefs.motion
  return dom.div {
    class = "corgispace-scene corgispace-motion-" .. mode .. (night and " corgispace-night" or "") .. (compact and " corgispace-compact" or ""),
    dom.div { class = "corgispace-room", ["aria-hidden"] = "true",
      dom.span { class = "corgispace-window" },
      dom.span { class = "corgispace-desk" },
      dom.span { class = "corgispace-lamp" },
      dom.span { class = "corgispace-plant" },
      dom.span { class = "corgispace-mug" },
      dom.span { class = "corgispace-steam" },
      dom.span { class = "corgispace-bed" },
      dom.span { class = "corgispace-ball" }
    },
    prefs.companion and dom.details {
      class = "corgispace-pet-toggle",
      dom.summary { class = "corgispace-pet", ["aria-label"] = "與 " .. prefs.name .. " 玩耍",
        dom.span { class = "corgispace-dog", ["aria-hidden"] = "true" }
      },
      dom.span { class = "corgispace-pet-spark", ["aria-hidden"] = "true" }
    } or nil
  }
end

function corgiSpace.companion()
  local p = corgiSpace.preferences()
  return dom.div {
    class = "corgispace-panel corgispace-ui",
    dom.h2 { dom.text(p.name) },
    corgiSpace.scene(p, true),
    not p.companion and dom.p { class = "corgispace-muted", tr("柯基已隱藏","Corgi is hidden") } or "",
    dom.button { type = "button", class = "corgispace-button", onclick = function()
      corgiSpace.setPreference("focus", not corgiSpace.preferences().focus)
    end, p.focus and tr("結束專注","End focus") or tr("開始專注","Start focus") },
    dom.button { type = "button", class = "corgispace-button", onclick = function()
      corgiSpace.openSettings()
    end, tr("陪伴設定","Companion settings") },
    corgiSpace.widthTools(),
    corgiSpace.writingOptions and corgiSpace.writingOptions() or "",
    corgiSpace.fileTools(),
    corgiSpace.sidebar and corgiSpace.sidebar() or "",
    corgiSpace.aiControls and corgiSpace.aiControls(false) or nil
  }
end

-- Optional sidebar; never auto-open or change a user's saved layout.
if view and view.define then
  view.define {
    name = "jonas.corgispace.companion",
    title = tr("功能欄","Sidebar"),
    command = "CorgiSpace: Companion",
    dock = "rhs",
    content = function() return corgiSpace.companion() end,
    refreshOnOpen = false,
    refreshOn = {"jonas.corgiSpace.preferences"}
  }
end
```

```space-style
/* All ordinary style rules are isolated to CorgiSpace widgets.
   The two theme pages contain the only global UI overrides. */
.corgispace-ui {
  box-sizing: border-box; color: var(--root-color); width: 100%; max-width: 100%; min-width: 0;
  font: 14px/1.55 system-ui, sans-serif; text-align: left; overflow-wrap: anywhere;
}
.corgispace-ui *, .corgispace-ui *::before, .corgispace-ui *::after { box-sizing: border-box; }
.corgispace-ui .corgispace-muted, .corgispace-ui .corgispace-date { color: var(--subtle-color); font-size: 12px; }
.corgispace-ui .corgispace-button, .corgispace-ui .corgispace-folder, .corgispace-ui .corgispace-note {
  font: inherit; color: var(--root-color); min-width: 0; background: var(--root-background-color);
  border: 1px solid var(--ui-surface-border-color); border-radius: 4px; padding: 9px 12px;
  cursor: pointer; text-align: left; min-height: 40px;
}
.corgispace-ui button:hover { background: var(--subtle-background-color); border-color: var(--ui-accent-color); }
.corgispace-ui button:focus-visible, .corgispace-ui summary:focus-visible { outline: 2px solid var(--ui-accent-color); outline-offset: 2px; }
.corgispace-ui h1 { font-size: clamp(26px, 4vw, 38px); letter-spacing: -.035em; line-height: 1.15; margin: 0 0 8px; }
.corgispace-ui h2 { font-size: 17px; font-weight: 650; margin: 24px 0 10px; }
.corgispace-ui h2::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 9px; background: var(--ui-accent-color); box-shadow: 3px 3px 0 var(--ui-surface-border-color); }
.corgispace-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(230px, 1.2fr); align-items: center; gap: 16px; padding-bottom: 18px; border-bottom: 1px solid var(--ui-surface-border-color); }
.corgispace-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
.corgispace-stats { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; margin: 0; min-width: 0; }
.corgispace-stat { background: var(--panel-background-color); padding: 14px; border: 1px solid var(--ui-surface-border-color); border-left: 3px solid var(--ui-accent-color); border-radius: 4px; }
.corgispace-stat strong { display: block; font: 650 28px/1.4 ui-monospace, monospace; }
.corgispace-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,145px),1fr)); gap: 8px; }
.corgispace-ui .corgispace-folder { display: flex; flex-direction: column; gap: 4px; min-height: 94px; }
.corgispace-folder::before { content: ""; width: 18px; height: 13px; background: var(--ui-accent-color); clip-path: polygon(0 0,40% 0,50% 25%,100% 25%,100% 100%,0 100%); }
.corgispace-list { border: 1px solid var(--ui-surface-border-color); border-radius: 4px; overflow: hidden; }
.corgispace-ui .corgispace-note { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 10px; min-height: 52px; border: 0; border-bottom: 1px solid var(--ui-surface-border-color); border-radius: 0; }
.corgispace-ui .corgispace-note:last-child { border-bottom: 0; }
.corgispace-note-text { display: flex; flex-direction: column; min-width: 0; }
.corgispace-date { white-space: nowrap; }
.corgispace-empty { padding: 10px; }
.corgispace-panel { padding: 8px; }
.corgispace-panel h2 { margin-top: 4px; }
.corgispace-panel .corgispace-button { display: block; width: 100%; margin-top: 8px; }
.corgispace-settings { max-width: 620px; }
.corgispace-setting { display: flex; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--ui-surface-border-color); padding: 9px 0; }
.corgispace-setting .corgispace-muted { display: block; }

/* Original pixel room. CSS shapes and pixel shadows: no external assets. */
.corgispace-scene {
  position: relative; isolation: isolate; width: 100%; min-width: 0; height: 166px; overflow: hidden;
  --cs-wall: #d8e3ee; --cs-floor: #a0b3c8; --cs-edge: #647b93; --cs-sky: #b9d5eb; --cs-wood: #8195ab;
  background: linear-gradient(var(--cs-wall) 0 76%,var(--cs-floor) 76%); border: 1px solid var(--corgispace-room-border,var(--ui-surface-border-color)); border-radius: 4px;
}
.corgispace-night { --cs-wall: #253346; --cs-floor: #364b62; --cs-edge: #536b86; --cs-sky: #384c72; --cs-wood: #526980; }
.corgispace-room { position: absolute; inset: 0; pointer-events: none; }
.corgispace-room span { position: absolute; display: block; }
.corgispace-window { width: 54px; height: 42px; left: 12px; top: 11px; border: 4px solid var(--cs-edge); background: var(--cs-sky); box-shadow: 3px 3px 0 #0002; }
.corgispace-window::before { content: ""; position: absolute; top: 5px; right: 6px; width: 10px; height: 10px; background: #f2f7ff; }
.corgispace-night .corgispace-window::before { width: 8px; height: 8px; background: #dfebff; box-shadow: -17px 11px 0 -3px #b7d2ef, -7px 19px 0 -3px #b7d2ef; }
.corgispace-window::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to right,transparent 46%,var(--cs-edge) 46% 54%,transparent 54%),linear-gradient(to bottom,transparent 45%,var(--cs-edge) 45% 55%,transparent 55%); }
.corgispace-desk { width: 78px; height: 8px; top: 73px; right: 12px; background: var(--cs-wood); box-shadow: 0 4px 0 var(--cs-edge); }
.corgispace-desk::before { content: ""; position: absolute; top: 12px; left: 6px; width: 5px; height: 40px; background: var(--cs-edge); box-shadow: 61px 0 var(--cs-edge); }
.corgispace-desk::after { content: ""; position: absolute; bottom: 8px; left: 8px; width: 33px; height: 25px; background: #243a50; border: 3px solid #42566e; box-shadow: 0 4px 0 -1px #42566e; }
.corgispace-lamp { right: 18px; top: 44px; width: 17px; height: 13px; background: #8caed2; clip-path: polygon(25% 0,75% 0,100% 100%,0 100%); }
.corgispace-night .corgispace-lamp { background: #e3f1ff; filter: drop-shadow(0 0 5px #a5cbf5); }
.corgispace-plant { left: 15px; top: 88px; width: 18px; height: 16px; background: #6d87a5; clip-path: polygon(0 0,100% 0,80% 100%,20% 100%); }
.corgispace-plant::before { content: ""; position: absolute; left: 7px; top: 0; height: 3px; width: 3px; background: #62979e; }
.corgispace-plant { box-shadow: 0 0 0 #0000; overflow: visible; }
.corgispace-room::before { content: ""; position: absolute; left: 23px; top: 72px; width: 4px; height: 16px; background: #5c8a97; box-shadow: -7px -5px 0 2px #81aeb2, 7px -8px 0 2px #6b9caa, 2px 0 0 2px #5c8a97; }
.corgispace-mug { right: 33px; top: 63px; width: 10px; height: 10px; background: #d1e0f0; box-shadow: 3px 2px 0 -1px #d1e0f0; }
.corgispace-steam { right: 37px; top: 52px; width: 2px; height: 7px; background: #f3f8ff; opacity: .6; }
.corgispace-bed { left: 12px; bottom: 9px; height: 14px; width: 62px; border: 4px solid #6f86a3; background: #aebfd7; border-radius: 5px 5px 2px 2px; }
.corgispace-ball { bottom: 12px; right: 15px; width: 11px; height: 11px; background: #597ea9; clip-path: polygon(25% 0,75% 0,100% 25%,100% 75%,75% 100%,25% 100%,0 75%,0 25%); }
.corgispace-pet-toggle { position: absolute; bottom: 21px; left: 50%; transform: translateX(-50%); margin: 0; }
.corgispace-pet { list-style: none; width: 84px; height: 56px; display: block; position: relative; padding: 0; cursor: pointer; }
.corgispace-pet::-webkit-details-marker { display: none; }
.corgispace-pet::marker { content: ""; }
.corgispace-dog { position: absolute; top: 5px; left: 3px; width: 3px; height: 3px; background: transparent; box-shadow: var(--cs-dog-idle); }
.corgispace-pet-spark { position: absolute; left: 50%; bottom: 63px; width: 14px; height: 14px; transform: translateX(-50%); background: #9cc5f1; clip-path: polygon(0 14%,14% 14%,14% 0,43% 0,43% 14%,57% 14%,57% 0,86% 0,86% 14%,100% 14%,100% 43%,86% 43%,86% 57%,57% 86%,57% 100%,43% 100%,43% 86%,14% 57%,14% 43%,0 43%); pointer-events: none; }
.corgispace-panel .corgispace-scene { height: 160px; }
.corgispace-motion-gentle .corgispace-dog { animation: corgispace-routine 30s steps(1,end) infinite; }
.corgispace-motion-active .corgispace-dog { animation: corgispace-routine 12s steps(1,end) infinite; }
.corgispace-motion-gentle .corgispace-steam, .corgispace-motion-active .corgispace-steam { animation: corgispace-steam 5s steps(4,end) infinite; }
.corgispace-motion-gentle .corgispace-pet-toggle[open] .corgispace-dog, .corgispace-motion-active .corgispace-pet-toggle[open] .corgispace-dog { animation: corgispace-hop .55s steps(4,end) 1; }
@keyframes corgispace-routine {
  0%,35%,39%,65%,100% { box-shadow: var(--cs-dog-idle); transform: translateX(0); }
  36%,38% { box-shadow: var(--cs-dog-blink); transform: translateX(0); }
  42%,48%,54% { box-shadow: var(--cs-dog-step); transform: translateX(6px); }
  45%,51%,57% { box-shadow: var(--cs-dog-idle); transform: translateX(12px); }
  68%,95% { box-shadow: var(--cs-dog-sleep); transform: translateX(-6px); }
}
@keyframes corgispace-hop { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-15px); } }
@keyframes corgispace-steam { 0%,100% { opacity: 0; transform: translateY(0); } 40% { opacity: .7; } 85% { opacity: 0; transform: translateY(-8px); } }
@media (max-width: 650px) {
  .corgispace-hero { grid-template-columns: minmax(0,1fr); }
  .corgispace-actions .corgispace-button { min-height: 44px; flex: 1 1 40%; }
  .corgispace-scene { height: 156px; }
}
@media (max-width: 430px) {
  .corgispace-ui .corgispace-note { flex-wrap: wrap; gap: 4px; }
  .corgispace-note-text { flex-basis: 100%; }
  .corgispace-panel .corgispace-scene { height: 120px; }
  .corgispace-panel .corgispace-desk { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .corgispace-ui *, .corgispace-ui *::before, .corgispace-ui *::after { animation: none !important; transition: none !important; }
}
.corgispace-dog {
  --cs-dog-idle: 51px 0px 0 #503b2e, 45px 3px 0 #503b2e, 48px 3px 0 #503b2e, 51px 3px 0 #503b2e, 63px 3px 0 #503b2e, 45px 6px 0 #503b2e, 48px 6px 0 #cf8b4d, 51px 6px 0 #cf8b4d, 54px 6px 0 #503b2e, 60px 6px 0 #503b2e, 63px 6px 0 #503b2e, 66px 6px 0 #503b2e, 69px 6px 0 #503b2e, 45px 9px 0 #503b2e, 48px 9px 0 #d88c79, 51px 9px 0 #d88c79, 54px 9px 0 #503b2e, 60px 9px 0 #503b2e, 63px 9px 0 #cf8b4d, 66px 9px 0 #cf8b4d, 69px 9px 0 #503b2e, 45px 12px 0 #503b2e, 48px 12px 0 #d88c79, 51px 12px 0 #d88c79, 54px 12px 0 #cf8b4d, 57px 12px 0 #503b2e, 60px 12px 0 #cf8b4d, 63px 12px 0 #d88c79, 66px 12px 0 #cf8b4d, 69px 12px 0 #503b2e, 9px 15px 0 #503b2e, 45px 15px 0 #503b2e, 48px 15px 0 #cf8b4d, 51px 15px 0 #cf8b4d, 54px 15px 0 #cf8b4d, 57px 15px 0 #cf8b4d, 60px 15px 0 #cf8b4d, 63px 15px 0 #cf8b4d, 66px 15px 0 #cf8b4d, 69px 15px 0 #503b2e, 6px 18px 0 #503b2e, 9px 18px 0 #cf8b4d, 12px 18px 0 #503b2e, 42px 18px 0 #503b2e, 45px 18px 0 #503b2e, 48px 18px 0 #cf8b4d, 51px 18px 0 #cf8b4d, 54px 18px 0 #cf8b4d, 57px 18px 0 #cf8b4d, 60px 18px 0 #cf8b4d, 63px 18px 0 #cf8b4d, 66px 18px 0 #cf8b4d, 69px 18px 0 #503b2e, 3px 21px 0 #503b2e, 6px 21px 0 #cf8b4d, 9px 21px 0 #cf8b4d, 12px 21px 0 #cf8b4d, 15px 21px 0 #503b2e, 18px 21px 0 #503b2e, 21px 21px 0 #503b2e, 24px 21px 0 #503b2e, 27px 21px 0 #503b2e, 30px 21px 0 #503b2e, 33px 21px 0 #503b2e, 36px 21px 0 #503b2e, 39px 21px 0 #503b2e, 42px 21px 0 #503b2e, 45px 21px 0 #cf8b4d, 48px 21px 0 #fff0d7, 51px 21px 0 #fff0d7, 54px 21px 0 #fff0d7, 57px 21px 0 #cf8b4d, 60px 21px 0 #cf8b4d, 63px 21px 0 #503b2e, 66px 21px 0 #cf8b4d, 69px 21px 0 #503b2e, 72px 21px 0 #503b2e, 3px 24px 0 #503b2e, 6px 24px 0 #cf8b4d, 9px 24px 0 #cf8b4d, 12px 24px 0 #cf8b4d, 15px 24px 0 #cf8b4d, 18px 24px 0 #e9ac66, 21px 24px 0 #e9ac66, 24px 24px 0 #e9ac66, 27px 24px 0 #e9ac66, 30px 24px 0 #e9ac66, 33px 24px 0 #e9ac66, 36px 24px 0 #e9ac66, 39px 24px 0 #e9ac66, 42px 24px 0 #e9ac66, 45px 24px 0 #cf8b4d, 48px 24px 0 #fff0d7, 51px 24px 0 #fff0d7, 54px 24px 0 #fff0d7, 57px 24px 0 #fff0d7, 60px 24px 0 #cf8b4d, 63px 24px 0 #cf8b4d, 66px 24px 0 #cf8b4d, 69px 24px 0 #cf8b4d, 72px 24px 0 #cf8b4d, 75px 24px 0 #503b2e, 6px 27px 0 #503b2e, 9px 27px 0 #cf8b4d, 12px 27px 0 #cf8b4d, 15px 27px 0 #cf8b4d, 18px 27px 0 #e9ac66, 21px 27px 0 #e9ac66, 24px 27px 0 #e9ac66, 27px 27px 0 #e9ac66, 30px 27px 0 #e9ac66, 33px 27px 0 #e9ac66, 36px 27px 0 #e9ac66, 39px 27px 0 #e9ac66, 42px 27px 0 #e9ac66, 45px 27px 0 #fff0d7, 48px 27px 0 #fff0d7, 51px 27px 0 #fff0d7, 54px 27px 0 #fff0d7, 57px 27px 0 #fff0d7, 60px 27px 0 #fff0d7, 63px 27px 0 #fff0d7, 66px 27px 0 #fff0d7, 69px 27px 0 #fff0d7, 72px 27px 0 #503b2e, 75px 27px 0 #503b2e, 6px 30px 0 #503b2e, 9px 30px 0 #cf8b4d, 12px 30px 0 #cf8b4d, 15px 30px 0 #cf8b4d, 18px 30px 0 #e9ac66, 21px 30px 0 #e9ac66, 24px 30px 0 #e9ac66, 27px 30px 0 #e9ac66, 30px 30px 0 #e9ac66, 33px 30px 0 #e9ac66, 36px 30px 0 #e9ac66, 39px 30px 0 #e9ac66, 42px 30px 0 #e9ac66, 45px 30px 0 #fff0d7, 48px 30px 0 #fff0d7, 51px 30px 0 #fff0d7, 54px 30px 0 #fff0d7, 57px 30px 0 #fff0d7, 60px 30px 0 #fff0d7, 63px 30px 0 #fff0d7, 66px 30px 0 #fff0d7, 69px 30px 0 #fff0d7, 72px 30px 0 #fff0d7, 75px 30px 0 #503b2e, 6px 33px 0 #503b2e, 9px 33px 0 #503b2e, 12px 33px 0 #503b2e, 15px 33px 0 #cf8b4d, 18px 33px 0 #cf8b4d, 21px 33px 0 #cf8b4d, 24px 33px 0 #fff0d7, 27px 33px 0 #fff0d7, 30px 33px 0 #fff0d7, 33px 33px 0 #fff0d7, 36px 33px 0 #fff0d7, 39px 33px 0 #fff0d7, 42px 33px 0 #cf8b4d, 45px 33px 0 #fff0d7, 48px 33px 0 #fff0d7, 51px 33px 0 #fff0d7, 54px 33px 0 #fff0d7, 57px 33px 0 #fff0d7, 60px 33px 0 #fff0d7, 63px 33px 0 #fff0d7, 66px 33px 0 #503b2e, 69px 33px 0 #503b2e, 72px 33px 0 #503b2e, 75px 33px 0 #503b2e, 12px 36px 0 #503b2e, 15px 36px 0 #fff0d7, 18px 36px 0 #fff0d7, 21px 36px 0 #503b2e, 24px 36px 0 #fff0d7, 27px 36px 0 #fff0d7, 30px 36px 0 #fff0d7, 33px 36px 0 #fff0d7, 36px 36px 0 #fff0d7, 39px 36px 0 #fff0d7, 42px 36px 0 #cf8b4d, 45px 36px 0 #fff0d7, 48px 36px 0 #fff0d7, 51px 36px 0 #fff0d7, 54px 36px 0 #fff0d7, 57px 36px 0 #503b2e, 60px 36px 0 #503b2e, 63px 36px 0 #503b2e, 66px 36px 0 #503b2e, 12px 39px 0 #503b2e, 15px 39px 0 #fff0d7, 18px 39px 0 #fff0d7, 21px 39px 0 #503b2e, 24px 39px 0 #503b2e, 48px 39px 0 #503b2e, 51px 39px 0 #fff0d7, 54px 39px 0 #fff0d7, 57px 39px 0 #503b2e, 60px 39px 0 #503b2e, 12px 42px 0 #503b2e, 15px 42px 0 #fff0d7, 18px 42px 0 #fff0d7, 21px 42px 0 #503b2e, 48px 42px 0 #503b2e, 51px 42px 0 #fff0d7, 54px 42px 0 #fff0d7, 57px 42px 0 #503b2e, 12px 45px 0 #503b2e, 15px 45px 0 #503b2e, 18px 45px 0 #503b2e, 21px 45px 0 #503b2e, 48px 45px 0 #503b2e, 51px 45px 0 #503b2e, 54px 45px 0 #503b2e, 57px 45px 0 #503b2e;
  --cs-dog-blink: 51px 0px 0 #503b2e, 45px 3px 0 #503b2e, 48px 3px 0 #503b2e, 51px 3px 0 #503b2e, 63px 3px 0 #503b2e, 45px 6px 0 #503b2e, 48px 6px 0 #cf8b4d, 51px 6px 0 #cf8b4d, 54px 6px 0 #503b2e, 60px 6px 0 #503b2e, 63px 6px 0 #503b2e, 66px 6px 0 #503b2e, 69px 6px 0 #503b2e, 45px 9px 0 #503b2e, 48px 9px 0 #d88c79, 51px 9px 0 #d88c79, 54px 9px 0 #503b2e, 60px 9px 0 #503b2e, 63px 9px 0 #cf8b4d, 66px 9px 0 #cf8b4d, 69px 9px 0 #503b2e, 45px 12px 0 #503b2e, 48px 12px 0 #d88c79, 51px 12px 0 #d88c79, 54px 12px 0 #cf8b4d, 57px 12px 0 #503b2e, 60px 12px 0 #cf8b4d, 63px 12px 0 #d88c79, 66px 12px 0 #cf8b4d, 69px 12px 0 #503b2e, 9px 15px 0 #503b2e, 45px 15px 0 #503b2e, 48px 15px 0 #cf8b4d, 51px 15px 0 #cf8b4d, 54px 15px 0 #cf8b4d, 57px 15px 0 #cf8b4d, 60px 15px 0 #cf8b4d, 63px 15px 0 #cf8b4d, 66px 15px 0 #cf8b4d, 69px 15px 0 #503b2e, 6px 18px 0 #503b2e, 9px 18px 0 #cf8b4d, 12px 18px 0 #503b2e, 42px 18px 0 #503b2e, 45px 18px 0 #503b2e, 48px 18px 0 #cf8b4d, 51px 18px 0 #cf8b4d, 54px 18px 0 #cf8b4d, 57px 18px 0 #cf8b4d, 60px 18px 0 #cf8b4d, 63px 18px 0 #cf8b4d, 66px 18px 0 #cf8b4d, 69px 18px 0 #503b2e, 3px 21px 0 #503b2e, 6px 21px 0 #cf8b4d, 9px 21px 0 #cf8b4d, 12px 21px 0 #cf8b4d, 15px 21px 0 #503b2e, 18px 21px 0 #503b2e, 21px 21px 0 #503b2e, 24px 21px 0 #503b2e, 27px 21px 0 #503b2e, 30px 21px 0 #503b2e, 33px 21px 0 #503b2e, 36px 21px 0 #503b2e, 39px 21px 0 #503b2e, 42px 21px 0 #503b2e, 45px 21px 0 #cf8b4d, 48px 21px 0 #fff0d7, 51px 21px 0 #fff0d7, 54px 21px 0 #fff0d7, 57px 21px 0 #cf8b4d, 60px 21px 0 #503b2e, 63px 21px 0 #503b2e, 66px 21px 0 #cf8b4d, 69px 21px 0 #503b2e, 72px 21px 0 #503b2e, 3px 24px 0 #503b2e, 6px 24px 0 #cf8b4d, 9px 24px 0 #cf8b4d, 12px 24px 0 #cf8b4d, 15px 24px 0 #cf8b4d, 18px 24px 0 #e9ac66, 21px 24px 0 #e9ac66, 24px 24px 0 #e9ac66, 27px 24px 0 #e9ac66, 30px 24px 0 #e9ac66, 33px 24px 0 #e9ac66, 36px 24px 0 #e9ac66, 39px 24px 0 #e9ac66, 42px 24px 0 #e9ac66, 45px 24px 0 #cf8b4d, 48px 24px 0 #fff0d7, 51px 24px 0 #fff0d7, 54px 24px 0 #fff0d7, 57px 24px 0 #fff0d7, 60px 24px 0 #cf8b4d, 63px 24px 0 #cf8b4d, 66px 24px 0 #cf8b4d, 69px 24px 0 #cf8b4d, 72px 24px 0 #cf8b4d, 75px 24px 0 #503b2e, 6px 27px 0 #503b2e, 9px 27px 0 #cf8b4d, 12px 27px 0 #cf8b4d, 15px 27px 0 #cf8b4d, 18px 27px 0 #e9ac66, 21px 27px 0 #e9ac66, 24px 27px 0 #e9ac66, 27px 27px 0 #e9ac66, 30px 27px 0 #e9ac66, 33px 27px 0 #e9ac66, 36px 27px 0 #e9ac66, 39px 27px 0 #e9ac66, 42px 27px 0 #e9ac66, 45px 27px 0 #fff0d7, 48px 27px 0 #fff0d7, 51px 27px 0 #fff0d7, 54px 27px 0 #fff0d7, 57px 27px 0 #fff0d7, 60px 27px 0 #fff0d7, 63px 27px 0 #fff0d7, 66px 27px 0 #fff0d7, 69px 27px 0 #fff0d7, 72px 27px 0 #503b2e, 75px 27px 0 #503b2e, 6px 30px 0 #503b2e, 9px 30px 0 #cf8b4d, 12px 30px 0 #cf8b4d, 15px 30px 0 #cf8b4d, 18px 30px 0 #e9ac66, 21px 30px 0 #e9ac66, 24px 30px 0 #e9ac66, 27px 30px 0 #e9ac66, 30px 30px 0 #e9ac66, 33px 30px 0 #e9ac66, 36px 30px 0 #e9ac66, 39px 30px 0 #e9ac66, 42px 30px 0 #e9ac66, 45px 30px 0 #fff0d7, 48px 30px 0 #fff0d7, 51px 30px 0 #fff0d7, 54px 30px 0 #fff0d7, 57px 30px 0 #fff0d7, 60px 30px 0 #fff0d7, 63px 30px 0 #fff0d7, 66px 30px 0 #fff0d7, 69px 30px 0 #fff0d7, 72px 30px 0 #fff0d7, 75px 30px 0 #503b2e, 6px 33px 0 #503b2e, 9px 33px 0 #503b2e, 12px 33px 0 #503b2e, 15px 33px 0 #cf8b4d, 18px 33px 0 #cf8b4d, 21px 33px 0 #cf8b4d, 24px 33px 0 #fff0d7, 27px 33px 0 #fff0d7, 30px 33px 0 #fff0d7, 33px 33px 0 #fff0d7, 36px 33px 0 #fff0d7, 39px 33px 0 #fff0d7, 42px 33px 0 #cf8b4d, 45px 33px 0 #fff0d7, 48px 33px 0 #fff0d7, 51px 33px 0 #fff0d7, 54px 33px 0 #fff0d7, 57px 33px 0 #fff0d7, 60px 33px 0 #fff0d7, 63px 33px 0 #fff0d7, 66px 33px 0 #503b2e, 69px 33px 0 #503b2e, 72px 33px 0 #503b2e, 75px 33px 0 #503b2e, 12px 36px 0 #503b2e, 15px 36px 0 #fff0d7, 18px 36px 0 #fff0d7, 21px 36px 0 #503b2e, 24px 36px 0 #fff0d7, 27px 36px 0 #fff0d7, 30px 36px 0 #fff0d7, 33px 36px 0 #fff0d7, 36px 36px 0 #fff0d7, 39px 36px 0 #fff0d7, 42px 36px 0 #cf8b4d, 45px 36px 0 #fff0d7, 48px 36px 0 #fff0d7, 51px 36px 0 #fff0d7, 54px 36px 0 #fff0d7, 57px 36px 0 #503b2e, 60px 36px 0 #503b2e, 63px 36px 0 #503b2e, 66px 36px 0 #503b2e, 12px 39px 0 #503b2e, 15px 39px 0 #fff0d7, 18px 39px 0 #fff0d7, 21px 39px 0 #503b2e, 24px 39px 0 #503b2e, 48px 39px 0 #503b2e, 51px 39px 0 #fff0d7, 54px 39px 0 #fff0d7, 57px 39px 0 #503b2e, 60px 39px 0 #503b2e, 12px 42px 0 #503b2e, 15px 42px 0 #fff0d7, 18px 42px 0 #fff0d7, 21px 42px 0 #503b2e, 48px 42px 0 #503b2e, 51px 42px 0 #fff0d7, 54px 42px 0 #fff0d7, 57px 42px 0 #503b2e, 12px 45px 0 #503b2e, 15px 45px 0 #503b2e, 18px 45px 0 #503b2e, 21px 45px 0 #503b2e, 48px 45px 0 #503b2e, 51px 45px 0 #503b2e, 54px 45px 0 #503b2e, 57px 45px 0 #503b2e;
  --cs-dog-step: 51px 0px 0 #503b2e, 45px 3px 0 #503b2e, 48px 3px 0 #503b2e, 51px 3px 0 #503b2e, 63px 3px 0 #503b2e, 45px 6px 0 #503b2e, 48px 6px 0 #cf8b4d, 51px 6px 0 #cf8b4d, 54px 6px 0 #503b2e, 60px 6px 0 #503b2e, 63px 6px 0 #503b2e, 66px 6px 0 #503b2e, 69px 6px 0 #503b2e, 45px 9px 0 #503b2e, 48px 9px 0 #d88c79, 51px 9px 0 #d88c79, 54px 9px 0 #503b2e, 60px 9px 0 #503b2e, 63px 9px 0 #cf8b4d, 66px 9px 0 #cf8b4d, 69px 9px 0 #503b2e, 45px 12px 0 #503b2e, 48px 12px 0 #d88c79, 51px 12px 0 #d88c79, 54px 12px 0 #cf8b4d, 57px 12px 0 #503b2e, 60px 12px 0 #cf8b4d, 63px 12px 0 #d88c79, 66px 12px 0 #cf8b4d, 69px 12px 0 #503b2e, 9px 15px 0 #503b2e, 45px 15px 0 #503b2e, 48px 15px 0 #cf8b4d, 51px 15px 0 #cf8b4d, 54px 15px 0 #cf8b4d, 57px 15px 0 #cf8b4d, 60px 15px 0 #cf8b4d, 63px 15px 0 #cf8b4d, 66px 15px 0 #cf8b4d, 69px 15px 0 #503b2e, 6px 18px 0 #503b2e, 9px 18px 0 #cf8b4d, 12px 18px 0 #503b2e, 42px 18px 0 #503b2e, 45px 18px 0 #503b2e, 48px 18px 0 #cf8b4d, 51px 18px 0 #cf8b4d, 54px 18px 0 #cf8b4d, 57px 18px 0 #cf8b4d, 60px 18px 0 #cf8b4d, 63px 18px 0 #cf8b4d, 66px 18px 0 #cf8b4d, 69px 18px 0 #503b2e, 3px 21px 0 #503b2e, 6px 21px 0 #cf8b4d, 9px 21px 0 #cf8b4d, 12px 21px 0 #cf8b4d, 15px 21px 0 #503b2e, 18px 21px 0 #503b2e, 21px 21px 0 #503b2e, 24px 21px 0 #503b2e, 27px 21px 0 #503b2e, 30px 21px 0 #503b2e, 33px 21px 0 #503b2e, 36px 21px 0 #503b2e, 39px 21px 0 #503b2e, 42px 21px 0 #503b2e, 45px 21px 0 #cf8b4d, 48px 21px 0 #fff0d7, 51px 21px 0 #fff0d7, 54px 21px 0 #fff0d7, 57px 21px 0 #cf8b4d, 60px 21px 0 #cf8b4d, 63px 21px 0 #503b2e, 66px 21px 0 #cf8b4d, 69px 21px 0 #503b2e, 72px 21px 0 #503b2e, 3px 24px 0 #503b2e, 6px 24px 0 #cf8b4d, 9px 24px 0 #cf8b4d, 12px 24px 0 #cf8b4d, 15px 24px 0 #cf8b4d, 18px 24px 0 #e9ac66, 21px 24px 0 #e9ac66, 24px 24px 0 #e9ac66, 27px 24px 0 #e9ac66, 30px 24px 0 #e9ac66, 33px 24px 0 #e9ac66, 36px 24px 0 #e9ac66, 39px 24px 0 #e9ac66, 42px 24px 0 #e9ac66, 45px 24px 0 #cf8b4d, 48px 24px 0 #fff0d7, 51px 24px 0 #fff0d7, 54px 24px 0 #fff0d7, 57px 24px 0 #fff0d7, 60px 24px 0 #cf8b4d, 63px 24px 0 #cf8b4d, 66px 24px 0 #cf8b4d, 69px 24px 0 #cf8b4d, 72px 24px 0 #cf8b4d, 75px 24px 0 #503b2e, 6px 27px 0 #503b2e, 9px 27px 0 #cf8b4d, 12px 27px 0 #cf8b4d, 15px 27px 0 #cf8b4d, 18px 27px 0 #e9ac66, 21px 27px 0 #e9ac66, 24px 27px 0 #e9ac66, 27px 27px 0 #e9ac66, 30px 27px 0 #e9ac66, 33px 27px 0 #e9ac66, 36px 27px 0 #e9ac66, 39px 27px 0 #e9ac66, 42px 27px 0 #e9ac66, 45px 27px 0 #fff0d7, 48px 27px 0 #fff0d7, 51px 27px 0 #fff0d7, 54px 27px 0 #fff0d7, 57px 27px 0 #fff0d7, 60px 27px 0 #fff0d7, 63px 27px 0 #fff0d7, 66px 27px 0 #fff0d7, 69px 27px 0 #fff0d7, 72px 27px 0 #503b2e, 75px 27px 0 #503b2e, 6px 30px 0 #503b2e, 9px 30px 0 #cf8b4d, 12px 30px 0 #cf8b4d, 15px 30px 0 #cf8b4d, 18px 30px 0 #e9ac66, 21px 30px 0 #e9ac66, 24px 30px 0 #e9ac66, 27px 30px 0 #e9ac66, 30px 30px 0 #e9ac66, 33px 30px 0 #e9ac66, 36px 30px 0 #e9ac66, 39px 30px 0 #e9ac66, 42px 30px 0 #e9ac66, 45px 30px 0 #fff0d7, 48px 30px 0 #fff0d7, 51px 30px 0 #fff0d7, 54px 30px 0 #fff0d7, 57px 30px 0 #fff0d7, 60px 30px 0 #fff0d7, 63px 30px 0 #fff0d7, 66px 30px 0 #fff0d7, 69px 30px 0 #fff0d7, 72px 30px 0 #fff0d7, 75px 30px 0 #503b2e, 6px 33px 0 #503b2e, 9px 33px 0 #503b2e, 12px 33px 0 #503b2e, 15px 33px 0 #cf8b4d, 18px 33px 0 #cf8b4d, 21px 33px 0 #cf8b4d, 24px 33px 0 #fff0d7, 27px 33px 0 #fff0d7, 30px 33px 0 #fff0d7, 33px 33px 0 #fff0d7, 36px 33px 0 #fff0d7, 39px 33px 0 #fff0d7, 42px 33px 0 #cf8b4d, 45px 33px 0 #fff0d7, 48px 33px 0 #fff0d7, 51px 33px 0 #fff0d7, 54px 33px 0 #fff0d7, 57px 33px 0 #fff0d7, 60px 33px 0 #fff0d7, 63px 33px 0 #fff0d7, 66px 33px 0 #503b2e, 69px 33px 0 #503b2e, 72px 33px 0 #503b2e, 75px 33px 0 #503b2e, 12px 36px 0 #503b2e, 15px 36px 0 #fff0d7, 18px 36px 0 #fff0d7, 21px 36px 0 #fff0d7, 24px 36px 0 #fff0d7, 27px 36px 0 #fff0d7, 30px 36px 0 #fff0d7, 33px 36px 0 #fff0d7, 36px 36px 0 #fff0d7, 39px 36px 0 #fff0d7, 42px 36px 0 #cf8b4d, 45px 36px 0 #fff0d7, 48px 36px 0 #fff0d7, 51px 36px 0 #fff0d7, 54px 36px 0 #fff0d7, 57px 36px 0 #503b2e, 60px 36px 0 #503b2e, 63px 36px 0 #503b2e, 66px 36px 0 #503b2e, 12px 39px 0 #503b2e, 15px 39px 0 #fff0d7, 18px 39px 0 #fff0d7, 21px 39px 0 #fff0d7, 24px 39px 0 #503b2e, 48px 39px 0 #fff0d7, 51px 39px 0 #fff0d7, 54px 39px 0 #fff0d7, 57px 39px 0 #503b2e, 60px 39px 0 #503b2e, 12px 42px 0 #503b2e, 15px 42px 0 #fff0d7, 18px 42px 0 #fff0d7, 21px 42px 0 #fff0d7, 48px 42px 0 #503b2e, 51px 42px 0 #503b2e, 54px 42px 0 #503b2e, 57px 42px 0 #503b2e, 12px 45px 0 #503b2e, 15px 45px 0 #503b2e, 18px 45px 0 #503b2e, 21px 45px 0 #503b2e, 48px 45px 0 #503b2e, 51px 45px 0 #503b2e, 54px 45px 0 #503b2e, 57px 45px 0 #503b2e;
  --cs-dog-sleep: 57px 9px 0 #503b2e, 54px 12px 0 #503b2e, 57px 12px 0 #503b2e, 60px 12px 0 #503b2e, 51px 15px 0 #503b2e, 54px 15px 0 #503b2e, 57px 15px 0 #e9ac66, 60px 15px 0 #503b2e, 48px 18px 0 #503b2e, 51px 18px 0 #503b2e, 54px 18px 0 #e9ac66, 57px 18px 0 #e9ac66, 60px 18px 0 #e9ac66, 63px 18px 0 #503b2e, 12px 21px 0 #503b2e, 15px 21px 0 #503b2e, 18px 21px 0 #503b2e, 21px 21px 0 #503b2e, 24px 21px 0 #503b2e, 27px 21px 0 #503b2e, 30px 21px 0 #503b2e, 33px 21px 0 #503b2e, 36px 21px 0 #503b2e, 39px 21px 0 #503b2e, 42px 21px 0 #503b2e, 45px 21px 0 #503b2e, 48px 21px 0 #503b2e, 51px 21px 0 #e9ac66, 54px 21px 0 #e9ac66, 57px 21px 0 #e9ac66, 60px 21px 0 #e9ac66, 63px 21px 0 #503b2e, 66px 21px 0 #503b2e, 69px 21px 0 #503b2e, 72px 21px 0 #503b2e, 9px 24px 0 #503b2e, 12px 24px 0 #cf8b4d, 15px 24px 0 #cf8b4d, 18px 24px 0 #cf8b4d, 21px 24px 0 #cf8b4d, 24px 24px 0 #cf8b4d, 27px 24px 0 #cf8b4d, 30px 24px 0 #cf8b4d, 33px 24px 0 #cf8b4d, 36px 24px 0 #cf8b4d, 39px 24px 0 #cf8b4d, 42px 24px 0 #cf8b4d, 45px 24px 0 #cf8b4d, 48px 24px 0 #cf8b4d, 51px 24px 0 #e9ac66, 54px 24px 0 #e9ac66, 57px 24px 0 #e9ac66, 60px 24px 0 #e9ac66, 63px 24px 0 #e9ac66, 66px 24px 0 #e9ac66, 69px 24px 0 #e9ac66, 72px 24px 0 #503b2e, 9px 27px 0 #503b2e, 12px 27px 0 #cf8b4d, 15px 27px 0 #cf8b4d, 18px 27px 0 #e9ac66, 21px 27px 0 #e9ac66, 24px 27px 0 #e9ac66, 27px 27px 0 #e9ac66, 30px 27px 0 #e9ac66, 33px 27px 0 #e9ac66, 36px 27px 0 #e9ac66, 39px 27px 0 #e9ac66, 42px 27px 0 #e9ac66, 45px 27px 0 #e9ac66, 48px 27px 0 #cf8b4d, 51px 27px 0 #e9ac66, 54px 27px 0 #e9ac66, 57px 27px 0 #e9ac66, 60px 27px 0 #503b2e, 63px 27px 0 #503b2e, 66px 27px 0 #e9ac66, 69px 27px 0 #e9ac66, 72px 27px 0 #503b2e, 75px 27px 0 #503b2e, 6px 30px 0 #503b2e, 9px 30px 0 #503b2e, 12px 30px 0 #cf8b4d, 15px 30px 0 #cf8b4d, 18px 30px 0 #e9ac66, 21px 30px 0 #e9ac66, 24px 30px 0 #e9ac66, 27px 30px 0 #e9ac66, 30px 30px 0 #e9ac66, 33px 30px 0 #e9ac66, 36px 30px 0 #e9ac66, 39px 30px 0 #e9ac66, 42px 30px 0 #e9ac66, 45px 30px 0 #e9ac66, 48px 30px 0 #e9ac66, 51px 30px 0 #e9ac66, 54px 30px 0 #e9ac66, 57px 30px 0 #fff0d7, 60px 30px 0 #fff0d7, 63px 30px 0 #fff0d7, 66px 30px 0 #fff0d7, 69px 30px 0 #fff0d7, 72px 30px 0 #503b2e, 75px 30px 0 #503b2e, 6px 33px 0 #503b2e, 9px 33px 0 #503b2e, 12px 33px 0 #cf8b4d, 15px 33px 0 #cf8b4d, 18px 33px 0 #cf8b4d, 21px 33px 0 #cf8b4d, 24px 33px 0 #cf8b4d, 27px 33px 0 #cf8b4d, 30px 33px 0 #cf8b4d, 33px 33px 0 #cf8b4d, 36px 33px 0 #cf8b4d, 39px 33px 0 #cf8b4d, 42px 33px 0 #cf8b4d, 45px 33px 0 #cf8b4d, 48px 33px 0 #e9ac66, 51px 33px 0 #e9ac66, 54px 33px 0 #e9ac66, 57px 33px 0 #fff0d7, 60px 33px 0 #fff0d7, 63px 33px 0 #fff0d7, 66px 33px 0 #fff0d7, 69px 33px 0 #fff0d7, 72px 33px 0 #503b2e, 75px 33px 0 #503b2e, 6px 36px 0 #503b2e, 9px 36px 0 #503b2e, 12px 36px 0 #cf8b4d, 15px 36px 0 #cf8b4d, 18px 36px 0 #cf8b4d, 21px 36px 0 #fff0d7, 24px 36px 0 #fff0d7, 27px 36px 0 #fff0d7, 30px 36px 0 #fff0d7, 33px 36px 0 #fff0d7, 36px 36px 0 #fff0d7, 39px 36px 0 #fff0d7, 42px 36px 0 #fff0d7, 45px 36px 0 #fff0d7, 48px 36px 0 #fff0d7, 51px 36px 0 #e9ac66, 54px 36px 0 #e9ac66, 57px 36px 0 #fff0d7, 60px 36px 0 #fff0d7, 63px 36px 0 #fff0d7, 66px 36px 0 #fff0d7, 69px 36px 0 #fff0d7, 72px 36px 0 #503b2e, 12px 39px 0 #503b2e, 15px 39px 0 #503b2e, 18px 39px 0 #503b2e, 21px 39px 0 #503b2e, 24px 39px 0 #503b2e, 27px 39px 0 #503b2e, 30px 39px 0 #503b2e, 33px 39px 0 #503b2e, 36px 39px 0 #503b2e, 39px 39px 0 #503b2e, 42px 39px 0 #503b2e, 45px 39px 0 #503b2e, 48px 39px 0 #503b2e, 51px 39px 0 #503b2e, 54px 39px 0 #503b2e, 57px 39px 0 #503b2e, 60px 39px 0 #503b2e, 63px 39px 0 #503b2e, 66px 39px 0 #503b2e, 69px 39px 0 #503b2e, 72px 39px 0 #503b2e;
}
```
