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

  // Browser "Copy image" can carry a URL, HTML, pixels, or only HTML.
  const remote='https://fixture.invalid/image.png'
  const bytes=fs.readFileSync(path.join(folder,fs.readdirSync(folder)[0]))
  // Intercept the synthetic host before the SilverBullet service worker.
  await page.evaluate(({remote,data})=>{
    const original=window.fetch
    window.imageRequests=[]
    window.fetch=async (url,opts)=>{
      if(url!==remote)return original.call(window,url,opts)
      const req=new Request(url,opts)
      window.imageRequests.push([req.method,req.mode,req.credentials,req.referrerPolicy,req.redirect])
      return new Response(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png'}})
    }
  },{remote,data:bytes.toString('base64')})
  const requests=()=>page.evaluate(()=>window.imageRequests)
  async function paste(src,pixels=false,html=true){
    await page.evaluate(async({src,pixels,html})=>{
      const view=client.editorView
      view.focus()
      view.dispatch({selection:{anchor:view.state.doc.length}})
      const parts={}
      if(html)parts['text/html']=new Blob(['<img src="'+src+'">'],{type:'text/html'})
      if(!src.startsWith('data:'))parts['text/plain']=new Blob([src],{type:'text/plain'})
      if(pixels)parts['image/png']=await new Promise(resolve=>document.createElement('canvas').toBlob(resolve))
      await navigator.clipboard.write([new ClipboardItem(parts)])
    },{src,pixels,html})
    await page.keyboard.press('Control+v')
  }
  async function count(n){
    await page.waitForFunction(n=>client.editorView.state.sliceDoc().split('![[').length===n+1&&!client.ui.viewState.unsavedChanges,n)
    assert.equal(fs.readdirSync(folder).length,n)
    assert.ok(!fs.readFileSync(note,'utf8').includes(remote))
  }
  await paste(remote,true)
  await count(3)
  assert.equal((await requests()).length,0)
  console.log('pixels with HTML and URL PASS')
  await paste('data:image/png;base64,'+bytes.toString('base64'))
  await count(4)
  console.log('inline PNG PASS')
  page.once('dialog',d=>d.accept())
  await paste(remote)
  await count(5)
  assert.equal((await requests()).length,1)
  assert.deepEqual(await requests(),[['GET','cors','omit','no-referrer','error']])
  console.log('remote PNG PASS')
  const prior=await page.evaluate(()=>client.editorView.state.sliceDoc())
  const dismiss=page.waitForEvent('dialog').then(d=>d.dismiss())
  await paste(remote)
  await dismiss
  await page.waitForFunction(()=>!document.querySelector('[data-ps-drop]'))
  assert.equal(await page.evaluate(()=>client.editorView.state.sliceDoc()),prior)
  await paste(remote,false,false)
  await page.waitForFunction(url=>client.editorView.state.sliceDoc().endsWith(url),remote)
  assert.equal((await requests()).length,1)
  assert.equal(fs.readdirSync(folder).length,5)
  console.log('cancel, URL-only paste PASS')
}
