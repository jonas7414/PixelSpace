// Native paragraphs only. A response never supplies a path, an offset or Markdown.
const must=ok=>{if(!ok)throw Error('stale or unsupported')}
const safe=s=>typeof s==='string'&&!/(?:space-(?:lua|style|script)|\$\{|api[_ -]?key|access[_ -]?key|cookies?|credentials?|tokens?|passwd|私鑰|bearer\s|password|secret|private[_ -]?key|access[_ -]?token|authorization|密碼|金鑰|權杖|機密|憑證|驗證碼|#私人|#private|^\s*---|<!--|\bprivate\s*:\s*true|gh[pousr]_|github_pat_|sk-[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16}|(?:cookie|token|passwd)\s*[:=]|[\w.%-]@[\w.-]{1,253}\.[a-z]{2,}|[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069])/i.test(s)
const prose=s=>safe(s)&&s.length<=1600&&s.trim()===s&&/^[\p{L}\p{N}「『“][\p{L}\p{M}\p{N} ，。、？！；：「」『』（）“”‘’《》…—.,!?;'"()–-]*$/u.test(s)&&
  !/\d+\. |https?|www\.|\.\w{2,}/i.test(s)
export function excerpt(row,tree){
  must(safe(row.text)&&safe(row.path)&&tree?.type==='Document')
  for(const n of tree.children||[]){
    if(n.type!=='Paragraph'||!n.children?.every(c=>!c.type))continue
    const {from,to}=n,text=row.text.slice(from,to)
    if(prose(text))return {from,to,text}
  }
  throw Error('no plain paragraph')
}
export function replacement(row,span,result){
  must(prose(result)&&result!==span.text&&row.text.slice(span.from,span.to)===span.text)
  const text=row.text.slice(0,span.from)+result+row.text.slice(span.to)
  must(new TextEncoder().encode(text).length<=131072)
  return text
}
export async function openBatch(client,en,noteAccess,askCodex,shareGuard){
  if(document.querySelector('#jsd-batch'))return
  const tr=(zh,eng)=>en?eng:zh
  function el(tag,text,cls){
    const n=document.createElement(tag)
    if(text)n.textContent=text
    if(cls)n.className=cls
    return n
  }
  const modal=el('dialog',null,'jsd jwk-files'),life=new AbortController()
  modal.id='jsd-batch'
  const api=noteAccess(client,()=>modal.open&&!life.signal.aborted,shareGuard)
  const title=tr('逐篇審查改寫','Review rewrites')
  modal.setAttribute('aria-label',title)
  const status=el('p'),controls=el('div'),list=el('div',null,'jsd-list'),review=el('section'),log=el('p')
  const filter=el('input'),selected=new Set(),history=[]
  const row=(...items)=>{
    const r=el('div',null,'jsd-row')
    r.append(...items)
    return r
  }
  status.setAttribute('role','status')
  let busy=false,saving=false,paths=[],request
  function clear(){review.replaceChildren();status.textContent=''}
  function finish(){life.abort();request?.abort();history.length=0;modal.remove()}
  function button(key,label,fn){
    const b=el('button',label)
    b.dataset.action=key
    b.onclick=()=>run(fn)
    return b
  }
  const close=el('button',tr('關閉','Close'))
  close.onclick=()=>modal.close()
  const cancel=el('button',tr('取消剩餘請求','Cancel remaining requests'))
  cancel.onclick=()=>request?.abort()
  cancel.hidden=true
  const undo=button('undo',tr('復原上一筆','Undo last change'),async()=>{
    const {doc,after}=history.at(-1)
    if(!confirm(tr('復原此篇改寫？','Undo rewrite?')+'\n'+doc.path))return
    saving=close.disabled=true
    await api.write(doc.path,after,doc.text)
    history.pop()
    clear()
    status.textContent=tr('已復原 ','Restored ')+doc.path
  })
  async function run(fn){
    if(busy||!modal.open)return
    busy=controls.inert=review.inert=undo.disabled=true
    modal.setAttribute('aria-busy','true')
    try{api.guard();await fn()}catch{
      clear()
      status.textContent=request?.signal.aborted?tr('已取消，已送出的請求可能仍計費。','Cancelled. Sent requests may still incur charges.'):
        tr('無法完成。請核對版本、同步、權限、分享和段落限制，再預覽。','Could not complete. Check versions, sync, permissions, sharing and paragraph limits.')
      try{await api.identity()}catch{modal.close()}
    }finally{
      cancel.hidden=true
      request=null
      busy=controls.inert=review.inert=saving=close.disabled=false
      undo.disabled=!history.length
      log.textContent=history.length?tr('已核對，可依序復原 ','Verified. Undo in reverse order ')+history.map(h=>h.doc.path).join(' · '):''
      modal.removeAttribute('aria-busy')
    }
  }
  const count=el('small')
  const update=()=>{count.textContent=tr('已選 ','Selected ')+selected.size+'/5 · '+[...selected].join(' · ')}
  function render(){
    clear();update()
    const hits=paths.filter(p=>p.toLowerCase().includes(filter.value.toLowerCase()))
    list.replaceChildren()
    let next=0
    function more(){
      const stop=Math.min(hits.length,next+40)
      while(next<stop){
        const path=hits[next++],box=el('input'),label=el('label')
        box.type='checkbox';box.dataset.path=path;box.checked=selected.has(path)
        box.onchange=()=>{
          clear()
          if(!box.checked)selected.delete(path)
          else if(selected.size<5)selected.add(path)
          else{box.checked=false;status.textContent=tr('最多五篇。','Five notes maximum.')}
          update()
        }
        label.append(box,' '+path);list.append(label)
      }
      if(next<hits.length){
        const b=el('button',tr('顯示更多','More'))
        b.onclick=()=>{b.remove();more()};list.append(b)
      }
    }
    more()
  }
  const parse=text=>client.clientSystem.localSyscall('markdown.parseMarkdown',[text])
  async function preview(){
    clear()
    if(!selected.size){status.textContent=tr('先選擇筆記。','Select notes.');return}
    await api.identity()
    const sources=[]
    for(const path of selected){
      const doc=await api.read(path)
      sources.push({doc,span:excerpt(doc,await parse(doc.text))})
    }
    await api.identity()
    const expire=Date.now()+120000
    for(const {doc,span} of sources)review.append(el('strong',doc.path),el('pre',span.text))
    review.append(el('p',tr('僅傳送上述段落，每篇單獨請求，可能計費。請先確認內容適合分享。','Only these paragraphs will be sent, one request each. Review for private data and possible charges.')),
      button('send',tr('確認送至 Codex','Send to Codex'),async()=>{
        request=new AbortController()
        const signal=request.signal
        cancel.hidden=false
        const instruction='Rewrite this paragraph for clarity in the original language. Preserve facts. Reply with one plain paragraph only. No Markdown, labels, links or newlines.'
        const proposed=[]
        for(const {doc,span} of sources){
          status.textContent=tr('處理中 ','Processing ')+(proposed.length+1)+'/'+sources.length
          const check=async()=>{
            signal.throwIfAborted()
            await api.identity()
            must((await api.read(doc.path)).etag===doc.etag)
            await api.identity()
            signal.throwIfAborted()
          }
          must(Date.now()<expire)
          await check()
          const response=await askCodex(client,instruction,span.text,{signal,check,until:expire})
          signal.throwIfAborted()
          const answer=response.trim(),text=replacement(doc,span,answer)
          const next=excerpt({...doc,text},await parse(text))
          must(next.from===span.from&&next.text===answer)
          proposed.push({doc,span,answer,text,check})
        }
        for(const item of proposed)await item.check()
        signal.throwIfAborted()
        clear()
        status.textContent=tr('逐篇核對，只有按下「套用此篇」並確認才會寫入。','Check each suggestion. Only confirmed changes are written.')
        const until=Date.now()+120000
        for(const {doc,span,answer,text} of proposed){
          const panel=el('section')
          panel.dataset.note=doc.path
          const apply=button('apply',tr('套用此篇','Apply to this note'),async()=>{
            if(!confirm(tr('確認替換這一段？','Replace this paragraph?')+'\n'+doc.path+'\n\n− '+span.text+'\n+ '+answer))return
            saving=close.disabled=true
            const after=await api.write(doc.path,doc,text,[],until)
            history.push({doc,after})
            if(history.length>20)history.shift()
            panel.remove()
            status.textContent=tr('已寫入並核對 ','Verified ')+doc.path
          })
          panel.append(el('strong',doc.path),el('pre','− '+span.text+'\n+ '+answer),row(apply,
            button('skip',tr('略過','Skip'),()=>panel.remove())))
          review.append(panel)
        }
      }))
  }
  filter.placeholder=tr('篩選路徑','Filter paths')
  filter.setAttribute('aria-label',filter.placeholder);filter.oninput=render
  controls.append(row(filter,button('clear',tr('清空選取','Clear selection'),()=>{selected.clear();render()})),count,list,
    button('preview',tr('預覽將送出的段落','Preview outgoing text'),preview))
  modal.append(row(el('strong',title),close),
    el('p',tr('每篇取第一段符合限制的單行純文字，最多 1,600 字。略過目前頁。關閉後無法在此復原。','First eligible single-line paragraph per note, up to 1,600 characters. Current page excluded. Undo is available until close.')),
    controls,status,cancel,review,log,undo)
  modal.oncancel=e=>{if(saving)e.preventDefault()}
  modal.onkeydown=e=>e.stopPropagation()
  modal.onclose=finish
  for(const [target,event] of [[document,'jwk-stop'],[window,'pagehide'],[window,'offline']])
    target.addEventListener(event,finish,{signal:life.signal})
  document.body.append(modal);modal.showModal()
  await run(async()=>{paths=await api.list();render()})
}
