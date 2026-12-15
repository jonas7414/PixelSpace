---
description: CorgiSpace shared workspace extensions
pageDecoration:
  hide: true
---

# CorgiSpace Core

```space-lua
corgiSpace=corgiSpace or {}
local app=corgiSpace
local prefix="jonas.CorgiSpace.core."
local fence=string.rep(string.char(96),3)
local function warn(msg) editor.flashNotification(msg,"warning") end
local function btn(label,fn)
  return dom.button{type="button",onclick=fn,dom.text(label)}
end
local function panel(title,body)
  local box
  box=dom.dialog{class="psw-dialog psx",onclose=function() box.remove() end,
    dom.div{class="psw-row",dom.strong{dom.text(title)},btn("關閉",function() box.close() end)},body}
  js.window.document.body.appendChild(box)
  box.showModal()
  return box
end
local function pick(title,items)
  local options={}
  for _,item in ipairs(items) do table.insert(options,{name=item,value=item}) end
  local choice=editor.filterBox(title,options)
  if choice then return choice.value end
end
local function replace(s,value)
  app.replaceChecked(s,s.a,s.b,value,0,#value)
end
local function arrange(s)
  local text=s.value~="" and s.value or s.text
  if text:find(fence,1,true) or text:find("~~~",1,true) or text:match("^%-%-%-\n") then
    return warn("請只選取一般段落，排除程式碼和前置設定。")
  end
  local blocks,spaces={},{}
  local start=1
  while true do
    local a,b=text:find("\n\n+",start)
    table.insert(blocks,text:sub(start,a and a-1 or #text))
    if not a then break end
    table.insert(spaces,text:sub(a,b))
    start=b+1
  end
  if #blocks<2 then return warn("請以空白行區分段落。") end
  local list=dom.div{}
  local dragging,box
  local function draw()
    local group=dom.div{}
    for i,v in ipairs(blocks) do
      local idx=i
      local function move(src,dst)
        if not src or not blocks[dst] then return end
        local item=table.remove(blocks,src)
        table.insert(blocks,dst,item)
        dragging=nil
        draw()
      end
      group.appendChild(dom.div{class="psw-row psx-grip",draggable="true",
        ondragstart=function(e) dragging=idx; e.dataTransfer.setData("text/plain",tostring(idx)) end,
        ondragend=function() dragging=nil end,ondragover=function(e) e.preventDefault() end,
        ondrop=function(e) e.preventDefault(); move(dragging,idx) end,
        btn("上移",function() move(idx,idx-1) end),btn("下移",function() move(idx,idx+1) end),
        dom.span{dom.text("⠿ "..v:sub(1,60))}})
    end
    list.replaceChildren(group)
  end
  draw()
  box=panel("段落排序",dom.div{list,dom.div{class="psw-row",btn("套用",function()
    local out={}
    for i,v in ipairs(blocks) do table.insert(out,v..(spaces[i] or "")) end
    box.close()
    if s.value=="" then s.a=0; s.b=#s.text end
    replace(s,table.concat(out))
  end)}})
end

local function resize(s)
  local src=s.value:match("^!%[[^%]]*%]%([^\n]+%)$")
  if not src then return warn("請選取完整的 Markdown 圖片語法。") end
  local body=dom.div{}
  body.appendChild(markdown.renderToDom(src))
  local img=body.querySelector("img")
  if not img then return warn("圖片無法預覽。") end
  local box
  local size=dom.input{type="range",min="10",max="100",value="100",["aria-label"]="圖片寬度百分比"}
  local label=dom.strong{"100%"}
  local function update()
    label.textContent=size.value.."%"
    img.style.width=label.textContent
  end
  size.addEventListener("input",update)
  local handle=btn("拖曳調整寬度",function() end)
  handle.style.touchAction="none"
  handle.addEventListener("pointerdown",function(e) handle.setPointerCapture(e.pointerId) end)
  handle.addEventListener("pointermove",function(e)
    if handle.hasPointerCapture(e.pointerId) then
      local rect=body.getBoundingClientRect()
      size.value=tostring(math.floor(100*(e.clientX-rect.left)/rect.width))
      update()
    end
  end)
  local prev=s.text:sub(s.b+1):match("^<!%-%-psw:%d+%-%->") or ""
  size.value=prev:match("%d+") or "100"
  update()
  box=panel("圖片尺寸",dom.div{body,size,dom.div{class="psw-row",handle,label,btn("保存",function()
    box.close()
    app.replaceChecked(s,s.a,s.b+#prev,src.."<!--psw:"..size.value.."-->",0,#src)
  end)}})
end
local colors={blue=true,red=true,mint=true,amber=true}
function app.extraEdit(kind,s,commit)
  if colors[kind] then
    if s.value=="" or s.value:find("[<>\n]") then warn("請選取單行純文字。")
    else replace(s,'<span class="psx-'..kind..'">'..s.value..'</span>') end
  elseif kind=="arrange" then arrange(s)
  elseif kind=="resize" then resize(s)
  elseif kind=="fold" then replace(s,"\n<details>\n<summary>標題</summary>\n\n"..s.value.."\n\n</details>\n")
  elseif kind=="diagram" then
    if not s.value:find(fence,1,true) then replace(s,"\n"..fence.."mermaid\n"..(s.value=="" and "flowchart LR\n  A --> B" or s.value).."\n"..fence.."\n") end
  elseif kind=="snippet" then
    local lang=pick("程式語言",{"c","cpp","bash","python","sql","lua","javascript","json","yaml","text"})
    if not lang then return true end
    local file=editor.prompt("檔名（可留空）","")
    if not file or file:find("[^%w%._%-/]") or file:find("%-%-") then return true end
    local lines=editor.prompt("高亮行號，以逗號分隔","")
    if not lines or lines:find("[^0-9,]") or s.value:find(fence,1,true) then warn("請確認行號與程式碼內容。"); return true end
    replace(s,"\n<!--pscode:"..file..":"..lines.."-->\n"..fence..lang.."\n"..s.value.."\n"..fence.."\n")
  elseif kind=="toc" then
    if view and view.open then view.open("corgispace.sections") else app.outline() end
  else return false end
  return true
end

function app.decorate(article,text)
  local images=article.querySelectorAll("img")
  local i=0
  for tail in text:gmatch("!%[[^%]]*%]%([^\n%)]*%)([^\n!]*)") do
    local width=tonumber(tail:match("^<!%-%-psw:(%d+)%-%->"))
    if width and width>=10 and width<=100 and i<images.length then images.item(i).style.width=width.."%" end
    i=i+1
  end
  local blocks=article.querySelectorAll("pre")
  local index=0
  local meta=nil
  local inside=false
  for line in (text.."\n"):gmatch("([^\n]*)\n") do
    if line:sub(1,3)==fence then
      if not inside then
        local file,nums=(meta or ""):match("^<!%-%-pscode:([%w%._%/-]*):([%d,]*)%-%->$")
        if file and index<blocks.length then
          local pre=blocks.item(index)
          pre.before(dom.strong{dom.text(file)})
          local code=pre.querySelector("code")
          if code and nums~="" then
            local mark={}
            for n in nums:gmatch("%d+") do mark[tonumber(n)]=true end
            local rows={}
            for row in (code.textContent.."\n"):gmatch("([^\n]*)\n") do
              table.insert(rows,dom.span{class=mark[#rows+1] and "psx-amber" or "",dom.text(row.."\n")})
            end
            code.replaceChildren(table.unpack(rows))
          end
        end
        index=index+1
      end
      inside=not inside
    end
    meta=line
  end
end
function app.progress(col,host,signal)
  if not col.querySelector then return end
  if app.hover and col.addEventListener then app.hover(col,signal) end
  local pending=nil
  js.window.document.addEventListener("selectionchange",function()
    if pending then js.window.clearTimeout(pending) end
    pending=js.window.setTimeout(function()
      if not signal.aborted then event.dispatch("corgispace.cursor",{}) end
    end,180)
  end,{signal=signal})
  local el=col.querySelector(".cm-scroller")
  if not el or not el.addEventListener or not el.scrollHeight then return end
  local bar=dom.div{class="psx-progress"}
  local function update()
    local total=el.scrollHeight-el.clientHeight
    bar.style.width=tostring(total>0 and math.min(100,100*el.scrollTop/total) or 100).."%"
  end
  host.appendChild(bar)
  el.addEventListener("scroll",update,{signal=signal})
  update()
end
if slashCommand and slashCommand.define then
  for _,pair in ipairs({{"fold","摺疊區塊"},{"diagram","Mermaid"},{"snippet","程式碼設定"},{"table","表格"},{"note","資訊框"}}) do
    local id=pair[1]
    slashCommand.define{name="corgispace-"..id,displayName=pair[2],group="CorgiSpace",exceptContexts={"FencedCode","FrontMatter"},
      run=function() app.formatSelection(id) end}
  end
end
function app.sections()
  local box=dom.div{class="psw-row psx-sections"}
  local cursor=editor.getCursor()
  local _,count=editor.getText():sub(1,cursor):gsub("\n","")
  local active=nil
  for _,entry in ipairs(app.headings()) do
    local line=tonumber(entry.value)
    local button=btn(entry.name,function() editor.moveCursorToLine(line,1,true) end)
    if line<=count+1 then active=button end
    box.appendChild(button)
  end
  if active then active.setAttribute("aria-current","location") end
  return box
end
if view and view.define then
  view.define{name="corgispace.sections",title="文章目錄",dock="rhs",content=app.sections,
    refreshOn={"editor:pageLoaded","editor:pageSaved","corgispace.cursor"}}
end
local function saved(key)
  local value=clientStore.get(prefix..key)
  if type(value)=="table" then return value end
  return {}
end
local function put(key,data) clientStore.set(prefix..key,data) end
local function libraryPath(path)
  if type(path)~="string" or path=="" or path:find("[:%c]") or path:find("\\",1,true)
    or path:sub(1,1)=="/" or path:find("//",1,true) then return false end
  local name=path:lower()
  local home=system.getConfig("indexPage","index")
  if type(home)~="string" or name==home:lower() or name==home:lower()..".md" then return false end
  for part in name:gmatch("[^/]+") do
    if part:find("^[%._@]") or part=="library" or part=="ps-recycle" or part=="system" or
      part=="home.md" or part=="index.md" or part=="config.md" or part=="settings.md" then return false end
  end
  return true
end
local function read(path)
  if not libraryPath(path) or path:sub(-3)~=".md" then return end
  local ok,t=pcall(space.readPage,path:sub(1,-4))
  if ok and type(t)=="string" and not t:find("space%-lua") and not t:find("apiKey") then return t end
end
function app.hover(col,signal)
  col.addEventListener("mouseover",function(e)
    local link=e.target.closest(".sb-wiki-link")
    if not link or link.getAttribute("data-ps-preview") then return end
    local href=link.getAttribute("href")
    if not href or href:find(":",1,true) then return end
    local ok,path=pcall(js.window.decodeURIComponent,href:match("^[^#?]+") or "")
    if not ok then return end
    path=path:gsub("^/",""):gsub("%.md$","")
    local text=read(path..".md")
    if text and link.isConnected then
      link.title=text:sub(1,420)
      link.setAttribute("data-ps-preview","1")
    end
  end,{signal=signal})
end
local function pageButton(path,box)
  local b=btn(path,function()
    if not space.fileExists(path) then return warn("來源已移動。") end
    if box then box.close() end
    editor.open({path=path})
  end)
  if path:sub(-3)==".md" then
    b.addEventListener("mouseenter",function() b.title=(read(path) or ""):sub(1,420) end)
  end
  return b
end
local function catalog()
  local map,rows,attachments={},{},{}
  for _,f in ipairs(space.listFiles()) do
    if libraryPath(f.name) then
      map[f.name]={file=f,links={},back={}}
      if f.name:sub(-3)==".md" then table.insert(rows,f.name) else table.insert(attachments,f.name) end
    end
  end
  table.sort(rows); table.sort(attachments)
  local skipped=0
  local function link(row,target)
    target=target:match("^([^|#@]+)") or ""
    target=target:gsub("^<",""):gsub(">$","")
    if target=="" or target:find("^[%w+.-]+:") or target:sub(1,2)=="//" then return end
    local dir=row.file.name:match("^(.*/)") or ""
    local relative=dir..target:gsub("^%./","")
    target=target:gsub("^/","")
    for _,path in ipairs({target,target..".md",relative,relative..".md"}) do
      if map[path] then
        if row~=map[path] then row.links[path]=true; map[path].back[row.file.name]=true end
        return
      end
    end
    if libraryPath(target) then row.missing[target]=true end
  end
  for i,path in ipairs(rows) do
    local row=map[path]
    row.missing={}
    if i<=300 and (row.file.size or 0)<=262144 then row.body=read(path) end
    if row.body then
      local inside=false
      for line in (row.body.."\n"):gmatch("([^\n]*)\n") do
        if line:match("^%s*"..fence) or line:match("^%s*~~~") then inside=not inside
        elseif not inside then
          for ref in line:gmatch("%[%[([^%]]+)%]%]") do link(row,ref) end
          for ref in line:gmatch("%]%(([^%)]+)%)") do link(row,ref) end
        end
      end
    else skipped=skipped+1 end
  end
  return {map=map,rows=rows,attachments=attachments,skipped=skipped}
end
app.catalog=catalog

local function results(title)
  local list=dom.div{class="psw-row psx-sections"}
  return list,panel(title,list)
end
local function graph(data,path)
  local list,box=results("關聯圖 · 點節點展開")
  local function draw(center)
    local row=data.map[center]
    if not row then return warn("請從一般筆記開啟關聯圖。") end
    local group=dom.div{}
    local plot=dom.div{class="psx-plot"}
    local paths={}
    for _,name in ipairs(data.rows) do
      if row.links[name] or row.back[name] then table.insert(paths,name) end
    end
    local size=math.min(#paths,8)
    local root=pageButton(center,box)
    root.className="psx-node"
    plot.appendChild(root)
    for i,name in ipairs(paths) do
      local target=name
      local b=btn((row.back[target] and "← " or "→ ")..target,function() draw(target) end)
      if i<=size then
        local angle=(i-1)*2*math.pi/size
        local edge=dom.span{class="psx-edge"}
        edge.style.transform="rotate("..angle.."rad)"
        plot.appendChild(edge)
        b.className="psx-node"
        b.style.left=(50+37*math.cos(angle)).."%"
        b.style.top=(50+37*math.sin(angle)).."%"
        b.title=target
        plot.appendChild(b)
      else group.appendChild(b) end
    end
    group.prepend(plot)
    list.replaceChildren(group)
  end
  draw(path)
end
local function history(path)
  local ok,info=pcall(space.listRevisions,path)
  if not ok or not info or info.mode=="disabled" then return warn("此 Space 未啟用版本記錄。") end
  local choices={}
  if info.uncommitted then table.insert(choices,{name="尚未提交",value=""}) end
  for _,r in ipairs(info.revisions) do table.insert(choices,{name=r.message.." · "..r.rev:sub(1,8),value=r.rev}) end
  if #choices==0 then return warn("尚無版本。") end
  local item=editor.filterBox("選擇版本",choices)
  if not item then return end
  local success,diff=pcall(space.getRevisionDiff,path,item.value~="" and item.value or nil)
  if not success or type(diff)~="string" then return warn("讀取差異失敗。") end
  local body=dom.pre{class="psx-diff"}
  for line in (diff.."\n"):gmatch("([^\n]*)\n") do
    local sign=line:sub(1,1)
    body.appendChild(dom.span{class=sign=="+" and "psx-mint" or sign=="-" and "psx-minus" or "",dom.text(line.."\n")})
  end
  panel("此版本相對前一版",body)
end

local function snippets(key,title,defaults,use)
  local data=saved(key)
  if not data.ready then data={ready=true,items=defaults} end
  local list,box=results(title)
  local name=dom.input{placeholder="名稱"}
  local value=dom.textarea{rows="8",placeholder="內容"}
  local function draw()
    local group=dom.div{}
    for _,item in ipairs(data.items) do
      local entry=item
      group.appendChild(btn(entry.name,function() name.value=entry.name; value.value=entry.value end))
    end
    list.replaceChildren(group)
  end
  draw()
  list.appendChild(name); list.appendChild(value)
  local function save(remove)
    if not name.value:match("%S") or not value.value:match("%S") then return warn("名稱與內容不可空白。") end
    if remove and not editor.confirm("移除「"..name.value.."」？") then return end
    for i,item in ipairs(data.items) do if item.name==name.value then table.remove(data.items,i); break end end
    if not remove then table.insert(data.items,{name=name.value,value=value.value}) end
    put(key,data)
    box.close()
  end
  list.appendChild(btn("儲存同名項目",function() save(false) end))
  list.appendChild(btn("移除",function() save(true) end))
  list.appendChild(btn("套用",function()
    if value.value:match("%S") then local text=value.value; box.close(); use(text) end
  end))
end
local function template()
  local s=app.capture()
  if not s then return end
  local defaults={{name="每週報告",value="## 本週進度\n\n## 過程\n\n## 下週計畫\n"}}
  if prefix:find("Pixel",1,true) then
    table.insert(defaults,{name="BSP Debug",value="## 平台與版本\n\n## 重現步驟\n\n## Kernel Log\n\n## 根因與驗證\n"})
    table.insert(defaults,{name="Yocto Build",value="## Machine / Image\n\n## Recipe\n\n## Build Log\n\n## 修正\n"})
  else
    table.insert(defaults,{name="資料分析",value="## 問題與指標\n\n## 資料來源\n\n## 清洗與限制\n\n## 結論\n"})
    table.insert(defaults,{name="SQL 查詢",value="## 資料表\n\n"..fence.."sql\n\n"..fence.."\n\n## 結果\n"})
  end
  snippets("templates","模板中心",defaults,function(v)
    if s.value~="" and not editor.confirm("以模板取代選取內容？") then return end
    replace(s,v)
  end)
end
local function findNotes(q)
  local data=catalog()
  local list,box=results("搜尋 · 略過 "..data.skipped.." 篇")
  local count=0
  for _,path in ipairs(data.rows) do
    local row=data.map[path]
    local match=row.body~=nil
    for word in q:lower():gmatch("%S+") do
      local date=word:match("^after:(%d%d%d%d%-%d%d%-%d%d)$")
      local folder=word:match("^in:(.+)$")
      if date then
        local t=tonumber(row.file.lastModified) or 0
        if t>100000000000 then t=math.floor(t/1000) end
        if os.date("%Y-%m-%d",t)<date then match=false end
      elseif folder then
        if path:lower():sub(1,#folder+1)~=folder.."/" then match=false end
      elseif not (path.." "..(row.body or "")):lower():find(word,1,true) then match=false end
    end
    if match then list.appendChild(pageButton(path,box)); count=count+1 end
  end
  if count==0 then list.appendChild(dom.p{"沒有符合的筆記。"}) end
end

function app.library()
  local mode=pick("筆記管理",{"關聯圖","反向連結","孤立筆記","失效連結","附件","版本差異","智慧資料夾","模板中心"})
  if not mode then return end
  local path=editor.getCurrentPage()..".md"
  if mode=="模板中心" then return template() end
  if mode=="智慧資料夾" then return snippets("search","智慧資料夾",{{name="待辦",value="- [ ]"}},findNotes) end
  if mode=="版本差異" then return history(path) end
  local data=catalog()
  if mode=="關聯圖" then return graph(data,path) end
  local list,box=results(mode.." · 略過 "..data.skipped.." 篇")
  local count=0
  local function add(p,label)
    count=count+1
    if label then list.appendChild(dom.small{dom.text(label)}) end
    list.appendChild(pageButton(p,box))
  end
  if mode=="附件" then
    for _,p in ipairs(data.attachments) do add(p,next(data.map[p].back) and "已引用" or "未找到引用") end
  else
    for _,p in ipairs(data.rows) do
      local r=data.map[p]
      if mode=="反向連結" and r.links[path] then add(p)
      elseif mode=="孤立筆記" and r.body and not next(r.back) and not next(r.links) then add(p)
      elseif mode=="失效連結" then for target,_ in pairs(r.missing) do add(p,target) end end
    end
  end
  if count==0 then list.appendChild(dom.p{"沒有結果。"}) end
end
function app.sidebar()
  local group=dom.div{class="psw-row psx-sections",btn("筆記管理",app.library),btn("模板中心",template)}
  for _,item in ipairs(saved("search").items or {}) do
    local queryText=item.value
    group.appendChild(btn(item.name,function() findNotes(queryText) end))
  end
  return group
end

```

```space-style
.psx { width:min(700px,94vw); }
.psx img { max-width:100%; }
.psx-grip { cursor:grab; border-bottom:1px solid var(--ui-surface-border-color); overflow-wrap:anywhere; }
.psx-blue { color:#538adb; }
.psx-red { color:#db606e; }
.psx-mint { background:#44ba913d; }
.psx-amber { background:#e9ab435c; }
.psx-progress { height:2px; background:var(--ui-accent-color); }
.psx-sections button { width:100%; text-align:left; white-space:pre-wrap; }
.psx-sections [aria-current] { border-color:var(--ui-accent-color); }
.psx-diff { overflow:auto; white-space:pre-wrap; }
.psx-minus { background:#e9697044; }
.psx-plot { position:relative; aspect-ratio:1; isolation:isolate; }
.psx-plot .psx-node { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); width:25%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.psx-edge { position:absolute; top:50%; left:50%; width:37%; height:1px; background:currentColor; opacity:.4; transform-origin:left; z-index:-1; }
```
