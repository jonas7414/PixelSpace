// Inbox captures are inert Markdown files in the current Space. Never use
// external filenames or clipboard text as markup, file paths or network targets.
const check=value=>{if(!value)throw Error('Invalid or stale capture')}
const marker='PixelSpace Clip v1'
const limit=8*1024*1024
const plans=new WeakMap()
const queue=new WeakMap()
const textBytes=new TextEncoder()
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  b=>b.toString(16).padStart(2,'0')).join('')
function cleanURL(value){
  if(!value)return ''
  check(typeof value==='string'&&value.length<=16384&&/^https?:\/\/[^/]/i.test(value)&&!/[\\\s\x00-\x1f\x7f]/.test(value))
  const url=new URL(value)
  check(!url.username&&!url.password&&['https:','http:'].includes(url.protocol))
  url.search=url.hash=''
  check(url.href.length<=2048)
  return url.href
}
function normalize({title='',text='',url=''}){
  check(typeof title==='string'&&typeof text==='string'&&typeof url==='string')
  check(title.length<=180&&text.length<=32000&&!/[\r\n]/.test(title))
  title=title.trim()
  text=text.replace(/\r\n?/g,'\n').trim()
  url=cleanURL(url.trim())
  // Some share sheets duplicate the source URL in the text field.
  if(/^https?:\/\/\S+$/i.test(text)){
    const source=cleanURL(text)
    if(!url||source===url){url=source;text=''}else text=source
  }
  const value=[title,text,url].join('\n')
  check(!/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))
  check(!/(?:space-(?:lua|script|style)|\$\{|<!--|<\s*\/?\s*(?:script|iframe|object|embed|style|svg)\b|api[_ -]?key|bearer\s+\S+|(?:password|secret|access_token|authorization)\s*[:=]|-----BEGIN .*PRIVATE KEY)/i.test(value))
  return {title,text,url}
}
export function parseInbox(raw){
  check(typeof raw==='string'&&raw.length<=50000)
  const value=raw.replace(/\r\n?/g,'\n')
  if(value.split('\n',1)[0]===marker){
    const [,url,title,...rest]=value.split('\n')
    check(url&&title!==undefined)
    return normalize({title,url,text:rest.join('\n')})
  }
  return normalize(/^https?:\/\/\S+$/i.test(value.trim())?{url:value.trim()}:{text:value})
}

function imageDimensions(bytes,mime){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  if(mime==='image/png'){
    check(view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&
      view.getUint32(8)===13&&view.getUint32(12)===0x49484452&&view.getUint32(bytes.length-8)===0x49454e44)
    return [view.getUint32(16),view.getUint32(20)]
  }
  check(mime==='image/jpeg'&&view.getUint16(0)===0xffd8&&view.getUint16(bytes.length-2)===0xffd9)
  for(let i=2;i<bytes.length;){
    check(bytes[i++]===0xff)
    while(bytes[i]===0xff)i++
    const code=bytes[i++],size=view.getUint16(i)
    check(size>=2&&i+size<=bytes.length&&code!==0xda)
    if([0xc0,0xc1,0xc2].includes(code)){
      check(size>=8)
      return [view.getUint16(i+5),view.getUint16(i+3)]
    }
    i+=size
  }
  throw Error('Invalid image')
}
function documentLimit(client){
  const mib=client===undefined?10:client.config.get('maximumDocumentSize',10)
  check(Number.isFinite(mib)&&mib>0)
  return Math.min(limit,mib*1048576)
}
export async function prepareInbox(input,client){
  const {title,text,url}=normalize(input)
  const files=Array.from(input.files??[])
  check((title||text||url||files.length)&&files.length<=4)
  check(files.every(f=>f instanceof Blob&&f.size>0&&f.size<=documentLimit(client)&&['image/png','image/jpeg'].includes(f.type)))
  check(files.reduce((n,f)=>n+f.size,0)<=limit)
  const images=[]
  let pixels=0
  for(const file of files){
    const data=new Uint8Array(await file.arrayBuffer())
    const [width,height]=imageDimensions(data,file.type)
    pixels+=width*height
    check(width&&height&&width<=16384&&height<=16384&&pixels<=32000000)
    const hash=await digest(data)
    if(!images.some(image=>image.hash===hash)){
      const ext=file.type==='image/png'?'.png':'.jpg'
      images.push({hash,data,path:'Inbox/Images/'+hash.slice(0,32)+ext})
    }
  }
  const body=[title,url,text].filter(Boolean).join('\n\n')
  const fence='\x60'.repeat(1+Math.max(2,...Array.from(body.matchAll(/\x60+/g),m=>m[0].length)))
  const note=(body?fence+'text\n'+body+'\n'+fence+'\n':'')+
    images.map(image=>'\n![['+image.path+']]\n').join('')
  const identity=await digest(textBytes.encode(JSON.stringify([title,url,text,images.map(i=>i.hash)])))
  const label=Array.from(title.replace(/[^\p{L}\p{N}]+/gu,' ').trim()).slice(0,32).join('').trim()||'Clip'
  check(textBytes.encode(note).length<=documentLimit(client))
  const plan=Object.freeze({path:'Inbox/'+label+'-'+identity.slice(0,32)+'.md',note,url})
  plans.set(plan,images)
  return plan
}

