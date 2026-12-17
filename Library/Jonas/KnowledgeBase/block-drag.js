// Use SilverBullet's Markdown parser for boundaries, but move original source
// ranges. In particular a fenced widget may contain arbitrary blank lines.
export function blocks(doc,tree){
  const result=[]
  function add(from,to,type){
    if(to>from&&doc.sliceString(from,to).trim())result.push({from,to,type})
  }
  for(const n of tree.children||[]){
    if(!n.type||n.type==='FrontMatter'||n.to<=n.from)continue
    // An unfinished fence could swallow the rest of the note after a move.
    if(n.type==='FencedCode'&&n.children?.filter(c=>c.type==='CodeMark').length!==2)return []
    let start=doc.lineAt(n.from).from
    const end=doc.lineAt(n.to-1).to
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

export function mount(client,signal,english=false){
  const view=client.editorView,page=client.currentName()
  if(!view||client.isReadOnlyMode())return
  const tr=(zh,en)=>english?en:zh
  const layer=document.createElement('div'),marker=document.createElement('div')
  layer.className='ps-block-handles'
  marker.className='ps-block-drop'
  marker.hidden=true
  layer.append(marker)
  document.body.append(layer)
  const handles=new Map()
  let doc,items=[],pending,frame,drag,scrollFrame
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
  const valid=()=>!signal.aborted&&client.currentName()===page&&client.editorView===view&&
    doc===view.state.doc&&!client.isReadOnlyMode()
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
      if(page!==client.currentName()||view!==client.editorView||client.isReadOnlyMode())return
      const current=view.state.doc
      if(pending===current)return
      pending=current
      try{
        const tree=await client.clientSystem.localSyscall('markdown.parseMarkdown',[current.toString()])
        if(signal.aborted||current!==view.state.doc||pending!==current)return
        items=blocks(current,tree)
        doc=current
      }catch{
        if(!signal.aborted)client.ui.flashNotification(tr('無法解析筆記區塊。','Could not parse note blocks.'),'warning')
        return
      }finally{if(pending===current)pending=null}
    }
    if(!valid()||items.length<2||!view.contentDOM.isConnected)return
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
  function move(index,gap){
    if(!valid())return
    const changes=reorder(doc,items,index,gap)
    if(!changes)return
    view.dispatch({changes,userEvent:'move.block'})
    schedule()
  }
  function begin(e,index){
    if(drag||!valid()||!e.isPrimary||e.button!==0)return
    e.preventDefault()
    drag={id:e.pointerId,index,y:e.clientY,x:e.clientX,start:e.clientY}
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
      drag.gap=null
      return
    }
    const top=view.documentTop
    let lo=0,hi=items.length
    while(lo<hi){
      const mid=(lo+hi)>>1,item=items[mid]
      const center=(view.lineBlockAt(item.from).top+view.lineBlockAt(item.to).bottom)/2
      if(y<top+center)hi=mid
      else lo=mid+1
    }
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
    const {index,gap}=drag
    cancel()
    if(gap!=null)move(index,gap)
  }
  layer.onpointercancel=cancel
  layer.onlostpointercapture=e=>{if(e.target===layer)cancel()}
  window.addEventListener('blur',()=>{pointer=null;cancel();reveal()},{signal})
  document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()},{signal,capture:true})
  // Avoid a second full Markdown parse on every keystroke during typing.
  let typing
  const mutation=new MutationObserver(()=>{
    if(drag&&!valid())cancel()
    if(doc&&doc!==view.state.doc&&!pending){
      clearTimeout(typing)
      typing=setTimeout(schedule,120)
    }else schedule()
  }),resize=new ResizeObserver(schedule)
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
