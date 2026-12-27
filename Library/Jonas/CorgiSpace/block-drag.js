// Use SilverBullet's Markdown parser for boundaries, but move original source
// ranges. In particular a fenced widget may contain arbitrary blank lines.
export function blocks(doc,tree,text=doc.toString()){
  const result=[]
  function add(from,to,type){
    if(to>from&&text.slice(from,to).trim())result.push({from,to,type})
  }
  for(const n of tree.children||[]){
    if(!n.type||n.type==='FrontMatter'||n.to<=n.from)continue
    // An unfinished fence could swallow the rest of the note after a move.
    if(n.type==='FencedCode'&&n.children?.filter(c=>c.type==='CodeMark').length!==2)return []
    // CodeMirror Text.toString() joins lines with LF. Reuse that parser
    // input instead of traversing the document tree for every boundary.
    if(n.from<0||n.to>text.length)return []
    let start=n.from===0?0:text.lastIndexOf('\n',n.from-1)+1
    const newline=text.indexOf('\n',n.to-1)
    const end=newline<0?text.length:newline
    if(start<(result.at(-1)?.to??0))return []
    if(n.type==='Paragraph'){
      for(const child of n.children||[]){
        if(child.type!=='Image')continue
        const line=doc.lineAt(child.from)
        if(child.to>line.to||doc.sliceString(line.from,child.from).trim()||
          !/^(?:<!--psw:\d+-->)?$/.test(doc.sliceString(child.to,line.to).trim()))continue
        add(start,line.from-1,'Paragraph')
        add(line.from,line.to,'Image')
        start=line.to+1
      }
    }
    add(start,end,n.type)
  }
  return result
}

// Gap is the index of the first block after the insertion marker.
export function reorder(doc,items,index,gap){
  if(index===gap||index+1===gap||gap<0||gap>items.length)return
  const first=Math.min(index,gap),last=Math.max(index,gap-1)
  const from=items[first].from,to=items[last].to
  // Rotate the dragged block and the contiguous range it crosses. Keep every
  // intermediate line break and all whitespace inside the moved source intact.
  const split=index===first?first:last-1
  const a=items[split].to,b=items[split+1].from
  const separator=doc.sliceString(a,b)
  if(!/^\s+$/.test(separator))return
  if(from===0&&/^---[ \t]*$/.test(doc.lineAt(b).text))return
  let insert=doc.sliceString(b,to)+(separator==='\n'?'\n\n':separator)+doc.sliceString(from,a)
  // Separate newly adjacent paragraphs, lists and quotes without changing
  // existing spacing elsewhere, including the final newline.
  const left=items[first-1],right=items[last+1]
  if(left&&doc.sliceString(left.to,from)==='\n')insert='\n'+insert
  if(right&&doc.sliceString(to,right.from)==='\n')insert+='\n'
  return {from,to,insert}
}

// At most one bounded index per client. No Markdown, parser tree or view
// survives a page change here. Short notes do not evict the last long note.
const recentBlocks=new WeakMap()
function blockSource(client,view,signal){
  const space=client.space,system=client.clientSystem,base=document.baseURI
  const page=client.currentName(),path=client.currentPath?.()
  const writable=()=>{
    if(!view.state.readOnly&&!client.isReadOnlyMode()&&client.currentPageMeta?.()?.perm!=='ro')return true
    recentBlocks.delete(client)
    return false
  }
  const scope=entry=>entry?.owners.has(space)&&entry.owners.has(system)&&entry.base===base
  if(!scope(recentBlocks.get(client)))recentBlocks.delete(client)
  const current=()=>!signal.aborted&&client.space===space&&client.clientSystem===system&&
    client.editorView===view&&client.currentName()===page&&client.currentPath?.()===path&&
    document.baseURI===base&&writable()
  async function read(doc){
    const valid=()=>current()&&view.state.doc===doc&&!view.composing
    if(!valid())return
    const text=doc.toString()
    const cacheable=()=>space&&typeof space==='object'&&path&&client.currentPageMeta?.()?.perm==='rw'
    // SilverBullet passes syntaxExtensions to the Markdown parser. A system
    // reload can change boundaries without changing a single character.
    const syntax=()=>JSON.stringify(client.config?.get?.('syntaxExtensions',{})??{})
    let digest,grammar
    // TextEncoder replaces lone surrogates, so never reuse an index for them.
    if(text.length>32768&&text.length<=524288&&cacheable()&&globalThis.crypto?.subtle&&!/[\ud800-\udfff]/u.test(text)){
      try{
        grammar=syntax()
        if(grammar.length<=8192)digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))
      }catch{
        // A digest is optional. The parser is still authoritative.
      }
      if(!valid())return
      const cached=recentBlocks.get(client)
      if(digest&&scope(cached)&&cached.path===path&&cached.page===page&&cacheable()&&
         cached.grammar===grammar&&syntax()===grammar&&
         digest.every((byte,i)=>cached.digest[i]===byte))return cached.items
    }
    const tree=await system.localSyscall('markdown.parseMarkdown',[text])
    if(!valid())return
    const items=blocks(doc,tree,text)
    if(digest&&cacheable()&&items.length&&items.length<=8192&&syntax()===grammar){
      recentBlocks.set(client,{owners:new WeakSet([space,system]),base,page,path,grammar,digest,items})
    }
    return items
  }
  return {current,read}
}

