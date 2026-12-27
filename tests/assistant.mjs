import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {installCodexFixture} from './codex_fixture.mjs'
import {addInsights,checkInsights} from './insights_ui.mjs'
import {addDocuments,checkDocuments} from './documents_ai_ui.mjs'
const roots=new Map()
const first='# Header\n\nFirst sentence.\n\n[[Other]]\n',second='Second sentence.\n'
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  addDocuments(write,pack,fence,root)
  addInsights(write,pack,fence,root)
  write('BatchA.md',first)
  write('BatchB.md',second)
  write('BatchC.md','API_KEY=synthetic\n')
}
export async function checkHub(p,open,pack){
  const root=roots.get(pack)
  const text=name=>fs.readFileSync(path.join(root,name+'.md'),'utf8')
  const unexpected=[]
  await p.route('**/.codex-studio',route=>{unexpected.push(1);return route.abort()})
  await installCodexFixture(p)
  await p.waitForFunction(()=>client.fullSyncCompleted||client.bootConfig.disableServiceWorker,null,{timeout:60000})
  const synchronized=value=>p.waitForFunction(async s=>{
    const {data}=await client.clientSystem.localSyscall('space.readFileWithMeta',['BatchA.md'])
    return new TextDecoder().decode(data)===s&&(await client.space.readPage('BatchA')).text===s
  },value,{timeout:60000})
  const panel=p.locator('#jsd-batch[open]')
  const click=action=>panel.locator('[data-action='+action+']').click()
  const choose=name=>panel.locator('[data-path="'+name+'.md"]')
  await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: AI batch']))
  await p.evaluate(()=>{
    window.sent=[]
    window.codexReply=({input})=>{
      window.sent.push(input)
      return {response:input.replace('sentence','revision')}
    }
  })
  await choose('BatchC').check()
  await click('preview')
  await panel.getByText(/無法完成/).waitFor()
  await choose('BatchC').uncheck()
  for(const name of ['BatchA','BatchB'])await choose(name).check()
  await click('preview')
  await panel.locator('[data-action=send]').waitFor()
  assert.equal(await panel.locator('pre').count(),2)
  assert.deepEqual(await p.evaluate(()=>window.sent),[])
  await click('send')
  const item=name=>panel.locator('[data-note="'+name+'.md"]')
  await item('BatchB').waitFor()
  assert.deepEqual(await p.evaluate(()=>window.sent),['First sentence.','Second sentence.'])
  assert.equal(text('BatchA'),first)
  await item('BatchB').locator('[data-action=skip]').click()
  p.once('dialog',d=>d.dismiss())
  await item('BatchA').locator('[data-action=apply]').click()
  assert.equal(text('BatchA'),first)
  p.once('dialog',d=>d.accept())
  await item('BatchA').locator('[data-action=apply]').click()
  await panel.getByText(/已寫入並核對/).waitFor()
  const expected=first.replace('sentence','revision')
  assert.equal(text('BatchA'),expected)
  assert.equal(text('BatchB'),second)
  await synchronized(expected)
  p.once('dialog',d=>d.accept())
  await click('undo')
  await panel.getByText(/已復原/).waitFor()
  assert.equal(text('BatchA'),first)
  await synchronized(first)
  // A rejected conditional write must not populate undo or apply another proposal.
  await click('preview')
  await click('send')
  await item('BatchB').waitFor()
  await p.evaluate(()=>{
    const send=window.fetch
    window.rejected=[]
    window.fetch=(url,opts)=>{
      if(opts?.method==='PUT'&&new URL(url,document.baseURI).pathname.endsWith('/BatchA.md')){
        window.rejected.push(!!opts.headers['If-Match'])
        window.fetch=send
        return Promise.resolve(new Response(null,{status:412}))
      }
      return send(url,opts)
    }
  })
  p.once('dialog',d=>d.accept())
  await item('BatchA').locator('[data-action=apply]').click()
  await panel.getByText(/無法完成/).waitFor()
  assert.deepEqual(await p.evaluate(()=>window.rejected),[true])
  assert(await panel.locator('[data-action=undo]').isDisabled())
  assert.equal(await panel.locator('[data-action=apply]').count(),0)
  assert.equal(text('BatchA'),first)
  assert.equal(text('BatchB'),second)
  await p.evaluate(()=>{
    window.codexReply=({input})=>new Promise(resolve=>{
      window.sent.push(input)
      window.releaseAI=()=>resolve({response:'Discarded.'})
    })
  })
  await click('preview')
  await click('send')
  await p.waitForFunction(()=>window.releaseAI)
  await panel.getByText('取消剩餘請求').click()
  await p.evaluate(()=>window.releaseAI())
  await panel.getByText(/已取消/).waitFor()
  assert.equal(await panel.locator('[data-action=apply]').count(),0)
  assert.equal(await p.evaluate(()=>window.sent.length),5)
  await panel.getByText('關閉',{exact:true}).click()
  assert.equal(text('BatchA'),first)
  assert.equal(text('BatchB'),second)
  console.log(pack,'AI batch preview, sensitive rejection, skipped and dismissed notes, approval, cancellation, conflict and undo PASS')
  await checkInsights(p,open,pack,root)
  await checkDocuments(p,open,pack,root)
  assert.deepEqual(unexpected,[])
}
