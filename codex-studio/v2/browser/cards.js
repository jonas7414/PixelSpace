function studioCards({post,stage,attach,button,quote,t,follow}) {
  /* FIGURE_HELPERS */
  const prefix=base+'.fs/Library/Jonas/'
  const theme=prefix+(base==='/clay-notes/'?'CorgiSpace/':'KnowledgeBase/')
  const node=(tag,cls,text)=>{
    const e=d.createElement(tag)
    if(cls)e.className=cls
    if(text!=null)e.textContent=text
    return e
  }
  const copy=text=>navigator.clipboard.writeText(text).then(
    ()=>{notice.textContent=t('已複製。','Copied.')},
    ()=>{notice.textContent=t('無法存取剪貼簿，請手動選取。','Select the text to copy it.')})
  const download=(href,name)=>{
    const a=node('a')
    a.href=href
    a.download=name
    a.click()
  }
  const sourceFile=(text,name)=>{
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
    download(url,name)
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  let dialog,engine
  function close(){
    if(dialog){dialog.close();dialog.remove();dialog=null}
  }
  function enlarge(url,other,aspect=Infinity) {
    close()
    const frame=node('dialog'),tools=node('div','strip'),content=node('div')
    frame.id='expandFigure'
    frame.setAttribute('aria-label',t('圖卡預覽','Figure preview'))
    dialog=frame
    const image=node('img')
    image.src=url
    image.alt=t('圖卡','Diagram')
    content.append(image)
    let scale=1
    function zoom(n){
      scale=Math.max(.25,Math.min(6,n))
      image.style.width=Math.round(Math.min(1140,innerWidth*.86,innerHeight*.69*aspect)*scale)+'px'
    }
    button(tools,'−',()=>zoom(scale/1.25),t('縮小','Zoom out'))
    button(tools,'+',()=>zoom(scale*1.25),t('放大','Zoom in'))
    button(tools,t('符合視窗','Fit'),()=>zoom(1))
    if(other)button(tools,t('前後對照','Compare'),()=>{
      if(content.children.length===2){content.firstChild.remove();return}
      const old=image.cloneNode()
      old.src=other
      old.alt=t('上一版','Earlier version')
      content.prepend(old)
    })
    button(tools,t('關閉','Close'),()=>frame.close())
    frame.onclose=()=>{frame.remove();if(dialog===frame)dialog=null}
    frame.append(tools,content)
    view.append(frame)
    zoom(1)
    frame.showModal()
  }
  async function mermaid(source){
    figureCheck(source.length<=18000&&source.split('\n').length<=350)
    figureCheck(!/%%\s*\{|^\s*click\s|<\s*\/?\s*(?:img|script|iframe|a|style)\b|(?:https?|javascript|data|blob):|url\s*\(/im.test(source))
    if(!engine){
      const [pele,tools]=await Promise.all([import(theme+'pele-1.13.0.js'),import(theme+'flow-editor.js')])
      engine=tools.engine(pele)
    }
    const {svg,width,height}=await engine.render(source)
    figureCheck(width>0&&height>0&&width<=8192&&height<=8192&&svg.length<1500000)
    // Only the trusted local renderer creates XML. Parse it as XML, reject
    // external references, then display it as an image, never inline in the DOM.
    figureCheck(!/<[!?](?:DOCTYPE|ENTITY|xml-stylesheet)/i.test(svg))
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml')
    const root=doc.documentElement
    figureCheck(root.localName==='svg'&&!doc.querySelector('parsererror'))
    for(const el of doc.querySelectorAll('*')){
      figureCheck(el.namespaceURI===svgNS&&/^(?:svg|g|path|rect|line|circle|ellipse|polyline|polygon|text|tspan|title|desc|defs|marker|linearGradient|radialGradient|stop|clipPath|style|pattern|mask|use)$/.test(el.localName))
      for(const a of el.attributes){
        figureCheck(!/^on/i.test(a.localName))
        if(a.localName==='href')figureCheck(/^#[\w.-]+$/.test(a.value))
        if(a.name!=='xmlns'&&!a.name.startsWith('xmlns:'))localPaint(a.value)
      }
      if(el.localName==='style')localPaint(el.textContent)
    }
    const ratio=2160/Math.max(width,height)
    root.setAttribute('width',String(Math.max(1,Math.round(width*ratio))))
    root.setAttribute('height',String(Math.max(1,Math.round(height*ratio))))
    root.style.height=''
    root.style.maxWidth=''
    root.style.background='white'
    return new XMLSerializer().serializeToString(root)
  }
  function addImage(box,url,tools,xml){
    const image=node('img')
    image.alt=t('生成預覽','Generated preview')
    image.src=url
    const zoom=()=>{
      const list=Array.from(log.querySelectorAll('.viz')).filter(x=>x.kind===box.kind)
      const prior=box.parentTurn?list.find(x=>x.turn===box.parentTurn):list[list.indexOf(box)-1]
      const other=prior?.querySelector('img')?.src
      enlarge(url,other)
    }
    image.onclick=zoom
    return image.decode().then(()=>{
      figureCheck(image.naturalWidth&&image.naturalHeight)
      box.insertBefore(image,tools)
      button(tools,t('放大','Zoom'),zoom)
      if(xml)button(tools,'SVG',()=>download(url,'diagram.svg'))
      button(tools,'PNG',async()=>{
        try{download(xml?await figurePNG(xml):url,'diagram.png')}
        catch{notice.textContent=t('PNG 轉換失敗，請改用原始檔。','PNG conversion failed. Use the source file.')}
      })
      follow()
    })
  }
  const deferred=new WeakMap()
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue
      const run=deferred.get(entry.target)
      observer.unobserve(entry.target)
      if(run)run()
    }
  },{root:log,rootMargin:'400px'})
  function lazy(box,run){
    deferred.set(box,run)
    observer.observe(box)
  }
  function figure(parent,kind,source,raw,meta){
    const box=node('div','viz'),legend=node('div','legend'),tools=node('div','viz-tools')
    box.kind=kind
    box.turn=meta.pos
    box.parentTurn=meta.parent
    box.append(legend,tools)
    parent.append(box)
    const label=kind==='picture'?t('生成圖片','Image'):kind
    const v=meta.variant||1
    const version=meta.pos?' · '+t('第 '+v+' 版 · 第 '+meta.pos+' 輪','v'+v+' · Turn '+meta.pos):''
    legend.textContent=label+version
    const ref={kind,raw,chat:meta.chat,pos:meta.pos,private:meta.private,page:meta.page,revision:meta.revision,scope:meta.scope}
    if(raw){
      const details=node('details')
      details.append(node('summary','',t('原始碼','Source')),node('pre','',source))
      box.append(details)
      button(tools,t('複製','Copy'),()=>copy(raw))
    }
    lazy(box,async()=>{
      if(!box.isConnected)return
      try{
        if(kind==='picture'){
          const data=await post('image',{chat:meta.chat,pos:meta.pos})
          if(!box.isConnected)return
          const url='data:image/png;base64,'+data.png
          await addImage(box,url,tools)
          button(tools,t('插入附件','Attach'),()=>attach(data.png))
        }else{
          if(kind==='js-animation'){
            figureCheck(source.length<=30000&&/function\s+draw\s*\(\s*t\s*\)/.test(source))
            const mod=await import(prefix+'animation.js')
            const area=node('div','movie')
            mod.mount(area,source,t('中','en')==='en')
            box.insertBefore(area,tools)
            button(tools,t('下載','Download'),()=>sourceFile(raw,'animation.md'))
          }else{
            const xml=kind==='mermaid'?await mermaid(source):figureXML(kind,source,false)
            await addImage(box,figureURL(xml),tools,xml)
          }
          button(tools,t('插入','Insert'),()=>stage(raw,'cursor'))
        }
        button(tools,t('續改','Revise'),()=>quote(ref,false))
      }catch{
        legend.textContent=label+version+t(' · 無法預覽，保留原稿。',' · Preview unavailable. Original retained.')
        box.dataset.invalid='true'
        if(raw)button(tools,t('請求修正','Repair'),()=>quote(ref,true))
      }
    })
  }
  function prose(parent,text){
    // An intentionally small non-HTML subset. Model links are plain text.
    const p=node('div','text')
    for(const part of text.split(/(\*\*[^*\n]{1,240}\*\*|`[^`\n]{1,300}`)/g)){
      if(/^\*\*.+\*\*$/.test(part))p.append(node('b','',part.slice(2,-2)))
      else if(/^`.+`$/.test(part))p.append(node('code','',part.slice(1,-1)))
      else p.append(d.createTextNode(part))
    }
    parent.append(p)
  }
  function render(parent,answer,meta={}){
    parent.replaceChildren()
    const fence=/^```([\w-]*)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm
    let at=0,count=0
    for(const match of answer.matchAll(fence)){
      if(match.index>at)prose(parent,answer.slice(at,match.index))
      const [raw,name,source]=match,kind=name.toLowerCase()
      if(['svg','html-diagram','mermaid','js-animation'].includes(kind)&&count++<10){
        figure(parent,kind,source.trim(),raw,meta)
      }else{
        parent.append(node('pre','',source.trimEnd()))
        button(parent,t('複製程式碼','Copy code'),()=>copy(source))
      }
      at=match.index+raw.length
    }
    if(at<answer.length)prose(parent,answer.slice(at))
    if(meta.hasImage)figure(parent,'picture','','',meta)
    const tools=node('div','msg-actions')
    button(tools,t('複製回覆','Copy reply'),()=>copy(answer))
    if(!meta.hasImage&&!count){
      button(tools,t('放到筆記…','Add to note…'),()=>stage(answer,'choose'))
    }
    if(meta.question&&!meta.private){
      if(!meta.hasImage&&!meta.question.startsWith('/image'))button(tools,t('再產一版','Regenerate'),()=>quote({question:meta.question,chat:meta.chat,pos:meta.pos,regenerate:true},false))
      button(tools,t('編輯要求','Edit prompt'),()=>quote({question:meta.question,chat:meta.chat},false))
    }
    parent.append(tools)
  }
  async function validateFigure(kind,source){
    const xml=kind==='mermaid'?await mermaid(source):figureXML(kind,source,false)
    const image=d.createElement('img')
    image.src=figureURL(xml)
    await image.decode()
    figureCheck(image.naturalWidth&&image.naturalHeight)
    return image
  }
  return {render,enlarge,close,validateFigure,clear(){observer.disconnect();close()}}
}
