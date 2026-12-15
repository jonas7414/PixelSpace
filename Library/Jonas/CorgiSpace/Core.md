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
```
