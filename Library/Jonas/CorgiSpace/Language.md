---
description: CorgiSpace interface language
pageDecoration:
  hide: true
---

# CorgiSpace Language

```space-lua
-- priority: 5
corgiSpace=corgiSpace or {}
local app=corgiSpace
local key="jonas.CorgiSpace.language.v1"
local english=clientStore.get(key)=="en"
app.english=english
function app.tr(zh,en)
  if english then return en end
  return zh
end
function app.languageSelect()
  local label="介面語言 / Language"
  return dom.select{class="ps-language",title=label,["aria-label"]=label,
    dom.option{value="zh-Hant",selected=not english and "selected" or nil,"繁體中文"},
    dom.option{value="en",selected=english and "selected" or nil,"English"},
    onchange=function(e)
      local select=e.target
      local value=select.value
      if value~="en" and value~="zh-Hant" then return end
      select.disabled=true
      local ok=pcall(function()
        clientStore.set(key,value)
        editor.invokeCommand("System: Reload")
      end)
      if not ok then
        select.disabled=false
        select.value=english and "en" or "zh-Hant"
        editor.flashNotification(app.tr("無法切換語言，請重新載入。","Could not switch languages. Reload the page."),"warning")
      end
    end}
end

-- Only localize known default labels. Keep customized actions, keys and handlers.
local active=js.window.document.documentElement.getAttribute("data-sb-theme") or config.get("theme","")
if not english and active:find("Library/Jonas/CorgiSpace/",1,true)==1 then
  local labels={
    ["Go to the index page"]="回到首頁",["Search"]="搜尋",["Open page"]="開啟筆記",
    ["Run command"]="執行指令",["Toggle the Workbench"]="切換工作台",
    ["Go back"]="上一頁",["Go forward"]="下一頁",["Account"]="帳戶"
  }
  local buttons=config.get("actionButtons",{})
  for _,item in ipairs(buttons) do
    if labels[item.description] then item.description=labels[item.description] end
  end
  if #buttons>0 then config.set("actionButtons",buttons) end
  local blocks={
    text={"Text","正文","轉為一般文字"},quote={"Quote","引用","將本行轉為引用"},
    bullet={"Bulleted list","項目符號","建立項目清單"},numbered={"Numbered list","編號清單","建立編號清單"},
    upload={"Image or file","圖片或檔案","上傳並嵌入檔案"},embed={"Embed page","嵌入筆記","顯示筆記或其中的章節"},
    link={"Link to page","筆記連結","連結到其他筆記"},tag={"Tag","標籤","為段落加上標籤"},
    frontmatter={"Page properties","筆記屬性","新增筆記屬性"},["space-lua"]={"Space Lua block","Space Lua 區塊","插入 Space Lua 程式碼"},
    code={"Code block","程式碼區塊","插入程式碼"},table={"Table","表格","插入 Markdown 表格"},
    hr={"Divider","分隔線","插入水平分隔線"},today={"Today","今天","插入今日日期"},
    tomorrow={"Tomorrow","明天","插入明日日期"},yesterday={"Yesterday","昨天","插入昨日日期"}
  }
  for i=1,4 do blocks["h"..i]={"Heading "..i,"標題 "..i,"轉為第 "..i.." 層標題"} end
  for kind,name in pairs({note="資訊",important="重要",warning="警告",tip="提示",caution="注意",danger="危險",success="成功"}) do
    blocks[kind.."-admonition"]={"Callout: "..kind,name.."框","插入"..name.."框"}
  end
  local function translateBlocks()
    for id,words in pairs(blocks) do
      local def=config.get({"slashCommands",id})
      if def and def.displayName==words[1] then
        slashCommand.define{name=id,displayName=words[2],description=words[3]}
      end
    end
  end
  translateBlocks()
  event.listen{name="index:ready",run=function()
    js.window.requestAnimationFrame(translateBlocks)
  end}
end
```

```space-style
select.ps-language {margin-inline-start:auto;max-width:100%;font:500 14px/1.4 system-ui,sans-serif;color:var(--root-color);background:var(--root-background-color);border:1px solid var(--ui-surface-border-color);border-radius:7px;padding:6px 10px;cursor:pointer}
.ps-write-menu select.ps-language {grid-column:1/-1;margin:0;width:100%}
```
