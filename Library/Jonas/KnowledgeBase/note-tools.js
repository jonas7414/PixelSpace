// Private workspace only. No remote URLs or rendering of the selected Markdown.
function safeName(value) {
  return typeof value==='string' && value===value.trim() && value.length>0 &&
    !/^[._]|[. ]$|[\\/:*?"<>|[\]#@^$%{}\x00-\x1f\x7f]/.test(value) &&
    !/^(library|config|settings|index|home|system|ps-recycle)$|\.md$/i.test(value)
}
export function targetPath(source,name) {
  const parts=source.split('/')
  if (!parts.every(safeName) || !safeName(name) || new TextEncoder().encode(name).length>230) return null
  parts.pop()
  return [...parts,name].join('/')
}

function inFence(text) {
  let fence=''
  for (const line of text.split('\n')) {
    const match=/^ {0,3}([\x60]{3,}|~{3,})(.*)$/.exec(line)
    if (!match) continue
    if (!fence) fence=match[1]
    else if (match[1].startsWith(fence) && !match[2].trim()) fence=''
  }
  return !!fence
}

export function extraction(text,from,to,source) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from<0 || to<=from || to>text.length) return null
  const selected=text.slice(from,to)
  if (!selected.trim() || inFence(text.slice(0,from)) || inFence(text.slice(0,to))) return null
  // Keep the newline at the old position so a heading or list below stays separate.
  const tail=selected.match(/\n+$/)?.[0]||''
  return {from,to:to-tail.length,body:selected.slice(0,selected.length-tail.length)+'\n\n← [['+source+']]\n'}
}

function scope(client) {
  const space=client.space, page=client.currentName(), view=client.editorView
  const doc=view.state.doc, system=client.clientSystem
  const call=(name,...args)=>system.localSyscall('space.'+name,args)
  const active=()=>client.space===space && client.clientSystem===system && client.currentName()===page && client.editorView===view
  const canWrite=()=>active() && !client.isReadOnlyMode() && !view.state.readOnly &&
    !client.ui.viewState.unsavedChanges && client.ui.viewState.isOnline!==false && navigator.onLine!==false
  const valid=()=>canWrite() && view.state.doc===doc
  return {page,view,doc,active,valid,call,space,client}
}

export async function copyAndVerify(ctx,name,body,approved,replace) {
  const {page,call,doc,view,valid}=ctx
  const target=targetPath(page,name)
  if (!target || target.toLowerCase()===page.toLowerCase() || !body.trim()) return 'name'
  async function create() {
    const file=target.toLowerCase()+'.md'
    if (!approved() || !valid()) return 'changed'
    const files=await call('listFiles')
    if (files.some(f=>f.name.toLowerCase()===file || f.name.toLowerCase().startsWith(target.toLowerCase()+'/')) ||
        await call('fileExists',target+'.md')!==false) return 'exists'
    const original=doc.toString()
    if (replace && (await call('readPage',page))!==original) return 'changed'
    if (!valid() || !approved()) return 'changed'
    // Never retry a write, or delete a copy whose final state is unknown.
    if (await call('writePage',target,body)===false || !ctx.active() ||
        await call('readPage',target)!==body) return 'unconfirmed'
    if (replace) {
      if (!valid() || !approved() || (await call('readPage',page))!==original ||
          !valid() || !approved()) return 'copyOnly'
      view.dispatch({changes:{from:replace.from,to:replace.to,insert:'[['+target+']]'},userEvent:'input'})
    }
    return 'ok'
  }
  return navigator.locks ? navigator.locks.request('ps-new:'+document.baseURI+':'+target.toLowerCase(),create) : create()
}

function element(tag,text,cls) {
  const el=document.createElement(tag)
  if (text!==undefined) el.textContent=text
  if (cls) el.className=cls
  return el
}
function button(label,action) {
  const b=element('button',label)
  b.type='button'
  b.onclick=action
  return b
}

