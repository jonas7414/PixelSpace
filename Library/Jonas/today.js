// On-demand, read-only aggregation. The source applications own all task changes.
const boardFile='Library/DashboardData/tasks.json'
const dayPattern=/^\d{4}-\d\d-\d\d$/
const validDay=s=>typeof s==='string'&&dayPattern.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const two=n=>String(n).padStart(2,'0')
export const localDay=(d=new Date())=>[d.getFullYear(),two(d.getMonth()+1),two(d.getDate())].join('-')
export function period(due,today){
  if(!due)return 'none'
  if(!validDay(due))return null
  if(due<today)return 'late'
  if(due===today)return 'today'
  // Compare calendar labels, not local midnights 23 or 25 hours apart.
  return Date.parse(due)-Date.parse(today)<=7*86400000?'week':null
}
const plain=(s,max)=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s)
function ordinary(name){
  return plain(name,900)&&!/[\\:#^$%{}]/.test(name)&&name.split('/').every(part=>
    part&&part===part.trim()&&!/^[._]|^(?:library|databases|ps-recycle|home|index|settings|system|config|templates?|模板|@eadir)(?:\.md)?$/i.test(part))
}

// Only project schemas count. Ordinary database rows may also have date fields.
function statusOptions(text,id){
  const fence=String.fromCharCode(96).repeat(3)
  const prefix='# Database Studio\n\n'+fence+'json\n'
  if(!text.startsWith(prefix)||!text.endsWith('\n'+fence+'\n'))throw Error('schema')
  const db=JSON.parse(text.slice(prefix.length,-5))
  if(db?.format!=='studio/1'||db.name!==id)throw Error('format')
  if(db.kind!=='project')return null
  const [title,status,date,priority]=db.fields
  if(title.key!=='db_title'||title.type!=='text'||status.key!=='db_status'||status.type!=='select'||
      date.key!=='db_date'||date.type!=='date'||priority.key!=='db_priority'||priority.type!=='select'||
      !Array.isArray(status.options)||status.options.length!==3||new Set(status.options).size!==3||
      !status.options.every(o=>plain(o,2000)))throw Error('fields')
  return status.options
}
function projectTask(text,options){
  const end=text.indexOf('\n---\n',4)
  if(!text.startsWith('---\n')||end<4)throw Error('record')
  const data=Object.create(null)
  for(const line of text.slice(4,end).split('\n')){
    const at=line.indexOf(': '),key=line.slice(0,at)
    if(at<1||!key.startsWith('db_')||key in data)throw Error('field')
    data[key]=JSON.parse(line.slice(at+2))
  }
  const {db_title:label,db_status:state,db_date:due=''}=data
  if(!plain(label,2000)||state!==''&&!options.includes(state)||due!==''&&!validDay(due))throw Error('value')
  return state===options[2]?null:{label,due}
}

