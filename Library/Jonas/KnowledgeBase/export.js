// Static, single-note export. Never attach the renderer's raw HTML to the live page.
const tags = new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td a input img details summary kbd'.split(' '))
const styles = [
  'body{font:1rem/1.65 system-ui,sans-serif;color:#252729;background:white;margin:2rem auto;padding:0 5%;max-width:48rem;overflow-wrap:anywhere}',
  'h1,h2,h3,h4,h5,h6{line-height:1.3;break-after:avoid}h1{font-size:2em}a{color:#2356a6}',
  'pre,code{background:#f4f5f6;border-radius:4px;font-size:.92em}pre{padding:1em;white-space:pre-wrap;overflow-wrap:anywhere}',
  'blockquote{border-left:3px solid #a3a7ae;padding-left:1em;margin-left:0}hr{border:0;border-top:1px solid #ccc}',
  'table{border-collapse:collapse;width:100%}th,td{padding:.4em .6em;border:1px solid #bbb;overflow-wrap:anywhere}',
  'li:has(>span>input){list-style:none}input{vertical-align:middle}img{max-width:100%;height:auto;vertical-align:middle}',
  'tr,img,li{break-inside:avoid} @media print{body{max-width:none;padding:0;margin:0}img{max-height:88vh;object-fit:contain}}'
].join('\n')

