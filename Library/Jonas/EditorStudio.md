# Editor Studio

Open **Workspace: Editor Studio** from a note. **Workspace: Comments** opens its comments sidebar.

```space-lua
if not js or not js.window then return end
local win=js.window
local doc=win.document
local function tr(zh,en)
  local theme=doc.documentElement.getAttribute("data-sb-theme") or ""
  local app=theme:find("CorgiSpace",1,true) and corgiSpace or jonasKB
  if app and app.tr then return app.tr(zh,en) end
  return zh
end
local function btn(label,fn,cls)
  return dom.button{type="button",class=cls or "",onclick=fn,dom.text(label)}
end
local function warn(message) editor.flashNotification(message,"warning") end
local function invokeNative(name)
  if not system.listCommands()[name] then return warn(tr("此功能尚未載入","Command unavailable")) end
  editor.invokeCommand(name)
end
local function context()
  if editor.getCurrentEditor()~="page" then return end
  local page=editor.getCurrentPage()
  if not page or page=="" or page:match("^Databases/[^/]+/Database$") or page:find("[:%c]") or page:lower():match("^library/") or
    page:lower():match("^ps%-recycle/") or page:match("^%.") or page:match("^_plug/") then return end
  local s=editor.getSelection()
  local text=editor.getText()
  if not s or not text or s.from<0 or s.to<s.from or text:sub(s.from+1,s.to)~=s.text then return end
  return {page=page,source=text,a=s.from,b=s.to,value=s.text}
end
local function valid(c)
  if not c or system.getMode()~="rw" or editor.getCurrentEditor()~="page" or editor.getCurrentPage()~=c.page or editor.getText()~=c.source then
    warn(tr("內容、頁面或權限已變動，請重新開啟。","Content or access changed. Reopen the tools.")); return false
  end
  return true
end
local function insert(c,text,replace)
  if not valid(c) then return false end
  local a=replace and c.a or c.b
  local before=c.source:sub(1,a)
  local after=c.source:sub(c.b+1)
  local front=c.source:match("^%-%-%-\r?\n.-\n%-%-%-\r?\n")
  if front and a<#front then warn(tr("請將游標移到屬性區下方。","Move below the frontmatter."));return false end
  local function pad(s) if s=="" or s:sub(-2)=="\n\n" then return "" elseif s:sub(-1)=="\n" then return "\n" else return "\n\n" end end
  local tail=after=="" and "\n" or (after:sub(1,2)=="\n\n" and "" or (after:sub(1,1)=="\n" and "\n" or "\n\n"))
  local chunk=pad(before)..text..tail
  editor.dispatch({changes={from=a,to=c.b,insert=chunk},selection={anchor=a+#chunk},scrollIntoView=true})
  return true
end
local fence=string.rep(string.char(96),3)
local separator="---column---"
local function columns(body)
  local raw=body:gsub("\r\n","\n")
  local left,right=raw:match("^(.-)\n%-%-%-column%-%-%-\n(.*)$")
  if not left then return widget.markdown(body,{evaluate=false}) end
  local function cell(text)
    return dom.div{class="jes-cell",markdown.renderToDom(widget.markdown(text,{evaluate=false}))}
  end
  return widget.htmlBlock(dom.div{class="jes-columns",cell(left),cell(right)})
end
local function columnText(a,b)
  for _,s in ipairs({a,b}) do
    if not s:match("%S") or s:find(separator,1,true) or s:find(fence,1,true) then return end
  end
  return fence.."studio-columns\n"..a.."\n"..separator.."\n"..b.."\n"..fence
end
local function collect(text,kind)
  local list={}
  local function walk(n)
    local t=n.type or ""
    if kind=="comments" and (t=="CommentBlock" or t=="Comment") then
      local body=text:sub(n.from+1,n.to)
      if body:sub(1,4)=="<!--" and body:sub(-3)=="-->" then
        table.insert(list,{pos=n.from,last=n.to,body=body:sub(5,-4):gsub("^%s+",""):gsub("%s+$","")})
      end
      return
    elseif kind=="headings" and t:match("^ATXHeading") then
      local h=text:sub(n.from+1,n.to):gsub("^#+%s*",""):gsub("%s+$","")
      if h~="" and not h:find("[%[%]|@#%c]") then table.insert(list,h) end
    end
    for _,child in ipairs(n.children or {}) do walk(child) end
  end
  walk(markdown.parseMarkdown(text))
  return list
end
local function dialog(title)
  local el
  el=dom.dialog{class="jes-dialog",["aria-label"]=title,onclose=function() el.remove() end,
    dom.header{dom.strong{dom.text(title)},btn(tr("關閉","Close"),function() el.close() end)}}
  doc.body.appendChild(el)
  return el
end
local function field(caption,initial)
  local area=dom.textarea{rows="8",["aria-label"]=caption,placeholder=caption}
  area.value=initial or ""
  return area
end
local function two(c)
  local panel=dialog(tr("雙欄排版","Two columns"))
  local a=field(tr("左欄","Left"),c.value)
  local b=field(tr("右欄","Right"))
  panel.appendChild(dom.p{tr("可用 Markdown。選取的文字將移到左欄，手機上會依序顯示。","Use Markdown. Selected text moves into the left column. Narrow layouts stack both columns.")})
  panel.appendChild(dom.div{class="jes-pair",a,b})
  local message=dom.small{role="status"}
  panel.appendChild(message)
  panel.appendChild(btn(tr("插入雙欄","Insert columns"),function()
    local text=columnText(a.value,b.value)
    if not text then message.textContent=tr("請填寫兩欄，勿使用程式碼圍欄或分隔標記。","Fill both columns without code fences or the column marker.");return end
    if insert(c,text,true) then panel.close() end
  end,"jes-primary"))
  panel.showModal()
  if c.value~="" then b.focus() else a.focus() end
end
local function sourcePicker(c)
  local panel=dialog(tr("同步區塊","Synced block"))
  local search=dom.input{type="search",placeholder=tr("搜尋來源筆記","Find source note"),["aria-label"]=tr("搜尋來源","Search")}
  local list=dom.div{class="jes-list"}
  local names={}
  for _,p in ipairs(space.listPages()) do
    local name=p.name
    if name and name~=c.page and not name:find("[%[%]#|@:%c]") and not name:match("^%.") and
      not name:lower():match("^library/") and not name:lower():match("^ps%-recycle/") and not name:match("^_plug/") then
      table.insert(names,name)
    end
  end
  table.sort(names)
  local function choose(name)
    local ok,text=pcall(space.readPage,name)
    if not ok then return warn(tr("來源已移動或無法讀取","Source unavailable")) end
    local section=dom.select{["aria-label"]=tr("章節","Section"),dom.option{value="",tr("整篇筆記","Entire page")}}
    for _,h in ipairs(collect(text,"headings")) do section.appendChild(dom.option{value=h,dom.text(h)}) end
    local function add()
      if not space.fileExists(name..".md") or space.readPage(name)~=text then return warn(tr("來源已改變，請重新選取","Source changed. Select it again.")) end
      local suffix=section.value~="" and "#"..section.value or ""
      if insert(c,"![["..name..suffix.."]]",false) then panel.close() end
    end
    list.replaceChildren(dom.strong{dom.text(name)},section,btn(tr("插入引用","Insert reference"),add,"jes-primary"))
  end
  local function draw()
    list.replaceChildren()
    local q=search.value:lower()
    local n=0
    local function row(name)
      return btn(name,function() choose(name) end)
    end
    for _,name in ipairs(names) do
      if name:lower():find(q,1,true) then
        n=n+1
        if n<=40 then list.appendChild(row(name)) end
      end
    end
    if n==0 then list.appendChild(dom.small{tr("找不到來源","No matches")}) end
    if n>40 then list.appendChild(dom.small{tr("顯示前 40 筆，請輸入關鍵字縮小範圍。","Showing 40 results. Refine your search.")}) end
  end
  search.oninput=draw
  panel.appendChild(dom.p{tr("引用原文，日後請到來源筆記修改。可選整篇或標題章節。","Embed a page or heading. Edit the original to update the reference.")})
  panel.appendChild(search)
  panel.appendChild(list)
  draw()
  panel.showModal()
  search.focus()
end
local function templates(c)
  local panel=dialog(tr("模板中心","Templates"))
  local date=os.date("%Y-%m-%d")
  local entries={
    {tr("會議紀錄","Meeting"),tr("# 會議紀錄 · ","# Meeting · ")..date..tr("\n\n## 與會者\n\n* \n\n## 決議\n\n* \n\n## 待辦\n\n* [ ] ","\n\n## Attendees\n\n* \n\n## Decisions\n\n* \n\n## Actions\n\n* [ ] ")},
    {tr("每日筆記","Daily"),"# "..date..tr("\n\n## 今日重點\n\n* [ ] \n\n## 紀錄\n\n## 回顧","\n\n## Priorities\n\n* [ ] \n\n## Notes\n\n## Reflection")},
    {tr("專案規劃","Project"),tr("# 專案規劃\n\n## 目標\n\n## 里程碑\n\n* [ ] \n\n## 風險\n\n## 驗收條件","# Project plan\n\n## Goals\n\n## Milestones\n\n* [ ] \n\n## Risks\n\n## Acceptance criteria")},
    {tr("技術排錯","Troubleshooting"),tr("# 問題紀錄\n\n## 環境與版本\n\n## 重現步驟\n\n1. \n\n## 原因\n\n## 解法\n\n## 驗證\n\n* [ ] ","# Issue log\n\n## Environment\n\n## Steps to reproduce\n\n1. \n\n## Cause\n\n## Fix\n\n## Verification\n\n* [ ] ")}
  }
  local choose=dom.select{["aria-label"]=tr("選擇模板","Choose template")}
  for i,v in ipairs(entries) do choose.appendChild(dom.option{value=tostring(i),dom.text(v[1])}) end
  local preview=field(tr("插入前可編輯","Edit before inserting"),entries[1][2])
  choose.onchange=function() preview.value=entries[tonumber(choose.value)][2] end
  panel.appendChild(choose)
  panel.appendChild(preview)
  panel.appendChild(btn(tr("插入目前筆記","Insert into this page"),function()
    if preview.value:match("%S") and insert(c,preview.value,false) then panel.close() end
  end,"jes-primary"))
  panel.appendChild(btn(tr("用原生模板建立新筆記","New page from native template"),function()
    panel.close()
    invokeNative("Page: From Template")
  end))
  panel.showModal()
end
local commentsView="jonas.editorStudio.comments"
local function comments()
  local host=dom.div{class="jes-comments"}
  local function draw()
    local c=context()
    host.replaceChildren()
    if not c then host.appendChild(dom.p{tr("請先開啟一般筆記","Open a note first")});return end
    local entries=collect(c.source,"comments")
    host.appendChild(dom.strong{dom.text(c.page.." · "..#entries)})
    host.appendChild(dom.div{class="jes-row",btn(tr("新增留言","Add comment"),function()
      if valid(c) then editor.focus();invokeNative("Comment: Add") else draw() end
    end),btn(tr("更新","Refresh"),draw)})
    local function card(item)
      local function same()
        if editor.getCurrentPage()==c.page and editor.getText()==c.source then return true end
        draw()
        warn(tr("內容已變動，請重新選取留言。","Content changed. Select a comment again."))
        return false
      end
      local node=dom.div{class="jes-card"}
      node.appendChild(btn(item.body~="" and item.body or tr("空白留言","Empty comment"),function()
        if same() then
          editor.dispatch({selection={anchor=item.pos,head=item.last},scrollIntoView=true})
          editor.focus()
        end
      end,"jes-message"))
      local reply=field(tr("回覆內容","Reply"))
      reply.rows=3
      local box=dom.div{class="jes-response",reply}
      local function send()
        if not same() or not valid(c) then return end
        local value=reply.value
        if not value:match("%S") or value:find("-->",1,true) or value:find("<!--",1,true) then
          warn(tr("回覆不可為空或含留言分隔符。","Enter a reply without comment delimiters."));return
        end
        local pos=item.last-3
        local change="\n\n"..tr("回覆","Reply").." · "..os.date("%Y-%m-%d %H:%M").."\n"..value.."\n"
        editor.dispatch({changes={from=pos,to=pos,insert=change},scrollIntoView=false})
        draw()
      end
      box.appendChild(btn(tr("寫入回覆","Add reply"),send,"jes-primary"))
      box.hidden=true
      node.appendChild(btn(tr("回覆","Reply"),function()
        box.hidden=not box.hidden
        if not box.hidden then reply.focus() end
      end,"jes-reply"))
      node.appendChild(box)
      return node
    end
    for _,item in ipairs(entries) do host.appendChild(card(item)) end
    if #entries==0 then host.appendChild(dom.p{tr("這篇筆記還沒有留言。可先選取文字，再按新增留言。","No comments yet. Select text and add a comment.")}) end
  end
  host.addEventListener("jes-refresh",draw)
  draw()
  return host
end
local figures={
  svg=[=[<svg viewBox="0 0 720 200" xmlns="http://www.w3.org/2000/svg">
  <rect x="36" y="52" width="224" height="96" rx="16" fill="#2563eb"/>
  <path d="M260 100 H452 M438 88 L452 100 L438 112" stroke="var(--fg)" stroke-width="3" fill="none"/>
  <rect x="460" y="52" width="224" height="96" rx="16" fill="#087c73"/>
  <g fill="white" font-size="24" text-anchor="middle">
    <text x="148" y="108">Client</text>
    <text x="572" y="108">Server</text>
  </g>
</svg>]=],
  ["html-diagram"]=[=[<style>
.stack { display:grid; gap:14px; padding:24px; text-align:center; }
.layer { padding:22px; border-radius:14px; background:var(--accent); color:var(--bg); }
</style>
<div class="stack" data-height="340">
  <div class="layer">Application</div>
  <div class="layer">Kernel</div>
  <div class="layer">Hardware</div>
</div>]=]
}
local function addFigure(kind)
  local c=context()
  if c then insert(c,fence..kind.."\n"..figures[kind].."\n"..fence,false)
  else warn(tr("請先開啟一般筆記。","Open a note first.")) end
end
local function defineFigure(kind)
  codeWidget.define{language=kind,render=function(source)
    local host=dom.div{}
    local ok=pcall(function()
      local theme=doc.documentElement.getAttribute("data-sb-theme") or ""
      local folder=theme:find("CorgiSpace",1,true) and "CorgiSpace" or "KnowledgeBase"
      local tools=js.importFromSpace("Library/Jonas/"..folder.."/export.js?v=fig1")
      local launch=nil
      local path="Library/Jonas/codex-studio.js"
      local checked,exists=pcall(space.fileExists,path)
      if checked and exists then
        launch=function()
          local prefix=win.location.pathname:match("^/[^/]+/") or "/"
          js.importFromSpace(path).openStudio(system.getProfile().username,prefix)
        end
      end
      tools.mountFigure(host,kind,source,tr("中","en")=="en",win.client,launch)
    end)
    if not ok then return widget.htmlBlock(dom.pre{dom.text(source)}) end
    return widget.new{display="block",html=host,markdown=fence..kind.."\n"..source.."\n"..fence}
  end}
end
defineFigure("svg")
defineFigure("html-diagram")

local function open()
  local c=context()
  if not c then return warn(tr("請先開啟一般筆記。","Open a note first.")) end
  local panel=dialog(tr("編輯工具","Editor Studio"))
  local function action(title,fn)
    panel.appendChild(btn(title,function()
      panel.close()
      if editor.getCurrentPage()~=c.page then return end
      fn()
    end))
  end
  local function section(title) panel.appendChild(dom.strong{dom.text(title)}) end
  section(tr("內容與排版","Content and layout"))
  action(tr("SVG 向量圖","SVG diagram"),function() addFigure("svg") end)
  action(tr("HTML + CSS 圖","HTML + CSS diagram"),function() addFigure("html-diagram") end)
  action(tr("雙欄排版","Two columns"),function() two(c) end)
  action(tr("同步區塊","Synced block"),function() sourcePicker(c) end)
  action(tr("模板中心","Templates"),function() templates(c) end)
  section(tr("留言與版本","Comments and versions"))
  action(tr("留言側欄","Comments sidebar"),function() view.open(commentsView) end)
  action(tr("本頁版本歷史","Page history"),function() invokeNative("Revision: Page History") end)
  action(tr("建立快照","Create snapshot"),function() invokeNative("Revision: Create snapshot") end)
  action(tr("工作區版本歷史","Space history"),function() invokeNative("Revision: Space History") end)
  panel.showModal()
end
jonasEditorStudio={open=open,addFigure=addFigure}
codeWidget.define{language="studio-columns",render=columns}
view.define{name=commentsView,title=tr("留言","Comments"),command="Workspace: Comments",dock="rhs",content=comments}
command.define{name="Workspace: Editor Studio",run=open}
event.listen{name="editor:pageLoaded",run=function()
  win.requestAnimationFrame(function()
    local nodes=doc.querySelectorAll(".jes-comments")
    for i=0,nodes.length-1 do nodes.item(i).dispatchEvent(js.new(win.Event,"jes-refresh")) end
  end)
end}
```

