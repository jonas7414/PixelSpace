// Open a second native editor. This module never reads or writes a draft,
// redirects the current editor, or assumes a popup actually opened.
const check=ok=>{if(!ok)throw Error('Unavailable')}
const fold=s=>s.normalize('NFC').toLowerCase()
const encoded=path=>path.split('/').map(encodeURIComponent).join('/')
const reserved=/^(?:library|config|settings|system|ps-recycle|templates?|模板|databases|@eadir)(?:\.md)?$/i
export function dualPath(path){
  if(typeof path!=='string'||path.length>1024||!path.endsWith('.md')||
    /\.[a-z0-9]+\.md$/i.test(path)||/[\\:*?"<>|[\]#@^$%{}\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path))return false
  return path.slice(0,-3).split('/').every(part=>part.length>0&&part===part.trim()&&
    !/^[._]|[.]$/.test(part)&&!reserved.test(part))
}
export function windowFeatures(viewport,screen){
  const {availWidth:w,availHeight:h,availTop=0,availLeft=0}=screen
  if(!(viewport>=768&&w>=768&&h>=480))return 'noopener'
  const width=Math.floor(w/2)
  return 'noopener,popup,width='+width+',height='+h+',left='+(availLeft+w-width)+',top='+availTop
}

export function dualSession(client,alive){
  const config=client.bootConfig,owner=config.shareOwnerId,folder=config.spaceFolderPath
  const space=client.space,base=document.baseURI,source=client.currentPath(),home=client.getIndexRef().path
  const root=new URL(base)
  let ready=null,epoch=0
  function guard(){
    check(alive()&&client.bootConfig===config&&owner&&folder&&config.shareOwnerId===owner&&config.spaceFolderPath===folder&&
      space&&client.space===space&&!config.readOnly&&!client.isReadOnlyMode()&&document.baseURI===base&&
      root.origin===location.origin&&/^\/(jonas-notes|clay-notes)\/$/.test(root.pathname)&&!root.search&&!root.hash&&
      location.pathname.startsWith(root.pathname)&&client.currentPath()===source&&dualPath(source)&&fold(home)!==fold(source))
  }
  async function list(){
    guard()
    const files=await client.clientSystem.localSyscall('space.listFiles',[])
    guard()
    const names=new Set()
    for(const f of files)if(f?.perm==='rw'&&dualPath(f.name)&&fold(f.name)!==fold(home))names.add(f.name)
    check(names.delete(source))
    const current=fold(source)
    return [...names].filter(path=>fold(path)!==current).sort((a,b)=>a.localeCompare(b))
  }
  // The fixed Core serves ordinary .fs requests from the local replica.
  // Ask the origin for metadata only. A cached listing never grants access.
  async function remote(path,method){
    guard()
    const res=await fetch(root.pathname+path,{method,credentials:'same-origin',redirect:'error',cache:'no-store',
      signal:AbortSignal.timeout(10000),headers:{Accept:'application/octet-stream, text/event-stream;q=0','X-Sync-Mode':'true'}})
    guard()
    check(res.status===200)
    return res
  }
  async function prepare(path){
    ready=null
    const ticket=++epoch
    check(dualPath(path)&&(await list()).includes(path))
    const active=await (await remote('.config','GET')).json()
    check(active.shareOwnerId===owner&&active.spaceFolderPath===folder&&active.readOnly===false)
    await Promise.all([source,path].map(async name=>{
      const {headers}=await remote('.fs/'+encoded(name),'HEAD')
      check(headers.get('X-Permission')==='rw'&&headers.has('X-Content-Type')&&
        headers.get('Content-Type')==='application/octet-stream')
    }))
    guard()
    check(ticket===epoch)
    const url=new URL(encoded(path.slice(0,-3)),root)
    check(url.origin===root.origin&&url.pathname.startsWith(root.pathname))
    ready={path,url:url.href,until:performance.now()+30000}
    return ready.url
  }
  function verify(path){
    guard()
    check(ready&&path===ready.path&&performance.now()<=ready.until)
    return ready.url
  }
  return {list,prepare,verify}
}

export async function openDual(client,en=false){
  const tr=(zh,eng)=>en?eng:zh
  if(document.getElementById('jsd-dual'))return
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag)
    if(text)el.textContent=text
    if(cls)el.className=cls
    return el
  }
  const button=(action,text,fn)=>{
    const b=node('button',text)
    b.type='button';b.onclick=fn;b.dataset.action=action
    return b
  }
  const title=tr('雙視窗編輯','Two editing windows')
  const panel=node('dialog',null,'jsd')
  panel.id='jsd-dual';panel.setAttribute('aria-label',title)
  const life=new AbortController()
  const close=()=>{life.abort();panel.remove()}
  panel.onclose=close
  panel.onkeydown=e=>e.stopPropagation()
  document.addEventListener('jwk-stop',close,{signal:life.signal})
  for(const type of ['popstate','pagehide'])window.addEventListener(type,close,{signal:life.signal})
  const head=node('div',null,'jsd-row')
  head.append(node('strong',title),button('close',tr('關閉','Close'),()=>panel.close()))
  const status=node('p',tr('正在讀取清單…','Loading notes…'))
  status.setAttribute('role','status')
  const field=node('input'),search=node('div',null,'jsd-row')
  field.type='search';field.disabled=true
  field.placeholder=tr('搜尋第二篇筆記','Find a second note')
  field.setAttribute('aria-label',field.placeholder)
  search.append(field)
  const list=node('div',null,'jsd-list'),actions=node('div',null,'jsd-row')
  panel.append(head,node('small',tr('請編輯不同的筆記。兩篇各自儲存，關閉前請分別確認儲存狀態。',
    'Edit different notes. Each window saves separately. Check both save indicators before closing.')),search,status,actions,list)
  document.body.append(panel)
  panel.showModal()
  const alive=()=>panel.isConnected&&panel.open
  const session=dualSession(client,alive)
  const failed=()=>{
    actions.replaceChildren()
    status.textContent=tr('請重新選擇，並確認筆記已儲存、網路連線與寫入權限。',
      'Select again. Check both notes are saved, online and writable.')
  }
  let busy=false
  async function select(path){
    if(busy||!alive())return
    busy=field.disabled=true
    actions.replaceChildren()
    status.textContent=tr('正在確認權限…','Checking access…')
    try{
      const url=await session.prepare(path)
      const link=node('a',tr('在新分頁開啟','Open in new tab'))
      link.href=url;link.rel='noopener';link.target='_blank';link.dataset.action='tab'
      link.style.color='var(--ui-accent-color)'
      link.onclick=e=>{
        try{check(session.verify(path)===link.href)}
        catch{e.preventDefault();failed()}
      }
      link.onauxclick=e=>e.preventDefault()
      const popup=button('window',tr('在右側視窗開啟','Open window on right'),()=>{
        try{
          const href=session.verify(path)
          window.open(href,'_blank',windowFeatures(innerWidth,screen))
          status.textContent=tr('若未看到新視窗，請改用新分頁。','If the window did not open, try the new tab link.')
        }catch{failed()}
      })
      status.textContent=tr('已選擇 ','Selected ')+path.slice(0,-3)
      if(windowFeatures(innerWidth,screen)!=='noopener')actions.append(popup)
      actions.append(link)
      actions.firstElementChild.focus()
    }catch{if(alive())failed()}
    finally{busy=field.disabled=false}
  }
  try{
    const paths=await session.list()
    field.disabled=false
    const draw=()=>{
      actions.replaceChildren()
      list.replaceChildren()
      const query=fold(field.value.trim())
      const hits=paths.filter(path=>fold(path).includes(query))
      status.textContent=tr('可選筆記 '+hits.length+' 篇','Available notes '+hits.length)
      let count=0
      function append(){
        const end=Math.min(hits.length,count+40)
        while(count<end){
          const path=hits[count++]
          const b=button('choose',path.slice(0,-3),()=>select(path))
          b.dataset.path=path
          list.append(b)
        }
        if(count<hits.length)list.append(button('more',tr('顯示更多','Show more'),e=>{
          e.currentTarget.remove()
          append()
        }))
      }
      append()
    }
    field.oninput=draw
    draw()
    field.focus()
  }catch{if(alive())failed()}
}
