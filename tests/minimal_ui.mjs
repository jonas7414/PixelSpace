// From a checkout or an assembled release candidate, with SB_BIN and CHROMIUM set:
// HUB_TEST=minimal UI_SCREENSHOTS=/path/to/empty/output node tests/p1_notes.mjs
import assert from 'node:assert/strict'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'

export function addHubFixtures(write,pack){
  write('Only'+pack+'.md','範例筆記\n')
  write('Databases/Example/Zebra.md','跨資料夾的標題排序\n')
  write('週末散步地圖.md','# 河岸散步\n\n從橋下出發，沿著河堤步道走到市場。\n')
  write('筆記整理與備份計畫.md','先挑出今年想要整理的筆記。\n')
  write('十二月回顧與計畫.md','留下三件值得記住的小事。\n')
}

const call=(p,name,...args)=>p.evaluate(([name,args])=>client.clientSystem.localSyscall(name,args),[name,args])
const ready=p=>p.waitForFunction(()=>window.client?.fullIndexCompleted&&client.systemReady,null,{timeout:60000})
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const shot=async(p,pack,label)=>{
  if(!process.env.UI_SCREENSHOTS)return
  await p.evaluate(()=>document.fonts.ready)
  await p.screenshot({path:path.join(process.env.UI_SCREENSHOTS,pack+'-'+label+'.png')})
}
async function within(p,selector){
  const loc=p.locator(selector)
  await loc.first().waitFor()
  const bad=await loc.evaluateAll(nodes=>nodes.filter(el=>{
    const r=el.getBoundingClientRect()
    return r.left < -1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+1
  }).map(el=>el.className))
  assert.deepEqual(bad,[],selector+' overflows: '+bad.join(', '))
}
// Compare the usable title bar edges, not the outer strip that also spans the docks.
async function checkTop(p,label,dashboard=false){
  const edges=await p.evaluate(home=>{
    const bounds=(el,padded)=>{
      const rect=el.getBoundingClientRect()
      const style=getComputedStyle(el)
      return [rect.left+(padded?parseFloat(style.paddingLeft):0),
        rect.right-(padded?parseFloat(style.paddingRight):0)]
    }
    const top=document.querySelector('#sb-top .main .inner .wrapper')
    const body=home?document.querySelector('#sb-editor .sb-page-slot :is(.jkb-dashboard,.corgispace-dashboard)'):
      client.editorView.contentDOM
    const title=document.querySelector('#sb-current-page')
    return {width:innerWidth,top:bounds(top,true),body:bounds(body,!home),title:title.clientWidth}
  },dashboard)
  assert(edges.title>0,label+' title is hidden')
  for(const i of [0,1]){
    assert(Math.abs(edges.top[i]-edges.body[i])<=2,label+' misaligned '+JSON.stringify(edges))
  }
  console.log('Aligned',label,edges.width,edges.top)
}