export function show(client,mode,english=false) {
  const tr=(zh,en)=>english?en:zh
  const ctx=scope(client)
  const {view,page,doc,call}=ctx
  const history=mode==='history'
  const title=history?tr('版本歷程','Version history'):tr('選段拆頁','Extract selection')
  const warn=msg=>client.ui.flashNotification(msg,'warning')
  if (!targetPath(page,'Note') || client.getIndexRef().path===page+'.md')
    return warn(tr('請在一般筆記使用。','Open a regular note.'))
  const {from,to}=view.state.selection.main
  const selection=history?null:extraction(doc.toString(),from,to,page)
  if (!history && (!selection || view.state.selection.ranges.length!==1))
    return warn(tr('請先選取一段文字，程式碼和圖表請選取完整區塊。','Select text. Include both fences for code or diagrams.'))
  const dialog=element('dialog',undefined,'psw-dialog psw-note-tools sb-nav-native')
  dialog.setAttribute('aria-label',title)
  const heading=element('div',undefined,'psw-row')
  const status=element('div','','psw-status')
  status.setAttribute('role','status')
  const pane=element('div',undefined,'psw-note-pane')
  let busy=false, epoch=0
  heading.append(element('h2',title),button(tr('關閉','Close'),()=>{if(!busy)dialog.close()}))
  dialog.append(heading,status,pane)
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  dialog.onclose=()=>{++epoch;dialog.remove();if(ctx.active())view.focus()}
  document.body.append(dialog)
  dialog.showModal()
  const alive=()=>dialog.open && ctx.active()
  function preview(body,initial,replace,container=pane) {
    const input=element('input')
    const label=tr('新筆記名稱','New note name')
    input.setAttribute('aria-label',label)
    input.value=initial
    input.placeholder=label
    const hint=element('small')
    const location=element('strong')
    const code=element('pre',body)
    const commit=button(replace?tr('建立並替換選段','Create and replace selection'):tr('另存副本','Save a copy'),async()=>{
      if(busy || !alive())return
      busy=true
      pane.inert=true
      status.textContent=tr('正在核對筆記…','Checking notes…')
      const name=input.value.trim()
      let result
      try { result=await copyAndVerify(ctx,name,body,()=>alive() && commit.isConnected,replace) }
      catch { result='unconfirmed' }
      finally {busy=false;pane.inert=false}
      if(!dialog.open)return
      if(result==='ok'){
        dialog.close()
        client.ui.flashNotification(tr('已建立副本 · ','Created · ')+targetPath(page,name),'info')
        return
      }
      status.textContent=({
        name:tr('請更改名稱。','Choose another name.'),
        exists:tr('同名檔案已存在，請更改名稱。','Name taken. Choose another name.'),
        changed:tr('頁面已變更、唯讀、離線或尚未儲存，請重新開啟。','Changed, read-only, offline or unsaved. Reopen to retry.'),
        copyOnly:tr('已建立副本。原頁已變更，保留原文。','Copy created. The original changed and was left intact.'),
        unconfirmed:tr('未確認新頁寫入，原段落保留。請先檢查副本。','Write unconfirmed. Check for a copy before retrying.')
      })[result]
      if(result!=='name' && result!=='exists')pane.inert=true
    })
    commit.className='psw-primary'
    const update=()=>{
      const target=targetPath(page,input.value.trim())
      commit.disabled=!target
      location.textContent=target?(replace?tr('原處連結 ','Replace with ')+ '[['+target+']]':target+'.md'):tr('請輸入有效檔名，不含路徑或副檔名。','Choose a valid name without a path or extension.')
    }
    hint.textContent=tr('副本位於原資料夾，保留相對附件路徑。','The copy stays in the same folder to preserve relative attachments.')
    input.oninput=update
    update()
    container.append(input,location,hint,code,commit)
    if(!history)input.focus()
  }
  if (!history) {
    const name=doc.sliceString(from,to).split('\n')[0].replace(/^#+\s*/,'').trim().slice(0,60)
    preview(selection.body,targetPath(page,name)?name:'',selection)
    return
  }
  const unavailable=tr('此 Space 未啟用版本歷程。','Version history is disabled for this space.')
  if (!client.bootConfig.revisions || client.bootConfig.revisions==='disabled') {
    status.textContent=unavailable
    return
  }
  const failed=()=>{if(alive())status.textContent=tr('無法取得歷程，請檢查連線與權限。','Could not load history. Check access and connection.')}
  status.textContent=tr('讀取版本…','Loading history…')
  async function load(before) {
    const token=++epoch
    const data=await call('listRevisions',page+'.md',before)
    if (!alive() || epoch!==token)return
    if(data.mode==='disabled'){status.textContent=unavailable;return}
    if (!data.revisions.length){status.textContent=tr('目前沒有版本。','No revisions yet.');return}
    const select=element('select')
    select.setAttribute('aria-label',tr('選擇版本','Revision'))
    for (const {rev,timestamp,message} of data.revisions) {
      if (!/^[a-f0-9]{7,64}$/i.test(rev)) throw Error('Invalid revision')
      select.add(new Option(new Date(timestamp).toLocaleString(english?'en':'zh-TW')+' · '+rev.slice(0,7)+' · '+message.split('\n')[0],rev))
    }
    const detail=element('div',undefined,'psw-note-pane')
    async function compare(){
      const rev=select.value
      const request=++epoch
      status.textContent=tr('讀取版本…','Loading revision…')
      detail.replaceChildren()
      try {
        const [body,diff]=await Promise.all([call('getRevision',page+'.md',rev),call('getRevisionDiff',page+'.md',rev)])
        if(!alive() || request!==epoch)return
        status.textContent=tr('與上一版的差異','Changes from the previous revision')
        detail.append(element('pre',diff||tr('沒有差異','No changes'),'psw-diff'))
        if (!client.isReadOnlyMode() && body.trim()) {
          const base=page.split('/').pop()+'-'+rev.slice(0,7)
          preview(body,base,null,detail)
        } else detail.append(element('pre',body))
      } catch {if(request===epoch)failed()}
    }
    pane.replaceChildren(select)
    if (data.more) pane.append(button(tr('更早版本','Older revisions'),()=>load(select.options[select.length-1].value).catch(failed)))
    pane.append(detail)
    select.onchange=compare
    await compare()
  }
  load().catch(failed)
}
