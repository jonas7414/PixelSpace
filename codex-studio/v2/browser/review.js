// A saved review is short-lived and opt-in. It holds an answer and coordinates,
// never the complete source note. Restore always runs the normal revision checks.
let undo=null,saved=false
const recoverDraft=$('#recoverDraft'),removeDraft=$('#removeDraft'),revert=$('#revert')
function reviewControls(){
  const canReview=io&&ready&&mcp.connected
  recoverDraft.hidden=removeDraft.hidden=!saved||!!proposal||!io
  revert.hidden=!undo||!canReview||!!proposal
  $('#reviewQueue').hidden=recoverDraft.hidden&&revert.hidden
  for(const button of [recoverDraft,revert,removeDraft])button.disabled=busy
  $('#keepDraft').hidden=!canReview||!proposal||!!proposal.undo||!!proposal.selectedEdits
}
function clearReviews(){
  saved=false
  undo=null
  reviewControls()
}
function editPage(name,isNewPage=false){
  mode.value='edit'
  create.checked=isNewPage
  target.value=name===current()&&!isNewPage?'':name
  selection.checked=false
  resetTarget()
}
async function verifyCurrent(){
  const [status]=await Promise.all([api('status'),identify()])
  ensure(sync(status)&&ready&&io&&mcp.connected,'請確認登入和 MCP。')
}
async function removeSaved(){
  await post('discardDraft')
  saved=false
}
removeDraft.onclick=()=>task(async()=>{
  await removeSaved()
  notice.textContent=t('已清除暫存。','Draft cleared.')
})
$('#keepDraft').onclick=()=>task(async()=>{
  const j=proposal
  if(!j?.raw||j.undo||j.selectedEdits)return
  checkPage(j)
  ensure(j.raw.length<=45000,'草稿過大，請分段。')
  if(!confirm(t('暫存這份修改內容與頁名到本帳號的私有服務 30 分鐘？將取代先前暫存。','Keep this draft and page name in private memory for 30 minutes, replacing the previous draft?'))){
    notice.textContent=''
    return
  }
  const draft={id:uid(),mode:j.mode,page:j.page,create:j.create,revision:j.note?.revision,answer:j.raw,
    selection:j.selection?{from:j.selection.from,to:j.selection.to}:null,
    block:j.block?{pos:j.block.pos,line:j.block.line,place:$('#place').value}:null}
  await post('saveDraft',{draft})
  saved=true
  j.saved=draft.id
  notice.textContent=t('暫存 30 分鐘，重整後可重驗。尚未寫入。','Kept in memory for 30 minutes. Not written.')
})
recoverDraft.onclick=()=>task(async()=>{
  if(!mcp.connected){
    mode.value='edit'
    resetTarget()
    notice.textContent=t('請先連接 MCP。','Connect MCP first.')
    return
  }
  await verifyCurrent()
  const {draft}=await post('draft')
  ensure(safeNote(draft.page),'無法還原草稿。')
  if(draft.block||draft.selection)ensure(draft.page===current(),'請回到原筆記後再重驗。')
  editPage(draft.page,draft.create)
  mode.value=draft.mode
  resetTarget()
  const job=await prepareNote('',null,true)
  ensure(job.note?.revision===draft.revision,'筆記版本已變更，不可沿用舊草稿。')
  if(draft.block){
    const {pos,line,place}=draft.block
    ensure(Number.isSafeInteger(pos)&&pos>=0&&pos<=job.note.text.length,'插入位置已失效。')
    job.block={pos,line,page:current(),doc:window.client.editorView.state.doc}
    $('#place').value=place
  }
  if(draft.selection){
    const {from,to}=draft.selection
    ensure(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&from>=0&&from<to&&to<=job.note.text.length,'選取位置已失效。')
    job.selection={from,to,text:job.note.text.slice(from,to)}
  }
  job.saved=draft.id
  await preview(job,draft.answer)
  notice.textContent=t('已重新檢查草稿，尚未寫入。','Draft verified. Not written.')
})
function rememberWrite(job,written){
  undo=null
  if(job.saved&&io)post('discardDraft',{id:job.saved}).then(data=>{
    saved=!!data.draft
    reviewControls()
  },()=>{notice.textContent=t('修改已寫入。請手動清除暫存。','Written. Please clear the saved draft.')})
  // Never roll back by deleting a page or replacing unrelated content.
  if(!io||job.create||job.undo||!job.args.edits?.length||!job.note?.text)return
  const before=job.note.text
  let after=before
  for(const e of job.args.edits){
    const pos=before.indexOf(e.oldText)
    after=after.slice(0,pos)+e.newText+after.slice(pos+e.oldText.length)
  }
  undo={page:job.page,revision:written.revision,before,after}
}
revert.onclick=()=>task(async()=>{
  const original=undo
  ensure(original,'沒有可復原的修改。')
  await verifyCurrent()
  editPage(original.page)
  const job=await prepareNote('',null,true)
  const {before,after}=original
  ensure(job.note.revision===original.revision&&job.note.text===after,'筆記已變更，無法安全復原。')
  let a=0,b=0
  while(a<before.length&&a<after.length&&before[a]===after[a])a++
  while(b<before.length-a&&b<after.length-a&&before[before.length-1-b]===after[after.length-1-b])b++
  for(let radius=12;radius<=4096;radius*=2){
    const start=Math.max(0,a-radius),tail=Math.max(0,b-radius)
    const oldText=after.slice(start,after.length-tail)
    if(!oldText||after.indexOf(oldText)!==after.lastIndexOf(oldText))continue
    const newText=before.slice(start,before.length-tail)
    job.undo=true
    await preview(job,JSON.stringify({edits:[{oldText,newText}]}))
    notice.textContent=t('請確認復原範圍。尚未寫入。','Review the undo. Not written.')
    return
  }
  throw new NoteError('復原位置不唯一，請使用筆記歷程。')
})
