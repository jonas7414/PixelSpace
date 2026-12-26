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

// Use the editor's Markdown grammar, including extensions. A link replacing
// a fragment of a token can invalidate the containing page, even after undo.
const wholeNodes=new Set(['WikiLink','Link','Image','InlineCode','CodeBlock','FencedCode','Autolink','URL','Escape','TemplateDirective'])
function intact(node,from,to) {
  if(node.to<=from || node.from>=to)return true
  if(node.type==='FrontMatter')return false
  if(node.type==='FencedCode' && node.children?.filter(n=>n.type==='CodeMark').length!==2)return false
  if(wholeNodes.has(node.type) && (from>node.from || to<node.to))return false
  return !node.children || node.children.every(child=>intact(child,from,to))
}

export function extraction(text,from,to,source,tree) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from<0 || to<=from || to>text.length) return null
  if (tree?.type!=='Document' || tree.from!==0 || tree.to!==text.length || !tree.children?.length)return null
  if (/[\uDC00-\uDFFF]/.test(text.charAt(from)+text.charAt(to)))return null
  const selected=text.slice(from,to)
  if (!selected.trim() || !intact(tree,from,to))return null
  const tail=selected.match(/\n+$/)?.[0]||''
  return {from,to:to-tail.length,body:selected.slice(0,selected.length-tail.length)+'\n\n← [['+source+']]\n'}
}

// SilverBullet 3.0.1 normally serves .fs from IndexedDB. As in export.js,
// q=0 requests the network route without accepting an event stream. Never
// retry an uncertain create through space.writePage (unconditional overwrite).
async function origin(page,body) {
  const url=new URL('.fs/'+page.split('/').map(encodeURIComponent).join('/')+'.md',document.baseURI)
  if(url.origin!==location.origin)throw Error('Invalid space origin')
  const headers={Accept:'application/octet-stream, text/event-stream;q=0','X-Sync-Mode':'true'}
  const options={headers,mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)}
  if(body!==undefined){
    headers['Content-Type']='application/octet-stream'
    headers['If-None-Match']='*'
    options.method='PUT'
    options.body=new TextEncoder().encode(body)
  }
  return fetch(url,options)
}

async function matchesOrigin(page,text) {
  const r=await origin(page)
  if(r.status!==200 || r.headers.get('X-Permission')!=='rw' ||
      !r.headers.has('X-SilverBullet-Revision') || r.headers.get('Content-Type')!=='application/octet-stream')return false
  const data=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await r.arrayBuffer())
  return text===undefined || data===text
}

async function createOnly(target,body,system) {
  const r=await origin(target,body)
  if(r.status===412 || r.status===409)return 'exists'
  if(r.status===403)return 'denied'
  if(r.status!==200 || !r.headers.has('X-SilverBullet-Revision') || !(await matchesOrigin(target,body)))return 'unconfirmed'
  await system.localSyscall('sync.performFileSync',[target+'.md'])
  return 'ok'
}

function scope(client) {
  const space=client.space, page=client.currentName(), view=client.editorView
  const doc=view.state.doc, system=client.clientSystem
  const call=(name,...args)=>system.localSyscall('space.'+name,args)
  const active=()=>client.space===space && client.clientSystem===system && client.currentName()===page && client.editorView===view
  const canWrite=()=>active() && !client.isReadOnlyMode() && !view.state.readOnly &&
    !client.ui.viewState.unsavedChanges && client.ui.viewState.isOnline!==false && navigator.onLine!==false
  const valid=()=>canWrite() && view.state.doc===doc
  return {page,view,doc,active,valid,call,space,client,matchesOrigin,
    createOnly:(target,body)=>createOnly(target,body,system)}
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
    if (!(await ctx.matchesOrigin(page,replace?original:undefined)))return 'changed'
    if (!valid() || !approved()) return 'changed'
    // Never retry a write, or delete a copy whose final state is unknown.
    const result=await ctx.createOnly(target,body)
    if(result!=='ok')return result
    if (!ctx.active() ||
        await call('readPage',target)!==body) return 'unconfirmed'
    if (replace) {
      if (!valid() || !approved() || (await call('readPage',page))!==original ||
          !(await ctx.matchesOrigin(page,original)) ||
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

export async function show(client,mode,english=false) {
  const tr=(zh,en)=>english?en:zh
  const ctx=scope(client)
  const {view,page,doc,call}=ctx
  const history=mode==='history'
  const title=history?tr('版本歷程','Version history'):tr('選段拆頁','Extract selection')
  const warn=msg=>client.ui.flashNotification(msg,'warning')
  if (!targetPath(page,'Note') || client.getIndexRef().path===page+'.md')
    return warn(tr('請在一般筆記使用。','Open a regular note.'))
  const ranges=view.state.selection
  const {from,to}=ranges.main
  let selection
  if(!history){
    if(from===to || ranges.ranges.length!==1)return warn(tr('請選取一段文字。','Select one passage.'))
    const text=doc.toString()
    let tree
    try {tree=await client.clientSystem.localSyscall('markdown.parseMarkdown',[text])}
    catch {return warn(tr('無法檢查段落格式，請重試。','Could not check Markdown. Try again.'))}
    if(!ctx.active())return
    if(view.state.doc!==doc || !ranges.eq(view.state.selection))return warn(tr('選取範圍已變更，請重新選取。','Selection changed. Select again.'))
    selection=extraction(text,from,to,page,tree)
    if(!selection)return warn(tr('請避開頁首屬性，並完整選取連結、圖片或程式碼區塊。','Skip page properties and select whole links, images or code blocks.'))
  }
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
        denied:tr('目前沒有建立筆記的權限。','Permission to create a note was denied.'),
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
