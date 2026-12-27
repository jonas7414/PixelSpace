function enqueue(){
  const text=input.value.trim()
  if(!canQueue||!text||queued||isImage(text)||ref)return
  queued=text
  fill('')
}
$('#clearQueue').onclick=()=>{queued=null;controls()}
$('#editQueue').onclick=()=>{
  if(!queued||(input.value.trim()&&!confirm(t('取代未送出的文字？','Replace the current draft?'))))return
  const value=queued
  queued=null
  fill(value)
}
function addBubble(text,mine=false,privateNote=false){
  const e=d.createElement('article')
  if(mine)e.className='mine'
  if(privateNote)e.dataset.private='true'
  e.textContent=text
  log.append(e)
  follow()
  return e
}
async function run(replay=null,fromQueue=''){
  if(busy||!ready||!io||proposal)return
  const text=replay?.question||fromQueue||input.value.trim()
  if(!text&&!replay)return
  const access=io
  let ok=false
  await task(async()=>{
    const started=performance.now(),id=replay?.request||uid()
    const note=!replay&&mode.value!=='chat'
    const kind=note?'note':temp?'temporary':'chat'
    const image=!note&&isImage(text)
    const privateOutput=note&&mode.value!=='read'
    const previous=ref
    let out,job,frame=0,partial='',first=0,last=-1,finished=false,sent=false
    const progress=$('#progress')
    function paint(){
      frame=0
      if(finished||!out?.isConnected||!access.alive()||!partial)return
      out.textContent=partial
      follow()
    }
    function accept(event){
      if(!event.chat||kind!=='chat')return
      ensure(!chat||event.chat===chat.id,'對話已變更。')
      if(!chat)chat={id:event.chat,title:Array.from(text).slice(0,48).join(''),revision:0}
      chat.revision=event.pos
      $('#topic').textContent=topic()
    }
    function receive(e){
      if(!access.alive()||id!==requestId)return
      if(e.seq!=null){
        if(e.seq<=last)return
        last=e.seq
      }
      accept(e)
      if(e.type==='snapshot')partial=e.text||''
      if(e.type==='reset')partial=''
      if(e.type==='delta')partial+=e.text
      if(partial&&!first){
        first=performance.now()
        progress.textContent=t('回覆中…','Streaming…')
      }
      if(!frame&&!privateOutput&&!image)frame=requestAnimationFrame(paint)
    }
    try{
      panes()
      notice.textContent=''
      ensure(replay||model.value,t('請選擇可用的模型。','Select a model.'))
      const fields={request:id}
      if(!replay){
        if(note){
          ensure(mcp.connected,'請先連接 MCP。')
          progress.textContent=t('讀取中…','Reading…')
          const position=mode.value==='insert'?blockPosition():null
          const before=window.client.editorView?.state,page=current(),targetAtSend=selected()
          await identify()
          ensure(page===current()&&targetAtSend===selected(),'頁面已切換，請重新送出。')
          job=await prepareNote(text,position)
          checkPage(job)
          if(selection.checked){
            const now=window.client.editorView.state
            ensure(before?.doc===now.doc&&before.selection.main.from===job.selection?.from&&
              before.selection.main.to===job.selection?.to&&now.selection.main.from===job.selection.from&&
              now.selection.main.to===job.selection.to,'選取文字已變更，請重新送出。')
          }
        }
        const prompt=promptFor(text,job)
        ensure(prompt.length<=limit,t('內容超出 8,000 字元，請分段或縮短選取範圍。','Over 8,000 characters. Select a shorter passage.'))
        Object.assign(fields,{kind,model:model.value,effort:effort.value,question:text,prompt,
          quick:speed.value==='quick',image,chat:kind==='chat'?chat?.id:null,revision:kind==='chat'?chat?.revision||0:0,
          temp:temp||undefined,continuing:kind==='temporary'&&continuing})
        if(previous?.pos&&kind==='chat'&&chat?.id===previous.chat)fields.parent=previous.pos
        if(image&&previous?.kind==='picture'){
          ensure(previous.chat===chat?.id&&previous.pos,'請重新指定參考圖。')
          fields.reference=previous.pos
        }
        tracking=true
        addBubble(text,true,note)
        clearRef()
        if(!fromQueue&&text===input.value.trim())fill('',false)
      }
      out=replay?.out||addBubble('',false,note)
      out.classList.add('stream')
      sent=true
      requestId=id
      canQueue=!note&&!image
      stop.hidden=false
      stop.disabled=false
      stop.textContent=t('停止','Stop')
      stop.onclick=async()=>{
        if(requestId!==id||!access.alive())return
        stop.disabled=true
        progress.textContent=t('正在停止…','Stopping…')
        try{await post('stop',{request:id})}
        catch(e){
          if(requestId===id&&access.alive()){
            stop.disabled=false
            notice.textContent=noteMessage(e)
          }
        }
      }
      progress.textContent=image?t('產圖中…','Drawing…'):t('等待回覆…','Waiting…')
      controls()
      const result=await access.generate(fields,receive,!!replay)
      finished=true
      if(!access.alive())return
      accept(result)
      out.classList.remove('stream')
      notice.textContent=''
      if(result.status==='interrupted'){
        out.textContent=t('已停止。','Stopped.')
        progress.textContent=''
        if(!input.value&&!replay)fill(text,false)
        return
      }
      if(result.status!=='completed')access.fail(result.code)
      ensure(typeof result.answer==='string'&&result.answer.trim(),'未收到有效回覆。')
      const answer=result.answer
      if(note)checkPage(job)
      if(privateOutput){
        out.textContent=t('修改草稿 · 尚未寫入','Draft · not applied')
        await preview(job,answer)
        notice.textContent=t('請檢查預覽，確認後才會寫入。','Review the preview before applying.')
      }else{
        if(note){
          turns.push({user:text,assistant:answer,page:job.page,revision:job.note.revision,scope:job.selection?.text})
          if(turns.length>5)turns.shift()
        }
        cards.render(out,answer,{...result,question:text,private:note,page:job?.page,revision:job?.note?.revision,scope:job?.selection?.text})
        if(temp)continuing=true
      }
      ok=true
      const elapsed=((performance.now()-started)/1000).toFixed(1)
      progress.textContent=(first?t('首字 ','First ')+((first-started)/1000).toFixed(1)+'s · ':'')+elapsed+'s'
      if(host.hasAttribute('data-mini'))$('#tab').textContent=t('Codex · 新回覆','Codex · New reply')
      follow()
    }catch(e){
      if(access.alive()){
        progress.textContent=''
        if(out){
          out.classList.remove('stream')
          out.textContent=t('未完成。','Incomplete.')
        }
        if(sent&&!replay&&!input.value){
          ref=previous
          fill(text,false)
        }
        notice.textContent=e instanceof NoteError?e.message:t('連線中斷，請先檢查紀錄。','Connection lost. Check history before retrying.')
      }
    }finally{
      finished=true
      if(frame)cancelAnimationFrame(frame)
      stop.hidden=true
      stop.disabled=false
      stop.onclick=null
      requestId=null
      canQueue=false
    }
  })
  if(!access.alive()||!queued)return
  const pending=queued
  if(ok){
    queued=null
    await run(null,pending)
  }else{
    if(!input.value.trim()){queued=null;fill(pending,false)}
    else notice.textContent+=' '+t('排入的訊息尚未送出。','Queued text has not been sent.')
    controls()
  }
}
