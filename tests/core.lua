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
  writeMock("abc"); slash[ownerName.."-fold"](); assert(docText:find("- ▸ 標題",1,true) and docText:find("abc",1,true))
  for index,header in ipairs({"flowchart LR","gantt","mindmap","sequenceDiagram"}) do
    writeMock("keep"); slash[ownerName.."-chart"]()
    assert(docText=="keep" and #dialog[2]==4)
    dialog[2][index].onclick()
    assert(docText:find("keep",1,true) and docText:find("mermaid\n"..header.."\n",1,true))
  end
  writeMock(""); slash[ownerName.."-diagram"](); assert(docText:find("flowchart LR",1,true))
  for id,header in pairs({gantt="gantt",mindmap="mindmap",sequence="sequenceDiagram"}) do
    writeMock(""); slash[ownerName.."-"..id](); assert(docText:find("mermaid\n"..header.."\n",1,true))
  end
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
  assert(host[1].style.width==nil,"must not force layout during mount")
  frame()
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
do
  local original=system.invokeFunction
  local sent,answer,calls=nil,"reply",0
  system.invokeFunction=function(cmd,args)
    if cmd=="index.renamePageCommand" then return original(cmd,args) end
    assert(cmd=="silverbullet-ai.chat" and not args.useTools)
    calls=calls+1
    sent=args.messages
    return {response=answer}
  end
  page="Work/Source"; writeMock("old\n\nkeep")
  docs={["Work/Source.md"]=docText,["Work/Other.md"]="driver",["Library/Config.md"]="secret",
    ["Work2/B.md"]="private",["Dest/X.md"]="target"}
  dom.textarea=function(t) return node(t) end
  local chat=app.assistant()
  local actions=chat[7]
  chat[4].value="summary"
  confirmResult=false; actions[1].onclick(); assert(calls==0)
  confirmResult=true; chat[6][1].onclick(); actions[1].onclick()
  assert(calls==1 and sent[1].content:find("old") and not sent[1].content:find("secret"))
  chat[4].value="again"; actions[1].onclick(); assert(#sent==3)
  chat[6][2].onclick()
  local list=dialog[2]
  for _,label in ipairs(list) do
    if label[2]=="Work/" then label[1].checked=true; label[1].change() end
  end
  list[#list].onclick()
  actions[6].onclick(); assert(sent[1].content:find("driver") and not sent[1].content:find("private"))
  answer="new\n\nreplace"; actions[2].onclick()
  local body=dialog[2]
  body[1][3][1].onclick(); body[2][3][2].onclick(); body[3][1].onclick()
  assert(docText=="new\n\nkeep",docText)
  writeMock("old"); answer="changed"; actions[2].onclick()
  dialog[2][1][3][1].onclick(); docText="external"; dialog[2][2][1].onclick()
  assert(docText=="external")
  writeMock("log"); actions[3].onclick(); assert(sent[1].content:find("log"))
  actions[4].onclick(); assert(sent[1].content:find("Work/Source"))
  local oldList=space.listFiles
  space.listFiles=function()
    local rows=oldList()
    for _,r in ipairs(rows) do if r.name=="Work/Other.md" then r.lastModified=os.time()*1000 end end
    return rows
  end
  actions[5].onclick(); assert(sent[1].content:find("driver") and not sent[1].content:find("private"))
  space.listFiles=oldList
  manual="saved"; chat[1][2].onclick(); chat[1][3].onclick()
  local history=dialog[2][2][1]
  assert(history[1][1][1]=="saved")
  history[1][2].onclick()
  chat[6][3].onclick(); dialog[2][1][1].onclick(); dialog[2][6].onclick()
  assert(chat[4].value:find("技術摘要") or chat[4].value:find("整理重點"))
  chat[1][4].onclick(); assert(dialog[2][2][1]:find("未連接"))
  app.gatewayUsage=function() return {tokens=127,cost_usd=0.12,period="test"} end
  chat[1][4].onclick(); assert(dialog[2][2][1]:find("127 tokens"))
  local plan={{path="Work/Other.md",body="driver"}}
  local function move(reply) app.archiveReview(plan,{"Dest/"},reply) end
  move("1:9"); move("1:1\n1:1"); move("../"); assert(docs["Work/Other.md"]=="driver")
  confirmResult=false;move("1:1");confirmResult=true; assert(not docs["Dest/Other.md"])
  docs["Dest/Other.md"]="existing"; move("1:1"); assert(docs["Dest/Other.md"]=="existing")
  docs["Dest/Other.md"]=nil; docs["Work/Other.md"]="edit"; move("1:1"); assert(not docs["Dest/Other.md"])
  docs["Work/Other.md"]="driver"; move("1:1"); assert(docs["Dest/Other.md"]=="driver" and not docs["Work/Other.md"],lastMsg)
  system.invokeFunction=function() error("offline") end
  actions[3].onclick(); assert(lastMsg:find("無法取得回答"))
  system.invokeFunction=original
  print("PASS: chat consent, multi-turn, folders, partial diff, stale guard, tasks, history, billing, archive validation and offline handling")
end
do
  local chat=app.assistant()
  chat[4].value="apiKey = fake"
  chat[7][1].onclick()
  assert(lastMsg:find("敏感欄位"))
  local oldNew=js.new
  js.new=function() return {decode=function(bytes) assert(bytes=="bytes"); return "fixture" end} end
  js.window.JSON={parse=function(text) assert(text=="fixture"); return {tokens=42,cost_usd=0.01,period="demo"} end}
  app.gatewayUsage=nil
  docs["Library/justyns/GatewayUsage.json"]="bytes"
  chat[1][4].onclick(); assert(dialog[2][2][1]:find("42 tokens",1,true))
  js.new=oldNew
  print("PASS: sensitive-field rejection and per-Space Gateway aggregate file adapter")
end
