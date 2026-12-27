// Shared by both themes, stored in the active Space outside the theme packages.
const path='Library/DashboardData/tasks.json'
const initial={format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[]}]}

export function localDay(now=new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
}
function validDay(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value>='1000-01-01' &&
    value<='9999-12-24' && localDay(new Date(value+'T12:00:00'))===value
}
function validNote(value) {
  return typeof value==='string' && value.length<=512 && value.split('/').every(part=>
    part && !/^[._]|(?:^library$|^config$|^ps-recycle$|^system$|^settings$)|[\\:\x00-\x1f]/i.test(part))
}
export function visibleTask(task,filter,day) {
  if (filter==='today') return task.due===day
  if (filter==='week') return task.due>=day && Date.parse(task.due)-Date.parse(day)<7*86400000
  if (filter==='late') return !task.done && task.due<day
  return true
}
// Calendar arithmetic avoids adding 168 hours across a DST boundary.
// A successor belongs to its occurrence, even after it is moved or completed.
export function setDone(board,groupIndex,index,done,day=localDay()) {
  const updated=structuredClone(board)
  const group=updated.projects[groupIndex],task=group.tasks[index]
  if (done && !task.done && (task.weekly || task.repeat) && !task.scheduled) {
    const date=new Date(task.due+'T12:00:00')
    const late=Math.max(0,Date.parse(day)-Date.parse(task.due))
    const anchor=task.anchor||date.getDate()
    if(task.repeat==='month'){
      const now=new Date(day+'T12:00:00')
      const gap=(now.getFullYear()-date.getFullYear())*12+now.getMonth()-date.getMonth()
      date.setDate(1)
      date.setMonth(date.getMonth()+Math.max(1,gap))
      const clamp=()=>date.setDate(Math.min(anchor,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()))
      clamp()
      if(localDay(date)<=day){date.setMonth(date.getMonth()+1,1);clamp()}
    }else{
      const step=task.weekly?7:1
      date.setDate(date.getDate()+step*(1+Math.floor(late/(step*86400000))))
    }
    const due=localDay(date)
    if (!validDay(due)) throw Error('Invalid next date')
    task.scheduled=due
    const next={label:task.label,done:false,due}
    if(task.weekly)next.weekly=true
    else next.repeat=task.repeat
    if(task.repeat==='month')next.anchor=anchor
    if (task.note) next.note=task.note
    group.tasks.splice(index+1,0,next)
  }
  task.done=done
  return updated
}

export function parseBoard(text) {
  let data
  try {data=JSON.parse(text)} catch {return null}
  const valid=(s,max)=>typeof s==='string' && !!s.trim() && s.length<=max && !/[\x00-\x1f]/.test(s)
  if (data?.format!==initial.format || !Array.isArray(data.projects) ||
      data.projects[0]?.name!=='收件匣') return null
  const names=new Set()
  for (const group of data.projects) {
    if (!valid(group?.name,80) || names.has(group.name.toLowerCase()) || !Array.isArray(group.tasks)) return null
    names.add(group.name.toLowerCase())
    if (!group.tasks.every(task=>valid(task?.label,500) && typeof task.done==='boolean' &&
      (task.due===undefined || validDay(task.due)) && (task.note===undefined || validNote(task.note)) &&
      (task.repeat===undefined || (!task.weekly && ['day','month'].includes(task.repeat) && validDay(task.due))) &&
      (task.anchor===undefined || (task.repeat==='month' && Number.isInteger(task.anchor) && task.anchor>=1 && task.anchor<=31)) &&
      (task.weekly===undefined || (task.weekly===true && validDay(task.due))) &&
      (task.scheduled===undefined || validDay(task.scheduled)))) return null
  }
  return data
}

function node(tag,cls,text) {
  const el=document.createElement(tag)
  if (cls) el.className=cls
  if (text!==undefined) el.textContent=text
  return el
}
function button(text,title,action) {
  const el=node('button','',text)
  el.type='button'
  if (text==='⋯') el.className='pt-more'
  el.title=title
  el.setAttribute('aria-label',title)
  el.onclick=action
  return el
}