export function mount(client,signal,english=false){
  const view=client.editorView
  if(!view)return
  const source=blockSource(client,view,signal)
  if(!source.current())return
  const tr=(zh,en)=>english?en:zh
  mountToggles(client,view,signal,tr)
  const layer=document.createElement('div'),marker=document.createElement('div')
  layer.className='ps-block-handles'
  marker.className='ps-block-drop'
  marker.hidden=true
  layer.append(marker)
  document.body.append(layer)
  const handles=new Map()
  let doc,items=[],pending,frame,drag,scrollFrame,typing,changed
  // Keep keyboard and touch targets available while showing only one grip.
  let active,pointer
  function reveal(button){
    if(active===button)return
    active?.classList.remove('ps-active')
    active=button
    active?.classList.add('ps-active')
  }
  function nearest(){
    if(drag)return reveal(handles.get(drag.index))
    if(!pointer)return reveal(focusedGrip())
    let best,distance=26
    for(const b of handles.values()){
      const dx=pointer.x-parseFloat(b.style.left)
      if(dx < -12||dx > 90)continue
      const dy=Math.abs(pointer.y-parseFloat(b.style.top)-11)
      if(dy<distance){best=b;distance=dy}
    }
    reveal(best)
  }
  function focusedGrip(){
    const focused=document.activeElement
    if(layer.contains(focused)&&focused.matches(':focus-visible'))return focused
  }
  document.addEventListener('pointermove',e=>{
    if(drag||e.pointerType==='touch')return
    pointer={x:e.clientX,y:e.clientY}
    nearest()
  },{signal,capture:true})
  document.addEventListener('pointerleave',()=>{pointer=null;if(!drag)reveal()},{signal})
  layer.onfocusin=e=>{pointer=null;if(!drag)reveal(e.target)}
  layer.onfocusout=()=>{if(!drag)reveal()}
  const valid=()=>doc===view.state.doc&&source.current()&&!view.composing
  function schedule(){
    if(!frame&&!signal.aborted)frame=requestAnimationFrame(refresh)
  }
  function cancel(){
    if(!drag)return
    const id=drag.id
    drag=null
    cancelAnimationFrame(scrollFrame)
    if(layer.hasPointerCapture(id))layer.releasePointerCapture(id)
    marker.hidden=true
    marker.style.cssText=''
    layer.classList.remove('ps-moving')
    schedule()
  }
  async function refresh(){
    frame=0
    if(signal.aborted)return
    if(!valid()){
      cancel()
      for(const b of handles.values())b.remove()
      handles.clear()
      reveal()
      if(!source.current())return
      const current=view.state.doc
      // Scroll, layout and widget observers can all fire between keystrokes.
      // Never start a second parse, or let those events bypass input batching.
      if(pending || typing || view.composing)return
      pending=current
      try{
        const parsed=await source.read(current)
        if(!parsed||!source.current()||view.composing||current!==view.state.doc||pending!==current)return
        items=parsed
        doc=current
      }catch{
        if(source.current())client.ui.flashNotification(tr('無法解析筆記區塊。','Could not parse note blocks.'),'warning')
        return
      }finally{
        pending=null
        if(current!==view.state.doc&&!signal.aborted)queueEdit()
      }
    }
    tools.refresh()
    if(!valid()||items.length<1||!view.contentDOM.isConnected)return
    const box=view.scrollDOM.getBoundingClientRect(),content=view.contentDOM.getBoundingClientRect()
    const x=Math.max(box.left+2,content.left+parseFloat(getComputedStyle(view.contentDOM).paddingLeft)-49)
    const seen=new Set(),top=view.documentTop
    const viewport=view.viewport
    let first=0,end=items.length
    while(first<end){
      const mid=(first+end)>>1
      if(items[mid].from<viewport.from)first=mid+1
      else end=mid
    }
    for(let i=first;i<items.length&&items[i].from<=viewport.to;i++){
      const item=items[i]
      const line=view.lineBlockAt(item.from)
      const y=top+line.top
      if(y<box.top-2||y>box.bottom-20)continue
      seen.add(i)
      let b=handles.get(i)
      if(!b){
        b=document.createElement('button')
        b.type='button'
        b.className='ps-block-grip'
        b.dataset.index=i
        b.dataset.kind=item.type
        b.title=tr('拖曳移動區塊 · ↑ / ↓','Drag block · ↑ / ↓')
        b.setAttribute('aria-label',tr('移動區塊 ','Move block ')+(i+1))
        b.onpointerdown=e=>begin(e,i)
        b.onkeydown=e=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();tools.select(i);return}
          if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['ArrowUp','ArrowDown'].includes(e.key))return
          e.stopPropagation()
          e.preventDefault()
          move(i,e.key==='ArrowUp'?i-1:i+2)
        }
        handles.set(i,b)
        layer.append(b)
      }
      b.style.left=x+'px'
      b.style.top=y+Math.max(0,(Math.min(36,line.height)-22)/2)+'px'
    }
    for(const [i,b] of handles)if(!seen.has(i)){b.remove();handles.delete(i)}
    nearest()
  }
  const tools=editing(client,view,signal,tr,()=>items,valid)
  function move(index,gap){
    if(!valid()||view.state.readOnly)return
    const range=tools.range(index)
    if(!range)return
    const [a,b]=range
    if(b>a){
      if(gap>a&&gap<=b+1)return
      const spans=items.slice()
      spans.splice(a,b-a+1,{from:items[a].from,to:items[b].to})
      const changes=reorder(doc,spans,a,gap>b?gap-b+a:gap)
      if(changes)view.dispatch({changes,userEvent:'move.block'})
      schedule()
      return
    }
    const changes=reorder(doc,items,index,gap)
    if(!changes)return
    view.dispatch({changes,userEvent:'move.block'})
    schedule()
  }
  function begin(e,index){
    if(drag||!valid()||!e.isPrimary||e.button!==0)return
    e.preventDefault()
    if(!e.shiftKey)tools.anchor(index)
    drag={selecting:e.shiftKey,id:e.pointerId,index,y:e.clientY,x:e.clientX,start:e.clientY}
    pointer=null
    reveal(handles.get(index))
    layer.setPointerCapture(e.pointerId)
  }
  function position(){
    cancelAnimationFrame(scrollFrame)
    if(!drag||!valid())return cancel()
    const {x,y}=drag
    const box=view.scrollDOM.getBoundingClientRect()
    const content=view.contentDOM.getBoundingClientRect()
    const left=Math.max(box.left,content.left),right=Math.min(box.right,content.right)
    if(y<box.top-12||y>box.bottom+12||x<box.left||x>box.right){
      marker.hidden=true
      drag.gap=null;drag.column=null;drag.end=null
      return
    }
    drag.column=null
    const top=view.documentTop
    let lo=0,hi=items.length
    while(lo<hi){
      const mid=(lo+hi)>>1,item=items[mid]
      const center=(view.lineBlockAt(item.from).top+view.lineBlockAt(item.to).bottom)/2
      if(y<top+center)hi=mid
      else lo=mid+1
    }
    if(drag.selecting){
      const line=view.lineBlockAtHeight(Math.max(0,y-top))
      const i=Math.min(items.length-1,Math.max(0,lo-(lo&&line.from<=items[lo-1].to?1:0)))
      drag.end=i
      const first=items[Math.min(i,drag.index)],last=items[Math.max(i,drag.index)]
      const start=Math.max(box.top,top+view.lineBlockAt(first.from).top)
      const end=Math.min(box.bottom,top+view.lineBlockAt(last.to).bottom)
      marker.hidden=false
      marker.style.cssText='left:'+left+'px;top:'+start+'px;width:'+(right-left)+'px;height:'+Math.max(1,end-start)+'px;opacity:.18'
      return
    }
    const rightHalf=x>left+(right-left)*.8,leftHalf=x>left+(right-left)*.05&&x<left+(right-left)*.18
    const hit=rightHalf||leftHalf?[drag.index-1,drag.index+1].find(i=>items[i]&&y>=top+view.lineBlockAt(items[i].from).top&&y<=top+view.lineBlockAt(items[i].to).bottom):-1
    drag.column=hit>=0&&tools.pair(hit,drag.index)?hit:null
    drag.leftHalf=leftHalf
    if(drag.column!=null){
      drag.gap=null
      marker.hidden=false
      Object.assign(marker.style,{left:(leftHalf?left:(left+right)/2)+'px',width:(right-left)/2+'px',top:top+view.lineBlockAt(items[hit].from).top+'px',height:Math.max(22,view.lineBlockAt(items[hit].to).bottom-view.lineBlockAt(items[hit].from).top)+'px',opacity:'.23'})
      return
    }
    marker.style.height='';marker.style.opacity=''
    drag.gap=lo
    const at=lo<items.length?view.lineBlockAt(items[lo].from).top:view.lineBlockAt(items.at(-1).to).bottom
    marker.style.left=left+'px'
    marker.style.width=(right-left)+'px'
    marker.style.top=Math.max(box.top,Math.min(box.bottom-3,top+at-1))+'px'
    marker.hidden=false
    const speed=y<box.top+32?-12:y>box.bottom-32?12:0
    if(speed)scrollFrame=requestAnimationFrame(()=>{
      const old=view.scrollDOM.scrollTop
      view.scrollDOM.scrollTop+=speed
      if(view.scrollDOM.scrollTop!==old)position()
    })
  }
  layer.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return
    if(!drag.started&&Math.abs(e.clientY-drag.start)<4)return
    drag.started=true
    layer.classList.add('ps-moving')
    drag.x=e.clientX;drag.y=e.clientY
    position()
  }
  layer.onpointerup=e=>{
    if(e.pointerId!==drag?.id)return
    if(drag.started){
      drag.x=e.clientX;drag.y=e.clientY
      position()
    }
    if(!drag)return
    const {index,gap,column,started,selecting,end,leftHalf}=drag
    cancel()
    if(selecting){if(!started||end!=null)tools.select(end??index);return}
    if(column!=null)tools.pair(leftHalf?index:column,leftHalf?column:index,true)
    else if(gap!=null)move(index,gap)
    else if(!started)tools.select(index)
  }
  layer.onpointercancel=cancel
  layer.onlostpointercapture=e=>{if(e.target===layer)cancel()}
  window.addEventListener('blur',()=>{pointer=null;cancel();reveal()},{signal})
  document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()},{signal,capture:true})
  // Avoid a second full Markdown parse on every keystroke during typing.
  function queueEdit(){
    const current=view.state.doc
    if(changed===current&&typing)return
    changed=current
    clearTimeout(typing)
    // Debounce parsing only, never text entry, saving or cursor movement.
    typing=setTimeout(()=>{typing=undefined;schedule()},current.length>32768?350:120)
  }
  const mutation=new MutationObserver(()=>{
    if(drag&&!valid())cancel()
    if((doc||pending)&&!valid()){
      if(handles.size){
        for(const b of handles.values())b.remove()
        handles.clear()
        reveal()
      }
      // Selection and widget redraws can mutate the DOM during a parse.
      // Only a different document needs another edit pass.
      if(pending!==view.state.doc)queueEdit()
    }else schedule()
  }),resize=new ResizeObserver(schedule)
  view.contentDOM.addEventListener('compositionend',queueEdit,{signal})
  mutation.observe(view.contentDOM,{childList:true,subtree:true,characterData:true})
  resize.observe(view.contentDOM)
  resize.observe(view.scrollDOM)
  document.addEventListener('scroll',schedule,{signal,capture:true})
  window.addEventListener('resize',schedule,{signal})
  signal.addEventListener('abort',()=>{
    cancel()
    clearTimeout(typing)
    mutation.disconnect()
    resize.disconnect()
    cancelAnimationFrame(frame)
    layer.remove()
  },{once:true})
  schedule()
}

