import assert from 'node:assert/strict'

export async function checkCharts(page,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const chart=page.locator('#sb-editor .psx-mermaid')
  const menu=page.locator('.ps-write-menu:popover-open')
  const read=()=>page.evaluate(()=>client.editorView.state.sliceDoc())
  await chart.first().locator('svg').first().waitFor()
  let count=1
  for(const [label,header,labels] of [
    ['甘特圖','gantt',['規劃','實作']],
    ['心智圖','mindmap',['目標','團隊']],
    ['時序圖','sequenceDiagram',['送出請求','回傳結果']],
    ['流程圖','flowchart LR',['A','B']]
  ]){
    await page.evaluate(()=>{
      const v=client.editorView
      v.dispatch({selection:{anchor:v.state.doc.length},scrollIntoView:true})
    })
    const old=await read()
    await page.locator('.ps-write-row [popovertarget$="-write-insert"]').first().click()
    await menu.getByText('圖表',{exact:true}).waitFor()
    await menu.getByText(label,{exact:true}).click()
    const item=chart.nth(count++)
    await item.waitFor()
    assert.ok((await read()).startsWith(old+'\n```mermaid\n'+header+'\n'))
    await item.scrollIntoViewIfNeeded()
    console.log(pack,label,(await item.textContent()).slice(-120))
    await item.locator('svg').first().waitFor()
    for(const text of labels)assert.ok((await item.textContent()).includes(text))
    await page.getByRole('button',{name:'圖表選項'}).last().click()
    const tools=page.locator('.ps-image-menu')
    await tools.getByText('編輯原始碼').waitFor()
    assert.equal(await tools.getByText('拖曳編輯').count(),label==='流程圖'?1:0)
    await page.mouse.click(1,1)
    console.log(pack,label,'PASS')
  }
  const saved=await read()
  await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  await page.reload()
  await page.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted)
  await chart.nth(count-1).locator('svg').first().waitFor()
  assert.equal(await read(),saved)
  assert.equal(await chart.locator('.pele-error').count(),0)
  console.log(pack,'charts reload PASS')
}
