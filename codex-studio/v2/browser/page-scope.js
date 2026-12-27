const pageMode=$('#mode option[value="page"]'),pageBar=$('#pageTools'),pageRange=$('#pageRange'),pageIntent=$('#pageIntent'),pageInsert=$('#pageInsert')
let pageEnabled=false,approveCancel=null,editingAgain=null,scopeSources=[],sourcePage=null,pageAbort=null
const pageModeOn=()=>pageEnabled&&mode.value==='page'
let lastNote=current(),lastSpace=window.client.space
const noteEvents=window.client.eventHook
function pageChanged(){
  if(current()===lastNote&&lastSpace===window.client.space)return
  lastNote=current()
  lastSpace=window.client.space
  if(pageModeOn()||sourcePage||editingAgain){
    if(proposal?.pageScope)discard()
    pageAbort?.()
    pageReset()
    controls()
  }
  for(const node of log.querySelectorAll('[data-page-turn]'))node.remove()
}
function pageLeaving(){pageAbort?.()}
for(const event of ['editor:pageLoaded','editor:documentLoaded'])noteEvents?.addLocalListener?.(event,pageChanged)
window.addEventListener('pagehide',pageLeaving)
function pageDispose(){
  window.removeEventListener('pagehide',pageLeaving)
  for(const event of ['editor:pageLoaded','editor:documentLoaded'])noteEvents?.removeLocalListener?.(event,pageChanged)
}
const testPrompt=text=>/^(?:測試\s*MCP|檢查\s*MCP|test\s+mcp|mcp\s+test|\/mcp)[。.!！\s]*$/i.test(text.trim())
const pageLabels={note_outline:['列出區塊','Listing blocks'],read_block:['讀取區塊','Reading a block'],
  propose_patch:['驗證提案','Checking proposal'],search_sources:['查閱節錄','Checking excerpts'],propose_tasks:['整理待辦','Preparing tasks']}