// Use SilverBullet's list folding so the body remains editable Markdown.
function mountToggles(client,view,signal,tr){
  const prefix=/^( *)- ▸ /
  const buttons=new Map()
  let frame
  const valid=()=>!signal.aborted&&client.editorView===view&&!view.state.readOnly&&!client.isReadOnlyMode()
  function child(line){
    const doc=view.state.doc
    const next=line.number<doc.lines&&doc.line(line.number+1)
    const indent=prefix.exec(line.text)[1]+'  '
    return next&&next.text.startsWith(indent)&&next.text.trim()?next:null
  }
  function enterBody(line){
    const indent=prefix.exec(line.text)[1]+'  '
    const next=child(line)
    if(next){
      const start=next.from+indent.length
      view.dispatch({selection:{anchor:start+(next.text.slice(indent.length).startsWith('- ')?2:0)},scrollIntoView:true})
    }else{
      const insert='\n'+indent+'- '
      view.dispatch({changes:{from:line.to,insert},selection:{anchor:line.to+insert.length},scrollIntoView:true,userEvent:'input'})
    }
    view.focus()
  }
  function fold(line){
    if(!child(line))return enterBody(line)
    view.dispatch({selection:{anchor:line.to}})
    view.focus()
    client.clientSystem.localSyscall('editor.toggleFold',[]).catch(()=>
      client.ui.flashNotification(tr('無法切換摺疊。','Could not toggle list.'),'warning'))
  }
  function update(){
    frame=0
    const seen=new Set()
    let box
    if(valid())for(const el of view.contentDOM.querySelectorAll('.cm-line.sb-line-li')){
      if(!el.textContent.includes('▸'))continue
      const line=view.state.doc.lineAt(view.posAtDOM(el)),match=prefix.exec(line.text)
      if(!match)continue
      const at=view.coordsAtPos(line.from+match[1].length+2,1)
      if(!at)continue
      box??=view.scrollDOM.getBoundingClientRect()
      seen.add(el)
      let button=buttons.get(el)
      if(!button){
        button=document.createElement('button')
        button.type='button'
        button.className='ps-toggle-arrow'
        button.onmousedown=e=>e.preventDefault()
        button.onclick=()=>{
          if(!valid()||!view.contentDOM.contains(el))return
          const current=view.state.doc.lineAt(view.posAtDOM(el))
          if(prefix.test(current.text))fold(current)
        }
        buttons.set(el,button)
        document.body.append(button)
      }
      el.classList.add('ps-toggle-line')
      const open=child(line)!==null&&!el.querySelector('.cm-foldPlaceholder')
      button.setAttribute('aria-expanded',String(open))
      button.title=child(line)?tr('展開或收合','Expand or collapse')+' · Ctrl/⌘ + Enter':tr('新增內容','Add content')
      button.setAttribute('aria-label',tr('切換摺疊 ','Toggle ')+line.text.slice(match[0].length))
      button.style.left=(at.left-7)+'px'
      button.style.top=((at.top+at.bottom)/2-11)+'px'
      button.hidden=at.top<box.top||at.bottom>box.bottom||at.left<box.left||at.left>box.right
    }
    for(const [el,b] of buttons)if(!seen.has(el)){
      el.classList.remove('ps-toggle-line')
      b.remove()
      buttons.delete(el)
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(update)}
  const observer=new MutationObserver(schedule)
  observer.observe(view.contentDOM,{childList:true,subtree:true,characterData:true})
  const resize=new ResizeObserver(schedule)
  resize.observe(view.contentDOM)
  window.addEventListener('scroll',schedule,{capture:true,signal})
  signal.addEventListener('abort',()=>{observer.disconnect();resize.disconnect();cancelAnimationFrame(frame);update()},{once:true})
  schedule()
  view.contentDOM.addEventListener('keydown',e=>{
    if(!valid()||e.key!=='Enter'||e.isComposing||view.composing||e.altKey||e.shiftKey||e.defaultPrevented||e.target!==view.contentDOM)return
    const {doc,selection}=view.state
    if(selection.ranges.length!==1||!selection.main.empty)return
    const line=doc.lineAt(selection.main.head),match=prefix.exec(line.text)
    if(!match)return
    const el=view.domAtPos(line.to,-1).node.parentElement?.closest('.cm-line.sb-line-li')
    if(!el||view.dom.querySelector('.cm-tooltip-autocomplete'))return
    const toggle=e.ctrlKey||e.metaKey
    if(!toggle&&selection.main.head!==line.to)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(toggle||el.querySelector('.cm-foldPlaceholder'))return fold(line)
    enterBody(line)
  },{capture:true,signal})
}

// Use editor transactions only. Keep paths and viewport offsets in this tab.
const positions=new WeakMap(), outlines=new WeakSet()
export function callouts(root,text=''){
  // Two blank headers identify a layout. Both separator widths add up to
  // 100 dashes, so other Markdown readers can still use an ordinary table.
  const layouts=[...root.querySelectorAll('table')].filter(t=>t.rows[0]?.cells.length===2&&!t.rows[0].textContent.trim())
  const specs=[...text.matchAll(/^\| *\| *\| *\n\| *(-{3,}) *\| *(-{3,}) *\| *$/gm)]
  if(layouts.length===specs.length)layouts.forEach((t,i)=>{
    const [,a,b]=specs[i]
    const width=a.length+b.length===100&&a.length>=20&&b.length>=20?a.length:50
    t.style.width='100%';t.style.tableLayout='fixed'
    t.rows[0].cells[0].style.width=width+'%'
    t.dataset.columns=String(width)
  })
  for(const el of root.querySelectorAll('blockquote')){
    const match=el.textContent.trim().match(/^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]/i)
    if(match)el.dataset.psCallout=match[1].toLowerCase()
  }
}
// The data model includes a header and the Markdown separator. A TSV
// selection contains visible cells only, so it must skip the separator.
export function pasteGrid(rows,i,j,text){
  const availableRows=i===0?101:102-i
  const availableCols=20-j
  const lines=text.split('\n',availableRows+1)
  if(lines.length>availableRows)return {rows:availableRows}
  const data=lines.map(line=>line.split('\t',availableCols+1))
  if(data.some(row=>row.length>availableCols))return {cols:availableCols}
  const width=Math.max(rows[0].length,...data.map(row=>j+row.length))
  rows.forEach((row,n)=>{while(row.length<width)row.push(n===1?'---':'')})
  data.forEach((cells,k)=>{
    const index=i===0&&k>0?k+1:i+k
    if(index===rows.length)rows.push(Array(width).fill(''))
    cells.forEach((value,col)=>{rows[index][j+col]=value})
  })
  return null
}
export function readGrid(text){
  const rows=text.split('\n').map(line=>{
    if(!/^\s*\|.*\|\s*$/.test(line)||/\\\||\x60/.test(line))throw Error('table')
    return line.trim().slice(1,-1).split('|').map(v=>v.trim())
  })
  const [head,align]=rows
  if(!align||head.length>20||rows.length>102||rows.some(r=>r.length!==head.length)||!align.every(x=>/^:?-{3,}:?$/.test(x)))throw Error('table')
  return rows
}
export function writeGrid(rows){
  return rows.map(r=>'| '+r.map(cell=>{
    if(/[|\r\n\x60]/.test(cell)||cell.endsWith('\\'))throw Error('cell')
    return cell
  }).join(' | ')+' |').join('\n')
}
// Heading positions are in source order. Scrolling should touch only
// the two rows whose active state changed, even near the end of a long note.
function headingAt(headings,pos){
  let lo=0,hi=headings.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(headings[mid].at<=pos)lo=mid+1
    else hi=mid
  }
  return headings[lo-1]
}

