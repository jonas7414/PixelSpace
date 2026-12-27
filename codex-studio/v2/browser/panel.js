function createStudioPanel(){
  const main=$('main'),model=$('#model'),effort=$('#effort'),speed=$('#speed')
  const drawer=$('#drawer'),options=$('#options'),stageBox=$('#stage'),jump=$('#jump')
  const uid=()=>crypto.randomUUID()
  const isImage=s=>/^\/image(?:\s|$)/i.test(s)
  const post=(action,fields)=>io.post(action,fields)
  let io=null,prefs={},models=[],chat=null,temp=null,continuing=false,requestId=null
  let ref=null,staging='',resume=null,images=false,queued=null
  let canQueue=false,tracking=true,english=false
  const t=(zh,en)=>english?en:zh
  const button=(parent,label,click,title=label)=>{
    const el=d.createElement('button')
    el.type='button'
    el.title=title
    el.setAttribute('aria-label',title)
    el.textContent=label
    el.onclick=click
    parent.append(el)
    return el
  }
  const icons={
    side:'M3 6h18m-5-5 5 5-5 5M21 18H3m5 5-5-5 5-5',
    min:'M5 12h14',
    new:'M12 5v14M5 12h14',
  }
  for(const [id,path] of Object.entries(icons)){
    const line=d.createElementNS('http://www.w3.org/2000/svg','path')
    line.setAttribute('d',path)
    const svg=d.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 24 24')
    svg.setAttribute('aria-hidden','true')
    svg.append(line)
    $('#'+id).replaceChildren(svg)
  }
  const cards=studioCards({post,stage,attach,button,quote,t,follow})
  const defaults={language:'zh-Hant',length:'brief',style:'technical',personal:'',model:'',effort:''}
  const blank=()=>t('新對話','New chat')
  const topic=()=>temp?t('臨時對話','Temporary chat'):chat?.title||blank()
  const targetName=()=>selection.checked?t('已選取的段落','Selection'):
    isNew()?t('新頁','New page'):mode.value==='insert'?t('附近文字','Nearby text'):selected()
  function fill(s,focus=true){
    input.value=s
    input.dispatchEvent(new Event('input',{bubbles:true}))
    if(focus){input.focus({preventScroll:true});input.setSelectionRange(s.length,s.length)}
  }
  function follow(){
    if(!tracking||host.hasAttribute('data-mini'))return
    log.scrollTop=log.scrollHeight
    jump.hidden=true
  }
  log.addEventListener('scroll',()=>{
    if(!io||host.hasAttribute('data-mini'))return
    tracking=log.scrollHeight-log.clientHeight-log.scrollTop<55
    jump.hidden=tracking
  })
  jump.onclick=()=>{tracking=true;follow()}
  const resize=new ResizeObserver(()=>{
    main.style.setProperty('--jump-bottom',($('section').offsetHeight+$('#notice').offsetHeight+28)+'px')
    follow()
  })
  resize.observe($('section'))
  resize.observe($('#notice'))
  const resizer=$('#resizer')
  function width(n){
    const size=Math.round(Math.min(innerWidth*.66,Math.max(323,n)))
    d.documentElement.style.setProperty('--cs-width','min('+size+'px, 66vw)')
    resizer.setAttribute('aria-valuenow',String(size))
  }
  resizer.onpointerdown=e=>{resizer.setPointerCapture(e.pointerId)}
  resizer.onpointermove=e=>{
    if(resizer.hasPointerCapture(e.pointerId))width(host.dataset.side==='left'?e.clientX:innerWidth-e.clientX)
  }
  resizer.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    width(host.offsetWidth+((e.key==='ArrowRight')===(host.dataset.side==='left')?25:-25))
  }
  const motion=()=>{host.dataset.motion=d.documentElement.dataset.psMotion||root?.dataset.psMotion||'standard'}
  // Never put account names, history or access credentials into tab events.
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('sb-studio-session'+base):null
  function invalidate(){
    if(!io)return
    ready=false
    account=''
    forget()
    $('summary').textContent=t('登入狀態已變更','Sign-in changed')
    details.open=true
    controls()
  }
  if(channel)channel.onmessage=event=>{
    if(!io)return
    if(event.data==='logout')invalidate()
    if(event.data==='revoke'){
      dropNotes()
      discard()
      clearReviews()
      mcp.disconnect().catch(()=>{notice.textContent=t('請檢查 MCP 授權。','Check MCP permissions.')}).finally(controls)
    }
  }
  async function visible(){
    if(d.visibilityState!=='visible'||!io||!valid()||host.hasAttribute('data-mini'))return
    const access=io
    try{await access.post('status')}
    catch{if(io===access)notice.textContent=t('無法重新檢查連線，請稍後再試。','Could not recheck connection. Try again.')}
  }
  d.addEventListener('visibilitychange',visible)
  const styleObserver=new MutationObserver(()=>{colors();motion()})
  for(const element of [d.documentElement,root].filter(Boolean))styleObserver.observe(element,{attributes:true,attributeFilter:['data-ps-motion','data-sb-theme']})
  motion()
  function markUI(on){
    main.toggleAttribute('data-next',on)
    for(const id of ['studio2','pickers','contextLine','resizer'])$('#'+id).hidden=!on
    if(!on){
      $('#imageOptions').hidden=$('#queued').hidden=$('#ref').hidden=true
      delete input.imageSkill
    }
  }
  function refresh(){
    reviewControls()
    if(!io)return
    if(english){
      $('#connect').textContent=mcp.connected?'Disconnect MCP':'Connect MCP'
      $('#info').textContent=mcp.connected?'Review before writing.':'Allow only '+profiles[base].name
      target.placeholder=isNew()?'New note path without .md':'Current page or search by name'
      $('summary').textContent='Linked · '+account
    }
    const note=mode.value!=='chat',image=isImage(input.value.trim())
    $('#temporary').setAttribute('aria-pressed',String(!!temp))
    $('#topic').textContent=topic()
    $('#topic').title=topic()
    $('#contextLine').textContent=note?targetName()+t(' · 不存入歷史',' · Not saved'):
      temp?t('不存入歷史 · 閒置 5 分鐘到期','Not saved · expires after 5 min idle'):
      t('只傳對話與偏好 · 會存入歷史','Chat and preferences only · history on')
    $('#imageOptions').hidden=!images||!image||note||!!temp
    const blocked=busy||!!proposal
    for(const el of [model,effort,speed,$('#temporary'),$('#library'),$('#topic'),$('#settings'),$('#refreshModels'),$('#saveSettings'),$('#defaults')])el.disabled=blocked
    for(const el of view.querySelectorAll('#imageOptions select,#stage [data-at]'))el.disabled=blocked
    $('#place').hidden=mode.value!=='insert'
    if(!models.length||!model.value||chat?.archived&&!note)$('#send').disabled=true
    $('#send').textContent=canQueue?t('排入','Queue'):t('送出','Send')
    if(canQueue)$('#send').disabled=!!queued||!input.value.trim()||image||!!ref
    else if(image&&(!images||note||temp)){
      $('#send').disabled=true
      $('#contextLine').textContent=t('此功能僅限已啟用生圖的一般對話。','Image generation requires an enabled regular chat.')
    }
    $('#queued').hidden=!queued
    $('#queued span').textContent=queued||''
    $('#ref').hidden=!ref
    $('#ref span').textContent=ref?t('參考','Reference')+' · '+ref.kind+(ref.pos?' #'+ref.pos:''):''
    $('#new').disabled=blocked
    if(ref?.private&&mode.value==='chat')clearRef()
    pageControls()
  }
  function panes(show){
    drawer.hidden=show!==drawer
    options.hidden=show!==options
    stageBox.hidden=show!==stageBox
    if(stageBox.hidden)staging=''
    $('#library').setAttribute('aria-expanded',String(!drawer.hidden))
    $('#settings').setAttribute('aria-expanded',String(!options.hidden))
  }
  function clearRef(){ref=null;$('#ref').hidden=true;$('#ref span').textContent=''}
  $('#ref button').onclick=()=>{clearRef();controls()}
  function dropNotes(){
    pageAbort?.()
    pageClear()
    for(const node of log.querySelectorAll('[data-private]'))node.remove()
    turns=[]
    if(ref?.private)clearRef()
    if(staging)panes()
    cards.close()
  }
  function wipe(){
    pageReset()
    cards.clear()
    panes()
    clearRef()
    clear()
    queued=resume=chat=temp=null
    continuing=canQueue=false
    target.value=''
    selection.checked=create.checked=false
    results.replaceChildren()
    mode.value='chat'
    $('#progress').textContent=''
    jump.hidden=true
    tracking=true
  }
  function reset(){
    pageAbort?.()
    pageEnabled=false
    pageMode.hidden=pageMode.disabled=true
    $('#pageTools').hidden=true
    io?.close()
    io=null
    requestId=null
    images=false
    wipe()
    clearReviews()
    model.replaceChildren()
    effort.replaceChildren()
    prefs={}
    models=[]
    $('#chatList').replaceChildren()
    $('#personal').value=$('#findChat').value=''
    markUI(false)
  }
  function dispose(){
    pageDispose()
    reset()
    resize.disconnect()
    styleObserver.disconnect()
    d.removeEventListener('visibilitychange',visible)
    channel?.close()
    d.documentElement.style.removeProperty('--cs-width')
    clearTimeout(searchTimer)
  }
  /* HISTORY */
  /* EDIT */
  /* REVIEW */
  /* PAGE-BLOCKS */
  /* PAGE-SCOPE */
  /* PAGE-REVIEW */
  /* GENERATION */
  /* LANGUAGE */
  async function syncStatus(data){
    if(data.version!==2||!ready||!data.binding){if(io)reset();return}
    pageEnabled=data.pageTools===1
    if(!pageEnabled&&mode.value==='page'){
      pageClear()
      discard()
      mode.value='chat'
      notice.textContent=t('頁面工具已停用，請重新選擇操作。','Page tools were disabled. Select a new action.')
    }
    images=data.images===true
    if(images)input.imageSkill={name:'image',title:t('生成圖片','Generate image'),
      description:t('使用圖片額度。確認後才加入附件。','Uses image allowance. Confirm to attach.'),aliases:'illustration 封面 插圖'}
    saved=!!data.draft
    if(io){refresh();follow();return}
    io=studioTransport(data.binding)
    markUI(true)
    prefs={...defaults,...data.prefs}
    if(data.session)showChat(data)
    if(!resume&&data.pending){
      resume={...data.pending,mine:addBubble(data.pending.question,true),out:addBubble('')}
    }else if(!resume&&data.active)resume={request:data.active}
    await loadModels()
    refresh()
    follow()
  }
  function resumed(){
    if(!resume||busy||!io||!ready)return
    const item=resume
    resume=null
    run(item)
  }
  function key(e){
    if(e.key==='Escape'){
      if(approveCancel){approveCancel();return true}
      if($('#expandFigure')?.open)return true
      if(!drawer.hidden||!options.hidden||!stageBox.hidden){
        panes()
        input.focus()
        return true
      }
      if(ref){clearRef();controls();return true}
    }
    if(canQueue&&e.target===input&&e.key==='Enter'&&!e.shiftKey){
      e.preventDefault()
      enqueue()
      return true
    }
    return false
  }
  return {sync:syncStatus,changed:data=>!!io&&data.binding!==io.owner,
    get enabled(){return !!io},get queueable(){return canQueue},controls:refresh,dispose,reset,key,
    newChat:()=>startChat(false),send:()=>run(),enqueue,resumed,dropNotes,clearRef,
    pageApply,pagePicture,pageReset,testPrompt,
    rememberWrite,signedOut:()=>channel?.postMessage('logout'),revokeDraft:async()=>{
      channel?.postMessage('revoke')
      clearReviews()
      if(io)await post('forgetNote')
    },
    paragraph:()=>!!io&&$('#place').value==='paragraph',cursor:()=>!!io&&$('#place').value==='cursor'}
}
