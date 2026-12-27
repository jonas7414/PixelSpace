// On-demand checks. A successful sync cycle alone never proves a file version.
const MiB=1048576
const ensure=ok=>{if(!ok)throw Error('unavailable')}
const collision=path=>/\.conflicted-[a-f0-9]+(?:\.|$)/i.test(path)
export function eligible(path){
  return typeof path==='string'&&!/[:\\%?#\x00-\x1f]|\.(?:psbin|plug\.js)$/i.test(path)&&
    !path.split('/').some(s=>!s||s!==s.trim()||/^(?:\.|(?:library|_plug|ps-recycle|@eadir|config(?:\.md)?)$)/i.test(s))
}
export function selectFiles(files,path){
  const folder=path.endsWith('/')
  ensure(eligible(folder?path.slice(0,-1):path))
  const matches=files.filter(f=>eligible(f.name)&&(folder?f.name.startsWith(path):path===f.name))
  ensure(matches.length&&matches.length<=100&&matches.every(f=>f.perm==='rw'&&Number.isSafeInteger(f.size)&&f.size>=0&&f.size<=16*MiB))
  ensure(matches.reduce((sum,f)=>sum+f.size,0)<=64*MiB)
  return matches
}
// Timestamps and file sizes can locate candidates, never confirm equality.
export function candidates(local,remote){
  const byPath=new Map(remote.map(f=>[f.name,f]))
  return local.filter(f=>{
    const match=byPath.get(f.name)
    return eligible(f.name)&&(!match||f.size!==match.size||f.lastModified!==match.lastModified)
  })
}
export function makeScope(cfg,base,address){
  const root=new URL(base),current=new URL(address)
  ensure(root.origin===current.origin&&/^\/(?:jonas-notes|clay-notes)\/$/.test(root.pathname)&&
    current.pathname.startsWith(root.pathname)&&cfg.shareOwnerId&&cfg.spaceFolderPath)
  return ['ps.offline.1',root.pathname,cfg.shareOwnerId]
}
export function validateOrigin(cfg,remote){
  ensure(cfg.shareOwnerId&&remote.shareOwnerId===cfg.shareOwnerId&&cfg.spaceFolderPath===remote.spaceFolderPath)
}
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
export function compare(path,before,origin,after){
  if(collision(path)||(/\.md$/i.test(path)&&[before,origin,after].some(b=>/^<{7}(?:\s|$)/m.test(new TextDecoder().decode(b)))))return 'conflict'
  return equal(before,origin)&&equal(before,after)?'verified':'pending'
}
export async function boundedBytes(response,limit){
  const reader=response.body.getReader()
  const chunks=[]
  let size=0
  try{
    const length=response.headers.get('Content-Length')
    ensure(length==null||(/^\d+$/.test(length)&&Number(length)<=limit))
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      ensure(size<=limit)
      chunks.push(value)
    }
    const result=new Uint8Array(size)
    let i=0
    for(const chunk of chunks){result.set(chunk,i);i+=chunk.byteLength}
    return result
  }finally{await reader.cancel().catch(()=>{})}
}
export function retryAllowed(state,status,ask){
  if(state==='conflict')return false
  if(status===404&&state==='missing')return ask()
  return status===200&&state==='pending'
}
export function retainConflict(previous,current){
  return previous==='conflict'?'conflict':current
}
export async function requestRetry(active,path,allowed,send){
  ensure(eligible(path)&&!collision(path)&&allowed())
  if(active.has(path))return
  active.add(path)
  try{await send(path)}finally{active.delete(path)}
}
const element=(tag,text,cls)=>{
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  if(cls)el.className=cls
  return el
}
const format=n=>(n/MiB).toFixed(2)+' MiB'
export async function openOffline(client,en){
  if(document.querySelector('dialog.jsd[open]'))return
  const tr=(zh,eng)=>en?eng:zh
  const cfg=client.bootConfig,space=client.space,ds=client.ds
  const scope=()=>makeScope(client.bootConfig,document.baseURI,location.href)
  const prefix=scope(),base=prefix[1],owner=prefix[2]
  const folder=cfg.spaceFolderPath
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  const dialog=element('dialog',null,'jwk-files jsd')
  const title=tr('同步與離線保存','Sync & offline copies')
  dialog.setAttribute('aria-label',title)
  const status=element('p'),queue=element('div'),copies=element('div'),storage=element('p'),preview=element('div')
  status.setAttribute('role','status')
  let busy=false,epoch=0,files=new Map(),limit=60
  const states=new Map(),controller=new AbortController(),{signal}=controller
  const active=client.psRetrying??=new Set()
  function shutdown(){
    controller.abort()
    if(dialog.open)dialog.close()
    dialog.replaceChildren()
    dialog.remove()
  }
  function valid(){
    try{
      if(dialog.open&&client.ds===ds&&client.space===space&&cfg===client.bootConfig&&
        scope()[1]===base&&cfg.shareOwnerId===owner&&cfg.spaceFolderPath===folder)return true
    }catch{/* Scope no longer available. */}
    shutdown()
    return false
  }
  let objectUrl
  function clearPreview(){
    if(objectUrl)URL.revokeObjectURL(objectUrl)
    objectUrl=undefined
    preview.replaceChildren()
  }
  signal.addEventListener('abort',clearPreview,{once:true})
  const writable=()=>valid()&&!cfg.readOnly&&!client.isReadOnlyMode()&&!cfg.ephemeralStorage
  const online=()=>navigator.onLine&&client.ui?.viewState?.isOnline!==false
  const clean=()=>!client.unsavedChanges&&!client.ui?.viewState?.unsavedChanges&&
    !['dirty','saving'].includes(document.querySelector('.ps-save-status')?.dataset.state)
  const failed=tr('未完成。請檢查路徑、權限、連線、檔案大小與容量。','Incomplete. Check path, permissions, connection, size and storage.')
  async function run(fn){
    if(busy){
      status.textContent=tr('上一項操作尚未完成，請稍後再試。','Another operation is running. Try again after it finishes.')
      return
    }
    clearPreview()
    busy=true
    dialog.setAttribute('aria-busy','true')
    status.textContent=tr('檢查中…','Checking…')
    try{
      ensure(valid())
      const message=await fn()
      if(valid())status.textContent=message||''
    }catch{if(valid())status.textContent=failed}
    finally{busy=false;dialog.removeAttribute('aria-busy')}
  }
  function button(action,label,fn){
    const b=element('button',label)
    b.type='button'
    b.dataset.action=action
    b.onclick=()=>run(fn)
    return b
  }
  const row=(...items)=>{
    const el=element('div',null,'jwk-row')
    el.append(...items)
    return el
  }
  const close=element('button',tr('關閉','Close'))
  close.onclick=()=>dialog.close()
  const input=element('input')
  input.dataset.path=''
  input.placeholder=tr('筆記.md 或 資料夾/','Note.md or Folder/')
  input.setAttribute('aria-label',input.placeholder)
  input.style.maxWidth='100%'
  if(eligible(client.currentPath()))input.value=client.currentPath()
  const verify=button('verify',tr('核對單檔','Verify file'),()=>inspect(input.value))
  const scanButton=button('scan',tr('比對清單','Compare listings'),scan)
  const pin=button('pin',tr('保存離線副本','Save offline'),save)
  dialog.append(row(element('strong',title),close),
    element('p',tr('列出此分頁記錄的修改及錯誤。核對比較當時兩端的檔案內容。','Edits and errors observed in this tab. Verification compares file contents at check time.')),
    row(input,verify,scanButton,button('refresh',tr('重新檢查','Refresh'),refresh)),status,queue,
    element('h3',tr('此裝置的唯讀副本','Read-only copies on this device')),storage,
    element('p',tr('僅限私人裝置。保存當下版本，離線時無法核對撤權。資料夾名稱後加 /，不會自動更新。','Private devices only. Snapshots cannot check revocation offline. End folders with /. No automatic updates.')),
    pin,copies,preview)
  pin.disabled=verify.disabled=scanButton.disabled=true
  dialog.style.overflowWrap='anywhere'
  document.body.append(dialog)
  dialog.onclose=shutdown
  window.addEventListener('pagehide',shutdown,{signal})
  window.addEventListener('popstate',()=>valid(),{signal})
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.showModal()

  // Fixed Core routes this Accept header to the network instead of the SW replica.
  async function remote(url,allowMissing=false){
    ensure(valid()&&online())
    const response=await fetch(base+url,{redirect:'error',credentials:'same-origin',cache:'no-store',
      headers:{Accept:'application/octet-stream, text/event-stream;q=0','X-Sync-Mode':'true'},
      signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
    ensure(valid()&&online())
    if(response.status===401||response.status===403)shutdown()
    ensure(response.status===200||(allowMissing&&response.status===404))
    return response
  }
  async function identity(){
    const current=await (await remote('.config')).json()
    try{validateOrigin(cfg,current)}catch(e){shutdown();throw e}
    ensure(valid())
    return current
  }
  async function read(path){
    const {data,meta}=await call('space.readFileWithMeta',path)
    ensure(valid()&&meta?.name===path&&data instanceof Uint8Array&&data.length<=16*MiB)
    return {data,perm:meta.perm}
  }
  async function check(path,write){
    ensure(valid()&&eligible(path)&&files.has(path)&&files.get(path).size<=16*MiB&&clean())
    const stamp=epoch
    const before=await read(path)
    const response=await remote('.fs/'+path.split('/').map(encodeURIComponent).join('/'),true)
    if(response.status===404){
      await response.body?.cancel()
      const after=await read(path)
      ensure(stamp===epoch&&online()&&clean()&&equal(before.data,after.data))
      if(write)ensure(writable()&&before.perm==='rw'&&after.perm==='rw')
      return {status:404,state:compare(path,before.data,before.data,after.data)==='conflict'?'conflict':'missing'}
    }
    ensure(response.headers.get('Content-Type')==='application/octet-stream'&&response.headers.has('X-Content-Type'))
    const perm=response.headers.get('X-Permission')
    ensure(perm==='rw'||perm==='ro')
    const origin=await boundedBytes(response,16*MiB)
    const after=await read(path)
    ensure(origin.length<=16*MiB&&online()&&clean()&&stamp===epoch)
    if(write)ensure(writable()&&[before.perm,perm,after.perm].every(p=>p==='rw'))
    ensure(equal(before.data,after.data))
    return {status:200,state:compare(path,before.data,origin,after.data),data:after.data}
  }
  const labels={missing:tr('伺服器無此檔案','Not found on server'),pending:tr('尚未核對一致','Unconfirmed'),failed:tr('失敗','Failed'),
    conflict:tr('衝突','Conflict'),verified:tr('核對時一致','Matched at check')}
  function paint(){
    if(!valid())return
    pin.disabled=!writable()||!online()
    scanButton.disabled=verify.disabled=!online()
    queue.replaceChildren()
    let count=0
    for(const [path,state] of states){
      if(++count>limit){
        queue.append(button('more',tr('顯示更多','Show more')+' ('+states.size+')',()=>{limit+=60;paint()}))
        break
      }
      const r=row(element('span',path),element('strong',labels[state]))
      r.dataset.path=path
      r.dataset.state=state
      const checkButton=button('check',tr('核對','Verify'),()=>inspect(path))
      checkButton.disabled=!online()
      r.append(checkButton)
      if(state!=='verified'&&state!=='conflict'){
        const retry=button('retry',tr('重試','Retry'),()=>inspect(path,true))
        retry.disabled=!writable()||!online()||!clean()||files.get(path)?.perm!=='rw'
        r.append(retry)
      }
      queue.append(r)
    }
    if(!states.size)queue.append(element('small',tr('尚無記錄，不表示全站已同步。','No observations. Whole-space sync is unknown.')))
  }
  async function inspect(path,retry=false){
    ensure(eligible(path)&&valid()&&files.has(path))
    const old=client.psOfflineErrors?.get(path)
    try{
      const user=await identity()
      let result=await check(path,retry)
      if(retry&&retryAllowed(retainConflict(old,result.state),result.status,()=>confirm(
        tr('伺服器無此檔案，可能是新增或已刪除。交給原生同步判定？','Absent on server. It may be new or deleted. Ask native sync to reconcile?')+'\n'+path))){
        const allowed=()=>writable()&&online()&&clean()&&!user.readOnly&&files.get(path)?.perm==='rw'&&
          client.psOfflineErrors?.get(path)!=='conflict'&&!!navigator.serviceWorker?.controller
        ensure(await call('sync.isEnabled')&&await call('sync.hasInitialSyncCompleted'))
        await requestRetry(active,path,allowed,p=>call('sync.performFileSync',p))
        await identity()
        result=await check(path,false)
      }
      ensure(valid())
      result.state=retainConflict(old,retainConflict(client.psOfflineErrors?.get(path),result.state))
      if(result.state==='verified'&&old===client.psOfflineErrors?.get(path)){
        client.psChangedPaths?.delete(path)
        client.psOfflineErrors?.delete(path)
      }
      if(result.state==='conflict')client.psOfflineErrors?.set(path,'conflict')
      states.set(path,result.state)
      return labels[result.state]
    }catch(e){
      states.set(path,retainConflict(client.psOfflineErrors?.get(path),retainConflict(old,'failed')))
      throw e
    }finally{paint()}
  }
  function invalidate(event){
    if(!valid())return
    if(event.type==='message'&&event.currentTarget===navigator.serviceWorker){
      if(!event.source||event.source!==navigator.serviceWorker.controller)return
      const {path,type}=event.data||{}
      if(!['sync-error','sync-conflict','file-synced','online-status'].includes(type))return
      if(eligible(path)&&files.has(path))states.set(path,retainConflict(states.get(path),
        type==='sync-conflict'?'conflict':type==='sync-error'?'failed':'pending'))
    }
    if(event.type==='message'&&event.currentTarget===client.realtimeEvents?.source){
      let data
      try{data=JSON.parse(event.data)}catch{return}
      if(!data?.name&&data?.action!=='resync')return
    }
    clearPreview()
    if(status.textContent===labels.verified)status.textContent=labels.pending
    epoch++
    for(const [k,v] of states)if(v==='verified')states.set(k,'pending')
    paint()
  }
  for(const key of ['offline','online'])window.addEventListener(key,invalidate,{signal})
  for(const key of ['message','error'])client.realtimeEvents?.source?.addEventListener(key,invalidate,{signal})
  navigator.serviceWorker?.addEventListener('message',invalidate,{signal})

  const metaKey=path=>[...prefix,'list',path]
  const dataKey=path=>[...prefix,'copy',path]
  async function save(){
    ensure(writable()&&clean()&&online())
    const path=input.value
    const list=selectFiles(Array.from(files.values()),path)
    const total=list.reduce((n,f)=>n+f.size,0)
    if(list.length>1&&!confirm(tr('保存或更新這些離線副本？','Save or replace these offline copies?')+' '+format(total)+'\n'+list.map(f=>f.name).join('\n')))return
    const estimate=await navigator.storage?.estimate?.()
    if(estimate?.quota)ensure(estimate.quota-estimate.usage>=total)
    ensure(!(await identity()).readOnly)
    const entries=[]
    const stamp=epoch
    for(const f of list){
      status.textContent=tr('核對中 ','Verifying ')+f.name
      const {data,state}=await check(f.name,true)
      ensure(state==='verified'&&data.length===f.size&&client.psOfflineErrors?.get(f.name)!=='conflict')
      entries.push({key:metaKey(f.name),value:{size:f.size,at:Date.now()}},{key:dataKey(f.name),value:data})
    }
    ensure(!(await identity()).readOnly&&writable()&&stamp===epoch&&clean())
    await ds.batchSet(entries)
    ensure(valid())
    for(const {key,value} of entries)if(value instanceof Uint8Array)ensure(equal(value,await ds.get(key)))
    await showCopies()
    return tr('已保存並讀回 ','Saved and read back ')+list.length
  }
  async function showCopies(){
    const rows=[]
    let used=0
    const keyPrefix=[...prefix,'list']
    for await(const {key,value} of ds.query({prefix:keyPrefix})){
      const path=key.at(-1)
      if(!eligible(path)||key.length!==keyPrefix.length+1||!keyPrefix.every((v,i)=>key[i]===v))continue
      used+=value.size
      const readCopy=button('read',tr('閱讀副本','Read copy'),async()=>{
        ensure(files.has(path)&&files.get(path).perm==='rw'&&writable())
        const stamp=epoch
        if(navigator.onLine){
          ensure(!(await identity()).readOnly)
          const response=await remote('.fs/'+path.split('/').map(encodeURIComponent).join('/'))
          ensure(response.headers.get('X-Permission')==='rw'&&response.headers.has('X-Content-Type'))
          await response.body?.cancel()
        }
        const data=await ds.get(dataKey(path))
        ensure(valid()&&writable()&&data instanceof Uint8Array&&stamp===epoch)
        preview.replaceChildren(row(element('strong',path),button('hide',tr('收起','Hide'),clearPreview)))
        if(/\.(?:md|txt|csv|json|log)$/i.test(path)){
          const text=element('pre',new TextDecoder().decode(data))
          text.style.whiteSpace='pre-wrap'
          preview.append(text)
        }else{
          const link=element('a',tr('下載此副本','Download this copy'))
          link.download=path.split('/').pop()
          link.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
          objectUrl=link.href
          preview.append(link)
        }
        preview.scrollIntoView({block:'nearest'})
      })
      readCopy.disabled=!files.has(path)||!writable()||files.get(path).perm!=='rw'
      const remove=button('remove',tr('移除副本','Remove copy'),async()=>{
        if(!confirm(tr('只移除此裝置的離線副本？','Remove just this local snapshot?')+'\n'+path))return
        ensure(valid())
        await ds.batchDelete([metaKey(path),dataKey(path)])
        await showCopies()
      })
      const line=row(element('span',path+' · '+format(value.size)+' · '+new Date(value.at).toLocaleString()),readCopy,remove)
      line.dataset.pin=path
      rows.push(line)
    }
    const info=await navigator.storage?.estimate?.().catch(()=>null)
    ensure(valid())
    storage.textContent=tr('副本用量 ','Offline copies ')+format(used)+' · '+
      (info?.quota?tr('整個來源已用 / 配額 ','Origin usage / quota ')+format(info.usage)+' / '+format(info.quota):
        tr('無法估計配額','Quota unknown'))
    copies.replaceChildren(...rows)
    clearPreview()
  }
  async function scan(){
    if(files.size>5000)return tr('超過 5000 檔案，請逐一核對。','Over 5000 files. Verify individual files.')
    await identity()
    const response=await remote('.fs')
    ensure(response.headers.get('X-Space-Path')===folder)
    const list=JSON.parse(new TextDecoder().decode(await boundedBytes(response,2*MiB)))
    ensure(valid()&&Array.isArray(list)&&list.length<=10000)
    const rows=candidates([...files.values()],list)
    for(const {name} of rows)if(!states.has(name))states.set(name,'pending')
    paint()
    return tr('本機檔案缺少伺服器記錄或時間、大小不同，請逐檔核對。筆數 ',
      'Local files absent on server or differing in timestamp or size. Verify separately. Count ')+rows.length
  }
  async function refresh(){
    files.clear()
    states.clear()
    pin.disabled=verify.disabled=scanButton.disabled=true
    queue.replaceChildren()
    copies.replaceChildren()
    clearPreview()
    if(online())await identity()
    const listing=await call('space.listFiles')
    ensure(valid())
    files=new Map(listing.filter(f=>eligible(f.name)).map(f=>[f.name,f]))
    states.clear()
    for(const path of client.psChangedPaths||[])if(files.has(path))states.set(path,'pending')
    for(const [path,state] of client.psOfflineErrors||[])if(files.has(path))states.set(path,state)
    for(const path of files.keys())if(collision(path))states.set(path,'conflict')
    paint()
    await showCopies()
    if(!writable())return tr('唯讀或共用裝置模式，無法新增副本或重試。','Read-only or shared device. Saving copies and retrying disabled.')
  }
  dialog.inert=true
  try{await run(refresh)}finally{dialog.inert=false;close.focus()}
}
