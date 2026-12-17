'use strict'
const root=document.querySelector('main')
const title=document.querySelector('header strong')
const time=document.querySelector('time')
const tags=new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td details summary kbd'.split(' '))
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
function render(value,depth=0){
  if(depth>80) throw Error()
  if(typeof value==='string')return document.createTextNode(value)
  const [tag,children,format]=value
  if(tag==='img'&&typeof children==='string'&&/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(children)){
    const image=new Image()
    if(format==='diagram')image.className='diagram'
    else if(typeof format==='string'&&/^\d{1,4}(?:\.\d{1,3})?(px|%)$/.test(format))image.style.width=format
    image.src=children
    return image
  }
  if(!tags.has(tag)||!Array.isArray(children))throw Error()
  const el=document.createElement(tag)
  if(tag==='span'&&['task','task checked'].includes(format)){
    el.className=format
    el.setAttribute('role','checkbox')
    el.setAttribute('aria-checked',String(format==='task checked'))
    el.setAttribute('aria-readonly','true')
    el.textContent=format==='task checked'?'✓':''
    return el
  }
  if(tag==='span'&&['psx-blue','psx-red','psx-mint','psx-amber'].includes(format))el.className=format
  if(tag==='details')el.open=true
  for(const child of children)el.append(render(child,depth+1))
  return el
}
let timer,poll,session=0
function reset(message){
  session++
  clearTimeout(timer)
  clearTimeout(poll)
  title.textContent='分享筆記'
  time.textContent=''
  root.textContent=message
}

async function load(){
  reset('正在讀取分享內容…')
  const current=session
  const fragment=location.hash.slice(1)
  if(!/^(?:[0-9a-f]{64}|[0-9a-f]{240,320})$/.test(fragment))throw Error()
  const raw=Uint8Array.from(fragment.match(/../g),s=>parseInt(s,16))
  const key=hex(await crypto.subtle.digest('SHA-256',raw))
  const live=raw.length!==32
  const curve={name:'ECDH',namedCurve:'P-256'}
  const secret=live?await crypto.subtle.importKey('pkcs8',raw,curve,false,['deriveKey']):
    await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  let revision,deadline
  function expire(){
    if(session!==current)return
    const remaining=deadline-performance.now()
    if(remaining<=0)return reset('連結已到期。')
    timer=setTimeout(expire,Math.min(remaining,86400000))
  }
  async function refresh(){
    if(current!==session)return
    const response=await fetch('/public/share/read',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({key,revision})})
    if(current!==session)return
    if(response.status===404)return reset('連結無效、已撤銷或已到期。')
    if(response.status===204)return
    if(!response.ok)throw Error()
    const out=await response.json()
    if(!!out.live!==live)throw Error()
    let bytes=Uint8Array.from(atob(out.body),c=>c.charCodeAt(0)),aes=secret
    if(live){
      const peer=await crypto.subtle.importKey('raw',bytes.slice(0,65),curve,false,[])
      aes=await crypto.subtle.deriveKey({name:'ECDH',public:peer},secret,{name:'AES-GCM',length:256},false,['decrypt'])
      bytes=bytes.slice(65)
    }
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},aes,bytes.slice(12))
    if(current!==session)return
    const data=JSON.parse(new TextDecoder().decode(plain))
    const note=render(data.note)
    document.documentElement.dataset.pack=out.theme
    document.documentElement.classList.toggle('dark',data.dark===true)
    title.textContent=out.theme+(live?' · 自動同步':' · 分享筆記')
    time.textContent='有效至 '+new Date(out.expires*1000).toLocaleString()
    root.dataset.font=['inter','mono','serif','noto'].includes(data.font)?data.font:'inter'
    root.style.fontSize=(Number.isInteger(data.size)&&data.size>=12&&data.size<=32?data.size:17)+'px'
    root.replaceChildren(note)
    revision=out.revision
    clearTimeout(timer)
    deadline=performance.now()+(out.expires-out.now)*1000
    expire()
  }
  async function tick(){
    try{await refresh();if(current===session)time.removeAttribute('title')}
    catch{
      if(current!==session)return
      if(!live)throw Error()
      if(revision===undefined)root.textContent='無法連線，正在重試…'
      time.title='連線中斷，正在重試'
    }
    if(live&&current===session)poll=setTimeout(tick,5000)
  }
  await tick()
}
const start=()=>load().catch(()=>reset('無法讀取分享內容，請確認連結是否完整。'))
addEventListener('pagehide',()=>reset(''))
addEventListener('pageshow',start)
addEventListener('hashchange',()=>location.reload())
