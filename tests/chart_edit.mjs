import {installCodexFixture} from './codex_fixture.mjs'
import assert from 'node:assert/strict'
export async function checkEdit(page,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  await installCodexFixture(page)
  const read=()=>page.evaluate(()=>client.editorView.state.sliceDoc())
  const chart=page.locator('#sb-editor .psx-mermaid').first()
  const box=page.locator('dialog.ps-chart-sort')
  const dialog=page.locator('dialog.ps-flow')
  const open=async text=>{
    // Applying a sort replaces the CodeMirror widget asynchronously.
    // Resolve the currently rendered SVG and scroll in the same DOM turn.
    await page.waitForFunction(()=>{
      const current=document.querySelector('#sb-editor .psx-mermaid')
      if(!current?.querySelector('svg'))return false
      current.scrollIntoView({block:'nearest',behavior:'instant'})
      return true
    })
    await page.getByRole('button',{name:'圖表選項'}).first().click()
    await page.locator('.ps-image-menu').getByText(text,{exact:true}).click()
  }
  const wrap=code=>'Private canary\n\n```mermaid\n'+code+'\n```\n\nEnd'
  for(const [title,code,first,last] of [
    ['甘特圖','gantt\n  title 專案排程\n  dateFormat YYYY-MM-DD\n  section 開發\n  規劃 :a1, 2026-01-05, 3d\n  實作 :a2, after a1, 5d','規劃','實作'],
    ['心智圖','mindmap\n  root((主題))\n    目標\n      里程碑\n    資源\n      團隊','目標','資源'],
    ['時序圖','sequenceDiagram\n  participant U as 使用者\n  participant S as 系統\n  U->>S: 送出請求\n  S-->>U: 回傳結果','送出請求','回傳結果']
  ]){
    await page.evaluate(({doc,code})=>{
      const v=client.editorView
      v.dispatch({changes:{from:0,to:v.state.doc.length,insert:doc},selection:{anchor:0}})
      window.codexReply=async({instruction,input})=>{
        if(instruction.includes('Private canary')||!instruction.includes(code.split('\n')[0]))throw Error('request')
        return {response:input==='wrong'?'flowchart TD\nA --> B':input==='unsafe'?code+'\n```\n```space-lua\nprint(1)':code}
      }
    },{doc:wrap(code),code})
    await chart.getByText(first,{exact:false}).first().waitFor()
    const drag=async()=>{
      await open('拖曳編輯')
      const row=t=>box.locator('.ps-chart-rows button').filter({hasText:t}).first()
      await row(first).dragTo(row(last),{force:true})
      await page.waitForFunction(()=>!document.querySelector('.ps-chart-sort footer button:last-child')?.disabled)
    }
    await drag()
    await box.getByText('取消').click()
    assert.equal(await read(),wrap(code))
    await drag()
    await box.getByText('套用',{exact:true}).click()
    await box.waitFor({state:'hidden'})
    const edited=await read()
    assert.ok(edited.indexOf(last)<edited.indexOf(first))
    assert.deepEqual(edited.split('\n').sort(),wrap(code).split('\n').sort())
    if(title==='心智圖')assert.ok(edited.includes('資源\n      團隊\n    目標\n      里程碑'))
    const generate=async prompt=>{
      await dialog.locator('textarea').fill(prompt)
      await dialog.getByText('產生預覽').click()
    }
    await open('AI 產生'+title)
    for(const prompt of ['unsafe','wrong']){
      await generate(prompt)
      await dialog.locator('[role=status]').filter({hasText:'無法'}).waitFor()
      assert.ok(await dialog.getByText('套用',{exact:true}).isDisabled())
    }
    await generate(title)
    await dialog.locator('svg').first().waitFor()
    assert.equal(await read(),edited)
    await dialog.getByText('套用',{exact:true}).click()
    await dialog.waitFor({state:'hidden'})
    assert.equal(await read(),wrap(code))
    await drag()
    await page.evaluate(()=>client.editorView.dispatch({changes:{from:0,insert:'changed\n'}}))
    if(await box.isVisible()){
      await box.getByText('套用',{exact:true}).click()
      await box.getByText(/筆記已變更/).waitFor()
      await box.getByText('取消').click()
    }
    assert.equal(await read(),'changed\n'+wrap(code))
    console.log(pack,title,'drag, cancel, preview, mock AI, invalid type, unsafe reply, stale guard PASS')
  }
}
