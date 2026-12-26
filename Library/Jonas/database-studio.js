// Database Studio — ordinary Markdown records, no external services.
const root='Databases/', schema='/Database', modes=['table','board','calendar','gallery']
const types=['text','number','select','date','check','url','tags']
const validName=s=>typeof s==='string'&&/^[\p{L}\p{N}_ -]{1,55}$/u.test(s)&&s===s.trim()&&!!s
const plain=s=>typeof s==='string'&&s.length<=2000&&!/[\u0000-\u001f]/.test(s)
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}
const bad='資料格式不符，未覆寫原檔 · Invalid data'
const stale='資料已變更，請重新整理 · Refresh before editing'
const clone=v=>JSON.parse(JSON.stringify(v))
const iso=(y,m,d)=>[String(y).padStart(4,'0'),String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')
function value(f,v) {
  if(f.type==='check'){ensure(typeof v==='boolean',bad);return v}
  if(v==='')return ''
  if(f.type==='number'){ensure((typeof v==='string'&&v.trim()!==''||typeof v==='number')&&Number.isFinite(Number(v)),'請輸入數字 · Invalid number');return Number(v)}
  ensure(plain(v),bad)
  if(f.type==='url'){
    let url
    try{url=new URL(v)}catch{}
    ensure(/^https?:\/\/[^\s\\]+$/i.test(v)&&url&&!url.username&&!url.password,'請填寫 HTTP(S) 網址 · Invalid URL')
  }
  if(f.type==='tags'){
    const tags=[...new Set(v.split(/[,，]/).map(x=>x.trim()).filter(Boolean))]
    ensure(tags.length<=30&&tags.every(x=>x.length<=60),'標籤過長或過多 · Too many or long tags')
    return tags.join(', ')
  }
  if(f.type==='date')ensure(/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'日期無效 · Invalid date')
  if(f.type==='select')ensure(f.options.includes(v),bad)
  return v
}
const ops=['=','!=','~','>','<','>=','<=']
function validate(db){
  ensure(db?.format==='studio/1'&&validName(db.name)&&Array.isArray(db.fields)&&Array.isArray(db.views),bad)
  const keys=new Set(), labels=new Set()
  for(const f of db.fields){
    ensure(validName(f.label)&&!labels.has(f.label)&&/^db_[\p{L}\p{N}_-]+$/u.test(f.key)&&!keys.has(f.key)&&types.includes(f.type),bad)
    if(f.type==='select')ensure(Array.isArray(f.options)&&f.options.length>0&&f.options.every(o=>plain(o)&&o.trim())&&new Set(f.options).size===f.options.length,bad)
    keys.add(f.key);labels.add(f.label)
  }
  ensure(db.fields[1]?.key==='db_status'&&db.fields[1].type==='select'&&db.fields[2]?.key==='db_date'&&db.fields[2].type==='date',bad)
  ensure(db.fields[0]?.key==='db_title'&&db.fields[0].type==='text',bad)
  if(db.kind==='project')ensure(db.fields[1].options.length===3&&db.fields[3]?.key==='db_priority'&&db.fields[3].type==='select'&&db.fields[3].options.length===3,bad)
  for(const v of db.views){
    ensure(validName(v.name)&&modes.includes(v.mode)&&plain(v.search)&&Array.isArray(v.filters)&&Array.isArray(v.sorts),bad)
    for(const r of v.filters)ensure(keys.has(r.key)&&ops.includes(r.op)&&plain(r.val),bad)
    for(const r of v.sorts)ensure(keys.has(r.key)&&['asc','desc'].includes(r.dir),bad)
    for(const [k,t] of [['group','select'],['date','date']])ensure(db.fields.some(f=>f.key===v[k]&&f.type===t),bad)
  }
  return db
}
const fence=String.fromCharCode(96).repeat(3)
const prefix='# Database Studio\n\n'+fence+'json\n'
function encode(db){return prefix+JSON.stringify(validate(db),null,2)+'\n'+fence+'\n'}
function decode(text){
  ensure(text.startsWith(prefix)&&text.endsWith('\n'+fence+'\n'),bad)
  return validate(JSON.parse(text.slice(prefix.length,-5)))
}
function blank(db){return Object.fromEntries(db.fields.map(f=>[f.key,f.type==='check'?false:'']))}
function parseRow(db,text){
  const end=text.indexOf('\n---\n',4)
  ensure(text.startsWith('---\n')&&end>3,bad)
  const data=blank(db),seen=new Set()
  for(const line of text.slice(4,end).split('\n')){
    const i=line.indexOf(': '),k=line.slice(0,i),f=db.fields.find(f=>f.key===k)
    ensure(i>0&&f&&!seen.has(k),bad)
    seen.add(k)
    data[k]=value(f,JSON.parse(line.slice(i+2)))
  }
  ensure(data.db_title.trim(),bad)
  return {data,body:text.slice(end+5)}
}
function serialize(db,data,body){
  ensure(data.db_title.trim(),'請填寫名稱 · Name required')
  return '---\n'+db.fields.map(f=>f.key+': '+JSON.stringify(value(f,data[f.key]))).join('\n')+'\n---\n'+body
}
// Reuse the same comparison rules for path order, field filters and saved sorts.
const textOrder=new Intl.Collator('zh-Hant',{numeric:true,sensitivity:'base'})
function compare(a,b){
  return typeof a==='number'&&typeof b==='number'?a-b:textOrder.compare(String(a),String(b))
}
export function project(db,rows,v){
  const q=v.search.trim().toLowerCase()
  return rows.filter(({data:d})=>(!q||Object.values(d).some(x=>String(x).toLowerCase().includes(q)))&&v.filters.every(r=>{
    const a=d[r.key],b=r.val
    if(r.op==='~')return String(a).toLowerCase().includes(b.toLowerCase())
    if(a===''||b==='')return r.op==='='?a===b:r.op==='!='&&a!==b
    const n=typeof a==='number'?a-Number(b):compare(a,b)
    return {'=':n===0,'!=':n!==0,'>':n>0,'<':n<0,'>=':n>=0,'<=':n<=0}[r.op]
  })).sort((a,b)=>{
    for(const r of v.sorts){
      const x=a.data[r.key],y=b.data[r.key]
      if(x===y)continue
      if(x===''||y==='')return x===''?1:-1
      const n=compare(x,y)
      if(n)return r.dir==='desc'?-n:n
    }
    return compare(a.path,b.path)
  })
}
// Only the unfiltered default table is ordered by path. A saved sort,
// filtered view or project summary needs all rows for a correct first page.
export async function readRows(store,db,paths,preview,active=()=>true){
  const ordered=paths.slice().sort(compare)
  const records=[]
  for(let i=0;i<ordered.length;){
    if(!active())return null
    const first=preview&&i<50
    const end=Math.min(ordered.length,i+8,first?50:Infinity)
    const batch=await Promise.all(ordered.slice(i,end).map(async path=>{
      const row=await store.read(path)
      if(!row)return null
      try{return {path,text:row.text,...parseRow(db,row.text)}}catch{return null}
    }))
    if(!active())return null
    records.push(...batch.filter(Boolean))
    i=end
    if(first&&i===50&&i<ordered.length&&records.length===50){
      if(await preview(records.slice())===false)return null
    }
  }
  return records
}
// Pass a single sorted snapshot of paths. Each preview reads at most one
// page, never commits these partial rows to the editable database.
export async function previewPage(store,db,ordered,page,active){
  const start=page*50
  ensure(Number.isSafeInteger(page)&&page>=0&&start<ordered.length,bad)
  const paths=ordered.slice(start,start+50)
  const records=await readRows(store,db,paths,null,active)
  if(!records)return null
  return {records,start,end:start+paths.length,skipped:paths.length-records.length}
}
function adapter(client){
  const space=client.space
  async function read(path){
    try{return await space.readPage(path)}
    catch(e){if(e.message==='Not found'&&!client.clientSystem?.allKnownFiles?.has(path+'.md'))return null;throw e}
  }
  async function put(path,before,next,guard){
    const commit=async()=>{
      const old=await read(path)
      ensure((old?.text??null)===before,stale)
      if(guard)ensure((await read(guard.path))?.text===guard.text,stale)
      ensure(client.space===space&&!client.isReadOnlyMode()&&old?.meta?.perm!=='ro','目前唯讀 · Read only')
      ensure(client.currentName()!==path,'請先離開該筆記 · Close this page first')
      await space.writePage(path,next)
      ensure((await read(path))?.text===next,'儲存未確認 · Save unconfirmed')
    }
    return navigator.locks? navigator.locks.request('database-studio:'+document.baseURI,commit):commit()
  }
  const names=async()=> (await space.fetchPageList()).map(p=>p.name)
  return {read,put,names}
}
const fields=(en)=>[
  {key:'db_title',label:en?'Name':'名稱',type:'text'},
  {key:'db_status',label:en?'Status':'狀態',type:'select',options:en?['To do','In progress','Done']:['待處理','進行中','已完成']},
  {key:'db_date',label:en?'Date':'日期',type:'date'}
]
const defaults=()=>({mode:'table',search:'',group:'db_status',date:'db_date',filters:[],sorts:[]})
const el=(tag,cls='',text)=>{
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(text!==undefined)n.textContent=text
  return n
}
const group=(cls,...kids)=>{const n=el('div',cls);n.append(...kids);return n}
function input(type,val='',label=''){
  const n=el('input')
  n.type=type
  if(type==='checkbox')n.checked=!!val
  else n.value=val
  if(type==='number')n.step='any'
  n.placeholder=label;n.setAttribute('aria-label',label)
  return n
}
function select(items,current,label){
  const n=el('select')
  n.setAttribute('aria-label',label)
  for(const [key,text] of items)n.add(new Option(text,key))
  n.value=current
  return n
}
export function summaries(records,key){
  let count=0,sum=0
  for(const {data} of records)if(Number.isFinite(data[key])){count++;sum+=data[key]}
  return count?{sum,mean:sum/count}:null
}
export function milestones(db,records){
  const groups=new Map()
  for(const {data} of records){
    const name=data.db_milestone||''
    if(!groups.has(name))groups.set(name,{name,total:0,done:0,next:''})
    const g=groups.get(name)
    g.total++
    if(data.db_status===db.fields[1].options[2])g.done++
    else if(data.db_date&&(!g.next||data.db_date<g.next))g.next=data.db_date
  }
  return [...groups.values()].sort((a,b)=>(a.next||'Z').localeCompare(b.next||'Z'))
}
function projectSchema(name,en){
  const base=fields(en)
  base[0].label=en?'Task':'任務'
  base[2].label=en?'Due date':'截止日期'
  base.push({key:'db_priority',type:'select',label:en?'Priority':'優先度',options:en?['High','Medium','Low']:['高','中','低']})
  base.push({key:'db_milestone',type:'text',label:en?'Milestone':'里程碑'})
  return {format:'studio/1',kind:'project',name,fields:base,views:[]}
}
const localDay=(now=new Date())=>iso(now.getFullYear(),now.getMonth()+1,now.getDate())
function taskFlags(db,data,today){
  const done=data.db_status===db.fields[1].options[2]
  const due=data.db_date
  return {done,late:!done&&!!due&&due<today,today:!done&&due===today,
    high:!done&&data.db_priority===db.fields[3].options[0]}
}
function totals(db,rows,today){
  const stats={done:0,late:0,today:0,high:0}
  for(const row of rows){
    const flags=taskFlags(db,row.data,today)
    for(const key of Object.keys(stats))if(flags[key])stats[key]++
  }
  stats.percent=rows.length?Math.round(100*stats.done/rows.length):0
  return stats
}
export function open(client,en=false,navigate,projectsOnly=false,previewOnly=false){
  const current=document.querySelector('dialog.jds')
  if(current){current.focus();return}
  const tr=(a,b)=>en?b:a, store=adapter(client)
  const modal=el('dialog','jds')
  modal.setAttribute('aria-label',projectsOnly?'Project Studio':'Database Studio')
  const head=el('header'),status=el('div','jds-status'),body=el('section'),toolbar=el('div','jds-tools'),output=el('div','jds-output')
  status.setAttribute('role','status')
  let db,meta,rows=[],v=defaults(),busy=false,dirty=false,month=new Date(),skip=0
  month.setDate(1)
  const warn=tr('尚有未儲存的編輯，確定捨棄？','Discard unsaved edits?')
  const leave=()=>!dirty||confirm(warn)
  let loadingRows=false
  function close(){if(leave())modal.close()}
  modal.oncancel=e=>{e.preventDefault();if(!busy || loadingRows)close()}
  modal.onclose=()=>modal.remove()
  modal.append(head,status,body)
  document.body.append(modal);modal.showModal()
  async function run(fn){
    if(busy)return
    status.textContent=''
    try{
      busy=true
      const res=fn()
      if(res?.then){body.inert=true;await res}
    }catch(e){status.textContent=e.message||String(e)}
    finally{body.inert=false;busy=false}
  }
  const btn=(text,action,cls='')=>{
    const b=el('button',cls,text);b.type='button';b.onclick=()=>run(action);return b
  }
  const title=(text,back)=>{
    head.replaceChildren()
    if(back)head.append(btn('‹ '+tr('返回','Back'),()=>{if(leave()){dirty=false;back()}}))
    head.append(el('strong','',text),btn('×',close,'jds-close'))
    head.lastChild.setAttribute('aria-label',tr('關閉','Close'))
    head.lastChild.onclick=()=>{if(!busy || loadingRows)close()}
  }
  const label=(text,n)=>{const l=el('label','',text);l.append(n);return l}
  const primary=(text,fn)=>btn(text,fn,'jds-primary')
  const saveBtn=fn=>primary(tr('儲存','Save'),fn)
  function form(text,back,kids,save){
    title(text,back)
    const wrap=group('jds-form',...kids,saveBtn(save))
    wrap.oninput=()=>{dirty=true}
    body.replaceChildren(wrap)
    wrap.querySelector('input,select')?.focus()
  }
  let quick='',dragged=null
  const startView=()=>db?.kind==='project'?{...defaults(),mode:'board'}:defaults()
  function overview(today){
    const stats=totals(db,rows,today)
    const meter=el('progress')
    meter.max=rows.length||1;meter.value=stats.done
    meter.setAttribute('aria-label',tr('專案進度','Project progress'))
    const progress=group('jps-progress',el('strong','',stats.percent+'%'),meter,
      el('small','',stats.done+' / '+rows.length+tr(' 已完成',' done')))
    const panel=group('jps-overview',progress)
    for(const [key,name] of [['',tr('全部','All')],['late',tr('逾期','Overdue')],['today',tr('今日到期','Due today')],['high',tr('高優先','High')]]){
      const filter=btn(name+' '+(key?stats[key]:rows.length),()=>{quick=quick===key?'':key;draw()})
      filter.dataset.scope=key
      filter.setAttribute('aria-pressed',String(quick===key))
      if(key==='late'&&stats.late)filter.className='jps-late'
      panel.append(filter)
    }
    return panel
  }
  function dropZone(lane,opt,key){
    lane.ondragover=e=>{
      if(!dragged||busy||dragged.data[key]===opt)return
      e.preventDefault()
      e.dataTransfer.dropEffect='move'
      lane.classList.add('jps-target')
    }
    lane.ondragleave=e=>{if(!lane.contains(e.relatedTarget))lane.classList.remove('jps-target')}
    lane.ondrop=e=>{
      e.preventDefault()
      lane.classList.remove('jps-target')
      const r=dragged
      dragged=null
      if(!r||r.data[key]===opt||!rows.includes(r))return
      run(()=>save(r,{...r.data,[key]:opt}))
    }
  }
  function tile(r,picker){
    const node=group('jds-tile',card(r),picker)
    const face=node.firstChild
    face.draggable=true
    face.ondragstart=e=>{
      if(busy){e.preventDefault();return}
      dragged=r
      e.dataTransfer.effectAllowed='move'
      e.dataTransfer.setData('application/x-studio-task','move')
      node.classList.add('jps-moving')
    }
    face.ondragend=()=>{
      dragged=null
      node.classList.remove('jps-moving')
      for(const lane of output.querySelectorAll('.jps-target'))lane.classList.remove('jps-target')
    }
    return node
  }
  async function library(){
    const names=(await store.names()).filter(p=>/^Databases\/[^/]+\/Database$/.test(p)&&validName(p.split('/')[1])).sort()
    db=null;dirty=false
    title(projectsOnly?'Project Studio':'Database Studio')
    const list=group('jds-library',el('h2','',projectsOnly?tr('我的專案','My projects'):tr('我的資料庫','My databases')),
      el('p','',projectsOnly?tr('建立專案後，可用看板管理任務、截止日期和優先度。','Manage tasks, deadlines and priorities on a project board.'):tr('每筆資料是一篇 Markdown 筆記，存放在 Databases/。','Records are Markdown pages under Databases/.')))
    const create=asProject=>{
      const name=input('text','',asProject?tr('例如：網站改版','Website update'):tr('例如：讀書清單','Reading list'))
      const title=asProject?tr('建立專案','New project'):tr('建立資料庫','New database')
      const help=asProject?tr('預設欄位為任務、狀態、截止日期、優先度。','Includes task, status, due date and priority.'):tr('預設欄位為名稱、狀態、日期。可再加入自訂欄位。','Starts with Name, Status and Date. Add custom fields later.')
      form(title,()=>runLater(library),[label(asProject?tr('專案名稱','Project name'):tr('資料庫名稱','Database name'),name),el('small','',help)],async()=>{
        const id=name.value.trim()
        ensure(validName(id),'限 1–55 字，使用文字、數字、空格、- 或 _ · Invalid name')
        const path=root+id+schema
        ensure(!(await store.names()).some(n=>n.toLowerCase().startsWith((root+id+'/').toLowerCase())),'目錄已存在 · Folder already exists')
        await store.put(path,null,encode(asProject?projectSchema(id,en):{format:'studio/1',name:id,fields:fields(en),views:[]}))
        dirty=false
        await load(path,true)
      })
    }
    if(!projectsOnly)list.append(primary('＋ '+tr('建立資料庫','New database'),()=>create(false)))
    list.append(btn('＋ '+tr('建立專案','New project'),()=>create(true),projectsOnly?'jds-primary':''))
    let skipped=0
    for(const path of names){
      if(projectsOnly){
        try{
          const info=decode((await store.read(path)).text)
          if(info.kind!=='project')continue
        }catch{skipped++;continue}
      }
      list.append(btn(path.split('/')[1],()=>load(path,true),'jds-db'))
    }
    if(skipped)list.append(el('small','',skipped+tr(' 個設定檔無法讀取',' unreadable schemas')))
    body.replaceChildren(list)
  }
  const runLater=fn=>queueMicrotask(()=>run(fn))
  function previewTable(next,records){
      const t=el('table'),h=t.createTHead().insertRow(),tbody=t.createTBody()
      for(const f of next.fields)h.append(el('th','',f.label))
      for(const r of records){
        const line=tbody.insertRow()
        for(const f of next.fields)line.insertCell().textContent=String(r.data[f.key])
      }
      return t
  }
  async function load(path,reset=false,all=false){
    const file=await store.read(path)
    ensure(file,stale)
    const next=decode(file.text)
    ensure(path===root+next.name+schema,bad)
    const paths=(await store.names()).filter(p=>p.startsWith(root+next.name+'/R-')&&/^R-[a-f0-9-]+$/.test(p.split('/').at(-1)))
    if(previewOnly&&reset&&paths.length>200&&!all&&next.kind!=='project'){
      const ordered=paths.sort(compare)
      const show=async page=>{
        let result
        loadingRows=true
        try{
          ensure((await store.read(path))?.text===file.text,stale)
          result=await previewPage(store,next,ordered,page,()=>modal.open)
        }finally{loadingRows=false}
        if(!result||!modal.open)return
        const {records,start,end,skipped}=result
        const t=previewTable(next,records)
        const prev=btn(tr('上一頁','Previous'),()=>show(page-1))
        const following=btn(tr('下一頁','Next'),()=>show(page+1))
        prev.disabled=start===0
        following.disabled=end===ordered.length
        const hint=el('small','',tr('唯讀預覽','Read-only preview')+' · '+(start+1)+'–'+end+' / '+ordered.length+
          (skipped?' · '+tr('已略過 ','Skipped ')+skipped:''))
        const expand=primary(tr('載入全部以搜尋與編輯','Load all to search & edit'),()=>load(path,true,true))
        title(next.name,()=>runLater(library))
        body.replaceChildren(group('jds-row',prev,hint,following,expand),group('jds-scroll',t))
      }
      return show(0)
    }
    // Load All already has a preview. Keep it visible while re-reading
    // every row and the schema, without rebuilding the same table twice.
    const preview=reset&&!all&&next.kind!=='project'&&paths.length>50?async first=>{
      // Keep the preview read-only. Do not commit a half-filled working set
      // if the rest of the load fails or the dialog is closed.
      const hint=el('small','',tr('前 50 筆 · 正在載入其餘資料…','First 50 · Loading remaining records…'))
      const t=previewTable(next,first)
      body.replaceChildren(hint,group('jds-scroll',t))
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    }:null
    const previous=Array.from(body.childNodes)
    let records
    loadingRows=true
    try{records=await readRows(store,next,paths,preview,()=>modal.open)}
    catch(error){body.replaceChildren(...previous);throw error}
    finally{loadingRows=false}
    if(!modal.open || !records)return
    skip=paths.length-records.length
    db=next;meta={path,text:file.text};rows=records
    if(reset){v=startView();quick=''}
    dirty=false
    main()
  }
  async function update(next){
    const text=encode(next)
    await store.put(meta.path,meta.text,text)
    db=next;meta.text=text
    for(const r of rows)r.data={...blank(db),...r.data}
    dirty=false;main()
  }
  function newField(){
    const name=input('text','',tr('欄位名稱','Field name'))
    const kind=select(types.map((t,i)=>[t,en?t:['文字','數字','單選','日期','勾選','網址','多標籤'][i]]),'text','Type')
    const opts=input('text','',tr('高, 中, 低','High, Medium, Low'))
    const options=label(tr('選項，以逗號分隔','Comma-separated choices'),opts)
    options.hidden=true;kind.onchange=()=>{options.hidden=kind.value!=='select'}
    form(tr('新增欄位','Add field'),main,[label(tr('名稱','Name'),name),label(tr('類型','Type'),kind),options],async()=>{
      const label=name.value.trim(),key='db_'+label.replaceAll(' ','_')
      ensure(validName(label)&&!db.fields.some(f=>f.key===key||f.label===label),'欄位名稱重複或無效 · Invalid or duplicate field')
      const f={key,label,type:kind.value}
      if(f.type==='select')f.options=[...new Set(opts.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean))]
      await update({...db,fields:[...db.fields,f]})
    })
  }
  function control(f,data,change){
    const n=f.type==='select'?select([['','—'],...f.options.map(o=>[o,o])],data[f.key],f.label):input(f.type==='check'?'checkbox':f.type==='tags'?'text':f.type,data[f.key],f.label)
    if(f.type==='tags')n.placeholder=tr('以逗號分隔','Comma separated')
    n.oninput=()=>{data[f.key]=f.type==='check'?n.checked:n.value;change()}
    return n
  }
  async function save(row,data){
    const path=row?.path??root+db.name+'/R-'+crypto.randomUUID()
    const text=serialize(db,data,row?.body??'\n')
    const parsed=parseRow(db,text)
    await store.put(path,row?.text??null,text,meta)
    const saved={path,text,...parsed}
    if(row)Object.assign(row,saved)
    else rows.push(saved)
    dirty=false;main()
    if(!project(db,[saved],v).length||(db.kind==='project'&&quick&&!taskFlags(db,saved.data,localDay())[quick]))status.textContent=tr("已儲存，目前的篩選條件未包含這筆資料。","Saved outside the current filters.")
  }
  function edit(row,seed={}){
    const data=row?{...row.data}:{...blank(db),db_status:db.fields[1].options[0],...(db.kind==='project'?{db_priority:db.fields[3].options[1]}:{}),...seed}
    const kids=db.fields.map(f=>label(f.label,control(f,data,()=>{dirty=true})))
    if(row)kids.push(btn(tr('開啟筆記 ↗','Open note ↗'),()=>{if(leave()){modal.close();navigate(row.path)}}))
    form(row?tr('編輯資料','Edit record'):(db.kind==='project'?tr('新增任務','Add task'):tr('新增資料','Add record')),main,kids,()=>save(row,data))
  }
  function rules(){
    const draft=clone(v)
    const list=el('div','jds-rules')
    const draw=()=>{
      list.replaceChildren()
      for(const sort of [false,true]){
        const arr=sort?draft.sorts:draft.filters
        list.append(el('strong','',sort?tr('依序排序','Sort by precedence'):tr('符合所有條件','Match all filters')))
        arr.forEach((r,i)=>{
          const k=select(db.fields.map(f=>[f.key,f.label]),r.key,'Field')
          k.onchange=()=>{r.key=k.value;draw()}
          const op=select(sort?[['asc',tr('升冪','Ascending')],['desc',tr('降冪','Descending')]]:ops.map(o=>[o,o==='~'?tr('包含','Contains'):o]),sort?r.dir:r.op,'Operator')
          op.onchange=()=>{r[sort?'dir':'op']=op.value}
          const row=group('jds-row',k,op)
          if(!sort){
            const f=db.fields.find(f=>f.key===r.key)
            const field=input('text',r.val,f.type==='check'?'true / false':f.type==='date'?'YYYY-MM-DD':tr('值','Value'))
            field.oninput=()=>{r.val=field.value};row.append(field)
          }
          row.append(btn('−',()=>{arr.splice(i,1);draw()}));list.append(row)
        })
        list.append(btn(sort?tr('＋ 排序','＋ Sort'):tr('＋ 條件','＋ Filter'),()=>{arr.push(sort?{key:'db_title',dir:'asc'}:{key:'db_title',op:'~',val:''});draw()}))
      }
    }
    draw()
    form(tr('篩選與排序','Filter and sort'),main,[list],()=>{v=draft;dirty=false;main()})
  }
  function saveView(){
    const name=input('text',v.name||'',tr('視圖名稱','View name'))
    form(tr('儲存視圖','Save view'),main,[name],async()=>{
      const id=name.value.trim()
      ensure(validName(id),'名稱無效 · Invalid name')
      if(db.views.some(x=>x.name===id)&&!confirm(tr('覆寫同名視圖？','Replace this view?')))return
      const item={...clone(v),name:id}
      await update({...db,views:[...db.views.filter(x=>x.name!==id),item]})
      v=item;main()
    })
  }
  function main(){
    title(db.name,()=>runLater(library))
    const search=input('search',v.search,tr('搜尋所有欄位','Search fields'))
    search.oninput=()=>{v.search=search.value;draw()}
    const views=select([['',tr('預設視圖','Default')],...db.views.map(x=>[x.name,x.name])],v.name||'',tr('切換視圖','Views'))
    views.onchange=()=>{v=clone(db.views.find(x=>x.name===views.value)||startView());quick='';main()}
    const tabs=group('jds-row')
    modes.forEach((mode,i)=>{
      const b=btn((en?['Table','Board','Calendar','Gallery']:['表格','看板','日曆','圖庫'])[i],()=>{v.mode=mode;main()})
      b.setAttribute('aria-pressed',String(v.mode===mode));tabs.append(b)
    })
    const actions=group('jds-row',search,btn(tr('篩選與排序','Filter & sort')+' '+(v.filters.length+v.sorts.length),rules),btn(tr('＋ 欄位','＋ Field'),newField),primary(db.kind==='project'?tr('＋ 任務','＋ Task'):tr('＋ 資料','＋ Record'),()=>edit()))
    tabs.append(views,btn(tr('儲存視圖','Save view'),saveView),btn(tr('更新','Refresh'),()=>load(meta.path)))
    const milestone=projectSchema(db.name,en).fields[4]
    if(db.kind==='project'&&!db.fields.some(f=>f.key===milestone.key||f.label===milestone.label)){
      actions.append(btn(tr('加入里程碑欄位','Add milestone field'),()=>update({...db,fields:[...db.fields,milestone]})))
    }
    toolbar.replaceChildren(tabs,actions)
    body.replaceChildren(toolbar,output)
    draw()
  }
  function card(r){
    const b=btn('',()=>edit(r),'jds-card')
    if(db.kind==='project'){
      const flags=taskFlags(db,r.data,localDay())
      const badges=group('jps-badges')
      if(r.data.db_milestone)badges.append(el('span','',r.data.db_milestone))
      if(flags.done)badges.append(el('span','jps-done',tr('已完成','Done')))
      if(flags.late)badges.append(el('span','jps-late',tr('逾期','Overdue')))
      if(flags.today)badges.append(el('span','jps-today',tr('今日到期','Due today')))
      if(flags.high)badges.append(el('span','jps-high',tr('高優先','High')))
      if(badges.childElementCount)b.append(badges)
    }
    b.append(el('strong','',r.data.db_title))
    for(const f of db.fields.slice(1)){
      const a=r.data[f.key]
      if(a!=='')b.append(el('small','',f.label+' · '+(typeof a==='boolean'?(a?'✓':'—'):a)))
    }
    return b
  }
  function table(records){
    const t=el('table'),h=t.createTHead().insertRow(),tbody=t.createTBody()
    for(const f of db.fields)h.append(el('th','',f.label))
    h.append(el('th','',tr('操作','Actions')))
    let shown=0
    const more=btn(tr('顯示更多','Show more'),append)
    function append(){
      for(const r of records.slice(shown,shown+50)){
        const row=tbody.insertRow(),data={...r.data}
        if(db.kind==='project'&&taskFlags(db,data,localDay()).late)row.classList.add('jps-overdue')
        const saveButton=saveBtn(()=>save(r,data)),cancel=btn(tr('取消','Cancel'),()=>{dirty=false;main()})
        const detail=btn(tr('詳情','Details'),()=>edit(r))
        saveButton.hidden=cancel.hidden=true
        function change(){
          if(dirty)return
          dirty=true;toolbar.inert=true;more.disabled=true
          
          for(const other of tbody.rows)if(other!==row)other.inert=true
          saveButton.hidden=cancel.hidden=false;detail.hidden=true
          row.className='jds-dirty'
        }
        for(const f of db.fields)row.insertCell().append(control(f,data,change))
        row.insertCell().append(group('jds-row',detail,saveButton,cancel))
        shown++
      }
      more.hidden=shown>=records.length
    }
    append()
    output.append(group('jds-scroll',t),more)
  }
  function draw(){
    toolbar.inert=false
    const today=localDay()
    const isProject=db.kind==='project'
    const records=project(db,rows,v).filter(r=>!isProject||!quick||taskFlags(db,r.data,today)[quick])
    const info=group('jds-row',el('small','',records.length+' / '+rows.length+tr(' 筆',' records')))
    output.replaceChildren(info)
    for(const f of db.fields.filter(f=>f.type==='number')){
      const stats=summaries(records,f.key)
      if(stats)info.append(el('small','',f.label+' · '+tr('合計 ','Sum ')+stats.sum.toLocaleString()+' · '+tr('平均 ','Mean ')+stats.mean.toLocaleString()))
    }
    if(isProject){
      output.prepend(overview(today))
      const report=el('details')
      report.append(el('summary','',tr('里程碑與近期截止日','Milestones and deadlines')))
      for(const g of milestones(db,records)){
        const bar=el('progress')
        bar.max=g.total;bar.value=g.done
        report.append(group('jds-row',el('strong','',g.name||tr('未分組','Ungrouped')),bar,el('small','',g.done+' / '+g.total+' · '+(g.next||'—'))))
      }
      const lines=records.map(({data:d})=>[d.db_date||'—',d.db_status,d.db_priority,d.db_milestone,d.db_title].filter(Boolean).join(' · ')).sort()
      report.append(btn(tr('下載篩選報表','Download filtered report'),()=>{
        const a=el('a')
        a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}))
        a.download='project-'+today+'.txt';a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      }))
      info.after(report)
    }
    if(skip)info.append(el('small','jds-warning',skip+tr(' 篇格式不符，已略過',' unreadable records skipped')))
    if(v.mode==='table')table(records)
    if(v.mode==='gallery')output.append(group('jds-gallery',...records.map(card)))
    if(v.mode==='board'||v.mode==='calendar'){
      const board=v.mode==='board',which=board?'group':'date'
      const fs=db.fields.filter(f=>f.type===(board?'select':'date'))
      const picker=select(fs.map(f=>[f.key,f.label]),v[which],board?'Group':'Date')
      picker.onchange=()=>{v[which]=picker.value;draw()}
      info.append(picker)
      const key=v[which],groups=new Map()
      for(const r of records){
        const a=r.data[key]
        if(!groups.has(a))groups.set(a,[])
        groups.get(a).push(r)
      }
      if(board){
        const lanes=el('div','jds-board')
        for(const opt of [...fs.find(f=>f.key===key).options,'']){
          const list=groups.get(opt)||[]
          const lane=group('jds-lane',group('jds-row',el('strong','',(opt||tr('未分類','Unassigned'))+' · '+list.length),btn('＋',()=>edit(null,{[key]:opt}))))
          for(const r of list){
            const picker=select([['','—'],...fs.find(f=>f.key===key).options.map(o=>[o,o])],opt,tr('移動到','Move to'))
            picker.onchange=()=>{const next=picker.value;picker.value=opt;run(()=>save(r,{...r.data,[key]:next}))}
            lane.append(tile(r,picker))
          }
          dropZone(lane,opt,key)
          lanes.append(lane)
        }
        output.append(lanes)
      }else{
        const y=month.getFullYear(),m=month.getMonth()
        const move=n=>()=>{month.setMonth(m+n);draw()}
        info.append(btn('‹',move(-1)),el('strong','',iso(y,m+1,1).slice(0,7)),btn('›',move(1)),btn(tr('本月','Today'),()=>{month=new Date();month.setDate(1);draw()}))
        const grid=el('div','jds-calendar')
        for(const day of (en?'Sun Mon Tue Wed Thu Fri Sat':'日 一 二 三 四 五 六').split(' '))grid.append(el('small','',day))
        for(let i=0;i<new Date(y,m,1).getDay();i++)grid.append(el('div'))
        for(let day=1;day<=new Date(y,m+1,0).getDate();day++){
          const date=iso(y,m+1,day)
          const cell=group('jds-day',btn(String(day),()=>edit(null,{[key]:date})))
          for(const r of groups.get(date)||[])cell.append(btn(r.data.db_title,()=>edit(r),isProject&&taskFlags(db,r.data,today).late?'jds-event jps-late':'jds-event'))
          grid.append(cell)
        }
        output.append(group('jds-scroll',grid))
        if(groups.has(''))output.append(el('p','',tr('未排程','Unscheduled')),group('jds-gallery',...groups.get('').map(card)))
      }
    }
    if(!records.length)output.append(el('p','',tr('沒有符合的資料。可新增資料或調整條件。','No matches. Add a record or adjust filters.')))
  }
  run(library)
}