function safeTree(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const el of template.content.querySelectorAll('*')) {
    if (!tags.has(el.localName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      el.remove()
      continue
    }
    const attr = name=>el.getAttribute(name) || ''
    const href=attr('href'), src=attr('src'), alt=attr('alt'), width=el.style.width||(/^\d+$/.test(attr('width'))?attr('width')+'px':'')
    const tint=el.localName==='span'&&el.className.match(/^(?:p|psx-(?:blue|red|amber|mint))$/)?.[0]
    const checked=el.hasAttribute('checked'), type=attr('type'), lang=attr('data-lang')
    for (const name of el.getAttributeNames()) el.removeAttribute(name)
    if(tint)el.className=tint
    if (el.localName==='a' && /^https?:\/\/|^mailto:|^#/i.test(href)) {
      el.setAttribute('href',href)
      el.rel='noopener noreferrer'
    }
    if (el.localName==='input') {
      if (type!=='checkbox') {el.remove();continue}
      el.type='checkbox'
      el.disabled=true
      el.defaultChecked=checked
    }
    if (el.localName==='img') {
      el.dataset.source=src
      el.alt=alt
      if (/^\d+(\.\d+)?(px|%)$/.test(width)) el.style.width=width
    }
    if(el.localName==='pre'&&lang==='mermaid')el.dataset.diagram='1'
    else if(el.localName==='pre'&&/^[a-z0-9+#.-]{1,18}$/i.test(lang))el.dataset.lang=lang.toLowerCase()
    if (el.localName==='details') el.open=true
  }
  return template
}

async function embed(img,client,attachments) {
  const src=img.dataset.source
  delete img.dataset.source
  if (!src.startsWith('.fs/')) return false
  const path=decodeURIComponent(src.slice(4))
  if (path.split('/').some(p=>!p || /^(?:\.|_plug$|library$|ps-recycle$|@eadir$)/i.test(p)) ||
      /[:\\?#\x00-\x1f]/.test(path) || !/\.(png|jpe?g|webp|gif|avif)$/i.test(path)) return false
  const {data,meta}=await client.space.readDocument(path)
  if(attachments){
    const digest=await hash(data)
    if(meta?.name!==path||meta.perm!=='rw'||(attachments.has(path)&&attachments.get(path)!==digest))throw Error('stale')
    attachments.set(path,digest)
  }
  const type=path.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg')
  const blob=new Blob([data],{type:'image/'+type})
  const reader=new FileReader()
  const url=await new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result)
    reader.onerror=reject
    reader.readAsDataURL(blob)
  })
  const test=new Image()
  test.src=url
  await test.decode()
  img.src=url
  return test
}

async function build(html,client,pele,opts) {
  const template=safeTree(html)
  const root=template.content
  let missing=0
  for (const img of root.querySelectorAll('img')) {
    if (!opts.images) {img.remove();continue}
    try {
      if (await embed(img,client)) continue
    } catch { /* Keep a visible placeholder for unreadable attachments. */ }
    missing++
    img.replaceWith(document.createTextNode('〔'+(img.alt || '未嵌入圖片')+'〕'))
  }
  for (const pre of root.querySelectorAll('pre[data-diagram]')) {
    pre.querySelectorAll('br').forEach(br=>br.replaceWith('\n'))
    try {
      const {svg}=pele.render(pre.textContent.replaceAll('\u00a0',' '))
      const img=document.createElement('img')
      img.alt='Mermaid'
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
      pre.replaceWith(img)
    } catch { missing++; delete pre.dataset.diagram }
  }
  const first=root.firstElementChild
  if (opts.title && !(first?.matches('h1') && first.textContent.trim()===opts.heading)) {
    const h=document.createElement('h1')
    h.textContent=opts.heading
    root.prepend(h)
  }
  const title=document.createElement('title')
  title.textContent=opts.filename
  const css=styles+(opts.pdf?'\n@page{size:'+opts.size+';margin:16mm}html{font-size:'+opts.scale+'%}':'')
  const output='<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">'+
    title.outerHTML+'<style>'+css+'</style></head><body>'+template.innerHTML+'</body></html>'
  return {output,missing}
}

function download(html,name) {
  const link=document.createElement('a')
  link.download=name+'.html'
  link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

async function printPage(html,dialog) {
  dialog.querySelector('iframe')?.remove()
  const frame=document.createElement('iframe')
  frame.title='匯出列印預覽'
  frame.style.cssText='position:fixed;left:-10000px;width:800px;height:1000px;border:0'
  const ready=new Promise(resolve=>{frame.onload=resolve})
  frame.srcdoc=html
  dialog.append(frame)
  await ready
  if (!dialog.open) return
  try {
    await frame.contentDocument.fonts.ready
    await Promise.all([...frame.contentDocument.images].map(i=>i.decode()))
    if (!dialog.open) return
    frame.contentWindow.onafterprint=()=>dialog.close()
    frame.contentWindow.print()
  } catch (error) {frame.remove();throw error}
}

export function openExport(client,page,source,html,pele,english=false) {
  const tr=(zh,en)=>english?en:zh
  const dialog=document.createElement('dialog')
  dialog.className='ps-export'
  dialog.setAttribute('aria-label',tr('匯出筆記','Export note'))
  dialog.innerHTML=[
    '<form><header>'+tr('匯出筆記','Export note')+'<button type="button" aria-label="'+tr('關閉','Close')+'">×</button></header>',
    '<label>'+tr('匯出格式','Format')+'<select name="format"><option>PDF</option><option>HTML</option></select></label>',
    '<label>'+tr('檔案名稱','File name')+'<input name="filename" required maxlength="120"></label>',
    '<label>'+tr('紙張大小','Paper size')+'<select name="paper"><option>A4</option><option>A3</option><option>Letter</option></select></label>',
    '<label>'+tr('縮放比例','Scale')+'<select name="scale"><option value="75">75%</option><option value="90">90%</option><option value="100" selected>100%</option><option value="125">125%</option></select></label>',
    '<label>'+tr('包含筆記標題','Include note title')+'<input type="checkbox" name="heading" checked></label>',
    '<label>'+tr('嵌入本機圖片','Embed local images')+'<input type="checkbox" name="images" checked></label>',
    '<p role="status"></p><footer><button type="button">'+tr('取消','Cancel')+'</button><button type="submit">'+tr('匯出','Export')+'</button></footer></form>'
  ].join('')
  const form=dialog.firstChild, fields=form.elements
  const status=form.querySelector('p'), submit=form.querySelector('[type=submit]')
  const heading=page.split('/').pop()
  fields.filename.value=heading.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,120)
  for (const b of form.querySelectorAll('[type=button]')) b.onclick=()=>dialog.close()
  const pdf=()=>fields.format.value==='PDF'
  let prepared
  function refresh() {
    prepared=null
    fields.paper.parentElement.hidden=fields.scale.parentElement.hidden=!pdf()
    status.textContent=pdf()?tr('只匯出本頁。在列印視窗選擇「另存為 PDF」，並確認檔名。','Current page only. Choose Save as PDF in the print dialog and check the file name.'):tr('只匯出本頁，下載可離線開啟的 HTML。','Download the current page as a standalone HTML file.')
    submit.textContent=tr('匯出','Export')
  }
  form.oninput=refresh
  refresh()
  const valid=()=>client.currentName()===page && client.editorView.state.doc.toString()===source
  form.onsubmit=async e=>{
    e.preventDefault()
    const filename=fields.filename.value.trim().replace(/\.(pdf|html)$/i,'')
    if (!filename || /[\\/:*?"<>|\x00-\x1f]/.test(filename)) {
      status.textContent=tr('請輸入有效的檔案名稱。','Enter a valid file name.')
      return
    }
    if (!valid()) {status.textContent=tr('筆記已變更，請重新開啟匯出。','The note changed. Reopen the export dialog.');return}
    const opts={pdf:pdf(),size:fields.paper.value,scale:fields.scale.value,images:fields.images.checked,
      title:fields.heading.checked,heading,filename}
    const disable=flag=>form.querySelectorAll('input,select,[type=submit]').forEach(el=>el.disabled=flag)
    disable(true)
    status.textContent=tr('正在準備檔案…','Preparing file…')
    try {
      const result=prepared || await build(html,client,pele,opts)
      if (!dialog.open) return
      if (!valid()) {status.textContent=tr('筆記已變更，請重新開啟匯出。','The note changed. Reopen the export dialog.');return}
      if (result.missing && !prepared) {
        prepared=result
        status.textContent=result.missing+tr(' 個圖片或圖表無法嵌入，將保留文字或原始碼。',' images or diagrams could not be embedded. Text or source will be kept.')
        submit.textContent=tr('仍要匯出','Export anyway')
        return
      }
      if (opts.pdf) {
        status.textContent=tr('請在列印視窗選擇「另存為 PDF」。','Choose Save as PDF in the print dialog.')
        await printPage(result.output,dialog)
      } else {
        download(result.output,filename)
        dialog.close()
      }
    } catch {status.textContent=tr('無法匯出。請檢查附件或瀏覽器列印權限。','Export failed. Check attachments and print permissions.')}
    finally {disable(false)}
  }
  // The editor also binds Escape. Handle it before its document shortcuts.
  function escape(event) {
    if (event.key==='Escape' && !event.isComposing && dialog.open &&
        dialog.contains(document.activeElement)) {
      event.preventDefault()
      event.stopPropagation()
      dialog.close()
    }
  }
  window.addEventListener('keydown',escape,true)
  dialog.onclose=()=>{
    window.removeEventListener('keydown',escape,true)
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
}

// shared paper start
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

// Share a frozen, inert document tree. Never post raw Markdown or page paths.
async function snapshot(html,client,pele,images,heading,attachments) {
  const tree=safeTree(html).content
  for(const span of Array.from(tree.children).filter(el=>el.matches('span.p'))){
    const p=document.createElement('p')
    p.append(...span.childNodes)
    span.replaceWith(p)
  }
  for(const a of tree.querySelectorAll('a')) a.replaceWith(document.createTextNode(a.textContent))
  for(const input of tree.querySelectorAll('input')){
    const task=document.createElement('span')
    task.className=input.checked?'task checked':'task'
    task.textContent=input.checked?'[x] ':'[ ] '
    input.replaceWith(task)
  }
  for(const img of tree.querySelectorAll('img')) {
    // The template's ownerDocument is inert. Rasterize the already decoded
    // Image returned by embed, not the detached element in the template.
    const decoded=images&&await embed(img,client,attachments)
    if(!decoded){img.replaceWith('〔—〕');continue}
    img.src=raster(decoded)
    for(const k of img.getAttributeNames()) if(k!=='src'&&k!=='style')img.removeAttribute(k)
  }
  const vectors=new WeakMap()
  for(const pre of tree.querySelectorAll('pre[data-diagram]')){
    pre.querySelectorAll('br').forEach(br=>br.replaceWith('\n'))
    try {
      const {svg}=pele.render(pre.textContent.replaceAll('\u00a0',' '))
      const img=new Image()
      const diagram=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement
      const palette=getComputedStyle(document.documentElement)
      for(const [token,key] of Object.entries({bg:'root-background-color',fg:'root-color',muted:'subtle-color',accent:'ui-accent-color'})){
        const value=palette.getPropertyValue('--'+key).trim()
        if(/^#[0-9a-f]{6}$/i.test(value))diagram.style.setProperty('--pele-'+token,value)
      }
      for(const [token,percent] of Object.entries({line:75,surface:6,'surface-alt':12,border:45})){
        diagram.style.setProperty('--pele-'+token,'color-mix(in srgb,var(--pele-fg) '+percent+'%,var(--pele-bg))')
      }
      const markup=new XMLSerializer().serializeToString(diagram)
      const vector=chartURL(markup)
      img.src=vector||'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup)
      await img.decode()
      if(vector)vectors.set(img,markup)
      else img.src=raster(img) // Preserve support for other Pele drawing primitives.
      img.className='diagram'
      pre.replaceWith(img)
    } catch {throw Error('diagram')}
  }
  if(tree.firstElementChild?.tagName!=='H1'){
    const h=document.createElement('h1')
    h.textContent=heading
    tree.prepend(h)
  }
  function raster(img){
    const w=img.naturalWidth,h=img.naturalHeight
    if(!w||!h||w*h>32000000)throw Error('size')
    const c=document.createElement('canvas')
    const ratio=Math.min(1,2400/Math.max(w,h))
    c.width=Math.max(1,Math.round(w*ratio))
    c.height=Math.max(1,Math.round(h*ratio))
    c.getContext('2d').drawImage(img,0,0,c.width,c.height)
    return c.toDataURL('image/png')
  }
  function encode(el){
    if(el.nodeType!==1)return el.nodeType===3?el.textContent:''
    if(vectors.has(el))return ['diagram',vectors.get(el)]
    if(el.localName==='img')return ['img',el.src,el.className==='diagram'?'diagram':el.style.width]
    const node=[el.localName,Array.from(el.childNodes,encode)]
    if(el.localName==='span'&&el.className)node.push(el.className)
    if(el.localName==='pre'&&el.dataset.lang)node.push(el.dataset.lang)
    return node
  }
  const note=['div',Array.from(tree.childNodes,encode)]
  return {note}
}

const prefix='/public/share/'
const enc=new TextEncoder()
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const decodeHex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16))
const hash=async b=>hex(await crypto.subtle.digest('SHA-256',b))
const curve={name:'ECDH',namedCurve:'P-256'}
const spaceName=()=>location.pathname.split('/')[1]
async function post(action,fields){
  const r=await fetch(prefix+action,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',
    signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json'},body:JSON.stringify({space:spaceName(),...fields})})
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error(String(r.status))
  return r.json()
}

// A live link carries the private key. Editors only need its public counterpart.
function appearance(){
  const dark=document.documentElement.dataset.sbTheme?.endsWith('/Dark')||false
  // Send only bounded preferences, never the editor DOM or custom CSS.
  const editor=document.querySelector('#sb-editor .cm-content')
  const style=editor&&getComputedStyle(editor)
  const family=style?.fontFamily||''
  const font=family.includes('Noto Sans TC')?'noto':family.includes('Noto Serif TC')?'serif':
    family.includes('JetBrains Mono')?'mono':'inter'
  const size=Math.round(parseFloat(style?.fontSize)||17)
  return {dark,font,size}
}
async function seal(note,recipient,raw){
  const plain=enc.encode(JSON.stringify({note,...appearance()}))
  if(plain.length>6000000)throw Error('size')
  const iv=crypto.getRandomValues(new Uint8Array(12))
  let key,header=new Uint8Array()
  if(recipient){
    const peer=await crypto.subtle.importKey('raw',decodeHex(recipient),curve,false,[])
    const pair=await crypto.subtle.generateKey(curve,false,['deriveKey'])
    header=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))
    key=await crypto.subtle.deriveKey({name:'ECDH',public:peer},pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt'])
  }else key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt'])
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain))
  const bytes=new Uint8Array(header.length+12+encrypted.length)
  bytes.set(header);bytes.set(iv,header.length);bytes.set(encrypted,header.length+12)
  let text=''
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(text)
}

