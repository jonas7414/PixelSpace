// On-demand personal workbench. Profile data is local to this browser and Space.
const css=`
dialog.jwb{width:min(980px,96vw);height:min(760px,92dvh);padding:0;overflow:hidden;color:var(--root-color);background:var(--root-background-color);border:1px solid var(--ui-surface-border-color);border-radius:18px;box-shadow:0 22px 80px #0004}
.jwb[open]{display:flex;flex-direction:column}
.jwb *{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
.jwb header,.jwb nav,.jwb .bar{display:flex;align-items:center;flex-wrap:wrap;gap:.55em}
.jwb header{padding:1em 1.25em .5em}
.jwb header strong{font-size:1.24em;flex:1}
.jwb nav{padding:.3em 1.25em .8em;border-bottom:1px solid var(--ui-surface-border-color)}
.jwb button,.jwb input,.jwb select,.jwb textarea{border-radius:9px;color:inherit;font:inherit;border:1px solid var(--ui-surface-border-color);background:var(--subtle-background-color);padding:.48em .75em;max-width:100%;min-height:38px}
.jwb button{cursor:pointer;white-space:normal}
.jwb button:disabled{opacity:.55;cursor:default}
.jwb button:hover,.jwb :focus-visible,.jwb button[aria-pressed=true]{border-color:var(--ui-accent-color);background:color-mix(in srgb,var(--ui-accent-color) 13%,transparent)}
.jwb button[aria-pressed=true],.jwb .primary{font-weight:650;box-shadow:inset 0 -2px var(--ui-accent-color)}
.jwb [role=status]{padding:.55em 1.4em;font-size:.9em;max-height:6em;overflow:auto}
.jwb [role=status]:empty{padding:0}
.jwb main{flex:1;overflow:auto;padding:1.2em;overscroll-behavior:contain}
.jwb section,.jwb .pane{border:1px solid var(--ui-surface-border-color);border-radius:13px;padding:1em}
.jwb .stack,.jwb section{display:flex;flex-direction:column;gap:.75em}
.jwb .stack>*{flex-shrink:0}
.jwb .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,19em),1fr));gap:.85em}
.jwb h3,.jwb p,.jwb pre{margin:0}
.jwb h3{font-size:1.04em}
.jwb small{opacity:.82}
.jwb pre,.jwb .answer{white-space:pre-wrap;max-height:17em;overflow:auto;background:var(--subtle-background-color);padding:.8em}
.jwb .fields{display:grid;gap:.6em;grid-template-columns:repeat(auto-fit,minmax(min(100%,12em),1fr))}
.jwb label{display:flex;flex-direction:column;gap:.3em}
.jwb .pick{flex-direction:row;align-items:center;cursor:pointer}
.jwb .pick input{flex:none;min-height:22px}
.jwb .grow{flex:1 1 10em;text-align:start}
.jwb .list{overflow:auto;max-height:16em}
.jwb table{table-layout:fixed;width:100%;border-collapse:collapse}
.jwb td,.jwb th{padding:.5em;text-align:start;border-bottom:1px solid var(--ui-surface-border-color)}
.jwb .metric{font-size:1.7em;font-weight:650;font-variant-numeric:tabular-nums}
.jwb .bars{display:flex;align-items:flex-end;gap:6px}
.jwb .bars span{flex:1;text-align:center;font-size:.86em}
.jwb .bars i{display:block;background:var(--ui-accent-color);margin:.3em auto;border-radius:4px;width:75%;min-height:2px}
.jwb .day{border-inline-start:4px solid var(--ui-accent-color)}
@media(max-width:540px){dialog.jwb{height:95dvh}.jwb main,.jwb header,.jwb nav{padding:.65em}.jwb button{padding:.44em .58em}.jwb input,.jwb textarea{font-size:16px}.jwb td,.jwb th{padding:.2em}.jwb section{padding:.7em}}
`
function el(tag,text,cls){
  const node=document.createElement(tag)
  if(text!=null)node.textContent=text
  if(cls)node.className=cls
  return node
}
function group(cls,...nodes){
  const d=el('div',null,cls)
  d.append(...nodes)
  return d
}
const row=(...nodes)=>group('bar',...nodes)
const stack=(...nodes)=>group('stack',...nodes)
const heading=s=>el('h3',s)
const hint=s=>el('small',s)
const requireOk=value=>{if(!value)throw Error('unavailable')}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function field(name,label,value='',options=null){
  const node=el(options?'select':name==='template'?'textarea':'input')
  node.name=name
  node.setAttribute('aria-label',label)
  if(options)for(const [key,text] of Object.entries(options))node.add(new Option(text,key))
  if(name==='template'){node.rows=6;node.maxLength=2400}
  else if(!options)node.maxLength=160
  node.value=value
  const wrap=el('label')
  wrap.append(hint(label),node)
  return {node,wrap}
}
function panel(title,...body){
  const box=el('section')
  box.append(heading(title),...body)
  return box
}

