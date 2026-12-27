// Each confirmation changes one output. Original captures and pictures are
// immutable inputs, so retrying Quick inbox still finds the same content.
const boardPath='Library/DashboardData/tasks.json'
const encoder=new TextEncoder()
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),
  n=>n.toString(16).padStart(2,'0')).join('')
const version=async text=>'"sha256:'+await digest(text)+'"'
const check=(ok,reason='changed')=>{if(!ok)throw Error(reason)}
const fold=text=>text.normalize('NFC').toLowerCase()
const decode=data=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data)
const max=1024*1024
export function sourcePath(path){
  return typeof path==='string'&&/^Inbox\/[\p{L}\p{N}][\p{L}\p{N}\p{M} _-]{0,180}\.md$/u.test(path)&&
    !/^Inbox\/(config|settings|system|library|ps-recycle|templates?|databases)\.md$/i.test(path)&&!path.endsWith(' .md')
}
function classify(page,category,input){
  const token=/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,31}$/u
  const group=category.trim().normalize('NFC')
  check(token.test(group)&&!group.endsWith('-'),'label')
  const tags=new Map()
  for(const part of input.split(/[,，]/)){
    const tag=part.trim().normalize('NFC')
    if(!tag)continue
    check(token.test(tag)&&!tag.endsWith('-')&&!/^\d+$/.test(tag),'label')
    if(!tags.has(fold(tag)))tags.set(fold(tag),'#'+tag)
  }
  check(tags.size<=12,'label')
  return '[['+page+']]\n\n#category/'+group+'\n'+[...tags.values()].join(' ')+'\n'
}
function previousCategory(page,text){
  const lines=text.split('\n')
  check(lines.length===5&&lines[2].startsWith('#category/'))
  const tags=lines[3].split(' ').map(t=>t.slice(1)).join(',')
  check(classify(page,lines[2].slice(10),tags)===text)
}
function merged(sources){
  return sources.map(({path,text})=>{
    let length=3
    for(const run of text.matchAll(/\x60+/g))length=Math.max(length,run[0].length+1)
    const fence='\x60'.repeat(length)
    return '## [['+path.slice(0,-3)+']]\n\n'+fence+'text\n'+text+'\n'+fence+'\n'
  }).join('\n')
}
async function contents(res,limit){
  const reader=res.body.getReader(),chunks=[]
  let size=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      size+=value.byteLength
      check(size<=limit)
      chunks.push(value)
    }
    const bytes=new Uint8Array(size)
    let i=0
    for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length}
    return decode(bytes)
  }finally{await reader.cancel().catch(()=>{})}
}

