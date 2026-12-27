// Device handoff uses explicit, immutable exports. The transfer code stays
// outside the Space. Its only copies here are in this dialog's memory.
const encoder=new TextEncoder()
const requireOk=ok=>{if(!ok)throw Error('unavailable')}
const hex=value=>Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const digest=async text=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)))
const bytes=s=>{
  requireOk(typeof s==='string'&&/^[0-9a-f]+$/.test(s)&&s.length%2===0)
  return Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
}
const codePattern=/^[0-9a-f]{32}$/
const hashPattern=/^[0-9a-f]{64}$/
const limit=256*1024
export function scopeOf(cfg,base,href,pack){
  const root=new URL(base),current=new URL(href)
  const site=pack==='KnowledgeBase'?'/jonas-notes/':pack==='CorgiSpace'?'/clay-notes/':null
  requireOk(site&&root.pathname===site&&current.pathname.startsWith(site)&&current.origin===root.origin&&
    cfg.spaceFolderPath&&hashPattern.test(cfg.shareOwnerId)&&!cfg.readOnly&&!cfg.ephemeralStorage)
  return JSON.stringify(['ps.transfer.v1',site,pack,cfg.shareOwnerId])
}
export function eligible(path){
  return typeof path==='string'&&path.length<=1024&&!/[:\\%?#\x00-\x1f\x7f]|\.(?:psbin|plug\.js)$/i.test(path)&&
    !path.replace(/\/$/,'').split('/').some(s=>!s||s!==s.trim()||/^(?:[._]|(?:library|workspacetransfers|ps-recycle|@eadir|config(?:\.md)?)$)/i.test(s))
}
function catalog(files){
  const paths=new Set()
  for(const {name,perm} of files){
    if(!eligible(name)||perm!=='rw')continue
    paths.add(name)
    for(let i=name.indexOf('/');i>=0;i=name.indexOf('/',i+1))paths.add(name.slice(0,i+1))
  }
  return paths
}
const asList=xs=>Array.isArray(xs)?xs:[]
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)?o:{}
function appearance(tools,writing){
  const t=plain(tools),w=plain(writing)
  return {
    uiStyle:t.uiStyle==='minimal'?'minimal':'classic',
    font:['auto','noto','inter','serif','mono'].includes(w.font)?w.font:'auto',
    size:Number.isInteger(w.size)&&w.size>=12&&w.size<=32?w.size:null,
    tabs:w.tabs!==false,top:w.top!==false,floating:w.floating!==false,folded:w.folded===true
  }
}
export function readingPosition(view){
  const head=view.state.selection.main.head
  const rect=view.scrollDOM.getBoundingClientRect(),caret=view.coordsAtPos(head)
  if(caret&&caret.bottom>rect.top&&caret.top<rect.bottom)return head
  const pos=view.lineBlockAtHeight(Math.max(0,view.scrollDOM.scrollTop+12)).from
  requireOk(Number.isSafeInteger(pos)&&pos>=0&&pos<=view.state.doc.length)
  return pos
}
export function shape(local,focus,files,label,at){
  const allowed=catalog(files)
  const select=xs=>[...new Set(asList(xs).filter(path=>allowed.has(path)))]
  const stars=select(local[0])
  const tabs=select(local[1]).filter(path=>path.endsWith('.md'))
  if(!tabs.includes(focus.path))tabs.push(focus.path)
  const tabPins=select(local[2]).filter(path=>tabs.includes(path))
  if(tabs.length>12){
    const i=tabs.findIndex(p=>p!==focus.path&&!tabPins.includes(p))
    if(i!==-1)tabs.splice(i,1)
  }
  return prepare({v:1,at,label,stars,tabs,tabPins,focus,look:appearance(local[3],local[4])},files,at,false)
}
export function prepare(raw,files,now,remote){
  const {v,at,label,stars,tabs,tabPins,focus,look}=raw
  requireOk(v===1&&Number.isSafeInteger(at)&&at>0&&at<=now+300000&&(!remote||now-at<7*86400000))
  requireOk(typeof label==='string'&&label.trim()&&label.length<=64&&!/[\x00-\x1f\x7f]/.test(label))
  const allowed=catalog(files)
  const check=(xs,max)=>Array.isArray(xs)&&xs.length<=max&&new Set(xs).size===xs.length&&xs.every(path=>allowed.has(path))
  requireOk(check(stars,200)&&check(tabs,12)&&check(tabPins,10)&&tabs.every(p=>p.endsWith('.md'))&&tabPins.every(p=>tabs.includes(p)))
  requireOk(focus&&tabs.includes(focus.path)&&Number.isSafeInteger(focus.pos)&&focus.pos>=0&&
    focus.pos<=1e8&&typeof focus.version==='string'&&hashPattern.test(focus.version))
  requireOk(look&&typeof look==='object')
  return {v,at,label,stars,tabs,tabPins,focus:{path:focus.path,pos:focus.pos,version:focus.version},look:appearance(look,look)}
}
const localKeys=theme=>[...['stars','tabs','tabPins','tools.v1'].map(k=>['client','jonas.'+theme+'.workspace.v1.'+k]),
  ['client','jonas.'+theme+'.writing.v1']]
