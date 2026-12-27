// Static, single-note export. Never attach the renderer's raw HTML to the live page.
const tags = new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td a input img details summary kbd'.split(' '))
const styles = [
  'pre .gr-keyword{color:#7343aa}pre .gr-string{color:#276332}pre .gr-number{color:#8c4e18}pre .gr-comment{color:#626670}pre .gr-call{color:#205d91}pre .gr-type{color:#286757}',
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
  toggleLists(root)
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
    const source=figureCode(pre)
    try {
      const {svg}=pele.render(source)
      const img=new Image()
      img.alt='Mermaid'
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
      // A malformed SVG may only fail during decode, including in print preview.
      await img.decode()
      pre.replaceWith(img)
    } catch {
      missing++
      pre.textContent=source
      delete pre.dataset.diagram
    }
  }
  for(const pre of root.querySelectorAll('pre[data-lang]')){
    if(!groovyLang.test(pre.dataset.lang))continue
    pre.textContent=figureCode(pre)
    paintGroovy(pre)
  }
  missing+=await frozenFigures(root,{keepSource:true})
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
  await frozenFigures(tree)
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

// Old clients only know the path digest. They must never match a new link.
export const liveScope=page=>hash(enc.encode('live-v2\0'+page))
export const bindingKey=link=>'ps.live.v2.'+spaceName()+'.'+link.id
export const bindingValue=(link,stamp)=>JSON.stringify([link.note,link.revision,stamp])
export const baseStamp=async(text,modified)=>typeof text==='string'&&Number.isSafeInteger(modified)&&modified>0
  ?hash(enc.encode(modified+'\0'+text)):null
export function permits(link,stamp){
  return !!stamp&&readBinding(link)===bindingValue(link,stamp)
}
function readBinding(link){
  try{return sessionStorage.getItem(bindingKey(link))}catch{return null}
}
function forget(link){
  try{sessionStorage.removeItem(bindingKey(link))}catch{/* Never block revocation. */}
}
function bind(link,stamp){
  if(!stamp)throw Error('missing base')
  sessionStorage.setItem(bindingKey(link),bindingValue(link,stamp))
}
async function savedStamp(space,page,source){
  const {text,meta}=await space.readPage(page)
  if(text!==source||meta?.perm!=='rw'||meta.name!==page)throw Error('changed')
  return baseStamp(text,Date.parse(meta.lastModified))
}

// The active list is already scoped to this Space and authenticated owner.
// Send no paths or content. Bound hashing work even for large folder moves.
export async function checkSharePaths(paths,offerRevoke=false,english=false){
  const origin=spaceName()
  if(!['jonas-notes','clay-notes'].includes(origin))return true
  const pages=[...new Set(paths.filter(p=>p.endsWith('.md')).map(p=>p.slice(0,-3)))]
  if(!pages.length)return true
  let result
  try{result=await post('active',{})}catch(e){
    if(e.message==='404'||e.message==='405'){
      const response=await fetch(prefix+'health',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)})
      const health=response.ok&&await response.json()
      if(health.service==='note-share'&&health.version===1&&health.sync===false)return true
    }
    throw e
  }
  if(!Array.isArray(result.links)||result.links.some(item=>!item||!(/^[a-f0-9]{64}$/.test(item.note)&&/^[a-f0-9]{64}$/.test(item.id))))throw Error('invalid list')
  const active=new Set(result.links.map(item=>item.note))
  if(active.size)for(let i=0;i<pages.length;i+=32){
    const digests=await Promise.all(pages.slice(i,i+32).flatMap(p=>[hash(enc.encode(p)),liveScope(p)]))
    const match=digests.findIndex(d=>active.has(d))
    if(match<0)continue
    if(offerRevoke&&origin===spaceName()){
      const page=pages[i+Math.floor(match/2)],note=digests[match]
      for(const item of result.links.filter(item=>item.note===note)){
        if(!window.confirm((english?'Live share on ':'有同步分享的路徑：')+page+' ('+item.id.slice(0,8)+')'+
          (english?'\nRevoke this link now? Retry the file operation afterwards.':'\n立即撤銷這個連結？完成後請重新操作檔案。')))break
        if(origin!==spaceName())throw Error('changed')
        await post('revoke',{note,id:item.id})
        forget(item)
      }
    }
    return false
  }
  return spaceName()===origin
}