let pending=Promise.resolve()
export function syncSaved(client,page,source,render,english){
  if(!['jonas-notes','clay-notes'].includes(spaceName())||client.isReadOnlyMode())return
  // Serialize saves without blocking SilverBullet's save event.
  pending=pending.then(async()=>{
    const note=await hash(enc.encode(page))
    const active=await post('active',{}).catch(e=>{
      // A snapshot-only server has no subscriptions endpoint.
      if(e.message==='404'||e.message==='405')return {links:[]}
      throw e
    })
    const {links}=active
    const targets=links.filter(item=>item.note===note)
    if(!targets.length)return
    if((await client.space.readPage(page)).text!==source)return
    const rendered=await render()
    if(!rendered?.html)throw Error('unsupported')
    const variants=new Map()
    let failed=false
    for(const item of targets){
      try{
        if(!variants.has(item.images)){
          const data=await snapshot(rendered.html,client,rendered.pele,item.images,page.split('/').pop())
          variants.set(item.images,data.note)
        }
        const body=await seal(variants.get(item.images),item.recipient)
        if((await client.space.readPage(page)).text!==source)return
        await post('update',{note,id:item.id,revision:item.revision,body})
      }catch{failed=true}
    }
    if(failed)throw Error('sync')
  }).catch(()=>{
    client.ui.flashNotification(english?'Could not sync shared notes. Check the share and save again.':'分享同步未完成，請檢查連結與內容後重新儲存。','warning')
  })
}

