import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {addAudit,checkAudit} from './audit_ui.mjs'
import {addCards,checkCards} from './cards_ui.mjs'
const roots=new Map()
const source='筆記 #old and #older\n\n`#old`\n'
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  write('TagA.md',source)
  write('TagB.md','Second #old\n')
  addAudit(write,pack,fence,root)
  addCards(write,pack,fence,root)
}
async function checkCurate(p,open,pack){
  const root=roots.get(pack)
  const text=n=>fs.readFileSync(path.join(root,n),'utf8')
  const run=name=>p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: '+name]),name)
  const dialog=p.locator('#jsd-curate[open]')
  const click=action=>dialog.locator('[data-action='+action+']').click()
  const synchronized=async expected=>{
    await p.waitForFunction(async value=>{
      const {data}=await client.clientSystem.localSyscall('space.readFileWithMeta',['TagA.md'])
      return new TextDecoder().decode(data)===value&&(await client.space.readPage('TagA')).text===value
    },expected,{timeout:60000})
  }
  await p.waitForFunction(()=>client.fullSyncCompleted||client.bootConfig.disableServiceWorker,null,{timeout:60000})
  await run('Tags and merge')
  for(const path of ['TagA.md','TagB.md'])await dialog.locator('[data-path="'+path+'"]').check()
  assert.equal(await dialog.locator('[data-path="Test.md"]').count(),0)
  await click('merge')
  await dialog.locator('[data-action=create]').waitFor()
  await click('create')
  await dialog.getByText(/已核對新副本/).waitFor()
  const [copy]=fs.readdirSync(path.join(root,'Merged'))
  assert(text('Merged/'+copy).includes('[[TagB]]')&&text('Merged/'+copy).includes(source))
  await dialog.locator('[name=from]').fill('old')
  await dialog.locator('[name=to]').fill('新名')
  await click('scan')
  await dialog.locator('[data-action=apply]').waitFor()
  assert.equal(await dialog.locator('pre').count(),2)
  await dialog.locator('[data-preview] input').last().uncheck()
  p.once('dialog',d=>d.accept())
  await click('apply')
  await dialog.getByText(/替換完成/).waitFor()
  const changed=source.replace('#old','#新名')
  assert.equal(text('TagA.md'),changed)
  assert.equal(text('TagB.md'),'Second #old\n')
  await synchronized(changed)
  p.once('dialog',d=>d.accept())
  await click('undo')
  await dialog.getByText(/已還原/).waitFor()
  await synchronized(source)
  assert.equal(text('TagA.md'),source)
  // Reopen the preview, then inject a server-side precondition failure.
  await click('scan')
  await dialog.locator('[data-action=apply]').waitFor()
  await p.evaluate(()=>{
    const send=window.fetch
    window.rejectedWrites=0
    window.fetch=(url,opts)=>{
      if(opts?.method==='PUT'&&new URL(url,document.baseURI).pathname.endsWith('/TagA.md')){
        window.rejectedWrites++
        if(!opts.headers['If-Match'])throw Error('missing version')
        window.fetch=send
        return Promise.resolve(new Response(null,{status:412}))
      }
      return send(url,opts)
    }
  })
  p.once('dialog',d=>d.accept())
  await click('apply')
  await dialog.getByText(/未確認完成/).waitFor()
  assert.equal(await p.evaluate(()=>window.rejectedWrites),1)
  assert.equal(text('TagA.md'),source)
  assert.equal(text('TagB.md'),'Second #old\n')
  await dialog.getByText('關閉',{exact:true}).click()
  console.log(pack,'tags native parsing, selective rename, rollback, merged disk copy and stale precondition PASS')
}
export async function checkHub(p,open,pack){
  const root=roots.get(pack),failures=[]
  for(const check of [()=>checkCurate(p,open,pack),()=>checkAudit(p,pack,root),()=>checkCards(p,pack,root)]){
    try{await check()}catch(e){
      failures.push(e)
      console.error(e.message.slice(0,250))
      await p.evaluate(()=>document.querySelector('dialog.jsd[open]')?.close())
      if(!await p.evaluate(()=>client.currentName()==='Test'))await open('Test')
    }
  }
  if(failures.length)throw new AggregateError(failures,'knowledge regression')
}