// Keep the save event synchronous. If a second verified save overtakes a
// queued one, carry continuity forward only along its exact local base.
let pending=Promise.resolve()
const latest=new WeakMap()
export function shareIdle(){return pending}
export function syncSaved(client,page,source,render,english,previous,modified){
  const origin=spaceName(),space=client.space
  if(!['jonas-notes','clay-notes'].includes(origin)||client.isReadOnlyMode())return
  const current=()=>spaceName()===origin&&client.space===space&&!client.isReadOnlyMode()
  const manager=client.contentManager
  const recorded=client.currentName?.()===page&&manager?.lastKnownDiskText===source
    ?manager.lastKnownDiskModified:null
  const job={page,previous,modified}
  const older=latest.get(client)
  if(older&&older.page===page)older.next=job
  latest.set(client,job)
  pending=pending.then(async()=>{
    if(!current())return
    const note=await liveScope(page)
    if(!current())return
    const {links}=await post('active',{}).catch(e=>{
      if(e.message==='404'||e.message==='405')return {links:[]}
      throw e
    })
    const targets=links.filter(item=>item.note===note)
    if(!targets.length||!current())return
    const prior=await baseStamp(previous,modified)
    const allowed=targets.filter(item=>permits(item,prior))
    if(allowed.length!==targets.length){
      for(const item of targets)if(!allowed.includes(item))forget(item)
      client.ui.flashNotification(english?'Live link paused. Review the note and recreate the link.':'同步連結已暫停。請核對筆記、撤銷舊連結並重新建立。','warning')
    }
    if(!allowed.length||!current())return
    const queued=job.next
    if(queued&&queued.previous===source&&queued.modified===recorded&&recorded){
      const intermediate=await baseStamp(source,recorded)
      for(const item of allowed)if(current()&&permits(item,prior))bind(item,intermediate)
      return
    }
    const next=await savedStamp(space,page,source)
    if(!next||!current())return
    const rendered=await render()
    if(!rendered?.html)throw Error('unsupported')
    const variants=new Map()
    let failed=false
    for(const item of allowed){
      try{
        if(!current()||!permits(item,prior))return
        if(!variants.has(item.images)){
          const data=await snapshot(rendered.html,client,rendered.pele,item.images,page.split('/').pop())
          variants.set(item.images,data.note)
        }
        const body=await seal(variants.get(item.images),item.recipient)
        if(await savedStamp(space,page,source)!==next||!current()||!permits(item,prior))return
        await post('update',{note,id:item.id,revision:item.revision,body})
        if(current()&&permits(item,prior))bind({...item,revision:item.revision+1},next)
      }catch{failed=true}
    }
    if(failed)throw Error('sync')
  }).catch(()=>{
    client.ui.flashNotification(english?'Could not sync shared notes. Review the link before retrying.':'分享同步未完成，請核對連結與筆記。','warning')
  }).finally(()=>{if(latest.get(client)===job)latest.delete(client)})
}

