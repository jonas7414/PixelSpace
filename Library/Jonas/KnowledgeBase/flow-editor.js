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
  const hint=tr('拖動節點調整位置，點選節點或箭頭修改文字。','Drag nodes to move. Select a node or arrow to edit its label.')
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
    selected=item
    field.value=item?.label||''
    field.disabled=!item
    shape.disabled=!item?.id
    shape.value=item?.shape||'square'
    remove.disabled=!item||(item.id&&g.nodes.length===1)
    connect.disabled=!item?.id
    status.textContent=hint
    for(const el of board.querySelectorAll('.pele-node,.pele-edge')){
      el.classList.toggle('ps-picked',!!item&&(item.id?el.dataset.id===item.id:g.edges[el.dataset.edge]===item))
    }
  }
  function rebuild(item){
    const next=serialize(g)
    const check=parse(pele,next)
    if(JSON.stringify(check.nodes)!==JSON.stringify(g.nodes)||JSON.stringify(check.edges)!==JSON.stringify(g.edges))throw Error('lossy')
    scene=build(pele,g,next)
    changed=true
    display()
    select(item)
  }
  function modify(update){
    const saved=structuredClone(g)
    try{linkFrom=null;rebuild(update())}
    catch{
      g=saved
      select(null)
      status.textContent=tr('這項變更無法安全轉成流程圖，請調整文字或使用原始碼。','Cannot represent this change safely. Edit the text or use source mode.')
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
    modify(()=>{selected.label=label;if(selected.id)selected.shape=shape.value;return selected})
    return !!selected
  }
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveField()}}
  shape.onchange=saveField
  action('.ps-flow-fields',tr('更新','Update'),saveField)
  const remove=action('.ps-flow-fields',tr('刪除','Delete'),()=>modify(()=>{
    g.nodes=g.nodes.filter(n=>n!==selected)
    g.edges=g.edges.filter(e=>e!==selected&&e.from!==selected.id&&e.to!==selected.id)
    g.coords.delete(selected.id)
    return null
  }))
  action('header',tr('＋ 節點','+ Node'),()=>{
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
  action('header',tr('自動排列','Auto layout'),()=>{
    if(!saveField())return
    linkFrom=null
    layoutEdited=true
    g.coords.clear()
    scene=build(pele,g,changed?serialize(g):g.body)
    display();select(selected)
  })
  board.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    const node=e.target.closest('.pele-node'),line=e.target.closest('[data-edge]')
    if(!node&&!line)return
    e.preventDefault()
    const id=node?.dataset.id
    const item=node?g.nodes.find(n=>n.id===id):g.edges[line.dataset.edge]
    if(!saveField())return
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
    select(item)
    if(!node)return
    const inverse=scene.svg.getScreenCTM().inverse()
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
    const pos=g.coords.get(id)
    drag={id,pointer:e.pointerId,inverse,dx:point.x-pos.x,dy:point.y-pos.y}
    board.setPointerCapture(e.pointerId)
  }
  board.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.pointer)return
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(drag.inverse)
    const x=Math.round(point.x-drag.dx),y=Math.round(point.y-drag.dy)
    if(Math.abs(x)>19000||Math.abs(y)>19000)return
    g.coords.set(drag.id,{x,y})
    drag.moved=true
    scene.paint()
  }
  board.onlostpointercapture=()=>{
    if(drag?.moved){
      layoutEdited=true
      const pos=g.coords.get(drag.id)
      const point=new DOMPoint(pos.x,pos.y)
      const before=point.matrixTransform(scene.svg.getScreenCTM())
      scene.fit(92)
      resize()
      const after=point.matrixTransform(scene.svg.getScreenCTM())
      board.scrollBy(after.x-before.x,after.y-before.y)
    }
    drag=null
  }
  action('footer',tr('套用','Apply'),()=>{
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
  display()
  select(g.nodes[0])
  return dialog
}