export async function openShare(client,page,source,html,pele,english=false,links,available,renderPage){
  const tr=(zh,en)=>english?en:zh
  const space=client.space,originSpace=spaceName()
  const theme={'jonas-notes':'PixelSpace','clay-notes':'CorgiSpace'}[originSpace]
  if(!theme||!crypto.subtle||client.isReadOnlyMode())throw Error('unsupported')
  const note=await hash(enc.encode(page))
  const sameSpace=()=>client.space===space&&spaceName()===originSpace
  const api=(action,fields={})=>{
    if(!sameSpace())throw Error('stale')
    return post(action,{note,...fields})
  }
  const dialog=document.createElement('dialog')
  dialog.className='ps-export ps-share'
  dialog.setAttribute('aria-label',tr('分享筆記','Share note'))
  dialog.innerHTML=[
    '<form><header>'+tr('分享筆記','Share note')+' · '+theme+'<button type="button" aria-label="'+tr('關閉','Close')+'">×</button></header>',
    '<label>'+tr('連結有效期限','Link lifetime')+'<select name="ttl">',
    ...[[600,'10 分鐘','10 minutes'],[3600,'1 小時','1 hour'],[86400,'1 天','1 day'],[604800,'7 天','7 days'],[2592000,'30 天','30 days']].map(([n,z,e])=>'<option value="'+n+'"'+(n===3600?' selected':'')+'>'+tr(z,e)+'</option>'),
    '</select></label><label>'+tr('包含本機圖片','Include local images')+'<input type="checkbox" name="images"></label>',
    '<label>'+tr('自動同步','Live updates')+'<input name="live" type="checkbox" disabled></label>',
    '<fieldset><label>'+tr('包含直接連結的頁面','Include directly linked pages')+'<input name="linked" type="checkbox"></label>',
    '<label>'+tr('包含子頁面','Include subpages')+'<input name="subpages" type="checkbox"></label>',
    '<div class="ps-share-pages"></div></fieldset>',
    '<small data-warning></small>',
    '<article class="ps-share-preview"></article><p role="status"></p>',
    '<div class="ps-share-result" hidden><input readonly aria-label="'+tr('分享連結','Share link')+'"><button type="button">'+tr('複製連結','Copy link')+'</button></div>',
    '<footer><button type="button" data-retry hidden>'+tr('重新檢查','Retry')+'</button><button type="submit" disabled>'+tr('建立分享連結','Create link')+'</button></footer>',
    '<strong>'+tr('我分享的有效連結','My active links')+'</strong><div class="ps-share-list"></div></form>'
  ].join('')
  const $=s=>dialog.querySelector(s)
  const form=$('form'),status=$('p'),list=$('.ps-share-list'),result=$('.ps-share-result')
  const link=result.querySelector('input'),create=$('[type=submit]'),images=form.elements.images
  const live=form.elements.live
  const explain=()=>{$('[data-warning]').textContent=live.checked
    ?tr('持有連結的人會看到此路徑往後儲存的內容。改名、移動或刪除前請撤銷。','Anyone with the link can see future saves at this path. Revoke before moving or deleting.')
    :tr('靜態快照。持有連結的人可閱讀此版本，之後的修改不會同步。','Snapshot. Anyone with the link can read this version only.')}
  live.onchange=explain
  explain()
  const retry=$('[data-retry]')
  let prepared,serial=0,created='',busy=false,ready=false
  const linked=form.elements.linked,children=form.elements.subpages
  const pages=$('.ps-share-pages'),scope=$('fieldset')
  const selected=new Set(),direct=new Set((links||'').split('\n'))
  let syncAvailable=false,revision=0,loading=false
  const grouped=()=>linked.checked||children.checked
  function updateScope(){
    live.disabled=!syncAvailable||grouped()
    if(live.disabled)live.checked=false
    explain()
  }
  async function discover(){
    const id=++revision
    serial++
    loading=true
    prepared=null
    create.disabled=true
    result.hidden=true
    pages.replaceChildren()
    $('article').replaceChildren()
    updateScope()
    try{
      const names=grouped()?(await available()).split('\n').filter(name=>name&&name!==page&&
        ((linked.checked&&direct.has(name))||(children.checked&&name.startsWith(page+'/')))).sort():[]
      if(id!==revision||!dialog.open)return
      for(const name of selected)if(!names.includes(name))selected.delete(name)
      if(grouped()){
        const help=document.createElement('small')
        help.textContent=names.length?tr('勾選要公開的頁面。多頁分享僅支援快照。','Select pages to include in this snapshot.'):
          tr('沒有符合的可分享頁面。','No eligible pages.')
        pages.append(help)
      }
      for(const name of names){
        const row=document.createElement('label'),check=document.createElement('input')
        check.type='checkbox'
        check.checked=selected.has(name)
        check.onchange=()=>{
          if(check.checked)selected.add(name)
          else selected.delete(name)
          preview()
        }
        row.append(document.createTextNode(name),check)
        pages.append(row)
      }
      loading=false
      await preview()
    }catch{
      if(id===revision)status.textContent=tr('無法列出頁面，請重新選擇。','Could not list pages. Retry selection.')
    }
  }
  linked.onchange=children.onchange=discover
  async function connect(){
    ready=false
    retry.hidden=create.disabled=true
    status.textContent=tr('正在檢查分享服務…','Checking sharing service…')
    try {
      const r=await fetch(prefix+'health',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)})
      if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('route')
      const data=await r.json()
      if(data.service!=='note-share'||data.version!==1)throw Error('route')
      if(!dialog.open)return
      syncAvailable=data.sync===true&&html!=null
      updateScope()
      await refresh()
      ready=true
      create.disabled=!prepared
      status.textContent=''
    } catch(e){
      retry.hidden=false
      error(e)
    }
  }
  retry.onclick=connect
  const valid=()=>dialog.open&&sameSpace()&&client.currentName()===page&&client.editorView.state.doc.toString()===source&&!client.isReadOnlyMode()
  async function readSelected(name){
    if(!valid())throw Error('stale')
    const {text,meta}=await space.readPage(name)
    if(meta?.name!==name||meta.perm!=='rw'||typeof text!=='string')throw Error('stale')
    return text
  }
  async function checkSelection(names){
    if(!valid())throw Error('stale')
    const allowed=new Set((await available()).split('\n'))
    if(!valid()||names.some(name=>!allowed.has(name)))throw Error('stale')
  }
  // SilverBullet 3.0.1 proxy_router.ts serves .fs reads from IndexedDB even
  // with no-store. Its event-stream route goes to the network. q=0 excludes
  // that media type from the response. Require the origin's binary metadata.
  async function verifyOrigin(path,digest){
    if(!valid())throw Error('stale')
    const url='/'+originSpace+'/.fs/'+path.split('/').map(encodeURIComponent).join('/')
    const response=await fetch(url,{
      credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{Accept:'application/octet-stream, text/event-stream;q=0','X-Sync-Mode':'true'}
    })
    if(response.status!==200||response.headers.get('X-Permission')!=='rw'||
       !response.headers.has('X-Content-Type')||response.headers.get('Content-Type')!=='application/octet-stream'||
       await hash(await response.arrayBuffer())!==digest)throw Error('stale')
  }
  // Only the reviewed tree is encrypted. Source digests never leave this dialog.
  async function verify(draft){
    const {pages,attachments}=draft
    if(!valid()||draft!==prepared||draft.images!==images.checked)throw Error('stale')
    if(pages.size){
      if(live.checked||pages.size!==selected.size)throw Error('stale')
      await checkSelection([...pages.keys()])
      for(const [name,digest] of pages){
        if(!selected.has(name)||await hash(enc.encode(await readSelected(name)))!==digest)throw Error('stale')
        await verifyOrigin(name+'.md',digest)
      }
      if(await readSelected(page)!==source)throw Error('stale')
      await verifyOrigin(page+'.md',await hash(enc.encode(source)))
    }
    for(const [path,digest] of attachments){
      if(!valid())throw Error('stale')
      const {data,meta}=await space.readDocument(path)
      if(meta?.name!==path||meta.perm!=='rw'||await hash(data)!==digest)throw Error('stale')
      await verifyOrigin(path,digest)
    }
    if(!valid()||draft!==prepared)throw Error('stale')
  }
  function invalidate(){
    prepared=null
    create.disabled=result.hidden=true
    $('article').replaceChildren()
    status.textContent=tr('頁面、附件或權限已變更，或無法重新驗證。請重新開啟分享並確認預覽。','Pages, attachments or permissions changed or could not be verified. Reopen sharing and review the preview.')
  }
  function error(e){
    const errors={route:tr('分享路由未就緒，請檢查 /public/share/。','Check the /public/share/ route.'),'403':tr('請登入並確認筆記寫入權限。','Sign in with write access.'),'429':tr('連結數量已達上限。','Link limit reached.'),size:tr('內容過大，請取消包含圖片或縮小內容。','Reduce the content or omit images.'),diagram:tr('圖表無法轉成圖片，請確認語法。','Check the diagram syntax.')}
    status.textContent=errors[e.message]||tr('分享服務無法使用，請檢查連線。','Sharing is unavailable. Check your connection.')
  }
  async function refresh(){
    const {links}=await api('list')
    list.replaceChildren()
    if(!links.length)list.textContent=tr('尚無分享','No active links')
    for(const item of links){
      const row=document.createElement('div'),revoke=document.createElement('button')
      row.textContent=(item.live?tr('同步 · ','Live · '):tr('快照 · ','Snapshot · '))+tr('到期 ','Expires ')+new Date(item.expires*1000).toLocaleString()
      revoke.type='button'
      revoke.textContent=tr('撤銷','Revoke')
      revoke.onclick=async()=>{
        if(!window.confirm(tr('立即停用此分享連結？','Revoke this link now?')))return
        revoke.disabled=true
        try {
          await api('revoke',{id:item.id})
          if(created===item.id){link.value='';result.hidden=true}
          status.textContent=tr('已撤銷','Revoked')
          await refresh()
        }catch(e){revoke.disabled=false;error(e)}
      }
      row.append(revoke)
      list.append(row)
    }
  }
  async function preview(){
    const ticket=++serial
    result.hidden=true
    if(loading)return
    if(ready)status.textContent=''
    create.disabled=true
    prepared=null
    $('article').replaceChildren()
    if(html==null){
      scope.disabled=images.disabled=true
      $('article').textContent=tr('此頁含動態內容或未完成的標記，暫停同步。仍可撤銷下方連結。','Unsupported content or unfinished markup. Sync paused. You can still revoke links.')
      return
    }
    try {
      const attachments=new Map(),digests=new Map()
      const data=await snapshot(html,client,pele,images.checked,page.split('/').pop(),attachments)
      if(ticket!==serial)return
      const names=[...selected]
      if(grouped()&&!names.length){
        status.textContent=tr('請選取要一併公開的頁面，或取消多頁分享。','Select pages or turn off multi-page sharing.')
        return
      }
      if(names.length)await checkSelection(names)
      for(const name of names){
        if(ticket!==serial)return
        const text=await readSelected(name)
        digests.set(name,await hash(enc.encode(text)))
        const rendered=await renderPage(name,text)
        if(!rendered?.html)throw Error('unsupported')
        const title=name.split('/').pop()
        const child=await snapshot(rendered.html,client,rendered.pele,images.checked,title,attachments)
        if(ticket!==serial)return
        data.note[1].push(['hr',[]],['details',[['summary',[title]],child.note]])
      }
      if(ticket!==serial)return
      present($('article'),{note:data.note,...appearance()},theme)
      if(names.length)status.textContent=tr('將公開 '+(names.length+1)+' 頁，請檢查完整預覽。','Review all '+(names.length+1)+' pages.')
      prepared={note:data.note,pages:digests,attachments,images:images.checked}
      create.disabled=!ready
    }catch(e){
      if(ticket!==serial)return
      if(e.message==='stale')return invalidate()
      if(grouped())status.textContent=tr('無法預覽所選頁面，請檢查動態內容或取消勾選。','Cannot preview selection. Check dynamic content or deselect the page.')
      else error(e)
    }
  }
  $('header button').onclick=()=>{if(!busy)dialog.close()}
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  dialog.onclose=()=>{revision++;serial++;dialog.remove()}
  images.onchange=preview
  result.querySelector('button').onclick=async()=>{
    try {await navigator.clipboard.writeText(link.value);status.textContent=tr('已複製連結','Copied')}
    catch {link.select();status.textContent=tr('請手動複製連結','Copy the selected link manually')}
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!ready||!prepared||busy||loading||grouped()&&(live.checked||!selected.size))return
    if(!valid())return invalidate()
    const draft=prepared
    const disabled=live.disabled
    scope.disabled=live.disabled=busy=create.disabled=images.disabled=true
    status.textContent=tr('建立中…','Creating…')
    try {
      const ttl=Number(form.elements.ttl.value)
      let recipient,raw
      if(live.checked){
        const pair=await crypto.subtle.generateKey(curve,true,['deriveKey'])
        recipient=hex(await crypto.subtle.exportKey('raw',pair.publicKey))
        raw=new Uint8Array(await crypto.subtle.exportKey('pkcs8',pair.privateKey))
      }else raw=crypto.getRandomValues(new Uint8Array(32))
      const body=await seal(draft.note,recipient,raw)
      const key=await hash(raw)
      try{await verify(draft)}catch{return invalidate()}
      const out=await api('create',{ttl,body,key,recipient,images:draft.images})
      created=out.id
      link.value=location.origin+prefix+'#'+hex(raw)
      result.hidden=false
      status.textContent=tr('請在關閉前複製連結。','Copy the link before closing.')
      await refresh()
    }catch(err){error(err)}
    finally{live.disabled=disabled;scope.disabled=busy=images.disabled=false;create.disabled=!prepared}
  }
  document.body.append(dialog)
  dialog.showModal()
  await Promise.all([preview(),connect()])
}
