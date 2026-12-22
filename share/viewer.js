'use strict'
const root=document.querySelector('main')
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
// shared paper start
function toggleLists(root){
  for(const li of root.querySelectorAll('ul > li')){
    const title=li.firstElementChild
    if(!title?.matches('span,p')||!title.firstChild?.nodeValue?.startsWith('▸ '))continue
    const details=document.createElement('details'),summary=document.createElement('summary')
    title.firstChild.deleteData(0,2)
    summary.append(...title.childNodes)
    title.remove()
    details.open=true
    details.append(summary,...li.childNodes)
    li.style.listStyle='none'
    li.append(details)
  }
}
const groovyLang=/^(groovy|jenkinsfile|gradle)$/i
const groovyKeywords=new Set(('as assert break case catch class const continue def default do else enum extends false finally for goto if implements import in instanceof interface native new non-sealed null package permits private protected public record return sealed static strictfp super switch synchronized this throw throws trait transient true try var volatile while yield abstract final void boolean byte char double float int long short').split(' '))
const groovyDSL=new Set(('pipeline agent any none stages stage steps script environment parameters options tools triggers post when parallel matrix node sh echo checkout withCredentials input build always success failure unstable aborted cleanup plugins repositories dependencies implementation testImplementation tasks id').split(' '))
// A lexical highlighter only. Never evaluate a Jenkinsfile or interpolate its strings.
function groovyTokens(text,emit){
  const rx=/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"""(?:\\[\s\S]|(?!""")[^\\])*(?:"""|$)|'''(?:\\[\s\S]|(?!''')[^\\])*(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|@[A-Za-z_][\w.]*|[a-zA-Z_$][\w$]*|0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[Ee][+-]?\d+)?[gGlLfFdD]?/g
  for(const m of text.matchAll(rx)){
    const value=m[0],start=m.index
    let kind
    if(value.startsWith('/'))kind='comment'
    else if(/^["']/.test(value))kind='string'
    else if(/^\d/.test(value))kind='number'
    else if(groovyKeywords.has(value))kind='keyword'
    else if(groovyDSL.has(value)||value.startsWith('@')||/^\s*\(/.test(text.slice(start+value.length,start+value.length+32)))kind='call'
    else if(/^[A-Z]/.test(value))kind='type'
    if(kind)emit(start,start+value.length,kind)
  }
}
function paintGroovy(code){
  const text=code.textContent
  if(text.length>100000)return
  const output=document.createDocumentFragment()
  let last=0
  groovyTokens(text,(from,to,kind)=>{
    const token=document.createElement('span')
    token.className='gr-'+kind
    token.textContent=text.slice(from,to)
    output.append(text.slice(last,from),token)
    last=to
  })
  output.append(text.slice(last))
  code.replaceChildren(output)
}
const paperTags=new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td details summary kbd'.split(' '))
// Keep the SVG in an isolated image document, never in the page DOM.
const chartShapes=new Set('svg g path rect circle ellipse line polyline polygon text tspan title desc defs clipPath marker'.split(' '))
function chartURL(svg){
  if(typeof svg!=='string'||svg.length>2000000||/<[!?]/.test(svg))return null
  const root=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement
  if(root.tagName!=='svg'||!root.hasAttribute('viewBox'))return null
  for(const el of [root,...root.querySelectorAll('*')]){
    if(el.namespaceURI!=='http://www.w3.org/2000/svg'||!chartShapes.has(el.tagName))return null
    for(const attr of el.attributes){
      if(/^(?:on|href|src|base)/i.test(attr.localName)||/url\s*\(|@import|\\/i.test(attr.value))return null
    }
  }
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root))
}
function render(value,depth=0){
  if(depth>80) throw Error()
  if(typeof value==='string')return document.createTextNode(value)
  const [tag,children,format]=value
  if(tag==='diagram'){
    const url=chartURL(children)
    if(!url)throw Error('diagram')
    const image=new Image()
    image.className='diagram'
    image.alt='圖表'
    image.src=url
    return image
  }
  if(tag==='img'&&typeof children==='string'&&/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(children)){
    const image=new Image()
    if(format==='diagram')image.className='diagram'
    else if(typeof format==='string'&&/^\d{1,4}(?:\.\d{1,3})?(px|%)$/.test(format))image.style.width=format
    image.src=children
    return image
  }
  if(!paperTags.has(tag)||!Array.isArray(children))throw Error()
  const el=document.createElement(tag)
  if(tag==='span'&&['task','task checked'].includes(format)){
    el.className=format
    el.setAttribute('role','checkbox')
    el.setAttribute('aria-checked',String(format==='task checked'))
    el.setAttribute('aria-readonly','true')
    el.setAttribute('aria-label',format==='task checked'?'已完成':'未完成')
    return el
  }
  if(tag==='span'&&['psx-blue','psx-red','psx-mint','psx-amber'].includes(format))el.className=format
  if(tag==='pre'&&typeof format==='string'&&/^[a-z0-9+#.-]{1,18}$/.test(format))el.dataset.lang=format
  if(tag==='details')el.open=true
  for(const child of children)el.append(render(child,depth+1))
  return el
}
// Shared inert renderer. Never use markup, URLs or callbacks from a note.
function present(root,data,pack){
  const font=['inter','mono','serif','noto'].includes(data.font)?data.font:'inter'
  const size=Number.isInteger(data.size)&&data.size>=12&&data.size<=32?data.size:17
  root.classList.add('ps-paper')
  root.dataset.mode=data.dark===true?'dark':'light'
  root.dataset.font=font
  root.dataset.pack=pack
  root.style.fontSize=size+'px'
  root.style.setProperty('--paper-gap',size*1.4+'px')
  const note=render(data.note)
  toggleLists(note)
  for(const image of note.querySelectorAll('img.diagram')){
    const frame=document.createElement('div')
    frame.className='paper-chart'
    image.replaceWith(frame)
    frame.append(image)
  }
  for(const table of note.querySelectorAll('table')){
    const frame=document.createElement('div')
    frame.className='paper-table'
    table.replaceWith(frame)
    frame.append(table)
  }
  for(const quote of note.querySelectorAll('blockquote')){
    const first=document.createTreeWalker(quote,NodeFilter.SHOW_TEXT)
    let text
    while((text=first.nextNode())&&!text.data.trim()){}
    const m=text?.data.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|ERROR|SUCCESS|INFO)\]\s*/i)
    if(!m)continue
    const kind=m[1].toLowerCase()
    quote.dataset.callout=kind
    const label=document.createElement('strong')
    label.className='paper-label'
    label.textContent=text.data.slice(m[0].length)||kind[0].toUpperCase()+kind.slice(1)
    text.replaceWith(label)
  }
  for(const code of note.querySelectorAll('pre[data-lang]')){
    const lang=code.dataset.lang
    if(groovyLang.test(lang)){
      code.querySelectorAll('br').forEach(br=>br.replaceWith('\n'))
      paintGroovy(code)
      continue
    }
    const raw=code.textContent
    if(!/^(js|ts|javascript|typescript|json|lua|python|py|bash|sh|sql|rust|go|css)$/.test(lang)||raw.length>50000)continue
    const tokens=raw.split(/("[^"\n]*"|'[^'\n]*'|\b(?:const|let|var|return|async|await|function|class|def|import|export|from|if|else|for|while|local|end|then|true|false|null|nil|None|\d+(?:\.\d+)?)\b)/g)
    if(tokens.length>4000)continue
    code.replaceChildren()
    for(const [i,part] of tokens.entries()){
      if(i%2===0){code.append(part);continue}
      const token=document.createElement('span')
      token.className=/^["']/.test(part)?'paper-string':/^\d/.test(part)?'paper-number':'paper-keyword'
      token.textContent=part
      code.append(token)
    }
  }
  root.replaceChildren(note)
}
// shared paper end
let timer,poll,session=0
function reset(message){
  session++
  clearTimeout(timer)
  clearTimeout(poll)
  root.removeAttribute('title')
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
    present(root,data,out.theme)
    document.documentElement.dataset.pack=out.theme
    document.documentElement.classList.toggle('dark',data.dark===true)
    revision=out.revision
    clearTimeout(timer)
    deadline=performance.now()+(out.expires-out.now)*1000
    expire()
  }
  async function tick(){
    try{await refresh();if(current===session)root.removeAttribute('title')}
    catch{
      if(current!==session)return
      if(!live)throw Error()
      if(revision===undefined)root.textContent='無法連線，正在重試…'
      root.title='連線中斷，正在重試'
    }
    if(live&&current===session)poll=setTimeout(tick,5000)
  }
  await tick()
}
const start=()=>load().catch(()=>reset('無法讀取分享內容，請確認連結是否完整。'))
addEventListener('pagehide',()=>reset(''))
addEventListener('pageshow',start)
addEventListener('hashchange',()=>location.reload())
