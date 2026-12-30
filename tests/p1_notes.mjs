// Run from the repository root with SB_BIN and CHROMIUM pointing to local executables.
// All writes are to disposable spaces. The loopback gate also drops existing SW connections.
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromium} from 'playwright'
import {installHomeProbe,readHomeProbe} from './home_probe.mjs'
import {checkBlocks} from './block_drag.mjs'

const minimal=process.env.HUB_TEST==='minimal'
const continuity=process.env.HUB_TEST==='continuity'
const planner=process.env.HUB_TEST==='planner'
const knowledge=process.env.HUB_TEST==='knowledge'
const assistant=process.env.HUB_TEST==='assistant'
const flow=process.env.HUB_TEST==='performance'
const workbench=process.env.HUB_TEST==='workbench'
const navigation=process.env.HUB_TEST==='navigation'
const hub=navigation?await import('./note_navigation.mjs'):
  workbench?await import('./workbench.mjs'):
  flow?await import('./performance_flow.mjs'):
  assistant?await import('./assistant.mjs'):
  knowledge?await import('./knowledge.mjs'):
  planner?await import('./productivity.mjs'):
  continuity?await import('./continuity_ui.mjs'):
  process.env.HUB_TEST==='relations'?await import('./database_relations.mjs'):
  process.env.HUB_TEST==='documents'?await import('./documents.mjs'):
  process.env.HUB_TEST==='safety'?await import('./safety.mjs'):
  process.env.HUB_TEST==='intake'?await import('./intake.mjs'):
  minimal?await import('./minimal_ui.mjs'):
  process.env.HUB_TEST==='heading'?await import('./dashboard_heading.mjs'):process.env.HUB_TEST==='4'?await import('./gestures.mjs'):process.env.HUB_TEST==='3'?await import('./phase3.mjs'):process.env.HUB_TEST==='2'?await import('./study_desk.mjs'):process.env.HUB_TEST==='1'?await import('./workspace_hub.mjs'):null
