async function pagePreview(job,patch){
  pageBound(job)
  const {ref,op,content}=patch
  const part=job.map.get(ref),before=job.note.text
  ensure(job.intent==='edit'&&part?.edit&&['replace','insert_after'].includes(op)&&
    typeof content==='string'&&content.trim()&&content.length<=12000&&(!job.previous||op===job.previous.op),'提案不符合本次範圍。')
  pageSafe(content)
  ensure(!/\r|(?:^|\n)\s*(?:`{3,}|~{3,})|\bspace[-_](?:lua|script|style|config)\b/i.test(content),'不允許新增圍欄或可執行設定。')
  const insert=op==='insert_after',kind=insert?job.insert:part.kind
  ensure(!insert||!part.partial,'請選取完整段落後再插入。')
  let block=content
  if(kind!=='text'){
    const diagram=diagramKinds.includes(kind)
    ensure(!diagram||pageDiagram(content)===kind,'圖表類型不符，已保留原圖。')
    const lang=diagram?'mermaid':kind
    block=insert?'```'+lang+'\n'+content+'\n```':part.prefix+content+part.suffix
    try{
      job.figure=await cards.validateFigure(lang,content)
      if(!insert)job.originalFigure=await cards.validateFigure(lang,part.text)
    }catch{throw new NoteError('圖表未通過渲染檢查，原文未變更。請修正圖表後重試。')}
  }else{
    ensure(!/(?:^|\n)\s*(?:---|\+\+\+|#{1,6}\s|<)|<\/?[a-z][^>]*>|!\[|(?:^|\s)(?:data|file|https?):/i.test(content),'文字提案含不支援的格式。')
  }
  const value=insert?part.raw+'\n\n'+block:block
  const after=before.slice(0,part.from)+value+before.slice(part.to)
  ensure(before!==after&&after.trim()&&after.length<=500000,'內容相同、空白或過長。')
  inert(after)
  // Re-parse the candidate. Adjacent blocks must be byte-for-byte unchanged.
  const updated=await pageParse(after)
  const index=job.items.findIndex(b=>b.from<=part.from&&b.to>=part.to)
  const dest=index+(insert?1:0),candidate=updated[dest]
  ensure(index>=0&&updated.length===job.items.length+(insert?1:0)&&candidate&&
    job.items.every((b,i)=>{
      if(i===index&&!insert)return true
      const other=updated[i+(insert&&i>index?1:0)]
      return other&&other.raw===b.raw&&other.type===b.type
    }),'修改會影響其他區塊，已拒絕。')
  ensure(candidate.kind===kind||insert&&kind==='text'&&candidate.kind==='list','修改會改變區塊類型。')
  if(!part.partial)ensure(candidate.raw===block,'提案不是單一完整區塊。')
  else ensure(candidate.raw===after.slice(job.items[index].from,job.items[index].to+value.length-part.raw.length),'選取區間不符。')
  const edit=pageAnchor(before,part.from,part.to,value)
  job.args={page:job.page+'.md',edits:[edit],ifRevision:job.note.revision}
  pageBound(job)
  const dry=await mcp.tool('edit',{...job.args,dryRun:true})
  pageBound(job)
  ensure(dry.dryRun===true&&dry.page===job.page&&dry.revision===job.note.revision&&
    !dry.truncated&&pageDiff(before,after,dry.text),'伺服器預覽與預期不符，原文未變更。')
  const label=pageKind(part.kind)+' '+part.number+' · '+t('第 ','Line ')+job.doc.lineAt(part.from).number+t(' 行','')
  Object.assign(job,{part,patch,after,parts:[{pos:part.to,body:block,label}]})
  proposal=job
  $('#locate').hidden=false
  $('#diff').hidden=false
  $('#targetTitle').textContent=(insert?t('插入 · ','Insert · '):t('修改 · ','Edit · '))+label
  $('#diff').textContent=(insert?'':'− '+part.raw.split('\n').join('\n− ')+'\n')+'+ '+block.split('\n').join('\n+ ')
  $('#apply').textContent=t('套用這一處','Apply this change')
  $('#pageRevise').hidden=false
  waiting.hidden=false
  const comparison=job.figure?phoneComparison(job):null
  inlinePreview(job)
  const cleanup=job.cleanup
  job.cleanup=()=>{
    cleanup?.()
    if(comparison)cards.close()
    comparison?.remove()
    $('#pageRevise').hidden=true
    $('#apply').textContent=t('確認寫入','Apply')
  }
  notice.textContent=t('已核對差異。確認後才寫入。','Diff verified. Nothing saved yet.')
}
function pageZoom(job,image){
  if(proposal!==job||job.locked)return
  const other=image===job.figure?job.originalFigure:job.figure
  cards.enlarge(image.src,other?.src,image.naturalWidth/image.naturalHeight)
}
function phoneComparison(job){
  const card=d.createElement('div'),tabs=d.createElement('div'),image=d.createElement('img')
  card.id='pageCompare'
  const set=(isNew)=>{
    const selected=isNew?job.figure:job.originalFigure
    image.src=selected.src
    image.onclick=()=>pageZoom(job,selected)
    image.alt=isNew?t('預覽','Preview'):t('原圖','Original')
    old.hidden=!job.originalFigure
    old.setAttribute('aria-pressed',String(!isNew))
    after.setAttribute('aria-pressed',String(isNew))
  }
  const old=button(tabs,t('原圖','Original'),()=>set(false))
  const after=button(tabs,t('預覽','Preview'),()=>set(true))
  button(tabs,t('放大','Zoom'),()=>image.click())
  set(true)
  card.append(tabs,image)
  $('#diff').before(card)
  return card
}
function pagePicture(job,body){
  if(!job.figure)return
  const code=d.createElement('details'),label=d.createElement('summary')
  label.textContent=t('原始碼','Source')
  code.append(label,...body.childNodes)
  for(const [name,image] of [[t('原圖','Original'),job.originalFigure],[t('預覽','Preview'),job.figure]]){
    if(!image)continue
    const figure=d.createElement('figure'),caption=d.createElement('figcaption')
    caption.textContent=name
    image.onclick=()=>pageZoom(job,image)
    button(caption,t('放大','Zoom'),image.onclick,name+' · '+t('放大','Zoom'))
    image.alt=name
    figure.append(caption,image)
    body.append(figure)
  }
  body.classList.add('pageFigures')
  body.append(code)
}
$('#pageRevise').onclick=()=>task(async()=>{
  const job=proposal
  ensure(job?.pageScope&&!job.locked&&!input.value.trim(),'請先保留輸入框中的其他內容。')
  await pageCurrent(job)
  editingAgain=job
  discard()
  notice.textContent=t('描述這一處要怎麼調整。上次草案會列入送出範圍。','Describe the revision. Review the prior draft before sending.')
  fill('')
})
// A successful MCP write updates the origin, while an offline-capable tab
// may still have the earlier file. Request the same one-file sync used by
// SilverBullet's realtime event handler. Never dispatch editor changes.
async function pageSync(job){
  const client=window.client
  const same=()=>valid()&&current()===job.page&&client.space===job.space&&client.clientSystem===job.system&&
    !client.ui?.viewState?.unsavedChanges&&io===job.access
  if(!same())return false
  if(!client.space?.readDocument)return true
  try{
    if(navigator.serviceWorker?.controller&&await job.system.localSyscall('sync.isEnabled',[])){
      if(!same())return false
      await job.system.localSyscall('sync.performFileSync',[job.args.page])
    }
    if(!same())return false
    const local=await job.space.readDocument(job.args.page)
    return same()&&new TextDecoder().decode(local.data).replaceAll('\r\n','\n')===job.after
  }catch{return false}
}
async function pageApply(job){
  ensure(proposal===job&&job.intent==='edit'&&job.patch&&job.args.edits.length===1&&!job.locked,'請重新產生預覽。')
  await pageCurrent(job)
  ensure(proposal===job,pageWarning)
  job.locked=true
  let written
  try{written=await mcp.tool('edit',job.args)}
  catch{ /* A lost response is not proof the write failed. Check once below. */ }
  let read
  try{
    ensure(io===job.access&&mcp.epoch===job.epoch&&mcp.connected&&valid()&&current()===job.page,pageWarning)
    read=await mcp.tool('read',{page:job.args.page})
  }catch{
    discard()
    throw new NoteError('儲存狀態待確認，請先檢查筆記。請勿重送。')
  }
  discard()
  ensure(io===job.access&&mcp.epoch===job.epoch&&valid()&&current()===job.page&&read.page===job.page&&
    !read.truncated&&read.revision&&read.revision!==job.note.revision&&read.text===job.after&&
    (!written||written.page===job.page&&written.revision===read.revision),'儲存狀態待確認，請先檢查筆記版本。未自動重送。')
  if(written)rememberWrite(job,written)
  addBubble(written?t('已儲存這一處，回讀一致。','Saved and verified.'):t('寫入回應中斷，回讀內容與預覽一致。','Response lost. Read-back matches the preview.'),false,true)
  const synced=await pageSync(job)
  notice.textContent=synced?t('已核對伺服器與本機內容。','Server and local content verified.'):
    t('已核對伺服器，本機同步待確認。請先檢查同步狀態，勿重送。','Saved on server. Check local sync before editing. Do not resend.')
  pageClear()
}
function pageLocate(job,b){
  try{
    pageBound(job)
    const editor=job.editor,box=editor.scrollDOM.getBoundingClientRect()
    editor.scrollDOM.scrollTop+=editor.documentTop+editor.lineBlockAt(b.from).top-box.top-48
  }catch(e){notice.textContent=noteMessage(e)}
}
async function pageResult(job,result,out){
  await pageCurrent(job)
  const page=result.page
  ensure(page&&Array.isArray(page.reads)&&Array.isArray(page.sources)&&
    page.reads.every(ref=>job.map.has(ref))&&page.sources.every(ref=>job.pageScope.sources.some(x=>x.ref===ref)),'工具回覆不屬於本次授權。')
  out.textContent=result.answer
  const row=d.createElement('div')
  row.className='pageCites'
  out.append(row)
  for(const ref of page.reads){
    const part=job.map.get(ref)
    button(row,pageKind(part.kind)+' '+part.number,()=>pageLocate(job,part),t('回到原文','Locate in note'))
  }
  for(const ref of page.sources){
    const s=job.pageScope.sources.find(x=>x.ref===ref)
    const details=d.createElement('details'),summary=d.createElement('summary')
    summary.textContent=s.name
    details.append(summary,s.text)
    row.append(details)
  }
  const patch=page.proposal
  if(!patch){
    notice.textContent=t('只讀取了標示的內容，沒有變更。','Read only the cited content. No changes.')
    return
  }
  ensure(page.reads.includes(patch.ref)&&typeof patch.id==='string'&&patch.id.length===36,'無法驗證工具提案。')
  if(job.intent==='tasks'){
    ensure(Array.isArray(patch.titles)&&patch.titles.length>0&&patch.titles.length<=8,'無法驗證待辦。')
    for(const title of patch.titles){
      ensure(typeof title==='string'&&title.trim()&&title.length<=120&&!/[\n\r<>]/.test(title),'待辦內容不符。')
      const add=button(row,'+ '+title,()=>task(async()=>{
        await pageCurrent(job)
        const mod=await import(pageTheme+'projects.js')
        pageBound(job)
        ensure(typeof mod.reviewTask==='function','請更新 Dashboard 待辦模組。')
        await mod.reviewTask(window.client,english,title,job.page,async()=>{
          await pageCurrent(job)
        },()=>{add.disabled=true;add.textContent=t('已新增 · ','Added · ')+title})
        notice.textContent=''
      }),t('開啟專案待辦表單','Review in project task form'))
      add.className='pageTask'
    }
    notice.textContent=t('請逐項開啟待辦表單，選擇專案並確認。筆記清單不會改動。','Review each task separately. Note checklists stay unchanged.')
    return
  }
  await pagePreview(job,patch)
}
