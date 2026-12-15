---
description: CorgiSpace bookmarks, page tabs, capture, outline and reading view
pageDecoration:
  hide: true
---

# CorgiSpace Workspace

```space-lua
corgiSpace=corgiSpace or {}
local app=corgiSpace
local prefix="jonas.CorgiSpace.workspace.v1."
local function flash(msg) editor.flashNotification(msg,"warning") end
local function changed() event.dispatch("jonas.corgiSpace.foldersChanged",{}) end
local function permitted(path)
  if type(path)~="string" or path=="" or path:find("[:%c]") or path:find("\\",1,true)
    or path:sub(1,1)=="/" or path:find("//",1,true) then return false end
  local lower=path:lower()
  if lower:match("^library/") or lower:match("^ps%-recycle/") then return false end
  for part in lower:gmatch("[^/]+") do
    if part:sub(1,1)=="." or part=="_plug" or part=="@eadir" then return false end
  end
  return true
end
local function entries(key)
  local values=clientStore.get(prefix..key)
  local list,seen={},{}
  if type(values)=="table" then
    for _,path in ipairs(values) do
      if permitted(path) and not seen[path] then table.insert(list,path); seen[path]=true end
    end
  end
  return list
end
local function locate(list,path)
  for i,value in ipairs(list) do if value==path then return i end end
end
local function update(key,path,action)
  if not permitted(path) then return end
  local list=entries(key)
  local index=locate(list,path)
  if index then table.remove(list,index) end
  if action=="pin" then table.insert(list,1,path)
  elseif action=="add" or (action=="toggle" and not index) then table.insert(list,path) end
  if key=="tabs" and #list>12 then table.remove(list,1) end
  clientStore.set(prefix..key,list)
  if key=="stars" then changed() end
  return list
end
local function jump(path)
  if not permitted(path) or not space.fileExists(path) then return flash("檔案已移動或刪除。") end
  editor.navigate({path=path})
end
local function btn(label,fn,title)
  return dom.button{type="button",title=title or label,["aria-label"]=title or label,onclick=fn,dom.text(label)}
end

function app.quickNote()
  if system.getMode()~="rw" then return flash("目前為唯讀。") end
  local doc=js.window.document
  local title=dom.input{placeholder="標題（選填）",["aria-label"]="標題"}
  local body=dom.textarea{rows="9",placeholder="寫下一段文字或 Markdown",["aria-label"]="快速筆記內容"}
  local dialog,busy
  local function save()
    if busy then return end
    local text=body.value
    local label=title.value:match("^%s*(.-)%s*$")
    if not text:match("%S") then return flash("請先輸入內容。") end
    if label:find('[%c/\\:*?"<>|]') or label:sub(1,1)=="." or #label>100 then return flash("標題太長或含有不允許的字元。") end
    local path="Inbox/"..(label~="" and label or os.date("%Y-%m-%d %H-%M-%S"))
    busy=true
    local ok=pcall(function()
      assert(system.getMode()=="rw")
      if space.fileExists(path..".md") then path=path.." "..js.window.crypto.randomUUID():sub(1,8) end
      assert(space.fileExists(path..".md")==false)
      assert(space.writePage(path,text)~=false)
    end)
    busy=false
    if not ok then return flash("儲存未確認，請先檢查 Inbox。") end
    dialog.close()
    changed()
    editor.flashNotification("已儲存 "..path)
  end
  dialog=dom.dialog{class="psw-dialog sb-nav-native",onclose=function() dialog.remove() end,
    dom.h2{"快速筆記"},title,body,dom.div{class="psw-row",
      btn("取消",function() if not busy then dialog.close() end end),btn("儲存至 Inbox",save)}}
  doc.body.appendChild(dialog)
  dialog.showModal()
  body.focus()
end

function app.outline()
  local text=editor.getText()
  local page=editor.getCurrentPage()
  local choices={}
  local lineNo,fence,front=0,nil,false
  for line in (text.."\n"):gmatch("([^\n]*)\n") do
    lineNo=lineNo+1
    line=line:gsub("\r$","")
    local trim=line:match("^ ? ? ?(.*)$")
    local ticks=trim:match("^("..string.rep(string.char(96),3)..string.char(96).."*)") or trim:match("^(~~~~*)")
    if lineNo==1 and line=="---" then front=true
    elseif front then
      if line=="---" or line=="..." then front=false end
    elseif fence then
      if ticks and ticks:sub(1,1)==fence:sub(1,1) and #ticks>=#fence and trim:sub(#ticks+1):match("^%s*$") then fence=nil end
    elseif ticks then fence=ticks
    else
      local marks,title=trim:match("^(#+)%s+(.+)$")
      if marks and #marks<=6 then
        table.insert(choices,{name=string.rep("  ",#marks-1)..title,description="H"..#marks.." · 第 "..lineNo.." 行",value=tostring(lineNo)})
      end
    end
  end
  if #choices==0 then return flash("此筆記沒有 H1–H6 標題。") end
  local pick=editor.filterBox("本頁目錄",choices)
  if pick and editor.getCurrentPage()==page and editor.getText()==text then editor.moveCursorToLine(tonumber(pick.value),1,true) end
end

local function enhance(article)
  local blocks=article.querySelectorAll("pre")
  for i=0,blocks.length-1 do
    local pre=blocks.item(i)
    local code=pre.querySelector("code") or pre
    local raw=code.textContent
    local lang=(code.className or ""):match("language%-([^%s]+)") or "code"
    local nums={}
    for _ in (raw:gsub("\n$","").."\n"):gmatch("\n") do table.insert(nums,tostring(#nums+1)) end
    local gutter=dom.span{class="psw-nums",hidden="hidden",["aria-hidden"]="true",dom.text(table.concat(nums,"\n"))}
    pre.before(dom.div{class="psw-row psw-code",dom.strong{dom.text(lang)},
      btn("行號",function() gutter.hidden=not gutter.hidden end),
      btn("複製",function() editor.copyToClipboard(raw) end)})
    pre.prepend(gutter)
  end
  local images=article.querySelectorAll("img")
  local function zoom(index)
    local modal
    local img=dom.img{alt=""}
    local size=dom.input{type="range",min="25",max="300",value="100",["aria-label"]="縮放比例"}
    local function show(delta)
      index=(index+delta+images.length)%images.length
      local source=images.item(index)
      img.src=source.currentSrc or source.src
      img.alt=source.alt
      img.style.width="100%"
      size.value="100"
    end
    size.addEventListener("input",function() img.style.width=size.value.."%" end)
    modal=dom.dialog{class="psw-dialog psw-reading",onclose=function() modal.remove() end,
      dom.div{class="psw-row",btn("上一張",function() show(-1) end),btn("下一張",function() show(1) end),
      btn("關閉",function() modal.close() end)},size,dom.div{class="psw-zoom",img}}
    show(0)
    js.window.document.body.appendChild(modal)
    modal.showModal()
  end
  for i=0,images.length-1 do
    local idx=i
    images.item(i).addEventListener("click",function(e) e.preventDefault(); zoom(idx) end)
  end
  local quotes=article.querySelectorAll("blockquote")
  for i=0,quotes.length-1 do
    local q=quotes.item(i)
    local tag=q.textContent:match("^%s*%[!([A-Z]+)%]")
    if tag then q.setAttribute("data-ps-callout",tag) end
  end
end

function app.readMode(other)
  local doc=js.window.document
  local dialog
  local function render(text)
    local content=dom.article{class="psw-article",contenteditable="false"}
    content.appendChild(markdown.renderToDom(text))
    enhance(content)
    return content
  end
  local content=render(editor.getText())
  local side=nil
  if type(other)=="string" and permitted(other) and other:sub(-3)==".md" then
    side=render(space.readPage(other:sub(1,-4)))
    side.prepend(dom.strong{dom.text(other)})
  end
  dialog=dom.dialog{class="psw-dialog psw-reading"..(side and " psw-split" or ""),onclose=function() dialog.remove() end,
    dom.div{class="psw-row",dom.strong{dom.text(editor.getCurrentPage())},btn("返回編輯",function() dialog.close() end),
      btn("列印 / PDF",function() js.window.print() end)},content}
  if side then dialog.appendChild(side) end
  doc.body.appendChild(dialog)
  dialog.showModal()
end
function app.compare()
  local items={}
  for _,file in ipairs(space.listFiles()) do
    if permitted(file.name) and file.name:sub(-3)==".md" and file.name~=editor.getCurrentPage()..".md" then
      table.insert(items,{name=file.name,value=file.name})
    end
  end
  local pick=editor.filterBox("並排閱讀",items)
  if pick then app.readMode(pick.value) end
end

local function migrate(old,new)
  for _,key in ipairs({"stars","tabs"}) do
    local list=entries(key)
    local i=locate(list,old)
    if i then list[i]=new; clientStore.set(prefix..key,list) end
  end
  changed()
end

function app.pageMenu(path)
  if not permitted(path) then return end
  local starred=locate(entries("stars"),path)
  local options={{name=starred and "取消收藏" or "加入收藏",value="star"},
    {name="置頂至收藏首位",value="pin"},{name="複製路徑",value="copy"}}
  local writable=path:sub(-3)==".md" and system.getMode()=="rw" and app.canManageNote(path)
  if writable then
    table.insert(options,{name="重新命名或移動",value="move"})
    table.insert(options,{name="複製筆記",value="duplicate"})
    table.insert(options,{name="移至回收桶",value="trash"})
  end
  local item=editor.filterBox(path,options)
  if not item then return end
  local k=item.value
  if k=="star" or k=="pin" then
    update("stars",path,k=="pin" and "pin" or "toggle")
    editor.flashNotification(k=="pin" and "已置頂" or (starred and "已取消收藏" or "已加入收藏"))
  elseif k=="copy" then editor.copyToClipboard(path)
  elseif writable and k=="trash" then
    if editor.getCurrentPage()==path:sub(1,-4) then return flash("請先離開此筆記，再從首頁移至回收桶。") end
    app.trashNote(path)
  elseif writable and (k=="move" or k=="duplicate") then
    local name=path:sub(1,-4)
    local dest=editor.prompt("完整筆記路徑，不含 .md",k=="move" and name or name.." 副本")
    if not dest or dest==name then return end
    if dest~=dest:match("^%s*(.-)%s*$") or not permitted(dest) or dest:sub(-1)=="/" or dest:lower():sub(-3)==".md" or
       not app.canManageNote(dest..".md") then return flash("無法使用這個路徑。") end
    local ok=pcall(function()
      if editor.getCurrentPage()==name then editor.save() end
      assert(space.fileExists(path) and app.canManageNote(path))
      assert(space.fileExists(dest..".md")==false)
      if k=="move" then
        assert(system.invokeFunction("index.renamePageCommand",{oldPage=name,page=dest})~=false)
        assert(space.fileExists(dest..".md") and not space.fileExists(path))
        migrate(path,dest..".md")
      else
        local text=space.readPage(name)
        assert(space.fileExists(dest..".md")==false)
        assert(space.writePage(dest,text)~=false)
        changed()
      end
    end)
    if ok then editor.flashNotification("已完成 "..dest) else flash("未確認完成，請檢查路徑是否重複或受限。") end
  end
end

function app.context(path)
  return function(e) e.preventDefault(); app.pageMenu(path) end
end

function app.shelf(browse)
  local cards={}
  local function card(path)
    local isFolder=path:sub(-1)=="/"
    local b=btn(isFolder and path or path:gsub("%.md$",""),function()
      if isFolder then browse(path:sub(1,-2)) else jump(path) end
    end,path)
    b.oncontextmenu=app.context(path)
    return dom.div{class="psw-chip",b,btn("⋯",function() app.pageMenu(path) end,"管理 "..path)}
  end
  for _,path in ipairs(entries("stars")) do table.insert(cards,card(path)) end
  return dom.div{class="psw-shelf",dom.div{class="psw-row",btn("快速筆記",app.quickNote),btn("回收桶",app.recycleBin),
    btn("新增收藏",function()
      local options,seen={},{}
      for _,row in ipairs(space.listFiles()) do
        local path=row.name
        if permitted(path) then
          local folder=path:match("^(.*)/")
          while folder and not seen[folder] do
            seen[folder]=true
            table.insert(options,{name=folder.."/",value=folder.."/"})
            folder=folder:match("^(.*)/")
          end
          if path:sub(-3)==".md" then table.insert(options,{name=path:sub(1,-4),value=path}) end
        end
      end
      local pick=editor.filterBox("收藏筆記或資料夾",options)
      if pick then update("stars",pick.value,"add") end
    end)},#cards>0 and dom.div{class="psw-row psw-stars",table.unpack(cards)} or ""}
end

function app.tabs()
  local active=editor.getCurrentPage()..".md"
  local list=entries("tabs")
  if not locate(list,active) then list=update("tabs",active,"add") or {} end
  local strip=dom.div{class="psw-row psw-tabs",["aria-label"]="筆記頁籤"}
  local function tab(path)
    local label=path:match("([^/]+)%.md$") or path
    local b=btn(label,function() if active~=path then jump(path) end end,path)
    b.oncontextmenu=app.context(path)
    local chip
    local close=btn("×",function()
      local keep=update("tabs",path,"remove")
      chip.remove()
      if active==path then
        if #keep>0 and space.fileExists(keep[#keep]) then jump(keep[#keep])
        else editor.navigate(system.getConfig("indexPage","index")) end
      end
    end,"關閉 "..path)
    chip=dom.div{class="psw-chip",["aria-current"]=active==path and "page" or nil,b,close}
    return chip
  end
  for _,path in ipairs(list) do strip.appendChild(tab(path)) end
  strip.appendChild(btn("⋯",function() app.pageMenu(active) end,"管理本頁"))
  strip.appendChild(btn("快速筆記",app.quickNote))
  strip.appendChild(btn("目錄",app.outline))
  strip.appendChild(btn("閱讀",app.readMode))
  strip.appendChild(btn("並排",app.compare))
  return strip
end
```