// Source blocks are ordered and disjoint. Both the context menu and the
// drag preview need to locate endpoints, including the last block's end.
function blockAt(items,pos){
  let lo=0,hi=items.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(items[mid].to<pos)lo=mid+1
    else hi=mid
  }
  return lo<items.length&&items[lo].from<=pos?lo:-1
}
function blockRange(items,s,i){
  if(!items[i])return
  if(s.empty||s.from>items[i].from||s.to<items[i].to)return [i,i]
  const a=blockAt(items,s.from),b=blockAt(items,s.to)
  return a<0||b<a||items[a].from!==s.from||items[b].to!==s.to?[i,i]:[a,b]
}

function editing(client,v,signal,tr,get,valid){
  const page=client.currentName(),space=client.space,base=document.baseURI
  const alive=()=>!signal.aborted&&client.space===space&&client.editorView===v&&page===client.currentName()&&
    base===document.baseURI&&!client.isReadOnlyMode()&&!v.state.readOnly&&!v.composing
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag)
    if(text!=null)n.textContent=text
    if(cls)n.className=cls
    return n
  }
  const button=(name,fn,title=name)=>{
    const b=node('button',name)
    b.type='button';b.title=title;b.setAttribute('aria-label',title)
    b.onclick=fn
    return b
  }
  const warn=()=>client.ui.flashNotification(tr('內容已變更或格式不支援，請重新選取。','Content changed or unsupported. Select again.'),'warning')
  const on=(where,type,fn,capture=false)=>where.addEventListener(type,fn,{signal,capture})
  const tools=node('div',null,'pge-menu'),outline=node('aside',null,'pge-outline')
  tools.hidden=outline.hidden=true
  tools.setAttribute('role','toolbar')
  tools.setAttribute('aria-label',tr('編輯操作','Editing actions'))
  const narrow=matchMedia('(max-width:700px)')
  let toggle
  const notice=node('div',null,'pge-notice')
  notice.setAttribute('role','status')
  notice.hidden=true
  document.body.append(notice)
  let timer
  function feedback(text,undoDoc){
    if(!alive())return
    clearTimeout(timer)
    notice.hidden=false
    notice.replaceChildren(node('span',text))
    if(undoDoc)notice.append(button(tr('復原','Undo'),async()=>{
      notice.hidden=true
      if(!alive()||v.state.doc!==undoDoc)return warn()
      try{await client.clientSystem.localSyscall('editor.undo',[]);if(alive())v.focus()}catch{warn()}
    }))
    timer=setTimeout(()=>{notice.hidden=true},undoDoc?6000:2200)
  }
  tools.onmousedown=e=>e.preventDefault()
  document.body.append(tools,outline)
  let anchor,frame,menuDoc,mode,dialog,drag,observed
  const hide=()=>{tools.inert=tools.hidden=true;mode=null;menuDoc=null}
  const range=i=>blockRange(get(),v.state.selection.main,i)
  function select(i){
    if(!valid()||!alive())return
    if(anchor?.doc!==v.state.doc)anchor={doc:v.state.doc,i}
    const a=get()[Math.min(anchor.i,i)],b=get()[Math.max(anchor.i,i)]
    if(!a||!b)return
    v.dispatch({selection:{anchor:a.from,head:b.to},userEvent:'select'})
    v.focus();popup()
  }
  function change(doc,from,to,insert){
    if(!alive()||doc!==v.state.doc)return warn()
    hide()
    v.dispatch({changes:{from,to,insert},selection:{anchor:from+insert.length},userEvent:'input.pge'})
    v.focus()
  }
  function pair(left,right,apply=false){
    if(!alive()||!valid()||Math.abs(left-right)!==1)return false
    const items=get(),doc=v.state.doc
    const [x,y]=[items[left],items[right]]
    if(!x||!y)return false
    const [a,b]=range(right),[c,d]=range(left)
    if(a!==b||c!==d)return false
    const cells=[x,y].map(item=>doc.sliceString(item.from,item.to))
    if(![x,y].every(t=>['Image','Paragraph'].includes(t.type))||cells.some(c=>/[|\n\x60]/.test(c)||c.endsWith('\\')))return false
    if(apply)change(doc,Math.min(x.from,y.from),Math.max(x.to,y.to),writeGrid([['',''],['---','---'],cells]))
    return true
  }
  function form(title){
    dialog?.remove()
    const d=dialog=node('dialog',null,'pge-form')
    const close=button('×',()=>d.close(),tr('關閉','Close'))
    d.setAttribute('aria-label',title)
    d.append(close,node('strong',title))
    d.onclose=()=>{
      if(d.open)return
      d.inert=true
      const remove=()=>{
        if(d.open)return
        d.remove()
        if(dialog===d)dialog=null
      }
      const closing=d.getAnimations?.().filter(a=>a.transitionProperty==='opacity')||[]
      if(closing.length)Promise.allSettled(closing.map(a=>a.finished)).then(remove)
      else remove()
    }
    d.onkeydown=e=>e.stopPropagation()
    document.body.append(d)
    d.showModal()
    return d
  }
  function grid(doc,pos){
    let start=doc.lineAt(pos).number,end=start
    const tableLine=n=>/^\s*\|/.test(doc.line(n).text)
    let rows=[['A','B'],['---','---'],['','']],from=pos,to=pos
    const existing=tableLine(start)
    if(existing){
      while(start>1&&tableLine(start-1))start--
      while(end<doc.lines&&tableLine(end+1))end++
      from=doc.line(start).from;to=doc.line(end).to
      try{rows=readGrid(doc.sliceString(from,to))}catch{return warn()}
    }
    const d=form(tr('編輯表格','Edit table')),wrap=node('div'),t=node('table')
    const slider=node('input'),size=node('label')
    slider.type='range';slider.min=20;slider.max=80
    slider.value=rows[1][0].length+rows[1][1]?.length===100?rows[1][0].length:50
    const caption=node('span')
    size.append(caption,slider)
    function width(){
      caption.textContent=tr('左欄 ','Left column ')+slider.value+'%'
      if(t.rows[0])t.rows[0].cells[0].style.width=slider.value+'%'
    }
    slider.oninput=()=>{
      rows[1]=['-'.repeat(+slider.value),'-'.repeat(100-slider.value)]
      width()
    }
    const message=node('small')
    message.setAttribute('role','alert')
    wrap.append(t);d.append(wrap,size,message)
    function draw(){
      t.replaceChildren()
      size.hidden=rows[0].length!==2||rows[0].some(Boolean)||rows[1].some(v=>v.includes(':'))
      t.style.tableLayout=size.hidden?'auto':'fixed'
      t.style.width=size.hidden?'auto':'min(600px,76vw)'
      rows.forEach((r,i)=>{
        if(i===1)return
        const line=t.insertRow()
        r.forEach((val,j)=>{
          const field=node('input')
          field.setAttribute('aria-label',(i?i-1:0)+' / '+(j+1))
          field.value=val;field.oninput=()=>{
            r[j]=field.value
            if(!i)size.hidden=r.length!==2||r.some(Boolean)||rows[1].some(v=>v.includes(':'))
          }
          field.onpaste=e=>{
            const text=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n').replace(/\n$/,'')
            if(!text.includes('\t'))return
            e.preventDefault()
            const limit=pasteGrid(rows,i,j,text)
            if(limit){
              message.textContent=limit.rows!==undefined?
                tr('從此格最多可貼上 '+limit.rows+' 列（表頭另計，資料上限 100 列）。','Paste up to '+limit.rows+' rows here (100 data rows plus header).'):
                tr('從此格最多可貼上 '+limit.cols+' 欄（上限 20 欄）。','Paste up to '+limit.cols+' columns here (20 total).')
              return
            }
            message.textContent=''
            draw()
            t.rows[i?i-1:0].cells[j].querySelector('input').focus({preventScroll:true})
          }
          const cell=line.insertCell()
          cell.append(field)
          if(!i&&r.length>1)cell.append(button('−',()=>{rows.forEach(row=>row.splice(j,1));draw()},tr('移除欄','Remove column')))
        })
        if(i)line.insertCell().append(button('−',()=>{rows.splice(i,1);draw()},tr('移除列','Remove row')))
      })
      if(!size.hidden)width()
    }
    draw()
    d.append(button(tr('加列','Add row'),()=>{if(rows.length<102){rows.push(Array(rows[0].length).fill(''));draw()}}),
      button(tr('加欄','Add column'),()=>{if(rows[0].length<20){rows.forEach((r,i)=>r.push(i===1?'---':''));draw()}}),
      button(tr('套用','Apply'),()=>{
        let insert
        try{insert=writeGrid(rows)}catch{return warn()}
        d.close();change(doc,from,to,existing?insert:'\n\n'+insert+'\n\n')
      }))
  }
  const safe=s=>s&&s.split('/').every(x=>x&&x===x.trim()&&!/^[._]|^(config|library|system|settings|ps-recycle|databases|@eadir)$|[\x00-\x1f\\#@^|$<>:{}[\]%]/i.test(x))
  function reference(doc,pos){
    const d=form(tr('引用已儲存的章節','Embed a saved section'))
    const path=node('input'),heading=node('input')
    path.placeholder=tr('頁面路徑','Page path');heading.placeholder=tr('章節標題','Heading')
    d.append(path,heading,button(tr('插入引用','Embed'),async()=>{
      const name=path.value.trim(),title=heading.value.trim()
      try{
        if(!safe(name)||!safe(title)||name.toLowerCase()===page.toLowerCase()||!alive())throw Error()
        const result=await space.readPage(name)
        if(!d.open||!alive())return
        if(result.meta?.name!==name||result.text.split('\n').filter(x=>/^#{1,6} /.test(x)&&x.replace(/^#+ /,'').trim()===title).length!==1)throw Error()
        d.close();change(doc,pos,pos,'\n\n![['+name+'#'+title+']]\n\n')
      }catch{if(d.open)warn()}
    }))
    path.focus()
  }
  function popup(e,keyboard=false){
    if(!alive()||v.state.selection.ranges.length!==1)return
    const doc=v.state.doc,s=v.state.selection.main
    if(!e&&s.empty)return hide()
    const point=e&&!keyboard?v.posAtCoords({x:e.clientX,y:e.clientY}):s.head
    if(point==null)return
    const inside=!s.empty&&point>=s.from&&point<=s.to
    const from=inside?s.from:point,to=inside?s.to:point
    const rect=keyboard?v.coordsAtPos(s.head):e||v.coordsAtPos(s.head)
    if(!rect)return
    const text=doc.sliceString(from,to)
    mode=e?'menu':'selection';menuDoc=doc
    tools.replaceChildren()
    const action=(name,fn,label)=>tools.append(button(name,()=>{
      if(!alive()||doc!==v.state.doc){hide();return warn()}
      hide();if(keyboard)v.focus();fn()
    },label))
    if(text){
      for(const [symbol,mark,label] of [['B','**',tr('粗體','Bold')],['I','*',tr('斜體','Italic')],['S','~~',tr('刪除線','Strike')],['<>','\x60',tr('行內程式碼','Code')]]){
        action(symbol,()=>change(doc,from,to,mark+text+mark),label)
      }
      action(tr('複製文字','Copy text'),()=>navigator.clipboard.writeText(text).then(()=>feedback(tr('已複製文字','Copied'))).catch(warn))
      action(tr('建立副本','Duplicate'),()=>change(doc,to,to,'\n\n'+text))
      action(tr('刪除','Delete'),()=>{
        change(doc,from,to,'')
        feedback(tr('已刪除選取內容','Selection deleted'),v.state.doc)
      })
      tools.lastChild.className='pge-delete'
    }
    if(e){
      const i=valid()?blockAt(get(),point):-1
      if(i>=0){
        action(tr('選取區塊','Select block'),()=>{anchor=null;select(i)})
        if(pair(i,i+1))action(tr('與下段並排','Pair below'),()=>pair(i,i+1,true))
      }
      action(tr('表格','Table'),()=>grid(doc,point))
      action(tr('章節引用','Embed section'),()=>reference(doc,point))
      action(tr('提示框','Callout'),()=>{
        const d=form(tr('提示框','Callout'))
        for(const type of ['NOTE','TIP','IMPORTANT','WARNING','CAUTION'])d.append(button(type,()=>{
          d.close()
          const a=doc.lineAt(from).from,b=doc.lineAt(to).to
          change(doc,a,b,'> [!'+type+']\n'+doc.sliceString(a,b).split('\n').map(x=>'> '+x).join('\n'))
        }))
      })
      action(tr('側邊大綱','Outline'),toggleOutline)
    }
    tools.inert=tools.hidden=false
    for(const b of tools.children)b.tabIndex=keyboard?-1:0
    const x=keyboard?rect.left:e?e.clientX:null
    const y=keyboard?rect.bottom+4:e?e.clientY+8:null
    tools.style.left=Math.max(4,Math.min(innerWidth-tools.offsetWidth-6,x??Math.max(rect.left-tools.offsetWidth/2,v.contentDOM.getBoundingClientRect().left+parseFloat(getComputedStyle(v.contentDOM).paddingLeft))))+'px'
    tools.style.top=Math.max(4,Math.min(innerHeight-tools.offsetHeight-6,y??rect.top-tools.offsetHeight-7))+'px'
    if(keyboard){
      tools.firstElementChild.tabIndex=0
      tools.firstElementChild.focus({preventScroll:true})
    }
  }
  on(tools,'keydown',e=>{
    const buttons=Array.from(tools.children)
    const i=buttons.indexOf(e.target)
    if(i<0)return
    const move={ArrowRight:i+1,ArrowDown:i+1,ArrowLeft:i-1,ArrowUp:i-1,Home:0,End:buttons.length-1}
    if(e.key==='Tab'){hide();v.focus();return}
    if(!Object.hasOwn(move,e.key))return
    e.preventDefault();e.stopPropagation()
    const next=buttons[(move[e.key]+buttons.length)%buttons.length]
    e.target.tabIndex=-1;next.tabIndex=0;next.focus()
  })
  on(v.contentDOM,'keydown',e=>{
    if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return
    if(!alive()||v.state.selection.ranges.length!==1)return
    e.preventDefault();e.stopPropagation();popup(e,true)
  },true)
  on(v.contentDOM,'contextmenu',e=>{
    if(e.shiftKey||e.target.closest('a,button,input,textarea,video,img,[contenteditable=false]'))return
    e.preventDefault();popup(e)
  })
  on(document,'pointerdown',e=>{
    if(!tools.contains(e.target))hide()
    if(!e.target.closest('.ps-block-grip')&&!tools.contains(e.target))anchor=null
  },true)


  on(v.contentDOM,'keydown',e=>{if(e.key==='Escape'||mode)hide()})
  on(v.scrollDOM,'scroll',hide)
  on(window,'resize',hide)
  on(window,'blur',hide)
  on(document,'keydown',e=>{
    if(e.key!=='Escape'||dialog?.open)return
    if(mode){
      const focused=tools.contains(document.activeElement)
      hide()
      if(focused){e.preventDefault();e.stopPropagation();v.focus()}
    }else if(!outline.hidden&&(narrow.matches||outline.contains(e.target))){
      toggleOutline();v.focus()
    }
  },true)

  const headings=[]
  let currentHeading
  function redraw(){
    if(outline.hidden||!valid())return
    const doc=v.state.doc
    if(observed!==doc){
      observed=doc
      if(!outline.firstChild)outline.append(button(tr('收起大綱','Hide outline'),toggleOutline))
      let count=0
      for(const item of get()){
        const h=doc.lineAt(item.from).text.match(/^(#{1,6})\s+(.+)/)
        if(!h)continue
        let entry=headings[count++]
        if(!entry){
          entry={}
          const b=entry.button=button(h[2],()=>{
            if(!alive()||!valid()||v.state.doc!==observed||!b.isConnected)return
            if(narrow.matches)toggleOutline()
            v.dispatch({selection:{anchor:entry.at},scrollIntoView:true})
            v.focus()
          })
          headings.push(entry)
          outline.append(b)
        }
        const b=entry.button
        if(entry.at!==item.from)b.dataset.at=entry.at=item.from
        if(b.title!==h[2]){
          b.textContent=b.title=h[2]
          b.setAttribute('aria-label',h[2])
        }
        b.style.paddingInlineStart=h[1].length*10+'px'
      }
      while(headings.length>count)headings.pop().button.remove()
      const empty=outline.querySelector('small')
      if(count)empty?.remove()
      else if(!empty)outline.append(node('small',tr('尚無標題','No headings')))
    }
    const top=v.lineBlockAtHeight(v.scrollDOM.scrollTop+12).from
    const active=headingAt(headings,top)?.button
    if(currentHeading!==active){
      currentHeading?.removeAttribute('aria-current')
      active?.setAttribute('aria-current','true')
      currentHeading=active
    }
  }
  function toggleOutline(){
    outline.inert=outline.hidden=!outline.hidden
    toggle?.setAttribute('aria-expanded',String(!outline.hidden))
    if(outline.hidden||narrow.matches)outlines.delete(space)
    else outlines.add(space)
    redraw()
    if(!outline.hidden&&narrow.matches)outline.querySelector('button')?.focus({preventScroll:true})
  }
  if(!narrow.matches&&outlines.has(space))toggleOutline()
  on(narrow,'change',()=>{if(!outline.hidden)toggleOutline()})
  on(document,'pointerdown',e=>{
    if(narrow.matches&&!outline.hidden&&!outline.contains(e.target)&&!toggle?.contains(e.target))toggleOutline()
  },true)
  on(v.scrollDOM,'scroll',()=>{
    if(!outline.hidden&&!frame)frame=requestAnimationFrame(()=>{frame=0;redraw()})
  })
  const tabs=document.querySelector('.psw-tab-list')
  const cache=positions.get(space)||new Map()
  positions.set(space,cache)
  if(tabs){
    toggle=button('☷',toggleOutline,tr('側邊大綱','Outline'))
    toggle.className='pge-toggle'
    toggle.setAttribute('aria-expanded',String(!outline.hidden))
    tabs.before(toggle)
    // On small screens the current chip doubles as a tab switcher.
    on(tabs,'click',e=>{
      if(!narrow.matches||!e.isTrusted||!e.target.closest('[aria-current="page"] button:first-child'))return
      e.stopPropagation();e.preventDefault()
      const d=form(tr('開啟的頁籤','Open tabs'))
      d.classList.add('pge-switcher')
      for(const chip of tabs.querySelectorAll('[data-note]')){
        const row=node('div')
        const name=chip.dataset.note.slice(0,-3)
        const open=button(name,()=>{
          d.close()
          if(chip.isConnected&&alive())chip.firstElementChild.click()
        })
        if(name===page)open.setAttribute('aria-current','page')
        row.append(open,button('×',()=>{
          if(!chip.isConnected||!alive())return
          if(name===page)d.close()
          chip.lastElementChild.click()
          row.remove()
        },tr('關閉 ','Close ')+name))
        d.append(row)
      }
    },true)
    signal.addEventListener('abort',()=>toggle.remove(),{once:true})
    on(tabs,'click',e=>{
      const tab=e.target.closest('[data-note]')
      if(!tab||tab.firstElementChild!==e.target.closest('button')||tab.dataset.note===page+'.md'||!alive())return
      cache.delete(page)
      cache.set(page,{scroll:v.scrollDOM.scrollTop,head:v.state.selection.main.head})
      if(cache.size>12)cache.delete(cache.keys().next().value)
      cache.destination=tab.dataset.note.slice(0,-3)
    },true)
    if(cache.destination===page){
      cache.destination=null
      const prev=cache.get(page)
      if(prev&&prev.head<=v.state.doc.length){
        v.dispatch({selection:{anchor:prev.head}})
        v.scrollDOM.scrollTop=prev.scroll
      }
    }else cache.destination=null
    on(tabs,'dragstart',e=>{
      const tab=e.target.closest('[data-note]')
      if(!tab||!alive())return
      drag=tab
      e.dataTransfer.effectAllowed='copyMove'
      e.dataTransfer.setData('application/x-ps-note','tab')
    })
    const destination=e=>e.composedPath().find(el=>el?.matches?.('#sb-codex'))?.shadowRoot?.querySelector('textarea')
    on(document,'dragover',e=>{
      if(!drag||!alive())return
      if(tabs.contains(e.target)||destination(e)){
        e.preventDefault();e.dataTransfer.dropEffect=tabs.contains(e.target)?'move':'copy'
      }
    },true)
    on(document,'drop',async e=>{
      if(!drag||!alive())return
      const tab=drag;drag=null
      const input=destination(e)
      if(!input&&!tabs.contains(e.target))return
      e.preventDefault();e.stopPropagation()
      if(!tab.isConnected)return
      if(!input){
        const target=e.target.closest('[data-note]')
        if(!target||tab===target)return
        const box=target.getBoundingClientRect()
        if(e.clientX>box.left+box.width/2)target.after(tab)
        else target.before(tab)
        tabs.dispatchEvent(new Event('ps-tab-order'))
        return
      }
      const name=tab.dataset.note.slice(0,-3)
      if(input.disabled||!safe(name))return warn()
      try{
        const result=await space.readPage(name)
        if(!alive()||!input.isConnected||input.disabled||result.meta?.name!==name)return warn()
        const text=page===name?v.state.doc.toString():result.text
        if(!text||text.length>32000||/api[_ -]?key|bearer\s+\S+|(?:password|secret|access_token|authorization)\s*[:=]|-----BEGIN .*PRIVATE KEY/i.test(text))return warn()
        const d=form(tr('加入 Codex 草稿，尚未送出','Add to Codex draft without sending'))
        const area=node('textarea')
        area.value=text;area.rows=10;area.style.width='100%'
        d.append(node('p',name),area,button(tr('加入草稿','Add to draft'),()=>{
          const s='\n[['+name+']]\n'+area.value+'\n'
          if(!alive()||!input.isConnected||input.disabled||!area.value||(input.maxLength>=0&&input.value.length+s.length>input.maxLength))return warn()
          input.value+=s
          input.dispatchEvent(new Event('input',{bubbles:true}))
          d.close();input.focus()
        }))
      }catch{warn()}
    },true)
    on(document,'dragend',()=>{drag=null},true)
  }
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame)
    clearTimeout(timer);notice.remove();tools.remove();outline.remove();dialog?.remove()
  },{once:true})
  return {anchor:i=>{anchor={doc:v.state.doc,i}},select,range,pair,refresh:()=>{
    if(menuDoc&&menuDoc!==v.state.doc)hide()
    if(observed!==v.state.doc)redraw()
  }}
}
