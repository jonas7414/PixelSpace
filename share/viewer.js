'use strict'
const root=document.querySelector('main')
const title=document.querySelector('header strong')
const time=document.querySelector('time')
const tags=new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td details summary kbd'.split(' '))
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
function render(value,depth=0){
  if(depth>80) throw Error()
  if(typeof value==='string')return document.createTextNode(value)
  const [tag,children]=value
  if(tag==='img'&&typeof children==='string'&&/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(children)){
    const image=new Image()
    image.src=children
    return image
  }
  if(!tags.has(tag)||!Array.isArray(children))throw Error()
  const el=document.createElement(tag)
  if(tag==='details')el.open=true
  for(const child of children)el.append(render(child,depth+1))
  return el
}
let timer
function reset(message){
  clearTimeout(timer)
  title.textContent='分享筆記'
  time.textContent=''
  root.textContent=message
}
async function load(){
  reset('正在讀取分享內容…')
  const fragment=location.hash.slice(1)
  if(!/^[0-9a-f]{64}$/.test(fragment))throw Error()
  const raw=Uint8Array.from(fragment.match(/../g),s=>parseInt(s,16))
  const key=hex(await crypto.subtle.digest('SHA-256',raw))
  const response=await fetch('/public/share/read',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
  if(response.status===404)return reset('連結無效、已撤銷或已到期。')
  if(!response.ok)throw Error()
  const {body,theme,expires,now}=await response.json()
  const bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0))
  const secret=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},secret,bytes.slice(12))
  const data=JSON.parse(new TextDecoder().decode(plain))
  const note=render(data.note)
  document.documentElement.dataset.pack=theme
  document.documentElement.classList.toggle('dark',data.dark===true)
  title.textContent=theme+' · 分享筆記'
  time.textContent='有效至 '+new Date(expires*1000).toLocaleString()
  root.replaceChildren(note)
  const deadline=performance.now()+(expires-now)*1000
  function check(){
    const remaining=deadline-performance.now()
    if(remaining<=0)return reset('連結已到期。')
    timer=setTimeout(check,Math.min(remaining,86400000))
  }
  check()
}
const start=()=>load().catch(()=>reset('無法讀取分享內容，請確認連結是否完整。'))
addEventListener('pagehide',()=>reset(''))
addEventListener('pageshow',start)
addEventListener('hashchange',()=>location.reload())
