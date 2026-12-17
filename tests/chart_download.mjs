import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function checkDownload(page,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const chart=page.locator('#sb-editor .psx-mermaid')
  const menu=page.locator('.ps-write-menu:popover-open')
  const picker=page.locator('dialog .ps-chart-picker')
  async function choose(){
    await page.locator('.ps-write-row [popovertarget$="-write-more"]').first().click()
    await menu.getByText('插入圖表',{exact:true}).click()
    await picker.waitFor()
    assert.equal(await picker.locator('button').count(),4)
  }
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
    if(count===2){
      await choose()
      await page.keyboard.press('Escape')
      await picker.waitFor({state:'hidden'})
      assert.equal(await read(),old)
    }
    if(count===1){
      await choose()
      await page.locator('dialog.psx').getByText('關閉',{exact:true}).click()
      await picker.waitFor({state:'hidden'})
      assert.equal(await read(),old)
    }
    await choose()
    await picker.getByText(label,{exact:true}).click()
    const item=chart.nth(count++)
    await item.waitFor()
    assert.ok((await read()).startsWith(old+'\n```mermaid\n'+header+'\n'))
    await item.scrollIntoViewIfNeeded()
    console.log(pack,label,(await item.textContent()).slice(-120))
    await item.locator('svg').first().waitFor()
    for(const text of labels)assert.ok((await item.textContent()).includes(text))
    const before=await read()
    for(const ext of ['svg','png']){
      await page.getByRole('button',{name:'圖表選項'}).last().click()
      const download=page.waitForEvent('download')
      await page.locator('.ps-image-menu').getByText('下載 '+ext.toUpperCase()).click()
      const file=await download
      const data=await readFile(await file.path())
      assert.ok(file.suggestedFilename().endsWith('.'+ext))
      if(ext==='svg'){
        const xml=data.toString()
        assert.ok(xml.startsWith('<svg'))
        assert.ok(!xml.includes('VFS')&&!xml.includes('<script'))
        for(const text of labels)assert.ok(xml.includes(text))
      }else{
        assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a')
        assert.ok(data.readUInt32BE(16)>10&&data.readUInt32BE(20)>10)
        assert.ok(await page.evaluate(async bytes=>{
          const image=new Image()
          image.src='data:image/png;base64,'+bytes
          await image.decode()
          const c=document.createElement('canvas')
          c.width=image.width;c.height=image.height
          const ctx=c.getContext('2d')
          ctx.drawImage(image,0,0)
          const pixels=ctx.getImageData(0,0,c.width,c.height).data
          return pixels.some((v,i)=>i%4===0&&v<160&&pixels[i+3]>0)
        },data.toString('base64')))
      }
      console.log(pack,label,ext,data.length)
      await file.delete()
    }
    assert.equal(await read(),before)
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
