// Loaded on demand. Results live only for the lifetime of this Space's dialog.
const node=(tag,text,cls)=>{
  const n=document.createElement(tag)
  if(text!=null)n.textContent=text
  if(cls)n.className=cls
  return n
}
const button=(label,fn)=>{
  const b=node('button',label)
  b.type='button'
  b.onclick=fn
  return b
}
export function visible(path){
  return typeof path==='string' && !/[:\\\x00-\x1f]|\.psbin$/i.test(path) &&
    !path.split('/').some(part=>!part||/^(?:\.|(?:library|_plug|ps-recycle|@eadir|config(?:\.md)?)$)/i.test(part))
}
const timeMillis=t=>t<1e11?t*1000:t
export function inventory(files){
  return files.filter(f=>visible(f.name)&&(/\.md$/i.test(f.name)||
    allowedFileName(f.name)&&!f.pageDecoration?.hide&&(f.perm===undefined||readable(f.perm))))
    .map(({name:path,lastModified,size,perm})=>({
      size,perm,modified:timeMillis(lastModified),
      path,name:path.replace(/\.md$/i,''),kind:/\.md$/i.test(path)?'pages':'files'
    }))
}
export function matchNames(rows,q,mode,folder=''){
  const key=q.toLowerCase(),prefix=folder.trim().replace(/\/+$/,'').toLowerCase()
  const hits=[],limit=40
  const rank=(a,b)=>a.score-b.score||a.row.name.length-b.row.name.length
  let cutoff
  for(const row of rows){
    if(mode!=='all'&&mode!==row.kind)continue
    if(cutoff?.score===0&&row.name.length>=cutoff.row.name.length)continue
    const name=row.name.toLowerCase()
    if(prefix&&!name.startsWith(prefix+'/'))continue
    let score=name.startsWith(key,name.lastIndexOf('/')+1)?0:name.includes(key)?1:2
    if(score===2){
      if(cutoff&&cutoff.score<2)continue
      let start=0
      for(const c of key){
        const i=name.indexOf(c,start)
        if(i<0){score=3;break}
        start=i+c.length
      }
    }
    if(score===3)continue
    const hit={row,score}
    if(cutoff&&rank(hit,cutoff)>=0)continue
    hits.push(hit)
    // Keep the best batch in stable order. Later ties cannot displace earlier rows.
    if(hits.length===limit*2){
      hits.sort(rank)
      hits.length=limit
      cutoff=hits[limit-1]
    }
  }
  return hits.sort(rank).slice(0,limit).map(x=>x.row)
}
export function excerpts(result,allowed){
  return (result.items??[]).filter(hit=>allowed.has(hit.page)).map(hit=>({
    kind:'text',path:hit.page+'.md',name:hit.page,pos:hit.pos,
    text:hit.excerpt||'',marks:hit.highlights||[]
  }))
}
// An explicit include bypasses Core's default pageDecoration.hide filter.
// Read the same index before sending names and again before exposing hits.
function hiddenPages(client){
  const pages=client.ui?.viewState?.allPages
  if(client.pageListSource!=='index'||!Array.isArray(pages))return null
  return new Set(pages.filter(p=>p.pageDecoration?.hide===true).map(p=>p.name))
}
export async function findScopedText(client,query,mode,scoped,filtered){
  const options={scope:'pages',mode,limit:50}
  const hidden=hiddenPages(client)
  if(filtered&&!hidden)return {matches:[],reason:'index'}
  const allowed=new Set()
  for(const r of scoped)if(r.kind==='pages'&&!hidden?.has(r.name))allowed.add(r.name)
  if(!allowed.size)return {matches:[]}
  if(filtered){
    options.include=[...allowed]
    // The endpoint accepts up to 2 MiB of JSON. Splitting it would lose
    // global relevance order, and concurrent searches cancel each other.
    if(new TextEncoder().encode(JSON.stringify({query,...options})).length>2*1024*1024)
      return {matches:[],reason:'size'}
  }
  const found=await client.clientSystem.localSyscall('search.find',[query,options])
  const current=hiddenPages(client)
  if(filtered&&!current)return {matches:[],reason:'index'}
  if(current)for(const name of current)allowed.delete(name)
  const matches=excerpts(found,allowed)
  const incomplete=found.partial||matches.length!==found.items.length
  const capped=found.total>found.items.length||found.items.length===50
  return {matches,reason:incomplete?'partial':capped?'limit':null}
}
// Keep attachment text out of the note search backend. Match only verified local bytes.
const supported=/\.(txt|csv|tsv|pdf|png|jpe?g)$/i
const direct=/\.(txt|csv|tsv)$/i
const readable=perm=>perm==='ro'||perm==='rw'
const protectedPart=/^(?:library|config|settings|system|home|index|databases|ps-recycle|templates?|模板|@eadir)$/i
function allowedFileName(path){
  return path.split('/').every(part=>part===part.trim()&&!/^[._]|[. ]$/.test(part)&&
    !protectedPart.test(part.replace(/\.[^.]+$/,''))&&!/\.psbin$/i.test(part))
}
function safeAttachment(path){
  return visible(path)&&path.length<=900&&allowedFileName(path)&&!/[\\:*?"<>|[\]#@^$%{}\x00-\x1f\x7f]/.test(path)
}
const privateText=/(?:\x00|space-(?:lua|script|style)|\$\{|api[_ -]?key|bearer\s+\S+|(?:password|secret|access_token|authorization)\s*[:=]|-----BEGIN .*PRIVATE KEY)/i
const verifications=new WeakMap()
const fingerprint=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('-')
function permitted(row,hidden){
  const {path,size,perm}=row
  return hidden&&!hidden.has(path)&&!hidden.has(path.replace(/\.[^.]+$/,''))&&
    safeAttachment(path)&&supported.test(path)&&readable(perm)&&Number.isSafeInteger(size)&&
    size>0&&size<=(direct.test(path)?1048576:8388608)
}
async function checkedBytes(space,row){
  const {data,meta}=await space.readDocument(row.path)
  if(meta?.name!==row.path||!readable(meta.perm)||meta.size!==row.size||
     !(data instanceof Uint8Array)||data.byteLength!==row.size)throw Error('File unavailable')
  return data
}
// Recheck at the end of a scan and on activation. A replacement can have the
// very same path, timestamp and size. No raw file survives in the lookup.
export async function verifyAttachment(client,hit){
  try{
    const {space,row,hash}=verifications.get(hit)
    if(space!==client.space||!permitted(row,hiddenPages(client)))return false
    const value=await fingerprint(await checkedBytes(space,row))
    return value===hash&&client.space===space&&permitted(row,hiddenPages(client))
  }catch{return false}
}
// A permission-only change need not alter the file's timestamp.
export function attachmentListingChanged(matches,listing){
  const visible=new Map(matches.map(hit=>[hit.path,verifications.get(hit)?.row??hit]))
  if(!visible.size)return false
  for(const file of listing){
    const row=visible.get(file.name)
    if(!row)continue
    if(file.perm!==row.perm||file.pageDecoration?.hide||file.size!==row.size||
       !Object.is(timeMillis(file.lastModified),row.modified))return true
    visible.delete(file.name)
    if(!visible.size)return false
  }
  return visible.size!==0
}
function snippet(text,pattern){
  text=text.normalize('NFC')
  const m=pattern.exec(text)
  if(!m)return null
  let start=Math.max(0,m.index-45),end=Math.min(text.length,m.index+m[0].length+75)
  if(start&&/[\uDC00-\uDFFF]/.test(text[start]))start--
  if(end<text.length&&/[\uDC00-\uDFFF]/.test(text[end]))end++
  return {text:text.slice(start,end),marks:[[m.index-start,m.index+m[0].length-start]]}
}
const pair=async(rows,fn)=>{
  const output=[]
  for(let i=0;i<rows.length;i+=2)output.push(...await Promise.all(rows.slice(i,i+2).map(fn)))
  return output
}
export async function findAttachments(client,query,scoped,attachments,active=()=>true,refreshed){
  const space=client.space,live=()=>active()&&client.space===space
  if(!live())return null
  const rows=scoped.filter(r=>r.kind==='files'&&supported.test(r.path))
  const result={matches:[],skipped:rows.length,capped:false}
  if(!rows.length||!query||query.length>500)return result
  const pattern=new RegExp(query.normalize('NFC').replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'iu')
  let indexed=false
  try{indexed=await (refreshed??attachments?.refresh(client))===true}catch{/* Direct text remains available. */}
  if(!live())return null
  const hidden=hiddenPages(client),queue=[]
  let bytes=0
  for(const row of rows){
    if(queue.length===100)break
    if(!permitted(row,hidden)||bytes+row.size>33554432)continue
    if(!direct.test(row.path)&&(!indexed||attachments?.hasEntry?.(client,row.path)===false))continue
    bytes+=row.size
    queue.push(row)
  }
  let hits=0
  const groups=await pair(queue,async row=>{
    if(!live()||hits>=50){result.capped=true;return}
    try{
      const data=await checkedBytes(space,row)
      if(!live())return
      const pages=direct.test(row.path)
        ?[{text:new TextDecoder('utf-8',{fatal:true}).decode(data)}]
        :await attachments.pagesFor(client,row.path,data)
      if(!live()||!Array.isArray(pages)||!pages.length)return
      const pdf=/\.pdf$/i.test(row.path)
      const found=[]
      let length=0
      for(const {page,text} of pages){
        if(typeof text!=='string'||(length+=text.length)>1048576||privateText.test(text)||
           pdf&&(!Number.isSafeInteger(page)||page<1))return
        const part=snippet(text,pattern)
        if(!part)continue
        if(hits+found.length>=50){result.capped=true;break}
        found.push({kind:'attachment',path:row.path,name:row.path,page:pdf?page:undefined,...part})
      }
      if(!found.length){result.skipped--;return}
      hits+=found.length
      const proof={space,row,hash:await fingerprint(data)}
      for(const hit of found)verifications.set(hit,proof)
      return found
    }catch{/* Missing, invalid, denied or changed files count as skipped. */}
  })
  if(!live())return null
  const verified=await pair(groups.filter(Boolean),async group=>
    live()&&await verifyAttachment(client,group[0])?group:null)
  if(!live())return null
  const current=hiddenPages(client)
  for(const group of verified){
    if(!group||!permitted(verifications.get(group[0]).row,current))continue
    result.skipped--
    result.matches.push(...group)
  }
  return result
}

function highlight(parent,text,ranges){
  let last=0
  for(const [a,b] of ranges){
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<last||b<=a||b>text.length)continue
    parent.append(text.slice(last,a),node('mark',text.slice(a,b)))
    last=b
  }
  parent.append(text.slice(last))
}
// SilverBullet 3.x can return the first completed file event here,
// even when the request was for the whole Space.
export function syncOperations(result){
  if(result?.type==='file-sync-complete'||result?.path)return null
  const n=result?.type==='space-sync-complete'?result.operations:result
  return Number.isSafeInteger(n)&&n>=0?n:null
}
export function connectionState(client,network){
  if(network===false)return 'offline'
  if(client.ui?.viewState?.isOnline===false)return 'unavailable'
  return client.realtimeEvents?.source?.readyState===1?'connected':'unknown'
}
export function openHub(client,en,health,includeText=true,pagesWithTag,attachments,openPDF){
  const tr=(zh,english)=>en?english:zh
  if(document.querySelector('dialog.jwh[open]'))return
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  const dialog=node('dialog',null,'jwk-files jwh')
  const title=health?tr('同步與版本','Sync & history'):tr('統一搜尋','Unified search')
  dialog.setAttribute('aria-label',title)
  const head=node('div',null,'jwk-row'),status=node('small'),body=node('div')
  status.setAttribute('role','status')
  head.append(node('strong',title),button(tr('關閉','Close'),()=>dialog.close()))
  dialog.append(head,body,status)
  document.body.append(dialog)
  dialog.showModal()
  dialog.onkeydown=e=>{
    e.stopPropagation()
    if(e.key==="Escape"&&!e.isComposing){e.preventDefault();dialog.close()}
  }
  const failed=()=>{status.textContent=tr('操作未完成，請確認連線與權限。','Action incomplete. Check connection and permissions.')}
  const finish=async action=>{
    if(!dialog.open)return
    dialog.close()
    try{await action()}catch{
      await call('editor.flashNotification',tr('開啟失敗，請重新確認目標。','Unable to open this item.'),'warning')
    }
  }
  const commands=()=>call('system.listPaletteCommands')
  const run=name=>finish(()=>call('system.runPaletteCommand',name))
  if(health){
    let syncing=false,version=0,paint,observer
    const watch=new AbortController()
    navigator.serviceWorker?.addEventListener('message',event=>{
      if(!syncing||event.source!==navigator.serviceWorker.controller)return
      const {type,status:progress}=event.data||{}
      if(type==='sync-status'&&Number.isSafeInteger(progress?.totalFiles)&&Number.isSafeInteger(progress?.filesProcessed)){
        status.textContent=tr('同步中 ','Syncing ')+progress.filesProcessed+' / '+progress.totalFiles
      }
    },{signal:watch.signal})
    const refresh=async()=>{
      const ticket=++version
      const [enabled,initial,list,registration]=await Promise.all([
        call('sync.isEnabled'),call('sync.hasInitialSyncCompleted'),commands(),
        navigator.serviceWorker?.getRegistration().catch(()=>null)
      ])
      if(!dialog.open||ticket!==version)return
      const restoreFocus=body.contains(document.activeElement)||document.activeElement===document.body
      const available=new Set(list.map(c=>c.name))
      const online=navigator.onLine
      const current=document.querySelector('.ps-save-status')
      const unsaved=()=>client.unsavedChanges||client.ui?.viewState?.unsavedChanges||['dirty','saving'].includes(current?.dataset.state)
      const line=(label,value)=>{
        const wrap=node('div',null,'jwk-row')
        wrap.append(node('span',label),node('strong',value))
        body.append(wrap)
        return wrap.lastElementChild
      }
      body.replaceChildren()
      const network=line(tr('裝置網路','Device network'))
      const server=line(tr('伺服器連線','Server connection'))
      const note=line(tr('本頁','Current note'))
      const last=line(tr('本頁上次核對','Last revision check'))
      line(tr('首次同步','Initial sync'),!enabled?tr('同步未啟用','Sync disabled'):initial?tr('已完成','Complete'):tr('未完成','Incomplete'))
      const revision=client.bootConfig?.revisions
      line(tr('版本管理','Versioning'),revision==='managed'?tr('受管理','Managed'):
        revision==='unmanaged'?tr('只讀歷史','Unmanaged'):tr('未啟用','Disabled'))
      if(online&&available.has('Git: Review conflicts')){
        const count=node('small',tr('檢查 Git 衝突中…','Checking Git conflicts…'))
        body.append(count)
        call('space.getGitConflicts').then(result=>{
          if(!Array.isArray(result?.conflicts))throw Error('Unavailable')
          count.textContent=tr('未解決的 Git 衝突 ','Unresolved Git conflicts ')+result.conflicts.length
        }).catch(()=>{count.textContent=tr('無法確認 Git 衝突數量','Git conflict count unavailable')})
      }
      const actions=node('div',null,'jwk-row')
      const sync=button(tr('立即同步','Sync now'),async()=>{
        if(syncing||!navigator.onLine||unsaved())return
        syncing=true
        actions.inert=true
        head.querySelector("button").focus()
        sync.disabled=true
        status.textContent=tr('同步中…','Syncing…')
        try{
          const count=syncOperations(await call('sync.performSpaceSync'))
          status.textContent=count===null
            ?tr('已收到單檔或未知回應，整個 Space 同步尚未確認。','Whole-space sync unconfirmed. Received a file or unknown response.')
            :tr('本次同步操作 ','Sync operations ')+count+tr(' 次，個別檔案請查看儲存狀態。','. Check each note for confirmation.')
          await refresh()
        }catch{
          status.textContent=tr('同步未確認，請檢查連線及工作區衝突後重新檢查。','Sync unconfirmed. Check connectivity and conflicts, then refresh.')
        }
        finally{syncing=false;actions.inert=false;paint?.()}
      })
      if(enabled&&!registration?.active)line('Service Worker',tr('未啟用','Inactive'))
      actions.append(sync,button(tr('重新檢查','Refresh'),()=>refresh().catch(failed)))
      body.append(actions)
      const offer=(host,name,label)=>{
        if(available.has(name))host.append(button(label,()=>run(name)))
      }
      offer(actions,'Workspace: Offline center',tr('同步與離線管理','Sync & offline'))
      offer(actions,'Workspace: My shares',tr('我的分享','My shares'))
      body.append(node('h3',tr('復原中心','Recovery center')))
      const recovery=node('div',null,'jwk-row')
      body.append(recovery)
      offer(recovery,'Workspace: Review trash',tr('回收桶與還原預覽','Trash & restore preview'))
      offer(recovery,'Workspace: Archive recovery',tr('核對中斷的歸檔','Inspect interrupted archive'))
      offer(recovery,'Workbench: Maintenance',tr('檢查衝突與失效連結','Conflicts & broken links'))
      offer(recovery,'Git: Review conflicts',tr('Git 衝突','Git conflicts'))
      if(restoreFocus)head.querySelector('button').focus()
      body.append(node('h3',tr('版本復原','Restore a version')))
      const versions=node('div',null,'jwk-row')
      offer(versions,'Revision: Page History',tr('本頁版本與還原','Review & restore page'))
      offer(versions,'Revision: Space History',tr('工作區歷史','Space history'))
      let snapshot
      if(revision==='managed'&&!unsaved()&&online&&available.has('Revision: Create snapshot')){
        snapshot=button(tr('建立此 Space 快照','Snapshot entire space'),()=>{
          if(!syncing&&confirm(tr('提交此 Space 的所有待儲存版本變更？','Commit all pending changes in this space?')))run('Revision: Create snapshot')
        })
        versions.append(snapshot)
      }
      // Keep current connectivity separate from historical acknowledgements.
      // Update text in place so a stream event cannot steal keyboard focus.
      paint=()=>{
        const connection=connectionState(client,navigator.onLine)
        network.textContent=navigator.onLine?tr('已連線','Online'):tr('離線','Offline')
        server.textContent={
          offline:tr('離線','Offline'),unavailable:tr('無法連線','Unavailable'),
          connected:tr('已連線','Connected'),unknown:tr('未確認','Unconfirmed')
        }[connection]
        const stale=current?.dataset.state==='synced'&&connection!=='connected'
        note.textContent=unsaved()?tr('尚未儲存','Unsaved'):stale?
          tr('本機已存，連線待確認','Saved locally, connection unconfirmed'):
          current?.querySelector('.ps-save-label')?.textContent||tr('未確認','Unknown')
        last.textContent=current?.dataset.confirmedAt||tr('此頁開啟後尚未核對','Not verified since opening this note')
        // Native manual sync may recover a failed connection.
        sync.disabled=syncing||!enabled||!registration?.active||!navigator.onLine||!!unsaved()
        if(snapshot)snapshot.disabled=syncing||!navigator.onLine||!!unsaved()
      }
      observer?.disconnect()
      if(current){
        observer=new MutationObserver(paint)
        observer.observe(current,{attributes:true,attributeFilter:['data-state','data-confirmed-at']})
      }
      paint()
      body.append(versions,node('p',versions.childElementCount?
        tr('從歷史檢視差異，再選擇還原。快照包含此 Space 所有待提交的變更。','Review changes before restoring. Snapshots include all pending changes in this space.'):
        tr('此 Space 未提供版本指令，請確認 Revisions 設定與權限。','History unavailable. Check Revisions and access.')))
    }
    document.addEventListener('jwk-connection',()=>paint?.(),{signal:watch.signal})
    refresh().catch(failed)
    dialog.onclose=()=>{observer?.disconnect();watch.abort();dialog.remove()}
    return
  }
  const row=node('div',null,'jwk-row'),input=node('input'),mode=node('select'),folder=node('input')
  input.type='search'
  input.placeholder=tr('搜尋筆記、內容、附件…','Find notes, text, files…')
  folder.placeholder=tr('資料夾路徑（選填）','Folder path (optional)')
  for(const field of [input,folder])field.setAttribute('aria-label',field.placeholder)
  mode.setAttribute('aria-label',tr('範圍','Scope'))
  const option=(value,label)=>mode.add(new Option(label,value))
  option('all',tr('全部','All'))
  option('pages',tr('筆記','Notes'))
  option('files',tr('附件名稱','File names'))
  option('attachments',tr('附件內文','Attachment text'))
  option('words',tr('全文','Full text'))
  option('phrase',tr('精確詞組','Exact phrase'))
  option('commands',tr('指令','Commands'))
  row.append(input,mode)
  const filters=node('details'),conditions=node('div',null,'jwk-row')
  const tag=node('input'),days=node('select')
  tag.placeholder=tr('頁面標籤','Page tag')
  tag.setAttribute('aria-label',tag.placeholder)
  days.setAttribute('aria-label',tr('修改時間','Modified'))
  for(const n of [0,1,7,30,90]){
    days.add(new Option(n?tr('近 '+n+' 天','Last '+n+' days'):tr('不限時間','Any time'),String(n)))
  }
  const summary=node('summary')
  conditions.append(folder,tag,days)
  filters.append(summary,conditions)
  const list=node('div',null,'jwh-results')
  const tools=node('div'),coverage=node('small')
  tools.dataset.attachmentControls=''
  coverage.dataset.attachmentSummary=''
  coverage.setAttribute('aria-live','polite')
  body.append(row,filters,tools,list,coverage)
  const space=client.space,base=document.baseURI
  const here=()=>client.space===space&&document.baseURI===base
  let seq=0,timer,selected=0,files,latestListing,refreshing,watching=[]
  const withContent=()=>mode.value==='all'&&includeText||['attachments','words','phrase'].includes(mode.value)
  let backend
  const capabilities=()=>backend??=call('search.status').then(s=>{
    if(s?.capabilities?.modes?.includes('natural')&&!mode.querySelector('option[value=natural]'))option('natural',tr('語意','Semantic'))
    return s
  }).catch(()=>null)
  capabilities()
  function choose(i){
    const n=list.children.length
    if(!n)return
    selected=(i+n)%n
    for(let j=0;j<n;j++)list.children[j].classList.toggle('active',j===selected)
    list.children[selected].scrollIntoView({block:'nearest'})
  }
  let navigated=false
  function render(results,notice=''){
    const focused=list.contains(document.activeElement)
    const keep=focused?document.activeElement.dataset.path:navigated?list.children[selected]?.dataset.path:null
    const page=(focused?document.activeElement:list.children[selected])?.dataset.page
    const index=keep?results.findIndex(r=>r.path===keep&&(!page||String(r.page)===page)):-1
    status.textContent=[results.length||!notice?tr('顯示 ','Showing ')+results.length:'',notice].filter(Boolean).join(' · ')
    list.replaceChildren()
    for(const hit of results){
      const attachment=hit.kind==='attachment'
      const ticket=seq
      const label=attachment?hit.name+(hit.page?' · '+tr('第 '+hit.page+' 頁','p. '+hit.page):''):hit.name
      const b=button(label,async()=>{
        if(!here()||ticket!==seq)return
        if(hit.kind==='commands')return run(hit.name)
        if(attachment){
          const ok=await verifyAttachment(client,hit)
          if(!dialog.open||ticket!==seq||!here()||!list.contains(b))return
          if(!ok){files=null;update();return}
          if(hit.page&&openPDF)return finish(()=>openPDF(hit.path,hit.page))
        }
        const ref={path:hit.path}
        if(Number.isInteger(hit.pos)&&hit.pos>=0)ref.details={type:'position',pos:hit.pos}
        return finish(()=>call('editor.open',ref))
      })
      if(hit.path)b.dataset.path=hit.path
      if(attachment){
        b.dataset.source='attachment'
        if(hit.page)b.dataset.page=String(hit.page)
      }
      if(hit.text){
        const detail=node('small')
        if(attachment)detail.append(tr('附件內文 · ','Attachment text · '))
        highlight(detail,hit.text,hit.marks||[])
        b.append(detail)
      }
      list.append(b)
    }
    choose(index<0?0:index)
    if(focused&&index>=0)list.children[index].focus({preventScroll:true})
  }
  async function show(ticket,refreshed){
    const q=input.value.trim(),type=mode.value
    const valid=()=>dialog.open&&here()&&ticket===seq
    if(type==='commands'){
      const items=await commands()
      if(valid())render(matchNames(items.map(c=>({kind:type,name:c.name,text:c.hint})),q,type))
      return
    }
    let rows=latestListing?null:await (files??=call('space.listFiles').then(inventory))
    if(!valid())return
    // A listing received while listFiles was pending supersedes that response.
    if(latestListing){
      rows=inventory(latestListing)
      files=Promise.resolve(rows)
      latestListing=null
    }
    if(!rows)throw Error('Inventory unavailable')
    const prefix=folder.value.trim().replace(/\/+$/,'').toLowerCase()
    const label=tag.disabled?'':tag.value.trim().replace(/^#/,'')
    const cutoff=Date.now()-Number(days.value)*86400000
    const tagged=label?new Set((await pagesWithTag(label)).split('\n')):null
    if(!valid())return
    const filtered=Boolean(prefix||label||days.value!=='0')
    const hidden=hiddenPages(client)
    const scoped=rows.filter(r=>!hidden?.has(r.name)&&(!prefix||r.path.toLowerCase().startsWith(prefix+'/'))&&
      (days.value==='0'||r.modified>=cutoff)&&(!tagged||(r.kind==='pages'&&tagged.has(r.name))))
    // Watch the whole scope before any asynchronous scan, including hits
    // already verified while other files are still being checked.
    watching=scoped.filter(r=>r.kind==='files'&&supported.test(r.path))
    const names=matchNames(scoped,q,type==='attachments'?'files':type)
    if(type!=='natural'&&(!withContent()||type==='all'&&!q))return render(names)
    if(!q||([...q].length<2&&!/[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(q)))
      return render(names,tr('請輸入一個中文字或至少兩個字元','Enter a CJK character or at least two characters'))
    // Make names usable before the remote search. Debounce only that request.
    render(names,tr('全文搜尋中…','Searching text…'))
    timer=setTimeout(async()=>{
      let notes=[],notice=''
      if(type!=='attachments'){
        try{
          const info=await capabilities()
          if(!info?.ready)backend=null
          if(!valid())return
          if(!info?.ready)notice=tr('全文索引尚未就緒','Full-text index unavailable')
          else{
            const {matches,reason}=await findScopedText(client,q,type==='all'?'words':type,scoped,filtered)
            notes=matches
            notice={
              index:tr('無法核對隱藏頁，暫停篩選全文','Filtered text unavailable until hidden pages can be verified'),
              size:tr('全文篩選範圍過大，請縮小範圍','Too many pages for text search. Narrow the filters.'),
              partial:tr('全文結果不完整，請縮小範圍或重試','Incomplete text results. Narrow the filters or retry.'),
              limit:tr('全文最多顯示前 50 筆','Showing up to 50 text matches')
            }[reason]
          }
        }catch{notice=tr('全文搜尋無法使用，請檢查篩選支援與連線','Text search unavailable. Check filter support and connection.')}
      }
      const combine=extra=>{
        const latest=hiddenPages(client)
        const content=[...notes.filter(hit=>!latest?.has(hit.name)),...extra]
        const seen=new Set(content.map(r=>r.path))
        render([...content,...names.filter(r=>!seen.has(r.path)&&!latest?.has(r.name))],notice)
      }
      if(!valid())return
      combine([])
      if(type==='natural'||label||!watching.length)return
      coverage.textContent=tr('正在核對附件…','Checking files…')
      try{
        // refresh() can itself announce a new index synchronously. The
        // replacement query reuses this promise and cannot trigger a loop.
        if(!refreshed){
          refreshing=refreshed=Promise.resolve().then(()=>valid()&&attachments?.refresh(client)).catch(()=>false)
          refreshed.then(()=>{if(refreshing===refreshed)refreshing=null})
        }
        const result=await findAttachments(client,q,watching,attachments,valid,refreshed)
        if(!result||!valid())return
        const {matches,skipped,capped}=result
        if(matches.length)combine(matches)
        coverage.textContent=tr('附件內文 ','Attachment matches ')+matches.length+
          tr(' · 未索引或略過 ',' · Not indexed or skipped ')+skipped+
          (capped?tr(' · 已達上限，請縮小範圍',' · Limit reached. Narrow the scope.'):'')
      }catch{
        if(valid())coverage.textContent=tr('無法核對附件內文','Could not verify attachment text')
      }
    },110)
  }
  function update(e,refreshed){
    if(!dialog.open)return
    if(!here()){dialog.close();return}
    const ticket=++seq
    clearTimeout(timer)
    navigated=false
    watching=[]
    list.replaceChildren()
    filters.hidden=mode.value==='commands'
    tag.disabled=['files','attachments'].includes(mode.value)
    tools.hidden=!withContent()||Boolean(!tag.disabled&&tag.value.trim())
    coverage.textContent=''
    const filtering=folder.value.trim()||(!tag.disabled&&tag.value.trim())||Number(days.value)
    summary.textContent=filtering?tr('篩選條件已套用','Filters applied'):tr('篩選條件','Filters')
    status.textContent=tr('搜尋中…','Searching…')
    if(!e?.isComposing)timer=setTimeout(()=>show(ticket,refreshed).catch(()=>{if(ticket===seq){files=null;failed()}}),0)
  }
  input.oninput=folder.oninput=tag.oninput=days.onchange=mode.onchange=update
  input.oncompositionend=folder.oncompositionend=tag.oncompositionend=update
  for(const field of [input,folder,tag])field.onkeydown=e=>{
    if(e.isComposing||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
    e.preventDefault()
    if(e.key==='Enter')list.children[selected]?.click()
    else {navigated=true;choose(selected+(e.key==='ArrowDown'?1:-1))}
  }
  // Clear snippets synchronously on Core's file notifications. Changes from
  // other tabs may arrive while a query or an index read is outstanding.
  const changed=path=>{
    files=null
    latestListing=null
    if(mode.value!=='commands'&&supported.test(path))update()
  }
  const listed=listing=>{
    latestListing=listing
    if(attachmentListingChanged(watching,listing))update()
  }
  const indexChanged=()=>{if(withContent())update(undefined,refreshing)}
  const events=client.eventHook
  events?.addLocalListener('file:listed',listed)
  for(const name of ['file:changed','file:deleted'])events?.addLocalListener(name,changed)
  const stop=()=>dialog.close()
  document.addEventListener('jwk-index-changed',indexChanged)
  document.addEventListener('jwk-stop',stop)
  window.addEventListener('pagehide',stop)
  dialog.onclose=()=>{
    ++seq;clearTimeout(timer)
    events?.removeLocalListener('file:listed',listed)
    for(const name of ['file:changed','file:deleted'])events?.removeLocalListener(name,changed)
    document.removeEventListener('jwk-index-changed',indexChanged)
    document.removeEventListener('jwk-stop',stop)
    window.removeEventListener('pagehide',stop)
    dialog.remove()
  }
  if(attachments?.controls)tools.append(attachments.controls(client,en,()=>update()))
  update()
  input.focus()
}