// Treat the index as a pointer only. Inline attributes can shadow item fields.
// Never show an index excerpt without finding it in the readable source.
function markdownTask(text,row){
  const [,pos,body,,state]=row
  const line=text.slice(pos,pos+4097).split('\n',1)[0].trimEnd()
  const match=/^[ \t]*(?:[-+*]|\d+[.)])\s+\[([^\]]+)\]\s+(.+)$/.exec(line)
  if(!match||match[1]!==state||/^[xX]$/.test(state)||typeof body!=='string'||
      match[2].trim()!==body.split('\n',1)[0].trim())return null
  const raw=match[2].trim()
  const date=/\[(?:due|date):\s*(\d{4}-\d\d-\d\d)\s*\]/i.exec(raw)||/📅\s*(\d{4}-\d\d-\d\d)\b/.exec(raw)
  const due=date?.[1]||''
  const label=date?raw.replace(date[0],'').trim()||raw:raw
  if(!label||due&&!validDay(due))return null
  return {label,due,pos}
}
const maxBytes=1024*1024
const snapshot=client=>client.ui?.viewState?.allPages
const hiddenPages=client=>new Set((snapshot(client)||[]).filter(p=>p.pageDecoration?.hide===true).map(p=>p.name+'.md'))
export async function collectToday(client,getTasks,active=()=>true){
  const space=client.space
  const live=()=>active()&&client.space===space
  if(!live())return null
  const files=await client.clientSystem.localSyscall('space.listFiles',[])
  if(!live())return null
  const catalog=new Map(files.map(file=>[file.name,file]))
  const items=[]
  let partial=!client.fullIndexCompleted||client.pageListSource!=='index'||!Array.isArray(snapshot(client))
  const hidden=hiddenPages(client)
  let bytes=0
  function reserve(path){
    const size=catalog.get(path)?.size
    if(!live()||!Number.isSafeInteger(size)||size<0||size>maxBytes||bytes+size>16*maxBytes)throw Error('limit')
    bytes+=size
  }
  async function read(path){
    const page=path.slice(0,-3)
    if(hidden.has(path)||client.currentName?.()===page&&client.ui?.viewState?.unsavedChanges)throw Error('unavailable')
    reserve(path)
    const {text,meta}=await space.readPage(page)
    if(!live()||meta?.name!==page||!['rw','ro'].includes(meta.perm)||typeof text!=='string'||text.length>maxBytes)throw Error('unreadable')
    return text
  }
  // Read in small batches. A single malformed file must not hide other sources.
  async function visit(list,limit,fn){
    if(list.length>limit)partial=true
    for(let i=0;i<Math.min(list.length,limit)&&live();i+=4){
      await Promise.all(list.slice(i,Math.min(limit,i+4)).map(async value=>{
        try{await fn(value)}catch{partial=true}
      }))
    }
  }
  if(catalog.has(boardFile)){
    try{
      reserve(boardFile)
      const {data,meta}=await space.readDocument(boardFile)
      if(!live())return null
      if(meta?.name!==boardFile||!['rw','ro'].includes(meta.perm)||data.length>maxBytes)throw Error('unreadable')
      const board=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
      if(board?.format!=='dashboard-tasks/1'||!Array.isArray(board.projects)||board.projects[0]?.name!=='收件匣')throw Error('board')
      let count=0
      outer:for(const group of board.projects){
        if(!plain(group?.name,80)||!Array.isArray(group.tasks)){partial=true;continue}
        for(const task of group.tasks){
          if(++count>2000){partial=true;break outer}
          if(task?.done===true)continue
          if(task?.done!==false||!plain(task.label,500)||task.due!==undefined&&!validDay(task.due)){partial=true;continue}
          items.push({source:'home',label:task.label,due:task.due||'',context:group.name,path:boardFile})
        }
      }
    }catch{partial=true}
  }
  if(!live())return null

  const projectPaths=new Map(),schemas=[]
  for(const path of catalog.keys()){
    const match=/^Databases\/([\p{L}\p{N}_ -]{1,55})\/(Database|R-[a-f0-9-]+)\.md$/u.exec(path)
    if(!match||match[1]!==match[1].trim()||hidden.has(path))continue
    if(match[2]==='Database')schemas.push(match[1])
    else {
      if(!projectPaths.has(match[1]))projectPaths.set(match[1],[])
      projectPaths.get(match[1]).push(path)
    }
  }
  const projects=new Map()
  await visit(schemas.sort(),40,async id=>{
    const options=statusOptions(await read('Databases/'+id+'/Database.md'),id)
    if(options)projects.set(id,options)
  })
  const records=[]
  for(const id of schemas.slice(0,40)){
    if(projects.has(id))for(const path of projectPaths.get(id)||[])records.push({id,path})
  }
  await visit(records,500,async({id,path})=>{
    const task=projectTask(await read(path),projects.get(id))
    if(task)items.push({...task,source:'project',path,context:id})
  })
  if(!live())return null

  if(client.fullIndexCompleted&&client.pageListSource==='index'&&Array.isArray(snapshot(client))){
    let rows
    try{rows=await getTasks()}catch{partial=true}
    if(!live())return null
    if(Array.isArray(rows)){
      if(rows.length>1000)partial=true
      const pages=new Map()
      for(const row of rows.slice(0,1000)){
        if(!Array.isArray(row)){partial=true;continue}
        const [page,pos,,,,done]=row
        if(done!==false||!ordinary(page)||!Number.isSafeInteger(pos)||pos<0)continue
        const path=page+'.md'
        if(hidden.has(path))continue
        if(!catalog.has(path)){partial=true;continue}
        if(!pages.has(path))pages.set(path,new Map())
        pages.get(path).set(pos,row)
      }
      await visit([...pages],200,async([path,entries])=>{
        const text=await read(path)
        for(const row of entries.values()){
          const task=markdownTask(text,row)
          if(task)items.push({...task,source:'markdown',path,context:path.slice(0,-3)})
          else partial=true
        }
      })
    }else partial=true
  }else partial=true
  if(!live())return null
  const latest=hiddenPages(client)
  const indexed=client.fullIndexCompleted&&client.pageListSource==='index'&&Array.isArray(snapshot(client))
  return {items:items.filter(t=>!latest.has(t.path)&&(t.source!=='markdown'||indexed)),partial:partial||!indexed}
}