export async function openShare(client,page,source,html,pele,english=false,links,available,renderPage){
  const tr=(zh,en)=>english?en:zh
  const space=client.space,originSpace=spaceName()
  const theme={'jonas-notes':'PixelSpace','clay-notes':'CorgiSpace'}[originSpace]
  if(!theme||!crypto.subtle||client.isReadOnlyMode())throw Error('unsupported')
  const note=await hash(enc.encode(page)),guarded=await liveScope(page)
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
    ?tr('同一瀏覽工作階段核對前一版本後更新。複製分頁可能繼承授權。跨裝置或版本不符時請撤銷並重新建立。','Only verified saves in this session update the link. Duplicated tabs may inherit access. Recreate after switching devices or a version mismatch.')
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
    const [legacy,protectedList]=await Promise.all([api('list'),api('list',{note:guarded})])
    const links=[...legacy.links.map(item=>({...item,scope:note})),
      ...protectedList.links.map(item=>({...item,scope:guarded}))]
    list.replaceChildren()
    if(!links.length)list.textContent=tr('尚無分享','No active links')
    const ordered=links.slice().sort((a,b)=>a.expires-b.expires)
    const filter=document.createElement('select')
    filter.setAttribute('aria-label',tr('分享篩選','Filter links'))
    for(const text of [tr('全部','All'),tr('同步','Live'),tr('快照','Snapshot'),tr('一天內到期','Expires within 24h')]){
      const option=document.createElement('option')
      option.textContent=text
      filter.append(option)
    }
    if(links.length)list.append(filter)
    filter.onchange=()=>{
      ordered.forEach((item,i)=>{
        list.children[i+1].hidden=![true,item.live,!item.live,item.expires<=Date.now()/1000+86400][filter.selectedIndex]
      })
    }
    for(const item of ordered){
      const row=document.createElement('div'),revoke=document.createElement('button')
      row.textContent=(item.live?tr('同步 · ','Live · '):tr('快照 · ','Snapshot · '))+tr('到期 ','Expires ')+new Date(item.expires*1000).toLocaleString()
      if(item.expires<=Date.now()/1000+86400)row.prepend(tr('即將到期 · ','Expiring · '))
      if(item.live&&item.scope===note)row.append(tr(' · 舊版，請撤銷後重建',' · Legacy, revoke and recreate'))
      else if(item.live&&!readBinding(item))row.append(tr(' · 目前工作階段未授權',' · Not linked in this session'))
      revoke.type='button'
      revoke.textContent=tr('撤銷','Revoke')
      revoke.onclick=async()=>{
        if(!window.confirm(tr('立即停用此分享連結？','Revoke this link now?')))return
        revoke.disabled=true
        try {
          await api('revoke',{id:item.id,note:item.scope})
          if(item.live)forget(item)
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
  const origin=document.activeElement
  function shareEscape(event){
    if(event.key!=='Escape'||event.isComposing||!dialog.open||!dialog.contains(document.activeElement))return
    event.preventDefault()
    event.stopPropagation()
    if(!busy)dialog.close()
  }
  window.addEventListener('keydown',shareEscape,true)
  dialog.onclose=()=>{
    window.removeEventListener('keydown',shareEscape,true)
    revision++;serial++;dialog.remove()
    if(client.currentName()!==page)return
    if(origin?.isConnected&&origin.getClientRects().length)origin.focus({preventScroll:true})
    else client.editorView.focus()
  }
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
      const stamp=recipient?await savedStamp(space,page,source):null
      if(!valid()||draft!==prepared||recipient&&!stamp)return invalidate()
      const out=await api('create',{note:recipient?guarded:note,ttl,body,key,recipient,images:draft.images})
      if(recipient&&sameSpace()){
        try{bind({id:out.id,note:guarded,revision:0},stamp)}
        catch{
          await api('revoke',{note:guarded,id:out.id})
          throw Error('storage')
        }
      }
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


// Authored diagrams never enter the document as markup. Build an allowlisted
// XML image from an inert template, then display exclusively via <img>.
const figureSelector='pre[data-lang="svg"],pre[data-lang="html-diagram"]'
const svgNS='http://www.w3.org/2000/svg'
const htmlNS='http://www.w3.org/1999/xhtml'
const vectorTags=new Set('svg g path rect line circle ellipse polyline polygon text tspan title desc defs marker linearGradient radialGradient stop clipPath style'.split(' '))
const vectorAttrs=new Set('viewBox preserveAspectRatio x y x1 y1 x2 y2 dx dy r rx ry cx cy fx fy width height d points fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity transform text-anchor dominant-baseline alignment-baseline font-size font-weight font-family font-style letter-spacing marker-start marker-mid marker-end refX refY markerWidth markerHeight markerUnits orient gradientUnits gradientTransform offset stop-color stop-opacity clip-path vector-effect'.split(' '))
const layoutTags=new Set('style div span p strong b i em small section article main header footer aside h1 h2 h3 h4 h5 h6 ul ol li br hr pre code table thead tbody tr td th sub sup'.split(' '))
function figureCheck(ok){if(!ok)throw Error('diagram')}
function localPaint(value){
  const rest=value.replace(/url\(\s*#[\w-]+\s*\)/gi,'').replace(/@(keyframes|media)\b/gi,'')
  figureCheck(!/\\|\/\*|@|(?:url|src|image|image-set|paint|element|expression)\s*\(|javascript:|https?:|data:|blob:|[<>]/i.test(rest))
}
function figureXML(lang,source,dark){
  figureCheck(['svg','html-diagram'].includes(lang)&&source.length<=64000&&source.trim()&&!/^\s*(?:~~~|\x60\x60\x60)|\$\{|<\?|<!doctype/i.test(source)&&!/(?:^|\n)[ \t]*(?:~~~|\x60\x60\x60)/.test(source))
  const svg=lang==='svg'
  const template=document.createElement('template')
  template.innerHTML=source.trim()
  const root=document.createElementNS(svgNS,'svg')
  let count=0
  function copy(node,depth=0){
    figureCheck(depth<48&&++count<1500)
    if(node.nodeType===3)return document.createTextNode(node.data)
    if(node.nodeType===8)return document.createTextNode('')
    const tag=node.localName
    figureCheck(node.namespaceURI===(svg?svgNS:htmlNS)&&(svg?vectorTags:layoutTags).has(tag))
    const el=document.createElementNS(svg?svgNS:htmlNS,tag)
    for(const attr of node.attributes){
      const {name,value}=attr
      if(svg&&name==='xmlns'&&value===svgNS)continue
      figureCheck(['class','id','style','aria-label','role'].includes(name)||(svg?vectorAttrs.has(name):['data-height','colspan','rowspan'].includes(name)))
      localPaint(value)
      el.setAttribute(name,value)
    }
    if(tag==='style')localPaint(node.textContent)
    for(const child of node.childNodes)el.append(copy(child,depth+1))
    return el
  }
  let w=960,h=540
  if(svg){
    const node=template.content.firstElementChild
    figureCheck(node?.localName==='svg'&&template.content.childNodes.length===1)
    const clean=copy(node)
    const box=clean.getAttribute('viewBox')
    if(box){
      const nums=box.trim().split(/[\s,]+/).map(Number)
      figureCheck(nums.length===4&&nums.every(Number.isFinite))
      w=nums[2];h=nums[3]
    }else{
      w=Number(clean.getAttribute('width')||960)
      h=Number(clean.getAttribute('height')||540)
      clean.setAttribute('viewBox','0 0 '+w+' '+h)
    }
    for(const a of clean.attributes)root.setAttribute(a.name,a.value)
    root.append(...clean.childNodes)
  }else{
    const body=document.createElementNS(htmlNS,'div')
    body.setAttribute('style','box-sizing:border-box;width:100%;height:100%;overflow:hidden;font:24px/1.45 system-ui,sans-serif')
    for(const node of template.content.childNodes)body.append(copy(node))
    figureCheck(body.querySelector(':scope > :not(style)'))
    h=Number(body.querySelector('[data-height]')?.getAttribute('data-height')||540)
    const fo=document.createElementNS(svgNS,'foreignObject')
    fo.setAttribute('width','960')
    fo.setAttribute('height',String(h))
    fo.append(body)
    root.append(fo)
    root.setAttribute('viewBox','0 0 960 '+h)
  }
  figureCheck(w>=1&&h>=1&&w<=8192&&h<=8192&&w/h<=16&&h/w<=8)
  const scale=2160/Math.max(w,h)
  root.setAttribute('width',String(Math.round(w*scale)))
  root.setAttribute('height',String(Math.round(h*scale)))
  const palette=document.createElementNS(svgNS,'style')
  palette.textContent=':root{--bg:'+(dark?'#171b23':'#ffffff')+';--fg:'+(dark?'#e7edf8':'#172435')+';--accent:'+(dark?'#75ddd0':'#087c73')+';background:var(--bg);color:var(--fg);fill:var(--fg)}text{font-family:system-ui,sans-serif}'
  root.prepend(palette)
  return new XMLSerializer().serializeToString(root)
}
function figureDark(){
  const rgb=getComputedStyle(document.body).color.match(/\d+/g)
  return !!rgb&&Number(rgb[1])>148
}
function figureURL(xml){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)}
async function figurePNG(xml){
  const image=new Image()
  image.src=figureURL(xml)
  await image.decode()
  const canvas=document.createElement('canvas')
  canvas.width=image.naturalWidth
  canvas.height=image.naturalHeight
  const ctx=canvas.getContext('2d')
  ctx.drawImage(image,0,0)
  return canvas.toDataURL('image/png')
}
function figureCode(pre){
  const clone=pre.cloneNode(true)
  clone.querySelectorAll('br').forEach(b=>b.replaceWith('\n'))
  return clone.textContent.replaceAll('\u00a0',' ')
}
async function frozenFigures(tree,{keepSource=false}={}){
  let missing=0
  for(const pre of tree.querySelectorAll(figureSelector)){
    const source=figureCode(pre)
    try{
      const img=new Image()
      img.alt=pre.dataset.lang
      img.className='diagram'
      img.src=await figurePNG(figureXML(pre.dataset.lang,source,figureDark()))
      pre.replaceWith(img)
    }catch(error){
      // Only local export has a confirmation step for including raw source.
      if(!keepSource)throw error
      pre.textContent=source
      missing++
    }
  }
  return missing
}
export function readFigures(article,en){
  for(const pre of article.querySelectorAll(figureSelector)){
    const host=document.createElement('div')
    mountFigure(host,pre.dataset.lang,figureCode(pre),en)
    pre.replaceWith(host)
  }
}


let figureObserver
function figureRef(client,host,lang,source){
  const view=client.editorView,doc=view.state.doc,page=client.currentName()
  const line=doc.lineAt(view.posAtDOM(host,0))
  const fence=line.text.trim().match(/^(\x60{3,}|~{3,})(svg|html-diagram)$/)
  if(!fence||fence[2]!==lang||client.isReadOnlyMode())return
  for(let n=line.number+1;n<=doc.lines;n++){
    const end=doc.line(n)
    if(end.text.trim()!==fence[1])continue
    const from=line.to+1,to=end.from
    if(doc.sliceString(from,to).trim()!==source.trim())return
    const current=()=>view===client.editorView&&view.state.doc===doc&&page===client.currentName()&&!client.isReadOnlyMode()
    return {current,apply:code=>view.dispatch({changes:{from,to,insert:code.trim()+'\n'},userEvent:'input.diagram'}),
      select:()=>view.dispatch({selection:{anchor:line.from,head:end.to},scrollIntoView:true})}
  }
}
export function mountFigure(host,lang,source,en=false,client,launch){
  const tr=(zh,eng)=>en?eng:zh
  const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e}
  const label=lang==='svg'?'SVG':'HTML + CSS'
  host.className='jes-figure'
  host.contentEditable='false'
  const ui=host.attachShadow({mode:'open'})
  const css=el('style',[
    ':host{display:block;white-space:normal;position:relative;margin:10px 0;font:14px/1.45 system-ui;color:var(--root-color,inherit)}',
    'img{display:block;width:100%;height:auto;max-height:66vh;object-fit:contain;cursor:zoom-in}',
    '.box{position:relative;border:1px solid #8884;border-radius:12px;overflow:hidden;background:var(--root-background-color,white)}',
    'button,summary{cursor:pointer;list-style:none;background:var(--root-background-color,white);color:inherit;border:1px solid #8885;border-radius:8px;padding:6px 11px;font:inherit}',
    'button:hover,summary:hover{background:color-mix(in srgb,var(--root-background-color,white) 85%,#888)}',
    'summary{font-size:18px;line-height:1}details{position:absolute;right:9px;top:9px;z-index:4;text-align:right}summary::-webkit-details-marker{display:none}',
    'nav{display:grid;min-width:150px;padding:5px;background:var(--root-background-color,white);border:1px solid #8884;border-radius:12px;box-shadow:0 4px 20px #0002}nav button{text-align:left;border:none}',
    'dialog{color:inherit;background:var(--root-background-color,white);width:min(1100px,92vw);padding:14px;box-sizing:border-box;border:1px solid #8884;border-radius:14px}dialog::backdrop{background:#10182999}',
    'dialog.full{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border-radius:0}header{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px}strong{margin-right:auto}',
    'section:fullscreen{background:var(--root-background-color,white);max-height:none}section{overflow:auto;max-height:70dvh}.full section{max-height:88dvh}section img{max-height:none;max-width:none;cursor:auto}textarea{font:14px/1.5 monospace;width:100%;height:28vh;box-sizing:border-box;color:inherit;background:#8881;border:1px solid #8885;border-radius:8px;padding:10px}output{display:block;padding:8px;white-space:normal}'
  ].join('\n'))
  const box=el('div'),menu=el('details'),nav=el('nav'),summary=el('summary','⋯'),status=el('output')
  box.className='box'
  summary.setAttribute('aria-label',tr('圖形選單','Diagram menu'))
  menu.append(summary)
  if(!client)menu.append(nav)
  ui.append(css,box,menu,status)
  for(const name of ['mousedown','pointerdown','click','keydown'])ui.addEventListener(name,e=>e.stopPropagation())
  const invalid=tr('圖形無法顯示，請檢查語法並移除外部資源或不支援的標籤。','Check diagram syntax and remove unsupported tags or resources.')
  const stale=tr('筆記已變更，請重新開啟圖形。','Note changed. Reopen the diagram.')
  function button(name,fn){
    const b=el('button',name)
    b.type='button'
    b.onclick=async()=>{menu.open=false;const owner=b.getRootNode().host;if(owner?.popover)owner.hidePopover();try{await fn()}catch{status.textContent=tr('無法完成操作，請檢查圖形與瀏覽器支援。','Operation failed. Check the diagram and browser support.')}}
    return b
  }
  const image=xml=>{
    const i=el('img')
    i.alt=label
    i.src=figureURL(xml)
    return i
  }
  const xml=()=>figureXML(lang,source,figureDark())
  function show(dialog){
    const owner=el('div')
    owner.className='jes-figure-overlay'
    const shadow=owner.attachShadow({mode:'open'})
    shadow.append(css.cloneNode(true),dialog)
    ;(host.closest('dialog')||document.body).append(owner)
    dialog.onclose=()=>owner.remove()
    dialog.showModal()
  }
  function zoom(){
    const img=image(xml()),dialog=el('dialog'),head=el('header'),screen=el('section')
    const percent=el('span','100%')
    let scale=100
    const resize=amount=>{scale=Math.max(25,Math.min(500,scale+amount));percent.textContent=scale+'%';img.style.width=scale+'%'}
    head.append(el('strong',label),button('−',()=>resize(-25)),percent,button('+',()=>resize(25)),
      button(tr('全螢幕','Full screen'),async()=>{
        if(document.fullscreenElement)await document.exitFullscreen()
        else if(document.fullscreenEnabled&&screen.requestFullscreen)await screen.requestFullscreen()
        else dialog.classList.toggle('full')
      }),button(tr('關閉','Close'),()=>dialog.close()))
    screen.append(img)
    dialog.append(head,screen)
    show(dialog)
  }
  function render(){
    try{
      const img=image(xml())
      img.onclick=zoom
      img.onerror=()=>{status.textContent=invalid}
      box.replaceChildren(img)
      status.textContent=''
    }catch{status.textContent=invalid}
  }
  render()
  host.addEventListener('jes-redraw',render)
  if(!figureObserver){
    figureObserver=new MutationObserver(()=>{
      document.querySelectorAll('.jes-figure').forEach(el=>el.dispatchEvent(new Event('jes-redraw')))
    })
    figureObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-sb-theme']})
  }
  menu.onmousedown=e=>e.preventDefault()
  menu.ontoggle=()=>{if(menu.open&&!client)summary.focus()}
  menu.onfocusout=e=>{if(!menu.contains(e.relatedTarget))menu.open=false}
  nav.append(button(tr('放大檢視','Zoom'),zoom))
  if(client){
    // CodeMirror may replace the widget while the menu is open.
    let captured
    summary.onclick=event=>{
      event.preventDefault()
      captured=figureRef(client,host,lang,source)
      const rect=summary.getBoundingClientRect()
      const owner=el('div')
      owner.className='jes-figure-actions'
      owner.popover='auto'
      owner.style.cssText='position:fixed;margin:0;padding:0;border:0;background:transparent;inset:auto;max-height:90vh;overflow:auto'
      owner.style.left=Math.max(6,Math.min(innerWidth-185,rect.right-170))+'px'
      owner.style.top=Math.max(6,Math.min(innerHeight-220,rect.bottom+4))+'px'
      owner.attachShadow({mode:'open'}).append(css.cloneNode(true),nav)
      document.body.append(owner)
      owner.addEventListener('toggle',e=>{if(e.newState==='closed')owner.remove()})
      owner.showPopover()
    }
    function target(){
      const ref=captured?.current()?captured:null
      if(!ref)client.ui.flashNotification(stale,"warning")
      return ref
    }
    nav.append(button(tr('編輯原始碼','Edit source'),async()=>{
      const ref=target()
      if(!ref)return
      const dialog=el('dialog'),head=el('header'),field=el('textarea'),screen=el('section'),error=el('output')
      field.value=source
      field.spellcheck=false
      field.setAttribute('aria-label',label)
      let ticket=0
      const preview=async()=>{
        const n=++ticket
        try{
          const img=image(figureXML(lang,field.value,figureDark()))
          await img.decode()
          if(ticket!==n)return false
          screen.replaceChildren(img)
          error.textContent=''
          return true
        }catch{if(ticket===n){screen.replaceChildren();error.textContent=invalid}return false}
      }
      field.oninput=preview
      head.append(el('strong',label),button(tr('取消','Cancel'),()=>dialog.close()),button(tr('套用','Apply'),async()=>{
        if(!await preview())return
        if(!ref.current()){error.textContent=stale;return}
        dialog.close()
        ref.apply(field.value)
      }))
      dialog.append(head,field,error,screen)
      show(dialog)
      field.focus()
      await preview()
    }))
    if(typeof launch==='function')nav.append(button(tr('用 Codex 修改','Edit with Codex'),async()=>{
      const ref=target()
      if(!ref)return
      await launch()
      const studio=document.getElementById('sb-codex')
      if(!ref.current()){status.textContent=stale;return}
      if(!studio?.prepareDiagram?.()){
        client.ui.flashNotification(tr('請先完成目前的 Codex 操作，並確認側欄支援圖形編輯。','Finish the current action and check Codex support.'),'warning')
        return
      }
      ref.select()
    }))
  }
  for(const type of ['SVG','PNG'])nav.append(button(tr('下載 ','Download ')+type,async()=>{
    const a=el('a')
    a.download='diagram.'+type.toLowerCase()
    a.href=type==='SVG'?figureURL(xml()):await figurePNG(xml())
    a.click()
  }))
}

export function readGroovy(article){
  for(const pre of article.querySelectorAll('pre[data-lang]')){
    if(!groovyLang.test(pre.dataset.lang))continue
    const code=document.createElement('code')
    code.className='language-'+pre.dataset.lang
    code.textContent=figureCode(pre)
    pre.replaceChildren(code)
  }
}
export function colorGroovy(article){
  for(const pre of article.querySelectorAll('pre[data-lang]')){
    if(!groovyLang.test(pre.dataset.lang))continue
    const code=pre.querySelector('code')
    if(!code)continue
    if(!code.children.length)paintGroovy(code)
    else for(const line of code.children)paintGroovy(line)
  }
}

// Scan fences only as far as the visible ranges need. Retain the cursor for
// downward scrolling and discard it when CodeMirror replaces the document.
function groovyIndex(doc){
  const lines=doc.iterLines(),sections=[]
  let pos=0,fence,start
  function close(end){
    if(start!=null&&end>start&&end-start<=100000)sections.push({start,end})
    start=fence=undefined
  }
  function scan(to){
    // Finish a visible Groovy block for multiline tokens, but never chase
    // an unterminated fence beyond the per-block highlighting limit.
    while(pos<doc.length&&(pos<to||(start!=null&&pos-start<=100000))){
      const line=lines.next().value
      const next=pos+line.length+1
      const m=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line)
      if(m){
        if(!fence){
          fence=m[1]
          if(groovyLang.test(m[2].trim().split(/\s+/)[0]))start=next
        }else if(m[1].startsWith(fence)&&!m[2].trim())close(pos)
      }
      pos=next
    }
    if(pos>=doc.length)close(doc.length)
  }
  return function* visible(from,to){
    scan(to)
    let lo=0,hi=sections.length
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(sections[mid].end<=from)lo=mid+1
      else hi=mid
    }
    for(let i=lo;i<sections.length&&sections[i].start<to;i++){
      const section=sections[i]
      if(!section.tokens){
        const {start,end}=section
        const spans=section.tokens=[]
        groovyTokens(doc.sliceString(start,end),(a,b,k)=>spans.push([start+a,start+b,k]))
      }
      yield* section.tokens
    }
  }
}

// Highlight visible ranges without rewriting CodeMirror's editable DOM.
export function mountGroovy(view,signal){
  if(!globalThis.Highlight||!CSS.highlights||signal.aborted)return
  let frame,doc,typing,queued,visible
  const active=new Map()
  function clear(){
    for(const [name,h] of active)if(CSS.highlights.get(name)===h)CSS.highlights.delete(name)
    active.clear()
  }
  function refresh(){
    frame=0
    clear()
    if(signal.aborted||!view.contentDOM.isConnected||view.composing)return
    if(doc!==view.state.doc){
      doc=view.state.doc
      visible=groovyIndex(doc)
    }
    for(const {from,to} of view.visibleRanges){
      for(const [a,b,kind] of visible(from,to)){
        if(a>=to)break
        if(b<=from)continue
        const left=view.domAtPos(Math.max(a,from),1),right=view.domAtPos(Math.min(b,to),-1)
        const range=document.createRange()
        range.setStart(left.node,left.offset)
        range.setEnd(right.node,right.offset)
        const name='ps-groovy-'+kind
        if(!active.has(name))active.set(name,new Highlight())
        active.get(name).add(range)
      }
    }
    for(const [name,h] of active)CSS.highlights.set(name,h)
  }
  const schedule=()=>{
    const next=view.state.doc
    // Coalesce edits without delaying scroll updates for a stable document.
    if(doc && doc!==next && next.length>32768){
      if(queued===next)return
      clear()
      clearTimeout(typing)
      cancelAnimationFrame(frame)
      frame=0
      queued=next
      typing=setTimeout(()=>{
        queued=undefined
        if(!signal.aborted)frame=requestAnimationFrame(refresh)
      },350)
      return
    }
    clearTimeout(typing)
    queued=undefined
    if(!frame)frame=requestAnimationFrame(refresh)
  }
  view.contentDOM.addEventListener('compositionend',schedule,{signal})
  const observer=new MutationObserver(schedule)
  observer.observe(view.contentDOM,{childList:true,characterData:true,subtree:true})
  signal.addEventListener('abort',()=>{
    observer.disconnect()
    clearTimeout(typing)
    cancelAnimationFrame(frame)
    clear()
  },{once:true})
  schedule()
}

export {toggleLists as readToggles}
