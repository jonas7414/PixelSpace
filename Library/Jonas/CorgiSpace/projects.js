// Each Space owns one ordinary Markdown page. Never adopt an unmarked page.
const page = '專案待辦'
const marker = '<!-- dashboard-projects-v1 -->'
const initial = marker+'\n\n## 收件匣\n'

export function parseBoard(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(eol)
  if (lines[0] !== marker) return null
  const projects = []
  let group, fence
  for (let i=1;i<lines.length;i++) {
    const line = lines[i]
    if (fence) {
      if (fence.test(line)) fence=null
      continue
    }
    const block = line.match(/^ {0,3}([\x60]{3,}|~{3,})/)
    if (block) {
      fence = new RegExp('^ {0,3}'+block[1][0]+'{'+block[1].length+',}\\s*$')
      continue
    }
    const heading = line.match(/^##\s+(.+?)\s*$/)
    if (heading) {
      group = {name:heading[1], start:i, tasks:[]}
      projects.push(group)
      continue
    }
    const task = line.match(/^(\s*(?:[*+-]|\d+[.)])\s+\[)([ xX])\]\s+(.+?)\s*$/)
    if (group && task) group.tasks.push({line:i,offset:task[1].length,done:task[2]!==' ',label:task[3]})
  }
  if (!projects.length || fence) return null
  return {lines,eol,projects}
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
  el.title=title
  el.setAttribute('aria-label',title)
  el.onclick=action
  return el
}

