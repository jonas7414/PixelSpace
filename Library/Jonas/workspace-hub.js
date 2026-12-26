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
export function inventory(files){
  return files.filter(f=>visible(f.name)).map(({name:path,lastModified})=>({
    modified:lastModified<1e11?lastModified*1000:lastModified,
    path,name:path.replace(/\.md$/i,''),kind:/\.md$/i.test(path)?'pages':'files'
  }))
}
export function matchNames(rows,q,mode,folder=''){
  const key=q.toLowerCase(),prefix=folder.trim().replace(/\/+$/,'').toLowerCase()
  const hits=[]
  for(const row of rows){
    if(mode!=='all'&&mode!==row.kind)continue
    const name=row.name.toLowerCase()
    if(prefix&&!name.startsWith(prefix+'/'))continue
    let score=name.slice(name.lastIndexOf('/')+1).startsWith(key)?0:name.includes(key)?1:2
    if(score===2){
      let start=0
      for(const c of key){
        const i=name.indexOf(c,start)
        if(i<0){score=3;break}
        start=i+c.length
      }
    }
    if(score<3)hits.push({row,score})
  }
  return hits.sort((a,b)=>a.score-b.score||a.row.name.length-b.row.name.length).slice(0,40).map(x=>x.row)
}
export function excerpts(result,allowed){
  return (result.items??[]).filter(hit=>allowed.has(hit.page)).map(hit=>({
    kind:'text',path:hit.page+'.md',name:hit.page,pos:hit.pos,
    text:hit.excerpt||'',marks:hit.highlights||[]
  }))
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
export function openHub(client,en,health,includeText=true,pagesWithTag){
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
    let syncing=false,version=0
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
      const dirty=client.unsavedChanges||client.ui?.viewState?.unsavedChanges||['dirty','saving'].includes(current?.dataset.state)
      const line=(label,value)=>{
        const wrap=node('div',null,'jwk-row')
        wrap.append(node('span',label),node('strong',value))
        body.append(wrap)
      }
      body.replaceChildren()
      line(tr('網路','Network'),online?tr('已連線','Online'):tr('離線','Offline'))
      line(tr('本頁','Current note'),dirty?tr('尚未儲存','Unsaved'):current?.innerText?.trim()||tr('未確認','Unknown'))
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
        if(syncing||!navigator.onLine)return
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
          sync.disabled=false
        }
        finally{syncing=false;actions.inert=false}
      })
      sync.disabled=!enabled||!registration?.active||!online||!!dirty
      if(enabled&&!registration?.active)line('Service Worker',tr('未啟用','Inactive'))
      actions.append(sync,button(tr('重新檢查','Refresh'),()=>refresh().catch(failed)))
      body.append(actions)
      const offer=(host,name,label)=>{
        if(available.has(name))host.append(button(label,()=>run(name)))
      }
      offer(actions,'Workbench: Maintenance',tr('檢查衝突與失效連結','Conflicts & broken links'))
      offer(actions,'Git: Review conflicts',tr('Git 衝突','Git conflicts'))
      if(restoreFocus)head.querySelector('button').focus()
      body.append(node('h3',tr('版本復原','Restore a version')))
      const versions=node('div',null,'jwk-row')
      offer(versions,'Revision: Page History',tr('本頁版本與還原','Review & restore page'))
      offer(versions,'Revision: Space History',tr('工作區歷史','Space history'))
      if(revision==='managed'&&!dirty&&online&&available.has('Revision: Create snapshot')){
        const snapshot=button(tr('建立此 Space 快照','Snapshot entire space'),()=>{
          if(!syncing&&confirm(tr('提交此 Space 的所有待儲存版本變更？','Commit all pending changes in this space?')))run('Revision: Create snapshot')
        })
        versions.append(snapshot)
      }
      body.append(versions,node('p',versions.childElementCount?
        tr('從歷史檢視差異，再選擇還原。快照包含此 Space 所有待提交的變更。','Review changes before restoring. Snapshots include all pending changes in this space.'):
        tr('此 Space 未提供版本指令，請確認 Revisions 設定與權限。','History unavailable. Check Revisions and access.')))
    }
    refresh().catch(failed)
    dialog.onclose=()=>{watch.abort();dialog.remove()}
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
  body.append(row,filters,list)
  let seq=0,timer,selected=0
  const files=call('space.listFiles').then(inventory).catch(()=>null)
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
  async function show(ticket){
    const q=input.value.trim(),type=mode.value
    const valid=()=>dialog.open&&ticket===seq
    let results=[],notice=''
    if(type==='commands'){
      results=matchNames((await commands()).map(c=>({kind:type,name:c.name,text:c.hint})),q,type)
    }else{
      const rows=await files
      if(!valid())return
      if(!rows)throw Error('Inventory unavailable')
      const prefix=folder.value.trim().replace(/\/+$/,'').toLowerCase()
      const label=tag.disabled?'':tag.value.trim().replace(/^#/,'')
      const cutoff=Date.now()-Number(days.value)*86400000
      const tagged=label?new Set((await pagesWithTag(label)).split('\n')):null
      if(!valid())return
      const scoped=rows.filter(r=>(!prefix||r.path.toLowerCase().startsWith(prefix+'/'))&&
        (days.value==='0'||r.modified>=cutoff)&&(!tagged||(r.kind==='pages'&&tagged.has(r.name))))
      results=matchNames(scoped,q,type)
      if(['words','natural','phrase'].includes(type)||(type==='all'&&includeText&&q)){
        const info=await capabilities()
        if(!info?.ready)backend=null
        if(!valid())return
        if(!info?.ready)notice=tr('全文索引尚未就緒','Full-text index unavailable')
        else if([...q].length<2)notice=tr('全文搜尋至少輸入兩個字元','Type two or more characters')
        else {
          try{
            const found=await call('search.find',q,{scope:'pages',mode:type==='all'?'words':type,limit:50})
            const allowed=new Set(scoped.filter(r=>r.kind==='pages').map(r=>r.name))
            const matches=excerpts(found,allowed)
            const seen=new Set(matches.map(r=>r.path))
            results=[...matches,...results.filter(r=>!seen.has(r.path))]
            if(found.partial||found.total>found.items.length||found.items.length===50)notice=tr('全文僅篩選前 50 筆命中','Text filtered within top 50 hits')
          }catch{notice=tr('全文搜尋無法使用','Text search unavailable')}
        }
      }
    }
    if(!valid())return
    status.textContent=[tr('顯示 ','Showing ')+results.length,notice].filter(Boolean).join(' · ')
    for(const hit of results){
      const b=button(hit.name,()=>{
        if(hit.kind==='commands')return run(hit.name)
        const ref={path:hit.path}
        if(Number.isInteger(hit.pos)&&hit.pos>=0)ref.details={type:'position',pos:hit.pos}
        return finish(()=>call('editor.open',ref))
      })
      if(hit.text){
        const detail=node('small')
        highlight(detail,hit.text,hit.marks||[])
        b.append(detail)
      }
      list.append(b)
    }
    choose(0)
  }
  function update(){
    const ticket=++seq
    clearTimeout(timer)
    list.replaceChildren()
    filters.hidden=mode.value==='commands'
    tag.disabled=mode.value==='files'
    const filtering=folder.value.trim()||(!tag.disabled&&tag.value.trim())||Number(days.value)
    summary.textContent=filtering?tr('篩選條件已套用','Filters applied'):tr('篩選條件','Filters')
    status.textContent=tr('搜尋中…','Searching…')
    timer=setTimeout(()=>show(ticket).catch(()=>{if(ticket===seq)failed()}),input.value?150:0)
  }
  input.oninput=folder.oninput=tag.oninput=days.onchange=mode.onchange=update
  for(const field of [input,folder,tag])field.onkeydown=e=>{
    if(e.isComposing||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
    e.preventDefault()
    if(e.key==='Enter')list.children[selected]?.click()
    else choose(selected+(e.key==='ArrowDown'?1:-1))
  }
  dialog.onclose=()=>{++seq;clearTimeout(timer);dialog.remove()}
  update()
  input.focus()
}
