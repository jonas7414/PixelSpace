import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
const source=fs.readFileSync('Library/Jonas/database-studio.js','utf8')+'\nexport {projectSchema,serialize,encode,blank}'
const db=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
const roots=new Map()
const tiny='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  const schema=db.projectSchema('Example',false)
  write('Databases/Example/Database.md',db.encode(schema))
  write('Databases/Example/R-abc.md',db.serialize(schema,{...db.blank(schema),db_status:schema.fields[1].options[0],db_title:pack+'Project',db_date:'2001-01-01'},''))
  fs.mkdirSync(path.join(root,'Library/DashboardData'))
  write('Library/DashboardData/tasks.json',JSON.stringify({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[
    {label:pack+'Pending',done:false,due:'2001-01-01'},{label:'HideDone',done:true,due:'2001-01-01'}]}]}))
  write('Checklist.md','- [ ] '+pack+'Markdown\n- [x] HiddenCompleted\n')
}
export async function checkHub(p,open,pack){
  const root=roots.get(pack),other=pack==='KnowledgeBase'?'CorgiSpace':'KnowledgeBase'
  const command=async name=>p.evaluate(name=>{
    window.commandOutcome='running'
    client.clientSystem.localSyscall('system.invokeCommand',['Workspace: '+name])
      .then(()=>window.commandOutcome='complete',()=>window.commandOutcome='failed')
  },name)
  const disk=async(count)=>{
    const until=Date.now()+60000
    for(;;){
      const folder=path.join(root,'Inbox')
      const matches=fs.existsSync(folder)?fs.readdirSync(folder,{recursive:true}).filter(n=>n.endsWith('.md')):[]
      if(matches.length===count)return matches.map(n=>fs.readFileSync(path.join(folder,n),'utf8')).join('\n')
      assert(Date.now()<until,'unexpected inbox size '+matches.length)
      await sleep(100)
    }
  }
  // Exercise the actual bookmarklet on a disposable, intercepted page.
  const web=await p.context().newPage()
  let payload
  try{
    await web.route('https://example.org/**',route=>route.fulfill({contentType:'text/html',body:'<title>Headline</title><p>'+pack+'Selection</p>'}))
    await web.goto('https://example.org/item?omit=secret#hidden')
    await web.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>window.out=value}})
      window.confirm=()=>true
      window.alert=()=>{}
      getSelection().selectAllChildren(document.querySelector('p'))
    })
    await web.addScriptTag({content:fs.readFileSync('scripts/clip-selection.js','utf8')})
    await web.waitForFunction(()=>!!window.out)
    payload=await web.evaluate(()=>window.out)
    assert.equal(payload,['PixelSpace Clip v1','https://example.org/item','Headline',pack+'Selection'].join('\n'))
  }finally{await web.close()}
  const before=fs.readFileSync(path.join(root,'Library/DashboardData/tasks.json'))
  await command('Today')
  const today=p.locator('dialog.jtd')
  for(const [source,entry] of Object.entries({home:'Pending',project:'Project',markdown:'Markdown'}))
    await today.locator('[data-source='+source+']').filter({hasText:pack+entry}).first().waitFor()
  assert.doesNotMatch(await today.innerText(),new RegExp(other+'|HideDone|HiddenCompleted'))
  assert.deepEqual(before,fs.readFileSync(path.join(root,'Library/DashboardData/tasks.json')))
  await today.locator('[data-period=late] [data-source=project]').getByText(pack+'Project',{exact:true}).waitFor()
  await today.locator('[data-refresh]').click()
  await p.locator('dialog.jtd[aria-busy=false]').waitFor()
  const previous=await p.evaluateHandle(()=>document.querySelector('.ps-save-status'))
  await today.locator('[data-period=none] [data-source=markdown] button').first().click()
  await p.waitForFunction(old=>client.currentName()==='Checklist'&&!old.isConnected&&
    document.querySelector('.ps-save-status')&&client.editorView.state.doc.toString().includes('Markdown'),previous)
  await previous.dispose()
  await open('Test')
  await command('Today')
  await p.locator('dialog.jtd[aria-busy=false]').waitFor()
  await p.keyboard.press('Escape')
  await today.waitFor({state:'hidden'})
  console.log(pack,'three separate read-only task sources PASS')
  const modal=p.locator('dialog#jwk-inbox')
  const click=a=>modal.locator('[data-action='+a+']').click()
  await p.setViewportSize({width:375,height:736})
  await command('Quick inbox')
  await modal.waitFor()
  assert(await modal.evaluate(d=>d.getBoundingClientRect().width<=innerWidth))
  await p.evaluate(payload=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>payload}}),payload)
  await click('paste')
  await p.waitForFunction(()=>document.querySelector('#jwk-inbox [name=text]').value.includes('Selection'))
  await click('preview')
  assert.equal(await disk(0),'')
  await click('save')
  await modal.waitFor({state:'hidden'})
  const one=await disk(1)
  assert(one.includes(pack+'Selection')&&one.includes('https://example.org/item')&&!one.includes('omit=secret')&&!one.includes('#hidden'))
  await command('Quick inbox')
  await click('paste')
  await click('preview')
  await click('save')
  await modal.waitFor({state:'hidden'})
  assert.equal(await disk(1),one)
  console.log(pack,'mobile clip, preview, clean source, disk and retry PASS')
  await p.setViewportSize({width:1366,height:850})
  await p.evaluate(async()=>{
    const registry=client.clientSystem.serviceRegistry
    const draft={id:crypto.randomUUID(),receivedAt:Date.now(),text:'Cancelled',title:'',url:'',files:[]}
    const action=(await registry.discover('capture',draft)).find(x=>/快速收件匣|Quick inbox/i.test(x.name))
    if(!action)throw Error('missing capture service')
    window.cancelOutcome='running'
    registry.invoke(action,draft).then(()=>window.cancelOutcome='completed',()=>window.cancelOutcome='failed')
  })
  await click('cancel')
  await p.waitForFunction(()=>window.cancelOutcome==='failed')
  assert.equal(await disk(1),one)
  console.log(pack,'cancelled capture signals failure to Core and creates no note PASS')
  await p.evaluate(async ({pack,tiny})=>{
    const registry=client.clientSystem.serviceRegistry
    const incoming={id:crypto.randomUUID(),receivedAt:Date.now(),title:'Imported',text:'Native '+pack,url:'',
      files:[{type:'image/png',name:'pixel.png',handle:'file1',size:atob(tiny).length}]}
    const action=(await registry.discover('capture',incoming)).find(x=>/快速收件匣|Quick inbox/i.test(x.name))
    if(!action)throw Error('no Inbox capture service')
    const old=client.clientSystem.captureContext
    client.clientSystem.captureContext={readFile:async handle=>{
      if(handle!=='file1')throw Error('wrong staged handle')
      return new Blob([Uint8Array.from(atob(tiny),c=>c.charCodeAt(0))],{type:'image/png'})
    }}
    window.captureOutcome='running'
    registry.invoke(action,incoming).then(()=>window.captureOutcome='completed',()=>window.captureOutcome='failed')
      .finally(()=>client.clientSystem.captureContext=old)
  },{pack,tiny})
  await modal.waitFor()
  await click('preview')
  assert.equal(await disk(1),one)
  await click('save')
  await modal.waitFor({state:'hidden'})
  await p.waitForFunction(()=>window.captureOutcome==='completed')
  const notes=await disk(2)
  assert(notes.includes('Native '+pack)&&!notes.includes(other))
  const folder=path.join(root,'Inbox')
  const png=fs.readdirSync(folder,{recursive:true}).find(n=>n.endsWith('.png'))
  assert(png&&notes.includes(path.basename(png)))
  assert.equal(fs.readFileSync(path.join(folder,png)).toString('base64'),tiny)
  console.log(pack,'native capture registration, staged image, notes and byte readback PASS')
}
