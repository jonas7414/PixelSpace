// Keep the graph as ordinary Mermaid. Only the optional positions are theme-specific.
const layout=/^%% ps-layout (.+)$/m
const shapes={square:['[',']'],round:['(',')'],diamond:['{','}'],circle:['((', '))'],stadium:['([','])']}
function parse(pele,source){
  const body=source.replace(layout,'').trim()
  const graph=pele.parse(body)
  if(graph.type!=='flowchart'||!/^\s*(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b/i.test(body)||
     /%%|^\s*(?:classDef|style|linkStyle|click|class|subgraph|accTitle|accDescr|direction)\s|:::|@\{/im.test(body)||
     graph.subgraphs.length||graph.title||graph.nodes.size>100||graph.edges.length>180)throw Error('unsupported')
  const nodes=Array.from(graph.nodes.values(),n=>({id:n.id,label:n.text,shape:n.type||'square'}))
  const edges=graph.edges.map(e=>{
    if(e.type!=='arrow_point'||e.stroke!=='normal'||e.length!==1||e.isUserDefinedId||e.start===e.end)throw Error('edge')
    return {from:e.start,to:e.end,label:e.text||''}
  })
  if(!nodes.length||nodes.some(n=>!Object.hasOwn(shapes,n.shape)||!/^[A-Za-z0-9_]+$/.test(n.id)))throw Error('node')
  const coords=new Map()
  for(const [id,x,y] of JSON.parse(source.match(layout)?.[1]||'[]')){
    if(graph.nodes.has(id)&&[x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<20000))coords.set(id,{x,y})
  }
  return {nodes,edges,coords,body,direction:graph.direction}
}
function serialize(g){
  const lines=['flowchart '+g.direction]
  for(const {id,label,shape} of g.nodes){
    const [a,b]=shapes[shape]
    lines.push('  '+id+a+'"'+label+'"'+b)
  }
  for(const e of g.edges)lines.push('  '+e.from+' -->'+(e.label?'|"'+e.label+'"|':'')+' '+e.to)
  return lines.join('\n')
}
function xml(pele,body){
  const svg=new DOMParser().parseFromString(pele.render(body).svg,'image/svg+xml').documentElement
  if(svg.localName!=='svg'||svg.querySelector('script,foreignObject,a,image'))throw Error('svg')
  return document.importNode(svg,true)
}
function measure(el){
  const r=el.querySelector('rect,polygon,circle')
  if(!r)throw Error('shape')
  if(r.localName==='polygon'){
    const pts=Array.from(r.points)
    return {w:Math.max(...pts.map(p=>Math.abs(p.x))),h:Math.max(...pts.map(p=>Math.abs(p.y)))}
  }
  const radius=Number(r.getAttribute('r'))
  return {w:radius||Number(r.getAttribute('width'))/2,h:radius||Number(r.getAttribute('height'))/2}
}
function tip(a,b){
  const x=b.x-a.x,y=b.y-a.y
  const dx=Math.abs(x)/a.w,dy=Math.abs(y)/a.h
  const scale=a.shape==='diamond'?dx+dy:a.shape==='circle'?Math.hypot(dx,dy):Math.max(dx,dy)
  return [a.x+x/Math.max(1,scale),a.y+y/Math.max(1,scale)]
}
function build(pele,g,body){
  const svg=xml(pele,body)
  const boxes=new Map(),paths=[]
  for(const el of svg.querySelectorAll('.pele-node')){
    const id=el.dataset.id,n=g.nodes.find(n=>n.id===id)
    const matrix=el.transform.baseVal.consolidate().matrix
    if(!g.coords.has(id))g.coords.set(id,{x:matrix.e,y:matrix.f})
    boxes.set(id,{el,shape:n.shape,...measure(el)})
  }
  if(boxes.size!==g.nodes.length)throw Error('mismatch')
  const graph=pele.parse(body)
  for(const el of svg.querySelectorAll('.pele-edge')){
    const index=graph.edges.findIndex(e=>e.id===el.dataset.id)
    const edge=g.edges[index]
    const label=[...svg.querySelectorAll('.pele-edge-label')].find(l=>l.dataset.id===el.dataset.id)
    const rect=label?.querySelector('rect')
    const lx=rect?+rect.getAttribute('x')+ +rect.getAttribute('width')/2:0
    const ly=rect?+rect.getAttribute('y')+ +rect.getAttribute('height')/2:0
    el.dataset.edge=index
    if(label)label.dataset.edge=index
    paths.push({el,edge,label,lx,ly})
  }
  function paint(){
    for(const [id,box] of boxes){
      Object.assign(box,g.coords.get(id))
      box.el.setAttribute('transform','translate('+box.x+','+box.y+')')
    }
    for(const {el,edge,label,lx,ly} of paths){
      const a=boxes.get(edge.from),b=boxes.get(edge.to)
      const [x,y]=tip(a,b),[u,v]=tip(b,a)
      const length=Math.hypot(u-x,v-y)||1,dx=(u-x)/length,dy=(v-y)/length
      const end=[u-8*dx,v-8*dy]
      const route='M'+[x,y]+'L'+end
      el.querySelector('path').setAttribute('d',route)
      el.querySelector('.ps-edge-hit')?.setAttribute('d',route)
      el.querySelector('.pele-marker')?.setAttribute('d','M'+[u,v]+'L'+[end[0]+4*dy,end[1]-4*dx]+'L'+[end[0]-4*dy,end[1]+4*dx]+'Z')
      label?.setAttribute('transform','translate('+((x+u)/2-lx)+','+((y+v)/2-ly)+')')
    }
  }
  function fit(pad){
    const bounds=[...boxes.values()]
    const left=Math.min(...bounds.map(n=>n.x-n.w))-pad,top=Math.min(...bounds.map(n=>n.y-n.h))-pad
    const width=Math.ceil(Math.max(...bounds.map(n=>n.x+n.w))+pad-left)
    const height=Math.ceil(Math.max(...bounds.map(n=>n.y+n.h))+pad-top)
    svg.setAttribute('viewBox',[left,top,width,height].join(' '))
    svg.setAttribute('width',width)
    svg.setAttribute('height',height)
    return {width,height}
  }
  paint()
  return {svg,paint,fit}
}

// Validate generated drafts only. Never reinterpret a manually authored graph.
export function hasRetryConflict(graph){
  const outgoing=new Map()
  for(const edge of graph.edges){
    if(!outgoing.has(edge.start))outgoing.set(edge.start,[])
    outgoing.get(edge.start).push(edge)
  }
  function returnsTo(start,target){
    const todo=[start],seen=new Set()
    while(todo.length){
      const id=todo.pop()
      if(id===target)return true
      if(seen.has(id))continue
      seen.add(id)
      for(const next of outgoing.get(id)||[])todo.push(next.end)
    }
    return false
  }
  for(const [id,edges] of outgoing){
    const plain=edges.filter(e=>!e.text?.trim())
    if(plain.length<2)continue
    const exits=plain.some(e=>!outgoing.has(e.end)&&
      /^(?:結束|结束|終止|终止|流程結束|流程结束|end|stop|exit|finish)$/i.test(graph.nodes.get(e.end)?.text?.trim()))
    if(exits&&plain.some(e=>returnsTo(e.end,id)))return true
  }
  return false
}

export function engine(pele){
  function positioned(source){
    if(!layout.test(source))return
    try{
      const g=parse(pele,source)
      const scene=build(pele,g,g.body)
      return {svg:scene.svg,...scene.fit(20)}
    }catch{return null} // Manual source edits may have invalidated the saved layout.
  }
  return {
    hasRetryConflict:source=>hasRetryConflict(pele.parse(source)),
    mount(host,source,options){
      const scene=positioned(source)
      if(scene)host.replaceChildren(scene.svg)
      else pele.mount(host,source,options)
    },
    render(source){
      const scene=positioned(source)
      return scene?{...scene,svg:new XMLSerializer().serializeToString(scene.svg)}:pele.render(source)
    },
    edit:(...args)=>edit(pele,...args)
  }
}

function edit(pele,view,ref,tr,active){
  const dialog=document.createElement('dialog')
  dialog.className='psw-dialog ps-drag-flow'
  const title=tr('拖曳編輯','Drag to edit')
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML='<header><strong></strong></header><section class="psx-mermaid"></section><div class="ps-flow-fields"><input maxlength="100"><select></select></div><small role="status"></small><footer></footer>'
  const $=s=>dialog.querySelector(s)
  $('strong').textContent=title
  const board=$('section'),status=$('small'),field=$('input'),shape=$('select')
  function action(parent,text,fn){
    const el=document.createElement('button')
    el.type='button'
    el.textContent=text
    el.onclick=fn
    $(parent).append(el)
    return el
  }
  action('footer',tr('取消','Cancel'),()=>dialog.close())
  let g,scene,selected,linkFrom,drag,changed=false
  const source=ref.doc.sliceString(ref.from,ref.to)
  try{
    g=parse(pele,source)
    scene=build(pele,g,g.body)
  }catch{
    board.remove()
    $('.ps-flow-fields').remove()
    status.textContent=tr('此圖含進階語法，請使用「編輯原始碼」。原圖已保留。','Use Edit source for advanced syntax. The diagram is unchanged.')
    return dialog
  }
  const hint=tr('空白處拖曳框選，Shift 點選增減節點。點節點或箭頭可編輯文字。','Drag on empty space to select. Shift-click to toggle nodes. Click a node or arrow to edit.')
  board.classList.add('ps-flow-board')
  board.tabIndex=0
  board.setAttribute('aria-label',tr('流程圖畫布','Flowchart canvas'))
  let ids=new Set(),clipboard
  const undo=[],redo=[]
  field.setAttribute('aria-label',tr('文字','Label'))
  shape.setAttribute('aria-label',tr('形狀','Shape'))
  for(const [i,id] of Object.keys(shapes).entries()){
    shape.add(new Option(tr(['矩形','圓角','判斷','圓形','起訖'][i],['Rectangle','Rounded','Decision','Circle','Terminator'][i]),id))
  }
  // Keep view scale independent of the Mermaid coordinates and the saved layout.
  let scale=1,fitting=false,layoutEdited=false
  const controls=document.createElement('div')
  controls.className='ps-flow-zoom'
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label',tr('檢視縮放','View zoom'))
  $('footer').prepend(controls)
  const smaller=action('.ps-flow-zoom','−',()=>zoom(scale/1.25))
  const percent=action('.ps-flow-zoom','100%',()=>zoom(1))
  const larger=action('.ps-flow-zoom','＋',()=>zoom(scale*1.25))
  const fit=action('.ps-flow-zoom',tr('符合視窗','Fit view'),()=>zoom(null))
  for(const [el,title] of [[smaller,tr('縮小','Zoom out')],[percent,tr('重設為 100%','Reset to 100%')],[larger,tr('放大','Zoom in')]]){
    el.title=title
    el.setAttribute('aria-label',title)
  }
  function resize(){
    const {width,height}=scene.svg.viewBox.baseVal
    if(fitting&&board.clientWidth&&board.clientHeight){
      scale=Math.min(4,(board.clientWidth-2)/width,(board.clientHeight-2)/height)
    }
    scene.svg.style.width=width*scale+'px'
    scene.svg.style.height=height*scale+'px'
    percent.textContent=Math.max(1,Math.round(scale*100))+'%'
    smaller.disabled=scale<=0.1
    larger.disabled=scale>=4
    fit.setAttribute('aria-pressed',String(fitting))
  }
  function zoom(next,x,y){
    if(drag)return
    const bounds=board.getBoundingClientRect()
    const point=new DOMPoint(x??bounds.left+bounds.width/2,y??bounds.top+bounds.height/2)
    const anchor=point.matrixTransform(scene.svg.getScreenCTM().inverse())
    fitting=next===null
    if(!fitting)scale=Math.min(4,Math.max(.1,next))
    resize()
    const after=anchor.matrixTransform(scene.svg.getScreenCTM())
    board.scrollBy(after.x-point.x,after.y-point.y)
  }
  board.addEventListener('wheel',e=>{
    if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return
    e.preventDefault()
    zoom(scale*Math.exp(Math.max(-.3,Math.min(.3,-e.deltaY*.004))),e.clientX,e.clientY)
  },{passive:false})
  const observer=new ResizeObserver(()=>{if(fitting&&!drag)resize()})
  observer.observe(board)
  dialog.addEventListener('close',()=>observer.disconnect(),{once:true})
  function display(){
    scene.fit(92)
    for(const path of scene.svg.querySelectorAll('.pele-edge > path:first-child')){
      const hit=path.cloneNode()
      hit.setAttribute('stroke','transparent')
      hit.setAttribute('stroke-width','16')
      hit.setAttribute('pointer-events','stroke')
      hit.classList.add('ps-edge-hit')
      path.parentElement.append(hit)
    }
    scene.svg.style.maxWidth='none'
    board.replaceChildren(scene.svg)
    resize()
  }
  function select(item){
    ids=item instanceof Set?item:new Set(item?.id?[item.id]:[])
    selected=item instanceof Set?(ids.size===1?g.nodes.find(n=>ids.has(n.id)):null):item
    field.value=selected?.label||''
    field.disabled=!selected
    shape.disabled=!selected?.id
    shape.value=selected?.shape||'square'
    remove.disabled=ids.size?ids.size===g.nodes.length:!selected
    connect.disabled=!selected?.id
    copy.disabled=!ids.size
    paste.disabled=!clipboard
    status.textContent=ids.size>1?tr('已選取 '+ids.size+' 個節點，可整組拖曳或複製。',ids.size+' nodes selected. Drag or copy the group.'):hint
    for(const el of board.querySelectorAll('.pele-node,.pele-edge')){
      const edge=g.edges[el.dataset.edge]
      el.classList.toggle('ps-picked',edge?edge===selected||ids.has(edge.from)&&ids.has(edge.to):ids.has(el.dataset.id))
    }
  }
  function snapshot(){
    return structuredClone({g,ids,edge:g.edges.indexOf(selected),changed,layoutEdited})
  }
  function remember(before){
    undo.push(before)
    if(undo.length>50)undo.shift()
    redo.length=0
  }
  function restore(saved){
    g=saved.g
    changed=saved.changed
    layoutEdited=saved.layoutEdited
    linkFrom=null
    scene=build(pele,g,changed?serialize(g):g.body)
    display()
    select(g.edges[saved.edge]||saved.ids)
  }
  function history(from,to){
    if(!from.length)return
    to.push(snapshot())
    restore(from.pop())
  }
  function modify(update){
    const before=snapshot()
    try{
      linkFrom=null
      const item=update()
      const next=serialize(g)
      const check=parse(pele,next)
      if(JSON.stringify(check.nodes)!==JSON.stringify(g.nodes)||JSON.stringify(check.edges)!==JSON.stringify(g.edges))throw Error('lossy')
      scene=build(pele,g,next)
      changed=true
      display()
      select(item)
      remember(before)
      return true
    }catch{
      restore(before)
      status.textContent=tr('這項變更無法安全轉成流程圖，請調整文字或使用原始碼。','Cannot represent this change safely. Edit the text or use source mode.')
      return false
    }
  }
  function saveField(){
    if(!selected)return true
    const label=field.value.trim()
    if(label===selected.label&&(!selected.id||shape.value===selected.shape))return true
    if(label.includes('${')||(selected.id&&!label)||/["`<>|\\]|%%|\$\{|[\r\n]/.test(label)){
      status.textContent=tr('請使用單行純文字，節點名稱不可留空。','Use plain text and a nonempty node label.')
      return false
    }
    return modify(()=>{selected.label=label;if(selected.id)selected.shape=shape.value;return selected})
  }
  const focus=()=>board.focus({preventScroll:true})
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.ctrlKey&&!e.metaKey){
      e.preventDefault()
      if(saveField())focus()
    }
  }
  shape.onchange=saveField
  const update=action('.ps-flow-fields',tr('更新','Update'),()=>{if(saveField())focus()})
  const copy=action('.ps-flow-fields',tr('複製','Copy'),()=>{
    if(!saveField()||!ids.size)return
    clipboard=structuredClone({
      nodes:g.nodes.filter(n=>ids.has(n.id)).map(n=>({...n,...g.coords.get(n.id)})),
      edges:g.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)),
      offset:0
    })
    paste.disabled=false
    linkFrom=null
    status.textContent=tr('已複製 '+ids.size+' 個節點，可在此視窗貼上。','Copied '+ids.size+' nodes in this dialog.')
    focus()
  })
  const paste=action('.ps-flow-fields',tr('貼上','Paste'),()=>{
    if(!clipboard||!saveField())return
    const {nodes,edges}=clipboard
    if(g.nodes.length+nodes.length>100||g.edges.length+edges.length>180){
      status.textContent=tr('貼上後會超過 100 個節點或 180 條連線。','Paste would exceed 100 nodes or 180 edges.')
      return
    }
    const offset=clipboard.offset+48
    if(modify(()=>{
      const mapped=new Map()
      let i=1
      for(const {id,label,shape,x,y} of nodes){
        while(g.nodes.some(n=>n.id==='N'+i))i++
        const fresh='N'+i++
        mapped.set(id,fresh)
        if(Math.max(Math.abs(x+offset),Math.abs(y+offset))>19000)throw Error('bounds')
        g.nodes.push({id:fresh,label,shape})
        g.coords.set(fresh,{x:x+offset,y:y+offset})
      }
      for(const e of edges)g.edges.push({from:mapped.get(e.from),to:mapped.get(e.to),label:e.label})
      return new Set(mapped.values())
    })){
      clipboard.offset=offset
      board.querySelector('.pele-node.ps-picked')?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
    focus()
  })
  const remove=action('.ps-flow-fields',tr('刪除','Delete'),()=>modify(()=>{
    g.nodes=g.nodes.filter(n=>!ids.has(n.id))
    g.edges=g.edges.filter(e=>e!==selected&&!ids.has(e.from)&&!ids.has(e.to))
    for(const id of ids)g.coords.delete(id)
    return null
  }))
  const add=action('header',tr('＋ 節點','+ Node'),()=>{
    if(!saveField())return
    modify(()=>{
      let i=1
      while(g.nodes.some(n=>n.id==='N'+i))i++
      const n={id:'N'+i,label:tr('新節點 ','Node ')+i,shape:'square'}
      const a=g.coords.get(selected?.id)||g.coords.get(g.nodes.at(-1).id)
      g.coords.set(n.id,{x:a.x+165,y:a.y+60})
      g.nodes.push(n)
      return n
    })
    field.focus();field.select()
  })
  const connect=action('header',tr('連線','Connect'),()=>{
    if(!saveField())return
    linkFrom=linkFrom?null:selected
    status.textContent=linkFrom?tr('點選另一個節點作為終點。','Choose a destination node.'):hint
  })
  const arrange=action('header',tr('自動排列','Auto layout'),()=>{
    if(!saveField())return
    remember(snapshot())
    linkFrom=null
    layoutEdited=true
    g.coords.clear()
    scene=build(pele,g,changed?serialize(g):g.body)
    display();select(selected)
  })
  function move(coords,dx,dy){
    const next=[]
    for(const [id,p] of coords){
      const x=p.x+dx,y=p.y+dy
      if(Math.abs(x)>19000||Math.abs(y)>19000)return false
      next.push([id,{x,y}])
    }
    for(const [id,pos] of next)g.coords.set(id,pos)
    scene.paint()
    return true
  }
  function finishMove(before,id){
    remember(before)
    layoutEdited=true
    const pos=g.coords.get(id)
    const anchor=new DOMPoint(pos.x,pos.y)
    const start=anchor.matrixTransform(scene.svg.getScreenCTM())
    scene.fit(92)
    resize()
    const end=anchor.matrixTransform(scene.svg.getScreenCTM())
    board.scrollBy(end.x-start.x,end.y-start.y)
  }
  const positions=()=>new Map([...ids].map(id=>[id,g.coords.get(id)]))
  board.onpointerdown=e=>{
    if(drag||!e.isPrimary||e.button!==0)return
    const node=e.target.closest('.pele-node'),line=e.target.closest('[data-edge]')
    if(!node&&!line&&e.pointerType==='touch'&&!touchSelect?.checked)return
    e.preventDefault()
    if(!saveField())return
    focus()
    const id=node?.dataset.id
    const item=node?g.nodes.find(n=>n.id===id):g.edges[line?.dataset.edge]
    if(linkFrom&&node&&linkFrom!==item){
      const from=linkFrom.id
      linkFrom=null
      if(g.edges.some(x=>x.from===from&&x.to===id)){
        status.textContent=tr('已存在這條連線。','Already connected.')
        return
      }
      modify(()=>{
        const edge={from,to:id,label:''}
        g.edges.push(edge)
        return edge
      })
      return
    }
    linkFrom=null
    if(line){select(item);return}
    if(node){
      if(e.shiftKey){
        const next=new Set(ids)
        if(!next.delete(id))next.add(id)
        select(next)
        return
      }
      if(!ids.has(id))select(item)
      const inverse=scene.svg.getScreenCTM().inverse()
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
      drag={id,pointer:e.pointerId,inverse,point,coords:positions(),before:snapshot()}
    }else{
      const box=document.createElement('div')
      box.className='ps-flow-marquee'
      board.append(box)
      drag={box,pointer:e.pointerId,x:e.clientX,y:e.clientY,previous:ids,base:e.shiftKey?ids:new Set()}
      select(drag.base)
    }
    board.setPointerCapture(e.pointerId)
  }
  board.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.pointer)return
    if(drag.box){
      const left=Math.min(drag.x,e.clientX),top=Math.min(drag.y,e.clientY)
      const right=Math.max(drag.x,e.clientX),bottom=Math.max(drag.y,e.clientY)
      const bounds=board.getBoundingClientRect()
      Object.assign(drag.box.style,{
        left:left-bounds.left+board.scrollLeft-board.clientLeft+'px',
        top:top-bounds.top+board.scrollTop-board.clientTop+'px',
        width:right-left+'px',height:bottom-top+'px'
      })
      const next=new Set(drag.base)
      for(const node of scene.svg.querySelectorAll('.pele-node')){
        const r=node.getBoundingClientRect()
        if(r.left<right&&r.right>left&&r.top<bottom&&r.bottom>top)next.add(node.dataset.id)
      }
      select(next)
      return
    }
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(drag.inverse)
    const dx=Math.round(point.x-drag.point.x),dy=Math.round(point.y-drag.point.y)
    if(move(drag.coords,dx,dy))drag.moved=!!(dx||dy)
  }
  function cancelDrag(){
    const current=drag
    drag=null
    if(current.box){
      current.box.remove()
      select(current.previous)
    }else if(current.moved)move(current.coords,0,0)
    if(board.hasPointerCapture(current.pointer))board.releasePointerCapture(current.pointer)
  }
  board.onpointercancel=e=>{if(e.pointerId===drag?.pointer)cancelDrag()}
  board.onlostpointercapture=e=>{
    if(e.pointerId!==drag?.pointer)return
    const current=drag
    drag=null
    if(current.box)current.box.remove()
    else if(current.moved)finishMove(current.before,current.id)
    else select(g.nodes.find(n=>n.id===current.id))
  }
  const apply=action('footer',tr('套用','Apply'),()=>{
    if(!active()){status.textContent=tr('筆記已變更，請重新開啟。','Note changed. Reopen the editor.');return}
    if(!saveField())return
    if(!layoutEdited&&!changed){dialog.close();return}
    const positions=g.nodes.map(({id})=>{
      const {x,y}=g.coords.get(id)
      return [id,Math.round(x),Math.round(y)]
    })
    const insert=(changed?serialize(g):g.body)+'\n%% ps-layout '+JSON.stringify(positions)
    view.dispatch({changes:{from:ref.from,to:ref.to,insert},userEvent:'input.flowchart'})
    dialog.close()
  })
  // Touch users can opt in to marquee gestures and keep native pan otherwise.
  let touchSelect
  if(navigator.maxTouchPoints){
    const label=document.createElement('label')
    touchSelect=document.createElement('input')
    touchSelect.type='checkbox'
    touchSelect.onchange=()=>{board.style.touchAction=touchSelect.checked?'none':''}
    label.append(touchSelect,tr('框選','Select area'))
    $('header').append(label)
  }
  const help=document.createElement('details')
  help.className='ps-flow-keys'
  const summary=document.createElement('summary')
  summary.textContent=tr('快捷鍵','Shortcuts')+' (?)'
  const mod=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'
  const lines=[
    tr('Shift 點選增減選取 · 方向鍵移動 · Shift 加速','Shift-click toggles nodes · Arrows move · Shift moves faster'),
    tr('N 新節點 · L 連線 · R 自動排列 · F2 文字 · S 形狀 · Enter 更新 · Delete 刪除','N New · L Connect · R Arrange · F2 Label · S Shape · Enter Update · Delete Remove'),
    tr('Ctrl+A 全選 · Ctrl+C 複製 · Ctrl+V 貼上 · Ctrl+D 建立副本','Ctrl+A All · Ctrl+C Copy · Ctrl+V Paste · Ctrl+D Duplicate'),
    tr('Ctrl+Z 復原 · Ctrl+Shift+Z 重做 · Ctrl+Enter 套用 · Esc 取消','Ctrl+Z Undo · Ctrl+Shift+Z Redo · Ctrl+Enter Apply · Esc Cancel'),
    tr('+ / − 縮放 · 0 原始大小 · F 符合視窗','+ / − Zoom · 0 Actual size · F Fit view')
  ]
  help.append(summary,document.createTextNode(lines.join('\n').replaceAll('Ctrl',mod)))
  status.after(help)
  for(const [el,key] of [[add,'N'],[connect,'L'],[arrange,'R'],[field,'F2'],[shape,'S'],[update,'Enter'],[copy,mod+'+C'],[paste,mod+'+V'],[remove,'Delete'],[apply,mod+'+Enter'],[smaller,'−'],[larger,'+'],[percent,'0'],[fit,'F']]){
    el.title=(el.title||el.getAttribute('aria-label')||el.textContent)+' ('+key+')'
  }
  const arrows={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}
  dialog.addEventListener('keydown',e=>{
    if(e.isComposing||e.altKey||e.defaultPrevented&&e.key!=='Escape')return
    const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey
    if(cmd&&key==='enter'){
      e.preventDefault()
      e.stopPropagation()
      if(!drag)apply.click()
      return
    }
    if(e.target===field&&key==='escape'){
      e.preventDefault()
      e.stopPropagation()
      field.value=selected?.label||''
      focus()
      return
    }
    if(e.target.matches('input,select,textarea,[contenteditable]')||e.key==='Tab')return
    let run
    if(cmd){
      run={
        a:()=>select(new Set(g.nodes.map(n=>n.id))),
        c:()=>copy.click(),v:()=>paste.click(),
        d:()=>{if(ids.size){copy.click();paste.click()}},
        z:()=>e.shiftKey?history(redo,undo):history(undo,redo),
        y:()=>history(redo,undo)
      }[key]
    }else if(Object.hasOwn(arrows,key)){
      run=()=>{
        if(!ids.size)return
        const before=snapshot(),step=e.shiftKey?10:1
        const [dx,dy]=arrows[key]
        if(move(positions(),dx*step,dy*step))finishMove(before,ids.values().next().value)
      }
    }else if(key==='escape'){
      if(drag)run=cancelDrag
      else if(linkFrom)run=()=>{linkFrom=null;status.textContent=hint}
      else if(help.open)run=()=>{help.open=false}
      else run=()=>dialog.close()
    }else{
      run={
        n:()=>add.click(),l:()=>connect.click(),r:()=>arrange.click(),
        f2:()=>{if(!field.disabled){field.focus();field.select()}},
        s:()=>shape.focus(),delete:()=>remove.click(),backspace:()=>remove.click(),
        '+':()=>larger.click(),'=':()=>larger.click(),'-':()=>smaller.click(),
        '0':()=>percent.click(),f:()=>fit.click(),'?':()=>{help.open=!help.open}
      }[key]
    }
    if(typeof run!=='function')return
    e.preventDefault()
    e.stopPropagation()
    if(!drag||key==='escape')run()
  })
  display()
  select(g.nodes[0])
  return dialog
}
