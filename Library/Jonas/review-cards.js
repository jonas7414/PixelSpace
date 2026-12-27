// Only user-entered questions and references are stored. Answers always come
// from the current local file, checked against the origin's exact revision.
const check=(ok,reason='changed')=>{if(!ok)throw Error(reason)}
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
  n=>n.toString(16).padStart(2,'0')).join('')
const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=()=>day(new Date())
const intervals=[1,3,7,14,30,60,120,240,365]
const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s).toISOString().slice(0,10)===s
const stepOK=n=>Number.isInteger(n)&&n>=0&&n<intervals.length
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const questionOK=q=>typeof q==='string'&&q.trim().length>0&&q.length<=240&&!/[\x00-\x1f\x7f]/.test(q)
export function schedule(card,grade,date=today()){
  check(valid(date)&&valid(card.due)&&card.due<=date&&stepOK(card.step)&&['again','good','easy'].includes(grade))
  const step=grade==='again'?0:Math.min(intervals.length-1,card.step+(grade==='easy'?2:1))
  // UTC is only used to add calendar days to an already local date label.
  const due=new Date(Date.parse(date)+intervals[step]*86400000).toISOString().slice(0,10)
  check(valid(due))
  return {step,due}
}
export function cardPath(path){
  return typeof path==='string'&&path.length<=900&&path.endsWith('.md')&&!/\.[a-z0-9]+\.md$/i.test(path)&&
    !/[\\:\x00-\x1f\x7f@#^$%?<>|[\]{}\u202a-\u202e\u2066-\u2069]/.test(path)&&
    path.split('/').every(s=>s.length>0&&s.trim()===s&&!/^(?:[._]|(?:library|config|system|home|index|ps-recycle|databases|settings|templates?|模板|workspacetransfers)(?:\.md)?$)/i.test(s))
}
const visible=(path,hidden)=>cardPath(path)&&!hidden.has(path)&&!hidden.has(path.slice(0,-3))
const limit=4*1024*1024
export function dailyNotes(files,recent,hidden,active,date=today()){
  check(valid(date))
  const cutoff=Date.parse(date)-7*86400000
  const skip=new Set([active,...(Array.isArray(recent)?recent:[]).slice(0,20).map(r=>r?.name+'.md')])
  const pages=[]
  for(const f of files){
    if(!visible(f.name,hidden)||skip.has(f.name)||f.perm!=='rw'||!(f.size>0&&f.size<=limit))continue
    const modified=typeof f.lastModified==='number'?f.lastModified:Date.parse(f.lastModified)
    if(!Number.isFinite(modified)||modified<=0||Date.parse(day(new Date(modified<1e11?modified*1000:modified)))>cutoff)continue
    pages.push(f.name)
    skip.add(f.name)
  }
  pages.sort()
  const offset=pages.length?Math.floor(Date.parse(date)/86400000)%pages.length:0
  return pages.slice(offset,offset+3).concat(pages.slice(0,Math.max(0,offset+3-pages.length))).slice(0,Math.min(pages.length,3))
}
function validCard(card){
  return card&&cardPath(card.path)&&questionOK(card.question)&&hash(card.version)&&Number.isSafeInteger(card.from)&&
    Number.isSafeInteger(card.to)&&card.from>=0&&card.to>card.from&&card.to<=limit&&card.to-card.from<=4000&&
    valid(card.due)&&stepOK(card.step)&&Object.keys(card).length===7
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)

export function reviewEngine(client,alive){
  const base=document.baseURI,root=new URL(base),site=root.pathname
  const cfg=client.bootConfig,folder=cfg.spaceFolderPath,owner=cfg.shareOwnerId,space=client.space,ds=client.ds
  const key=['ps.review.v1',site,owner],active=client.currentPath()
  const theme=site==='/jonas-notes/'?'PixelSpace':'CorgiSpace'
  const home=client.getIndexRef().path
  const call=(name,...args)=>client.clientSystem.localSyscall(name,args)
  function guard(){
    check(alive()&&space&&ds&&client.ds===ds&&client.space===space&&client.bootConfig===cfg&&
      folder&&folder===cfg.spaceFolderPath&&owner===cfg.shareOwnerId&&hash(owner)&&
      client.currentPath()===active&&root.origin===location.origin&&base===document.baseURI&&
      /^\/(jonas-notes|clay-notes)\/$/.test(site)&&location.pathname.startsWith(site)&&
      !cfg.ephemeralStorage&&!cfg.readOnly&&!client.isReadOnlyMode()&&globalThis.navigator?.onLine!==false,'access')
  }
  function hidden(){
    const pages=client.ui?.viewState?.allPages
    check(client.fullIndexCompleted&&client.pageListSource==='index'&&Array.isArray(pages))
    return new Set([home,...pages.filter(p=>p.pageDecoration?.hide).map(p=>p.name)])
  }
  function clean(path){
    guard()
    check(visible(path,hidden())&&!client.editorView?.composing&&!client.ui.viewState.unsavedChanges&&
      !client.unsavedChanges&&!client.psOfflineErrors?.has(path))
  }
  async function request(path,headers={}){
    guard()
    const res=await fetch(site+path,{credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(10000),headers:{'X-Sync-Mode':'true',Accept:'application/octet-stream, text/event-stream;q=0',...headers}})
    guard()
    check(res.status!==401&&res.status!==403,'access')
    check(res.status===200)
    return res
  }
  async function identity(){
    const remote=await (await request('.config')).json()
    guard()
    check(remote.shareOwnerId===owner&&remote.spaceFolderPath===folder&&remote.readOnly===false&&!remote.ephemeralStorage,'access')
  }
  async function list(){
    await identity()
    const cards=await ds.get(key)??[]
    guard()
    check(Array.isArray(cards)&&cards.length<=500&&cards.every(validCard))
    return cards
  }
  async function checkedText(path){
    clean(path)
    await identity()
    clean(path)
    const {data,meta}=await call('space.readFileWithMeta',path)
    clean(path)
    check(meta?.perm==='rw'&&meta.name===path&&data instanceof Uint8Array&&data.length<=limit)
    const version=await digest(data)
    const response=await request('.fs/'+path.split('/').map(encodeURIComponent).join('/'),{'X-Get-Meta':'true'})
    await identity()
    clean(path)
    check(response.headers.get('X-Permission')==='rw'&&response.headers.get('ETag')==='"sha256:'+version+'"')
    const text=new TextDecoder('utf-8',{fatal:true}).decode(data)
    check(!/^<{7}(?:\s|$)/m.test(text))
    if(active===path)check(client.editorView.state.doc.toString()===text)
    return {text,version}
  }
  async function answer(card){
    check(validCard(card))
    const {text,version}=await checkedText(card.path)
    check(card.version===version&&card.to<=text.length)
    return text.slice(card.from,card.to)
  }
  async function change(edit){
    const update=async()=>{
      const cards=await list(),next=structuredClone(cards)
      const result=await edit(next)
      check(next.length<=500&&next.every(validCard))
      guard()
      check(same((await ds.get(key))??[],cards))
      guard()
      await ds.set(key,next)
      guard()
      check(same(await ds.get(key),next))
      return result
    }
    // A readback alone cannot serialize writes made from two tabs.
    const locks=globalThis.navigator?.locks
    check(typeof locks?.request==='function','locks')
    return locks.request(JSON.stringify(key),update)
  }
  function create(question){
    const view=client.editorView,{selection}=view.state
    const {from,to}=selection.main
    return change(async cards=>{
      check(questionOK(question)&&selection.ranges.length===1&&to>from&&to-from<=4000,'selection')
      const {text,version}=await checkedText(active)
      const current=view.state.selection
      check(client.editorView===view&&current.ranges.length===1&&current.main.from===from&&current.main.to===to&&
        text.slice(from,to).trim())
      check(!cards.some(c=>c.path===active&&c.from===from&&c.to===to&&c.version===version),'duplicate')
      const card={path:active,version,from,to,question:question.trim(),step:0,due:today()}
      cards.push(card)
      return card
    })
  }
  function grade(card,rating){
    return change(async cards=>{
      const found=cards.find(c=>same(c,card))
      check(found)
      await answer(found)
      Object.assign(found,schedule(found,rating))
      return found.due
    })
  }
  function remove(card){
    return change(cards=>{
      const index=cards.findIndex(c=>same(c,card))
      check(index>=0)
      cards.splice(index,1)
    })
  }
  async function inventory(){
    await identity()
    const result=await request('.fs')
    check(result.headers.get('X-Space-Path')===folder)
    const files=await result.json()
    const recent=await call('clientStore.get',theme+'.studio.v1.reading')
    await identity()
    const exclude=hidden()
    const eligible=files.filter(f=>f.perm==='rw'&&visible(f.name,exclude))
    return {available:new Set(eligible.map(f=>f.name)),daily:dailyNotes(eligible,recent,exclude,active)}
  }
  return {list,create,answer,grade,remove,inventory,checkedText,guard}
}

export async function openCards(client,en=false){
  if(document.getElementById('jsd-cards'))return
  const tr=(zh,english)=>en?english:zh
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag)
    if(text)n.textContent=text
    if(cls)n.className=cls
    return n
  }
  const row=(...children)=>{
    const el=node('div',null,'jsd-row')
    el.append(...children)
    return el
  }
  const panel=node('dialog',null,'jsd jwk-files')
  panel.id='jsd-cards'
  const title=tr('複習卡與每日回顧','Review cards and daily notes')
  panel.setAttribute('aria-label',title)
  const status=node('p'),cards=node('section'),daily=node('section'),input=node('input')
  status.setAttribute('role','status')
  input.type='text';input.maxLength=240;input.autocomplete='off';input.name='question'
  input.placeholder=tr('為目前選取的段落出題','Question about the selected passage')
  input.setAttribute('aria-label',input.placeholder)
  const life=new AbortController(),{signal}=life
  const live=()=>panel.isConnected&&panel.open&&!signal.aborted
  let busy=false,api,displayed,watching,epoch=0,timer
  function hide(){
    epoch++
    clearTimeout(timer)
    displayed?.replaceChildren()
    displayed=watching=null
  }
  function close(){
    hide()
    life.abort()
    input.value=''
    panel.replaceChildren()
    panel.remove()
  }
  const events=client.eventHook
  const changed=path=>{if(watching&&(watching===path||watching.slice(0,-3)===path))hide()}
  const listed=files=>{
    if(watching&&(!Array.isArray(files)||!files.some(f=>f.name===watching&&f.perm==='rw')))hide()
  }
  for(const [name,handler] of [['file:changed',changed],['file:deleted',changed],['page:indexed',changed],['file:listed',listed]]){
    events.addLocalListener(name,handler)
    signal.addEventListener('abort',()=>events.removeLocalListener(name,handler),{once:true})
  }
  for(const name of ['popstate','offline','pagehide'])window.addEventListener(name,close,{signal})
  document.addEventListener('jwk-stop',close,{signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close()},{signal})
  panel.onclose=close
  panel.onkeydown=e=>e.stopPropagation()
  async function run(fn){
    if(busy||!live())return
    hide()
    busy=cards.inert=daily.inert=input.disabled=true
    status.textContent=tr('核對中…','Checking…')
    try{
      const message=await fn()
      if(live())status.textContent=message||''
    }catch(e){
      if(!live())return
      hide()
      const messages={
        locks:tr('瀏覽器不支援 Web Locks，只能檢視卡片。','Web Locks unavailable. Cards are read-only.'),
        duplicate:tr('此選段已有複習卡。','This selection already has a card.'),
        selection:tr('請輸入題目，並在已存筆記中選取 1–4000 個字元。','Enter a question and select 1–4000 characters in a saved note.'),
        access:tr('請確認登入、工作區、連線與權限。','Check account, space, connectivity and permissions.')
      }
      if(e.message==='access'){
        cards.replaceChildren()
        daily.replaceChildren()
        input.value=''
      }
      status.textContent=messages[e.message]||tr('無法核對來源或卡片。請確認儲存、版本、索引與權限，再按更新。',
        'Could not verify the source or card. Check the saved version, index and permissions, then refresh.')
    }finally{busy=cards.inert=daily.inert=input.disabled=false}
  }
  const button=(action,label,fn)=>{
    const b=node('button',label)
    b.type='button';b.dataset.action=action
    b.onclick=()=>run(fn)
    return b
  }
  async function jump(path,card){
    if(card)await api.answer(card)
    else await api.checkedText(path)
    api.guard()
    const from=card?.from||0
    if(path===client.currentPath()){
      const view=client.editorView
      close()
      view.dispatch({selection:{anchor:from,head:card?.to??from},scrollIntoView:true})
      view.focus()
    }else{
      close()
      await client.clientSystem.localSyscall('editor.navigate',[{path,details:{type:'position',pos:from}}])
    }
  }
  function article(card,available,date){
    const el=node('article')
    const remove=button('remove',tr('移除','Remove'),async()=>{
      if(!window.confirm(tr('移除此裝置的這張卡片？原筆記保留。','Remove this card from this device? The note is kept.')))return
      await api.remove(card)
      await refresh()
      return tr('已移除卡片。','Card removed.')
    })
    if(!available){
      el.append(row(node('strong',tr('來源無法使用','Source unavailable')),remove))
      return el
    }
    const answer=node('section')
    const locate=button('source',tr('定位來源','Go to source'),()=>jump(card.path,card))
    const flip=button('flip',tr('翻面','Reveal'),async()=>{
      const ticket=epoch
      watching=card.path
      const text=await api.answer(card)
      api.guard()
      check(ticket===epoch&&answer.isConnected)
      const content=node('pre',text)
      content.dataset.answer=''
      content.style.maxHeight='25dvh';content.style.overflow='auto'
      answer.append(content)
      displayed=answer
      timer=setTimeout(hide,60000)
      if(card.due<=today()){
        const actions=row()
        for(const [grade,label] of [['again',tr('忘記','Forgot')],['good',tr('記得','Good')],['easy',tr('熟練','Easy')]]){
          const next=schedule(card,grade)
          actions.append(button(grade,label+' · '+next.due,async()=>{
            const savedDue=await api.grade(card,grade)
            await refresh()
            return tr('下次複習 ','Next review ')+savedDue
          }))
        }
        answer.append(actions)
      }
    })
    el.dataset.due=card.due
    el.append(node('strong',card.question),node('div',card.path.slice(0,-3)),
      node('small',(card.due<=date?tr('已到期 ','Due '):tr('下次 ','Next '))+card.due),row(flip,locate,remove),answer)
    return el
  }
  async function refresh(){
    cards.replaceChildren()
    daily.replaceChildren()
    const deck=await api.list()
    const {available,daily:paths}=await api.inventory()
    api.guard()
    const date=today(),due=deck.filter(c=>c.due<=date).length
    cards.append(node('h3',tr('到期 ','Due ')+due+' / '+deck.length))
    deck.sort((a,b)=>a.due.localeCompare(b.due))
    let count=0
    function append(){
      const end=Math.min(count+15,deck.length)
      while(count<end){
        const card=deck[count++]
        cards.append(article(card,available.has(card.path),date))
      }
      if(count<deck.length){
        const more=button('more',tr('顯示更多','Show more'),async()=>{
          api.guard()
          more.remove()
          append()
        })
        cards.append(more)
      }
    }
    append()
    daily.append(node('h3',tr('每日舊筆記回顧','Revisit older notes')))
    for(const path of paths){
      const b=button('daily',path.slice(0,-3),()=>jump(path))
      b.dataset.path=path
      daily.append(row(b))
    }
    if(!paths.length)daily.append(node('small',tr('沒有符合條件的舊筆記。','No older notes outside recent reading history.')))
  }
  const add=button('create',tr('從選段製卡','Create from selection'),async()=>{
    await api.create(input.value)
    input.value=''
    await refresh()
    return tr('卡片已存於此裝置。','Card saved on this device.')
  })
  const done=node('button',tr('關閉','Close'))
  done.type='button';done.dataset.action='close';done.onclick=()=>panel.close()
  panel.append(row(node('strong',title),button('refresh',tr('更新','Refresh'),refresh),done),
    node('small',tr('本機保存題目、來源位置與進度。翻面時連線核對原文，一分鐘後隱藏答案。',
      'Questions, source locations and progress stay on this device. Answers require online verification and hide after one minute.')),
    row(input,add),status,cards,daily)
  document.body.append(panel)
  panel.showModal()
  api=reviewEngine(client,live)
  await run(refresh)
}
