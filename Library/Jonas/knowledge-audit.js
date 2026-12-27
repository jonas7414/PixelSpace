// On demand, local and read only. The Core parser supplies source offsets.
// Never expand directives, render Markdown, or evaluate content during a scan.
const maxPage=256*1024,maxTotal=8*1024*1024
const isNote=path=>path.endsWith('.md')
const media=/\.(?:png|jpe?g|gif|webp|svg|avif|heic|bmp|pdf|mp[34]|m4a|ogg|webm|wav|mov|docx?|xlsx?|pptx?|odt|zip|csv|txt)$/i
const ensure=ok=>{if(!ok)throw Error('unavailable')}
const leaf=path=>path.slice(path.lastIndexOf('/')+1)
export function eligible(path){
  return typeof path==='string'&&path.length<=900&&!/\.[A-Za-z0-9]+\.md$/.test(path)&&!/[:\\?#%\x00-\x1f\x7f]|\.(?:psbin|plug\.js)$/i.test(path)&&
    path.split('/').every(part=>part&&part===part.trim()&&
      !/^[._]|^(?:library|config|ps-recycle|@eadir|databases|workspaceTransfers|home|index|settings|system|templates?|模板)(?:\.md)?$/i.test(part))
}
export function folderPrefix(value){
  if(value==='')return ''
  const path=value.replace(/\/$/,'')
  ensure(eligible(path))
  return path+'/'
}
function scanTree(text,tree){
  ensure(tree?.type==='Document')
  const links=[],prose=[]
  let offset=0,truncated=false
  const pending=[tree]
  while(pending.length){
    const {type,from,to,children=[]}=pending.pop()
    if(!type)continue
    const wiki=type==='WikiLink'||type==='Image'&&children.some(child=>child.type==='WikiLink')
    const link=wiki||type==='Link'||type==='Image'
    if(link||/^(?:FrontMatter|FencedCode|CodeBlock|InlineCode|URL|Autolink|NakedURL|HTML.*|Comment.*|Lua.*|Template.*|Escape|LinkReference)$/.test(type)){
      ensure(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&from>=offset&&from<=to&&to<=text.length)
      if(from>offset)prose.push([offset,from])
      offset=to
      if(link){
        const inner=children.find(c=>c.type==='WikiLink')?.children||children
        const target=inner.find(c=>c.type===(wiki?'WikiLinkPage':'URL'))
        if(target&&links.length<2000)links.push({raw:text.slice(target.from,target.to),wiki,pos:from})
        else truncated=true
      }
    }else for(let i=children.length-1;i>=0;i--)pending.push(children[i])
  }
  if(offset<text.length)prose.push([offset,text.length])
  return {links,prose,truncated}
}
function resolve(raw,wiki,path,known,names){
  if(raw.length>1024||/^(?:[a-z][a-z0-9+.-]*:|\/\/|\^)/i.test(raw))return
  let target=raw.replace(/^<|>$/g,'').split(/[?#$]|@(?:\d|[Ll]\d)/,1)[0].trim()
  if(!wiki){
    try{target=decodeURIComponent(target)}catch{return}
    if(!target||target.startsWith('/'))return
    const dir=path.split('/').slice(0,-1)
    for(const part of target.split('/')){
      if(part==='..'){if(!dir.length)return;dir.pop()}
      else if(part!=='.')dir.push(part)
    }
    target=dir.join('/')
  }
  if(!eligible(target))return
  const key=known.has(target)||/\.[a-z0-9]+$/i.test(target)?target:target+'.md'
  if(known.has(key))return {path:key}
  if(wiki){
    const options=names.get(leaf(key).toLowerCase())||[]
    if(options.length>100)return {ambiguous:true}
    const suffix='/'+key.toLowerCase()
    const hits=options.filter(n=>('/'+n.toLowerCase()).endsWith(suffix))
    if(hits.length>1)return {ambiguous:true}
    if(hits.length===1)return {path:hits[0]}
  }
  return {missing:target}
}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const word=c=>!!c&&/[a-z0-9_]/i.test(c)
export function analyze(pages,paths,attachments){
  const result={empty:[],isolated:[],broken:[],duplicate:[],attachment:[],mention:[],capped:false}
  const add=(key,path,other,pos)=>{
    if(result[key].length<250)result[key].push({path,other,pos})
    else result.capped=true
  }
  const known=new Set(paths),names=new Map(),linked=new Set(),bodies=new Map(),titles=new Map()
  for(const path of known){
    const name=leaf(path).toLowerCase()
    if(!names.has(name))names.set(name,[])
    names.get(name).push(path)
  }
  for(const {path} of pages){
    const name=leaf(path).toLowerCase(),title=name.slice(0,-3)
    if(names.get(name)?.length===1&&title.length>=2&&title.length<=80)titles.set(title,path)
  }
  const patterns=[...titles.keys()].sort((a,b)=>b.length-a.length).map(escape)
  let examined=0
  const mention=patterns.length?new RegExp(patterns.join('|'),'giu'):null
  for(const {path,text,tree,parsed} of pages){
    const body=text.trim()
    if(!body)add('empty',path)
    else if(bodies.has(body))add('duplicate',path,bodies.get(body))
    else bodies.set(body,path)
    const {links,prose,truncated}=parsed||scanTree(text,tree)
    if(truncated)result.capped=true
    for(const link of links){
      const hit=resolve(link.raw,link.wiki,path,known,names)
      if(hit?.missing)add('broken',path,hit.missing,link.pos)
      if(hit?.ambiguous)result.capped=true
      if(hit?.path&&hit.path!==path){
        linked.add(hit.path)
        if(isNote(hit.path))linked.add(path)
      }
    }
    if(!mention)continue
    const seen=new Set()
    for(const [from,to] of prose){
      if(result.mention.length>=250||examined>=100000){result.capped=true;break}
      // Reuse the title matcher instead of cloning it for each prose
      // range. A separate slice keeps matches inside the parser's bounds.
      const chunk=text.slice(from,to)
      mention.lastIndex=0
      let match
      while((match=mention.exec(chunk))!==null){
        if(++examined>100000){result.capped=true;break}
        const value=match[0],other=titles.get(value.toLowerCase()),pos=from+match.index
        if(!other||other===path||seen.has(other)||word(value[0])&&word(text[pos-1])||word(value.at(-1))&&word(text[pos+value.length]))continue
        seen.add(other)
        add('mention',path,other,pos)
        if(result.mention.length>=250){result.capped=true;break}
      }
    }
  }
  for(const {path,text} of pages)if(text.trim()&&!linked.has(path))add('isolated',path)
  for(const path of attachments)if(!linked.has(path))add('attachment',path)
  return result
}
function inventory(client,files){
  const pages=client.ui?.viewState?.allPages
  ensure(client.fullIndexCompleted&&client.pageListSource==='index'&&Array.isArray(pages))
  const hidden=new Set(pages.filter(p=>p.pageDecoration?.hide===true).map(p=>p.name+'.md'))
  hidden.add(client.getIndexRef().path)
  return new Map(files.filter(f=>eligible(f.name)&&!hidden.has(f.name)&&['rw','ro'].includes(f.perm)).map(f=>[f.name,f]))
}
const stamp=f=>f&&[f.size,f.lastModified,f.perm].join('/')
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('')
function readable(client,path,result){
  return result.meta?.name+'.md'===path&&['rw','ro'].includes(result.meta.perm)&&typeof result.text==='string'&&
    result.text.length<=maxPage&&!(client.currentPath?.()===path&&(client.unsavedChanges||client.ui?.viewState?.unsavedChanges))
}
export async function originInventory(response,spacePath){
  ensure(spacePath&&response.status===200&&response.headers.get('X-Space-Path')===spacePath)
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let size=0,text=''
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      size+=value.byteLength
      ensure(size<=maxTotal)
      text+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
  const files=JSON.parse(text+decoder.decode())
  ensure(Array.isArray(files))
  return files
}
export function verifyMeta(response,file,version){
  const h=response.headers
  ensure(response.status===200&&['rw','ro'].includes(file.perm)&&h.get('X-Permission')===file.perm&&
    h.get('X-Content-Length')===String(file.size)&&h.get('X-Last-Modified')===String(file.lastModified))
  const etag=h.get('ETag')||''
  ensure(/^"sha256:[a-f0-9]{64}"$/.test(etag))
  if(isNote(file.name))ensure(etag==='"sha256:'+version+'"')
}
export async function collectAudit(client,folder,active,listOrigin){
  const prefix=folderPrefix(folder),space=client.space
  const guard=()=>ensure(active()&&space===client.space)
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  guard()
  const [files,localFiles]=await Promise.all([listOrigin(),call('space.listFiles')])
  const initial=inventory(client,files),local=inventory(client,localFiles)
  guard()
  const scope=[...initial.keys()].filter(p=>p.startsWith(prefix)).sort()
  const notes=scope.filter(isNote),mediaPaths=scope.filter(p=>media.test(p))
  const current=path=>stamp(initial.get(path))===stamp(local.get(path))
  const attachments=mediaPaths.slice(0,500).filter(current),pages=[],versions=new Map()
  let spent=0
  for(let i=0;i<Math.min(notes.length,200);i+=4){
    guard()
    const rows=await Promise.all(notes.slice(i,i+4).map(async path=>{
      const f=initial.get(path)
      if(!current(path)||!Number.isSafeInteger(f.size)||f.size<0||f.size>maxPage||spent+f.size>maxTotal)return
      spent+=f.size
      try{
        const result=await space.readPage(path.slice(0,-3))
        guard()
        ensure(readable(client,path,result)&&result.meta.perm===f.perm)
        // CodeMirror normalizes both line endings to LF. The native parser
        // drops CR, so normalize first and keep the raw text for the ETag.
        const text=result.text.replace(/\r\n?/g,'\n')
        const actual=new TextEncoder().encode(result.text).length
        spent+=Math.max(0,actual-f.size)
        ensure(actual<=maxPage&&spent<=maxTotal)
        const parsed=scanTree(text,await call('markdown.parseMarkdown',text))
        versions.set(path,await hash(result.text))
        return {path,text,parsed}
      }catch{return}
    }))
    pages.push(...rows.filter(Boolean))
  }
  guard()
  const [latestFiles,latestLocal]=await Promise.all([listOrigin(),call('space.listFiles')])
  guard()
  const latest=inventory(client,latestFiles),cached=inventory(client,latestLocal)
  const checkedMeta=new Map()
  for(const path of [...versions.keys(),...attachments]){
    const meta=initial.get(path)
    ensure(stamp(meta)===stamp(latest.get(path))&&stamp(meta)===stamp(cached.get(path)))
    checkedMeta.set(path,meta)
  }
  // Existing hidden destinations must not surface as supposedly broken links.
  // Only scanned pages and allowed media can become actionable results.
  const groups=analyze(pages,files.filter(f=>eligible(f.name)).map(f=>f.name),attachments)
  return {groups,versions,checkedMeta,checked:pages.length,total:notes.length,attachmentCount:attachments.length,
    attachmentTotal:mediaPaths.length,partial:groups.capped||pages.length!==notes.length||attachments.length!==mediaPaths.length}
}

function node(tag,text,cls){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  if(cls)el.className=cls
  return el
}
export async function openAudit(client,en){
  if(document.querySelector('#jsd-audit[open]'))return
  const tr=(zh,eng)=>en?eng:zh
  const title=tr('知識庫健康報告','Knowledge audit')
  const dialog=node('dialog',null,'jsd jwk-files')
  dialog.id='jsd-audit'
  dialog.setAttribute('aria-label',title)
  dialog.style.overflowWrap='anywhere'
  const cfg=client.bootConfig,space=client.space,owner=cfg?.shareOwnerId,base=document.baseURI
  const spacePath=cfg?.spaceFolderPath
  const root=new URL(base),cancel=new AbortController(),{signal}=cancel
  const same=()=>space===client.space&&cfg===client.bootConfig&&cfg.spaceFolderPath===spacePath&&owner===cfg?.shareOwnerId&&document.baseURI===base&&
    root.origin===location.origin&&/^\/(?:jonas-notes|clay-notes)\/$/.test(root.pathname)&&location.pathname.startsWith(root.pathname)
  ensure(same()&&owner&&spacePath)
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  const results=node('section'),status=node('p')
  status.setAttribute('role','status')
  const folder=node('input')
  folder.name='folder'
  folder.maxLength=900
  folder.placeholder=tr('資料夾，留空掃描全站','Folder, blank for whole Space')
  folder.setAttribute('aria-label',folder.placeholder)
  folder.style.maxWidth='100%'
  const labels={
    mention:tr('未連結提及','Unlinked mentions'),broken:tr('疑似失效連結','Possibly broken links'),
    duplicate:tr('疑似重複筆記','Possible duplicates'),empty:tr('空白筆記','Empty notes'),
    isolated:tr('孤立筆記','Isolated notes'),attachment:tr('未找到引用的附件','Attachments with no detected references')
  }
  let generation=0,busy=false
  const active=id=>generation===id&&dialog.open&&dialog.isConnected&&same()
  function invalidate(){
    ++generation
    results.replaceChildren()
    status.textContent=''
  }
  function dispose(){
    invalidate()
    cancel.abort()
    dialog.remove()
  }
  async function identity(){
    ensure(same()&&navigator.onLine)
    const res=await fetch(root.pathname+'.config',{credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json, text/event-stream;q=0'},signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])})
    ensure(res.status===200)
    const current=await res.json()
    ensure(same()&&current.shareOwnerId===owner&&current.spaceFolderPath===cfg.spaceFolderPath)
  }
  // The fixed Core's event-stream route leaves these reads to the network.
  async function origin(path){
    ensure(same()&&navigator.onLine)
    const headers={Accept:'application/octet-stream, text/event-stream;q=0','X-Sync-Mode':'true'}
    if(path)headers['X-Get-Meta']='true'
    const suffix=path?'/'+path.split('/').map(encodeURIComponent).join('/'):''
    const response=await fetch(root.pathname+'.fs'+suffix,{headers,cache:'no-store',credentials:'same-origin',
      redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
    ensure(same()&&navigator.onLine)
    return response
  }
  const listOrigin=async()=>originInventory(await origin(),spacePath)
  function button(action,text,fn){
    const b=node('button',text)
    b.type='button'
    b.dataset.action=action
    b.style.whiteSpace='normal'
    b.style.maxWidth='100%'
    b.onclick=fn
    return b
  }
  const close=button('close',tr('關閉','Close'),()=>dialog.close())
  const scan=button('scan',tr('開始檢查','Scan'),()=>run(async id=>{
    const input=folder.value.trim()
    ensure(!folder.value||input.length)
    folderPrefix(input)
    await identity()
    const data=await collectAudit(client,input,()=>active(id),listOrigin)
    await identity()
    ensure(active(id))
    render(id,data)
  },true))
  async function run(fn,fresh=false){
    if(!same())return dispose()
    if(busy)return
    if(fresh)invalidate()
    const id=generation
    busy=scan.disabled=folder.disabled=results.inert=true
    dialog.setAttribute('aria-busy','true')
    status.textContent=tr('正在核對…','Checking…')
    try{await fn(id)}catch{
      if(active(id)){
        results.replaceChildren()
        status.textContent=tr('無法確認檔案。請檢查資料夾、連線、權限與索引，更新後再試。','Check folder, network, permissions and index. Scan again.')
      }
    }finally{
      if(!same())dispose()
      busy=scan.disabled=folder.disabled=results.inert=false
      dialog.setAttribute('aria-busy','false')
    }
  }
  async function jump(id,data,path,pos){
    ensure(active(id))
    await identity()
    const [files,remote]=await Promise.all([call('space.listFiles'),listOrigin()])
    const meta=data.checkedMeta.get(path)
    ensure(active(id)&&meta&&stamp(inventory(client,files).get(path))===stamp(meta)&&stamp(inventory(client,remote).get(path))===stamp(meta))
    if(isNote(path)){
      const result=await space.readPage(path.slice(0,-3))
      ensure(active(id)&&readable(client,path,result)&&result.meta.perm===meta.perm&&await hash(result.text)===data.versions.get(path))
      ensure(!client.ui.viewState.allPages.some(p=>p.name+'.md'===path&&p.pageDecoration?.hide))
    }else{
      const meta=await call('space.getFileMeta',path)
      ensure(meta?.name===path&&['ro','rw'].includes(meta.perm)&&media.test(path))
    }
    verifyMeta(await origin(path),meta,data.versions.get(path))
    await identity()
    ensure(active(id)&&inventory(client,files).has(path))
    const ref={path}
    if(pos!=null)ref.details={type:'position',pos}
    dialog.close()
    try{await call('editor.navigate',ref)}catch{
      if(same())await call('editor.flashNotification',tr('無法開啟來源。','Unable to open source.'),'warning')
    }
  }
  function render(id,data){
    const ratio=data.total?Math.floor(data.checked*100/data.total)+'%':'—'
    status.textContent=tr('筆記覆蓋率 ','Note coverage ')+data.checked+'/'+data.total+' ('+ratio+') · '+
      tr('附件清單 ','Attachment inventory ')+data.attachmentCount+'/'+data.attachmentTotal+
      (data.partial?tr(' · 不完整，部分內容被略過、超出上限或連結有歧義。',' · Partial. Skipped content, limits or ambiguous links.'):'')
    const fragment=document.createDocumentFragment()
    for(const [key,title] of Object.entries(labels)){
      const rows=data.groups[key]
      const section=node('details')
      section.dataset.group=key
      section.dataset.count=rows.length
      section.open=key==='mention'
      const summary=node('summary',title+' · '+rows.length)
      summary.style.paddingBlock='9px'
      section.append(summary)
      let offset=0
      const more=button('more',tr('顯示更多','Show more'),append)
      function append(){
        more.remove()
        for(const {path,other,pos} of rows.slice(offset,offset+20)){
          const line=node('div',null,'jsd-row')
          line.append(button('source',path,()=>run(()=>jump(id,data,path,pos))))
          if(other){
            line.append(node('span',key==='duplicate'?'≈':'→'))
            line.append(key==='broken'?node('span',other):button('target',other,()=>run(()=>jump(id,data,other))))
          }
          section.append(line)
        }
        offset+=20
        if(offset<rows.length)section.append(more)
      }
      append()
      fragment.append(section)
    }
    results.replaceChildren(fragment)
  }
  const header=node('div',null,'jsd-row'),controls=node('div',null,'jwk-row')
  header.append(node('strong',title),close)
  controls.append(folder,scan)
  dialog.append(header,controls,node('small',tr(
    '只讀檢查選取範圍，最多 200 篇、每篇 256 KiB、合計 8 MiB。範圍以外的引用可能未計入。請勿依結果直接刪檔。',
    'Read-only scan of the selected scope, up to 200 notes, 256 KiB each and 8 MiB total. Other references may exist. Verify before deleting anything.')),
    status,results)
  dialog.onclose=dispose
  dialog.onkeydown=e=>e.stopPropagation()
  folder.oninput=invalidate
  folder.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)scan.click()}
  window.addEventListener('pagehide',dispose,{signal})
  document.body.append(dialog)
  dialog.showModal()
  folder.focus({preventScroll:true})
}
