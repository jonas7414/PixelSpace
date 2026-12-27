let searchTimer,searchRevision=0
function chooseModel(desired={}){
  const pick=models.find(m=>m.id===desired.model)||models.find(m=>m.default)||models[0]
  model.replaceChildren(...models.map(m=>new Option(m.name,m.id)))
  if(!pick){model.add(new Option(t('無可用模型','No models'),''));effort.replaceChildren();return}
  model.value=pick.id
  if(desired.model&&desired.model!==pick.id){
    model.add(new Option(t('原模型已下架，請重選','Select a replacement model'),''))
    model.value=''
    effort.replaceChildren()
    notice.textContent=t('請選擇可用的模型再送出。','Choose a model before sending.')
  }else chooseEffort(desired.effort)
}
function chooseEffort(wanted){
  const pick=models.find(m=>m.id===model.value)
  const display={none:'無',minimal:'極低',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最高',ultra:'極高'}
  speed.value=''
  effort.replaceChildren()
  if(!pick)return
  for(const e of pick.efforts)effort.add(new Option(t(display[e]||e,e),e))
  if(!pick.efforts.length)effort.add(new Option(t('預設','Default'),''))
  effort.value=pick.efforts.includes(wanted)?wanted:pick.effort
}
async function loadModels(refresh=false){
  const {models:list}=await post('models',{refresh})
  const desired=refresh?{model:model.value,effort:effort.value}:chat||prefs
  models=list
  chooseModel(desired)
  if(!models.length)notice.textContent=t('請在設定更新模型清單。','Refresh models in settings.')
}
model.onchange=()=>{chooseEffort();controls()}
effort.onchange=()=>{speed.value=''}
speed.onchange=()=>{
  const pick=models.find(m=>m.id===model.value)
  if(!pick||!speed.value)return
  const order=['none','minimal','low','medium','high','xhigh','max','ultra']
  const sorted=pick.efforts.filter(e=>order.includes(e)).sort((a,b)=>order.indexOf(a)-order.indexOf(b))
  effort.value=(speed.value==='quick'?(sorted.includes('low')?'low':sorted[0]):
    speed.value==='deep'?sorted.at(-1):pick.effort)||pick.effort
}
function setForm(p){
  $('#personal').value=p.personal
  $('#language').value=p.language
  $('#length').value=p.length
  $('#figureStyle').value=p.style
}
$('#settings').onclick=()=>{
  if(!options.hidden){panes();return}
  setForm(prefs)
  panes(options)
  $('#language').focus()
}
$('#doneSettings').onclick=()=>panes()
$('#refreshModels').onclick=()=>task(async()=>{
  notice.textContent=''
  await loadModels(true)
  if(!notice.textContent)notice.textContent=t('已更新模型。','Model list refreshed.')
})
$('#defaults').onclick=()=>{setForm(defaults);chooseModel(defaults);controls()}
$('#saveSettings').onclick=()=>task(async()=>{
  ensure(model.value,t('請先選擇模型。','Select a model first.'))
  const data=await post('prefs',{prefs:{model:model.value,effort:effort.value,personal:$('#personal').value,
    language:$('#language').value,length:$('#length').value,style:$('#figureStyle').value}})
  prefs=data.prefs
  panes()
  notice.textContent=t('已儲存本帳號偏好。','Preferences saved.')
})
function startChat(isTemp){
  if((input.value.trim()||proposal||temp)&&!confirm(t('另開對話並清除目前草稿與臨時訊息？','Clear draft and temporary messages?')))return
  return task(async()=>{
    if(!isTemp)await post('new')
    wipe()
    if(isTemp)temp=uid()
    chooseModel(prefs)
    input.focus()
  })
}
$('#temporary').onclick=()=>startChat(!temp)
function older(page){
  if(!page.before)return
  const more=button(log,t('較早的訊息','Earlier turns'),()=>task(async()=>{
    const prev=await post('open',{chat:chat.id,before:page.before})
    const before=log.scrollHeight
    more.remove()
    showChat(prev,true)
    log.scrollTop=log.scrollHeight-before
    notice.textContent=''
  }))
  more.id='moreTurns'
  log.prepend(more)
}
function showChat(page,prepend=false){
  const buffer=d.createDocumentFragment()
  if(!prepend){
    wipe()
    chat=page.session
    if(models.length)chooseModel(chat)
    if(chat.archived)notice.textContent=t('這段對話已封存，解除封存才能繼續。','Unarchive this chat to continue.')
  }
  for(const item of page.turns||[]){
    const mine=d.createElement('article')
    mine.className='mine'
    mine.textContent=item.question
    const out=d.createElement('article')
    buffer.append(mine,out)
    if(item.status==='completed')cards.render(out,item.answer,{...item,chat:page.session.id})
    else if(item.status==='working'&&!prepend){
      out.textContent=t('正在接回原本的回覆…','Reconnecting…')
      resume={...item,out,mine,chat:page.session.id}
    }else out.textContent=item.status==='interrupted'?t('已中斷','Interrupted'):t('上次回覆未完成。','Reply incomplete.')
  }
  log.prepend(buffer)
  older(page)
  if(!prepend){tracking=true;follow()}
}
async function openChat(id){
  if((input.value.trim()||temp)&&!confirm(t('切換對話並清除草稿與臨時訊息？','Switch chats and clear draft and temporary messages?')))return
  await task(async()=>showChat(await post('open',{chat:id})))
  resumed()
}
async function change(row,op){
  let value
  if(op==='title'){
    value=prompt(t('對話名稱','Chat name'),row.title)?.trim()
    if(!value||value===row.title)return
    if(value.length>100){notice.textContent=t('標題最多 100 字元。','Title limited to 100 characters.');return}
  }else if(op==='delete'){
    if(!confirm(t('從 Studio 移除這段對話、圖卡和生成圖片？已插入筆記的內容會保留。','Remove this chat and its images from Studio? Attachments already inserted will remain.')))return
  }else value=!row[op]
  await task(async()=>{
    if(op==='delete')await post('delete',{chat:row.id})
    else await post('update',{chat:row.id,field:op,value})
    if(chat?.id===row.id){
      if(op==='delete'||(op==='archived'&&value)){
        wipe()
        chooseModel(prefs)
        panes(drawer)
      }else chat[op]=value
    }
    await history()
    notice.textContent=''
  })
}
async function history(offset=0){
  const list=$('#chatList'),more=$('#moreChats')
  const archived=$('#archiveTab').getAttribute('aria-pressed')==='true'
  const token=++searchRevision
  const page=await post('list',{query:$('#findChat').value.trim(),offset,archived})
  if(token!==searchRevision||drawer.hidden)return
  if(!offset)list.replaceChildren()
  for(const row of page.rows){
    const r=d.createElement('div')
    r.className='session-row'+(row.id===chat?.id?' active':'')
    button(r,(row.pinned?'◆ ':'')+row.title,()=>openChat(row.id))
    const select=d.createElement('select')
    select.setAttribute('aria-label',t('管理對話','Manage chat'))
    for(const [key,title] of [['','…'],['title',t('改名','Rename')],['pinned',row.pinned?t('取消釘選','Unpin'):t('釘選','Pin')],
      ['archived',row.archived?t('解除封存','Restore'):t('封存','Archive')],['delete',t('移除對話','Remove chat')]])select.add(new Option(title,key))
    select.onchange=()=>{const op=select.value;select.value='';if(op)change(row,op)}
    r.append(select)
    list.append(r)
  }
  if(!list.children.length)list.textContent=t('沒有符合的對話。','No conversations found.')
  more.hidden=page.next==null
  more.onclick=()=>loadList(page.next)
}
const loadList=offset=>history(offset).catch(e=>{notice.textContent=noteMessage(e)})
$('#library').onclick=$('#topic').onclick=()=>{
  if(!drawer.hidden){panes();return}
  panes(drawer)
  $('#findChat').focus()
  loadList()
}
$('#closeDrawer').onclick=()=>panes()
$('#archiveTab').onclick=()=>{
  const tab=$('#archiveTab')
  tab.setAttribute('aria-pressed',String(tab.getAttribute('aria-pressed')!=='true'))
  loadList()
}
$('#findChat').oninput=()=>{
  searchRevision++
  clearTimeout(searchTimer)
  searchTimer=setTimeout(()=>{if(io&&!drawer.hidden)loadList()},180)
}
