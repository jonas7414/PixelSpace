import assert from 'node:assert/strict'

// Disposable p1_notes spaces only. The parent harness verifies the origin files.
export async function checkDual(p,pack){
  const before=p.viewportSize()
  const panel=p.locator('dialog#jsd-dual[open]')
  const choose=panel.locator('button[data-path="Other.md"]')
  const tab=panel.locator('[data-action=tab]'),popup=panel.locator('[data-action=window]')
  const open=async()=>{
    await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: Dual window']))
    await choose.waitFor()
    assert.equal(await panel.locator('[data-path="Test.md"]').count(),0)
    await choose.click()
    await tab.waitFor()
    assert.equal(await tab.getAttribute('target'),'_blank')
    assert.equal(await tab.getAttribute('rel'),'noopener')
    assert.equal(await tab.getAttribute('href'),new URL('Other',await p.evaluate(()=>document.baseURI)).href)
    assert(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  }
  const close=async()=>{
    await panel.locator('[data-action=close]').click()
    await panel.waitFor({state:'detached'})
  }
  const left='Dual left '+pack,right='Dual right '+pack
  await p.setViewportSize({width:390,height:844})
  await open()
  assert.equal(await popup.count(),0)
  await p.evaluate(()=>{window.oldDualMode=client.isReadOnlyMode;client.isReadOnlyMode=()=>true})
  try{
    await tab.click()
    await tab.waitFor({state:'detached'})
    assert.equal(await p.evaluate(()=>client.currentPath()),'Test.md')
  }finally{
    await p.evaluate(()=>{client.isReadOnlyMode=window.oldDualMode;delete window.oldDualMode})
  }
  await close()
  await p.setViewportSize({width:1320,height:850})
  await open()
  await popup.waitFor()
  // noopener deliberately does not give the launching page a child handle.
  const next=p.context().waitForEvent('page',{timeout:15000})
  await popup.click()
  const q=await next
  q.setDefaultTimeout(30000)
  const errors=[]
  q.on('pageerror',e=>errors.push(e.message.slice(0,140)))
  try{
    await close()
    await q.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted&&
      client.currentPath()==='Other.md'&&document.querySelector('.ps-save-status'))
    assert.equal(await q.evaluate(()=>window.opener===null),true)
    assert.equal(await q.evaluate(()=>document.baseURI),await p.evaluate(()=>document.baseURI))
    assert.equal(await p.evaluate(()=>client.currentPath()),'Test.md')
    const insert=async(page,text)=>{
      await page.bringToFront()
      await page.evaluate(()=>{
        const v=client.editorView
        v.dispatch({selection:{anchor:0}})
        v.focus()
      })
      await page.keyboard.insertText(text+'\n')
      await page.waitForFunction(t=>client.ui.viewState.unsavedChanges&&client.editorView.state.doc.toString().includes(t),text)
      // Dispatch synchronously while dirty. Native beforeunload should cancel
      // the attempt without requiring an OS-level dialog in headless mode.
      assert(await page.evaluate(()=>{
        const e=new Event('beforeunload',{cancelable:true})
        return !window.dispatchEvent(e)&&e.defaultPrevented
      }))
    }
    await insert(p,left)
    await insert(q,right)
    const check=async(page,path,marker,other)=>{
      await page.waitForFunction(m=>client.contentManager.lastKnownDiskText?.includes(m)&&!client.ui.viewState.unsavedChanges,marker)
      assert.equal(await page.evaluate(()=>client.currentPath()),path)
      const text=await page.evaluate(()=>client.editorView.state.doc.toString())
      assert(text.includes(marker)&&!text.includes(other))
    }
    await Promise.all([check(p,'Test.md',left,right),check(q,'Other.md',right,left)])
    assert.deepEqual(errors,[])
  }finally{
    await q.close()
    await p.bringToFront()
    if(before)await p.setViewportSize(before)
  }
  await p.waitForFunction(()=>client.currentPath()==='Test.md'&&!client.ui.viewState.unsavedChanges)
  console.log(pack,'dual windows, noopener, mobile tab, revoked access and native dirty guard PASS')
  return {left,right}
}