export async function mount(client,root) {
  const home=client.currentName()
  if (home===page) return
  let snapshot,board,busy=false,hideDone=false,readonly
  const collapsed=new Set()
  // SilverBullet can replace the dashboard while its modal is open.
  // Tie the transaction to the original Space and page, not that DOM instance.
  const space=client.space
  const active=()=>client.space===space && client.currentName()===home
  let reloadPending=false
  root.addEventListener('ps-projects-refresh',()=>{
    if (busy) reloadPending=true
    else load()
  })
  const status=node('div','pt-status')
  status.setAttribute('role','status')
  const notify=message=>{status.textContent=message}
  const open=()=>client.open({path:page+'.md'})
  const refresh=button('更新','重新整理待辦',()=>load())
  const source=button('開啟筆記','開啟專案待辦筆記',open)
  async function read() {
    try {return await client.space.readPage(page)}
    catch (error) {
      if (error.message==='Not found' && !client.clientSystem.allKnownFiles?.has(page+'.md')) return null
      throw error
    }
  }
  async function load(first=false) {
    if (busy) return
    busy=true
    try {
      const known=client.clientSystem.allKnownFiles?.has(page+'.md')
      const file=first && known===false ? null : await read()
      snapshot=file?.text ?? null
      readonly=client.isReadOnlyMode() || file?.meta?.perm==='ro'
      board=parseBoard(snapshot ?? initial)
      if (!board) {
        notify('「專案待辦」已有其他內容或格式不完整，未修改原筆記。')
        root.replaceChildren(status,source,refresh)
      } else render()
    } catch {
      notify('讀取待辦失敗，請重新整理。')
      root.replaceChildren(status,refresh)
    } finally {
      busy=false
      if (reloadPending) {reloadPending=false;await load()}
    }
  }
  async function save(lines) {
    if (busy || readonly || !active()) return false
    busy=true
    root.inert=true
    const next=lines.join(board.eol)
    const write=async()=>{
      const file=await read()
      if ((file?.text ?? null)!==snapshot) {
        notify('筆記已變更，請重新整理待辦後再試。')
        client.ui.flashNotification(status.textContent,'warning')
        return false
      }
      if (!active() || client.isReadOnlyMode() || file?.meta?.perm==='ro') {
        notify('頁面或權限已變更，請重新整理。')
        return false
      }
      await client.space.writePage(page,next)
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
      notify('未確認儲存成功，請重新整理並檢查寫入權限。')
      return false
    } finally {
      root.inert=false
      busy=false
      if (reloadPending) {reloadPending=false;await load()}
    }
  }
  function add(group) {
    if (readonly || busy || !active()) return
    const dialog=node('dialog','psw-dialog sb-nav-native pt-dialog')
    const form=node('form')
    const input=node('input')
    const label=group ? '新增待辦' : '新增專案'
    input.placeholder=group?'輸入待辦內容':'輸入專案名稱'
    input.setAttribute('aria-label',input.placeholder)
    input.maxLength=group?500:80
    input.required=true
    const error=node('small')
    error.setAttribute('role','alert')
    const submit=node('button','pt-primary','新增')
    submit.type='submit'
    const actions=node('div','pt-actions')
    actions.append(button('取消','取消',()=>dialog.close()),submit)
    form.append(node('strong','',group?group.name+' · '+label:label),input,error,actions)
    dialog.append(form)
    dialog.setAttribute('aria-label',label)
    dialog.onclose=()=>dialog.remove()
    dialog.oncancel=e=>{if(busy)e.preventDefault()}
    form.onsubmit=async e=>{
      e.preventDefault()
      if (busy) return
      const value=input.value.trim()
      if (!value || /\$\{|[\x00-\x1f]|!\[\[|!\[.*\]\(|<[^>]*>/.test(value)) {
        error.textContent='請輸入單行文字，避免嵌入內容或動態指令。'
        return
      }
      const lines=board.lines.slice()
      if (!group) {
        if (board.projects.some(g=>g.name.toLowerCase()===value.toLowerCase())) {
          error.textContent='已有同名專案。'
          return
        }
        lines.push('','## '+value,'')
      } else {
        const at=group.tasks.at(-1)?.line ?? group.start
        lines.splice(at+1,0,'- [ ] '+value)
      }
      form.inert=true
      if (await save(lines)) {
        dialog.close()
        const groupNode=root.querySelectorAll('.pt-group')[group?board.projects.findIndex(g=>g.start===group.start):board.projects.length-1]
        groupNode?.scrollIntoView({block:'nearest'})
      } else {
        form.inert=false
        error.textContent=status.textContent || '此頁已切換或無法寫入。'
      }
    }
    document.body.append(dialog)
    dialog.showModal()
    input.focus()
  }
  function render() {
    notify('')
    const tasks=board.projects.flatMap(g=>g.tasks)
    const top=node('div','pt-top')
    top.append(node('h2','','待辦事項'),node('span','pt-count',tasks.filter(t=>!t.done).length+' 項未完成'))
    const tools=node('div','pt-actions')
    tools.append(refresh)
    if (snapshot!==null) tools.append(source)
    tools.append(button(hideDone?'顯示已完成':'隱藏已完成','切換已完成項目',()=>{hideDone=!hideDone;render()}))
    if (!readonly) {
      const create=button('＋ 專案','新增專案',()=>add())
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
      const toggle=button('',group.name,()=>{
        if (items.hidden) collapsed.delete(group.name)
        else collapsed.add(group.name)
        fold()
      })
      function fold() {
        items.hidden=collapsed.has(group.name)
        toggle.setAttribute('aria-expanded',String(!items.hidden))
      }
      toggle.className='pt-toggle'
      toggle.append(node('strong','',group.name),node('span','pt-count',done+' / '+group.tasks.length))
      fold()
      row.append(toggle)
      if (!readonly) row.append(button('＋ 待辦','新增待辦至'+group.name,()=>{collapsed.delete(group.name);add(group)}))
      for (const task of group.tasks) {
        if (hideDone && task.done) continue
        const label=node('label',task.done?'pt-done':'')
        const check=node('input')
        check.type='checkbox'
        check.checked=task.done
        check.disabled=readonly
        check.onchange=async()=>{
          const lines=board.lines.slice()
          const line=lines[task.line]
          lines[task.line]=line.slice(0,task.offset)+(check.checked?'x':' ')+line.slice(task.offset+1)
          if (!await save(lines)) check.checked=task.done
        }
        label.append(check,node('span','',task.label))
        items.append(label)
      }
      if (!items.childElementCount) items.append(node('small','',group.tasks.length?'全部完成':'尚無待辦事項'))
      card.append(row,items)
      groups.append(card)
    }
    root.replaceChildren(top,status,groups)
  }
  await load(true)
}
