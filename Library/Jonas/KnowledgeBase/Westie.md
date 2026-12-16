---
description: Original animated pixel West Highland White Terrier for PixelSpace.
pageDecoration:
  hide: true
---

# PixelSpace Westie

```space-lua
jonasKB = jonasKB or {}
local tr=jonasKB.tr or function(zh) return zh end
local westieKey = "jonas.PixelSpace.westie.motion.v1"

function jonasKB.westieMotion()
  return clientStore.get(westieKey) ~= false
end

function jonasKB.setWestieMotion(enabled)
  if type(enabled) ~= "boolean" then return false end
  clientStore.set(westieKey, enabled)
  event.dispatch("jonas.pixelSpace.westieChanged", {})
  return true
end

function jonasKB.westieNode(compact)
  local motion = jonasKB.westieMotion()
  return dom.div {
    class = "jkb-westie-scene" .. (compact and " jkb-westie-compact" or "") .. (motion and "" or " jkb-westie-still"),
    dom.span { class = "jkb-westie-rug", ["aria-hidden"] = "true" },
    dom.span { class = "jkb-westie-ball", ["aria-hidden"] = "true" },
    dom.details { class = "jkb-westie-pet",
      dom.summary { ["aria-label"] = tr("與西高地玩耍","Play with Westie"),
        dom.span { class = "jkb-westie-sprite", ["aria-hidden"] = "true" } },
      dom.span { class = "jkb-westie-spark", ["aria-hidden"] = "true" }
    }
  }
end

function jonasKB.westiePanel()
  local motion = jonasKB.westieMotion()
  return dom.div {
    class = "jkb-westie-panel",
    jonasKB.westieNode(true),
    dom.button { type = "button", class = "jkb-westie-control",
      onclick = function() jonasKB.setWestieMotion(not jonasKB.westieMotion()) end,
      motion and tr("暫停動畫","Pause animation") or tr("啟用動畫","Enable animation") },
    jonasKB.widthTools(),
    jonasKB.writingOptions and jonasKB.writingOptions() or "",
    jonasKB.fileTools(),
    jonasKB.sidebar and jonasKB.sidebar() or "",
    jonasKB.aiControls and jonasKB.aiControls(false) or nil
  }
end

if view and view.define then
  view.define {
    name = "jonas.pixelspace.westie", title = tr("功能欄","Sidebar"), command = "PixelSpace: Westie",
    dock = "rhs", content = jonasKB.westiePanel, refreshOnOpen = false,
    refreshOn = {"jonas.pixelSpace.westieChanged"}
  }
end
```

