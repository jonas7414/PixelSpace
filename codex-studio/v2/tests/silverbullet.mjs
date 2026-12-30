// Exercise the released SB server, local OAuth/PKCE, real CodeMirror, both
// installed theme manifests and a genuine MCP write to an ephemeral test note.
// The model provider is a local double and the browser can reach loopback only.
import {execFileSync,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,cpSync,mkdirSync,readdirSync,existsSync,renameSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import http from 'node:http'
import {lab,png,origin,listen} from './fixture.mjs'
import {ready,idle,send} from './web.mjs'
import {enablePages} from './page-fixture.mjs'
import {pageDoc,realPages} from './page-silverbullet.mjs'
import {checkTools} from './diagram-tools.mjs'

const executable=process.env.SB_BIN
const output=process.env.LAB
const root=mkdtempSync(join(tmpdir(),'studio-sb-'))
const user='fixtures',password=randomUUID()
const env={PATH:process.env.PATH,HOME:root,SB_UPDATE_CHECK:'0',LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH}
const toText=path=>readFileSync(path,'utf8')
const write=(path,text)=>writeFileSync(path,text,{mode:0o600})
const bind='127.0.0.1'
const workerLabel=i=>'fake-client-'+(i?'b':'a')
const themeDir=resolve(process.env.STUDIO_THEME_DIR||'../Library/Jonas')
let sb,proxy,browser,ctx,step='setup',currentUrl,stagePage,closeOld
const legacy=process.env.STUDIO_LEGACY==='1'
const upgrade=process.env.STUDIO_HOT==='upgrade'
const hot=process.env.STUDIO_HOT==='1'||upgrade
const changeSets=[]
const errors=[]
try{
  execFileSync(executable,['setup',root,'--admin',user+':'+password,'--space','first','--at','/jonas-notes/'],{env,stdio:'ignore'})
  const json=join(root,'spaces.json')
  const spaces=JSON.parse(toText(json))
  const second=randomUUID()
  spaces[second]={...Object.values(spaces)[0],name:'second',folder:'spaces/'+second,binding:{prefix:'/clay-notes'}}
  write(json,JSON.stringify(spaces))
  const packs=['KnowledgeBase','CorgiSpace'],rows=Object.entries(spaces)
  for(const [i,[key,s]] of rows.entries()){
    const pack=packs[i],manifest=pack+'.md',folder=join(root,s.folder),site=join(folder,'Library/Jonas')
    mkdirSync(site,{recursive:true})
    const front=toText(join(themeDir,manifest)).split('---')[1]
    for(const name of [manifest,...[...front.matchAll(/^- (\S+)$/gm)].map(m=>m[1])]){
      assert(!name.includes('..')&&!name.startsWith('/'))
      cpSync(join(themeDir,name),join(site,name))
    }
    cpSync(join(output,'private/animation.js'),join(site,'animation.js'))
    const fence='```'
    write(join(folder,'Library/Config.md'),fence+'space-lua\n-- boot: true\nconfig.set("theme","Library/Jonas/'+pack+'/'+(i?'Dark':'Light')+'")\n'+fence+'\n')
    const api=i?'corgiSpace':'jonasKB'
    write(join(folder,'Library/Fixture.md'),fence+'space-lua\ncommand.define{name="Fixture: Tool",run=function()\n'+
      'local reply='+api+'.codexAsk({useTools=false,systemPrompt="Answer fixture",messages={{role="user",content="fixture-lua-'+i+'"}}})\n'+
      'js.window.document.documentElement.setAttribute("data-codex-reply",reply.response=="SYNTHETIC_LUA_OK" and "ok" or "failed") end}\n'+fence+'\n')
    write(join(folder,'index.md'),'<!-- '+(i?'corgispace':'pixelspace')+'-home -->\n')
    write(join(folder,'Demo.md'),process.env.STUDIO_PAGE?pageDoc(i):'AAA'+i+' synthetic note\n\nKEEP-'+i+'\n')
    write(join(folder,'Blank.md'),'')
    write(join(folder,'Other.md'),'sample-only '+i+'\n')
    if(hot){
      // Minimal inert plug and boot config in this disposable Space only.
      const old=join(site,'../justyns')
      mkdirSync(old)
      write(join(old,'silverbullet-ai.plug.js'),'self.postMessage({type:"manifest",manifest:{name:"silverbullet-ai",functions:{},assets:{}}})')
      write(join(old,'AISettings.md'),fence+'space-lua\n-- boot: true\nconfig.set("ai.defaultTextModel","fixture-only")\n'+fence+'\n')
    }
    if(process.env.EXTRA_IMAGES==='1'){
      mkdirSync(join(folder,'開發'))
      write(join(folder,'開發/說明.md'),'hello')
    }
  }
  const hold=http.createServer()
  const actual=await listen(hold)
  hold.close()
  await once(hold,'close')
  const port=new URL(actual).port
  sb=spawn(executable,['-L',bind,'-p',port,root],{env,stdio:'ignore'})
  for(let n=0;;n++){
    if(sb.exitCode!=null||n>120)throw Error('startup')
    try{await fetch(actual,{redirect:'manual'});break}catch{await delay(100)}
  }
  const account=async(path,opts)=>{
    // SilverBullet scopes its session cookie to the public host and port.
    const r=await fetch(currentUrl+path,opts)
    if(!r.ok)console.log('accounts status',r.status)
    else{
      const rows=await r.clone().json()
      if(!rows.some(row=>row.me&&row.username===user))console.log('no matching account',rows.length,rows.filter(row=>row.me===true).length)
    }
    return r
  }
  ctx=await lab({userOverride:user,account})
  if(legacy) closeOld=await (await import('./legacy-fixture.mjs')).attachLegacy(ctx,account)
  proxy=http.createServer((req,res)=>{
    if(req.url.endsWith('/.codex-studio')){
      if(req.headers.origin!==currentUrl||!req.headers.cookie||req.headers['x-studio']!=='1'){
        console.log('Invalid fixture headers',JSON.stringify({origin:!!req.headers.origin,match:req.headers.origin===currentUrl,
          cookie:!!req.headers.cookie,studio:req.headers['x-studio']==='1'}))
        res.writeHead(403).end()
        return
      }
      req.headers.origin=origin
      ctx.router.emit('request',req,res)
      return
    }
    const dest=http.request({host:bind,port,path:req.url,method:req.method,headers:req.headers},reply=>{
      res.writeHead(reply.statusCode,reply.headers)
      reply.pipe(res)
    })
    dest.on('error',()=>res.destroy())
    req.pipe(dest)
  })
  currentUrl=await listen(proxy)
  browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:[
    '--disable-gpu','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  const session=async()=>{
    const b=await browser.newContext({viewport:{width:1370,height:880}})
    await b.route('**/*',r=>{
      const url=new URL(r.request().url())
      return url.origin===currentUrl||['blob:','data:'].includes(url.protocol)?r.continue():r.abort()
    })
    const a=await b.request.post(currentUrl+'/.dashboard/api/login',{data:{username:user,password}})
    assert(a.ok())
    return b
  }
  step='register'
  const admin=await session()
  const enabled=await admin.request.put(currentUrl+'/.dashboard/api/admin/server-config',{data:{mcp:true},headers:{Origin:currentUrl}})
  assert(enabled.ok())
  for(const [i,[key,s]] of rows.entries()){
    const response=await fetch(actual+'/.auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      client_name:'Studio Test '+i,redirect_uris:[currentUrl+'/.dashboard/profile'],token_endpoint_auth_method:'none',
      grant_types:['authorization_code','refresh_token'],response_types:['code']})})
    assert.equal(response.status,201)
    const clientId=(await response.json()).client_id
    const profile={[s.binding.prefix+'/']:{name:s.name,id:key,origin:currentUrl,clientId}}
    const script=toText(join(output,'private',i?'corgi-v2.mjs':'pixel-v2.mjs'))
    assert(script.includes(workerLabel(i)))
    const current=join(root,s.folder,'Library/Jonas')
    const registered=src=>src.replace(/^const profiles=.+$/m,()=> 'const profiles='+JSON.stringify(profile))
    write(join(current,'codex-studio.js'),registered(script))
    if(upgrade){
      // Use only the previously sanitized source fixture. Swap the same
      // approved modules and an inert test plug while the client is open.
      const previous=join(process.env.V1_PROGRAMS,s.binding.prefix.slice(1),'Library/Jonas')
      assert.equal(toText(join(previous,'codex-studio.js')).match(/^const profiles=.+$/m)[0],'const profiles={}')
      const pack=packs[i],changes=new Map()
      for(const name of [pack+'.md','study-desk.js','codex-studio.js','codex-tools.js',
          ...['AI.md','Core.md','Editor.md','Workspace.md','image-tools.js'].map(n=>pack+'/'+n)]){
        const target=join(current,name)
        changes.set(target,toText(target))
        if(name==='codex-tools.js')renameSync(target,join(root,'staged-tool-'+i))
        else if(name==='codex-studio.js')write(target,registered(toText(join(output,'private',i?'corgi.mjs':'pixel.mjs'))))
        else write(target,toText(join(previous,name)))
      }
      changeSets[i]=changes
    }
  }
  await admin.close()
  for(const [i,[key,s]] of rows.entries()){
    if(process.env.PAGE_PACK){
      assert(process.env.STUDIO_PAGE&&packs.includes(process.env.PAGE_PACK))
      if(packs[i]!==process.env.PAGE_PACK)continue
    }
    step='open '+i
    const worker=ctx.workers[i],base=s.binding.prefix+'/'
    const isolated=await session()
    const page=stagePage=await isolated.newPage()
    page.setDefaultTimeout(11000)
    page.on('pageerror',error=>{if(errors.length<5)errors.push(error.name)})
    page.on('dialog',d=>d.accept())
    const sbUI=page.locator('#sb-codex'),q=name=>sbUI.locator('#'+name)
    const file=join(root,s.folder,'Demo.md')
    let original=toText(file)
    if(process.env.STUDIO_PAGE)enablePages(worker.pipe)
    const untouched=join(root,rows[1-i][1].folder,'Demo.md')
    const beforeOther=toText(untouched)
    await page.goto(currentUrl+base+'Demo')
    await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
    await page.locator('.ps-writing').first().waitFor({state:'attached'})
    if(hot){
      step='old in-memory plugin and settings '+i
      const loaded=()=>page.evaluate(()=>({
        plug:client.clientSystem.system.loadedPlugs.has('silverbullet-ai'),
        setting:client.config.get('ai.defaultTextModel')==='fixture-only',
      }))
      assert.deepEqual(await loaded(),{plug:true,setting:true})
      const originHasOld=async()=>{
        const res=await isolated.request.get(currentUrl+base+'.tooling',{headers:{'cache-control':'no-cache'}})
        assert.equal(res.status(),200)
        return (await res.text()).includes('fixture-only')
      }
      assert(await originHasOld())
      const inSync=()=>page.evaluate(async()=>({
        controlled:!!navigator.serviceWorker?.controller,synced:!!client.fullSyncCompleted,
        originCopy:(await (await fetch('.tooling')).text()).includes('fixture-only'),
        plugListed:(await client.space.listPlugs()).some(p=>p.name.endsWith('/silverbullet-ai.plug.js'))
      }))
      if(upgrade||process.env.FIRST_SYNC==='1')await page.waitForFunction(()=>client.fullSyncCompleted)
      if(upgrade){
        assert((await inSync()).controlled)
        for(const [target,text] of changeSets[i])write(target,text)
      }
      console.log('Synthetic state before removal',i,JSON.stringify(await inSync()))
      renameSync(join(root,s.folder,'Library/justyns'),join(root,'fixture-retired-'+i))
      const started=Date.now()
      if(process.env.STUDIO_IMMEDIATE!=='1'){
        while(await originHasOld()){
          assert(Date.now()-started<70000,'The origin did not retire the previous settings')
          await delay(200)
        }
        console.log('Removal observed on synthetic origin in ms',i,Date.now()-started)
      }
      if(upgrade){
        step='Sync: Space with previous release '+i
        await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Sync: Space']))
        const synced=await inSync()
        assert(!synced.originCopy&&!synced.plugListed)
        assert(!existsSync(join(root,s.folder,'Library/justyns/silverbullet-ai.plug.js')))
        for(const [target,text] of changeSets[i])assert(toText(target)===text)
      }else{
        step='system reload '+i
        await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['System: Reload']))
        console.log('Synthetic previous state present after System: Reload',i,JSON.stringify(await loaded()))
      }
      step='full reload after removal '+i
      await page.reload()
      await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
      await page.locator('.ps-writing').first().waitFor({state:'attached'})
      const refreshed=await loaded()
      console.log('Synthetic previous state present after full reload',i,JSON.stringify(refreshed))
      if(upgrade)assert.deepEqual(refreshed,{plug:false,setting:false})
      else if(refreshed.plug||refreshed.setting){
        step='explicit plug and system reload '+i
        console.log('Synthetic origin old payload',i,await originHasOld())
        console.log('Synthetic state before manual sync',i,JSON.stringify(await inSync()))
        await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Sync: Space']))
        console.log('Synthetic state after manual sync',i,JSON.stringify(await inSync()))
        await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['System: Reload']))
        console.log('After sync and System reload',i,JSON.stringify(await loaded()))
        await page.reload()
        await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
        await page.locator('.ps-writing').first().waitFor({state:'attached'})
        console.log('After sync and browser refresh',i,JSON.stringify(await loaded()))
      }
      assert.deepEqual(await loaded(),{plug:false,setting:false})
      assert.equal(toText(file),original)
    }
    step='toolbar and one-shot tool '+i
    assert.equal(await page.evaluate(()=>client.clientSystem.system.loadedPlugs.has('silverbullet-ai')),false)
    async function oneShot(){
      worker.pipe.answers.push({text:'TOOL_REPLY'})
      step='one-shot tool '+i
      const tool=await page.evaluate(async base=>{
        const mod=await import(location.origin+base+'.fs/Library/Jonas/codex-tools.js?v=studio2')
        return mod.askCodex(window.client,'Reply to fixture','selected-only')
      },base)
      assert.equal(tool,'TOOL_REPLY')
    }
    await oneShot()
    assert.equal(worker.store.db.prepare('select count(*) n from turns').get().n,0)
    assert.equal(worker.studio.temporary.size,0)
    async function open(){
      step='open sidebar '+i
      await page.locator('.ps-write-row [popovertarget$="-write-ai"]').first().click()
      await page.locator('.ps-write-menu:popover-open').getByText('Codex',{exact:true}).click()
      await page.waitForFunction(()=>{const root=document.querySelector('#sb-codex')?.shadowRoot;return root&&!root.querySelector('#refresh').disabled})
      if(legacy){
        await q('refresh').waitFor({state:'attached'})
        assert.equal(await sbUI.locator('main[data-next]').count(),0)
        assert(await q('studio2').isHidden())
        assert(await sbUI.locator('section textarea').isEnabled())
        return
      }
      assert(await sbUI.locator('main[data-next]').count())
      await ready(page)
    }
    await open()
    if(legacy){
      step='legacy single turn '+i
      worker.pipe.answers.push({text:'SB_V1_REPLY_'+i})
      await send(page,'synthetic old account '+i)
      await idle(page)
      assert((await q('log').textContent()).includes('SB_V1_REPLY_'+i))
      await page.reload()
      await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
      await page.locator('.ps-writing').first().waitFor({state:'attached'})
      await open()
      assert.equal(await page.evaluate(()=>client.clientSystem.system.loadedPlugs.has('silverbullet-ai')),false)
      await q('min').click()
      await checkTools(page,worker,i,value=>{step=value+' '+i})
      assert.equal(worker.pipe.total,7)
      assert(worker.pipe.calls.filter(c=>c.method==='thread/start').every(c=>c.p.ephemeral))
      assert.equal(toText(untouched),beforeOther)
      await isolated.close()
      console.log('PASS',packs[i],'real SB plus v1 fallback, logged-in panel, page reload, 7 temporary model calls')
      continue
    }
    step='preferences focus '+i
    await (await import('../../../tests/ai_focus.mjs')).checkPromptFocus(page)
    step='model and render '+i
    const command=async(text,answer)=>{
      worker.pipe.answers.push({text:answer})
      await send(page,text)
      await page.waitForFunction(()=>!document.querySelector('#sb-codex').shadowRoot.querySelector('#refresh').disabled)
    }
    await command('demo','```mermaid\nflowchart TD\n A[Local] --> B[Done]\n```')
    await q('log').locator('.viz img').waitFor()
    const pick=mode=>q('mode').selectOption(mode)
    await pick('read')
    step='grant '+i
    const authorize=async wrong=>{
      const popup=page.waitForEvent('popup')
      await q('connect').click()
      const pop=await popup
      const allow=pop.getByRole('button',{name:'Allow',exact:true})
      await allow.waitFor({timeout:11000})
      const grants=await pop.locator('input[name="space"]').all()
      assert.equal(grants.length,2)
      for(const cb of grants)await cb.setChecked((await cb.getAttribute('value'))===(wrong?rows[1-i][0]:key))
      await allow.click()
      await idle(page)
    }
    await authorize(true)
    assert((await q('notice').textContent()).includes('授權範圍不符'))
    await authorize(false)
    assert.equal(await q('connect').textContent(),'中斷 MCP')
    if(process.env.STUDIO_PAGE){
      original=await realPages({page,q,i,worker,file,untouched,other:beforeOther,open,oneShot,mark:s=>{step=s+' '+i}})
      await pick('read')
    }
    step='existing blank note '+i
    const blank=join(root,s.folder,'Blank.md')
    const content='## Pipeline '+i+'\n\n```mermaid\nflowchart TD\n  A[Build] --> B[Test]\n```'
    const full=content+'\n\n'+'合成段落含 "引號" 及路徑 \\ 與 📝。\n'.repeat(740)+'結尾 '+i
    const otherBlank=join(root,rows[1-i][1].folder,'Blank.md')
    const previousBlank=toText(otherBlank)
    await pick('edit')
    await q('target').fill('Blank')
    await command('撰寫附流程圖的入門筆記',JSON.stringify({content:full}))
    await q('proposal').waitFor({state:'visible'})
    assert.equal(toText(blank),'')
    await q('apply').click()
    await idle(page)
    assert.equal(toText(blank),full)
    step='long new note '+i
    const newName='LongDraft'+i
    const newFile=join(root,s.folder,newName+'.md')
    await q('create').check()
    await q('target').fill(newName)
    await command('新增長篇筆記',JSON.stringify({content:full}))
    await q('proposal').waitFor({state:'visible'})
    assert(!existsSync(newFile))
    await q('apply').click()
    await idle(page)
    assert.equal(toText(newFile),full)
    assert(!existsSync(join(root,rows[1-i][1].folder,newName+'.md')))
    assert.equal(toText(otherBlank),previousBlank)
    assert.equal(toText(file),original)
    await pick('read')
    step='read '+i
    await page.evaluate(()=>client.editorView.dispatch({selection:{anchor:0,head:4}}))
    await q('selection').check()
    await command('selection','合成答覆')
    const input=worker.pipe.calls.filter(c=>c.method==='turn/start').at(-1).p.input[0].text
    assert(input.includes('AAA'+i)&&!input.includes('KEEP')&&!input.includes('AAA'+(1-i)))
    step='edit '+i
    await pick('edit')
    await q('selection').check()
    await command('partial',JSON.stringify({edits:[{oldText:'AAA'+i,newText:'BBB'+i}]}))
    await q('inlineDraft').waitFor({state:'visible'})
    assert.equal(toText(file),original)
    await page.locator('#sb-codex').screenshot({path:join(output,'sb-'+i+'-review.png'),animations:'disabled'})
    await q('apply').click()
    await idle(page)
    assert.equal(toText(file),original.replace('AAA','BBB'))
    assert.equal(toText(untouched),beforeOther)
    step='reload '+i
    await page.reload()
    await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
    await page.locator('.ps-writing').first().waitFor({state:'attached'})
    await open()
    assert.equal(await q('connect').textContent(),'中斷 MCP')
    assert.equal(await q('log').locator('article.mine').count(),1)
    step='image '+i
    await page.evaluate(()=>client.editorView.dispatch({selection:{anchor:6}}))
    worker.pipe.answers.push({png})
    step='send image '+i
    await send(page,'/image fixture')
    await idle(page)
    step='picture card '+i
    const action=q('log').getByRole('button',{name:'插入附件'})
    await action.waitFor()
    const folder=join(root,s.folder,'附件')
    assert(!existsSync(folder)||!readdirSync(folder).some(n=>n.endsWith('.png')))
    step='attachment '+i
    await action.click()
    await idle(page)
    await page.waitForFunction(()=>window.client.editorView.state.sliceDoc().includes('![[附件/image-'))
    for(let n=0;!toText(file).includes('![[附件/image-')&&n<60;n++)await delay(100)
    assert(toText(file).includes('![[附件/image-'))
    const paths=readdirSync(folder).filter(n=>n.endsWith('.png'))
    assert.equal(paths.length,1)
    assert.equal(readFileSync(join(folder,paths[0])).toString('base64'),png)
    assert.equal(toText(untouched),beforeOther)
    await q('connect').click()
    await idle(page)
    assert.equal(await q('connect').textContent(),'連接 MCP')
    await q('min').click()
    await checkTools(page,worker,i,value=>{step=value+' '+i})
    if(process.env.EXTRA_CHARTS==='1'){
      step='legacy flowchart cases '+i
      const source=toText('../tests/vfs.mmd').trim()
      await page.evaluate(doc=>{
        const view=client.editorView
        view.dispatch({changes:{from:0,to:view.state.doc.length,insert:doc},selection:{anchor:0}})
      },'Fixture\n\n```mermaid\n'+source+'\n```\n\nEnd\n')
      await (await import('../../../tests/flowchart_ai.mjs')).checkFlowchart(page,packs[i])
      step='legacy chart edit cases '+i
      if(process.env.TRACE_CHART==='1')await page.evaluate(()=>{
        const trace=window.fixtureTrace=[]
        let doc=client.editorView.state.doc
        const push=event=>{
          const next=client.editorView.state.doc
          if(next!==doc){doc=next;trace.push('doc')}
          trace.push(event)
          if(trace.length>65)trace.splice(0,25)
        }
        document.addEventListener('click',e=>{
          if(e.target.closest('.ps-images > button'))push('trigger')
          if(e.target.closest('.ps-image-menu button'))push('choice')
          if(e.target.closest('dialog button'))push('modal-click')
        },true)
        document.addEventListener('close',()=>push('dialog-close'),true)
        document.addEventListener('scroll',e=>push(e.target===client.editorView.scrollDOM?'editor-scroll':'scroll'),true)
        new MutationObserver(changes=>{
          for(const change of changes)for(const op of ['addedNodes','removedNodes'])
            for(const node of change[op])
              for(const css of ['.ps-writing','.ps-image-menu','.ps-images','.ps-image-dialog','.ps-images > button','.psx-mermaid'])
                if(node.matches?.(css))push((op==='addedNodes'?'+':'-')+css)
        }).observe(document.body,{childList:true,subtree:true})
      })
      await (await import('../../../tests/chart_edit.mjs')).checkEdit(page,packs[i])
    }
    if(process.env.EXTRA_IMAGES==='1'){
      step='image tool regressions '+i
      await page.goto(currentUrl+base+encodeURI('開發/說明'))
      await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded&&client.editorView?.state.sliceDoc()==='hello')
      await page.locator('.ps-writing').first().waitFor({state:'attached'})
      await (await import('../../../tests/image_edit.mjs')).checkEdit(page,join(root,s.folder))
    }
    assert.equal(toText(untouched),beforeOther)
    await isolated.close()
    console.log('PASS',packs[i], 'real SB OAuth, reject wrong grant, MCP selection dry-run edit and reload, diagram, explicit single attachment')
  }
  if(errors.length)console.log('Browser exceptions:',JSON.stringify(errors))
} catch(e) {
  console.log(JSON.stringify({step,failed:true,type:e.name,errors,frame:e.stack?.split('\n').find(s=>/chart_edit|image_edit|diagram-tools/.test(s))?.trim()}))
  if (step.startsWith("legacy chart edit cases")||step.endsWith('menu 0')||step.endsWith('menu 1')) console.log(e.message.split('\n')[0].slice(0,160))
  if(step.startsWith('one-shot tool ')){
    const code=e.message.match(/\b(invalid|space|offline|identity|unavailable|busy|too_long|Failed to fetch dynamically imported module|Execution context was destroyed)\b/)
    console.log('Single-turn failure:',code?.[1]||'unknown')
  }
  if(stagePage&&!stagePage.isClosed()){
    // Never print private login or token response data. Only emit UI state.
    if(hot&&step.includes('reload'))console.log(e.message.split('\n')[0].slice(0,170))
    if(step.startsWith('widget replaced')) console.log(e.message.slice(0,140))
    if(e.name==='TimeoutError')console.log(String(e.message).split('\n').filter(s=>s.includes('locator(')).slice(0,1).join('').slice(0,150))
    const report=await stagePage.evaluate(()=>{
      const ui=document.getElementById('sb-codex')?.shadowRoot
      const assets=performance.getEntriesByType('resource').filter(e=>e.name.includes('/codex-tools.js'))
      return {toolHTTP:assets.at(-1)?.responseStatus,length:window.client?.editorView?.state.doc.length,controlled:!!navigator.serviceWorker?.controller,
        firstSync:window.client?.fullSyncCompleted,trace:window.fixtureTrace?.slice(-30),saved:document.querySelector('.ps-save-status')?.dataset.state,
        links:window.client?.editorView?.state.sliceDoc()?.split('![[').length-1,
        ui:!!ui,toolbar:!!document.querySelector('.ps-writing'),scripts:!!window.client?.clientSystem?.scriptsLoaded,
        chart:document.querySelector('dialog.ps-flow [role=status]')?.textContent?.slice(0,80),
        notice:ui?.querySelector('#notice')?.innerText?.slice(0,70),dialog:!!ui?.querySelector('#proposal:not([hidden])')}
    }).catch(()=>({}))
    console.log(JSON.stringify(report))
  }
  process.exitCode=1
}finally{
  await browser?.close()
  proxy?.closeAllConnections()
  proxy?.close()
  closeOld?.()
  ctx?.close()
  if(sb&&sb.exitCode==null){const end=once(sb,'exit');sb.kill();await end}
  rmSync(root,{recursive:true,force:true,maxRetries:4})
}
