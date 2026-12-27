// Curate only explicit selections. Conditional writes go to the origin.
const must=ok=>{if(!ok)throw Error('changed')}
const encode=s=>new TextEncoder().encode(s)
const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encode(s))),n=>n.toString(16).padStart(2,'0')).join('')
const revision=async s=>'"sha256:'+await digest(s)+'"'
export const ordinary=path=>typeof path==='string'&&path.length<=700&&path.endsWith('.md')&&!/\.[a-z0-9]+\.md$/i.test(path)&&
  !/[#@%\[\]{}<>\\:*?"|^$`\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path)&&
  path.slice(0,-3).split('/').every(s=>s&&s===s.trim()&&!/^[_.]|\.$|^(library|config|settings|index|home|templates?|模板|system|inbox|organized|ps-recycle|databases|workspacetransfers|merged)$/i.test(s))
const validTag=name=>typeof name==='string'&&name.length<=80&&
  /^[\p{L}\p{N}][\p{L}\p{N}_-]*(?:\/[\p{L}\p{N}][\p{L}\p{N}_-]*)*$/u.test(name)&&
  !/^(?:meta|system)(?:\/|$)|^\d+$|-(?:\/|$)/i.test(name)
export function tags(text,tree){
  // Core drops CR before parsing. Keep source offsets and original line endings.
  const found=[],todo=[tree]
  let map
  if(text.includes('\r')){
    map=[]
    for(let i=0;i<text.length;i++)if(text[i]!=='\r')map.push(i)
  }
  while(todo.length){
    const n=todo.pop()
    if(n.type==='Hashtag'){
      const from=map?map[n.from]:n.from,to=map?map[n.to-1]+1:n.to
      const raw=text.slice(from,to)
      must(!raw.includes('\r'))
      if(raw.startsWith('#')&&validTag(raw.slice(1)))found.push({name:raw.slice(1),from,to})
    }else if(!/Code|FrontMatter|Link|Comment|Directive|HTML|Expression|Image|Wiki|Template|URL/i.test(n.type||'')){
      for(const c of n.children||[])todo.push(c)
    }
  }
  return found.sort((a,b)=>a.from-b.from)
}
export function rename(text,spans,from,to){
  must(validTag(from)&&validTag(to)&&from!==to)
  let start=0,result=''
  for(const span of spans){
    if(span.name!==from)continue
    must(span.from>=start&&text.slice(span.from,span.to)==='#'+from)
    result+=text.slice(start,span.from)+'#'+to
    start=span.to
  }
  return result+text.slice(start)
}
export function combine(list){
  must(list.length>=2&&list.length<=8)
  return list.map(({path,text})=>{
    must(ordinary(path))
    let n=3
    for(const m of text.replaceAll('\r','').matchAll(/\x60+/g))n=Math.max(n,m[0].length+1)
    const fence='\x60'.repeat(n)
    return '## [['+path.slice(0,-3)+']]\n\n'+fence+'text\n'+text+'\n'+fence+'\n'
  }).join('\n')
}
export async function writeVersion(send,read,prior,expected,text){
  const condition=prior?{'If-Match':prior}:{'If-None-Match':'*'}
  const response=await send({method:'PUT',headers:{...condition,'Content-Type':'text/markdown'},body:text})
  must(response.status===200&&response.headers.get('ETag')===expected)
  const verified=await read()
  must(verified.text===text)
  return verified
}
async function capped(response,limit){
  // Bound actual bytes without allocating the full file limit on every
  // identity, directory and paragraph read. Flush to reject truncated UTF-8.
  const reader=response.body.getReader()
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
  let size=0,text=''
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)return text+decoder.decode()
      size+=value.byteLength
      must(size<=limit)
      text+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
}
export function noteAccess(client,alive,shareGuard){
  const space=client.space,cfg=client.bootConfig,home=client.getIndexRef().path,current=client.currentPath()
  const owner=cfg.shareOwnerId,folder=cfg.spaceFolderPath,base=document.baseURI,root=new URL(base)
  function guard(){
    must(alive()&&client.space===space&&client.bootConfig===cfg&&owner===cfg.shareOwnerId&&
      /^[a-f0-9]{64}$/.test(owner)&&folder&&cfg.spaceFolderPath===folder&&current===client.currentPath()&&
      !cfg.readOnly&&!cfg.ephemeralStorage&&!client.isReadOnlyMode()&&navigator.onLine&&
      location.origin===root.origin&&document.baseURI===base&&/^\/(jonas-notes|clay-notes)\/$/.test(root.pathname)&&
      location.pathname.startsWith(root.pathname)&&!client.unsavedChanges&&!client.ui?.viewState?.unsavedChanges)
  }
  async function request(url,opts={}){
    guard()
    const r=await fetch(new URL(url,base),{...opts,credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(15000),headers:{'X-Sync-Mode':'true',Accept:'application/octet-stream, text/event-stream;q=0',...opts.headers}})
    guard()
    must(![401,403].includes(r.status))
    return r
  }
  async function identity(){
    const r=await request('.config')
    must(r.ok)
    const now=JSON.parse(await capped(r,262144))
    guard()
    must(now.shareOwnerId===owner&&now.spaceFolderPath===folder&&now.readOnly===false&&!now.ephemeralStorage)
  }
  const call=(k,...args)=>client.clientSystem.localSyscall(k,args)
  function hidden(){
    const pages=client.ui?.viewState?.allPages
    must(client.fullIndexCompleted&&client.pageListSource==='index'&&Array.isArray(pages))
    return new Set([home,client.getIndexRef().path,...pages.filter(p=>p.pageDecoration?.hide).map(p=>p.name)])
  }
  function allowed(p,skip=hidden()){
    return ordinary(p)&&p!==current&&!skip.has(p)&&!skip.has(p.slice(0,-3))&&!client.psOfflineErrors?.has(p)
  }
  const url=p=>'.fs/'+p.split('/').map(encodeURIComponent).join('/')
  async function origin(path){
    const r=await request(url(path))
    must(r.ok&&r.headers.get('X-Permission')==='rw'&&r.headers.has('X-Content-Type')&&r.headers.get('Content-Type')==='application/octet-stream')
    const text=await capped(r,1048576),etag=await revision(text)
    guard()
    must(r.headers.get('X-SilverBullet-Revision')===etag)
    return {path,text,etag,lastModified:Number(r.headers.get('X-Last-Modified'))}
  }
  async function list(){
    await identity()
    const response=await request('.fs')
    must(response.ok&&response.headers.get('X-Space-Path')===folder)
    const rows=JSON.parse(await capped(response,8*1024*1024))
    await identity()
    const skip=hidden()
    return rows.filter(r=>allowed(r.name,skip)&&r.perm==='rw'&&r.size<=131072).map(r=>r.name).sort()
  }
  async function read(path){
    must(allowed(path))
    const row=await origin(path)
    must(encode(row.text).length<=131072)
    const {data,meta}=await call('space.readFileWithMeta',path)
    guard()
    must(allowed(path))
    must(!/^<{7}(?:\s|$)/m.test(row.text))
    must(meta?.name===path&&meta.perm==='rw'&&data instanceof Uint8Array)
    must(decode(data)===row.text)
    return row
  }
  async function write(path,prior,text,inputs=[],until=Infinity){
    must(encode(text).length<=1048576&&path!==current&&path!==home)
    if(prior)must(allowed(path)&&prior.path===path)
    else must(/^Merged\/[a-f0-9]{32}\.md$/.test(path)&&inputs.length>=2)
    await identity()
    must(await shareGuard([path])===true)
    for(const s of inputs)must((await read(s.path)).etag===s.etag)
    if(prior)must((await read(path)).etag===prior.etag)
    else{
      const rows=await call('space.listFiles')
      must(!rows.some(f=>f.name.toLowerCase()===path.toLowerCase())&&!client.clientSystem.allKnownFiles?.has(path))
    }
    const expected=await revision(text)
    await identity()
    must(Date.now()<until&&!client.editorView?.composing&&(prior?allowed(path):inputs.every(s=>allowed(s.path))))
    const verified=await writeVersion(opts=>request(url(path),opts),async()=>{await identity();return origin(path)},prior?.etag,expected,text)
    // A direct, conditional PUT is acknowledged by the origin. Ask the native
    // worker to refresh this file too. A worker acknowledgement is not a
    // content check, so undo still compares both copies against this revision.
    try{
      guard()
      if(await call('sync.isEnabled')===true&&await call('sync.hasInitialSyncCompleted')===true){
        guard()
        await call('sync.performFileSync',path)
      }
    }catch{ /* The verified write still belongs in the undo history. */ }
    return verified
  }
  return {guard,identity,list,read,write}
}
const el=(tag,text,cls)=>{
  const n=document.createElement(tag)
  if(text!=null)n.textContent=text
  if(cls)n.className=cls
  return n
}
export async function openCurate(client,en,shareGuard){
  if(document.querySelector('#jsd-curate'))return
  const t=(a,b)=>en?b:a
  const dialog=el('dialog',null,'jsd jwk-files')
  dialog.id='jsd-curate'
  const title=t('標籤與合併','Tags & merge')
  dialog.setAttribute('aria-label',title)
  const api=noteAccess(client,()=>dialog.open,shareGuard)
  const status=el('p'),controls=el('div'),preview=el('section'),list=el('div',null,'jsd-list')
  status.setAttribute('role','status')
  preview.dataset.preview=''
  let paths=[],audit=[],selected=new Set(),history=[],busy=false
  const reset=()=>{preview.replaceChildren();status.textContent=''}
  function field(name,label){
    const f=el('input')
    f.name=name;f.placeholder=label;f.setAttribute('aria-label',label)
    f.oninput=reset
    return f
  }
  const filter=field('filter',t('篩選筆記','Filter notes'))
  const from=field('from',t('原標籤（不含 #）','Source without #'))
  const to=field('to',t('新標籤（不含 #）','Target without #'))
  const counter=el('small')
  const row=(...nodes)=>{
    const r=el('div',null,'jsd-row')
    r.append(...nodes)
    return r
  }
  function button(action,label,fn){
    const b=el('button',label)
    b.dataset.action=action;b.type='button'
    b.onclick=()=>run(fn)
    return b
  }
  const cancel=el('button',t('關閉','Close'))
  cancel.onclick=()=>dialog.close()
  const undo=button('undo',t('復原上筆替換','Undo last replacement'),async()=>{
    const r=history.at(-1)
    must(r)
    if(!confirm(t('還原這篇的完整替換前版本？','Restore this note to its version before replacement?')+'\n'+r.before.path))return
    cancel.disabled=true
    await api.write(r.before.path,r.after,r.before.text)
    history.pop()
    reset()
    status.textContent=t('已還原 ','Restored ')+r.before.path
  })
  async function run(fn){
    if(busy||!dialog.open)return
    busy=true;controls.inert=preview.inert=undo.disabled=true
    dialog.setAttribute('aria-busy','true')
    try{api.guard();await fn()}
    catch{
      preview.replaceChildren()
      status.textContent=t('未確認完成。請核對權限、版本、分享與已寫入項目，等同步完成再重新預覽。','Unconfirmed. Check access, versions, shares and completed writes. Sync before previewing again.')
      try{api.guard();await api.identity()}catch{dialog.close()}
    }finally{
      busy=controls.inert=preview.inert=cancel.disabled=false
      dialog.removeAttribute('aria-busy')
      undo.disabled=!history.length
    }
  }
  function render(){
    reset()
    const subset=paths.filter(p=>p.toLowerCase().includes(filter.value.toLowerCase()))
    const count=()=>{counter.textContent=selected.size+t(' 篇已選（含已篩掉項目） · 符合 ',' selected including hidden · matches ')+subset.length}
    count();list.replaceChildren()
    let i=0
    function append(){
      const end=Math.min(subset.length,i+40)
      while(i<end){
        const path=subset[i++],f=el('input'),label=el('label')
        f.type='checkbox';f.dataset.path=path;f.checked=selected.has(path)
        f.onchange=()=>{
          reset()
          if(!f.checked)selected.delete(path)
          else if(selected.size<20)selected.add(path)
          else{f.checked=false;status.textContent=t('最多選 20 篇。','Select up to 20 notes.')}
          count()
        }
        label.append(f,' '+path)
        list.append(row(label))
      }
      if(i<subset.length){
        const more=el('button',t('顯示更多','More'))
        more.onclick=()=>{more.remove();append()}
        list.append(more)
      }
    }
    append()
  }
  async function scan(merge){
    reset()
    if(!selected.size||merge&&(selected.size<2||selected.size>8)){
      status.textContent=merge?t('請選 2 至 8 篇。','Select 2–8 notes.'):t('請先勾選筆記。','Select notes first.')
      return
    }
    const docs=[],counts=new Map()
    const parse=async text=>tags(text,await client.clientSystem.localSyscall('markdown.parseMarkdown',[text]))
    await api.identity()
    for(const path of [...selected].sort()){
      status.textContent=t('核對 ','Checking ')+path
      const source=await api.read(path)
      if(!merge){
        source.spans=await parse(source.text)
        for(const {name} of source.spans)counts.set(name,(counts.get(name)||0)+1)
      }
      docs.push(source)
    }
    await api.identity()
    const until=Date.now()+120000
    status.textContent=''
    if(merge){
      const text=combine(docs)
      must(encode(text).length<=1048576)
      const path='Merged/'+(await digest(JSON.stringify(docs.map(d=>[d.path,d.etag])))).slice(0,32)+'.md'
      preview.append(el('strong',path),el('pre',text),button('create',t('建立合併副本','Create merged copy'),async()=>{
        must(Date.now()<until)
        cancel.disabled=true
        await api.write(path,null,text,docs,until)
        reset()
        status.textContent=t('已核對新副本 ','Verified copy ')+path
      }))
    }else{
      const all=[...counts].sort((a,b)=>b[1]-a[1])
      preview.append(el('strong',t('所選筆記標籤數 ','Distinct tags in selection ')+counts.size))
      const choices=row()
      for(const [name,count] of all.slice(0,100)){
        const b=el('button','#'+name+' · '+count)
        b.onclick=()=>{from.value=name;reset();to.focus()}
        choices.append(b)
      }
      preview.append(choices)
      if(all.length>100)preview.append(el('small',t('僅顯示前 100 個，可手動輸入其他標籤。','Showing top 100. Enter other tags manually.')))
      const a=from.value.trim(),b=to.value.trim()
      if(!a&&!b)return
      if(!counts.has(a)||!validTag(b)||a===b){
        status.textContent=t('請檢查原標籤和新標籤。','Check source and target tags.')
        return
      }
      const changes=[]
      for(const doc of docs){
        const text=rename(doc.text,doc.spans,a,b)
        if(text===doc.text)continue
        must(encode(text).length<=131072)
        const again=await parse(text)
        must(again.length===doc.spans.length&&again.every((v,i)=>v.name===(doc.spans[i].name===a?b:doc.spans[i].name)))
        const f=el('input'),label=el('label')
        f.type='checkbox';f.checked=true
        label.append(f,' '+doc.path)
        const diff=el('pre')
        const lines=doc.text.split('\n'),next=text.split('\n')
        diff.textContent=lines.flatMap((line,i)=>line===next[i]?[]:['− '+line,'+ '+next[i]]).join('\n')
        preview.append(row(label),diff)
        changes.push({doc,text,f})
      }
      await api.identity()
      preview.append(button('apply',t('套用勾選的替換','Apply selected replacements'),async()=>{
        const todo=changes.filter(c=>c.f.checked)
        if(!todo.length||!confirm(t('逐篇替換標籤？遇到衝突即停止，已完成項目會保留。','Replace tags one note at a time? A conflict stops further changes.')+'\n'+todo.map(c=>c.doc.path).join('\n')))return
        cancel.disabled=true
        for(const {doc,text} of todo){
          must(Date.now()<until)
          const after=await api.write(doc.path,doc,text,[],until)
          history.push({before:doc,after})
          if(history.length>20)history.shift()
          audit.push(doc.path)
          log.textContent=t('已核對寫入 ','Verified writes ')+audit.join(' · ')
        }
        reset();status.textContent=t('替換完成，復原前請等同步完成。','Done. Wait for sync before undoing.')
      }))
    }
    preview.scrollIntoView({block:'nearest'})
  }
  filter.oninput=render
  const log=el('p')
  controls.append(row(filter,counter,button('clear',t('清除選取','Clear selection'),()=>{selected.clear();render()})),list,
    row(from,to),row(button('scan',t('統計與預覽替換','Count & preview replacements'),()=>scan(false)),
    button('merge',t('預覽合併','Preview merge'),()=>scan(true))))
  dialog.append(row(el('strong',title),cancel),el('p',t('勾選最多 20 篇，每篇上限 128 KiB，略過目前頁面。只處理正文標籤。合併為新頁，保留原文。','Select up to 20 notes of 128 KiB each, excluding the current note. Body tags only. Merging creates a separate copy.')),
    controls,status,preview,log,undo)
  dialog.oncancel=e=>{if(cancel.disabled)e.preventDefault()}
  dialog.onkeydown=e=>e.stopPropagation()
  const life=new AbortController()
  dialog.onclose=()=>{life.abort();history=[];audit=[];dialog.remove()}
  document.addEventListener('jwk-stop',()=>dialog.close(),{signal:life.signal})
  window.addEventListener('pagehide',()=>dialog.close(),{signal:life.signal})
  document.body.append(dialog);dialog.showModal()
  await run(async()=>{paths=await api.list();render()})
}
