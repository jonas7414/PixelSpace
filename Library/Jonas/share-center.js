// The authenticated active endpoint only lists live links. Snapshot discovery
// needs a list request per path digest. Never send page names or read bodies.
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('')
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const safe=path=>typeof path==='string'&&path.length<=1024&&!/[\\:\x00-\x1f\x7f]/.test(path)&&
  path.split('/').every(p=>p&&p===p.trim()&&!/^(?:[._]|(?:library|ps-recycle|@eadir|config(?:\.md)?)$)/i.test(p))
const key=(slug,id)=>'ps.live.v2.'+slug+'.'+id
const batch=8

// Matching session storage only proves a binding exists for this revision.
// Neither this nor the server revision confirms delivery of the latest edit.
export function linkState(row,slug){
  if(!row.live)return 'snapshot'
  if(!row.path)return 'unknown'
  if(row.legacy)return 'legacy'
  try{
    const v=JSON.parse(sessionStorage.getItem(key(slug,row.id)))
    if(Array.isArray(v)&&v.length===3&&v[0]===row.note&&v[1]===row.revision&&valid(v[2]))return 'bound'
  }catch{/* Missing or unavailable storage. */}
  return 'unbound'
}
function links(data){
  if(!Array.isArray(data?.links)||data.links.length>64||data.links.some(item=>!valid(item?.id))||
     new Set(data.links.map(item=>item.id)).size!==data.links.length)throw Error('invalid')
  return data.links
}

export function shareDirectory(client,alive){
  const space=client.space,base=document.baseURI,slug=location.pathname.split('/')[1]
  const check=()=>{
    if(!alive()||!space||space!==client.space||client.isReadOnlyMode()||
       !['jonas-notes','clay-notes'].includes(slug)||location.pathname.split('/')[1]!==slug||
       base!==document.baseURI||new URL(base).origin!==location.origin||
       new URL(base).pathname.split('/')[1]!==slug)throw Error('access')
  }
  const request=async(action,fields={})=>{
    check()
    const options=action==='health'?{credentials:'omit'}:{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({space:slug,...fields})}
    const response=await fetch('/public/share/'+action,{...options,cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(8000)})
    check()
    if(response.status===401||response.status===403)throw Error('access')
    if(response.status!==200)throw Error(String(response.status))
    if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('invalid')
    const result=await response.json()
    check()
    return result
  }
  const entries=new Map(),names=new Map(),failed=new Set()
  let queue=[],offset=0,oldService=false,partial=false
  async function read(note){
    const list=links(await request('list',{note}))
    const items=list.map(item=>{
      const live=oldService&&item.live===undefined?false:item.live
      const prior=entries.get(item.id)
      if(typeof live!=='boolean'||!Number.isSafeInteger(item.expires)||item.expires<=0||item.expires>8640000000000||
        (prior&&(prior.note!==note||prior.live!==live)))throw Error('invalid')
      return {id:item.id,note,expires:item.expires,live,revision:prior?.revision,...names.get(note)}
    })
    // The server can change between active and list, including a revocation.
    for(const row of entries.values())if(row.note===note)entries.delete(row.id)
    for(const row of items)entries.set(row.id,row)
    failed.delete(note)
  }
  async function more(){
    check()
    const end=Math.min(queue.length,offset+batch)
    while(offset<end){
      const pair=queue.slice(offset,Math.min(end,offset+2))
      await Promise.all(pair.map(async task=>{
        const note=task.note||await digest(task.path)
        if(task.path)names.set(note,{path:task.path,legacy:true})
        try{await read(note)}
        catch(e){check();if(e.message==='access')throw e;failed.add(note)}
      }))
      offset+=pair.length
    }
  }
  async function start(){
    check()
    let active=[]
    try{active=links(await request('active'))}
    catch(e){
      if(!['404','405'].includes(e.message))throw e
      const health=await request('health')
      if(health?.service!=='note-share'||health.version!==1||(health.sync!==false&&health.sync!==undefined))throw e
      oldService=true
    }
    const scopes=new Set()
    for(const {id,note,revision} of active){
      if(!valid(note)||!Number.isSafeInteger(revision)||revision<0)throw Error('invalid')
      entries.set(id,{id,note,revision,live:true})
      scopes.add(note)
    }
    let files=[]
    try{
      const result=await client.clientSystem.localSyscall('space.listFiles',[])
      if(!Array.isArray(result))throw Error('inventory')
      files=result
    }catch{partial=true}
    check()
    const pages=[...new Set(files.filter(f=>typeof f?.name==='string'&&f.name.endsWith('.md'))
      .map(f=>f.name.slice(0,-3)).filter(safe))]
    const current=client.currentName?.()
    pages.sort((a,b)=>Number(b===current)-Number(a===current)||a.localeCompare(b))
    if(client.fullIndexCompleted===false)partial=true
    // Stop hashing for live path matching as soon as all active scopes are
    // known. Remaining snapshot paths are hashed on demand, eight at a time.
    const unmatched=new Set(scopes)
    queue=[...scopes].map(note=>({note}))
    for(let i=0;i<pages.length;i+=32){
      check()
      const group=pages.slice(i,i+32)
      if(!unmatched.size){
        for(const path of group)queue.push({path})
        continue
      }
      const mapped=await Promise.all(group.map(async path=>({
        path,legacy:await digest(path),guarded:await digest('live-v2\0'+path)
      })))
      for(const {path,legacy,guarded} of mapped){
        names.set(legacy,{path,legacy:true})
        if(!unmatched.delete(legacy))queue.push({note:legacy})
        if(unmatched.delete(guarded))names.set(guarded,{path,legacy:false})
      }
    }
    for(const row of entries.values())Object.assign(row,names.get(row.note))
    await more()
  }
  async function lookup(path){
    check()
    if(!safe(path))throw Error('path')
    const basic=await digest(path),guarded=await digest('live-v2\0'+path)
    names.set(basic,{path,legacy:true})
    names.set(guarded,{path,legacy:false})
    await read(basic)
    if(!oldService)await read(guarded)
    return [...entries.values()].filter(row=>row.path===path).length
  }
  async function revoke(row,confirm){
    check()
    if(!row||entries.get(row.id)!==row)throw Error('stale')
    if(!confirm())return false
    const result=await request('revoke',{id:row.id,note:row.note})
    if(!result||typeof result!=='object'||Array.isArray(result)||Object.keys(result).length)throw Error('invalid')
    entries.delete(row.id)
    try{if(row.live)sessionStorage.removeItem(key(slug,row.id))}catch{/* Already revoked. */}
    return true
  }
  return {slug,check,start,more,lookup,revoke,remaining:()=>queue.length-offset,failed:()=>failed.size,
    partial:()=>partial,rows:()=>[...entries.values()].sort((a,b)=>(a.expires??Infinity)-(b.expires??Infinity))}
}