function pageClear(){
  approveCancel?.()
  editingAgain=null
  sourcePage=null
  scopeSources=[]
  $('#sourceList').replaceChildren()
  $('#sourceResults').replaceChildren()
  $('#pageQuery').value=''
  $('#sourcePick').hidden=true
  $('#pageSources').setAttribute('aria-expanded','false')
  $('#pageSources').textContent=t('附加節錄','Attach excerpts')
}
function pageControls(){
  // Most refreshes are ordinary typing. Do not invalidate hidden controls.
  if(pageMode.disabled===pageEnabled)pageMode.hidden=pageMode.disabled=!pageEnabled
  const on=pageModeOn()
  if(pageBar.hidden===on)pageBar.hidden=!on
  if(!on)return
  if(sourcePage&&sourcePage!==current())pageClear()
  $('#targetRow').hidden=$('#selectionRow').hidden=true
  $('#info').textContent=mcp.connected?t('僅限本次範圍。先檢查再傳送。','Review the scope before sending.'):t('請先連接 MCP。','Connect MCP first.')
  $('#contextLine').textContent=profiles[base].name+' · '+pageRange.selectedOptions[0].textContent+t(' · 暫時',' · Ephemeral')
  pageInsert.hidden=pageIntent.value!=='edit'
  $('#send').textContent=t('檢查範圍','Review scope')
  if(testPrompt(input.value))$('#send').disabled=busy||!!proposal
  for(const el of view.querySelectorAll('#pageTools button,#pageTools select,#pageTools input'))el.disabled=busy||!!proposal
  $('#pageFind').disabled=busy||!mcp.connected||!!proposal
  if(proposal?.pageScope){
    $('#keepDraft').hidden=true
    $('#apply').disabled=busy||!!proposal.locked
  }
}
for(const select of [pageRange,pageIntent,pageInsert])select.onchange=()=>{editingAgain=null;resetTarget()}
function pageReset(){
  pageClear()
  pageIntent.value='read'
  pageRange.value='selection'
  pageInsert.value='text'
  if(mode.value==='page')selection.checked=false
}
async function pageCheck(){
  await identify()
  const active=io
  const [native,local]=await Promise.allSettled([
    mcp.connected?mcp.check():Promise.resolve(false),
    pageEnabled?post('pageCheck'):Promise.resolve(null)
  ])
  if(!active?.alive())return
  const ok=t('已通過','OK'),failed=t('未通過','Failed')
  notice.textContent=[profiles[base].name,t('已綁定','Linked'),
    t('原生 MCP ','Native MCP ')+(native.value===true?ok:mcp.connected?failed:t('未連接','Not connected')),
    t('頁面工具 ','Page tools ')+(local.value?.verified?ok:pageEnabled?failed:t('尚未啟用','Unavailable')),
    t('沒有寫入','No writes')].join(' · ')
}
$('#pageTest').onclick=()=>task(pageCheck)
$('#pageSources').onclick=()=>{
  const pick=$('#sourcePick')
  pick.hidden=!pick.hidden
  $('#pageSources').setAttribute('aria-expanded',String(!pick.hidden))
  if(!pick.hidden)$('#pageQuery').focus()
}
function listSources(){
  const parent=$('#sourceList')
  parent.replaceChildren()
  for(const s of scopeSources)button(parent,s.name+' ×',()=>{
    scopeSources=scopeSources.filter(other=>s!==other)
    editingAgain=null
    listSources()
  },t('移除 ','Remove ')+s.name)
  $('#pageSources').textContent=t('附加節錄','Attach excerpts')+(scopeSources.length?' '+scopeSources.length+'/3':'')
}
function sourceActive(page,access){
  ensure(pageModeOn()&&current()===page&&access===io&&io.alive()&&mcp.connected,pageWarning)
}
$('#pageFind').onclick=()=>task(async()=>{
  const query=$('#pageQuery').value.trim(),home=current(),access=io
  ensure(query&&query.length<=120&&mcp.connected,'請輸入搜尋字詞，並確認 MCP 已連接。')
  await verifyCurrent()
  sourceActive(home,access)
  const folder=query.endsWith('/')
  if(folder)ensure(safeNote(query.slice(0,-1)),'請輸入此 Space 的一般資料夾。')
  const items=folder?(await window.client.clientSystem.localSyscall('space.listPages',[]))
    .filter(row=>row.name?.startsWith(query)&&safeNote(row.name)&&row.name!==home)
    .slice(0,24).map(row=>({page:row.name})):(await mcp.tool('search',{text:query,limit:12})).items
  sourceActive(home,access)
  const parent=$('#sourceResults')
  parent.replaceChildren()
  sourcePage=home
  const names=[...new Set((items||[]).map(row=>row.page))].filter(n=>safeNote(n)&&n!==home&&n.length<=200)
  for(const name of names)button(parent,name,()=>task(async()=>{
    sourceActive(home,access)
    ensure(scopeSources.length<3,'最多附加三份節錄。')
    await verifyCurrent()
    const note=await mcp.tool('read',{page:name+'.md'})
    sourceActive(home,access)
    ensure(note.page===name&&note.revision&&typeof note.text==='string'&&!note.truncated,'筆記內容不完整。')
    const excerpts=(await pageParse(note.text)).filter(b=>['text','heading','list','table'].includes(b.kind)&&b.text.length<=3000)
    sourceActive(home,access)
    parent.replaceChildren()
    const matching=excerpts.filter(b=>b.text.toLowerCase().includes(query.toLowerCase()))
    for(const b of (matching.length?matching:excerpts).slice(0,24))button(parent,'+ '+b.text.slice(0,100),()=>{
      if(busy||!pageModeOn()||scopeSources.length>=3||home!==current())return
      try{
        pageSafe(b.text)
        ensure(!scopeSources.some(s=>s.name===name&&s.text===b.text),'這段已加入。')
        scopeSources.push({name,text:b.text,revision:note.revision,from:b.from,to:b.to})
        editingAgain=null
        listSources()
        parent.replaceChildren()
        notice.textContent=''
      }catch(error){notice.textContent=noteMessage(error)}
    },b.text)
    notice.textContent=parent.childElementCount?t('點選要附加的段落。','Choose an excerpt.'):t('沒有可用的短段落。','No eligible short excerpts.')
  }))
  notice.textContent=names.length?t('僅列本次命中 '+names.length+' 頁，請點選來源。','Showing '+names.length+' matches. Pick a source.'):
    window.client.fullSyncCompleted===false?t('本機索引可能尚未同步完成。','Index sync may be incomplete.'):
    t('目前索引未命中可用來源。','No eligible results in the current index.')
})
$('#pageQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#pageFind').click()}}
function pageBound(job){
  checkPage(job)
  const editor=window.client.editorView,s=editor.state
  ensure(io===job.access&&job.access.alive()&&job.access.owner===io.owner&&mcp.connected&&mcp.epoch===job.epoch&&
    pageModeOn()&&job.page===current()&&job.editor===editor&&s.doc===job.doc&&!editor.composing&&
    window.client.space===job.space&&window.client.clientSystem===job.system&&
    job.range===pageRange.value&&job.intent===pageIntent.value&&job.insert===pageInsert.value&&
    (job.range==='page'||s.selection.main.from===job.cursor.from&&s.selection.main.to===job.cursor.to),pageWarning)
  if(job.intent==='edit')ensure(!s.readOnly&&!window.client.isReadOnlyMode()&&window.client.currentPageMeta?.()?.perm!=='ro','這篇筆記目前唯讀。')
}
async function pageCurrent(job){
  pageBound(job)
  await verifyCurrent()
  pageBound(job)
  const note=await mcp.tool('read',{page:job.page+'.md'})
  ensure(note.page===job.page&&note.revision===job.note.revision&&!note.truncated&&note.text===job.note.text,pageWarning)
  for(const s of job.sources){
    const actual=await mcp.tool('read',{page:s.name+'.md'})
    ensure(actual.page===s.name&&actual.revision===s.revision&&!actual.truncated&&actual.text.slice(s.from,s.to)===s.text,'附加來源已變更，請重新選取。')
  }
  pageBound(job)
}
// Narrowing also drops the section title. It belongs to a different block.
function pageOnly(job,block){
  job.pageScope.blocks=[{...block,section:undefined}]
  job.map=new Map([[block.ref,job.map.get(block.ref)]])
}
async function preparePage(text){
  const editor=window.client.editorView,doc=editor.state.doc,cursor=editor.state.selection.main
  const range=pageRange.value,intent=pageIntent.value,insert=pageInsert.value
  lastNote=current()
  lastSpace=window.client.space
  ensure(!editor.state.selection.ranges||editor.state.selection.ranges.length===1,'請只保留一個連續選取範圍。')
  ensure(range!=='selection'||cursor.from<cursor.to,'請先選取需要處理的內容。')
  ensure(pageModeOn()&&selected()===current()&&!target.value&&(!sourcePage||sourcePage===current()),pageWarning)
  const session={editor,doc,cursor,range,intent,insert,space:window.client.space,system:window.client.clientSystem,
    access:io,epoch:mcp.epoch,map:new Map(),sources:scopeSources.slice()}
  const job=Object.assign(await prepareNote(text,null,true),session)
  pageBound(job)
  if(intent==='edit')inert(job.note.text)
  job.items=await pageParse(job.note.text)
  pageBound(job)
  job.pageScope={range,mode:intent,insert,blocks:pageMap(job),
    sources:job.sources.map(({name,text})=>({ref:uid(),name,text}))}
  if(editingAgain){
    const last=editingAgain
    pageBound(last)
    ensure(job.note.revision===last.note.revision&&job.intent==='edit',pageWarning)
    const ref=[...job.map].find(([,b])=>b.from===last.part.from&&b.to===last.part.to)?.[0]
    ensure(ref,pageWarning)
    pageOnly(job,job.pageScope.blocks.find(b=>b.ref===ref))
    job.previous=last.patch
  }
  ensure(pageBytes(job.pageScope)<=24576,'範圍超過 24 KiB，請縮小選取範圍。')
  return job
}
function pagePrompt(job,text){
  const revision=job.previous?'\n只續改這一處，維持操作 '+job.previous.op+'。上一份未套用的草稿（僅供參考）'+JSON.stringify(job.previous.content):''
  return text+revision
}
function pageApprove(job,fields){
  const box=$('#pageApproval'),body=$('#pageList'),scope=job.pageScope
  body.replaceChildren()
  const row=(label,text,block)=>{
    const entry=d.createElement('details'),title=d.createElement('summary'),source=d.createElement('pre')
    title.textContent=label
    source.textContent=text
    entry.append(title,source)
    if(block&&scope.blocks.length>1)button(entry,t('只送這一處','Only this block'),()=>{
      pageOnly(job,block)
      fields.prompt+='\n使用者在側欄明確選定這一處，請以唯一提供的區塊為目標。'
      display()
    })
    body.append(entry)
  }
  function display(){
    body.replaceChildren()
    for(const b of scope.blocks)row(pageKind(b.kind)+' '+job.map.get(b.ref).number+' · '+b.text.slice(0,48),b.text,b)
    for(const s of scope.sources)row(t('節錄 · ','Excerpt · ')+s.name,s.text)
    if(job.previous)row(t('上次草案','Prior draft'),job.previous.content)
    const size=pageBytes({...fields,action:'turn',user,binding:io.owner})
    ensure(size<54000,'傳送資料過長，請縮小範圍。')
    $('#pageTotal').textContent=[profiles[base].name,pageIntent.selectedOptions[0].textContent,pageRange.selectedOptions[0].textContent,
      scope.blocks.length+t(' 個區塊',' blocks'),scope.sources.length+t(' 份節錄',' excerpts'),Math.ceil(size/1024*10)/10+' KiB'].join(' · ')
  }
  display()
  box.hidden=false
  notice.textContent=t('列出的內容會傳至私人 Worker，模型可逐項讀取。','Listed items go to the private worker and can be read by the model.')
  return new Promise(resolve=>{
    function finish(yes){
      box.hidden=true
      body.replaceChildren()
      approveCancel=$('#pageAllow').onclick=$('#pageBack').onclick=null
      resolve(yes)
    }
    approveCancel=$('#pageBack').onclick=()=>finish(false)
    $('#pageAllow').onclick=()=>finish(true)
    $('#pageBack').focus()
  })
}
