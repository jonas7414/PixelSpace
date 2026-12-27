import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
const names=['Insight/First.md','Insight/Second.md','Insight/Sensitive.md','Insight/Old.md']
export function addInsights(write,pack,fence,root){
  fs.mkdirSync(path.join(root,'Insight'),{recursive:true})
  write(names[0],'Shared subject and first example '+pack+'\n')
  write(names[1],'Second example on the shared subject\n')
  write(names[2],'Not for sharing\napi_key=EXAMPLE_ONLY\n')
  write(names[3],'Old protocol version 1.0\n')
  const old=new Date(Date.now()-400*86400000)
  fs.utimesSync(path.join(root,names[3]),old,old)
}
export async function checkInsights(p,open,pack,root){
  const disk=()=>names.map(n=>fs.readFileSync(path.join(root,n),'utf8'))
  const initial=disk(),size=p.viewportSize()
  await p.evaluate(()=>{
    if(!window.testCodexBridge)throw Error('missing fixture')
    window.insightCalls=[]
    window.codexReply=async({input,instruction})=>{
      window.insightCalls.push({input,instruction})
      return {response:'Mock <img src=x> [1] [99]'}
    }
  })
  const dialog=p.locator('dialog#jsd-insights[open]')
  const act=a=>dialog.locator('[data-action="'+a+'"]').click()
  const calls=()=>p.evaluate(()=>window.insightCalls)
  const send=dialog.locator('[data-action=send]')
  const preview=dialog.locator('[data-preview] pre')
  const mode=dialog.locator('[name=mode]')
  await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: AI insights']))
  const input=n=>dialog.locator('[data-path="'+n+'"]')
  await input(names[0]).waitFor()
  assert.equal(await input('Test.md').count(),0)
  for(const n of names)await input(n).check()
  await act('preview')
  await send.waitFor()
  assert.equal((await calls()).length,0)
  assert(!/EXAMPLE_ONLY|Not for sharing|Insight\//.test(await preview.innerText()))
  await act('cancel')
  assert.equal(await send.count(),0)
  assert.equal((await calls()).length,0)
  await p.setViewportSize({width:390,height:844})
  for(const kind of ['classify','related','merge','week','stale']){
    await mode.selectOption(kind)
    await act('preview')
    await send.waitFor()
    const sent=await preview.innerText()
    assert(!/EXAMPLE_ONLY|Not for sharing|Insight\//.test(sent))
    if(kind==='week')assert(!sent.includes('Old protocol'))
    if(kind==='stale')assert(sent.includes('Old protocol')&&!sent.includes('first example'))
    await send.click()
    await dialog.locator('.jsd-answer mark').waitFor({timeout:45000})
    assert.equal(await dialog.locator('.jsd-answer img').count(),0)
    const reply=(await calls()).at(-1)
    assert.equal(reply.input,sent)
    assert(reply.instruction.includes('禁止使用工具'))
    assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  }
  assert.equal((await calls()).length,5)
  // Navigation changes the path before the cited page's editor has mounted.
  const old=await p.evaluateHandle(()=>document.querySelector('.ps-save-status'))
  await dialog.locator('.jsd-answer button').click()
  await p.waitForFunction(previous=>client.currentName()==='Insight/Old'&&!previous?.isConnected&&
    document.querySelector('.ps-save-status')&&client.editorView.state.doc.toString().includes('Old protocol'),old)
  await old.dispose()
  assert.deepEqual(disk(),initial)
  await p.setViewportSize(size)
  await open('Test')
  console.log(pack,'five mock insight modes, cancellation, filtering, citations, mobile, unchanged files PASS')
}