```space-style
/* The dashboard and optional dock share the same isolated, CSS-only pet. */
.jkb-summary-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(130px,190px); gap: 12px; align-items: stretch; margin: 20px 0 26px; }
.jkb-summary-row .jkb-stats { margin: 0; min-width: 0; }
.jkb-westie-scene {
  position: relative; isolation: isolate; overflow: hidden; width: 100%; min-width: 0; min-height: 100px;
  border: 1px solid var(--ui-surface-border-color); border-radius: 3px;
  background: linear-gradient(var(--panel-background-color) 0 76%,var(--subtle-background-color) 76%);
  box-sizing: border-box;
}
.jkb-westie-compact { height: 136px; }
.jkb-westie-panel { padding: 8px; min-width: 0; }
.jkb-westie-panel .jkb-westie-control { display: block; margin-top: 8px; width: 100%; min-height: 40px; padding: 8px; font: inherit; color: var(--root-color); background: var(--panel-background-color); border: 1px solid var(--ui-surface-border-color); border-radius: 3px; cursor: pointer; }
.jkb-westie-control:focus-visible, .jkb-westie-pet summary:focus-visible { outline: 2px solid var(--ui-accent-color); outline-offset: 2px; }
.jkb-westie-rug { position:absolute; bottom: 8px; left: 12%; right: 12%; height: 10px; background: #809f963d; clip-path: polygon(6% 0,94% 0,94% 20%,100% 20%,100% 80%,94% 80%,94% 100%,6% 100%,6% 80%,0 80%,0 20%,6% 20%); }
.jkb-westie-ball { position:absolute; bottom: 17px; right: 9px; width: 9px; height: 9px; background: var(--ui-accent-color); clip-path: polygon(25% 0,75% 0,100% 25%,100% 75%,75% 100%,25% 100%,0 75%,0 25%); }
.jkb-westie-pet { position:absolute; margin:0; bottom: 13px; left:50%; transform:translateX(-50%); }
.jkb-westie-pet summary { position:relative; width:68px; height:68px; cursor:pointer; list-style:none; display:block; }
.jkb-westie-pet summary::-webkit-details-marker {display:none;}
.jkb-westie-pet summary::marker {content:"";}

.jkb-westie-sprite { position:absolute; top:0; left:2px; width:2px; height:2px; background:transparent; box-shadow:var(--jkb-westie-idle); }
.jkb-westie-spark { position:absolute; top:0; right:-5px; width:4px; height:4px; color:#e4b567; background:currentColor; box-shadow:0 -4px,0 4px,-4px 0,4px 0,-12px -5px 0 -1px; pointer-events:none; }
.jkb-westie-pet[open] .jkb-westie-sprite { box-shadow:var(--jkb-westie-happy); }
@media (max-width:600px) { .jkb-summary-row {grid-template-columns:minmax(0,1fr);} }
@keyframes jkb-westie-routine {
  0%, 12%, 30%, 46%, 65%, 97%, 100% {box-shadow:var(--jkb-westie-idle);}
  11%, 64%, 95% {box-shadow:var(--jkb-westie-blink);}
  25%, 41% {box-shadow:var(--jkb-westie-step);}
  34% {box-shadow:var(--jkb-westie-happy);}
  75% {box-shadow:var(--jkb-westie-sleep);}
}
@keyframes jkb-westie-hop { 0%,100% {transform:translateY(0);} 40% {transform:translateY(-8px);} 60% {transform:translateY(-6px);} }
@media (prefers-reduced-motion:no-preference) {
  .jkb-westie-scene:not(.jkb-westie-still) .jkb-westie-pet:not([open]) .jkb-westie-sprite {animation:jkb-westie-routine 16s steps(1,end) infinite;}
  .jkb-westie-scene:not(.jkb-westie-still) .jkb-westie-pet[open] .jkb-westie-sprite {animation:jkb-westie-hop 420ms steps(3,end) 1,jkb-westie-routine 16s steps(1,end) 1.6s infinite;}
}
@media (prefers-reduced-motion:reduce) { .jkb-westie-scene * {animation:none!important;} }
.jkb-westie-scene {
  --jkb-westie-base: 52px 36px #fffefa,54px 36px #fffefa,50px 38px #fffefa,52px 38px #d0d5df,54px 38px #474954,50px 40px #fffefa,52px 40px #fffefa,54px 40px #474954,
    50px 42px #474954,52px 42px #474954,56px 42px #474954,50px 44px #fffefa,52px 44px #474954,50px 46px #fffefa,52px 46px #474954,50px 48px #fffefa,
    52px 48px #d0d5df,54px 48px #474954,50px 50px #fffefa,52px 50px #fffefa,54px 50px #474954,12px 40px #d0d5df,14px 40px #fffefa,16px 40px #fffefa,
    18px 40px #fffefa,20px 40px #fffefa,22px 40px #fffefa,24px 40px #fffefa,26px 40px #fffefa,28px 40px #d0d5df,30px 40px #eb887b,32px 40px #d0d5df,
    34px 40px #fffefa,36px 40px #fffefa,38px 40px #fffefa,40px 40px #fffefa,42px 40px #fffefa,44px 40px #fffefa,46px 40px #fffefa,48px 40px #d0d5df,
    10px 42px #474954,12px 42px #d0d5df,14px 42px #fffefa,16px 42px #fffefa,18px 42px #d0d5df,20px 42px #fffefa,22px 42px #fffefa,24px 42px #fffefa,
    26px 42px #fffefa,28px 42px #fffefa,30px 42px #fffefa,32px 42px #fffefa,34px 42px #fffefa,36px 42px #fffefa,38px 42px #fffefa,40px 42px #fffefa,
    42px 42px #d0d5df,44px 42px #fffefa,46px 42px #fffefa,48px 42px #d0d5df,8px 44px #474954,10px 44px #fffefa,12px 44px #474954,14px 44px #474954,
    16px 44px #d0d5df,18px 44px #fffefa,20px 44px #d0d5df,22px 44px #d0d5df,24px 44px #fffefa,26px 44px #fffefa,28px 44px #d0d5df,30px 44px #d0d5df,
    32px 44px #d0d5df,34px 44px #fffefa,36px 44px #fffefa,38px 44px #d0d5df,40px 44px #d0d5df,42px 44px #fffefa,44px 44px #d0d5df,46px 44px #474954,
    48px 44px #474954,8px 46px #474954,10px 46px #fffefa,12px 46px #d0d5df,14px 46px #474954,16px 46px #474954,18px 46px #474954,20px 46px #474954,
    22px 46px #d0d5df,24px 46px #d0d5df,26px 46px #474954,28px 46px #474954,30px 46px #474954,32px 46px #474954,34px 46px #474954,36px 46px #d0d5df,
    38px 46px #d0d5df,40px 46px #474954,42px 46px #474954,44px 46px #474954,46px 46px #474954,48px 46px #d0d5df,6px 48px #474954,8px 48px #d0d5df,
    10px 48px #fffefa,12px 48px #fffefa,14px 48px #d0d5df,16px 48px #d0d5df,18px 48px #474954,20px 48px #538681,22px 48px #538681,24px 48px #538681,
    26px 48px #538681,28px 48px #538681,30px 48px #538681,32px 48px #538681,34px 48px #538681,36px 48px #538681,38px 48px #538681,40px 48px #538681,
    42px 48px #474954,44px 48px #d0d5df,46px 48px #d0d5df,48px 48px #fffefa,6px 50px #474954,8px 50px #fffefa,10px 50px #fffefa,12px 50px #fffefa,
    14px 50px #fffefa,16px 50px #fffefa,18px 50px #fffefa,20px 50px #d0d5df,22px 50px #474954,24px 50px #474954,26px 50px #538681,28px 50px #f3c575,
    30px 50px #f3c575,32px 50px #f3c575,34px 50px #538681,36px 50px #474954,38px 50px #474954,40px 50px #d0d5df,42px 50px #fffefa,44px 50px #fffefa,
    46px 50px #fffefa,48px 50px #fffefa,6px 52px #474954,8px 52px #fffefa,10px 52px #fffefa,12px 52px #fffefa,14px 52px #fffefa,16px 52px #fffefa,
    18px 52px #fffefa,20px 52px #fffefa,22px 52px #fffefa,24px 52px #d0d5df,26px 52px #474954,28px 52px #f3c575,30px 52px #f3c575,32px 52px #f3c575,
    34px 52px #474954,36px 52px #d0d5df,38px 52px #fffefa,50px 52px #fffefa,52px 52px #fffefa,54px 52px #474954,6px 54px #474954,8px 54px #d0d5df,
    10px 54px #fffefa,12px 54px #fffefa,14px 54px #fffefa,16px 54px #fffefa,18px 54px #fffefa,20px 54px #fffefa,22px 54px #fffefa,24px 54px #fffefa,
    26px 54px #d0d5df,28px 54px #474954,30px 54px #474954,32px 54px #474954,34px 54px #d0d5df,36px 54px #d0d5df,40px 54px #fffefa,42px 54px #fffefa,
    44px 54px #fffefa,46px 54px #fffefa,48px 54px #fffefa,52px 54px #d0d5df,54px 54px #474954,8px 56px #474954,10px 56px #d0d5df,12px 56px #d0d5df,
    14px 56px #979eac,16px 56px #d0d5df,18px 56px #fffefa,20px 56px #fffefa,22px 56px #fffefa,24px 56px #fffefa,26px 56px #fffefa,28px 56px #d0d5df,
    30px 56px #d0d5df,32px 56px #d0d5df,34px 56px #fffefa,36px 56px #fffefa,40px 56px #fffefa,52px 56px #474954,8px 58px #474954,10px 58px #fffefa,
    12px 58px #fffefa,14px 58px #474954,16px 58px #d0d5df,18px 58px #fffefa,20px 58px #fffefa,22px 58px #fffefa,24px 58px #fffefa,26px 58px #fffefa,
    28px 58px #979eac,30px 58px #474954,32px 58px #979eac,34px 58px #fffefa,36px 58px #fffefa,40px 58px #fffefa,42px 58px #fffefa,48px 58px #fffefa,
    52px 58px #474954,6px 60px #474954,8px 60px #fffefa,10px 60px #fffefa,12px 60px #fffefa,14px 60px #474954,16px 60px #fffefa,18px 60px #fffefa,
    20px 60px #fffefa,22px 60px #fffefa,24px 60px #fffefa,26px 60px #fffefa,28px 60px #474954,30px 60px #d0d5df,32px 60px #474954,34px 60px #fffefa,
    36px 60px #fffefa,52px 60px #fffefa,54px 60px #474954,6px 62px #474954,8px 62px #d0d5df,10px 62px #d0d5df,12px 62px #d0d5df,14px 62px #474954,
    16px 62px #fffefa,18px 62px #fffefa,20px 62px #d0d5df,22px 62px #fffefa,24px 62px #d0d5df,26px 62px #fffefa,28px 62px #474954,30px 62px #d0d5df,
    32px 62px #474954,34px 62px #fffefa,36px 62px #d0d5df,38px 62px #fffefa,50px 62px #d0d5df,52px 62px #d0d5df,54px 62px #474954,8px 64px #474954,
    10px 64px #474954,12px 64px #474954,14px 64px #474954,16px 64px #474954,18px 64px #d0d5df,20px 64px #d0d5df,22px 64px #d0d5df,24px 64px #d0d5df,
    26px 64px #d0d5df,28px 64px #979eac,30px 64px #474954,32px 64px #979eac,34px 64px #d0d5df,36px 64px #d0d5df,38px 64px #d0d5df,40px 64px #d0d5df,
    44px 64px #474954,46px 64px #474954,48px 64px #474954,50px 64px #474954,52px 64px #474954,16px 66px #474954,18px 66px #474954,20px 66px #474954,
    22px 66px #474954,24px 66px #474954,26px 66px #474954,28px 66px #474954,32px 66px #474954,34px 66px #474954,36px 66px #474954,10px 0px #474954,
    12px 0px #474954,48px 0px #474954,50px 0px #474954,8px 2px #474954,10px 2px #fffefa,12px 2px #fffefa,14px 2px #474954,46px 2px #474954,
    48px 2px #fffefa,50px 2px #fffefa,52px 2px #474954,8px 4px #474954,10px 4px #fffefa,12px 4px #fffefa,14px 4px #fffefa,16px 4px #474954,
    26px 4px #474954,28px 4px #474954,32px 4px #474954,34px 4px #474954,44px 4px #474954,46px 4px #fffefa,48px 4px #fffefa,50px 4px #fffefa,
    52px 4px #474954,8px 6px #474954,10px 6px #fffefa,12px 6px #ecada5,14px 6px #fffefa,16px 6px #fffefa,18px 6px #474954,24px 6px #474954,
    26px 6px #fffefa,28px 6px #fffefa,30px 6px #474954,32px 6px #fffefa,34px 6px #fffefa,36px 6px #474954,42px 6px #474954,44px 6px #fffefa,
    46px 6px #fffefa,48px 6px #ecada5,50px 6px #fffefa,52px 6px #474954,6px 8px #474954,8px 8px #fffefa,10px 8px #ecada5,12px 8px #c77d7a,
    14px 8px #ecada5,16px 8px #fffefa,18px 8px #fffefa,20px 8px #474954,22px 8px #474954,24px 8px #fffefa,26px 8px #fffefa,28px 8px #fffefa,
    30px 8px #fffefa,32px 8px #fffefa,34px 8px #fffefa,36px 8px #fffefa,38px 8px #474954,40px 8px #474954,42px 8px #fffefa,44px 8px #fffefa,
    46px 8px #ecada5,48px 8px #c77d7a,50px 8px #ecada5,52px 8px #fffefa,54px 8px #474954,6px 10px #474954,8px 10px #fffefa,10px 10px #ecada5,
    12px 10px #ecada5,14px 10px #ecada5,16px 10px #fffefa,18px 10px #fffefa,20px 10px #fffefa,22px 10px #fffefa,24px 10px #fffefa,26px 10px #fffefa,
    28px 10px #fffefa,30px 10px #fffefa,32px 10px #fffefa,34px 10px #fffefa,36px 10px #fffefa,38px 10px #fffefa,40px 10px #fffefa,42px 10px #fffefa,
    44px 10px #fffefa,46px 10px #ecada5,48px 10px #ecada5,50px 10px #ecada5,52px 10px #fffefa,54px 10px #474954,6px 12px #474954,8px 12px #fffefa,
    10px 12px #ecada5,12px 12px #ecada5,14px 12px #fffefa,16px 12px #fffefa,18px 12px #fffefa,20px 12px #fffefa,22px 12px #fffefa,24px 12px #fffefa,
    26px 12px #fffefa,28px 12px #fffefa,30px 12px #fffefa,32px 12px #fffefa,34px 12px #fffefa,36px 12px #fffefa,38px 12px #fffefa,40px 12px #fffefa,
    42px 12px #fffefa,44px 12px #fffefa,46px 12px #fffefa,48px 12px #ecada5,50px 12px #ecada5,52px 12px #fffefa,54px 12px #474954,6px 14px #474954,
    8px 14px #d0d5df,10px 14px #fffefa,12px 14px #fffefa,14px 14px #fffefa,16px 14px #fffefa,18px 14px #fffefa,20px 14px #fffefa,22px 14px #fffefa,
    24px 14px #fffefa,26px 14px #fffefa,28px 14px #fffefa,30px 14px #fffefa,32px 14px #fffefa,34px 14px #fffefa,36px 14px #fffefa,38px 14px #fffefa,
    40px 14px #fffefa,42px 14px #fffefa,44px 14px #fffefa,46px 14px #fffefa,48px 14px #fffefa,50px 14px #fffefa,52px 14px #d0d5df,54px 14px #474954,
    6px 16px #474954,8px 16px #fffefa,10px 16px #fffefa,12px 16px #fffefa,14px 16px #fffefa,16px 16px #d0d5df,18px 16px #fffefa,20px 16px #fffefa,
    22px 16px #fffefa,24px 16px #fffefa,26px 16px #fffefa,28px 16px #fffefa,30px 16px #fffefa,32px 16px #fffefa,34px 16px #fffefa,36px 16px #fffefa,
    38px 16px #fffefa,40px 16px #fffefa,42px 16px #fffefa,44px 16px #d0d5df,46px 16px #fffefa,48px 16px #fffefa,50px 16px #fffefa,52px 16px #fffefa,
    54px 16px #474954,4px 18px #474954,6px 18px #fffefa,8px 18px #fffefa,10px 18px #fffefa,12px 18px #fffefa,14px 18px #d0d5df,16px 18px #fffefa,
    18px 18px #fffefa,20px 18px #fffefa,22px 18px #fffefa,24px 18px #fffefa,26px 18px #fffefa,28px 18px #fffefa,30px 18px #fffefa,32px 18px #fffefa,
    34px 18px #fffefa,36px 18px #fffefa,38px 18px #fffefa,40px 18px #fffefa,42px 18px #fffefa,44px 18px #fffefa,46px 18px #d0d5df,48px 18px #fffefa,
    50px 18px #fffefa,52px 18px #fffefa,54px 18px #fffefa,56px 18px #474954,4px 20px #474954,6px 20px #474954,8px 20px #fffefa,10px 20px #fffefa,
    12px 20px #fffefa,14px 20px #fffefa,16px 20px #fffefa,18px 20px #fffefa,20px 20px #fffefa,22px 20px #fffefa,24px 20px #fffefa,26px 20px #fffefa,
    28px 20px #fffefa,30px 20px #fffefa,32px 20px #fffefa,34px 20px #fffefa,36px 20px #fffefa,38px 20px #fffefa,40px 20px #fffefa,42px 20px #fffefa,
    44px 20px #fffefa,46px 20px #fffefa,48px 20px #fffefa,50px 20px #fffefa,52px 20px #fffefa,54px 20px #474954,56px 20px #474954,4px 22px #474954,
    6px 22px #fffefa,8px 22px #fffefa,10px 22px #fffefa,12px 22px #fffefa,14px 22px #fffefa,18px 22px #fffefa,22px 22px #fffefa,24px 22px #fffefa,
    26px 22px #fffefa,28px 22px #fffefa,30px 22px #fffefa,32px 22px #fffefa,34px 22px #fffefa,36px 22px #fffefa,38px 22px #fffefa,42px 22px #fffefa,
    46px 22px #fffefa,48px 22px #fffefa,50px 22px #fffefa,52px 22px #fffefa,54px 22px #fffefa,56px 22px #474954,2px 24px #474954,4px 24px #fffefa,
    6px 24px #fffefa,8px 24px #fffefa,10px 24px #fffefa,12px 24px #fffefa,14px 24px #fffefa,22px 24px #fffefa,24px 24px #fffefa,26px 24px #fffefa,
    28px 24px #fffefa,30px 24px #fffefa,32px 24px #fffefa,34px 24px #fffefa,36px 24px #fffefa,38px 24px #fffefa,48px 24px #fffefa,50px 24px #fffefa,
    52px 24px #fffefa,54px 24px #fffefa,56px 24px #fffefa,58px 24px #474954,2px 26px #474954,4px 26px #d0d5df,6px 26px #fffefa,8px 26px #fffefa,
    10px 26px #fffefa,12px 26px #fffefa,24px 26px #fffefa,26px 26px #fffefa,28px 26px #fffefa,30px 26px #d0d5df,32px 26px #fffefa,34px 26px #fffefa,
    36px 26px #fffefa,38px 26px #fffefa,50px 26px #fffefa,52px 26px #fffefa,54px 26px #fffefa,56px 26px #d0d5df,58px 26px #474954,4px 28px #474954,
    6px 28px #fffefa,8px 28px #fffefa,10px 28px #fffefa,12px 28px #ecada5,14px 28px #ecada5,16px 28px #fffefa,18px 28px #fffefa,20px 28px #fffefa,
    22px 28px #fffefa,24px 28px #d0d5df,26px 28px #d0d5df,28px 28px #fffefa,30px 28px #fffefa,32px 28px #fffefa,34px 28px #d0d5df,36px 28px #d0d5df,
    38px 28px #fffefa,40px 28px #fffefa,42px 28px #fffefa,44px 28px #fffefa,46px 28px #ecada5,48px 28px #ecada5,50px 28px #fffefa,52px 28px #fffefa,
    54px 28px #fffefa,56px 28px #474954,2px 30px #474954,4px 30px #d0d5df,6px 30px #fffefa,8px 30px #fffefa,10px 30px #fffefa,12px 30px #fffefa,
    14px 30px #fffefa,16px 30px #fffefa,18px 30px #fffefa,20px 30px #fffefa,22px 30px #fffefa,24px 30px #fffefa,26px 30px #262531,28px 30px #262531,
    30px 30px #262531,32px 30px #262531,34px 30px #262531,36px 30px #fffefa,38px 30px #fffefa,40px 30px #fffefa,42px 30px #fffefa,44px 30px #fffefa,
    46px 30px #fffefa,48px 30px #fffefa,50px 30px #fffefa,52px 30px #fffefa,54px 30px #fffefa,56px 30px #d0d5df,58px 30px #474954,4px 32px #474954,
    6px 32px #fffefa,8px 32px #fffefa,10px 32px #fffefa,12px 32px #fffefa,14px 32px #fffefa,16px 32px #fffefa,18px 32px #fffefa,20px 32px #fffefa,
    22px 32px #fffefa,24px 32px #fffefa,26px 32px #262531,28px 32px #262531,30px 32px #262531,32px 32px #262531,34px 32px #262531,36px 32px #fffefa,
    38px 32px #fffefa,40px 32px #fffefa,42px 32px #fffefa,44px 32px #fffefa,46px 32px #fffefa,48px 32px #fffefa,50px 32px #fffefa,52px 32px #fffefa,
    54px 32px #fffefa,56px 32px #474954,2px 34px #474954,4px 34px #d0d5df,6px 34px #fffefa,8px 34px #d0d5df,10px 34px #fffefa,12px 34px #fffefa,
    14px 34px #fffefa,16px 34px #fffefa,18px 34px #fffefa,20px 34px #fffefa,22px 34px #fffefa,24px 34px #d0d5df,26px 34px #fffefa,28px 34px #262531,
    30px 34px #262531,32px 34px #262531,34px 34px #fffefa,36px 34px #d0d5df,38px 34px #fffefa,40px 34px #fffefa,42px 34px #fffefa,44px 34px #fffefa,
    46px 34px #fffefa,48px 34px #fffefa,50px 34px #fffefa,52px 34px #d0d5df,54px 34px #fffefa,56px 34px #d0d5df,58px 34px #474954,4px 36px #474954,
    6px 36px #fffefa,8px 36px #fffefa,10px 36px #fffefa,12px 36px #d0d5df,14px 36px #fffefa,16px 36px #fffefa,18px 36px #fffefa,20px 36px #fffefa,
    22px 36px #fffefa,24px 36px #fffefa,26px 36px #262531,28px 36px #262531,30px 36px #262531,32px 36px #262531,34px 36px #262531,36px 36px #fffefa,
    38px 36px #fffefa,40px 36px #fffefa,42px 36px #fffefa,44px 36px #fffefa,46px 36px #fffefa,48px 36px #d0d5df,50px 36px #fffefa,56px 36px #474954,
    6px 38px #474954,8px 38px #d0d5df,10px 38px #fffefa,12px 38px #fffefa,14px 38px #fffefa,16px 38px #d0d5df,18px 38px #fffefa,20px 38px #fffefa,
    22px 38px #fffefa,24px 38px #fffefa,26px 38px #d0d5df,28px 38px #262531,30px 38px #eb887b,32px 38px #262531,34px 38px #d0d5df,36px 38px #fffefa,
    38px 38px #fffefa,40px 38px #fffefa,42px 38px #fffefa,44px 38px #d0d5df,46px 38px #fffefa,48px 38px #fffefa,6px 40px #474954,8px 40px #fffefa,
    10px 40px #fffefa,8px 42px #474954;
  --jkb-westie-idle: var(--jkb-westie-base), 56px 38px #474954,56px 40px #474954,54px 42px #fffefa,54px 44px #fffefa,56px 44px #474954,54px 46px #d0d5df,56px 46px #474954,56px 48px #474954,
    40px 52px #fffefa,42px 52px #fffefa,44px 52px #fffefa,46px 52px #fffefa,48px 52px #fffefa,38px 54px #fffefa,50px 54px #fffefa,38px 56px #fffefa,
    42px 56px #fffefa,44px 56px #d0d5df,46px 56px #979eac,48px 56px #d0d5df,50px 56px #d0d5df,38px 58px #fffefa,44px 58px #d0d5df,46px 58px #474954,
    50px 58px #fffefa,38px 60px #fffefa,40px 60px #fffefa,42px 60px #fffefa,44px 60px #fffefa,46px 60px #474954,48px 60px #fffefa,50px 60px #fffefa,
    40px 62px #d0d5df,42px 62px #fffefa,44px 62px #fffefa,46px 62px #474954,48px 62px #d0d5df,42px 64px #d0d5df,38px 66px #474954,40px 66px #474954,
    42px 66px #474954,44px 66px #474954,16px 22px #262531,20px 22px #262531,40px 22px #262531,44px 22px #262531,16px 24px #262531,18px 24px #fffefa,
    20px 24px #262531,40px 24px #262531,42px 24px #fffefa,44px 24px #262531,46px 24px #fffefa,14px 26px #fffefa,16px 26px #262531,18px 26px #262531,
    20px 26px #262531,22px 26px #fffefa,40px 26px #262531,42px 26px #262531,44px 26px #262531,46px 26px #fffefa,48px 26px #fffefa;
  --jkb-westie-blink: var(--jkb-westie-base), 56px 38px #474954,56px 40px #474954,54px 42px #fffefa,54px 44px #fffefa,56px 44px #474954,54px 46px #d0d5df,56px 46px #474954,56px 48px #474954,
    40px 52px #fffefa,42px 52px #fffefa,44px 52px #fffefa,46px 52px #fffefa,48px 52px #fffefa,38px 54px #fffefa,50px 54px #fffefa,38px 56px #fffefa,
    42px 56px #fffefa,44px 56px #d0d5df,46px 56px #979eac,48px 56px #d0d5df,50px 56px #d0d5df,38px 58px #fffefa,44px 58px #d0d5df,46px 58px #474954,
    50px 58px #fffefa,38px 60px #fffefa,40px 60px #fffefa,42px 60px #fffefa,44px 60px #fffefa,46px 60px #474954,48px 60px #fffefa,50px 60px #fffefa,
    40px 62px #d0d5df,42px 62px #fffefa,44px 62px #fffefa,46px 62px #474954,48px 62px #d0d5df,42px 64px #d0d5df,38px 66px #474954,40px 66px #474954,
    42px 66px #474954,44px 66px #474954,16px 22px #fffefa,20px 22px #fffefa,40px 22px #fffefa,44px 22px #fffefa,16px 24px #fffefa,18px 24px #fffefa,
    20px 24px #fffefa,40px 24px #fffefa,42px 24px #fffefa,44px 24px #fffefa,46px 24px #fffefa,14px 26px #fffefa,16px 26px #262531,18px 26px #262531,
    20px 26px #262531,22px 26px #fffefa,40px 26px #fffefa,42px 26px #262531,44px 26px #262531,46px 26px #262531,48px 26px #fffefa;
  --jkb-westie-step: var(--jkb-westie-base), 60px 38px #474954,62px 38px #474954,58px 40px #474954,60px 40px #fffefa,62px 40px #474954,58px 42px #fffefa,60px 42px #fffefa,62px 42px #474954,
    54px 44px #474954,56px 44px #fffefa,58px 44px #fffefa,60px 44px #d0d5df,62px 44px #474954,54px 46px #fffefa,56px 46px #fffefa,58px 46px #d0d5df,
    60px 46px #474954,56px 48px #d0d5df,58px 48px #474954,56px 50px #474954,40px 52px #474954,42px 52px #474954,44px 52px #474954,46px 52px #474954,
    48px 52px #474954,38px 54px #474954,50px 54px #474954,38px 56px #474954,42px 56px #ecada5,44px 56px #fffefa,46px 56px #ecada5,48px 56px #fffefa,
    50px 56px #474954,38px 58px #474954,44px 58px #ecada5,46px 58px #fffefa,50px 58px #474954,38px 60px #474954,40px 60px #d0d5df,42px 60px #ecada5,
    44px 60px #ecada5,46px 60px #ecada5,48px 60px #d0d5df,50px 60px #474954,40px 62px #474954,42px 62px #d0d5df,44px 62px #d0d5df,46px 62px #d0d5df,
    48px 62px #474954,42px 64px #474954,16px 22px #262531,20px 22px #262531,40px 22px #262531,44px 22px #262531,16px 24px #262531,18px 24px #fffefa,
    20px 24px #262531,40px 24px #262531,42px 24px #fffefa,44px 24px #262531,46px 24px #fffefa,14px 26px #fffefa,16px 26px #262531,18px 26px #262531,
    20px 26px #262531,22px 26px #fffefa,40px 26px #262531,42px 26px #262531,44px 26px #262531,46px 26px #fffefa,48px 26px #fffefa;
  --jkb-westie-happy: var(--jkb-westie-base), 60px 38px #474954,62px 38px #474954,58px 40px #474954,60px 40px #fffefa,62px 40px #474954,58px 42px #fffefa,60px 42px #fffefa,62px 42px #474954,
    54px 44px #474954,56px 44px #fffefa,58px 44px #fffefa,60px 44px #d0d5df,62px 44px #474954,54px 46px #fffefa,56px 46px #fffefa,58px 46px #d0d5df,
    60px 46px #474954,56px 48px #d0d5df,58px 48px #474954,56px 50px #474954,40px 52px #fffefa,42px 52px #fffefa,44px 52px #fffefa,46px 52px #fffefa,
    48px 52px #fffefa,38px 54px #fffefa,50px 54px #fffefa,38px 56px #fffefa,42px 56px #fffefa,44px 56px #d0d5df,46px 56px #979eac,48px 56px #d0d5df,
    50px 56px #d0d5df,38px 58px #fffefa,44px 58px #d0d5df,46px 58px #474954,50px 58px #fffefa,38px 60px #fffefa,40px 60px #fffefa,42px 60px #fffefa,
    44px 60px #fffefa,46px 60px #474954,48px 60px #fffefa,50px 60px #fffefa,40px 62px #d0d5df,42px 62px #fffefa,44px 62px #fffefa,46px 62px #474954,
    48px 62px #d0d5df,42px 64px #d0d5df,38px 66px #474954,40px 66px #474954,42px 66px #474954,44px 66px #474954,16px 22px #fffefa,20px 22px #fffefa,
    40px 22px #fffefa,44px 22px #fffefa,16px 24px #262531,18px 24px #262531,20px 24px #262531,40px 24px #fffefa,42px 24px #262531,44px 24px #262531,
    46px 24px #262531,14px 26px #262531,16px 26px #fffefa,18px 26px #fffefa,20px 26px #fffefa,22px 26px #262531,40px 26px #262531,42px 26px #fffefa,
    44px 26px #fffefa,46px 26px #fffefa,48px 26px #262531;
  --jkb-westie-sleep: 10px 44px #fffefa,12px 44px #fffefa,14px 44px #fffefa,16px 44px #fffefa,18px 44px #fffefa,20px 44px #fffefa,22px 44px #fffefa,24px 44px #fffefa,
    26px 44px #fffefa,28px 44px #fffefa,30px 44px #fffefa,32px 44px #fffefa,34px 44px #fffefa,36px 44px #fffefa,38px 44px #fffefa,40px 44px #fffefa,
    42px 44px #fffefa,44px 44px #fffefa,46px 44px #fffefa,6px 46px #fffefa,8px 46px #fffefa,10px 46px #fffefa,12px 46px #fffefa,14px 46px #fffefa,
    16px 46px #262531,18px 46px #262531,20px 46px #262531,22px 46px #fffefa,24px 46px #fffefa,26px 46px #fffefa,28px 46px #fffefa,30px 46px #d0d5df,
    32px 46px #fffefa,34px 46px #fffefa,36px 46px #fffefa,38px 46px #fffefa,40px 46px #fffefa,42px 46px #262531,44px 46px #262531,46px 46px #262531,
    48px 46px #fffefa,50px 46px #fffefa,4px 48px #474954,6px 48px #fffefa,8px 48px #fffefa,10px 48px #fffefa,12px 48px #ecada5,14px 48px #ecada5,
    16px 48px #fffefa,18px 48px #fffefa,20px 48px #fffefa,22px 48px #fffefa,24px 48px #d0d5df,26px 48px #d0d5df,28px 48px #fffefa,30px 48px #fffefa,
    32px 48px #fffefa,34px 48px #d0d5df,36px 48px #d0d5df,38px 48px #fffefa,40px 48px #fffefa,42px 48px #fffefa,44px 48px #fffefa,46px 48px #ecada5,
    48px 48px #ecada5,50px 48px #fffefa,52px 48px #fffefa,2px 50px #474954,4px 50px #d0d5df,6px 50px #fffefa,8px 50px #fffefa,10px 50px #fffefa,
    12px 50px #fffefa,14px 50px #fffefa,16px 50px #fffefa,18px 50px #fffefa,20px 50px #fffefa,22px 50px #fffefa,24px 50px #fffefa,26px 50px #262531,
    28px 50px #262531,30px 50px #262531,32px 50px #262531,34px 50px #262531,36px 50px #fffefa,38px 50px #fffefa,40px 50px #fffefa,42px 50px #fffefa,
    44px 50px #fffefa,46px 50px #fffefa,48px 50px #fffefa,50px 50px #fffefa,52px 50px #fffefa,54px 50px #fffefa,0px 52px #474954,2px 52px #fffefa,
    4px 52px #474954,6px 52px #fffefa,8px 52px #fffefa,10px 52px #fffefa,12px 52px #fffefa,14px 52px #fffefa,16px 52px #fffefa,18px 52px #fffefa,
    20px 52px #fffefa,22px 52px #fffefa,24px 52px #fffefa,26px 52px #262531,28px 52px #262531,30px 52px #262531,32px 52px #262531,34px 52px #262531,
    36px 52px #fffefa,38px 52px #fffefa,40px 52px #fffefa,42px 52px #fffefa,44px 52px #fffefa,46px 52px #fffefa,48px 52px #fffefa,50px 52px #fffefa,
    52px 52px #fffefa,54px 52px #fffefa,56px 52px #474954,0px 54px #474954,2px 54px #474954,4px 54px #d0d5df,6px 54px #fffefa,8px 54px #d0d5df,
    10px 54px #fffefa,12px 54px #fffefa,14px 54px #fffefa,16px 54px #fffefa,18px 54px #fffefa,20px 54px #fffefa,22px 54px #fffefa,24px 54px #d0d5df,
    26px 54px #fffefa,28px 54px #262531,30px 54px #262531,32px 54px #262531,34px 54px #fffefa,36px 54px #d0d5df,38px 54px #fffefa,40px 54px #fffefa,
    42px 54px #fffefa,44px 54px #fffefa,46px 54px #fffefa,48px 54px #fffefa,50px 54px #fffefa,52px 54px #d0d5df,54px 54px #fffefa,56px 54px #d0d5df,
    2px 56px #474954,4px 56px #474954,6px 56px #fffefa,8px 56px #fffefa,10px 56px #fffefa,12px 56px #d0d5df,14px 56px #fffefa,16px 56px #fffefa,
    18px 56px #fffefa,20px 56px #fffefa,22px 56px #fffefa,24px 56px #fffefa,26px 56px #262531,28px 56px #262531,30px 56px #262531,32px 56px #262531,
    34px 56px #262531,36px 56px #fffefa,38px 56px #fffefa,40px 56px #fffefa,42px 56px #fffefa,44px 56px #fffefa,46px 56px #fffefa,48px 56px #d0d5df,
    50px 56px #fffefa,52px 56px #fffefa,54px 56px #fffefa,4px 58px #474954,6px 58px #474954,8px 58px #474954,10px 58px #474954,12px 58px #474954,
    14px 58px #474954,16px 58px #474954,18px 58px #fffefa,20px 58px #fffefa,22px 58px #fffefa,24px 58px #fffefa,26px 58px #fffefa,28px 58px #fffefa,
    30px 58px #262531,32px 58px #fffefa,34px 58px #fffefa,36px 58px #fffefa,38px 58px #fffefa,40px 58px #fffefa,42px 58px #fffefa,44px 58px #474954,
    46px 58px #474954,48px 58px #474954,50px 58px #474954,52px 58px #474954,10px 20px #474954,12px 20px #474954,48px 20px #474954,50px 20px #474954,
    8px 22px #474954,10px 22px #fffefa,12px 22px #fffefa,14px 22px #474954,46px 22px #474954,48px 22px #fffefa,50px 22px #fffefa,52px 22px #474954,
    8px 24px #474954,10px 24px #fffefa,12px 24px #fffefa,14px 24px #fffefa,16px 24px #474954,26px 24px #474954,28px 24px #474954,32px 24px #474954,
    34px 24px #474954,44px 24px #474954,46px 24px #fffefa,48px 24px #fffefa,50px 24px #fffefa,52px 24px #474954,8px 26px #474954,10px 26px #fffefa,
    12px 26px #ecada5,14px 26px #fffefa,16px 26px #fffefa,18px 26px #474954,24px 26px #474954,26px 26px #fffefa,28px 26px #fffefa,30px 26px #474954,
    32px 26px #fffefa,34px 26px #fffefa,36px 26px #474954,42px 26px #474954,44px 26px #fffefa,46px 26px #fffefa,48px 26px #ecada5,50px 26px #fffefa,
    52px 26px #474954,6px 28px #474954,8px 28px #fffefa,10px 28px #ecada5,12px 28px #c77d7a,14px 28px #ecada5,16px 28px #fffefa,18px 28px #fffefa,
    20px 28px #474954,22px 28px #474954,24px 28px #fffefa,26px 28px #fffefa,28px 28px #fffefa,30px 28px #fffefa,32px 28px #fffefa,34px 28px #fffefa,
    36px 28px #fffefa,38px 28px #474954,40px 28px #474954,42px 28px #fffefa,44px 28px #fffefa,46px 28px #ecada5,48px 28px #c77d7a,50px 28px #ecada5,
    52px 28px #fffefa,54px 28px #474954,6px 30px #474954,8px 30px #fffefa,10px 30px #ecada5,12px 30px #ecada5,14px 30px #ecada5,16px 30px #fffefa,
    18px 30px #fffefa,20px 30px #fffefa,22px 30px #fffefa,24px 30px #fffefa,26px 30px #fffefa,28px 30px #fffefa,30px 30px #fffefa,32px 30px #fffefa,
    34px 30px #fffefa,36px 30px #fffefa,38px 30px #fffefa,40px 30px #fffefa,42px 30px #fffefa,44px 30px #fffefa,46px 30px #ecada5,48px 30px #ecada5,
    50px 30px #ecada5,52px 30px #fffefa,54px 30px #474954,6px 32px #474954,8px 32px #fffefa,10px 32px #ecada5,12px 32px #ecada5,14px 32px #fffefa,
    16px 32px #fffefa,18px 32px #fffefa,20px 32px #fffefa,22px 32px #fffefa,24px 32px #fffefa,26px 32px #fffefa,28px 32px #fffefa,30px 32px #fffefa,
    32px 32px #fffefa,34px 32px #fffefa,36px 32px #fffefa,38px 32px #fffefa,40px 32px #fffefa,42px 32px #fffefa,44px 32px #fffefa,46px 32px #fffefa,
    48px 32px #ecada5,50px 32px #ecada5,52px 32px #fffefa,54px 32px #474954,6px 34px #474954,8px 34px #d0d5df,10px 34px #fffefa,12px 34px #fffefa,
    14px 34px #fffefa,16px 34px #fffefa,18px 34px #fffefa,20px 34px #fffefa,22px 34px #fffefa,24px 34px #fffefa,26px 34px #fffefa,28px 34px #fffefa,
    30px 34px #fffefa,32px 34px #fffefa,34px 34px #fffefa,36px 34px #fffefa,38px 34px #fffefa,40px 34px #fffefa,42px 34px #fffefa,44px 34px #fffefa,
    46px 34px #fffefa,48px 34px #fffefa,50px 34px #fffefa,52px 34px #d0d5df,54px 34px #474954,6px 36px #474954,8px 36px #fffefa,10px 36px #fffefa,
    12px 36px #fffefa,14px 36px #fffefa,16px 36px #d0d5df,18px 36px #fffefa,20px 36px #fffefa,22px 36px #fffefa,24px 36px #fffefa,26px 36px #fffefa,
    28px 36px #fffefa,30px 36px #fffefa,32px 36px #fffefa,34px 36px #fffefa,36px 36px #fffefa,38px 36px #fffefa,40px 36px #fffefa,42px 36px #fffefa,
    44px 36px #d0d5df,46px 36px #fffefa,48px 36px #fffefa,50px 36px #fffefa,52px 36px #fffefa,54px 36px #474954,4px 38px #474954,6px 38px #fffefa,
    8px 38px #fffefa,10px 38px #fffefa,12px 38px #fffefa,14px 38px #d0d5df,16px 38px #fffefa,18px 38px #fffefa,20px 38px #fffefa,22px 38px #fffefa,
    24px 38px #fffefa,26px 38px #fffefa,28px 38px #fffefa,30px 38px #fffefa,32px 38px #fffefa,34px 38px #fffefa,36px 38px #fffefa,38px 38px #fffefa,
    40px 38px #fffefa,42px 38px #fffefa,44px 38px #fffefa,46px 38px #d0d5df,48px 38px #fffefa,50px 38px #fffefa,52px 38px #fffefa,54px 38px #fffefa,
    56px 38px #474954,4px 40px #474954,6px 40px #474954,8px 40px #fffefa,10px 40px #fffefa,12px 40px #fffefa,14px 40px #fffefa,16px 40px #fffefa,
    18px 40px #fffefa,20px 40px #fffefa,22px 40px #fffefa,24px 40px #fffefa,26px 40px #fffefa,28px 40px #fffefa,30px 40px #fffefa,32px 40px #fffefa,
    34px 40px #fffefa,36px 40px #fffefa,38px 40px #fffefa,40px 40px #fffefa,42px 40px #fffefa,44px 40px #fffefa,46px 40px #fffefa,48px 40px #fffefa,
    50px 40px #fffefa,52px 40px #fffefa,54px 40px #474954,56px 40px #474954,4px 42px #474954,6px 42px #fffefa,8px 42px #fffefa,10px 42px #fffefa,
    12px 42px #fffefa,14px 42px #fffefa,16px 42px #fffefa,18px 42px #fffefa,20px 42px #fffefa,22px 42px #fffefa,24px 42px #fffefa,26px 42px #fffefa,
    28px 42px #fffefa,30px 42px #fffefa,32px 42px #fffefa,34px 42px #fffefa,36px 42px #fffefa,38px 42px #fffefa,40px 42px #fffefa,42px 42px #fffefa,
    44px 42px #fffefa,46px 42px #fffefa,48px 42px #fffefa,50px 42px #fffefa,52px 42px #fffefa,54px 42px #fffefa,56px 42px #474954,2px 44px #474954,
    4px 44px #fffefa,6px 44px #fffefa,8px 44px #fffefa,48px 44px #fffefa,50px 44px #fffefa,52px 44px #fffefa,54px 44px #fffefa,56px 44px #fffefa,
    58px 44px #474954,2px 46px #474954,4px 46px #d0d5df,52px 46px #fffefa,54px 46px #fffefa,56px 46px #d0d5df,58px 46px #474954,54px 48px #fffefa,
    56px 48px #474954,56px 50px #d0d5df,58px 50px #474954,58px 54px #474954,56px 56px #474954,54px 58px #474954,6px 60px #fffefa,8px 60px #fffefa,
    10px 60px #fffefa,12px 60px #fffefa,14px 60px #fffefa,16px 60px #fffefa,18px 60px #474954,20px 60px #fffefa,22px 60px #fffefa,24px 60px #fffefa,
    26px 60px #fffefa,28px 60px #fffefa,30px 60px #fffefa,32px 60px #fffefa,34px 60px #fffefa,36px 60px #fffefa,38px 60px #fffefa,40px 60px #fffefa,
    42px 60px #474954,44px 60px #fffefa,46px 60px #fffefa,48px 60px #fffefa,50px 60px #fffefa,52px 60px #fffefa,54px 60px #fffefa,8px 62px #fffefa,
    10px 62px #d0d5df,12px 62px #fffefa,14px 62px #d0d5df,16px 62px #fffefa,18px 62px #474954,20px 62px #fffefa,22px 62px #fffefa,24px 62px #fffefa,
    26px 62px #d0d5df,28px 62px #fffefa,30px 62px #fffefa,32px 62px #fffefa,34px 62px #d0d5df,36px 62px #fffefa,38px 62px #fffefa,40px 62px #fffefa,
    42px 62px #474954,44px 62px #fffefa,46px 62px #fffefa,48px 62px #d0d5df,50px 62px #fffefa,52px 62px #d0d5df,12px 64px #d0d5df,14px 64px #d0d5df,
    16px 64px #d0d5df,18px 64px #474954,20px 64px #d0d5df,22px 64px #d0d5df,24px 64px #fffefa,26px 64px #fffefa,28px 64px #d0d5df,30px 64px #d0d5df,
    32px 64px #d0d5df,34px 64px #fffefa,36px 64px #fffefa,38px 64px #d0d5df,40px 64px #d0d5df,42px 64px #474954,44px 64px #d0d5df,46px 64px #d0d5df,
    48px 64px #d0d5df,16px 66px #474954,18px 66px #474954,20px 66px #474954,22px 66px #d0d5df,24px 66px #d0d5df,26px 66px #474954,28px 66px #474954,
    30px 66px #474954,32px 66px #474954,34px 66px #474954,36px 66px #d0d5df,38px 66px #d0d5df,40px 66px #474954,42px 66px #474954,44px 66px #474954,
    4px 60px #474954,4px 62px #474954,6px 62px #fffefa,4px 64px #474954,6px 64px #d0d5df,8px 64px #d0d5df,10px 64px #d0d5df,6px 66px #474954,
    8px 66px #474954,10px 66px #474954,12px 66px #474954,14px 66px #474954,56px 60px #474954,54px 62px #fffefa,56px 62px #474954,50px 64px #d0d5df,
    52px 64px #d0d5df,54px 64px #d0d5df,56px 64px #474954,46px 66px #474954,48px 66px #474954,50px 66px #474954,52px 66px #474954,54px 66px #474954;
}
```
