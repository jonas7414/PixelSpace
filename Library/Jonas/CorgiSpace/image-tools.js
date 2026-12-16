// Map each rendered widget to its own CodeMirror position, even for repeated links.
function target(view, image) {
  if (!image.naturalWidth || !image.isConnected) return
  const from = view.posAtDOM(image)
  const doc = view.state.doc
  const match = /^!\[\[((?:[^/|#\[\]\n]+\/)*附件\/(?:image|crop)-[\da-f-]+\.(?:png|jpg|gif|webp|avif))(\|\d+(?:\.\d+)?%?)?\]\]/i.exec(doc.sliceString(from, doc.lineAt(from).to))
  if (!match || match[1].split('/').some(part => part.startsWith('.'))) return
  const url = new URL(image.currentSrc || image.src)
  if (url.origin !== location.origin || url.pathname !== new URL('.fs/' + match[1], document.baseURI).pathname) return
  return {doc, from, to:from+match[0].length, path:match[1], width:match[2] || ''}
}

function button(text, action) {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = text
  node.onclick = action
  return node
}

export function mount(client, host, signal, english=false) {
  const tr=(zh,en)=>english?en:zh
  const view = client.editorView
  const layer = document.createElement('div')
  layer.className = 'ps-images'
  document.body.append(layer)
  const markers = new Map()
  let frame, menu, dialog
  function dismiss() {
    menu?.remove()
    menu = null
  }
  function open(image, anchor) {
    dismiss()
    const ref = target(view,image)
    if (!ref || client.isReadOnlyMode()) return
    const page = client.currentName()
    const active = () => !signal.aborted && client.editorView === view && view.state.doc === ref.doc &&
      page === client.currentName() && !client.isReadOnlyMode()
    function apply(path, width) {
      if (!active()) throw Error('stale')
      const insert = '![[' + path + width + ']]'
      view.dispatch({changes:{from:ref.from,to:ref.to,insert},userEvent:'input.image'})
    }
    function edit(crop) {
      dismiss()
      if (!active()) return
      dialog = editor(image,ref,crop,tr,async (width,blob) => {
        if (crop) {
          if (!blob || !(blob.size <= Number(client.config.get('maximumDocumentSize',10))*1048576))
            throw Error('size')
          const path = ref.path.slice(0,ref.path.lastIndexOf('/')+1)+'crop-'+crypto.randomUUID()+'.png'
          const data = new Uint8Array(await blob.arrayBuffer())
          if (!active() || !dialog?.open) throw Error('stale')
          await client.space.writeDocument(path,data)
          apply(path,ref.width)
        } else apply(ref.path,width)
      })
      dialog.onclose = () => {
        dialog.remove()
        dialog = null
        if (!signal.aborted) view.focus()
      }
      dialog.showModal()
    }
    menu = document.createElement('div')
    menu.className = 'ps-image-menu'
    menu.append(button(tr('調整大小','Resize'),()=>edit(false)),button(tr('裁切圖片','Crop image'),()=>edit(true)))
    if (ref.width) menu.append(button(tr('還原尺寸','Reset size'),()=>{
      dismiss()
      if (active()) apply(ref.path,'')
    }))
    layer.append(menu)
    const r = anchor.getBoundingClientRect()
    menu.style.left = Math.max(4,r.right-menu.offsetWidth)+'px'
    menu.style.top = (r.bottom+menu.offsetHeight+6<innerHeight?r.bottom+4:r.top-menu.offsetHeight-4)+'px'
    menu.firstChild.focus({preventScroll:true})
  }
  function refresh() {
    frame = 0
    const bounds = host.getBoundingClientRect()
    const top = Math.max(0,bounds.top,host.querySelector('.ps-writing')?.getBoundingClientRect().bottom || 0)
    const seen = new Set()
    for (const image of view.contentDOM.querySelectorAll('.sb-inline-content img')) {
      const r = image.getBoundingClientRect()
      if (r.bottom < top+30 || r.top > innerHeight-30 || !target(view,image)) continue
      seen.add(image)
      let anchor = markers.get(image)
      if (!anchor) {
        anchor = button('⋯',()=>open(image,anchor))
        anchor.setAttribute('aria-label',tr('圖片選項','Image options'))
        anchor.onmousedown = e=>e.preventDefault()
        markers.set(image,anchor)
        layer.append(anchor)
        sizes.observe(image)
      }
      anchor.style.left = Math.min(innerWidth-34,Math.max(4,r.right-34))+'px'
      anchor.style.top = Math.max(top,r.top+4)+'px'
    }
    for (const [image,anchor] of markers) if (!seen.has(image)) {
      sizes.unobserve(image)
      anchor.remove()
      markers.delete(image)
    }
  }
  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(refresh)
  }
  function reposition() { dismiss(); schedule() }
  const mutations = new MutationObserver(schedule)
  mutations.observe(view.contentDOM,{subtree:true,childList:true,attributes:true,attributeFilter:['src']})
  const sizes = new ResizeObserver(schedule)
  sizes.observe(view.contentDOM)
  window.addEventListener('resize',reposition,{signal})
  document.addEventListener('scroll',reposition,{capture:true,signal})
  view.contentDOM.addEventListener('load',schedule,{capture:true,signal})
  document.addEventListener('pointerdown',e=>{if (!layer.contains(e.target)) dismiss()},{capture:true,signal})
  document.addEventListener('keydown',e=>{if (e.key==='Escape') dismiss()},{signal})
  signal.addEventListener('abort',()=>{
    mutations.disconnect()
    sizes.disconnect()
    cancelAnimationFrame(frame)
    dialog?.close()
    layer.remove()
  },{once:true})
  schedule()
}

const clamp = (v,min,max) => Math.max(min,Math.min(max,v))
function editor(image,ref,crop,tr,save) {
  const dialog = document.createElement('dialog')
  dialog.className = 'ps-image-dialog'
  dialog.innerHTML = '<strong></strong><output></output><div class="ps-stage"><img draggable="false"><div class="ps-frame"></div></div><footer></footer><small role="status"></small>'
  const title = crop?tr('裁切圖片','Crop image'):tr('調整大小','Resize')
  dialog.setAttribute('aria-label', title)
  dialog.querySelector('strong').textContent = title
  const stage = dialog.querySelector('.ps-stage')
  const preview = stage.firstChild, box = stage.lastChild
  const footer = dialog.querySelector('footer'), status = dialog.querySelector('small')
  const w = image.naturalWidth, h = image.naturalHeight
  preview.src = image.currentSrc || image.src
  stage.style.aspectRatio = w+'/'+h
  stage.style.width = 'min(100%, '+(55*w/h)+'dvh)'
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.min = 5
  slider.max = 100
  slider.setAttribute('aria-label',tr('寬度百分比','Width percentage'))
  if (!crop) stage.after(slider)
  const initial = ref.width.endsWith('%') ? parseFloat(ref.width.slice(1)) :
    image.getBoundingClientRect().width / image.closest('.cm-content').getBoundingClientRect().width*100
  let x,y,right,bottom,drag
  function paint() {
    const pct = n => n*100+'%'
    Object.assign(box.style,{left:pct(x),top:pct(y),width:pct(right-x),height:pct(bottom-y)})
    if (!crop) {
      preview.style.width = pct(right)
      slider.value = Math.round(right*100)
    }
    dialog.querySelector('output').textContent = crop ?
      (Math.round(right*w)-Math.round(x*w))+' × '+(Math.round(bottom*h)-Math.round(y*h))+' px' : slider.value+'%'
  }
  function reset() {
    x = y = crop ? 0.1 : 0
    right = bottom = crop ? 0.9 : clamp(Math.round(initial),5,100)/100
    paint()
  }
  reset()
  slider.oninput = ()=>{right=bottom=Number(slider.value)/100; paint()}
  if (crop) {
    box.classList.add('crop')
    status.textContent = tr('拖曳四角裁切，拖曳框內移動。另存靜態 PNG，保留原圖。','Drag the corners to crop or drag inside to move. Saves a new PNG and keeps the original.')
  }
  for (const dir of crop?['nw','ne','sw','se']:['se']) {
    const handle = document.createElement('i')
    handle.dataset.dir = dir
    box.append(handle)
  }
  box.onpointerdown = e=>{
    if (drag || e.button!==0) return
    e.preventDefault()
    box.setPointerCapture(e.pointerId)
    drag = {id:e.pointerId,l:x,t:y,r:right,b:bottom,dir:e.target.dataset.dir || '',px:e.clientX,py:e.clientY}
  }
  box.onlostpointercapture = ()=>{drag=null}
  box.onpointermove = e=>{
    if (!drag || e.pointerId!==drag.id) return
    const {l,t,r,b,dir,px,py} = drag
    const dx = (e.clientX-px)/stage.clientWidth, dy = (e.clientY-py)/stage.clientHeight
    if (!crop) {
      right = bottom = clamp(Math.round(100*(r+(Math.abs(dx)>=Math.abs(dy)?dx:dy))),5,100)/100
    } else if (!dir) {
      x=clamp(l+dx,0,1-(r-l)); y=clamp(t+dy,0,1-(b-t))
      right=x+(r-l); bottom=y+(b-t)
    } else {
      const mw=Math.min(0.8,Math.max(1/w,30/stage.clientWidth))
      const mh=Math.min(0.8,Math.max(1/h,30/stage.clientHeight))
      if (dir.includes('w')) x=clamp(l+dx,0,r-mw)
      else right=clamp(r+dx,l+mw,1)
      if (dir.includes('n')) y=clamp(t+dy,0,b-mh)
      else bottom=clamp(b+dy,t+mh,1)
    }
    paint()
  }
  const apply = button(crop?tr('另存並套用','Save and apply'):tr('套用','Apply'),async ()=>{
    const buttons = [...footer.children]
    buttons.forEach(b=>b.disabled=true)
    dialog.oncancel = e=>e.preventDefault()
    stage.inert = slider.disabled = true
    try {
      let blob
      if (crop) {
        const canvas = document.createElement('canvas')
        const left=Math.round(x*w),top=Math.round(y*h)
        canvas.width=Math.round(right*w)-left
        canvas.height=Math.round(bottom*h)-top
        if (canvas.width*canvas.height>32000000) throw Error('size')
        canvas.getContext('2d').drawImage(image,left,top,canvas.width,canvas.height,0,0,canvas.width,canvas.height)
        blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      }
      await save('|'+slider.value+'%',blob)
      dialog.close()
    } catch (err) {
      status.textContent = err.message==='size'?tr('圖片過大，請縮小裁切範圍。','Image too large. Try a smaller crop.'):tr('無法套用，請確認筆記未變更及附件寫入權限。','Could not apply. Check for note changes and attachment write permissions.')
      buttons.forEach(b=>b.disabled=false)
      dialog.oncancel = null
      stage.inert = slider.disabled = false
    }
  })
  footer.append(button(tr('重設','Reset'),reset),button(tr('取消','Cancel'),()=>dialog.close()),apply)
  document.body.append(dialog)
  return dialog
}
