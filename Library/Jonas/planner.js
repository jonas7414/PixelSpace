// All tasks remain in their respective source. Never project future occurrences.
const pad=n=>String(n).padStart(2,'0')
export const localDate=(d=new Date())=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const valid=s=>typeof s==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s).toISOString().slice(0,10)===s
function parts(day){
  if(!valid(day))throw Error('Invalid date')
  return day.split('-').map(Number)
}
export function moveMonth(day,delta){
  const [year,m,d]=parts(day)
  const end=new Date(Date.UTC(year,m+delta,0))
  if(end.getUTCFullYear()<1000||end.getUTCFullYear()>9999)return day
  return end.toISOString().slice(0,8)+pad(Math.min(d,end.getUTCDate()))
}
export function monthDays(day){
  const [year,m]=parts(day)
  const start=(new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7
  const count=new Date(Date.UTC(year,m,0)).getUTCDate()
  return Array.from({length:Math.ceil((start+count)/7)*7},(_,i)=>
    i<start||i>=start+count?null:day.slice(0,8)+pad(i-start+1))
}
const sources=['home','project','markdown']
export function byDate(items,today){
  const days=new Map(),late=[],none=[]
  for(const row of items){
    if(!sources.includes(row.source))continue
    if(row.due===''){none.push(row);continue}
    if(!valid(row.due))continue
    if(row.due<today)late.push(row)
    if(!days.has(row.due))days.set(row.due,[])
    days.get(row.due).push(row)
  }
  late.sort((a,b)=>a.due.localeCompare(b.due))
  return {days,late,none}
}
export function journalName(prefix,day){
  if(typeof prefix!=='string'||!prefix||prefix.length>800||!valid(day))return null
  const name=prefix+day
  return !/[\\:#^$%{}?\x00-\x1f\x7f]/.test(name)&&name.split('/').every(part=>part&&part===part.trim()&&
    !/^[._]|^(?:library|config|databases|ps-recycle|workspaceTransfers|settings|system|templates?|@eadir)(?:\.md)?$/i.test(part))?name:null
}
export const sameTask=(a,b)=>['path','source','pos','label','context','due'].every(key=>a[key]===b[key])
const el=(tag,text,cls)=>{
  const n=document.createElement(tag)
  if(text!=null)n.textContent=text
  if(cls)n.className=cls
  return n
}
const style=`
#jsd-planner { width:min(720px,96vw); padding:clamp(10px,2vw,20px); overflow-wrap:anywhere; }
#jsd-planner .jcal-week { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:3px; text-align:center; margin-block:10px; }
#jsd-planner .jcal-week button { display:grid; place-items:center; padding:3px 0; line-height:1.25; min-height:48px; font-variant-numeric:tabular-nums; }
#jsd-planner .jcal-week small { color:inherit; font-size:.8em; opacity:.8; }
#jsd-planner button[aria-pressed=true] { background:var(--ui-accent-color); color:var(--ui-accent-contrast-color,white); }
#jsd-planner [aria-current=date] { outline:2px solid var(--ui-accent-color); outline-offset:1px; }
#jsd-planner .jcal-task { display:flex; flex-wrap:wrap; width:100%; gap:6px; text-align:start; align-items:center; margin-block:4px; }
#jsd-planner .jcal-task span { flex:1 1 220px; min-width:0; }
#jsd-planner button { white-space:normal; max-width:100%; }
#jsd-planner :is(h2,h3,h4) { margin:8px 0; font:600 1em/1.4 var(--ui-font); }
#jsd-planner [role=status] { display:block; margin:8px 0; }
`
export async function openPlanner(client,en,collectToday,getTasks,goHome,reminders,journalPrefix='Journal/'){
  if(document.querySelector('#jsd-planner[open]'))return
  const t=(zh,english)=>en?english:zh
  const dialog=el('dialog',null,'jsd jwk-files'),title=t('統一行事曆','Calendar')
  dialog.id='jsd-planner'
  dialog.setAttribute('aria-label',title)
  const status=el('small'),view=el('div')
  status.setAttribute('role','status')
  const space=client.space,base=document.baseURI,cfg=client.bootConfig,owner=cfg?.shareOwnerId
  const root=new URL(base)
  const here=()=>client.space===space&&document.baseURI===base&&root.origin===location.origin&&
    /^\/(?:jonas-notes|clay-notes)\/$/.test(root.pathname)&&location.pathname.startsWith(root.pathname)&&
    client.bootConfig===cfg&&cfg?.shareOwnerId===owner
  if(!here())return
  const controller=new AbortController(),{signal}=controller
  let revision=0,timer,today=localDate(),selected=today,mode='day',groups,busy=false
  function dispose(){
    ++revision
    controller.abort()
    clearTimeout(timer)
    dialog.remove()
  }
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  const live=id=>id===revision&&dialog.open&&dialog.isConnected&&here()
  function button(id,label,fn){
    const b=el('button',label)
    b.type='button'
    b.dataset.action=id
    b.onclick=()=>{
      if(!here())return dispose()
      if(!busy||id==='close')fn()
    }
    return b
  }
  const row=(...children)=>{
    const r=el('div',null,'jsd-row')
    r.append(...children)
    return r
  }
  const warn=t('資料已變更或暫時無法讀取，請重新整理。','Data changed or unavailable. Refresh and try again.')
  function failed(id){
    if(live(id)){view.replaceChildren();status.textContent=warn}
    else if(!here())dispose()
    else if(!dialog.open)call('editor.flashNotification',warn,'warning').catch(()=>{})
  }
  async function work(fn){
    if(busy)return
    const id=++revision
    busy=true
    notify.disabled=refresh.disabled=true
    view.inert=true
    dialog.setAttribute('aria-busy','true')
    status.textContent=t('讀取中…','Loading…')
    try{await fn(id)}catch{failed(id)}
    finally{
      if(!here())dispose()
      if(live(id)){
        busy=false
        refresh.disabled=false
        notify.disabled=client.isReadOnlyMode()
        view.inert=false
        dialog.setAttribute('aria-busy','false')
        if(localDate()!==today)checkDay()
      }
    }
  }
  function hidden(name){
    return client.ui?.viewState?.allPages?.some(p=>p.name===name&&p.pageDecoration?.hide===true)
  }
  async function openPage(name,id,pos){
    const {meta}=await space.readPage(name)
    if(!live(id))return
    if(meta?.name!==name||!['ro','rw'].includes(meta.perm)||hidden(name))throw Error('access')
    const ref={path:name+'.md'}
    if(pos!==undefined)ref.details={type:'position',pos}
    dialog.close()
    await call('editor.navigate',ref)
  }
  function jump(item){
    return work(async id=>{
      const result=await collectToday(client,getTasks,()=>live(id))
      if(!live(id))return
      if(!result?.items.some(candidate=>sameTask(candidate,item)))throw Error('changed')
      if(item.source==='home'){
        dialog.close()
        await goHome()
      }else await openPage(item.path.slice(0,-3),id,item.pos)
    })
  }
  function journal(day){
    return work(async id=>{
      const name=journalName(journalPrefix,day)
      if(!name||hidden(name))throw Error('access')
      const exists=await call('space.pageExists',name)
      if(!live(id))return
      if(exists)return openPage(name,id)
      // The native template stamps today's date, even for an arbitrary path.
      if(day!==localDate()||client.isReadOnlyMode()){
        status.textContent=t('找不到這一天的筆記。','No journal entry for this date.')
        return
      }
      const enabled=await call('system.getConfig','journal.enabled',true)
      const prefix=await call('system.getConfig','journal.prefix','Journal/')
      if(!live(id))return
      if(!enabled||prefix!==journalPrefix)throw Error('configuration')
      if(!confirm(t('用原生日記範本開啟或建立今日筆記？','Open or create today’s journal with the native template?')+'\n'+name)){
        status.textContent=t('已取消。','Cancelled.')
        return
      }
      if(!live(id)||!navigator.onLine||!owner)throw Error('offline')
      const reply=await fetch(root.pathname+'.config',{credentials:'same-origin',redirect:'error',cache:'no-store',
        headers:{Accept:'application/json, text/event-stream;q=0'},signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])})
      if(reply.status!==200)throw Error('access')
      const current=await reply.json()
      if(!live(id)||client.isReadOnlyMode()||day!==localDate()||current.readOnly||current.shareOwnerId!==owner||
        current.spaceFolderPath!==cfg.spaceFolderPath)throw Error('changed')
      dialog.close()
      await call('editor.invokeCommand','Journal: Today')
    })
  }
  function choose(day,section='day',focus){
    selected=day
    mode=section
    render()
    if(focus)view.querySelector(focus)?.focus({preventScroll:true})
  }
  function render(){
    const month=el('strong',selected.slice(0,7))
    const step=delta=>choose(moveMonth(selected,delta),'day',delta<0?'[data-action=prev]':'[data-action=next]')
    const prev=button('prev',t('上月','Prev'),()=>step(-1)),next=button('next',t('下月','Next'),()=>step(1))
    const grid=el('div',null,'jcal-week')
    for(const name of en?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['一','二','三','四','五','六','日'])grid.append(el('span',name))
    for(const day of monthDays(selected)){
      if(!day){grid.append(el('span'));continue}
      const count=groups.days.get(day)?.length||0
      const b=button('day',String(Number(day.slice(-2))),()=>choose(day,'day','[data-day="'+day+'"]'))
      b.dataset.day=day
      b.setAttribute('aria-pressed',String(mode==='day'&&day===selected))
      b.setAttribute('aria-label',day+' · '+count+t(' 項待辦',' tasks'))
      if(day===today)b.setAttribute('aria-current','date')
      if(count)b.append(el('small',count))
      grid.append(b)
    }
    const late=t('逾期','Overdue'),none=t('未排程','Unscheduled')
    const filter=(id,text,total)=>{
      const action=id==='day'?'today':id
      const b=button(action,text+' · '+total,()=>choose(id==='day'?today:selected,id,'[data-action="'+action+'"]'))
      b.setAttribute('aria-pressed',String(id===mode&&(mode!=='day'||selected===today)))
      return b
    }
    const shortcuts=row(filter('day',t('今天','Today'),groups.days.get(today)?.length||0),filter('late',late,groups.late.length),filter('none',none,groups.none.length))
    const heading=row(el('strong',mode==='day'?selected:mode==='late'?late:none))
    if(mode==='day'&&journalName(journalPrefix,selected))heading.append(button('journal',t('每日筆記','Daily note'),()=>journal(selected)))
    view.replaceChildren(row(prev,month,next),grid,shortcuts,heading)
    const items=mode==='day'?groups.days.get(selected)||[]:groups[mode]
    const labels={home:t('首頁待辦','Dashboard tasks'),project:'Project Studio',markdown:'Markdown'}
    for(const source of sources){
      const entries=items.filter(item=>item.source===source)
      const list=el('section')
      list.dataset.source=source
      list.append(el('h4',labels[source]+' · '+entries.length))
      let offset=0
      const more=button('more',t('顯示更多','Show more'),append)
      function append(){
        more.remove()
        for(const item of entries.slice(offset,offset+25)){
          const line=button('task',null,()=>jump(item))
          line.className='jcal-task'
          const label=el('span',item.label)
          label.dir='auto'
          line.append(label,el('small',item.context))
          if(mode==='late')line.append(el('time',item.due))
          list.append(line)
        }
        offset+=25
        if(offset<entries.length)list.append(more)
      }
      append()
      view.append(list)
    }
  }
  function load(){
    return work(async id=>{
      const now=new Date(),day=localDate(now)
      if(selected===today)selected=day
      today=day
      clearTimeout(timer)
      timer=setTimeout(checkDay,Math.max(1,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now))
      view.replaceChildren()
      const data=await collectToday(client,getTasks,()=>live(id))
      if(!live(id))return
      groups=byDate(data.items,today)
      render()
      status.textContent=data.partial?t('資料不完整，請確認索引及權限後更新。','Incomplete. Check indexing and permissions, then refresh.'):
        t('只顯示未完成項目。點選待辦回到來源。','Open tasks only. Select a task to return to its source.')
    })
  }
  function checkDay(){
    if(!here())dispose()
    else if(dialog.open&&!busy&&today!==localDate())load()
  }
  const refresh=button('refresh',t('更新','Refresh'),load)
  const close=button('close',t('關閉','Close'),()=>dialog.close())
  const notify=button('reminders',t('提醒','Reminders'),()=>{
    dialog.close()
    Promise.resolve().then(()=>{if(here()&&!client.isReadOnlyMode())return reminders()}).catch(()=>failed(revision))
  })
  dialog.append(el('style',style),row(el('strong',title),notify,refresh,close),status,view)
  dialog.onclose=dispose
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  window.addEventListener('focus',checkDay,{signal})
  window.addEventListener('pagehide',dispose,{signal})
  document.addEventListener('visibilitychange',checkDay,{signal})
  dialog.showModal()
  close.focus({preventScroll:true})
  await load()
}