function el(tag,text,cls){
  const item=document.createElement(tag)
  if(cls)item.className=cls
  if(text!=null)item.textContent=text
  return item
}
function action(label,run){
  const item=el('button',label)
  item.type='button'
  item.onclick=run
  return item
}
const style=`
dialog.jtd { box-sizing:border-box; width:min(730px,94vw); max-height:90dvh; color:var(--root-color); background:var(--root-background-color); padding:clamp(12px,2.8vw,24px); overflow:auto; }
.jtd .jtd-head { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.jtd .jtd-head h2 { flex:1 1 auto; margin:0; font-size:1.2em; }
.jtd .jtd-head time { font-variant-numeric:tabular-nums; }
.jtd .jtd-message { margin:10px 0; font-size:.9em; overflow-wrap:anywhere; }
.jtd [data-period] { border-top:1px solid var(--ui-surface-border-color); padding:12px 0; }
.jtd [data-period] h3 { display:flex; align-items:center; gap:8px; margin:0; font-size:1em; }
.jtd [data-period=late] h3 { color:var(--tone-danger,currentColor); }
.jtd [data-period=today] h3 { color:var(--ui-accent-color); }
.jtd [data-period] h3 span { border-radius:1em; padding:.1em .56em; background:color-mix(in srgb,currentColor 12%,transparent); font-size:.88em; }
.jtd [data-source] { display:grid; grid-template-columns:minmax(0,1fr); gap:4px; margin-top:10px; }
.jtd [data-source] h4 { margin:0; font-size:.86em; opacity:.8; }
.jtd [data-source] button { width:100%; min-height:40px; text-align:start; border:1px solid transparent; display:flex; gap:5px 12px; align-items:center; flex-wrap:wrap; padding:7px 10px; background:var(--subtle-background-color); white-space:normal; }
.jtd [data-source] button:is(:focus-visible,:hover) { border-color:var(--ui-accent-color); }
.jtd [data-source] button span { flex:1 1 190px; min-width:0; overflow-wrap:anywhere; }
.jtd [data-source] small { max-width:100%; overflow-wrap:anywhere; font-size:.82em; }
.jtd [data-source] time { font-variant-numeric:tabular-nums; }
.jtd button { cursor:pointer; color:inherit; }
.jtd button:disabled { opacity:.65; cursor:wait; }
@media(max-width:480px){.jtd .jtd-head h2 {flex-basis:100%}.jtd [data-source] button span {flex-basis:100%}}
`
export function openToday(client,en,getTasks,goHome){
  if(document.querySelector('dialog.jtd[open]'))return
  const tr=(zh,eng)=>en?eng:zh
  const periods={late:tr('逾期','Overdue'),today:tr('今天','Today'),week:tr('未來七天','Next seven days'),none:tr('未排程','Unscheduled')}
  const sources={home:tr('首頁待辦','Dashboard tasks'),project:'Project Studio',markdown:'Markdown'}
  const space=client.space,base=document.baseURI
  const title=tr('今日總覽','Today')
  const dialog=el('dialog',null,'jwk-files jtd')
  dialog.setAttribute('aria-label',title)
  const head=el('div',null,'jtd-head'),date=el('time')
  const message=el('div',null,'jtd-message'),body=el('div')
  message.setAttribute('role','status')
  const refresh=action(tr('更新','Refresh'),load)
  refresh.dataset.refresh=''
  const close=action(tr('關閉','Close'),()=>dialog.close())
  close.autofocus=true
  head.append(el('h2',title),date,refresh,close)
  dialog.append(el('style',style),head,message,body)
  let revision=0,day='',timer
  const here=()=>client.space===space&&document.baseURI===base
  const live=rev=>dialog.open&&dialog.isConnected&&rev===revision&&here()
  const call=(name,...args)=>client.clientSystem.localSyscall(name,args)
  async function jump(row,rev){
    if(!live(rev))return
    try{
      if(row.source==='home'){
        dialog.close()
        await goHome()
      }else{
        const name=row.path.slice(0,-3)
        const {meta}=await space.readPage(name)
        if(!live(rev))return
        if(meta?.name!==name||!['rw','ro'].includes(meta.perm)||hiddenPages(client).has(row.path))throw Error('access')
        const ref={path:row.path}
        if(row.pos!==undefined)ref.details={type:'position',pos:row.pos}
        dialog.close()
        await call('editor.open',ref)
      }
    }catch{
      if(!here())return
      const warning=tr('無法開啟來源，請確認權限再更新。','Unable to open the source. Check access and refresh.')
      if(live(rev)){body.replaceChildren();message.textContent=warning}
      else if(!dialog.open)await call('editor.flashNotification',warning,'warning')
    }
  }
  function render({items,partial},rev){
    const fragment=document.createDocumentFragment()
    const groups=new Map(Object.keys(periods).map(k=>[k,[]]))
    for(const item of items)groups.get(period(item.due,day))?.push(item)
    let shown=0
    for(const [key,rows] of groups){
      shown+=rows.length
      const section=el('section')
      section.dataset.period=key
      const h=el('h3',periods[key])
      h.append(el('span',rows.length))
      section.append(h)
      rows.sort((a,b)=>a.due.localeCompare(b.due)||a.context.localeCompare(b.context)||a.label.localeCompare(b.label))
      for(const [source,name] of Object.entries(sources)){
        const group=rows.filter(row=>row.source===source)
        if(!group.length)continue
        const list=el('div')
        list.dataset.source=source
        list.append(el('h4',name))
        let offset=0
        const more=action(tr('顯示更多','Show more'),append)
        function append(){
          if(!live(rev))return
          for(const row of group.slice(offset,offset+25)){
            const button=action(null,()=>jump(row,rev))
            const label=el('span',row.label)
            label.dir='auto'
            button.append(label,el('small',row.context))
            if(row.due)button.append(el('time',row.due))
            list.append(button)
          }
          offset+=25
          if(offset<group.length)list.append(more)
          else more.remove()
        }
        append()
        section.append(list)
      }
      fragment.append(section)
    }
    body.replaceChildren(fragment)
    message.textContent=partial
      ?tr('部分資料尚未索引、超出上限或無法讀取。請稍後更新。','Some items are not indexed, over the limit or unavailable. Refresh to retry.')
      :shown?tr('只讀檢視。點選待辦回到來源編輯。','Read only. Select a task to edit at its source.')
        :tr('這段期間沒有待辦。','No tasks in this time range.')
  }
  function checkDay(){
    if(!here()||!dialog.isConnected){dispose();return}
    if(localDay()!==day)load()
  }
  async function load(){
    const rev=++revision
    if(!live(rev)){dispose();return}
    clearTimeout(timer)
    const now=new Date()
    day=localDay(now)
    date.textContent=day
    const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
    timer=setTimeout(checkDay,Math.max(1,next.getTime()-now.getTime()))
    body.replaceChildren()
    if(document.activeElement===refresh)close.focus({preventScroll:true})
    refresh.disabled=true
    dialog.setAttribute('aria-busy','true')
    message.textContent=tr('正在讀取待辦…','Reading tasks…')
    try{
      const result=await collectToday(client,getTasks,()=>live(rev))
      if(result&&live(rev))render(result,rev)
    }catch{
      if(live(rev))message.textContent=tr('讀取失敗，請確認連線與權限再更新。','Unable to read tasks. Check connection and access, then refresh.')
    }finally{
      if(!here())dispose()
      if(live(rev)){refresh.disabled=false;dialog.setAttribute('aria-busy','false')}
    }
  }
  // Core also binds Escape at document level. Leave IME and nested dialogs alone.
  function escape(event){
    if(event.key!=='Escape'||event.isComposing||!dialog.open||!dialog.contains(document.activeElement))return
    event.preventDefault()
    event.stopPropagation()
    dialog.close()
  }
  function dispose(){
    ++revision
    clearTimeout(timer)
    window.removeEventListener('keydown',escape,true)
    window.removeEventListener('focus',checkDay)
    document.removeEventListener('visibilitychange',checkDay)
    window.removeEventListener('pagehide',dispose)
    dialog.remove()
  }
  dialog.onclose=dispose
  dialog.onkeydown=event=>event.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  close.focus({preventScroll:true})
  window.addEventListener('keydown',escape,true)
  window.addEventListener('focus',checkDay)
  document.addEventListener('visibilitychange',checkDay)
  window.addEventListener('pagehide',dispose)
  load()
}
