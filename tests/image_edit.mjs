// Run in a fresh, disposable Chromium Space. Open 開發/說明.md with text
// "hello", enable either theme, then pass the Playwright page and Space root.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export async function checkEdit(page, root) {
  assert.equal(new URL(page.url()).hostname, '127.0.0.1')
  const note = path.join(root, '開發/說明.md')
  const folder = path.join(root, '開發/附件')
  assert.equal(fs.readFileSync(note, 'utf8'), 'hello')
  assert.equal(fs.existsSync(folder), false)
  const bytes = Buffer.from(await page.evaluate(()=>{
    const canvas = document.createElement('canvas')
    canvas.width=640
    canvas.height=360
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='steelblue'
    ctx.fillRect(0,0,640,360)
    ctx.fillStyle='orange'
    ctx.fillRect(0,0,180,140)
    return canvas.toDataURL().split(',')[1]
  }),'base64')
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-drop-'))
  const file = path.join(temp, '同名.png')
  const session = await page.context().newCDPSession(page)
  async function drag() {
    const point = await page.evaluate(() => {
      const view = client.editorView
      view.dispatch({selection: {anchor: 5}})
      const r = view.coordsAtPos(2)
      return {x: r.left, y: (r.top + r.bottom) / 2}
    })
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await session.send('Input.dispatchDragEvent', {
        type, ...point, data: {items: [], files: [file], dragOperationsMask: 1}
      })
      if (type === 'dragOver') assert.equal(await page.locator('#sb-editor').getAttribute('data-ps-drop'), 'ready')
    }
    await page.waitForFunction(n => {
      const text = client.editorView.state.doc.toString()
      return text.split('![[').length === n + 1 && !client.ui.viewState.unsavedChanges &&
        ['saved','local','synced'].includes(document.querySelector('.ps-save-status')?.dataset.state)
    }, 1, {timeout: 15000})
    const text = fs.readFileSync(note, 'utf8')
    const paths = [...text.matchAll(/!\[\[(開發\/附件\/image-[a-f0-9-]+\.png)\]\]/g)].map(m => m[1])
    assert.equal(new Set(paths).size, 1)
    assert.equal(fs.readdirSync(folder).length, paths.length)
    for (const key of paths) assert.deepEqual(fs.readFileSync(path.join(root, key)), bytes)
    return {text, paths}
  }
  try {
    fs.writeFileSync(file, bytes)
    const {paths:[original]} = await drag()
    await page.evaluate(()=>client.editorView.dispatch({selection:{anchor:0}}))
    const menu = page.locator('.ps-images > button')
    const modal = page.locator('.ps-image-dialog')
    async function edit(name) {
      await menu.click()
      await page.locator('.ps-image-menu').getByText(name).click()
    }
    async function move(selector,dx,dy) {
      const area = await modal.locator('.ps-stage').boundingBox()
      const handle = await modal.locator(selector).boundingBox()
      const x = handle.x+handle.width/2, y = handle.y+handle.height/2
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+area.width*dx,y+area.height*dy,{steps:12})
      await page.mouse.up()
    }
    async function saved(part) {
      await page.waitForFunction(part=>client.editorView.state.doc.toString().includes(part) &&
        !client.ui.viewState.unsavedChanges,part)
      assert.ok(fs.readFileSync(note,'utf8').includes(part))
    }
    await edit('調整大小')
    await modal.locator('input').press('End')
    await move('i',-0.4,-0.4)
    assert.equal(await modal.locator('output').innerText(),'60%')
    await modal.getByText('套用').click()
    await saved(original+'|60%')
    await page.reload()
    await menu.waitFor()
    assert.equal(await page.locator('.sb-inline-content img').first().evaluate(i=>i.style.width),'60%')
    await edit('裁切圖片')
    await move('[data-dir=nw]',0.1,0.1)
    await move('.ps-frame',-0.05,-0.05)
    const dims = (await modal.locator('output').innerText()).match(/\d+/g).map(Number)
    assert.ok(Math.abs(dims[0]-448)<=2 && Math.abs(dims[1]-252)<=2)
    await modal.getByText('另存並套用').click()
    await modal.waitFor({state:'hidden'})
    await saved('附件/crop-')
    const cropped = fs.readFileSync(note,'utf8').match(/!\[\[(.*?crop-.*?\.png)\|60%\]\]/)[1]
    const png = fs.readFileSync(path.join(root,cropped))
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],dims)
    assert.deepEqual(fs.readFileSync(path.join(root,original)),bytes)
    await page.waitForFunction(w=>document.querySelector('.sb-inline-content img')?.naturalWidth===w,dims[0])
    await page.keyboard.press('Control+z')
    await saved(original+'|60%')
    await edit('還原尺寸')
    await saved(original+']]')
    await page.setViewportSize({width:390,height:780})
    await edit('裁切圖片')
    assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth))
    await modal.getByText('取消').click()
    await edit('裁切圖片')
    await page.evaluate(()=>{
      client.space.writeDocument = async ()=>{throw Error('test write failure')}
    })
    await modal.getByText('另存並套用').click()
    await modal.getByText(/無法套用/).waitFor()
    await modal.getByText('取消').click()
    await page.evaluate(()=>{delete client.space.writeDocument})
    await edit('裁切圖片')
    await page.evaluate(()=>client.editorView.dispatch({changes:{from:0,insert:'changed '}}))
    await modal.getByText('另存並套用').click()
    await modal.getByText(/無法套用/).waitFor()
    await modal.getByText('取消').click()
    await saved('changed he![['+original+']]')
    assert.equal(fs.readdirSync(folder).length,2)
    console.log('resize, reload, crop, undo, reset and mobile cancel PASS',dims)
  } finally {fs.rmSync(temp,{recursive:true})}
}