const host='127.0.0.1'
async function freePort(){
  const listener=net.createServer()
  await new Promise((resolve,reject)=>listener.once('error',reject).listen(0,host,resolve))
  const {port}=listener.address()
  await new Promise(resolve=>listener.close(resolve))
  return port
}
const port=Number(process.env.TEST_PORT||(navigation||workbench||minimal||continuity||planner||knowledge||assistant||flow||process.env.HUB_TEST==='safety'?await freePort():19739))
const rounds=Number(process.env.P1_RECONNECTS||0)
assert(Number.isSafeInteger(rounds)&&rounds>=0,'expected a nonnegative repeat count')
const exe=process.env.SB_BIN||'silverbullet', password=randomUUID()
const dir=fs.mkdtempSync(path.join(tmpdir(),'sb-p1-'))
const sockets=new Set()
let connected=true, browser, server
const gate=net.createServer(front=>{
  if(!connected)return front.destroy()
  const back=net.connect(port,host)
  for(const [a,b] of [[front,back],[back,front]]){
    sockets.add(a)
    a.on('error',()=>a.destroy())
    a.on('close',()=>{sockets.delete(a);b.destroy()})
  }
  front.pipe(back).pipe(front)
})
const packs=['KnowledgeBase','CorgiSpace']
const file=path.join(dir,'spaces.json')
const fence=String.fromCharCode(96).repeat(3)
function prepare(){
  execFileSync(exe,['setup',dir,'--admin','lab:'+password,'--space','one','--at','/jonas-notes/'],{stdio:'ignore'})
  const spaces=JSON.parse(fs.readFileSync(file))
  const [first]=Object.values(spaces), key=randomUUID()
  spaces[key]={...first,folder:'spaces/'+key,name:'two',binding:{prefix:'/clay-notes'}}
  for(const [i,space] of Object.values(spaces).entries()){
    const pack=packs[i], base='Library/Jonas/', root=path.join(dir,space.folder)
    const manifest=pack+'.md'
    const front=fs.readFileSync(base+manifest,'utf8').split('---')[1]
    const files=[manifest,...[...front.matchAll(/^- (\S+)$/gm)].map(m=>m[1])]
    assert(files.includes('save-status.js'))
    for(const name of files){
      assert(!name.includes('..')&&!name.startsWith('/'))
      fs.cpSync(base+name,path.join(root,base,name))
    }
    const write=(p,s)=>fs.writeFileSync(path.join(root,p),s)
    write('Library/Config.md',fence+'space-lua\n-- boot: true\nconfig.set("theme","Library/Jonas/'+pack+'/'+(i?'Dark':'Light')+'")\n'+fence+'\n')
    // A harmless optional Studio module makes toolbar tools available.
    write('Library/Jonas/codex-studio.js','export function openStudio(){}')
    write('index.md','<!-- '+(i?'corgispace':'pixelspace')+'-home -->\n')
    if(hub){
      space.revisions=i?'disabled':'managed'
      fs.mkdirSync(path.join(root,'Databases/Example'),{recursive:true})
      hub.addHubFixtures(write,pack,fence,root)
    }
    write('Test.md','Sample '+i+'\n'+(continuity?'Scroll with the cursor at the top.\n\n'.repeat(360):''))
    write('Other.md','Temporary\n')
    write('Long.md','## Heading\n\nA paragraph with **bold**.\n\n- item\n\n'.repeat(2200))
    fs.mkdirSync(path.join(root,'附件'))
    write('附件/image-abcdef.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
  }
  fs.writeFileSync(file,JSON.stringify(spaces))
  return Object.values(spaces)
}

async function exercise(ctx,url,space,pack){
  const p=await ctx.newPage(), errors=[]
  p.on('pageerror',e=>errors.push(e.message.slice(0,180)))
  p.setDefaultTimeout(15000)
  // Share dialogs require a recognized route. Keep all requests on the
  // loopback fixture and emulate only queries for empty subscription lists.
  await p.addInitScript(()=>{
    const original=window.fetch.bind(window)
    window.fetch=(input,options)=>{
      if(typeof input==='string'&&input.startsWith('/public/share/')){
        if(input==='/public/share/health')return Promise.resolve(Response.json({service:'note-share',version:1,sync:false}))
        if(!['/public/share/list','/public/share/active'].includes(input)){
          window.unexpectedShareAction=true
          return Promise.reject(new Error('unexpected share action'))
        }
        return Promise.resolve(Response.json({links:[]}))
      }
      return original(input,options)
    }
  })
  await installHomeProbe(p)
  const response=await p.request.post(url+'/.dashboard/api/login',{data:{username:'lab',password}})
  assert(response.ok())
  await p.goto(url+space.binding.prefix.replace(/\/$/,'')+'/')
  const probe=await readHomeProbe(p)
  assert(probe.pass)
  await p.waitForFunction(()=>window.client?.fullIndexCompleted,null,{timeout:60000})
  assert.equal(await p.locator('.sb-page-slot-page-top .jfi').count(),1)
  assert.equal(await p.evaluate(()=>client.editorView.scrollDOM.scrollTop),0)
  const badge=p.locator('.ps-save-status')
  const open=async name=>{
    const old=await p.evaluateHandle(()=>document.querySelector('.ps-save-status'))
    await p.evaluate(name=>client.clientSystem.localSyscall('editor.open',[name]),name)
    await p.waitForFunction(([n,previous])=>client.currentName()===n&&!previous?.isConnected&&
      document.querySelector('.ps-save-status'),[name,old])
    await old.dispose()
  }
  if(!minimal&&process.env.HUB_TEST!=="heading")await open('Test')
  const disk=path.join(dir,space.folder,'Test.md')
  const write=async text=>{
    await p.evaluate(()=>{const v=client.editorView;v.dispatch({selection:{anchor:0}});v.focus()})
    await p.keyboard.insertText(text)
    await p.waitForFunction(t=>client.contentManager.lastKnownDiskText?.includes(t)&&!client.ui.viewState.unsavedChanges,text)
  }
  const persisted=async text=>{
    const start=Date.now()
    while(!fs.readFileSync(disk,'utf8').includes(text)){
      assert(Date.now()-start<60000,'timed out waiting for a disposable disk write')
      await sleep(150)
    }
  }
  async function offlineEdit(marker){
    connected=false
    for(const s of sockets)s.destroy()
    await ctx.setOffline(true)
    await write(marker)
    await p.locator('.ps-save-status[data-state="offline"]').waitFor()
    assert(!fs.readFileSync(disk,'utf8').includes(marker))
    const start=Date.now()
    connected=true
    await ctx.setOffline(false)
    await persisted(marker)
    return Date.now()-start
  }
  if(hub){
    const setOffline=async offline=>{
      connected=!offline
      if(offline)for(const s of sockets)s.destroy()
      await ctx.setOffline(offline)
    }
    async function secondDevice(run){
      const device=await browser.newContext({viewport:{width:390,height:844}})
      try{
        const page=await device.newPage()
        page.on('pageerror',e=>errors.push(e.message.slice(0,180)))
        const login=await page.request.post(url+'/.dashboard/api/login',{data:{username:'lab',password}})
        assert(login.ok())
        await page.goto(url+space.binding.prefix.replace(/\/$/,'')+'/Other')
        await page.waitForFunction(()=>window.client?.fullIndexCompleted&&client.currentName()==='Other'&&
          document.querySelector('.ps-save-status'),null,{timeout:60000})
        await run(page)
      }finally{await device.close()}
    }
    await hub.checkHub(p,open,pack,{write,persisted,offlineEdit,setOffline,secondDevice})
    assert.deepEqual(errors,[])
    return
  }
  // In repeat mode go offline immediately after the toolbar appears, before
  // any optional imports. A previous round's marker cannot satisfy the next.
  if(rounds){
    for(let cycle=1;cycle<=rounds;cycle++){
      const marker='round-'+cycle+'-end'
      const time=await offlineEdit(marker)
      await open('Other')
      await open('Test')
      assert(await p.evaluate(m=>client.editorView.state.doc.toString().includes(m),marker))
      await p.reload()
      await p.waitForFunction(m=>window.client?.systemReady&&client.fullIndexCompleted&&
        client.currentName()==='Test'&&client.editorView.state.doc.toString().includes(m)&&
        document.querySelector('.ps-save-status'),marker)
      assert.deepEqual(errors,[])
      console.log(pack,cycle,'PASS',time)
    }
    return
  }
  for(const large of [false,true]){
    // About 130% of the normal 13px toolbar type. Also enlarge menu items.
    const style=large?await p.addStyleTag({content:'.ps-write-row :is(button,select),.ps-write-menu button{font-size:17px!important}'}):null
    for(const width of [320,360,375,390,768,1366]){
      await p.setViewportSize({width,height:810})
      await p.waitForFunction(()=>document.querySelector('.ps-write-more > button').getBoundingClientRect().right<=innerWidth)
      const row=p.locator('.ps-writing > .ps-write-row')
      assert.equal(await row.evaluate(el=>el.scrollWidth-el.clientWidth),0)
      console.log(pack,'width',width,large?'large':'normal')
      for(const name of ['ai','insert','more']){
        const button=row.locator('.ps-write-'+name+' > button')
        const rect=await button.boundingBox()
        assert(rect&&rect.x>=0&&rect.x+rect.width<=width)
        await button.click()
        const panel=p.locator('.ps-write-menu:popover-open')
        await panel.locator('button').first().waitFor()
        if(name==='more'){
          assert.equal(await panel.locator('button[title="匯出 PDF 或 HTML"]').count(),1)
          assert.equal(await panel.locator('button[title="限時分享"]').count(),1)
          for(const label of ['粗體','斜體','插入連結','刪除線','螢光標記','行內程式碼']){
            await panel.locator('button[title="'+label+'"]').waitFor()
          }
        }
        if(name==='more'&&width<=390){
          for(const [title,selector] of [['限時分享','dialog.ps-share'],['匯出 PDF 或 HTML','dialog.ps-export:not(.ps-share)']]){
            if(!await panel.isVisible())await button.click()
            const entry=panel.locator('button[title="'+title+'"]')
            await entry.click()
            const dialog=p.locator(selector)
            await dialog.waitFor()
            if(title==='限時分享')await dialog.getByText('尚無分享',{exact:true}).waitFor()
            else await dialog.locator('select[name="format"]').waitFor()
            if(title==='限時分享' && width===375)await p.keyboard.press('Escape')
            else await dialog.getByRole('button',{name:'關閉',exact:true}).click()
            await dialog.waitFor({state:'hidden'})
          }
          assert(!await p.evaluate(()=>window.unexpectedShareAction))
        }else await p.keyboard.press('Escape')
        await panel.waitFor({state:'hidden'})
      }
    }
    if(style)await style.evaluate(node=>node.remove())
  }
  console.log(pack,'home and six toolbar widths PASS',probe.first)
  await write('online-test')
  await persisted('online-test')
  await p.locator('.ps-save-status[data-state="synced"]').waitFor()
  await offlineEdit('offline-test')
  await p.waitForFunction(()=>['local','synced'].includes(document.querySelector('.ps-save-status')?.dataset.state),null,{timeout:45000})
  console.log(pack,'connected, disconnected, disk read-back PASS',await badge.getAttribute('data-state'))
  await open('Long')
  await p.locator('.ps-block-grip').first().waitFor()
  await p.evaluate(()=>{
    const v=client.editorView
    v.dispatch({selection:{anchor:4}});v.focus()
  })
  await p.keyboard.type('a'.repeat(100))
  await p.keyboard.insertText('中文測試')
  await p.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  await p.locator('.ps-block-grip').first().waitFor()
  assert(await p.evaluate(()=>client.editorView.state.doc.sliceString(4,108)==='a'.repeat(100)+'中文測試'))
  await open('Other')
  await checkBlocks(p,pack)
  await open('Test')
  assert(await p.evaluate(()=>client.editorView.state.doc.toString().includes('offline-test')))
  assert.equal(await badge.count(),1)
  assert.deepEqual(errors,[])
  console.log(pack,'long typing, drag, undo and return PASS')
}

try{
  const spaces=prepare()
  await new Promise((resolve,reject)=>gate.once('error',reject).listen(0,host,resolve))
  const url='http://'+host+':'+gate.address().port
  server=spawn(exe,['-L',host,'-p',String(port),dir],{env:{...process.env,SB_UPDATE_CHECK:'0'},stdio:'ignore'})
  for(let n=0;;n++){
    assert(n<100&&server.exitCode===null,'fixture failed to start')
    try{await fetch('http://'+host+':'+port,{redirect:'manual',signal:AbortSignal.timeout(1200)});break}
    catch{await sleep(100)}
  }
  browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:[
    '--disable-gpu','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  for(const [i,space] of spaces.entries()){
    const ctx=await browser.newContext({viewport:{width:1366,height:850}})
    try{await exercise(ctx,url,space,packs[i])}finally{connected=true;await ctx.close()}
  }
}finally{
  gate.close()
  for(const s of sockets)s.destroy()
  await browser?.close()
  if(server?.exitCode===null&&server.signalCode===null){
    const exited=new Promise(done=>server.once('exit',done))
    server.kill()
    await exited
  }
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:4})
}
