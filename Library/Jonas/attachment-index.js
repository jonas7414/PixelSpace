// Selected OCR files stay in this tab. Never persist a handle or send OCR text.
const sessions=new WeakMap()
const limit=8*1024*1024
const valid=v=>{if(!v)throw Error('Invalid or unavailable index')}
const owner=c=>c.bootConfig?.shareOwnerId
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  byte=>byte.toString(16).padStart(2,'0')).join('')
const plain=s=>typeof s==='string'&&s.length<=1048576&&!/[\x00\x01-\x08\x0b\x0e-\x1f]|space-(?:lua|script|style)|\$\{|api[_ -]?key|bearer\s+\S+|(?:password|secret|access_token|authorization)\s*[:=]|-----BEGIN .*PRIVATE KEY/i.test(s)
function eligible(path){
  return typeof path==='string'&&path.length<=900&&/\.(pdf|png|jpe?g)$/i.test(path)&&
    path.split('/').every(p=>p&&p===p.trim()&&!/^[._]|[. ]$|[\\:*?"<>|[\]#@^$%{}\x00-\x1f\x7f]/.test(p)&&
      !/^(?:library|config|settings|system|home|index|databases|ps-recycle|templates?|模板|@eadir)$/i.test(p.replace(/\.[^.]+$/,'')))
}
function parse(text,scope){
  const data=JSON.parse(text)
  valid(data?.format==='ocr/1'&&data.scope===scope&&Array.isArray(data.files)&&data.files.length<=100)
  const entries=new Map()
  for(const item of data.files){
    valid(eligible(item?.path)&&!entries.has(item.path)&&typeof item.sha256==='string'&&/^[0-9a-f]{64}$/.test(item.sha256))
    const pages=item.pages??[{page:1,text:item.text}]
    valid(Array.isArray(pages)&&pages.length<=1000)
    let last=0
    for(const p of pages){
      valid(Number.isSafeInteger(p?.page)&&p.page>last&&p.page<=99999&&typeof p.text==='string')
      last=p.page
    }
    entries.set(item.path,{sha:item.sha256,pages:pages.filter(p=>plain(p.text)&&p.text.trim())
      .map(({page,text})=>Object.freeze({page,text}))})
  }
  return entries
}
// The legacy dialog's one-shot file selection never replaces a linked index.
export async function snapshot(client,file){
  const base=document.baseURI,space=client.space,id=owner(client)
  const same=c=>c===client&&space===client.space&&id===owner(c)&&base===document.baseURI
  valid(Number.isSafeInteger(file.size)&&file.size>0&&file.size<=limit)
  const text=await file.text()
  valid(same(client)&&new TextEncoder().encode(text).length<=limit)
  const entries=parse(text,new URL(base).pathname)
  return {
    refresh:same,
    hasEntry:(c,path)=>same(c)&&!!entries.get(path)?.pages.length,
    async pagesFor(c,path,bytes){
      const entry=entries.get(path)
      if(!entry||!same(c)||await digest(bytes)!==entry.sha||!same(c))return []
      return entry.pages.slice()
    }
  }
}
function current(c,s){
  return s&&sessions.get(c)===s&&c.space===s.space&&document.baseURI===s.base&&owner(c)===s.owner
}
const notify=()=>document.dispatchEvent(new Event('jwk-index-changed'))
export function disconnect(client){
  const session=sessions.get(client)
  if(!session)return
  sessions.delete(client)
  session.lifetime.abort()
  session.entries=null
  session.source=null
  notify()
}
async function load(client,s){
  if(!current(client,s))return false
  const file=s.source
  let selected=file
  if(file.getFile){
    if(file.queryPermission)valid(await file.queryPermission({mode:'read'})==='granted')
    selected=await file.getFile()
  }
  valid(current(client,s)&&Number.isSafeInteger(selected.size)&&selected.size>0&&selected.size<=limit)
  const text=await selected.text()
  valid(current(client,s)&&text.length<=limit)
  const bytes=new TextEncoder().encode(text)
  valid(bytes.length<=limit)
  const hash=await digest(bytes)
  if(!current(client,s))return false
  if(s.hash!==hash){
    const entries=parse(text,new URL(s.base).pathname)
    s.entries=entries
    s.hash=hash
    notify()
  }
  return true
}
export async function connect(client,source){
  disconnect(client)
  const s={base:document.baseURI,space:client.space,owner:owner(client),source,lifetime:new AbortController()}
  sessions.set(client,s)
  const stop=()=>{if(sessions.get(client)===s)disconnect(client)}
  document.addEventListener('jwk-stop',stop,{signal:s.lifetime.signal})
  globalThis.window?.addEventListener('pagehide',stop,{signal:s.lifetime.signal})
  try{
    s.loading=load(client,s)
    const ok=await s.loading
    valid(ok&&current(client,s))
    return s.entries.size
  }catch(error){stop();throw error}
  finally{s.loading=null}
}
export async function refresh(client){
  const s=sessions.get(client)
  if(!s)return false
  if(!current(client,s)){disconnect(client);return false}
  if(s.loading)return s.loading.catch(()=>false)
  if(!s.source.getFile)return true
  s.loading=load(client,s).catch(()=>{
    if(sessions.get(client)===s)disconnect(client)
    return false
  }).finally(()=>s.loading=null)
  return s.loading
}
export function hasEntry(client,path){
  const s=sessions.get(client)
  return !!(current(client,s)&&!s.loading&&s.entries?.get(path)?.pages.length)
}
// Callers must first obtain the current bytes from a readable document in this Space.
export async function pagesFor(client,path,bytes){
  const s=sessions.get(client)
  if(!current(client,s)||s.loading||!(bytes instanceof Uint8Array)||bytes.length>limit)return []
  const entry=s.entries?.get(path)
  if(!entry||await digest(bytes)!==entry.sha||!current(client,s)||s.loading||s.entries.get(path)!==entry)return []
  return entry.pages.slice()
}
export function controls(client,en,onChange){
  const tr=(zh,eng)=>en?eng:zh
  const box=document.createElement('div')
  box.className='jwa-controls'
  box.style.cssText='display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:.93em'
  const button=(text,fn)=>{
    const b=document.createElement('button')
    b.type='button';b.textContent=text;b.onclick=fn
    box.append(b)
    return b
  }
  const file=document.createElement('input')
  file.type='file';file.accept='.json';file.hidden=true
  file.setAttribute('aria-label',tr('選取本機索引','Choose local index'))
  const info=document.createElement('small')
  const status=()=>{
    const s=sessions.get(client)
    const connected=current(client,s)&&s.entries
    info.textContent=connected?(s.source.getFile?tr('查詢時更新','Refresh on search'):tr('單次載入','Snapshot'))+
      ' · '+s.entries.size:tr('未連接本機索引','No local index')
    clear.hidden=!connected
  }
  let busy=false
  const choose=async picker=>{
    if(busy||!box.isConnected)return
    busy=true
    const before=sessions.get(client),base=document.baseURI,space=client.space,id=owner(client)
    try{
      const source=await picker()
      if(!source||!box.isConnected||sessions.get(client)!==before||document.baseURI!==base||client.space!==space||owner(client)!==id)return
      await connect(client,source)
      status()
    }catch(e){
      if(e?.name==='AbortError')return
      status()
      info.textContent=tr('無法讀取。請確認索引版本及工作區。','Check the index format and Space.')
    }finally{
      busy=false;file.value=''
      if(box.isConnected)onChange?.()
    }
  }
  file.onchange=()=>choose(()=>file.files[0])
  button(tr('載入 OCR 索引','Load OCR index'),()=>file.click())
  if(typeof window.showOpenFilePicker==='function'){
    button(tr('連接自動更新索引','Link updating index'),()=>choose(async()=>
      (await window.showOpenFilePicker({multiple:false,types:[{description:'OCR',accept:{'application/json':['.json']}}]}))[0]))
  }
  const clear=button(tr('清除索引','Clear index'),()=>{
    disconnect(client);status();onChange?.()
  })
  box.append(file,info)
  status()
  return box
}