export function storeRows(snapshot,local,theme){
  const {uiStyle,...prefs}=appearance(snapshot.look,snapshot.look)
  const writing={...plain(local[4]),...prefs}
  if(writing.size===null)delete writing.size
  const values=[snapshot.stars,snapshot.tabs,snapshot.tabPins,{...plain(local[3]),uiStyle},writing]
  return localKeys(theme).map((key,i)=>({key,value:values[i]}))
}
export async function address(scope,code){
  requireOk(codePattern.test(code))
  return 'WorkspaceTransfers/'+await digest(scope+'\n'+code)+'.json'
}
async function transferKey(code){
  requireOk(codePattern.test(code))
  return crypto.subtle.importKey('raw',bytes(code),'AES-GCM',false,['encrypt','decrypt'])
}
export async function seal(scope,code,data){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(scope)},
    await transferKey(code),encoder.encode(JSON.stringify(data)))
  const packet=JSON.stringify({v:1,iv:hex(iv),body:hex(body)})
  requireOk(packet.length<=limit)
  return packet
}
export async function unseal(scope,code,packet){
  requireOk(packet.length<=limit)
  const {v,iv,body}=JSON.parse(packet)
  requireOk(v===1&&iv?.length===24&&typeof body==='string')
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:encoder.encode(scope)},await transferKey(code),bytes(body))
  return JSON.parse(new TextDecoder().decode(data))
}
export async function createPacket(send,path,packet){
  const response=await send(path,{method:'PUT',headers:{'If-None-Match':'*','Content-Type':'application/json'},body:packet})
  requireOk(response.status===200&&response.headers.get('ETag')==='"sha256:'+await digest(packet)+'"')
}
async function readText(response,max){
  const reader=response.body.getReader()
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let text='',size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)return text+decoder.decode()
      size+=value.byteLength
      requireOk(size<=max)
      text+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
}
const node=(tag,text,cls)=>{
  const n=document.createElement(tag)
  if(text!=null)n.textContent=text
  if(cls)n.className=cls
  return n
}