// A dashboard refresh can replace the entire widget during a click.
// Retain only the view, scoped to this live Space instance.
const views=new WeakMap()
const seenData=new WeakSet()
// Studio can prefill a single Dashboard form. It never receives the board
// or a write primitive. Confirmation uses the normal task transaction.
export async function reviewTask(client,english,title,page,verify,added) {
  if (!title || title.length>120 || /[\x00-\x1f<>]/.test(title) || !validNote(page) || !verify) throw Error('Invalid draft')
  await mount(client,document.createElement('div'),english,'all',false,null,{title,page,verify,added})
}
export async function mount(client,root,english=false,filter='all',hideDone=false,openNote=null,draft=null) {
  const tr=(zh,en)=>english?en:zh
  const display=g=>english && g===board.projects[0] ? "Inbox" : g.name
  const home=client.currentName()
  let snapshot,board,busy=false,readonly
  const collapsed=new Set()
  // SilverBullet can replace the dashboard while its modal is open.
  // Tie the transaction to the original Space and page, not that DOM instance.
  const space=client.space
  const defaults=filter+':'+hideDone
  const remember=()=>views.set(space,{defaults,filter,hideDone})
  const active=()=>client.space===space && client.currentName()===home
  let reloadPending=false
  root.addEventListener('ps-projects-refresh',()=>{
    if (busy) reloadPending=true
    else load()
  })
  const status=node('div','pt-status')
  status.setAttribute('role','status')
  const notify=message=>{status.textContent=message}
  const refresh=button(tr('更新','Refresh'),tr('重新整理待辦','Refresh tasks'),()=>load())
  async function read() {
    try {
      const {data,meta}=await space.readDocument(path)
      return {text:new TextDecoder('utf-8',{fatal:true}).decode(data),meta}
    }
    catch (error) {
      if (error.message==='Not found' && !client.clientSystem.allKnownFiles?.has(path)) return null
      throw error
    }
  }
  async function load(first=false) {
    if (busy) return
    busy=true
    root.setAttribute('aria-busy','true')
    try {
      const known=client.clientSystem.allKnownFiles?.has(path)
      const file=first && known===false && !seenData.has(space) ? null : await read()
      snapshot=file?.text ?? null
      readonly=client.isReadOnlyMode() || file?.meta?.perm==='ro'
      board=snapshot===null ? structuredClone(initial) : parseBoard(snapshot)
      if (!board) {
        notify(tr('待辦資料格式不符，未覆寫原檔。','Invalid task data. The file was left unchanged.'))
        root.replaceChildren(status,refresh)
      } else render()
    } catch {
      notify(tr('讀取待辦失敗，請重新整理。','Could not load tasks. Refresh to retry.'))
      root.replaceChildren(status,refresh)
    } finally {
      root.setAttribute('aria-busy','false')
      busy=false
      if (reloadPending) {reloadPending=false;await load()}
    }
  }
  async function save(updated) {
    if (busy || readonly || !active()) return false
    busy=true
    root.inert=true
    const next=JSON.stringify(updated,null,2)
    const write=async()=>{
      if (!parseBoard(next)) throw Error('Invalid task update')
      if (draft) await draft.verify()
      const file=await read()
      if (!active() || client.isReadOnlyMode() || file?.meta?.perm==='ro') {
        notify(tr('頁面或權限已變更，請重新整理。','Page or permissions changed. Refresh to retry.'))
        return false
      }
      // Two browsers can finish the same occurrence from identical data.
      // Only accept a byte-identical result. Other edits still conflict.
      if (file?.text===next) {
        snapshot=next
        board=parseBoard(next)
        return true
      }
      if ((file?.text ?? null)!==snapshot) {
        notify(tr('待辦資料已變更，請重新整理待辦後再試。','Tasks changed. Refresh before trying again.'))
        client.ui.flashNotification(status.textContent,'warning')
        return false
      }
      await space.writeDocument(path,new TextEncoder().encode(next))
      if ((await read())?.text!==next) throw Error('unconfirmed')
      snapshot=next
      board=parseBoard(next)
      return true
    }
    try {
      const ok=navigator.locks ? await navigator.locks.request('tasks:'+document.baseURI,write) : await write()
      if (ok && active()) {
        if (root.isConnected) render()
        for (const other of document.querySelectorAll('.ps-projects')) {
          if (other!==root) other.dispatchEvent(new Event('ps-projects-refresh'))
        }
      }
      return ok
    } catch {
      notify(tr('未確認儲存成功，請重新整理並檢查寫入權限。','Save unconfirmed. Refresh and check write access.'))
      return false
    } finally {
      root.inert=false
      busy=false
      if (reloadPending) {reloadPending=false;await load()}
    }
  }
  function edit(group,task=null,rename=false) {
    if (readonly || busy || !active()) return
    const index=board.projects.indexOf(group)
    const taskIndex=group?.tasks.indexOf(task)
    const original=board
    const editing=rename || !!task
    const project=!group || rename
    const dialog=node('dialog','psw-dialog sb-nav-native pt-dialog')
    const form=node('form')
    const input=node('input')
    const label=project ? (rename?tr('編輯專案','Edit project'):tr('新增專案','New project')) : (task?tr('編輯待辦','Edit task'):tr('新增待辦','New task'))
    input.placeholder=project?tr('輸入專案名稱','Project name'):tr('輸入待辦內容','Task description')
    input.setAttribute('aria-label',input.placeholder)
    input.maxLength=project?80:500
    input.value=rename?group.name:task?.label || draft?.title || ''
    input.required=true
    const error=node('small')
    error.setAttribute('role','alert')
    const submit=node('button','pt-primary',editing?tr('儲存','Save'):tr('新增','Add'))
    submit.type='submit'
    const actions=node('div','pt-actions')
    const destination=node('select')
    form.append(node('strong','',project?label:display(group)+' · '+label),input)
    const due=node('input'),weekly=node('select'),note=node('input')
    if (!project) {
      due.type='date'
      due.value=task?.due || (filter==='today'?localDay():'')
      for(const [id,title] of [['',tr('不重複','Once')],['day',tr('每日','Daily')],['week',tr('每週','Weekly')],['month',tr('每月','Monthly')]]){
        const option=node('option','',title)
        option.value=id
        weekly.append(option)
      }
      weekly.value=task?.weekly?'week':task?.repeat||''
      weekly.disabled=!!task?.scheduled
      note.value=task?.note || draft?.page || ''
      note.maxLength=512
      note.placeholder=tr('例如 開發筆記/流程','Example: Notes/Design')
      for (const [text,control] of [[tr('到期日','Due date'),due],[tr('重複週期','Repeat'),weekly],[tr('連結筆記','Linked note'),note]]) {
        const option=node('label','pt-option',text)
        control.setAttribute('aria-label',text)
        option.append(control)
        form.append(option)
      }
      if (task?.scheduled)form.append(node('small','',tr('下次已排定 · ','Already scheduled · ')+task.scheduled))
    }
    if (task || draft) {
      destination.setAttribute('aria-label',tr('所屬專案','Project'))
      board.projects.forEach((g,i)=>destination.add(new Option(display(g),String(i),false,i===index)))
      form.append(destination)
    }
    const remove=button(tr('刪除','Delete'),tr('刪除','Delete'),()=>{
      if (rename && group.tasks.length) {
        error.textContent=tr('請先移動或刪除此專案內的待辦。','Move or delete the tasks in this project first.')
        return
      }
      if (window.confirm(tr('確定刪除「','Delete “')+(rename?group.name:task.label)+tr('」？','”?'))) commit(true)
    })
    if (editing) actions.append(remove)
    actions.append(button(tr('取消','Cancel'),tr('取消','Cancel'),()=>dialog.close()),submit)
    form.append(error,actions)
    dialog.append(form)
    dialog.setAttribute('aria-label',label)
    dialog.onclose=()=>dialog.remove()
    dialog.oncancel=e=>{if(busy)e.preventDefault()}
    form.onsubmit=e=>{e.preventDefault();commit(false)}
    async function commit(deleting) {
      if (busy) return
      if (original!==board) {error.textContent=tr('待辦已更新，請重新開啟。','Tasks changed. Reopen this dialog.');return}
      const value=input.value.trim()
      if (!deleting && (!value || /[\x00-\x1f]/.test(value))) {
        error.textContent=tr('請輸入單行文字。','Enter a single line of text.')
        return
      }
      const updated=structuredClone(board)
      const groups=updated.projects
      let target=index
      if (deleting) {
        if (rename) groups.splice(index,1)
        else groups[index].tasks.splice(taskIndex,1)
      } else if (project) {
        if (groups.some((g,i)=>i!==index && g.name.toLowerCase()===value.toLowerCase())) {
          error.textContent=tr('已有同名專案。','This project name is already in use.')
          return
        }
        if (rename) groups[index].name=value
        else target=groups.push({name:value,tasks:[]})-1
      } else if (task) {
        target=Number(destination.value)
        const item=groups[index].tasks[taskIndex]
        item.label=value
        if (target!==index) {
          groups[index].tasks.splice(taskIndex,1)
          groups[target].tasks.push(item)
        }
      } else {
        if (draft) {
          target=Number(destination.value)
          if (!groups[target] || groups[target].tasks.some(t=>t.label.trim().toLowerCase()===value.toLowerCase())) {
            error.textContent=tr('此專案已有相同待辦，請確認內容。','This task already exists in this project.')
            return
          }
        }
        groups[target].tasks.push({label:value,done:false})
      }
      if (!deleting && !project) {
        if ((due.value && !validDay(due.value)) || (weekly.value && !due.value)) {
          error.textContent=tr('請指定有效到期日。','Choose a valid due date.')
          return
        }
        const linked=note.value.trim()
        if (linked && !validNote(linked)) {
          error.textContent=tr('請使用本區筆記名稱。','Enter a note name in this space.')
          return
        }
        const items=groups[target].tasks
        const item=items[task && target===index?taskIndex:items.length-1]
        if (due.value) item.due=due.value
        else delete item.due
        if(weekly.value!=='month'||due.value!==task?.due)delete item.anchor
        delete item.repeat
        delete item.weekly
        if(weekly.value==='week')item.weekly=true
        else if(weekly.value)item.repeat=weekly.value
        if (linked) item.note=linked
        else delete item.note
      }
      if (!deleting) collapsed.delete(groups[target].name)
      form.inert=true
      if (await save(updated)) {
        dialog.close()
        draft?.added?.()
        if (!deleting) root.querySelectorAll('.pt-group')[target]?.scrollIntoView({block:'nearest'})
      } else {
        form.inert=false
        error.textContent=status.textContent || tr('此頁已切換或無法寫入。','The page changed or could not be saved.')
      }
    }
    document.body.append(dialog)
    dialog.showModal()
    input.focus()
  }
  function render() {
    const last=views.get(space)
    if (last?.defaults===defaults) {filter=last.filter;hideDone=last.hideDone}
    if (snapshot!==null) seenData.add(space)
    notify('')
    const tasks=board.projects.flatMap(g=>g.tasks)
    const top=node('div','pt-top')
    top.append(node('h2','',tr('待辦事項','Tasks')),node('span','pt-count',tasks.filter(t=>!t.done).length+tr(' 項未完成',' open')))
    const tools=node('div','pt-actions')
    const day=localDay()
    for (const [key,name] of [['all',tr('全部','All')],['today',tr('今日','Today')],['week',tr('未來七天','Next 7 days')],['late',tr('逾期','Overdue')]]) {
      const count=tasks.filter(t=>!t.done && visibleTask(t,key,day)).length
      const chip=button(name+' '+count,name,()=>{filter=key;remember();render()})
      chip.setAttribute('aria-pressed',String(filter===key))
      tools.append(chip)
    }
    tools.append(refresh)
    tools.append(button(hideDone?tr('顯示已完成','Show completed'):tr('隱藏已完成','Hide completed'),tr('切換已完成項目','Toggle completed tasks'),()=>{hideDone=!hideDone;remember();render()}))
    if (!readonly) {
      const create=button(tr('＋ 專案','+ Project'),tr('新增專案','New project'),()=>edit())
      create.className='pt-primary'
      tools.append(create)
    }
    top.append(tools)
    const groups=node('div','pt-groups')
    for (const group of board.projects) {
      const card=node('div','pt-group')
      const row=node('div','pt-heading')
      const items=node('div','pt-items')
      const done=group.tasks.filter(t=>t.done).length
      const toggle=button('',display(group),()=>{
        if (items.hidden) collapsed.delete(group.name)
        else collapsed.add(group.name)
        fold()
      })
      function fold() {
        items.hidden=collapsed.has(group.name)
        toggle.setAttribute('aria-expanded',String(!items.hidden))
      }
      toggle.className='pt-toggle'
      toggle.append(node('strong','',display(group)),node('span','pt-count',done+' / '+group.tasks.length))
      fold()
      row.append(toggle)
      if (!readonly) {
        row.append(button(tr('＋ 待辦','+ Task'),tr('新增待辦至','Add task to ')+display(group),()=>edit(group)))
        if (group!==board.projects[0]) row.append(button('⋯',tr('編輯專案 ','Edit project ')+group.name,()=>edit(group,null,true)))
      }
      for (const task of group.tasks) {
        if ((hideDone && task.done) || !visibleTask(task,filter,day)) continue
        const label=node('label',task.done?'pt-done':'')
        const check=node('input')
        check.type='checkbox'
        check.checked=task.done
        check.disabled=readonly
        check.onchange=async()=>{
          try {
            const updated=setDone(board,board.projects.indexOf(group),group.tasks.indexOf(task),check.checked)
            if (!await save(updated)) check.checked=task.done
          } catch {
            check.checked=task.done
            notify(tr('請確認到期日並重新整理。','Check the due date and reload.'))
          }
        }
        const text=node('span','',task.label)
        if (task.due) {
          const late=visibleTask(task,'late',day)
          const prefix=late?tr('逾期 · ','Overdue · '):task.due===day?tr('今日 · ','Today · '):''
          text.append(node('small',late?'pt-date pt-overdue':'pt-date',prefix+task.due+(task.weekly?tr(' · 每週',' · Weekly'):task.repeat==='day'?tr(' · 每日',' · Daily'):task.repeat==='month'?tr(' · 每月',' · Monthly'):'')))
        }
        check.setAttribute('aria-label',task.label)
        label.append(check,text)
        const entry=node('div','pt-entry')
        entry.append(label)
        if (task.note && openNote) entry.append(button(tr('筆記','Note'),tr('開啟筆記 ','Open note ')+task.note,()=>{if(active())openNote(task.note)}))
        if (!readonly) entry.append(button('⋯',tr('編輯待辦 ','Edit task ')+task.label,()=>edit(group,task)))
        items.append(entry)
      }
      if (!items.childElementCount) items.append(node('small','',filter!=='all'?tr('無符合項目','No matches'):group.tasks.length?tr('全部完成','All done'):tr('尚無待辦事項','No tasks yet')))
      card.append(row,items)
      groups.append(card)
    }
    const help=node('small','pt-help',tr('專案待辦獨立儲存，勾選不會修改筆記內的清單。','Project tasks are separate from checklists in notes.'))
    root.replaceChildren(top,help,status,groups)
  }
  await load(true)
  if (draft) {
    if (!board?.projects?.length || readonly || !active()) throw Error('Task board unavailable')
    await draft.verify()
    edit(board.projects[0])
  }
}
