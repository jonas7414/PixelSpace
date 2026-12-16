// Use only in a disposable Chromium Space containing 開發/說明.md.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export async function checkImagePaste(page,root) {
  const url=new URL(page.url())
  assert.equal(url.hostname,'127.0.0.1')
  const folder=path.join(root,'開發/附件')
  const note=path.join(root,'開發/說明.md')
  assert.equal(fs.readFileSync(note,'utf8'),'hello')
  assert.equal(fs.existsSync(folder),false)
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:url.origin})
  await page.bringToFront()
  await page.evaluate(async()=>{
    const view=client.editorView
    view.focus()
    view.dispatch({selection:{anchor:1,head:4}})
    const canvas=document.createElement('canvas')
    canvas.width=7
    canvas.height=9
    const png=await new Promise(resolve=>canvas.toBlob(resolve))
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})])
  })
  await page.keyboard.press('Control+v')
  await page.waitForFunction(()=>client.editorView.state.sliceDoc().includes('附件/image-')&&!client.ui.viewState.unsavedChanges)
  const text=fs.readFileSync(note,'utf8')
  assert.match(text,/^h!\[\[開發\/附件\/image-[a-f0-9-]+\.png\]\]o$/)
  assert.equal(fs.readdirSync(folder).length,1)
  await page.evaluate(async()=>navigator.clipboard.writeText('測試'))
  await page.keyboard.press('Control+v')
  await page.waitForFunction(()=>client.editorView.state.sliceDoc().endsWith('測試o')&&!client.ui.viewState.unsavedChanges)
  assert.equal(fs.readFileSync(note,'utf8'),text.slice(0,-1)+'測試o')
  await page.reload()
  await page.waitForFunction(()=>window.client?.fullIndexCompleted && document.querySelector('.ps-save-status'))
  await page.evaluate(()=>client.editorView.dispatch({selection:{anchor:0}}))
  await page.waitForFunction(()=>[...document.querySelectorAll('#sb-editor .cm-content img')].some(i=>i.naturalWidth===7&&i.naturalHeight===9))
  assert.equal(fs.readdirSync(folder).length,1)
  // A copied web image may have both HTML and pixel data. Prefer the file.
  await page.evaluate(async()=>{
    const view=client.editorView
    view.focus()
    view.dispatch({selection:{anchor:0}})
    const canvas=document.createElement('canvas')
    const png=await new Promise(resolve=>canvas.toBlob(resolve))
    const html=new Blob(['<img src="not-an-attachment.png">'],{type:'text/html'})
    await navigator.clipboard.write([new ClipboardItem({'image/png':png,'text/html':html})])
  })
  await page.keyboard.press('Control+v')
  await page.waitForFunction(()=>client.editorView.state.sliceDoc().startsWith('![[開發/附件/image-')&&!client.ui.viewState.unsavedChanges)
  const saved=fs.readFileSync(note,'utf8')
  assert.equal(saved.split('![[').length,3)
  assert.ok(saved.endsWith(text.slice(0,-1)+'測試o'))
  assert.equal(fs.readdirSync(folder).length,2)
}