export async function openContinuity(client,en,pack){
  if(document.querySelector('#jsd-continuity[open]'))return
  const t=(zh,english)=>en?english:zh
  const cfg=client.bootConfig,space=client.space,ds=client.ds,root=document.baseURI
  const theme=pack==='KnowledgeBase'?'PixelSpace':'CorgiSpace'
  const scope=scopeOf(cfg,root,location.href,pack)
  const base=new URL(root).pathname,folder=cfg.spaceFolderPath
  const call=(name,...args)=>client.clientSystem.localSyscall(name,args)
  const keys=localKeys(theme)
  const prefix=['ps.continuity.v1',base,cfg.shareOwnerId]
  const deskKey=id=>[...prefix,'desk',id]
  const resumeKey=[...prefix,'resume']
  const controller=new AbortController(),{signal}=controller
  const dialog=node('dialog',null,'jsd jwk-files')
  dialog.id='jsd-continuity'
  const title=t('接續工作區','Continue workspace')
  dialog.setAttribute('aria-label',title)
  const status=node('p'),preview=node('section'),desks=node('div'),resume=node('div'),sent=node('small')
  preview.dataset.preview=''
  status.setAttribute('role','status')
  const code=node('input'),label=node('input')
  for(const [field,name,hint] of [[code,'code',t('傳送碼','Transfer code')],[label,'label',t('工作區名稱','Workspace name')]]){
    field.name=name
    field.placeholder=hint
    field.setAttribute('aria-label',hint)
    field.autocomplete='off'
    field.spellcheck=false
    field.maxLength=name==='code'?32:64
    field.style.maxWidth='100%'
  }
  let busy=false,review=null
  function reset(){
    review=null
    preview.replaceChildren()
  }
  function close(){
    controller.abort()
    code.value=''
    reset()
    if(dialog.open)dialog.close()
    dialog.remove()
  }
  function valid(){
    try{
      requireOk(dialog.open&&client.ds===ds&&client.space===space&&client.bootConfig===cfg&&document.baseURI===root&&
        cfg.spaceFolderPath===folder&&scopeOf(cfg,root,location.href,pack)===scope&&!client.isReadOnlyMode())
    }catch(e){close();throw e}
  }
  function clean(){
    valid()
    requireOk(!client.unsavedChanges&&!client.ui?.viewState?.unsavedChanges&&
      !['saving','dirty','conflict','error'].includes(document.querySelector('.ps-save-status')?.dataset.state)&&
      !client.editorView?.composing)
  }
  function row(...items){
    const r=node('div',null,'jwk-row')
    r.append(...items)
    return r
  }
  async function run(fn){
    if(busy){
      status.textContent=t('請等上一項操作完成。','Please wait for the previous action.')
      return
    }
    busy=true
    dialog.setAttribute('aria-busy','true')
    status.textContent=t('檢查中…','Checking…')
    try{
      valid()
      const message=await fn()
      if(dialog.open){valid();status.textContent=message||''}
    }catch{
      reset()
      status.textContent=t('操作未確認。請檢查儲存狀態、版本、權限、連線與傳送碼，再重新預覽。','Unconfirmed. Check saved changes, versions, permissions, network and transfer code. Preview again.')
    }finally{busy=false;dialog.removeAttribute('aria-busy')}
  }
  function button(action,text,fn){
    const b=node('button',text)
    b.type='button'
    b.dataset.action=action
    b.onclick=()=>run(fn)
    return b
  }
  // Use network responses for both conditional writes and version checks.
  // On the supported Core this Accept header avoids the local SW replica.
  async function request(url,opts={}){
    valid()
    requireOk(navigator.onLine)
    const result=await fetch(base+url,{method:opts.method,body:opts.body,cache:'no-store',credentials:'same-origin',
      redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
      headers:{'X-Sync-Mode':'true',Accept:'application/octet-stream, text/event-stream;q=0',...opts.headers}})
    valid()
    if(result.status===401||result.status===403)close()
    requireOk(result.status===200)
    return result
  }
  async function identity(){
    const remote=JSON.parse(await readText(await request('.config'),limit))
    valid()
    if(remote.readOnly||remote.ephemeralStorage||remote.shareOwnerId!==cfg.shareOwnerId||remote.spaceFolderPath!==folder){
      close()
      throw Error('access')
    }
  }
  const fileUrl=path=>'.fs/'+path.split('/').map(encodeURIComponent).join('/')
  async function originList(){
    const response=await request('.fs')
    requireOk(response.headers.get('X-Space-Path')===folder)
    const list=JSON.parse(await readText(response,8*1024*1024))
    requireOk(Array.isArray(list))
    valid()
    return list
  }
  async function version(focus){
    requireOk(eligible(focus.path)&&focus.path.endsWith('.md')&&hashPattern.test(focus.version))
    const result=await request(fileUrl(focus.path),{headers:{'X-Get-Meta':'true'}})
    requireOk(result.headers.get('X-Permission')==='rw'&&result.headers.get('ETag')==='"sha256:'+focus.version+'"')
    const {meta,data}=await call('space.readFileWithMeta',focus.path)
    valid()
    requireOk(meta?.name===focus.path&&meta.perm==='rw'&&data instanceof Uint8Array&&
      hex(await crypto.subtle.digest('SHA-256',data))===focus.version)
  }
  async function snapshot(){
    clean()
    const path=client.currentPath(),view=client.editorView,doc=view.state.doc
    const pos=readingPosition(view)
    const name=label.value.trim()||t('我的工作區','My workspace')
    requireOk(eligible(path)&&path.endsWith('.md')&&doc.length<=4*1024*1024&&client.psOfflineErrors?.get(path)!=='conflict')
    const focus={path,pos,version:await digest(doc.toString())}
    await identity()
    const [files,local]=await Promise.all([originList(),ds.batchGet(keys)])
    const data=shape(local,focus,files,name,Date.now())
    await version(focus)
    clean()
    requireOk(client.currentPath()===path&&client.editorView===view&&view.state.doc===doc)
    return data
  }
  async function packet(path){
    const response=await request(fileUrl(path))
    requireOk(response.headers.get('X-Permission')==='rw'&&response.headers.get('Content-Type')==='application/octet-stream')
    const text=await readText(response,limit)
    requireOk(response.headers.get('ETag')==='"sha256:'+await digest(text)+'"')
    return text
  }
  async function send(){
    if(sent.textContent&&code.value&&!confirm(t('先前傳送碼將無法取回。確認已保存並繼續？','Previous transfer code cannot be recovered. Saved it and ready to continue?')))return
    code.value=''
    sent.textContent=''
    reset()
    const data=await snapshot()
    if(!confirm(t('將工作區加密保存至此 Space？其他成員可看到檔案，持有傳送碼者可能解密。','Save this workspace encrypted in this Space? Members can see the file. Anyone with the code may decrypt it.')+
      '\n'+data.label+' · '+data.focus.path+' · '+data.stars.length+t(' 筆收藏',' favorites')+' · '+data.tabs.length+t(' 個頁籤',' tabs')))return
    const key=random(16),path=await address(scope,key)
    const body=await seal(scope,key,data)
    await version(data.focus)
    await identity()
    clean()
    requireOk(client.currentPath()===data.focus.path&&client.psOfflineErrors?.get(data.focus.path)!=='conflict')
    sent.textContent=path
    await createPacket(request,fileUrl(path),body)
    requireOk(await packet(path)===body)
    await identity()
    valid()
    code.value=key
    return t('已回讀確認，請私下傳遞此碼。關閉後無法取回。','Verified. Transfer this code privately. You cannot retrieve it after closing.')
  }
  async function source(id,key){
    await identity()
    const raw=id?await ds.get(deskKey(id)):await unseal(scope,key,await packet(await address(scope,key)))
    const files=await originList()
    const data=prepare(raw,files,Date.now(),!id)
    await version(data.focus)
    await identity()
    clean()
    return data
  }
  async function show(id){
    reset()
    clean()
    const key=id?null:code.value.trim().toLowerCase()
    const data=await source(id,key)
    const before=await ds.batchGet([...keys,resumeKey])
    clean()
    requireOk(id||key===code.value.trim().toLowerCase())
    review={id,key,data,before:JSON.stringify(before)}
    const {label,stars,tabs,tabPins,focus,look}=data
    preview.replaceChildren(node('h3',label+' · '+new Date(data.at).toLocaleString()),
      node('p',t('接續位置 ','Resume ')+focus.path+' · '+focus.pos),
      node('p',t('收藏 ','Favorites ')+stars.join(' · ')),
      node('p',t('頁籤（◆ 固定） ','Tabs (◆ pinned) ')+tabs.map(p=>(tabPins.includes(p)?'◆ ':'')+p).join(' · ')),
      node('p',t('介面、字型、字級 ','Appearance, font, size ')+[look.uiStyle,look.font,look.size??t('預設','default')].join(' · ')),
      node('p',t('寫作工具 ','Writing controls ')+[
        look.tabs?t('頁籤','tabs'):'',look.top?t('頂端','toolbar'):'',look.floating?t('浮動','floating'):'',
        look.folded?t('收合','folded'):t('展開','expanded')].filter(Boolean).join(' · ')),
      node('p',t('套用會取代本機收藏、頁籤、固定、寫作工具列與接續位置。可先另存目前工作區。','Applying replaces local favorites, tabs, pins, writing controls and resume point. You can save your current workspace first.')),
      button('apply',t('套用工作區','Apply workspace'),apply))
    preview.scrollIntoView({block:'nearest'})
  }
  async function apply(){
    const previous=review
    requireOk(previous)
    const {id,key,data,before}=previous
    const fresh=await source(id,key)
    requireOk(JSON.stringify(data)===JSON.stringify(fresh))
    const local=await ds.batchGet([...keys,resumeKey])
    clean()
    requireOk(review===previous&&JSON.stringify(local)===before)
    const rows=storeRows(data,local,theme)
    rows.push({key:resumeKey,value:data.focus})
    await ds.batchSet(rows)
    valid()
    requireOk(JSON.stringify(await ds.batchGet(rows.map(r=>r.key)))===JSON.stringify(rows.map(r=>r.value)))
    reset()
    await renderResume()
    preview.append(button('reload',t('重新整理','Reload'),()=>{
      clean()
      if(confirm(t('確認筆記已存妥並重新整理？','Confirm notes are saved and reload?'))){
        clean()
        location.reload()
      }
    }))
    return t('已儲存工作區，重新整理後套用。','Workspace saved. Reload to apply.')
  }
  async function renderResume(){
    const focus=await ds.get(resumeKey)
    valid()
    resume.replaceChildren()
    if(!focus||!eligible(focus.path)||!Number.isSafeInteger(focus.pos)||focus.pos<0)return
    resume.append(button('resume',t('接續閱讀 ','Resume reading ')+focus.path,async()=>{
      clean()
      await identity()
      await version(focus)
      clean()
      const current=client.currentPath()===focus.path
      if(current){
        const view=client.editorView,doc=view.state.doc
        requireOk(focus.pos<=doc.length&&await digest(doc.toString())===focus.version)
        clean()
        requireOk(client.currentPath()===focus.path&&view.state.doc===doc)
        close()
        view.dispatch({selection:{anchor:focus.pos},scrollIntoView:true})
        view.focus()
      }else{
        close()
        await call('editor.navigate',{path:focus.path,details:{type:'position',pos:focus.pos}})
      }
    }))
  }
  async function renderDesks(){
    const items=[]
    for await(const {key,value} of ds.query({prefix:[...prefix,'desk']})){
      const id=key.at(-1)
      if(codePattern.test(id)&&key.length===prefix.length+2&&prefix.every((part,i)=>part===key[i]))items.push({id,value})
    }
    valid()
    desks.replaceChildren()
    for(const {id,value} of items.sort((a,b)=>b.value.at-a.value.at)){
      const text=value.label+' · '+new Date(value.at).toLocaleString()
      desks.append(row(node('span',text),button('restore',t('預覽還原','Preview restore'),()=>show(id)),
        button('remove',t('移除','Remove'),async()=>{
          if(!confirm(t('移除此本機工作區？','Remove this local workspace?')+'\n'+text))return
          await identity()
          valid()
          reset()
          await ds.delete(deskKey(id))
          await renderDesks()
        })))
    }
  }
  async function save(){
    reset()
    const data=await snapshot()
    await identity()
    clean()
    await ds.set(deskKey(random(16)),data)
    await renderDesks()
    return t('已另存本機工作區。','Local workspace saved.')
  }
  const dismiss=button('close',t('關閉','Close'),close)
  dismiss.onclick=close
  code.oninput=()=>{reset();sent.textContent='';status.textContent=''}
  dialog.style.overflowWrap='anywhere'
  dialog.append(row(node('strong',title),dismiss),resume,
    node('p',t('請在已儲存的一般筆記上操作。僅在按傳送並確認後建立跨裝置檔案。','Start from a saved note. Only a confirmed send creates a transfer file.')),
    row(label,button('save',t('另存本機','Save locally'),save),button('send',t('傳送','Send'),send)),
    node('p',t('其他成員可看到加密檔。七天內在相同帳號及 Space 輸入傳送碼。過期不自動刪檔。','Members can see the encrypted file. Enter the code in this account and Space within seven days. Files remain after expiry.')),
    row(code,button('copy',t('複製傳送碼','Copy code'),async()=>{
      requireOk(codePattern.test(code.value))
      await navigator.clipboard.writeText(code.value)
      return t('已複製','Copied')
    }),button('receive',t('預覽接收','Preview transfer'),()=>show(null))),
    sent,status,preview,node('h3',t('本機工作區','Local workspaces')),desks)
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onclose=close
  window.addEventListener('pagehide',close,{signal})
  document.body.append(dialog)
  dialog.showModal()
  dialog.inert=true
  try{await run(async()=>{await identity();await renderResume();await renderDesks()})}
  finally{dialog.inert=false}
}