function available(client,space,active){
  return active()&&client.space===space&&!client.isReadOnlyMode()&&globalThis.navigator?.onLine!==false
}
export async function saveInbox(client,plan,guard,active=()=>true){
  const images=plans.get(plan)
  check(images&&typeof guard==='function')
  const space=client.space,page=plan.path.slice(0,-3)
  const noteSize=textBytes.encode(plan.note).length
  const fresh=()=>{
    check(available(client,space,active)&&client.currentName()!==page)
    const allowed=documentLimit(client)
    check(noteSize<=allowed&&images.every(image=>image.data.byteLength<=allowed))
  }
  const exists=async image=>{
    fresh()
    const name=image?image.path:page
    try{
      const result=image?await space.readDocument(name):await space.readPage(name)
      fresh()
      check(result.meta?.name===name&&result.meta.perm==='rw')
      if(image)check(result.data.length===image.data.length&&result.data.every((x,i)=>x===image.data[i]))
      else check(result.text===plan.note)
      return true
    }catch(e){
      fresh()
      if(e.message==='Not found'&&client.clientSystem?.allKnownFiles?.has(image?name:plan.path)===false)return false
      throw e
    }
  }
  const commit=async()=>{
    fresh()
    check(await guard([plan.path])===true)
    const existing=await exists()
    for(const image of images){
      if(await exists(image))continue
      check(!existing)
      fresh()
      await space.writeDocument(image.path,image.data.slice())
      check(await exists(image))
    }
    if(!await exists()){
      check(!existing)
      fresh()
      await space.writePage(page,plan.note)
    }
    check(await exists())
    for(const image of images)check(await exists(image))
    fresh()
  }
  if(globalThis.navigator?.locks)return navigator.locks.request('workspace-inbox:'+plan.path,commit)
  const job=(queue.get(space)||Promise.resolve()).catch(()=>{}).then(commit)
  queue.set(space,job)
  try{await job}finally{if(queue.get(space)===job)queue.delete(space)}
}

function element(tag,text){
  const el=document.createElement(tag)
  if(text!==undefined)el.textContent=text
  return el
}
function control(label,action){
  const el=element('button',label)
  el.type='button'
  el.dataset.action=action
  return el
}
function line(...children){
  const el=element('div')
  el.className='jsd-row'
  el.append(...children)
  return el
}

