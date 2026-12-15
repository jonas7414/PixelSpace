local function writeMock(value,a,b)
  prepare(value,a,b)
  editor.getSelection=function() return sel end
  editor.getText=function() return docText end
  editor.focus=function() end
  editor.dispatch=function(t)
    local c=t.changes
    prepare(docText:sub(1,c.from)..c.insert..docText:sub(c.to+1),t.selection.anchor,t.selection.head)
    tx=t
  end
end
document.body.appendChild=function(el)
  dialog=el
  el.showModal=function() el.visible=true end
  el.close=function() el.onclose() end
end
do
  writeMock("abc"); perform("blue"); assert(docText=='<span class="psx-blue">abc</span>')
  writeMock("abc"); slash[ownerName.."-fold"](); assert(docText:find("<details>",1,true))
  writeMock(""); slash[ownerName.."-diagram"](); assert(docText:find("flowchart LR",1,true))
  action="lua"; manual="1"; writeMock("print(1)"); perform("snippet"); assert(docText:find("pscode:1:1",1,true))
  writeMock("first\n\nsecond"); perform("arrange")
  local group=dialog[2][1][1]
  group[1].ondragstart({dataTransfer={setData=function() end}})
  group[2].ondrop({preventDefault=function() end})
  dialog[2][2][1].onclick(); assert(docText=="second\n\nfirst")
  perform("arrange"); dialog[2][1][1][1][2].onclick(); docText="new"; dialog[2][2][1].onclick()
  assert(docText=="new")
  writeMock("# A\n## B"); editor.getCursor=function() return 7 end
  assert(app.sections()[2]["aria-current"]=="location")
  local image=node()
  local old=dom.div
  dom.div=function(t) local el=old(t);el.querySelector=function() return image end; return el end
  writeMock("![x](img.png)"); perform("resize")
  dialog[2][2].value="65"; dialog[2][2].input(); dialog[2][3][3].onclick()
  assert(docText=="![x](img.png)<!--psw:65-->" and image.style.width=="65%")
  dom.div=old
  local scroller=node{scrollHeight=600,clientHeight=200,scrollTop=100}
  local host=node()
  app.progress({querySelector=function() return scroller end},host,{})
  assert(tonumber(host[1].style.width:match("[%d.]+"))==25)
  print("PASS: shared core formatting, slash callbacks, diagram source, reorder conflict, outline, resize and progress")
end
do
  docs={["Notes/a.md"]="[[Notes/b|B]] ![img](pic.jpg) [[bad]]\n```\n[[fake]]\n```",
    ["Notes/b.md"]="#tag kernel",["Notes/c.md"]="solo",["Notes/pic.jpg"]="img",
    ["Library/Config.md"]="secret",[".private.md"]="private",["Notes/x.md"]="apiKey"}
  local data=app.catalog()
  assert(data.skipped==1 and #data.rows==4 and #data.attachments==1)
  local a=data.map["Notes/a.md"]
  assert(a.links["Notes/b.md"] and a.links["Notes/pic.jpg"] and a.missing.bad and not a.missing.fake)
  assert(data.map["Notes/b.md"].back["Notes/a.md"])
  local original=editor.filterBox
  editor.open=function(ref) lastPath=ref.path end
  page="Notes/b"; action="反向連結"; app.library()
  dialog[2][1].mouseenter(); assert(dialog[2][1].title:find("Notes/b",1,true))
  dialog[2][1].onclick(); assert(lastPath=="Notes/a.md")
  action="關聯圖"; app.library(); assert(dialog[2][1][1].class=="psx-plot")
  action="孤立筆記"; app.library(); assert(dialog[2][1][1]=="Notes/c.md")
  action="失效連結"; app.library(); assert(dialog[2][1][1]=="bad")
  action="附件"; app.library(); assert(dialog[2][1][1]=="已引用")
  space.listRevisions=function() return {mode="disabled"} end
  action="版本差異"; app.library(); assert(lastMsg:find("未啟用"))
  space.listRevisions=function() return {mode="managed",revisions={{message="edit",rev="123"}}} end
  editor.filterBox=function(title,items) if title=="選擇版本" then return items[1] end;return {value=action} end
  space.getRevisionDiff=function(p,r) assert(r=="123");return "-a\n+b" end
  app.library(); assert(dialog[2][1].class=="psx-minus" and dialog[2][2].class=="psx-mint")
  action="智慧資料夾"; app.library(); dialog[2][2].value="Test"; dialog[2][3].value="in:Notes #tag"; dialog[2][4].onclick()
  app.sidebar()[4].onclick(); assert(#dialog[2]==1 and dialog[2][1][1]=="Notes/b.md")
  writeMock(""); action="模板中心"; app.library(); dialog[2][1][2].onclick(); dialog[2][6].onclick()
  assert(docText:find(ownerName=="pixelspace" and "Kernel Log" or "資料來源",1,true))
  editor.filterBox=original
  print("PASS: graph, references, aliases, excluded files, orphan, attachment, history, saved filters and templates")
end