export async function openShares(client,en=false){
  const tr=(zh,english)=>en?english:zh
  const previous=document.getElementById('jsd-shares')
  if(previous){previous.focus();return}
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag)
    if(text)el.textContent=text
    if(cls)el.className=cls
    return el
  }
  const row=(...children)=>{
    const el=node('div',null,'jsd-row')
    el.append(...children)
    return el
  }
  const button=(action,label,fn)=>{
    const b=node('button',label)
    b.type='button';b.dataset.action=action;b.onclick=fn
    return b
  }
  const title=tr('我的分享','My shares')
  const panel=node('dialog',null,'jsd')
  panel.id='jsd-shares'
  panel.setAttribute('aria-label',title)
  const life=new AbortController()
  const close=()=>{life.abort();panel.remove()}
  panel.onclose=close
  document.addEventListener('jwk-stop',close,{signal:life.signal})
  window.addEventListener('pagehide',close,{signal:life.signal})
  window.addEventListener('popstate',close,{signal:life.signal})
  const path=node('input')
  path.name='path';path.maxLength=1024;path.autocomplete='off'
  path.placeholder=tr('原筆記路徑，不含 .md','Original path without .md')
  path.setAttribute('aria-label',path.placeholder)
  const status=node('p'),list=node('section')
  status.setAttribute('role','status')
  let dir,busy=false
  const labels={
    snapshot:tr('快照','Snapshot'),
    unknown:tr('同步 · 原路徑未辨識','Live · Original path unknown'),
    legacy:tr('同步 · 舊版，請撤銷後重建','Live · Legacy, revoke and recreate'),
    bound:tr('同步 · 本分頁已綁定此版本','Live · This tab is linked to this revision'),
    unbound:tr('同步 · 本分頁未綁定此版本','Live · This tab is not linked to this revision')
  }
  const refresh=button('refresh',tr('更新','Refresh'),()=>run('start'))
  const more=button('more',tr('再查 8 筆','Check 8 more'),()=>run('more'))
  const lookup=button('lookup',tr('查詢路徑','Look up path'),()=>run('lookup'))
  const space=client.space,base=document.baseURI,slug=location.pathname.split('/')[1]
  const alive=()=>{
    if(client.space!==space||base!==document.baseURI||slug!==location.pathname.split('/')[1])close()
    return panel.isConnected&&panel.open
  }
  const render=message=>{
    const rows=dir.rows()
    const summary=[message,tr('已找到 '+rows.length+' 個連結','Found '+rows.length+' links')]
    if(dir.remaining())summary.push(tr('部分結果，還有 '+dir.remaining()+' 筆待查','Partial results, '+dir.remaining()+' scopes left'))
    if(dir.partial())summary.push(tr('筆記清單可能不完整','Note inventory may be incomplete'))
    if(dir.failed())summary.push(tr(dir.failed()+' 筆查詢失敗，請更新',dir.failed()+' failed lookups, refresh to retry'))
    status.textContent=summary.filter(Boolean).join(' · ')
    list.replaceChildren()
    for(const item of rows){
      const name=item.path||tr('未知路徑','Unknown path')
      const id=item.id.slice(0,10)
      const expires=item.expires?new Date(item.expires*1000).toLocaleString():''
      const ttl=item.expires-Date.now()/1000
      const time=!expires?tr('到期待查','Expiry unavailable'):
        (ttl<=0?tr('可能已到期，請更新','May have expired, refresh'):
         ttl<=86400?tr('一天內到期','Expires within 24h'):tr('到期','Expires'))+' '+expires
      const article=node('article')
      const revoke=button('revoke',tr('撤銷','Revoke'),()=>run('revoke',item))
      article.append(row(node('strong',name),node('small',id),revoke),
        node('div',labels[linkState(item,dir.slug)]),node('small',time))
      list.append(article)
    }
  }
  async function run(action,item){
    if(busy||!alive())return
    busy=true
    path.disabled=refresh.disabled=lookup.disabled=more.disabled=true
    for(const b of list.querySelectorAll('button'))b.disabled=true
    status.textContent=tr('正在核對分享服務…','Checking sharing service…')
    let message=''
    try{
      if(action==='start'){
        list.replaceChildren()
        dir=shareDirectory(client,alive)
        await dir.start()
      }else if(action==='lookup'){
        const n=await dir.lookup(path.value.trim())
        message=tr('此路徑找到 '+n+' 個連結','Found '+n+' links for this path')
      }else if(action==='more')await dir.more()
      else if(action==='revoke'){
        const ok=await dir.revoke(item,()=>window.confirm([
          item.path||tr('未知路徑','Unknown path'),labels[linkState(item,dir.slug)],item.id.slice(0,10),
          tr('立即撤銷這個連結？已下載的副本無法收回。','Revoke this link now? Downloaded copies cannot be recalled.')
        ].join('\n')))
        if(ok)message=tr('已撤銷','Revoked')
      }
      dir.check()
      render(message)
    }catch(e){
      if(!alive())return
      if(e.message==='path')render(tr('請輸入有效的筆記路徑','Enter a valid note path'))
      else{
        list.replaceChildren()
        dir=null
        status.textContent=e.message==='access'?tr('請確認目前工作區、登入和寫入權限。','Check the current space, sign-in and write access.'):
          action==='revoke'?tr('無法確認撤銷，請更新清單。','Revocation unconfirmed. Refresh the list.'):
          tr('無法核對分享清單，請檢查連線後更新。','Could not verify shares. Check the connection and refresh.')
      }
    }finally{
      busy=refresh.disabled=false
      path.disabled=lookup.disabled=!dir
      more.hidden=more.disabled=!dir?.remaining()
    }
  }
  panel.onkeydown=e=>{
    e.stopPropagation()
    if(e.isComposing)return
    if(e.key==='Escape'){e.preventDefault();panel.close()}
    if(e.key==='Enter'&&e.target===path){e.preventDefault();lookup.click()}
  }
  panel.append(row(node('strong',title),refresh,button('close',tr('關閉','Close'),()=>panel.close())),
    node('small',tr('只列本工作區中你建立的分享。快照按現有筆記分批查詢，搬移或刪除後請查原路徑。綁定狀態無法證明最新內容已送達。',
      'Only shares you created in this space. Snapshots are checked in batches. Look up the original path after a move or deletion. A binding does not confirm delivery.')),
    row(path,lookup),status,more,list)
  document.body.append(panel)
  panel.showModal()
  await run('start')
}