export function organizer(client,parseBoard,shareGuard,alive,now=()=>performance.now()){
  const space=client.space,cfg=client.bootConfig,owner=cfg.shareOwnerId,folder=cfg.spaceFolderPath
  const base=document.baseURI,root=new URL(base),site=root.pathname,home=client.currentPath()
  let pending=null
  const guard=()=>{
    check(alive()&&space&&client.space===space&&cfg===client.bootConfig&&client.currentPath()===home&&
      base===document.baseURI&&root.origin===location.origin&&/^\/(jonas-notes|clay-notes)\/$/.test(site)&&
      location.pathname.startsWith(site)&&owner===cfg.shareOwnerId&&/^[a-f0-9]{64}$/.test(owner)&&
      folder&&folder===cfg.spaceFolderPath&&!cfg.ephemeralStorage&&!cfg.readOnly&&!client.isReadOnlyMode()&&
      globalThis.navigator?.onLine!==false,'access')
  }
  guard()
  const fileUrl=path=>'.fs/'+path.split('/').map(encodeURIComponent).join('/')
  async function request(path,opts={}){
    guard()
    const res=await fetch(site+path,{...opts,cache:'no-store',credentials:'same-origin',redirect:'error',
      signal:AbortSignal.timeout(12000),headers:{Accept:'application/octet-stream, text/event-stream;q=0',
        'X-Sync-Mode':'true',...opts.headers}})
    guard()
    check(res.status!==401&&res.status!==403,'access')
    return res
  }
  async function identity(){
    const res=await request('.config')
    check(res.status===200)
    const current=JSON.parse(await contents(res,262144))
    guard()
    check(current.shareOwnerId===owner&&current.spaceFolderPath===folder&&current.readOnly===false&&
      !current.ephemeralStorage,'access')
  }
  async function localFiles(){
    guard()
    const files=await client.clientSystem.localSyscall('space.listFiles',[])
    guard()
    return new Map(files.map(f=>[f.name,f]))
  }
  async function read(path,optional=false){
    const res=await request(fileUrl(path))
    if(optional&&res.status===404)return null
    check(res.status===200&&res.headers.get('X-Permission')==='rw'&&res.headers.has('X-Content-Type')&&
      res.headers.get('Content-Type')==='application/octet-stream')
    const text=await contents(res,sourcePath(path)?128*1024:max)
    const etag=await version(text)
    guard()
    check(res.headers.get('X-SilverBullet-Revision')===etag)
    return {path,text,etag}
  }
  async function verified(path,files,optional=false){
    check(path!==client.currentPath()&&!client.ui?.viewState?.unsavedChanges)
    const origin=await read(path,optional)
    if(!origin){
      check(!files.has(path)&&!client.clientSystem.allKnownFiles?.has(path))
      return null
    }
    check(files.get(path)?.perm==='rw')
    const {meta,data}=await client.clientSystem.localSyscall('space.readFileWithMeta',[path])
    guard()
    check(meta?.name===path&&meta.perm==='rw'&&data instanceof Uint8Array&&data.length<=max&&decode(data)===origin.text)
    return origin
  }
  function board(record){
    const data=record?parseBoard(record.text):{format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[]}]}
    check(data&&data.projects.length)
    return data
  }
  async function catalog(){
    await identity()
    const files=await localFiles()
    const paths=[...files.values()].filter(f=>sourcePath(f.name)&&f.perm==='rw'&&f.name!==home).map(f=>f.name).sort()
    return {paths,projects:board(await read(boardPath,true)).projects.map(g=>g.name)}
  }
  async function preview({mode,paths,category,tags,title,project}){
    pending=null
    check(Array.isArray(paths)&&paths.every(sourcePath)&&paths.length<=8&&
      new Set(paths.map(fold)).size===paths.length&&(mode==='merge'?paths.length>=2:paths.length===1))
    await identity()
    const files=await localFiles(),sources=[]
    for(const name of paths.slice().sort()){
      const source=await verified(name,files)
      check(!/space-(?:script|style|lua)|\$\{|<\s*\/?\s*(?:script|iframe|object|embed|style|svg)\b|^<{7}(?:\s|$)|\x00/im.test(source.text))
      sources.push(source)
    }
    const key=await digest(JSON.stringify(sources.map(s=>s.path)))
    const page=paths[0].slice(0,-3)
    let path,text,prior,summary
    if(mode==='task'){
      path=boardPath
      prior=await verified(path,files,true)
      const data=board(prior),group=data.projects.find(g=>g.name===project)
      const label=title.trim()
      check(group&&label&&label.length<=120&&!/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/.test(label),'label')
      check(!data.projects.some(g=>g.tasks.some(t=>t.inboxSource===key||t.note===page))&&
        !group.tasks.some(t=>fold(t.label.trim())===fold(label)),'duplicate')
      group.tasks.push({label,note:page,done:false,inboxSource:key})
      text=JSON.stringify(data,null,2)
      check(parseBoard(text))
      summary=project+' · '+label+'\n[['+page+']]'
    }else{
      check(mode==='classify'||mode==='merge')
      path='Organized/'+(mode==='merge'?'Merge-':'Item-')+key.slice(0,32)+'.md'
      prior=await verified(path,files,true)
      if(mode==='classify'){
        if(prior)previousCategory(page,prior.text)
        text=classify(page,category,tags)
      }else{
        text=merged(sources)
        check(!prior||prior.text===text)
      }
      summary=(prior&&prior.text!==text?prior.text+'\n↓\n':'')+text
    }
    check(encoder.encode(text).length<=max)
    guard()
    const plan=Object.freeze({path,text,summary})
    pending={plan,sources,prior,until:now()+120000}
    return plan
  }
  async function apply(plan){
    const state=pending
    pending=null
    check(state&&state.plan===plan)
    const {sources,prior,until}=state
    const {path,text}=plan
    const fresh=()=>{guard();check(now()<=until&&!client.ui?.viewState?.unsavedChanges)}
    const save=async()=>{
      fresh()
      await identity()
      if(path!==boardPath)check(await shareGuard([path])===true,'shared')
      const files=await localFiles()
      for(const source of sources)check((await verified(source.path,files)).etag===source.etag)
      const current=await verified(path,files,true)
      fresh()
      if(current?.text===text)return 'existing'
      check(current?.etag===prior?.etag)
      const condition=prior?{'If-Match':prior.etag}:{'If-None-Match':'*'}
      const expected=await version(text)
      await identity()
      fresh()
      // A timeout may mean the server already accepted the operation. Never
      // replay a write automatically. Confirm exact bytes via a separate read.
      let result
      try{
        result=await request(fileUrl(path),{method:'PUT',body:text,headers:{...condition,
          'Content-Type':path===boardPath?'application/json':'text/markdown'}})
      }catch(error){if(error.message==='access')throw error}
      if(result?.status===200)check(result.headers.get('ETag')===expected)
      else check(!result||result.status===412)
      await identity()
      check((await read(path)).text===text)
      return result?.status===200?'written':'verified'
    }
    const lock=path===boardPath?'tasks:'+base:'organize:'+base+path
    return globalThis.navigator?.locks? navigator.locks.request(lock,save):save()
  }
  return {preview,apply,catalog,guard}
}

