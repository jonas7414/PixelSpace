// Full SilverBullet app, real menu/preview/approval, local model only.
import assert from 'node:assert/strict'
export async function checkTools(page,worker,i,mark){
  const sample=[
    ['流程圖','flowchart TD\n A["入口"] --> B["成功"]'],
    ['心智圖','mindmap\n  root((專案))\n    開發\n    測試'],
    ['甘特圖','gantt\n  dateFormat YYYY-MM-DD\n  section 測試\n  開始 :a1, 2026-01-01, 3d\n  結束 :a2, after a1, 1d'],
    ['時序圖','sequenceDiagram\n participant A as 甲\n participant B as 乙\n A->>B: 讀取\n B-->>A: 完成']
  ]
  const prior=worker.store.db.prepare('select count(*) as n from turns').get().n
  const last=()=>worker.pipe.calls.filter(c=>c.method==='turn/start').at(-1).p.input[0].text
  mark('space-lua bridge')
  worker.pipe.answers.push({text:'SYNTHETIC_LUA_OK'})
  await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Fixture: Tool']))
  assert.equal(await page.locator('html').getAttribute('data-codex-reply'),'ok')
  assert(last().includes('fixture-lua-'+i)&&!last().includes('KEEP'))
  const read=()=>page.evaluate(()=>client.editorView.state.doc.toString())
  const chart=page.locator('#sb-editor .psx-mermaid').first()
  const dialog=page.locator('dialog.ps-flow')
  for(const [title,code] of sample){
    mark(title+' menu')
    const original='ONLY_NOTE_'+i+'\n\n```mermaid\n'+code+'\n```\n\nAfter'
    await page.evaluate(value=>{
      const v=client.editorView
      v.dispatch({changes:{from:0,to:v.state.doc.length,insert:value},selection:{anchor:0}})
    },original)
    await chart.locator('svg').first().waitFor()
    // Re-resolve and scroll the current widget in the same browser task.
    // The parser can replace the previous SVG between Playwright commands.
    await page.waitForFunction(source=>{
      const nodes=document.querySelectorAll('#sb-editor .psx-mermaid')
      if(client.editorView.state.doc.toString()!==source||nodes.length!==1||!nodes[0].querySelector('svg'))return false
      nodes[0].scrollIntoView({block:'nearest'})
      return nodes[0].isConnected
    },original)
    await page.getByRole('button',{name:'圖表選項'}).first().click()
    // A side panel can scroll while the chart menu has keyboard focus.
    // This must not take away its actions when the chart is still in view.
    const menu=page.locator('.ps-image-menu')
    await menu.waitFor()
    if(title==='心智圖'){
      mark('same view page refresh')
      const kept=await page.evaluate(async()=>{
        const menu=document.querySelector('.ps-image-menu')
        const bar=document.querySelector('.ps-writing')
        const page=client.currentName()
        document.documentElement.dataset.sbTheme=document.documentElement.dataset.sbTheme
        await client.eventHook.dispatchEvent('editor:pageReloaded',page,page)
        // Allow the scheduled toolbar refresh and DOM observers to run.
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        return bar.isConnected&&menu?.isConnected
      })
      assert(kept,'Same-page refresh retired an open chart menu')
    }
    if(title==='時序圖'){
      mark('widget replaced at identical source position')
      const same=await page.evaluate(async()=>{
        const menu=document.querySelector('.ps-image-menu')
        const chart=document.querySelector('#sb-editor .psx-mermaid')
        const v=client.editorView
        const before=v.state.doc,from=v.posAtDOM(chart,0)
        const replaced=chart.cloneNode(true)
        chart.replaceWith(replaced)
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        return {doc:before===v.state.doc,position:v.posAtDOM(replaced,0)===from,
          active:menu?.isConnected&&menu.contains(document.activeElement)}
      })
      assert.deepEqual(same,{doc:true,position:true,active:true})
    }
    const kept=await page.evaluate(async()=>{
      const item=document.querySelector('.ps-image-menu')
      const other=document.createElement('aside')
      other.style.cssText='position:fixed;left:0;top:0;width:12px;height:6px;overflow:auto;pointer-events:none'
      other.innerHTML='<div style="height:90px"></div>'
      document.body.append(other)
      const scrolled=new Promise(resolve=>other.addEventListener('scroll',resolve,{once:true}))
      other.scrollTop=25
      await scrolled
      await new Promise(requestAnimationFrame)
      other.remove()
      return !!item?.isConnected&&item.contains(document.activeElement)
    })
    assert(kept,'An unrelated scroll closed the chart menu or moved its focus')
    await menu.getByText('AI 產生'+title,{exact:true}).click()
    await dialog.waitFor()
    if(title==='流程圖'){
      mark('rapid diagram reopen')
      const clicked=await page.evaluate(()=>{
        // HTMLDialogElement queues its close event. Open a different
        // dialog in the same turn before the prior callback executes.
        document.querySelector('dialog.ps-flow').close()
        document.querySelector('.ps-images > button[aria-label="圖表選項"]').click()
        const next=[...document.querySelectorAll('.ps-image-menu button')].find(b=>b.innerText.includes('AI 產生'))
        next?.click()
        return !!next
      })
      assert(clicked)
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      assert.equal(await dialog.count(),1)
      assert(await dialog.isVisible(),'An old close event removed the active dialog')
    }
    mark(title+' request')
    const description='DEMO_'+title+'_'+i
    await dialog.locator('textarea').fill(description)
    const replacement=code.replace(/入口|開發|開始|讀取/,'示例')
    worker.pipe.answers.push({text:replacement})
    await dialog.getByText('產生預覽',{exact:true}).click()
    await dialog.locator('svg').first().waitFor()
    assert(last().includes(description)&&!last().includes('ONLY_NOTE')&&!last().includes('KEEP'))
    assert.equal(await read(),original)
    mark(title+' apply')
    await dialog.getByText('套用',{exact:true}).click()
    await dialog.waitFor({state:'hidden'})
    const after=await read()
    assert(after.includes('示例')&&after.includes('ONLY_NOTE_'+i)&&after.endsWith('After'))
  }
  // Changing the note must still retire the old menu and its target.
  mark('retire stale chart menu')
  await chart.getByText('示例',{exact:false}).first().waitFor()
  await chart.scrollIntoViewIfNeeded()
  await page.getByRole('button',{name:'圖表選項'}).first().click()
  await page.locator('.ps-image-menu').waitFor()
  await page.evaluate(()=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'Replaced chart'},selection:{anchor:0}})
  })
  await page.locator('.ps-image-menu').waitFor({state:'detached'})
  assert.equal(await read(),'Replaced chart')
  assert.equal(worker.store.db.prepare('select count(*) as n from turns').get().n,prior)
  assert(!worker.studio.temporary.size)
  console.log('PASS',worker.theme||i,'no plug, toolbar, Lua tool, 4 chart dialogs, preview before apply, no chat history')
}
