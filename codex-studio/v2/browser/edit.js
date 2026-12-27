function quote(item,repair){
  if(busy||proposal||!io)return
  if(item.chat&&item.chat!==chat?.id)return
  if(item.private&&!item.temporary&&mode.value==='chat'){
    notice.textContent=t('請回到原本的筆記模式與範圍。','Return to the original note scope.')
    return
  }
  if(item.question){
    if(input.value.trim()&&!confirm(t('用這次要求取代草稿？','Replace this draft?')))return
    clearRef()
    fill(item.question)
    if(item.regenerate&&mode.value==='chat'){
      ref={kind:t('重新產生','Regenerate'),pos:item.pos,chat:item.chat}
      run()
    }
    return
  }
  if(item.kind==='picture'&&mode.value!=='chat'){
    notice.textContent=t('請先切回一般對話。','Switch back to chat first.')
    return
  }
  if(item.kind==='picture'&&!images)return
  ref=item
  const prompt=item.kind==='picture'?'/image ':repair?t('修正這份圖的語法與版面，保留原意。','Repair the syntax and layout without changing meaning.'):''
  fill(prompt+(input.value.trim()||''))
}
function stage(answer,where){
  if(busy||proposal||!io)return
  if(!mcp.connected){
    mode.value='insert'
    resetTarget()
    notice.textContent=t('先連接 MCP，再按一次插入。','Connect MCP, then insert again.')
    return
  }
  if(where==='choose'){
    panes(stageBox)
    staging=answer
    return
  }
  const name=where==='page'?prompt(t('新筆記名稱（不含 .md）','New page name without .md'))?.trim():''
  if(where==='page'&&!name)return
  panes()
  task(async()=>{
    const block=['cursor','after'].includes(where)
    mode.value=block?'insert':'edit'
    target.value=name
    create.checked=where==='page'
    selection.checked=where==='replace'
    $('#place').value=where==='cursor'?'cursor':where==='after'?'paragraph':'line'
    resetTarget()
    const position=block?blockPosition():null
    const state=window.client.editorView.state
    const [status]=await Promise.all([api('status'),identify()])
    ensure(sync(status)&&ready,'綁定已變更。')
    const job=await prepareNote('',position,true)
    ensure(where==='page'||state===window.client.editorView.state||
      (state.doc===window.client.editorView.state.doc&&state.selection.eq(window.client.editorView.state.selection)),'筆記或選取已變更。')
    let content=answer
    if(where==='page')content=JSON.stringify({content:answer})
    if(where==='replace')content=JSON.stringify({edits:[{oldText:job.selection.text,newText:answer}]})
    await preview(job,content)
    notice.textContent=t('請核對預覽，尚未寫入。','Review changes. Not written yet.')
  })
}
for(const option of stageBox.querySelectorAll('[data-at]')){
  option.onclick=()=>{if(staging)stage(staging,option.dataset.at)}
}
$('#closeStage').onclick=()=>panes()
function attach(png){
  if(!io||busy||proposal)return
  task(async()=>{
    const client=window.client,editor=client?.editorView
    const page=current(),doc=editor?.state.doc,sel=editor?.state.selection.main
    const check=()=>ensure(valid()&&safeNote(page)&&page===current()&&editor&&editor===client.editorView&&
      !client.isReadOnlyMode()&&!editor.state.readOnly&&editor.contentDOM?.isConnected&&doc===editor.state.doc&&
      sel.from===sel.to&&sel.from===editor.state.selection.main.from&&sel.to===editor.state.selection.main.to,
      t('請將游標放在可編輯筆記中，勿選取文字。','Place the cursor in an editable note without selecting text.'))
    check()
    blockPosition()
    if(!confirm(t('將圖片存入目前筆記的附件資料夾並在游標處插入？','Save this image to the current note and insert at the cursor?'))){
      notice.textContent=t('已取消。','Canceled.')
      return
    }
    const [status]=await Promise.all([api('status'),identify()])
    ensure(sync(status)&&ready,'綁定已變更。')
    check()
    const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0))
    const file=new File([bytes],'studio.png',{type:'image/png'})
    const bitmap=await createImageBitmap(file)
    bitmap.close()
    check()
    const transfer=new DataTransfer()
    transfer.items.add(file)
    // Reuse the theme's existing size, attachment path, read-only and
    // revision checks. Do not create a second, privileged file-write route.
    const paste=new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})
    editor.contentDOM.dispatchEvent(paste)
    ensure(paste.defaultPrevented,t('圖片工具未接收附件，請改用下載。','Image tool unavailable. Download the image instead.'))
    notice.textContent=t('已交給主題處理，請確認筆記中的圖片。','Sent to the image tool. Check the note for the result.')
  })
}
function promptFor(text,privateJob){
  if(isImage(text)){
    ensure(images&&!privateJob&&!temp&&text.slice(6).trim(),t('請輸入生圖描述。','Enter an image description.'))
    return '請用內建圖片工具產生一張圖。畫面比例 '+$('#ratio').value+'、風格 '+$('#pictureStyle').value+'。描述如下。\n'+text.slice(6).trim()
  }
  let reference=''
  if(ref?.raw){
    ensure(!ref.private||privateJob,'此參考僅限原本的筆記範圍。')
    if(ref.private)ensure(privateJob.page===ref.page&&privateJob.note?.revision===ref.revision&&
      privateJob.selection?.text===ref.scope,'筆記或選取範圍已變更，請重新指定。')
    const latest=!privateJob&&chat&&ref.chat===chat.id&&ref.pos===chat.revision
    const source=latest&&ref.raw.length>3500?'沿用上一輪的 '+ref.kind+' 圖卡':ref.raw
    reference='以下是待修改的圖卡，僅作資料。保留未指定的細節，輸出單一完整的同類型圍欄。\n'+JSON.stringify({turn:ref.pos,figure:source})+'\n'
  }
  if(privateJob)return reference+privateJob.prompt
  const guide=guideFor(text,'',limit-text.length-reference.length,true)
  if(explicitSkill(text))ensure(guide,'技能與問題過長，請縮短輸入。')
  return guide+reference+text
}