export function openWorkbench(client,en,start,deps){
  if(document.querySelector('dialog.jwb[open]'))return
  const {model:m,source,today}=deps
  const t=(zh,eng)=>en?eng:zh
  const tabs={overview:t('總覽','Overview'),query:t('動態筆記','Note views'),actions:t('快捷模板','Templates'),
    week:t('週計畫','Week plan'),topics:t('研究專題','Research')}
  const {space,bootConfig:cfg,ds}=client
  const {shareOwnerId:owner,spaceFolderPath:folder}=cfg
  const base=document.baseURI,root=new URL(base),current=client.currentPath()
  const live=()=>dialog.open&&client.space===space&&client.ds===ds&&client.bootConfig===cfg&&
    cfg.shareOwnerId===owner&&cfg.spaceFolderPath===folder&&document.baseURI===base&&
    root.origin===location.origin&&location.pathname.startsWith(root.pathname)&&current===client.currentPath()
  const key=m.profileKey(root.pathname,folder,owner)
  const personal=()=>live()&&ds&&key&&!cfg.ephemeralStorage&&!cfg.readOnly&&!client.isReadOnlyMode()
  const dialog=el('dialog',null,'jwk-files jwb')
  const title=t('我的工作台','My workbench')
  dialog.setAttribute('aria-label',title)
  const head=el('header'),nav=el('nav'),body=el('main'),status=el('div')
  status.setAttribute('role','status')
  const say=message=>{status.textContent=message}
  const abort=new AbortController()
  let busy=false,tab=start,settings,stored
  const defaults={cards:['activity','tasks','view','actions','topics'],views:[],templates:[],topics:[]}
  const labels={activity:t('最近七天更新','Updated in seven days'),tasks:t('待辦分布','Open tasks'),
    view:t('釘選視圖','Pinned view'),actions:tabs.actions,topics:tabs.topics}
  const partial=t('僅顯示部分資料，請檢查索引、同步或縮小資料夾。','Partial results. Check sync and index or narrow the folder.')
  const saveText=t('儲存至本機','Save locally')
  const removeText=t('移除','Remove')
  const call=(key,...args)=>client.clientSystem.localSyscall(key,args)
  async function run(fn){
    if(!live())return dialog.close()
    if(busy)return
    busy=true
    nav.inert=body.inert=true
    dialog.setAttribute('aria-busy','true')
    say(t('處理中…','Working…'))
    try{
      await fn()
      if(status.textContent===t('處理中…','Working…'))say('')
    }catch(error){
      if(live())say(error.message==='stale'?t('設定已變動，請重新開啟工作台。','Settings changed. Reopen the workbench.'):
        t('未確認完成。請檢查輸入、權限、來源版本及同步後重試。','Unconfirmed. Check inputs, access, source versions and sync.'))
    }finally{
      busy=false
      nav.inert=body.inert=false
      dialog.removeAttribute('aria-busy')
      if(!live())dialog.close()
    }
  }
  function button(id,label,fn,cls){
    const b=el('button',label,cls)
    b.type='button'
    b.dataset.action=id
    b.onclick=()=>run(fn)
    return b
  }
  const close=el('button',t('關閉','Close'))
  close.dataset.action='close'
  close.onclick=()=>dialog.close()
  dialog.onclose=()=>{abort.abort();dialog.remove()}
  head.append(el('strong',title),hint(today.localDay()),close)
  for(const [id,label] of Object.entries(tabs))nav.append(button(id,label,()=>show(id)))
  dialog.append(el('style',css),head,nav,status,body)
  document.body.append(dialog)
  dialog.showModal()

  async function update(change){
    requireOk(personal()&&navigator.locks)
    await navigator.locks.request(JSON.stringify(key),async()=>{
      requireOk(personal())
      if(!same(await ds.get(key),stored))throw Error('stale')
      const next=structuredClone(settings)
      change(next)
      requireOk(personal()&&JSON.stringify(next).length<=120000)
      await ds.set(key,next)
      requireOk(personal()&&same(await ds.get(key),next))
      settings=stored=next
    })
  }
  function save(kind,name,data){
    name=name.trim()
    requireOk(name&&name.length<=48)
    if(settings[kind].some(v=>v.name===name)&&!confirm(t('取代同名設定？','Replace this preset?')))return false
    return update(next=>{
      next[kind]=[{name,...data},...next[kind].filter(v=>v.name!==name)]
      requireOk(next[kind].length<=16)
    }).then(()=>true)
  }
  function presets(kind,open){
    const list=row()
    for(const v of settings[kind]){
      const remove=button('remove', '×',async()=>{
        if(!confirm(removeText+' '+v.name+'?'))return
        await update(next=>{next[kind]=next[kind].filter(item=>item.name!==v.name)})
        await show(tab)
      })
      remove.setAttribute('aria-label',removeText+' '+v.name)
      list.append(row(button('preset',v.name,()=>open(v)),remove))
    }
    return list
  }
  async function navigate(path,pos){
    const {meta}=await space.readPage(path.slice(0,-3))
    requireOk(live()&&meta?.name+'.md'===path&&['rw','ro'].includes(meta.perm)&&
      !client.ui.viewState.allPages.some(p=>p.name===meta.name&&p.pageDecoration?.hide))
    dialog.close()
    await call('editor.navigate',{path,...(pos==null?{}:{details:{type:'position',pos}})})
  }
  const link=r=>button('note',r.path.slice(0,-3),()=>navigate(r.path),'grow')
  const collect=()=>today.collectToday(client,deps.tasks,live)
  const inventory=folder=>m.inventory(client,source.ordinary,folder||'',live)
  async function show(id,preset){
    requireOk(live()&&Object.hasOwn(tabs,id))
    tab=id
    for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.action===id))
    body.replaceChildren()
    body.scrollTop=0
    if(!personal()&&['actions','topics'].includes(id)){
      body.append(hint(t('請在私人裝置登入可寫的工作區。','Use a private device with write access.')))
      return
    }
    await ({overview,query,actions,week,topics})[id](preset)
  }
  run(async()=>{
    stored=personal()?await ds.get(key):undefined
    settings=stored??defaults
    requireOk(Object.keys(defaults).every(k=>Array.isArray(settings[k]))&&
      settings.cards.every(id=>Object.hasOwn(labels,id)))
    await show(tab)
  })

  async function overview(){
    const grid=group('grid'),tools=row()
    const controls=el('details')
    controls.append(el('summary',t('自訂顯示與排序','Customize cards')))
    const configure=stack()
    for(const id of [...settings.cards,...Object.keys(labels).filter(id=>!settings.cards.includes(id))]){
      const i=settings.cards.indexOf(id)
      const move=async offset=>{
        await update(s=>{
          s.cards=s.cards.filter(k=>k!==id)
          if(offset!==null)s.cards.splice(i<0?s.cards.length:i+offset,0,id)
        })
        await overview()
      }
      const line=row(el('span',labels[id],'grow'))
      if(i>0)line.append(button('up','↑',()=>move(-1)))
      if(i>=0&&i+1<settings.cards.length)line.append(button('down','↓',()=>move(1)))
      line.append(button('toggle',i<0?t('顯示','Show'):t('隱藏','Hide'),()=>move(i<0?0:null)))
      configure.append(line)
    }
    controls.append(configure)
    tools.append(button('refresh',t('更新','Refresh'),()=>overview()))
    if(personal())tools.append(controls)
    body.replaceChildren(stack(tools,grid))
    const pinned=settings.views[0]
    let recent
    const cards={}
    for(const id of settings.cards){
      const card=panel(labels[id])
      grid.append(card)
      cards[id]=card
    }
    if(cards.actions){
      cards.actions.append(button('new-template',t('使用模板','Use template'),()=>show('actions')))
      for(const v of settings.templates)cards.actions.append(button('shortcut',v.name,()=>show('actions',v)))
    }
    if(cards.topics){
      cards.topics.append(button('new-topic',t('選擇研究來源','Choose sources'),()=>show('topics')))
      for(const v of settings.topics)cards.topics.append(button('topic',v.name+' · '+v.paths.length,()=>show('topics',v)))
    }
    if(cards.view)cards.view.append(button('view',pinned?.name||t('建立視圖','Create view'),()=>show('query',pinned)))
    if(cards.tasks){
      const result=await collect()
      if(!live())return
      const {items}=result
      for(const [id,title] of Object.entries({late:t('逾期','Overdue'),today:t('今天','Today'),week:t('未來七天','Next seven days'),none:t('未排程','Unscheduled')})){
        const n=items.filter(v=>today.period(v.due,today.localDay())===id).length
        const meter=el('progress')
        meter.max=items.length||1
        meter.value=n
        meter.setAttribute('aria-label',title)
        cards.tasks.append(row(el('span',title,'grow'),meter,el('strong',n)))
      }
      if(result.partial)cards.tasks.append(hint(partial))
      cards.tasks.append(button('plan',tabs.week,()=>show('week')))
    }
    if(cards.activity){
      const data=recent=await inventory()
      if(!live())return
      const d=new Date(),bars=group('bars')
      const days=Array.from({length:7},(_,i)=>today.localDay(new Date(d.getFullYear(),d.getMonth(),d.getDate()+i-6)))
      const counts=days.map(day=>data.rows.filter(r=>today.localDay(new Date(r.modified))===day).length)
      for(const [i,n] of counts.entries()){
        const bar=el('i'),col=el('span',n)
        bar.style.height=(n/Math.max(1,...counts)*80)+'px'
        col.append(bar,days[i].slice(5))
        bars.append(col)
      }
      cards.activity.append(el('strong',counts.reduce((a,b)=>a+b,0),'metric'),bars,
        hint(t('依每篇筆記最後修改日計算','By each note’s last modification date')))
      if(data.partial)cards.activity.append(hint(partial))
    }
    if(cards.view&&pinned){
      const data=recent&&!pinned.folder?recent:await inventory(pinned.folder)
      if(!live())return
      const list=m.matches(data.rows,pinned)
      cards.view.append(hint(String(list.length)))
      for(const r of list.slice(0,6))cards.view.append(row(link(r)))
      if(data.partial)cards.view.append(hint(partial))
    }
  }

  async function query(preset={}){
    const inputs={}
    function filter(key,label,fallback='',options){
      inputs[key]=field(key,label,preset[key]??fallback,options)
      return inputs[key].wrap
    }
    const name=field('view-name',t('視圖名稱','View name'),preset.name)
    const form=group('fields',
      filter('folder',t('資料夾（含子層）','Folder tree')),filter('search',t('路徑含有','Path contains')),
      filter('field',t('屬性，例如 status','Property, e.g. status')),filter('value',t('值（空白代表有此屬性）','Value, blank for any')),
      filter('order',t('排序屬性或 path、modified','Sort key, path or modified'),'modified'),
      filter('direction',t('順序','Order'),preset.desc===false?'asc':'desc',{desc:t('降冪','Descending'),asc:t('升冪','Ascending')}),
      filter('mode',t('版面','Layout'),'table',{table:t('表格','Table'),list:t('清單','List'),board:t('看板','Board'),gallery:t('圖庫','Gallery')}),
      filter('column',t('顯示或分組屬性','Show or group by'),'status'))
    const display=stack(),choices=el('datalist')
    choices.id='jwb-fields'
    for(const k of ['order','field','column'])inputs[k].node.setAttribute('list',choices.id)
    function config(){
      const q=Object.fromEntries(Object.entries(inputs).map(([k,f])=>[k,f.node.value.trim()]))
      q.desc=q.direction==='desc'
      return q
    }
    let data,loadedFolder
    const render=()=>{
      const q=config()
      display.replaceChildren()
      if(!data||loadedFolder!==q.folder){
        display.append(hint(t('請按查詢讀取此資料夾。','Run to load this folder.')))
        return
      }
      const rows=m.matches(data.rows,q)
      display.append(hint(t('符合 ','Matches ')+rows.length+(data.partial?' · '+partial:'')))
      const keys=new Set(data.rows.flatMap(r=>Object.keys(r.fields)))
      choices.replaceChildren(...[...keys].sort().slice(0,100).map(k=>new Option(k)))
      const column=r=>Object.hasOwn(r.fields,q.column)?String(r.fields[q.column]):'—'
      const when=r=>today.localDay(new Date(r.modified))
      const grid=group('grid'),groups=new Map(),table=el('table')
      if(q.mode==='table'){
        const tr=el('tr')
        for(const col of [t('筆記','Note'),q.column,t('最後更新','Updated')])tr.append(el('th',col))
        table.append(tr)
        display.append(table)
      }else if(q.mode!=='list')display.append(grid)
      let shown=0
      const more=button('more',t('顯示更多','More'),appendPage)
      display.append(more)
      appendPage()
      function appendPage(){
        for(const r of rows.slice(shown,shown+40)){
          const value=column(r)
          if(q.mode==='table'){
            const tr=el('tr'),cell=el('td')
            cell.append(link(r))
            tr.append(cell,el('td',value),el('td',when(r)))
            table.append(tr)
          }else if(q.mode==='gallery')grid.append(group('pane stack',link(r),hint(value),hint(when(r))))
          else if(q.mode==='board'){
            if(!groups.has(value)){
              groups.set(value,panel(value))
              grid.append(groups.get(value))
            }
            groups.get(value).append(row(link(r)))
          }else more.before(row(link(r),hint(value+' · '+when(r))))
          shown++
        }
        more.hidden=shown>=rows.length
      }
    }
    const refresh=async()=>{
      loadedFolder=config().folder
      data=null
      display.replaceChildren()
      data=await inventory(loadedFolder)
      if(live())render()
    }
    form.oninput=render
    const controls=row(button('run',t('查詢／更新','Run / refresh'),refresh,'primary'))
    if(personal())controls.append(name.wrap,button('save-view',t('儲存並釘選','Save and pin'),async()=>{
      if(await save('views',name.node.value,config()))await show('query',settings.views[0])
    }))
    body.append(stack(presets('views',v=>show('query',v)),form,choices,controls,display))
    await refresh()
  }

  async function actions(preset){
    const matched=!preset&&m.ruleFor(settings.templates,current)
    if(matched)preset=matched
    const scope=field('scope',t('自動選用的資料夾（選填）','Auto-select in folder (optional)'),preset?.scope)
    const title=current.split('/').at(-1).replace(/\.md$/,'')
    const view=client.editorView,state=view?.state
    const input=field('input',t('填入內容','Input'))
    const name=field('template-name',t('按鈕名稱','Button name'),preset?.name)
    const examples=[
      [t('會議紀錄','Meeting'),'## {{date}} · {{input}}\n\n### '+t('決議','Decisions')+'\n\n### '+t('行動','Actions')+'\n- [ ] '],
      [t('技術排錯','Troubleshooting'),'## {{title}} · {{date}}\n\n'+t('現象','Symptoms')+' · {{input}}\n\n'+t('原因','Cause')+'\n\n'+t('驗證','Verification')],
      [t('新增今日待辦','Task for today'),'- [ ] {{input}} [due: {{date}}]']
    ]
    const template=field('template',t('模板','Template'),preset?.template||examples[0][1])
    const examplesRow=row(...examples.map(([label,text])=>button('example',label,()=>{
      template.node.value=text
      name.node.value=label
      render()
    })))
    const preview=el('pre')
    const generate=()=>m.expand(template.node.value,title,today.localDay(),input.node.value.trim())
    const insert=button('insert',t('插入到游標','Insert at caret'),async()=>{
      const desk=await deps.study()
      requireOk(personal()&&source.ordinary(current)&&current!==client.getIndexRef().path&&
        view&&view===client.editorView&&view.state.doc.eq(state.doc)&&view.state.selection.eq(state.selection)&&
        state.selection.ranges.length===1&&state.selection.main.empty&&!view.state.readOnly&&
        view.contentDOM.isContentEditable&&!view.composing&&
        document.querySelector('.ps-save-status')&&generate()===preview.textContent)
      const pos=state.selection.main.head,before=state.doc.sliceString(0,pos)
      const line=state.doc.lineAt(pos)
      if(desk.insideFence(before)||line.from!==pos&&line.to!==pos||
        /^---\n/.test(state.doc.toString())&&!/\n---\n/.test(before)){
        say(t('請將游標放在正文的行首或行尾。','Place the caret at a body line boundary.'))
        return
      }
      const value=(pos===line.to&&line.length?'\n\n':'')+preview.textContent+'\n\n'
      dialog.close()
      view.dispatch({changes:{from:pos,insert:value},selection:{anchor:pos+value.length},userEvent:'input'})
      view.focus()
    },'primary')
    function render(){
      try{
        preview.textContent=generate()
        insert.disabled=false
      }catch{
        preview.textContent=t('請填寫變數，僅支援純文字和基本 Markdown。','Fill in variables. Only text and basic Markdown are supported.')
        insert.disabled=true
      }
    }
    input.node.oninput=template.node.oninput=render
    const store=button('save-template',saveText,async()=>{
      m.expand(template.node.value,'title',today.localDay(),'input')
      const prefix=scope.node.value.trim().replace(/\/+$/,'')
      requireOk(!scope.node.value.trim()||prefix&&source.ordinary(prefix+'/Example.md'))
      if(await save('templates',name.node.value,{template:template.node.value,scope:prefix})){
        saved.replaceChildren(presets('templates',v=>show('actions',v)))
        say(t('已儲存模板。','Template saved.'))
      }
    })
    const saved=stack(presets('templates',v=>show('actions',v)))
    body.append(stack(examplesRow,saved,hint(t('變數 {{title}} 筆記名稱、{{date}} 今天、{{input}} 填入內容。僅儲存模板。','Variables {{title}}, {{date}}, {{input}}. Only the template is stored.')),
      hint(t('開啟時優先選用最符合路徑的模板，確認後才插入。','The closest folder rule selects a preview. Insert manually.')),
      template.wrap,group('fields',name.wrap,scope.wrap),row(store),input.wrap,preview,row(insert)))
    if(matched)say(t('已依資料夾選用 ','Selected by folder ')+matched.name)
    render()
  }

  async function week(offset=0){
    const day=today.localDay(),days=m.week(day,offset)
    const container=stack(row(button('back',t('上週','Previous'),()=>week(offset-1)),
      button('now',t('本週','This week'),()=>week()),button('next',t('下週','Next'),()=>week(offset+1)),
      button('refresh',t('更新','Refresh'),()=>week(offset)),hint(days[0]+' — '+days[6])))
    body.replaceChildren(container)
    const result=await collect()
    if(!live())return
    if(result.partial)container.append(hint(partial))
    const src={home:t('首頁','Home'),markdown:'Markdown',project:t('專案','Project')}
    function item(r){
      const go=button('open',r.label,()=>{
        if(r.source!=='home')return navigate(r.path,r.pos)
        dialog.close()
        return deps.home()
      },'grow')
      const actions=row(go,hint(src[r.source]+' · '+r.context+(r.due?' · '+r.due:'')))
      const detail=stack()
      if(r.source==='markdown'&&personal()&&source.ordinary(r.path)&&r.path!==current){
        actions.append(button('edit',t('處理','Edit'),()=>{
          const input=field('due',t('改期','Reschedule'),r.due||day)
          input.node.type='date'
          const diff=stack()
          input.node.oninput=()=>diff.replaceChildren()
          async function plan(action){
            diff.replaceChildren()
            const api=source.noteAccess(client,live,paths=>deps.checkShares(paths[0]))
            await api.identity()
            const original=await api.read(r.path)
            const tree=await call('markdown.parseMarkdown',original.text)
            const text=m.editTask(original.text,r,tree,action)
            const first=s=>s.slice(r.pos).split('\n',1)[0]
            const until=Date.now()+120000
            const apply=button('confirm-task',t('確認更新原筆記','Confirm source change'),async()=>{
              diff.replaceChildren()
              await api.write(r.path,original,text,[],until)
              go.disabled=true
              actions.replaceChildren(hint(r.path+' · '+t('已寫入，請等同步再更新清單。','Saved. Refresh after sync.')))
              detail.replaceChildren()
            },'primary')
            diff.append(hint(r.path),el('pre','− '+first(original.text)+'\n+ '+first(text)),row(apply))
          }
          detail.replaceChildren(row(input.wrap,button('reschedule',t('預覽改期','Preview date'),()=>plan(input.node.value)),
            button('done',t('預覽完成','Preview completion'),()=>plan('done')),
            button('cancel',t('取消','Cancel'),()=>detail.replaceChildren())),diff)
        }))
      }
      return stack(actions,detail)
    }
    const filters=[...days,'late','none']
    for(const id of filters){
      const list=result.items.filter(r=>id==='late'?r.due&&r.due<day&&!days.includes(r.due):id==='none'?!r.due:r.due===id)
        .sort((a,b)=>a.due.localeCompare(b.due)||a.source.localeCompare(b.source)||a.label.localeCompare(b.label))
      const title=id==='late'?t('其他逾期','Other overdue'):id==='none'?t('未排程','Unscheduled'):
        id+' · '+new Date(id+'T12:00:00').toLocaleDateString(en?'en':'zh-TW',{weekday:'short'})
      const card=panel(title+'  ('+list.length+')')
      if(id===day)card.className='day'
      let index=0
      const more=button('more',t('顯示更多','More'),append)
      card.append(more)
      function append(){
        for(const r of list.slice(index,index+15))more.before(item(r))
        index+=15
        more.hidden=index>=list.length
      }
      append()
      container.append(card)
    }
  }

  async function topics(preset){
    const {signal}=abort
    const tools=await deps.research()
    tools.desk=await deps.study()
    const {docs}=tools
    const access=source.noteAccess(client,live)
    const documents=docs.documentSession(client,tools.attachments)
    const paths=new Set(await access.list())
    const files=new Map((await documents.list(signal)).map(f=>[f.name,f]))
    const catalog=[...paths,...files.keys()].sort()
    requireOk(personal())
    const chosen=new Set(preset?.paths||[])
    const name=field('topic-name',t('專題名稱','Topic name'),preset?.name)
    const filter=field('filter',t('篩選來源','Filter sources'))
    const question=field('question',t('問題（含原文關鍵字）','Question with source keywords'))
    question.node.maxLength=500
    const list=group('list'),selected=row(),result=stack()
    const reset=()=>result.replaceChildren()
    function render(){
      selected.replaceChildren(hint(chosen.size+' / 5'))
      for(const path of chosen)selected.append(button('unselect',path+' ×',()=>{
        chosen.delete(path)
        reset()
        render()
      }))
      const q=filter.node.value.trim().toLowerCase()
      const found=catalog.filter(p=>p.toLowerCase().includes(q))
      list.replaceChildren()
      for(const path of found.slice(0,80)){
        const pick=el('input'),label=el('label',null,'pick')
        pick.type='checkbox'
        pick.dataset.path=path
        pick.checked=chosen.has(path)
        pick.disabled=!pick.checked&&chosen.size>=5
        pick.onchange=()=>{
          if(pick.checked)chosen.add(path)
          else chosen.delete(path)
          reset()
          render()
        }
        label.append(pick,path)
        list.append(label)
      }
      if(found.length>80)list.append(hint(t('請縮小篩選範圍。','Refine the filter.')))
    }
    filter.node.oninput=render
    question.node.oninput=reset
    function validate(){
      requireOk(personal()&&chosen.size>0&&chosen.size<=5&&[...chosen].every(p=>files.has(p)||paths.has(p)))
    }
    const store=button('save-topic',saveText,async()=>{
      validate()
      if(await save('topics',name.node.value,{paths:[...chosen]})){
        saved.replaceChildren(presets('topics',v=>show('topics',v)))
        say(t('已保存來源清單。','Source list saved.'))
      }
    })
    const preview=button('preview',t('預覽引用片段','Preview passages'),async()=>{
      reset()
      validate()
      const snapshots=new Map()
      async function read(path){
        requireOk(personal()&&chosen.has(path))
        if(paths.has(path)){
          await access.identity()
          return access.read(path)
        }
        const doc=await documents.read(files.get(path),signal,snapshots.get(path))
        snapshots.set(path,doc)
        return {...doc,path}
      }
      const rows=[]
      for(const path of chosen)rows.push(await read(path))
      let plan
      try{plan=m.research(rows,question.node.value.trim(),tools)}
      catch{
        say(t('沒有可用片段。請核對關鍵字、敏感內容或來源大小。','No eligible passages. Check keywords, sensitive text and size limits.'))
        return
      }
      const reference=({id,page,quote})=>{
        const part=plan.parts[id-1]
        const target='['+id+'] '+part.path+(files.has(part.path)?' · p.'+page:'')
        const text=el('pre',quote)
        if(files.has(part.path))return stack(hint(target),text)
        return stack(row(button('citation',target,async()=>{
          const latest=await read(part.path)
          requireOk(latest.etag===plan.versions[id-1].version)
          await navigate(part.path,part.pos)
        })),text)
      }
      const send=button('send',t('確認送至 Codex','Send to Codex'),async()=>{
        send.disabled=true
        const answer=await m.askResearch(client,plan,read,tools,signal)
        if(!personal())return
        result.replaceChildren(el('div',answer.answer,'answer'),hint(t('引文已比對，請自行核對結論。','Quotes matched. Check the conclusions.')),
          ...answer.citations.map(reference))
      },'primary')
      result.append(hint(t('僅送出下方問題與片段，可能消耗額度。未命中的來源不傳送。','Only the following question and passages are sent. Usage may be charged. Unmatched sources are excluded.')),
        ...plan.parts.map((p,i)=>hint('['+(i+1)+'] '+p.path+' · '+p.page)),
        el('pre',plan.input),row(send,button('cancel',t('取消','Cancel'),reset)))
    },'primary')
    const saved=stack(presets('topics',v=>show('topics',v)))
    body.append(stack(saved,hint(t('可選一般筆記、TXT，或已載入本機 OCR 索引的 PDF 和圖片。本機只存專題名稱與來源路徑。','Choose notes, TXT, indexed PDF or images. Only topic names and paths are saved locally.')),
      group('fields',name.wrap,filter.wrap),selected,list,row(store),question.wrap,row(preview),result))
    render()
  }
}