async function checkButtons(p,pack,width){
  const home=p.locator('.psm-home')
  const nav=home.locator('.psm-nav'),toggle=home.locator('.psm-toggle:visible')
  await nav.waitFor({state:'hidden'})
  await toggle.click()
  await nav.waitFor()
  await shot(p,pack,'navigation-'+width)
  await toggle.click()
  await nav.waitFor({state:'hidden'})
  const toolbar=home.locator('.psm-bar button:visible')
  // A native widget hover control previously intercepted the last button.
  // Check both its centre and both edges with the pointer over each control.
  for(const control of await toolbar.all()){
    await control.hover()
    assert(await control.evaluate(el=>{
      const rect=el.getBoundingClientRect()
      return [0.2,0.5,0.8].every(f=>el.contains(document.elementFromPoint(rect.left+rect.width*f,rect.top+rect.height/2)))
    }),await control.getAttribute('class')+' obstructed at '+width)
  }
  await home.locator('.psm-settings').click()
  const settings=p.locator('.psw-settings')
  await settings.getByLabel('介面樣式',{exact:true}).waitFor()
  await within(p,'.psw-settings, select[aria-label="介面樣式"]')
  if(width===390){
    const art=settings.getByLabel('簡約版顯示首頁插畫',{exact:true})
    assert(await art.isChecked())
    await art.uncheck()
    await home.locator('.psm-scene').waitFor({state:'detached'})
    await art.check()
    await home.locator('.psm-scene').waitFor()
  }
  await button(settings,'關閉').click()
  await settings.waitFor({state:'detached'})
  await home.locator('.psm-tools').click()
  const extra=home.locator('.psm-extra')
  await extra.waitFor()
  const studio=extra.getByRole('button',{name:/Codex/i})
  await studio.first().waitFor()
  assert.equal(await studio.count(),1,'one visible Studio shortcut')
  const clear=await home.locator('.psm-cover').evaluate(cover=>{
    const scene=cover.querySelector('svg')
    const range=document.createRange()
    range.selectNodeContents(cover.querySelector('p'))
    return range.getBoundingClientRect().bottom < scene.getBoundingClientRect().top+scene.clientHeight*0.15
  })
  assert(clear,'the sun or moon should stay below the subtitle')
  await shot(p,pack,'tools-'+width)
  await home.locator('.psm-tools').click()
  await home.locator('.psm-extra').waitFor({state:'hidden'})
  const grid=home.locator('.psm-grid-toggle')
  await grid.click()
  await within(p,'.psm-grid, .psm-grid .psm-note')
  await shot(p,pack,'grid-'+width)
  await grid.click()
  await home.locator('.psm-grid').waitFor({state:'detached'})
}
// A successful disk readback can precede SSE reconnection. Prove that a
// subsequent edit receives its own revision on the client's current stream.
async function checkRevision(p,write,persisted){
  await p.waitForFunction(()=>client.realtimeEvents?.source?.readyState===1,null,{timeout:60000})
  const probe=await p.evaluateHandle(()=>{
    const source=client.realtimeEvents.source
    const hashes=new Set()
    let changes=0
    const receive=e=>{
      if(source!==client.realtimeEvents.source)return
      let data
      try{data=JSON.parse(e.data)}catch{return}
      if(data?.name!=='Test.md'||data.action!=='change')return
      changes++
      if(data.revision?.algorithm==='sha256'&&data.revision.hash)hashes.add(data.revision.hash)
    }
    source.addEventListener('message',receive)
    return {source,hashes,stats:()=>({changes,revisions:hashes.size,ready:source.readyState,current:source===client.realtimeEvents.source}),
      stop:()=>source.removeEventListener('message',receive)}
  })
  try{
    const marker='重連-'+randomUUID()
    await write(marker)
    await persisted(marker)
    const text=await p.evaluate(()=>client.contentManager.lastKnownDiskText)
    assert(text.includes(marker))
    const hash=createHash('sha256').update(text).digest('hex')
    await p.waitForFunction(({probe,hash})=>probe.source===client.realtimeEvents.source&&probe.hashes.has(hash),
      {probe,hash},{timeout:45000})
  }catch(error){
    console.error('Test.md SSE revision check',await probe.evaluate(o=>o.stats()))
    throw error
  }finally{
    await probe.evaluate(o=>o.stop())
    await probe.dispose()
  }
}
async function checkOtherSpace(p){
  const other=await p.context().newPage()
  try{
    await other.goto(new URL('/clay-notes/',p.url()).href)
    await ready(other)
    await other.locator('.corgispace-dashboard .jfi').waitFor()
    assert.equal(await other.locator('.psm-home').count(),0)
    assert.notEqual(await call(other,'clientStore.get','jonas.PixelSpace.workspace.v1.tools.v1').then(v=>v?.uiStyle),'minimal')
    assert.equal(await other.locator('html[data-ps-ui=minimal]').count(),0)
  }finally{await other.close()}
}
export async function checkHub(p,open,pack,{write,persisted,offlineEdit}){
  assert.equal(new URL(p.url()).hostname,'127.0.0.1')
  p.setDefaultTimeout(20000)
  const pixel=pack==='KnowledgeBase',prefix='jonas.'+(pixel?'PixelSpace':'CorgiSpace')+'.workspace.v1.'
  const put=(key,value)=>call(p,'clientStore.set',prefix+key,value)
  const get=key=>call(p,'clientStore.get',prefix+key)
  const classic=p.locator(pixel?'.jkb-dashboard':'.corgispace-dashboard')
  const home=p.locator('.psm-home')
  const nav=home.locator('.psm-nav')
  const toggle=home.locator('.psm-toggle:visible')
  const settings=p.locator('.psw-settings')
  const select=settings.getByLabel('介面樣式',{exact:true})
  const appearance=async()=>{
    await button(settings,'首頁與外觀').click()
    await select.waitFor()
  }
  const change=async(style)=>{
    assert.equal(await select.inputValue(),style==='minimal'?'classic':'minimal')
    await select.focus()
    await p.keyboard.press(style==='minimal'?'ArrowDown':'ArrowUp')
    await p.waitForFunction(style=>(document.documentElement.dataset.psUi||'classic')===style,style)
    if(await settings.locator('button[title="關閉"]').isVisible())await button(settings,'關閉').click()
    await settings.waitFor({state:'detached'})
  }
  const reload=async()=>{await p.reload();await ready(p)}
  const layout={order:['folders','recent','projects','heat','timer'],hidden:{heat:true}}
  const stars=['週末散步地圖.md']
  const tools={uiStyle:'future',motion:'light',homeTitle:'山林記事',homeSubtitle:'技術筆記與日常觀察'}
  try{
    await classic.locator('.jfi').waitFor()
    assert.equal(await home.count(),0)
    await shot(p,pack,'original')
    for(const width of [1366,1920,1060,801,800,390,320]){
      await p.setViewportSize({width,height:850})
      await checkTop(p,pack+' classic home',true)
    }
    await p.setViewportSize({width:1366,height:850})
    await put('stars',stars)
    await put('layout',layout)
    await put('tools.v1',tools)
    await reload()
    await classic.locator('.jfi').waitFor()
    assert.equal(await home.count(),0)
    await button(classic,'工作區設定').click()
    await appearance()
    await shot(p,pack,'settings')
    await change('minimal')
    await home.waitFor()
    await reload()
    await home.waitFor()
    assert.equal((await get('tools.v1')).uiStyle,'minimal')
    assert.equal(await home.count(),1)
    await nav.waitFor()
    await home.locator('.psm-recent .psm-note').first().waitFor()
    if(pixel){
      await home.getByText(tools.homeTitle,{exact:true}).waitFor()
      await checkOtherSpace(p)
    }
    await nav.getByText('週末散步地圖',{exact:true}).first().waitFor()
    const star=home.locator('.psm-recent .psm-star[aria-pressed=false]').first()
    await star.click()
    await p.waitForFunction(async key=>(await client.clientSystem.localSyscall('clientStore.get',[key])).length===2,prefix+'stars')
    const added=(await get('stars')).find(path=>!stars.includes(path))
    assert(added)
    const row=home.locator('.psm-recent').getByTitle(added.slice(0,-3),{exact:true})
    await row.locator('..').locator('.psm-star[aria-pressed=true]').click()
    await p.waitForFunction(async key=>(await client.clientSystem.localSyscall('clientStore.get',[key])).length===1,prefix+'stars')
    assert.deepEqual(await get('stars'),stars)
    await p.waitForFunction(()=>document.querySelectorAll('.psm-home .psm-star[aria-pressed=true]').length===1
      &&document.querySelectorAll('.psm-home .psm-stars button').length===1)
    await toggle.click()
    await nav.waitFor({state:'hidden'})
    await toggle.click()
    await nav.waitFor()
    const titles=()=>home.locator('.psm-note strong').allTextContents()
    const original=await titles()
    const sort=button(home,'切換最近筆記排序')
    await sort.click()
    await home.getByText('標題',{exact:true}).waitFor()
    const sorted=await titles()
    assert(sorted.includes('Test')&&sorted.indexOf('Zebra')>sorted.indexOf('Test'))
    await sort.click()
    await home.getByText('更新時間',{exact:true}).waitFor()
    assert.deepEqual(await titles(),original)
    console.log(pack,'original, unknown fallback, keyboard switch, reload, navigation and title order PASS')
    for(const theme of ['Light','Dark']){
      const active='Library/Jonas/'+pack+'/'+theme
      await call(p,'theme.setDeviceTheme',active)
      await p.waitForFunction(t=>document.documentElement.getAttribute('data-sb-theme')===t,active)
      for(const width of [1366,390,320]){
        await p.setViewportSize({width,height:width===320?700:844})
        await within(p,'.psm-home, .psm-recent, .psm-recent .psm-note')
        await checkTop(p,pack+' minimal '+theme,true)
        await shot(p,pack,theme+'-'+width)
        if(width<=390&&theme==='Light')await checkButtons(p,pack,width)
      }
    }
    await p.setViewportSize({width:1366,height:850})
    await home.locator('[data-action=search]:visible').first().click()
    const search=p.locator('.jwh[open]')
    await search.locator('select').first().selectOption('pages')
    await search.locator('input[type=search]').fill('Only')
    const hits=search.locator('.jwh-results button')
    await hits.first().waitFor()
    assert.deepEqual(await hits.allTextContents(),['Only'+pack])
    await p.keyboard.press('Escape')
    await search.waitFor({state:'hidden'})
    await home.locator('[data-action=create]:visible').first().click()
    await p.locator('.sb-prompt-input').fill('合成測試筆記')
    await p.locator('.sb-prompt-input').press('Enter')
    await p.waitForFunction(()=>client.currentName()==='合成測試筆記'&&document.querySelector('.ps-save-status'))
    await call(p,'editor.open','index')
    await home.waitFor()
    await home.locator('.psm-folders').click()
    await p.locator('.jfi').waitFor()
    await home.locator('.psm-tools').click()
    await button(p,'專案').first().waitFor()
    await home.locator('.psm-tools').click()
    await button(nav,'最近更新').click()
    await home.locator('.psm-note[title=Test]').click()
    await p.waitForFunction(()=>client.currentName()==='Test'&&document.querySelector('.ps-save-status'))
    console.log(pack,'desktop, mobile, search scope, create, folders, project entry and recent note PASS')
    const focus=p.locator('.psm-focus')
    const status=p.locator('.ps-save-status')
    await focus.waitFor()
    const toolbar=p.locator('.ps-writing > .ps-write-row')
    await toolbar.waitFor()
    await checkTop(p,pack+' editor')
    await shot(p,pack,'editor')
    await focus.click()
    await toolbar.waitFor({state:'hidden'})
    await p.locator('.psm-focus[aria-pressed=true]').waitFor()
    await status.waitFor()
    await checkTop(p,pack+' focus')
    await shot(p,pack,'focus')
    await focus.click()
    await p.locator('.psm-focus[aria-pressed=false]').waitFor()
    await toolbar.waitFor()
    await checkTop(p,pack+' exit focus')
    const attr=pixel?'data-pixelspace-width':'data-corgispace-width'
    const prior=await p.locator('html').getAttribute(attr)
    try{
      for(const mode of ['wide','narrow']){
        await p.evaluate(([key,value])=>document.documentElement.setAttribute(key,value),[attr,mode])
        await checkTop(p,pack+' '+mode)
      }
    }finally{
      await p.evaluate(([key,value])=>{
        if(value===null)document.documentElement.removeAttribute(key)
        else document.documentElement.setAttribute(key,value)
      },[attr,prior])
    }
    const tree=p.locator('.sb-nav-root [aria-label="Space tree actions"]').first()
    const toggleTree=p.locator('.psw-tree-toggle').first()
    await toggleTree.click()
    await tree.waitFor()
    await checkTop(p,pack+' with tree')
    await p.setViewportSize({width:1060,height:850})
    await tree.waitFor()
    await checkTop(p,pack+' with tree')
    await p.setViewportSize({width:1366,height:850})
    await toggleTree.click()
    await tree.waitFor({state:'hidden'})
    await checkTop(p,pack+' tree closed')
    const marker='中文輸入測試'
    await write(marker)
    await persisted(marker)
    await status.waitFor()
    await p.evaluate(n=>{
      const v=client.editorView
      v.dispatch({selection:{anchor:0,head:n}})
      v.focus()
    },marker.length)
    const pop=p.locator('.ps-write-pop:visible')
    for(const name of ['粗體','斜體','插入連結']){
      const tool=pop.getByTitle(name,{exact:true})
      await tool.click({trial:true})
      assert(await tool.isEnabled())
    }
    await shot(p,pack,'selection')
    await pop.getByTitle('粗體',{exact:true}).click()
    await p.waitForFunction(m=>client.editorView.state.doc.toString().includes('**'+m+'**'),marker)
    await persisted('**'+marker+'**')
    await offlineEdit('離線追加')
    await p.waitForFunction(()=>['local','synced'].includes(document.querySelector('.ps-save-status')?.dataset.state),null,{timeout:45000})
    await checkRevision(p,write,persisted)
    console.log(pack,'focus, Chinese input, formatting, offline status, disk readback and SSE revision PASS')
    await open('Long')
    await p.setViewportSize({width:390,height:844})
    await within(p,'.ps-writing > .ps-write-row')
    const larger=await p.addStyleTag({content:'.ps-write-row :is(button,select){font-size:17px!important}'})
    await within(p,'.ps-writing > .ps-write-row')
    await larger.evaluate(el=>el.remove())
    await p.evaluate(()=>{
      const v=client.editorView
      v.dispatch({selection:{anchor:4}})
      v.focus()
    })
    const ime=await p.context().newCDPSession(p)
    try{
      await ime.send('Input.imeSetComposition',{text:'長文',selectionStart:2,selectionEnd:2})
      await ime.send('Input.insertText',{text:'長文補充'})
    }finally{await ime.detach()}
    await p.waitForFunction(()=>client.editorView.state.sliceDoc(4,8)==='長文補充'&&!client.ui.viewState.unsavedChanges)
    await checkTop(p,pack+' mobile editor')
    await shot(p,pack,'mobile-editor')
    await call(p,'editor.open','index')
    await home.waitFor()
    await home.locator('.psm-settings:visible').first().click()
    await select.waitFor()
    await within(p,'.psw-settings, select[aria-label="介面樣式"]')
    await change('classic')
    await classic.locator('.jfi').waitFor()
    await reload()
    await classic.locator('.jfi').waitFor()
    assert.equal(await home.count(),0)
    assert.deepEqual(await get('stars'),stars)
    assert.deepEqual(await get('layout'),layout)
    const stored=await get('tools.v1')
    assert.equal(stored.uiStyle,'classic')
    assert.equal(stored.motion,tools.motion)
    if(pixel){
      assert.equal(stored.homeTitle,tools.homeTitle)
      assert.equal(stored.homeSubtitle,tools.homeSubtitle)
    }
    await open('Test')
    assert(!await focus.isVisible())
    for(const width of [320,390,800,1060,1366]){
      await p.setViewportSize({width,height:850})
      await checkTop(p,pack+' classic editor')
    }
    await p.setViewportSize({width:390,height:844})
    await p.locator('.ps-writing > .ps-write-row .ps-write-more > button').waitFor()
    assert(await p.evaluate(m=>client.editorView.state.doc.toString().includes('**'+m+'**'),marker))
    console.log(pack,'long note, mobile settings, original restored with preferences and content PASS')
  }catch(error){
    await shot(p,pack,'failure').catch(()=>{})
    throw error
  }
}