```space-style
.psw-row,.psw-chip { display:flex; align-items:center; gap:4px; min-width:0; }
.psw-row { padding:5px 0; flex-wrap:wrap; font:500 13px/1.5 system-ui,sans-serif; color:var(--root-color); }
.psw-row button { flex:none; border:1px solid var(--ui-surface-border-color); border-radius:6px; padding:6px 10px; background:var(--panel-background-color); color:inherit; font:inherit; cursor:pointer; }
.psw-row button:hover,.psw-row button:focus-visible { outline:2px solid var(--ui-accent-color); outline-offset:-2px; }
.psw-tabs { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:thin; padding-inline:8px; }
.psw-chip { flex:none; gap:0; max-width:100%; border-radius:6px; background:var(--panel-background-color); }
.psw-chip button { border:0; background:transparent; }
.psw-chip button:first-child { flex:1 1 auto; white-space:nowrap; text-overflow:ellipsis; max-width:210px; overflow:hidden; min-width:0; }
.psw-chip[aria-current="page"] { background:var(--ui-accent-color); color:var(--ui-accent-contrast-color); }
.psw-dialog { box-sizing:border-box; width:min(540px,94vw); max-height:88dvh; overflow:auto; padding:18px; background:var(--root-background-color); color:var(--root-color); border:1px solid var(--ui-surface-border-color); border-radius:12px; }
.psw-dialog:not([open]) { display:none; }
.psw-dialog::backdrop { background:#10141a80; }
.psw-dialog :is(input,textarea) { width:100%; box-sizing:border-box; padding:10px; margin:6px 0; border:1px solid var(--ui-surface-border-color); border-radius:6px; background:var(--panel-background-color); color:inherit; font:16px/1.6 system-ui,sans-serif; }
.psw-reading { width:min(850px,94vw); }
.psw-reading .psw-row { position:sticky; top:-18px; background:var(--root-background-color); justify-content:space-between; overflow-wrap:anywhere; }
.psw-article { overflow-wrap:anywhere; font:var(--editor-font-size)/1.85 var(--editor-font); }
.psw-article img { max-width:100%; }
.psw-article pre { overflow:auto; }
.psw-reading .psw-code { position:static; justify-content:flex-end; }
.psw-code strong { margin-right:auto; }
.psw-nums { float:left; user-select:none; opacity:.55; padding-right:1em; }
.psw-article pre,.psw-article pre code { white-space:pre; line-height:1.6; }
.psw-article img { cursor:zoom-in; }
.psw-zoom { overflow:auto; max-height:65dvh; }
.psw-zoom img { max-width:none; }
.psw-article [data-ps-callout] { border-inline-start:4px solid var(--tone,#648ac5); padding:8px 16px; margin:1em 0; background:var(--panel-background-color); }
.psw-article [data-ps-callout=TIP] { --tone:#47a287; }
.psw-article [data-ps-callout=WARNING] { --tone:#cd9439; }
.psw-article [data-ps-callout=CAUTION] { --tone:#dc6474; }
.psw-article [data-ps-callout=IMPORTANT] { --tone:#9381cc; }
@media screen and (min-width:800px) {
  .psw-split[open] { width:96vw; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
  .psw-split>.psw-row { grid-column:1/-1; }
  .psw-split article { overflow:auto; max-height:72dvh; }
}
@media print {
  body:has(>.psw-reading[open]) > :not(.psw-reading),.psw-reading .psw-row { display:none !important; }
  body:has(>.psw-reading[open]),.psw-reading[open] { position:static!important; overflow:visible!important; max-height:none!important; height:auto!important; width:100%; border:none; }
  .psw-reading::backdrop { background:transparent; }
  .psw-article pre,.psw-article pre code { white-space:pre-wrap; }
}
@media (pointer:coarse) { .psw-row button { min-height:44px; } }
```
