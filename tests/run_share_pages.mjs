// From the repository root. Only a newly created temporary SilverBullet instance is used.
import {chromium} from 'playwright'
import {execFileSync,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {proxy,checkGuardedLink} from './share.mjs'
import {checkBundle,checkPages} from './share_pages.mjs'

const exe=process.env.SB_BIN||'silverbullet'
const port=Number(process.env.TEST_PORT||19832)
const origin='http://127.0.0.1:'+port
const dir=fs.mkdtempSync(join(tmpdir(),'sb-bundle-'))
const username='lab',password=randomUUID()
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
let tunnel,server,share
try{
  execFileSync(exe,['setup',dir,'--admin',username+':'+password,'--space','lab','--at','/jonas-notes/'],{stdio:'ignore'})
  const settings=join(dir,'spaces.json')
  const spaces=JSON.parse(fs.readFileSync(settings)),first=Object.values(spaces)[0],id=randomUUID()
  spaces[id]={...first,name:'clay',folder:'spaces/'+id,binding:{prefix:'/clay-notes'},indexPage:'Home'}
  fs.writeFileSync(settings,JSON.stringify(spaces))
  const fixtures=[]
  for(const space of Object.values(spaces)){
    const pack=space===first?'KnowledgeBase':'CorgiSpace'
    const root=join(dir,space.folder)
    const width=space===first?40:50
    const page=await browser.newPage({viewport:{width:1280,height:900},serviceWorkers:process.env.BLOCK_SW?'block':'allow'})
    const image=async color=>Buffer.from(await page.evaluate(([width,color])=>{
      const c=document.createElement('canvas')
      c.width=width;c.height=20
      const ctx=c.getContext('2d')
      ctx.fillStyle=color;ctx.fillRect(0,0,width,20)
      return c.toDataURL().split(',')[1]
    },[width,color]),'base64')
    const fixture={width,image:await image('red'),replacement:await image('blue'),
      write:(name,data)=>fs.writeFileSync(join(root,name),data),
      move:(a,b)=>fs.renameSync(join(root,a),join(root,b))}
    fixtures.push({pack,page,fixture,prefix:space.binding.prefix})
    fs.mkdirSync(join(root,'Sample/Child'),{recursive:true})
    const manifest='Library/Jonas/'+pack+'.md'
    const entries=fs.readFileSync(manifest,'utf8').split('---')[1]
    for(const name of [manifest,...[...entries.matchAll(/^- (\S+)$/gm)].map(m=>'Library/Jonas/'+m[1])]){
      assert(!name.includes('..'))
      fs.cpSync(name,join(root,name))
    }
    fixture.write('Library/Config.md','```space-lua\n-- boot: true\nconfig.set("theme","Library/Jonas/'+pack+'/Light")\n```\n')
    fixture.write('Sample/asset.png',fixture.image)
    for(const [name,text] of Object.entries({
      [space.indexPage]:space===first?'<!-- pixelspace-home -->':'<!-- corgispace-home -->',Sample:'Sample', 'Sample/Child':'Child body '+pack,
      'Sample/Child/Deep':'EXCLUDED',Linked:'---\nprivate: PRIVATE\n---\nLinked body [[Skip]]',
      Guarded:'Public',Other:'EXCLUDED',Skip:'EXCLUDED','Sample/Unsafe':'Dynamic ${1+1}',Sample2:'EXCLUDED',
      Config:'EXCLUDED',CONFIG:'EXCLUDED','Sample/Config':'EXCLUDED','Sample/Child/cOnFiG':'EXCLUDED'
    }))fixture.write(name+'.md',text)
  }
  tunnel=proxy(port,port+1,port+2)
  server=spawn(exe,['-L','127.0.0.1','-p',String(port+1),dir],{env:{...process.env,SB_UPDATE_CHECK:'0'},stdio:'ignore'})
  share=spawn('python3',['-B','share/server.py','--origin',origin,'--db',join(dir,'test.sqlite'),'--port',String(port+2),'--sb',String(port+1)])
  await Promise.all([origin+'/jonas-notes/',origin+'/public/share/health'].map(async url=>{
    for(let i=0;i<100;i++){
      if((await fetch(url).catch(()=>null))?.ok)return
      await new Promise(resolve=>setTimeout(resolve,100))
    }
    throw Error('Startup failed')
  }))
  for(const {pack,page,fixture,prefix} of fixtures){
    try{
      assert.equal(server.exitCode,null)
      assert.equal(share.exitCode,null)
      page.setDefaultTimeout(15000)
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
      assert.ok((await page.request.post(origin+'/.dashboard/api/login',{data:{username,password}})).ok())
      await page.goto(origin+prefix+'/')
      await page.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted&&client.clientSystem.scriptsLoaded)
      await page.locator('.jfi').first().waitFor()
      const open=async()=>{
        await page.evaluate(()=>client.clientSystem.localSyscall('editor.open',['Sample']))
        await page.locator('.ps-save-status').waitFor()
      }
      await open()
      await checkGuardedLink(page,browser,pack,fixture)
      if(process.env.ONLY_LIVE)continue
      await open()
      await checkPages(page,browser,pack)
      await open()
      console.log(pack,'service worker controlled',await page.evaluate(()=>!!navigator.serviceWorker.controller))
      await checkBundle(page,browser,pack,fixture)
    }catch(e){
      console.error(pack,'FAIL',e.stack?.slice(0,600),await page.locator('dialog.ps-share [role=status]').allTextContents())
      process.exitCode=1
    }finally{await page.close()}
  }
}finally{
  tunnel?.close()
  await browser.close()
  await Promise.all([share,server].map(async child=>{
    if(!child?.pid||child.exitCode!==null||child.signalCode!==null)return
    const stopped=once(child,'exit')
    child.kill()
    await stopped
  }))
  fs.rmSync(dir,{recursive:true,force:true})
}