export async function openOrganizer(client,en,checkSharePaths,parseBoard){
  if(document.getElementById('jsd-organizer'))return
  const tr=(zh,english)=>en?english:zh
  const el=(tag,text,cls)=>{
    const n=document.createElement(tag)
    if(text)n.textContent=text
    if(cls)n.className=cls
    return n
  }
  const row=(...children)=>{
    const n=el('div',null,'jsd-row')
    n.append(...children)
    return n
  }
  const button=(action,label,fn)=>{
    const b=el('button',label)
    b.type='button';b.dataset.action=action;b.onclick=fn
    return b
  }
  const field=(name,label,tag='input')=>{
    const input=el(tag)
    input.name=name;input.setAttribute('aria-label',label)
    if(tag==='input'){input.placeholder=label;input.autocomplete='off'}
    input.style.maxWidth='100%'
    return input
  }
  const dialog=el('dialog',null,'jsd jwk-files')
  dialog.id='jsd-organizer'
  const heading=tr('整理收件匣','Organize inbox')
  dialog.setAttribute('aria-label',heading)
  const status=el('p'),body=el('section'),result=el('pre'),list=el('div',null,'jsd-list')
  status.setAttribute('role','status')
  result.dataset.preview=''
  result.style.maxHeight='30dvh';result.style.overflow='auto'
  const category=field('category',tr('分類','Category')),tags=field('tags',tr('標籤，以逗號分隔','Comma-separated tags'))
  const title=field('title',tr('待辦內容','Task description')),project=field('project',tr('首頁專案','Dashboard project'),'select')
  const mode=field('mode',tr('操作','Action'),'select'),search=field('search',tr('搜尋收件筆記','Find inbox notes'))
  for(const [value,label] of [['classify',tr('分類與標籤','Category and tags')],['merge',tr('合併為新筆記','Merge as a new note')],
    ['task',tr('轉為首頁待辦','Create a dashboard task')]])mode.add(new Option(label,value))
  category.maxLength=64;tags.maxLength=800;title.maxLength=120
  const options=el('div')
  let api,plan,busy=false
  const chosen=new Set(),life=new AbortController()
  const alive=()=>dialog.open&&dialog.isConnected
  function close(){
    life.abort()
    plan=null
    dialog.replaceChildren()
    dialog.remove()
  }
  function clear(){
    plan=null
    result.textContent=''
    result.hidden=apply.hidden=true
    status.textContent=''
  }
  function update(){
    clear()
    options.replaceChildren()
    if(mode.value==='task')options.append(row(project,title))
    else if(mode.value==='classify')options.append(row(category,tags))
    const n=chosen.size
    status.textContent=tr('已選 '+n+' 篇','Selected '+n)
  }
  async function run(fn,writing=false){
    if(busy||!alive())return
    busy=body.inert=apply.disabled=true
    cancel.disabled=writing
    status.textContent=tr('核對中…','Checking…')
    try{await fn()}
    catch(error){
      if(!alive())return
      clear()
      const messages={
        duplicate:tr('已有相關待辦，未重複新增。','Related task already exists. No duplicate added.'),
        label:tr('請確認分類、標籤或待辦內容。','Check category, tags or task description.'),
        shared:tr('目標有同步分享，請先核對連結。','Review live sharing on the target first.'),
        access:tr('請確認工作區、登入與寫入權限。','Check the space, sign-in and write access.')
      }
      if(error.message==='access')body.replaceChildren()
      status.textContent=messages[error.message]||tr('操作未確認。請核對原文、目標、同步與權限，再重新預覽。',
        'Unconfirmed. Check source, destination, sync and permissions, then preview again.')
    }finally{busy=body.inert=apply.disabled=cancel.disabled=false}
  }
  const preview=button('preview',tr('預覽','Preview'),()=>run(async()=>{
    clear()
    status.textContent=tr('核對中…','Checking…')
    const paths=[...chosen]
    if(mode.value==='merge'?paths.length<2||paths.length>8:paths.length!==1){
      status.textContent=tr('合併請選 2–8 篇，其他操作請選 1 篇。','Select 2–8 for merging, one for other actions.')
      return
    }
    plan=await api.preview({mode:mode.value,paths,category:category.value,tags:tags.value,title:title.value,project:project.value})
    result.textContent=paths.join('\n')+'\n→ '+plan.path+'\n\n'+plan.summary
    status.textContent=tr('請核對內容，兩分鐘內確認。','Review and confirm within two minutes.')
    result.hidden=apply.hidden=false
  }))
  const apply=button('apply',tr('確認寫入','Confirm write'),()=>run(async()=>{
    const dest=plan.path
    const outcome=await api.apply(plan)
    clear()
    status.textContent=(outcome==='existing'?tr('已存在，未重複寫入。','Already exists. Unchanged.'):
      tr('伺服器已核對，請等待本機同步。','Verified on server. Allow time for local sync.'))+' '+dest
  },true))
  clear()
  body.append(row(mode,search),list,options,row(preview))
  apply.style.maxWidth='100%'
  const cancel=button('close',tr('關閉','Close'),()=>dialog.close())
  dialog.append(row(el('strong',heading),cancel),el('small',tr(
    '分類建立含標籤的索引筆記。合併保留 2–8 篇的文字與來源連結。原件與圖片保留。',
    'Categories create a tagged index note. Merge 2–8 notes as text with source links. Originals and images stay in place.')),
    body,status,result,apply)
  dialog.onclose=close
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.oncancel=e=>{if(cancel.disabled)e.preventDefault()}
  body.oninput=clear
  mode.onchange=update
  document.addEventListener('jwk-stop',close,{signal:life.signal})
  for(const event of ['popstate','pagehide'])window.addEventListener(event,close,{signal:life.signal})
  document.body.append(dialog)
  dialog.showModal()
  await run(async()=>{
    api=organizer(client,parseBoard,checkSharePaths,alive)
    const pack=new URL(document.baseURI).pathname==='/clay-notes/'?'CorgiSpace':'KnowledgeBase'
    const theme=document.documentElement.getAttribute('data-sb-theme')||''
    check(theme.includes('/'+pack+'/')&&typeof parseBoard==='function'&&typeof checkSharePaths==='function','access')
    api.guard()
    const {paths,projects}=await api.catalog()
    api.guard()
    for(const name of projects)project.add(new Option(name,name))
    const draw=()=>{
      list.replaceChildren()
      const filter=fold(search.value.trim())
      const matches=paths.filter(path=>fold(path).includes(filter))
      let i=0
      const append=()=>{
        const end=Math.min(i+40,matches.length)
        for(;i<end;i++){
          const name=matches[i],input=el('input'),label=el('label')
          input.type='checkbox';input.dataset.path=name;input.checked=chosen.has(name)
          input.onchange=()=>{if(input.checked)chosen.add(name);else chosen.delete(name);update()}
          label.append(input,' '+name.slice(6,-3))
          list.append(label)
        }
        if(i<matches.length)list.append(button('more',tr('顯示更多','More'),e=>{e.currentTarget.remove();append()}))
      }
      append()
    }
    search.oninput=draw
    draw()
    update()
    if(!paths.length)status.textContent=tr('沒有可整理的收件筆記。','No eligible inbox notes.')
  })
}