```space-style
.jes-dialog,.jes-comments,.jes-columns {
  font:14px/1.55 var(--ui-font,system-ui); color:var(--root-color); overflow-wrap:anywhere;
}
.jes-dialog {
  padding:18px; border:1px solid var(--ui-surface-border-color); border-radius:14px;
  width:min(480px,92vw); max-height:85dvh; box-sizing:border-box; overflow:auto;
  background:var(--root-background-color); box-shadow:0 16px 50px #0004;
}
.jes-dialog[open],.jes-comments,.jes-list,.jes-card,.jes-response:not([hidden]) { display:grid; grid-template-columns:minmax(0,1fr); gap:8px; }
.jes-dialog::backdrop { background:#0007; }
.jes-dialog header,.jes-row { display:flex; align-items:center; gap:8px; justify-content:space-between; flex-wrap:wrap; }
.jes-dialog header strong { font-size:18px; }
.jes-dialog > strong { margin-top:6px; font-size:13px; color:var(--ui-accent-color); }
.jes-dialog p,.jes-comments p { margin:4px 0; color:var(--subtle-color); }
:is(.jes-dialog,.jes-comments) :is(input,textarea,button,select) {
  font:inherit; background:var(--subtle-background-color); border:1px solid var(--ui-surface-border-color);
  border-radius:8px; box-sizing:border-box; min-width:0; max-width:100%; padding:8px 12px; color:inherit; min-height:40px;
}
:is(.jes-dialog,.jes-comments) :is(input,textarea,select) { width:100%; background:var(--root-background-color); }
:is(.jes-dialog,.jes-comments) textarea { resize:vertical; }
:is(.jes-dialog,.jes-comments) button { cursor:pointer; overflow-wrap:anywhere; }
:is(.jes-dialog,.jes-comments) :is(button:hover,:focus-visible) { outline:2px solid var(--ui-accent-color); outline-offset:-2px; }
:is(.jes-dialog,.jes-comments) button.jes-primary { background:var(--ui-accent-color); color:var(--ui-accent-contrast-color); }
.jes-dialog small[role=status] { color:var(--tone-danger); }
.jes-dialog small:empty { display:none; }
.jes-list button,.jes-comments .jes-message { white-space:pre-wrap; text-align:start; }
.jes-comments { padding:12px; }
.jes-card { border-top:1px solid var(--ui-surface-border-color); padding-top:10px; }
.jes-card .jes-reply { justify-self:end; }
.jes-columns,.jes-pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.jes-columns { width:100%; white-space:normal; font:inherit; font-family:var(--editor-font); }
.jes-cell { border:1px solid var(--ui-surface-border-color); padding:12px; border-radius:8px; min-width:0; overflow:auto; }
.jes-cell > :first-child { margin-top:0; }
.jes-cell > :last-child { margin-bottom:0; }
.ps-write-row .jes-trigger svg,.ps-write-menu .jes-trigger svg { display:block; width:18px; height:18px; margin:auto; }
@media(max-width:600px) {
  .jes-columns,.jes-pair { grid-template-columns:minmax(0,1fr); gap:8px; }
  :is(.jes-dialog,.jes-comments) :is(input,textarea,select) { font-size:16px; }
  :is(.jes-dialog,.jes-comments) button { min-height:44px; }
  .jes-pair textarea { height:124px; }
  .jes-dialog { padding:12px; }
}
```
