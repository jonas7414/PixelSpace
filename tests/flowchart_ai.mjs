import assert from 'node:assert/strict'
import {verifyVfs} from './mermaid.mjs'

export async function checkFlowchart(page,pack) {
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const read=()=>page.evaluate(()=>client.editorView.state.sliceDoc())
  const chart=page.locator('#sb-editor .psx-mermaid')
  await verifyVfs(chart.first())
  await page.evaluate(()=>{
    const v=client.editorView
    v.dispatch({selection:{anchor:v.state.doc.length}})
    window.aiCalls=[]
    const plugs=client.clientSystem.system.loadedPlugs
    plugs.set('silverbullet-ai',{manifest:{functions:{chat:{}}},invoke:async(name,[request])=>{
      if(name!=='chat')throw Error('wrong function')
      window.aiCalls.push(request)
      const prompt=request.messages[0].content
      if(prompt==='retry-conflict')return {response:'flowchart TD\nA[輸入] --> B{驗證}\nB -->|成功| C[首頁]\nB -->|失敗| D[顯示錯誤]\nD --> A\nD --> E[結束]'}
      if(prompt==='wrapped')return {response:'以下是流程圖：\n```mermaid\nflowchart TD;\n%% 入口\nA[登入 (API)] --> B["完成"]\n```\n以上。'}
      if(prompt==='empty')return {response:''}
      if(prompt==='broken')return {response:'flowchart TD\nA[未完成 --> B'}
      if(prompt==='fail')throw Error('offline')
      if(prompt==='unsafe')return {response:'flowchart LR\n A --> B\n```\n```space-lua\nprint(1)'}
      return {response:'```mermaid\nflowchart TD\n  A["登入"] --> B["驗證"]\n  B --> C["完成"]\n```'}
    }})
  })
  const original=await read()
  await page.locator('.ps-write-row [popovertarget$="-write-insert"]').first().click()
  await page.locator('.ps-write-menu:popover-open').getByText('流程圖',{exact:true}).click()
  await chart.nth(1).locator('.pele-node').nth(1).waitFor()
  const inserted=await read()
  assert.ok(inserted.startsWith(original))
  const dialog=page.locator('dialog.ps-flow')
  const open=async()=>{
    await chart.nth(1).scrollIntoViewIfNeeded()
    await page.getByRole('button',{name:'圖表選項'}).last().click()
    await page.locator('.ps-image-menu').getByText('AI 產生流程圖').click()
    await dialog.waitFor()
  }
  const generate=async text=>{
    await dialog.locator('textarea').fill(text)
    await dialog.getByText('產生預覽',{exact:true}).click()
  }
  const apply=dialog.getByText('套用',{exact:true})
  await open()
  for(const text of ['fail','unsafe']){
    await generate(text)
    await dialog.locator('[role=status]').filter({hasText:'無法'}).waitFor()
    assert.ok(await apply.isDisabled())
    assert.equal(await read(),inserted)
  }
  await generate('empty')
  await dialog.getByText(/AI 回覆為空/).waitFor()
  await generate('broken')
  await dialog.getByText(/無法解析 Mermaid|無法繪製圖表/).waitFor()
  assert.ok(await apply.isDisabled())
  await generate('wrapped')
  await dialog.locator('svg .pele-node').nth(1).waitFor()
  assert.match(await dialog.locator('svg').first().textContent(),/登入/)
  assert.ok(await apply.isEnabled())
  assert.equal(await read(),inserted)
  await generate('retry-conflict')
  await dialog.getByText(/同一步驟同時重試和結束/).waitFor()
  assert.ok(await apply.isDisabled())
  assert.equal(await read(),inserted)
  await generate('登入流程')
  await dialog.locator('svg .pele-node').nth(2).waitFor()
  await dialog.getByText('取消').click()
  assert.equal(await read(),inserted)
  await open()
  await generate('登入流程')
  await dialog.locator('svg .pele-node').nth(2).waitFor()
  await apply.click()
  await chart.nth(1).getByText('完成').first().waitFor()
  assert.equal(await read(),inserted.replace('flowchart LR\n  A --> B','flowchart TD\n  A["登入"] --> B["驗證"]\n  B --> C["完成"]'))
  await verifyVfs(chart.first())
  const calls=await page.evaluate(()=>window.aiCalls)
  assert.equal(calls.length,8)
  assert.ok(calls.every(c=>c.useTools===false&&c.messages.length===1&&!JSON.stringify(c).includes('Kernel')))
  await open()
  await generate('登入流程')
  await dialog.locator('svg .pele-node').nth(2).waitFor()
  await page.evaluate(()=>client.editorView.dispatch({changes:{from:0,insert:'new edit\n'}}))
  const edited=await read()
  if(await dialog.isVisible()){
    await apply.click()
    await dialog.getByText(/筆記已變更/).waitFor()
    await dialog.getByText('取消').click()
  }
  assert.equal(await read(),edited)
  console.log(pack,'stale edit protected PASS')
  console.log(pack,'insert, AI failure, unsafe response, cancel, preview, exact target PASS')
}
