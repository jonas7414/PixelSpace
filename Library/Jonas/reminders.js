// Only the local schedule and delivery marker persist. Never retain task text.
const validate=condition=>{if(!condition)throw Error('unavailable')}
const two=n=>String(n).padStart(2,'0')
const day=d=>[d.getFullYear(),two(d.getMonth()+1),two(d.getDate())].join('-')
export function nextCheck(options,now){
  if(!options||!/^([01]\d|2[0-3]):[0-5]\d$/.test(options.time))return Infinity
  if(Number.isSafeInteger(options.snooze)&&options.snooze>0)return options.snooze
  const [h,m]=options.time.split(':').map(Number)
  return +new Date(now.getFullYear(),now.getMonth(),now.getDate()+(options.day===day(now)?1:0),h,m)
}
export function afterCheck(options,now){
  const regular={...options,snooze:0}
  return nextCheck(regular,now)<=+now?{...regular,day:day(now)}:regular
}
export function countDue(items,now){
  const today=day(now),tomorrow=day(new Date(now.getFullYear(),now.getMonth(),now.getDate()+1))
  const counts=[0,0,0]
  for(const {due} of items)if(due&&due<=tomorrow)counts[due<today?0:due===today?1:2]++
  return counts
}
export function reminderScope(root,href,cfg,remote){
  const base=new URL(root),location=new URL(href)
  validate(base.origin===location.origin&&/^\/(jonas-notes|clay-notes)\/$/.test(base.pathname)&&
    location.pathname.startsWith(base.pathname)&&/^[a-f0-9]{64}$/.test(cfg.shareOwnerId)&&cfg.spaceFolderPath&&
    cfg.shareOwnerId===remote.shareOwnerId&&cfg.spaceFolderPath===remote.spaceFolderPath&&
    !cfg.ephemeralStorage&&!cfg.readOnly&&!remote.ephemeralStorage&&!remote.readOnly)
  return 'ps.reminders:'+base.pathname+cfg.shareOwnerId
}
export async function deliver(permission,notify,flash){
  if(permission==='granted'){
    try{await notify();return 'system'}catch{/* Offline worker or unsupported platform */}
  }
  await flash()
  return 'page'
}
const element=(tag,text)=>{
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  return el
}
export function reminders(client,en,collect,getTasks,show){
  const cfg=client.bootConfig,space=client.space,base=document.baseURI
  const key=reminderScope(base,location.href,cfg,cfg)
  const tr=(zh,english)=>en?english:zh
  const permission=()=>globalThis.Notification?.permission
  const read=()=>JSON.parse(localStorage.getItem(key)||'null')
  const save=value=>localStorage.setItem(key,JSON.stringify(value))
  const call=(method,...args)=>client.clientSystem.localSyscall(method,args)
  const error=tr('提醒未確認，請檢查網路、權限與裝置儲存。','Check connectivity, permissions and device storage.')
  const stop=new AbortController(),{signal}=stop
  let timer,dialog,status,checking=false,retryAfter=0
  client.psRemindersStop?.()
  function close(){
    clearTimeout(timer)
    stop.abort()
    dialog?.remove()
  }
  client.psRemindersStop=close
  const active=()=>!signal.aborted&&space===client.space&&document.baseURI===base&&
    cfg===client.bootConfig&&!client.isReadOnlyMode()&&reminderScope(base,location.href,cfg,cfg)===key
  const tell=text=>{if(status?.isConnected)status.textContent=text}
  async function identity(){
    validate(active()&&navigator.onLine)
    const response=await fetch(new URL('.config',base),{headers:{Accept:'application/json, text/event-stream;q=0'},
      signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),credentials:'same-origin',cache:'no-store',redirect:'error'})
    validate(response.ok&&active())
    const remote=await response.json()
    validate(active()&&reminderScope(base,location.href,cfg,remote)===key)
  }
  function schedule(){
    clearTimeout(timer)
    try{
      if(!active())return
      const next=nextCheck(read(),new Date())
      // Recheck the wall clock after sleep, midnight or a timezone change.
      if(Number.isFinite(next))timer=setTimeout(check,Math.min(3600000,Math.max(0,Math.max(next,retryAfter)-Date.now())))
    }catch{tell(error)}
  }
  async function due(){
    const options=read(),now=new Date()
    if(nextCheck(options,now)>+now)return
    const unchanged=()=>active()&&JSON.stringify(options)===JSON.stringify(read())&&day(new Date())===day(now)
    validate(client.fullIndexCompleted&&client.pageListSource==='index')
    await identity()
    const report=await collect(client,getTasks,unchanged)
    validate(report&&unchanged())
    const counts=countDue(report.items,now)
    const summary=tr('逾期、今天、明天','Overdue, today, tomorrow')+' · '+counts.join(' / ')+
      (report.partial?tr('（部分結果）',' (partial)'):'')
    await identity()
    validate(unchanged())
    const generic=tr('請開啟今日總覽查看待辦。','Open Today to review tasks.')
    if(counts.some(Boolean)||report.partial){
      const mode=await deliver(options.system?permission():null,async()=>{
        const reg=await navigator.serviceWorker.getRegistration(base)
        validate(reg?.active&&reg.scope===base&&unchanged())
        // Notifications can appear on a lock screen. No names, dates or text.
        await reg.showNotification('SilverBullet',{body:generic,tag:'ps-due-'+new URL(base).pathname})
      },async()=>{
        validate(unchanged())
        await call('editor.flashNotification',generic)
      })
      tell(summary+' · '+(mode==='system'?tr('系統通知','System notification'):tr('頁內提醒','In-app reminder')))
    }else tell(summary)
    if(unchanged())save(afterCheck(options,now))
  }
  async function check(){
    if(checking)return
    checking=true
    try{
      if(navigator.locks)await navigator.locks.request(key,{signal},due)
      else await due()
      retryAfter=0
    }catch{retryAfter=Date.now()+300000;tell(error)}
    finally{checking=false;schedule()}
  }
  document.addEventListener('jwk-stop',close,{signal})
  window.addEventListener('pagehide',e=>{if(!e.persisted)close()},{signal})
  for(const type of ['focus','pageshow','online'])window.addEventListener(type,()=>{retryAfter=0;schedule()},{signal})
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)schedule()},{signal})
  if(show){
    dialog=element('dialog')
    dialog.className='jsd jwk-files'
    dialog.id='jsd-reminders'
    const title=tr('待辦提醒','Task reminders')
    dialog.setAttribute('aria-label',title)
    status=element('p')
    status.setAttribute('role','status')
    const input=element('input')
    input.type='time';input.value=read()?.time||'09:00'
    input.setAttribute('aria-label',tr('每天提醒時間','Daily reminder time'))
    function button(action,label,fn){
      const b=element('button',label)
      b.type='button';b.dataset.action=action
      b.onclick=async()=>{
        try{validate(active());await fn()}
        catch{tell(error)}
      }
      return b
    }
    const row=(...children)=>{
      const r=element('div')
      r.className='jwk-row'
      r.append(...children)
      return r
    }
    const describe=()=>{
      const options=read(),next=nextCheck(options,new Date())
      tell(Number.isFinite(next)?tr('下一次 ','Next ')+new Date(next).toLocaleString()+' · '+
        (options.system&&permission()==='granted'?tr('系統通知','System notification'):tr('頁內提醒','In-app reminder')):
        tr('尚未啟用','Off'))
    }
    // Invalidate outstanding prompts even when a second tab disables an
    // already empty schedule. No lock is held across a permission prompt.
    const generation=key+':generation'
    let operation=0,pending=0
    function begin(){
      const token=++operation,revision=localStorage.getItem(generation),prior=localStorage.getItem(key)
      pending++
      dialog.setAttribute('aria-busy','true')
      return {
        current:()=>dialog.open&&active()&&token===operation&&revision===localStorage.getItem(generation)&&prior===localStorage.getItem(key),
        done:()=>{if(--pending===0)dialog.removeAttribute('aria-busy')}
      }
    }
    async function update(fn){
      const task=begin()
      try{await fn(task.current)}finally{task.done()}
    }
    async function enable(system,current){
      const time=input.value
      validate(Number.isFinite(nextCheck({time},new Date())))
      let granted=false
      if(system&&globalThis.Notification){
        try{granted=(await Notification.requestPermission())==='granted'}catch{/* in-app only */}
      }
      if(!current())return
      await identity()
      if(!current())return
      const prior=read()
      save({time,system:granted,day:prior?.day||'',snooze:0})
      describe()
      if(system&&!granted)tell(tr('未取得通知權限，已改用頁內提醒。','Notifications unavailable. In-app reminders enabled.'))
      retryAfter=0
      schedule()
    }
    dialog.append(row(element('strong',title),button('close',tr('關閉','Close'),()=>dialog.close())),
      element('p',tr('每天查看逾期、今天及明天到期的未完成事項。僅此瀏覽器與目前帳號。分頁需保持開啟，休眠可能延遲，重開時補查。系統通知不顯示內容。',
        'Checks overdue tasks and deadlines today and tomorrow on this browser and account. Keep a tab open. Sleep can delay delivery. Reopening catches up. No task text appears in system notifications.')),
      row(input,button('inapp',tr('使用頁內提醒','Enable in-app'),()=>update(current=>enable(false,current))),
        button('notify',tr('啟用系統通知','Enable notifications'),()=>update(current=>enable(true,current)))),
      row(button('later',tr('稍後 15 分鐘提醒','Snooze 15 min'),()=>update(async current=>{
        await identity()
        const options=read()
        if(!options)return tell(tr('請先啟用提醒。','Enable reminders first.'))
        if(!current())return
        save({...options,snooze:Date.now()+900000})
        describe();schedule()
      })),button('disable',tr('停用提醒','Disable'),()=>{
        operation++
        localStorage.setItem(generation,crypto.randomUUID())
        localStorage.removeItem(key);schedule();describe()
      })),status)
    if(!navigator.locks)dialog.append(element('p',tr('此瀏覽器無法協調分頁，請只開一個分頁以免重複提醒。','Use one tab to avoid duplicates on this browser.')))
    dialog.onclose=()=>dialog.remove()
    dialog.onkeydown=e=>e.stopPropagation()
    document.body.append(dialog)
    dialog.showModal()
    describe()
  }
  schedule()
}