// In-memory only: rejected saves keep the editable dialog and never transfer
// a draft to a different Space or persist the clipboard in browser storage.
export async function openInbox(client,en,initial={},guard){
  const tr=(zh,eng)=>en?eng:zh
  const id='jwk-inbox',space=client.space,origin=document.baseURI
  const destination=location.pathname.split('/')[1]
  const liveSpace=()=>client.space===space&&origin===document.baseURI&&destination===location.pathname.split('/')[1]
  const announce=(message,kind)=>client.ui?.flashNotification?.(message,kind)
  if(document.getElementById(id))return false
  if(client.isReadOnlyMode()){
    announce(tr('目前唯讀。','Read only.'),'warning')
    return false
  }
  let files=Array.from(initial.files??[])
  const heading=tr('快速收件匣','Quick inbox')
  const box=element('dialog')
  box.id=id
  box.className='jsd'
  box.setAttribute('aria-label',heading)
  box.style.width='min(560px,94vw)'
  const live=()=>box.isConnected&&box.open&&liveSpace()
  const close=control(tr('取消','Cancel'),'cancel')
  const paste=control(tr('貼上剪藏','Paste clip'),'paste')
  const clear=control(tr('移除圖片','Remove images'),'remove')
  const preview=control(tr('預覽','Preview'),'preview')
  const save=control(tr('存入收件匣','Save to inbox'),'save')
  const status=element('p')
  status.setAttribute('role','status')
  const target=element('strong')
  const prefix=tr('目的地','Destination')+' · '+(destination||location.host)+' / '
  const output=element('section')
  const links=[]
  const fields=[]
  box.append(line(element('strong',heading),close),line(target),line(paste,
    element('small',tr('僅在點擊時讀取剪貼簿。','Reads the clipboard only when clicked.'))))
  const field=(name,label,kind,value='')=>{
    const el=element(kind==='textarea'?'textarea':'input')
    const wrapper=element('label',label)
    wrapper.style.display='block'
    el.name=name
    el.setAttribute('aria-label',label)
    el.autocomplete='off'
    el.spellcheck=false
    el.style.cssText='display:block;width:100%;box-sizing:border-box;margin:3px 0 10px;font-size:16px'
    if(kind==='textarea'){
      el.rows=5
      el.style.cssText+=';color:inherit;background:var(--subtle-background-color);border:1px solid var(--ui-surface-border-color);border-radius:8px;padding:8px;font-family:inherit'
    }else el.type=kind
    if(kind!=='file')el.value=value
    wrapper.append(el);box.append(wrapper)
    fields.push(el)
    return el
  }
  const title=field('title',tr('標題（選填）','Title (optional)'),'text',initial.title||'')
  const url=field('url',tr('來源網址（移除查詢與片段）','Source URL (removes query and fragment)'),'url',initial.url||'')
  const text=field('text',tr('筆記或選文','Note or selection'),'textarea',initial.text||'')
  const file=field('files',tr('圖片 · 最多 4 張 PNG 或 JPEG，合計 8 MiB','Images · up to 4 PNG or JPEG, 8 MiB total'),'file')
  file.multiple=true
  file.accept='image/png,image/jpeg'
  const count=element('small')
  box.append(line(count,clear),output,status,line(preview,save))
  let plan=null,busy=false,closed=false
  const release=()=>{
    output.replaceChildren()
    for(const link of links)URL.revokeObjectURL(link)
    links.length=0
  }
  const empty=()=>!title.value&&!url.value&&!text.value&&!files.length
  const update=()=>{
    for(const item of [...fields,close,clear])item.disabled=busy
    paste.disabled=busy||!empty()
    preview.disabled=busy||empty()
    save.disabled=busy||!plan
    clear.hidden=!files.length
    count.textContent=files.length?files.length+tr(' 張圖片，將保留原始檔及中繼資料',' images, including original metadata'):''
    target.textContent=prefix+(plan?.path||'Inbox/')
  }
  const invalidate=()=>{
    plan=null;release()
    status.textContent=''
    update()
  }
  for(const el of [title,url,text])el.oninput=invalidate
  file.onchange=()=>{
    if(file.files.length)files=Array.from(file.files)
    invalidate()
  }
  clear.onclick=()=>{file.value='';files=[];invalidate()}
  const input=()=>({title:title.value,url:url.value,text:text.value,files})
  const fail=tr('請檢查純文字內容、HTTP(S) 網址、圖片格式及站台大小上限。標題最多 180 字，內文最多 32,000 字。',
    'Check plain text, HTTP(S) URL, images and Space size limit. Limit title to 180 and body to 32,000 characters.')
  return new Promise(resolve=>{
    const lifetime=new AbortController()
    const finish=ok=>{
      if(closed)return
      closed=true;lifetime.abort();release()
      box.remove()
      resolve(ok)
    }
    const stop=()=>finish(false)
    const run=async(task,message)=>{
      if(busy||!live())return
      busy=true;update();status.textContent=''
      try{await task()}
      catch{
        if(live())status.textContent=message
      }finally{
        busy=false
        if(live())update()
        else stop()
      }
    }
    paste.onclick=()=>run(async()=>{
      check(empty())
      const data=parseInbox(await navigator.clipboard.readText())
      check(live()&&empty())
      title.value=data.title;url.value=data.url;text.value=data.text
      invalidate()
    },tr('無法讀取剪藏，請手動貼入欄位。','Could not read clip. Paste into the fields manually.'))
    let snapshot
    const same=()=>title.value===snapshot.title&&url.value===snapshot.url&&text.value===snapshot.text&&files===snapshot.files
    preview.onclick=()=>run(async()=>{
      invalidate()
      const data=input()
      const next=await prepareInbox(data,client)
      check(live())
      url.value=next.url
      snapshot={...data,url:next.url}
      try{
        const body=element('pre',next.note)
        body.style.cssText='max-height:22dvh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere'
        output.append(element('strong',tr('儲存預覽','Save preview')),body)
        for(const source of files){
          const link=URL.createObjectURL(source)
          links.push(link)
          const img=element('img')
          img.src=link
          img.alt=tr('收件圖片','Inbox image')
          img.style.cssText='max-width:100%;max-height:18dvh;object-fit:contain;margin:4px'
          await img.decode()
          check(live()&&same()&&img.naturalWidth*img.naturalHeight<=32000000)
          output.append(img)
        }
        check(same())
        plan=next
        status.textContent=tr('核對目的地及內容後再儲存。相同內容會沿用既有檔案。','Review destination and content. Identical captures reuse existing files.')
      }catch(e){release();throw e}
    },fail)
    save.onclick=()=>run(async()=>{
      const reviewed=plan
      check(reviewed&&same())
      status.textContent=tr('正在核對並儲存…','Checking and saving…')
      await saveInbox(client,reviewed,guard,()=>live()&&plan===reviewed&&same())
      check(live())
      finish(true)
      announce(tr('本機已存入 ','Saved locally to ')+reviewed.path,'info')
    },tr('未確認儲存。草稿留在此視窗，請檢查權限、連線、分享與同名檔案後再試。',
      'Save unconfirmed. Your draft is still here. Check access, connection, shares and conflicts, then retry.'))
    close.onclick=stop
    box.oncancel=e=>{e.preventDefault();if(!busy)stop()}
    box.onclose=stop
    box.onkeydown=e=>e.stopPropagation()
    document.addEventListener('jwk-stop',stop,{signal:lifetime.signal})
    window.addEventListener('pagehide',stop,{signal:lifetime.signal})
    document.body.append(box)
    update()
    try{
      box.showModal()
      text.focus()
    }catch{stop()}
  })
}

// Only the active native capture service may resolve these staged handles.
export async function openShared(client,en,title,text,url,handles,guard){
  const space=client.space,scope=document.baseURI,files=[]
  if(!Array.isArray(handles)||handles.length>4)throw Error('Unsupported capture')
  let total=0
  const check=()=>{
    if(client.space!==space||scope!==document.baseURI||client.isReadOnlyMode())throw Error('Space changed')
  }
  for(const [handle,name,type,size] of handles){
    check()
    if(!['image/png','image/jpeg'].includes(type)||!Number.isSafeInteger(size)||size<=0||
        size>documentLimit(client)||(total+=size)>limit||typeof handle!=='string'||!handle)throw Error('Invalid capture')
    const bytes=await client.clientSystem.localSyscall('capture.readFile',[handle])
    if(!(bytes instanceof Uint8Array)||bytes.byteLength!==size||bytes.byteLength>documentLimit(client))throw Error('Invalid file')
    files.push(new File([bytes],name,{type}))
  }
  check()
  return openInbox(client,en,{title,text,url,files},guard)
}
