import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export function addCards(write,pack,fence,root){
  const old=new Date(Date.now()-21*86400000)
  for(const name of ['MemoryOld.md','MemoryRecent.md']){
    write(name,'Older note '+pack+' '+name+'\n')
    fs.utimesSync(path.join(root,name),old,old)
  }
}
export async function checkCards(p,pack,root){
  const viewport=p.viewportSize(),test=path.join(root,'Test.md')
  const original=fs.readFileSync(test,'utf8')
  assert.equal(original.slice(0,6),'Sample')
  const key=(pack==='KnowledgeBase'?'PixelSpace':pack)+'.studio.v1.reading'
  const history=await p.evaluate(k=>client.clientSystem.localSyscall('clientStore.get',[k]),key)
  const question='Review this passage '+pack
  const panel=p.locator('#jsd-cards[open]')
  const action=name=>panel.locator('[data-action="'+name+'"]').click()
  const cards=()=>p.evaluate(()=>client.ds.get(['ps.review.v1',new URL(document.baseURI).pathname,client.bootConfig.shareOwnerId]))
  const open=async()=>{
    await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: Review cards']))
    await panel.locator('h3').first().waitFor()
  }
  const close=async()=>{
    await action('close')
    await panel.waitFor({state:'detached'})
  }
  await p.evaluate(k=>client.clientSystem.localSyscall('clientStore.set',[k,[{name:'MemoryRecent',y:0}]]),key)
  await p.evaluate(()=>{
    const view=client.editorView
    view.dispatch({selection:{anchor:0,head:6},scrollIntoView:true})
    view.focus()
  })
  await open()
  await panel.locator('[data-path="MemoryOld.md"]').waitFor()
  assert.equal(await panel.locator('[data-path="MemoryRecent.md"]').count(),0)
  await panel.locator('[name=question]').fill(question)
  await action('create')
  await panel.getByText(question,{exact:true}).waitFor()
  const stored=await cards()
  assert.equal(stored.length,1)
  assert.equal(stored[0].question,question)
  assert(!JSON.stringify(stored).includes('Sample'))
  await close()
  await p.setViewportSize({width:390,height:844})
  await p.reload()
  await p.waitForFunction(()=>window.client?.fullIndexCompleted&&client.pageListSource==='index'&&
    client.currentPath()==='Test.md'&&document.querySelector('.ps-save-status'),null,{timeout:60000})
  await open()
  await panel.getByText(question,{exact:true}).waitFor()
  assert.equal(await panel.locator('[data-answer]').count(),0)
  // A mismatched origin revision must not reveal the cached text.
  await p.evaluate(()=>{
    const old=window.fetch
    window.fetch=(url,opts)=>{
      if(typeof url==='string'&&url.endsWith('/.fs/Test.md')&&opts?.headers?.['X-Get-Meta']){
        window.fetch=old
        return Promise.resolve(new Response(null,{headers:{'X-Permission':'rw',ETag:'"different"'}}))
      }
      return old.call(window,url,opts)
    }
  })
  await action('flip')
  await panel.locator('[role=status]').filter({hasText:'無法核對來源'}).waitFor()
  assert.equal(await panel.locator('[data-answer]').count(),0)
  await action('flip')
  await panel.locator('[data-answer]').filter({hasText:'Sample'}).waitFor()
  assert(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await action('good')
  await panel.locator('[role=status]').filter({hasText:'下次複習'}).waitFor()
  const graded=await cards()
  assert.equal(graded[0].step,1)
  assert(graded[0].due>stored[0].due)
  assert((await panel.locator('[role=status]').innerText()).includes(graded[0].due))
  await action('source')
  await panel.waitFor({state:'detached'})
  assert.deepEqual(await p.evaluate(()=>{const {from,to}=client.editorView.state.selection.main;return [from,to]}),[0,6])
  await open()
  p.once('dialog',d=>d.accept())
  await action('remove')
  await panel.locator('[role=status]').filter({hasText:'已移除卡片'}).waitFor()
  assert.deepEqual(await cards(),[])
  await close()
  // Real tabs in the same context share both IndexedDB and Web Locks.
  const q=await p.context().newPage()
  try{
    await q.goto(p.url())
    await q.waitForFunction(()=>window.client?.fullIndexCompleted&&client.pageListSource==='index'&&
      client.currentPath()==='Test.md'&&document.querySelector('.ps-save-status'),null,{timeout:60000})
    const add=(tab,offset)=>tab.evaluate(async start=>{
      const {reviewEngine}=await import(new URL('.fs/Library/Jonas/review-cards.js',document.baseURI).href)
      client.editorView.dispatch({selection:{anchor:start,head:start+2}})
      const engine=reviewEngine(client,()=>true)
      await engine.create('tab-'+start)
    },offset)
    await Promise.all([add(p,0),add(q,2)])
    const both=await cards()
    assert.deepEqual(both.map(card=>card.question).sort(),['tab-0','tab-2'])
    await p.evaluate(async()=>{
      const {reviewEngine}=await import(new URL('.fs/Library/Jonas/review-cards.js',document.baseURI).href)
      const engine=reviewEngine(client,()=>true)
      for(const card of await engine.list())await engine.remove(card)
    })
    assert.deepEqual(await cards(),[])
  }finally{
    await q.close()
    await p.bringToFront()
  }
  await p.evaluate(([k,h])=>client.clientSystem.localSyscall(h==null?'clientStore.delete':'clientStore.set',h==null?[k]:[k,h]),[key,history])
  if(viewport)await p.setViewportSize(viewport)
  assert.equal(fs.readFileSync(test,'utf8'),original)
  console.log(pack,'card, daily history, reload, stale source, mobile review, grade, locate, remove and concurrent tabs PASS')
}
