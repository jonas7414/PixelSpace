// Run in a fresh, disposable Chromium Space. Open 開發/說明.md with text
// "hello", enable either theme, then pass the Playwright page and Space root.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export async function checkImageDrop(page, root) {
  assert.equal(new URL(page.url()).hostname, '127.0.0.1')
  const note = path.join(root, '開發/說明.md')
  const folder = path.join(root, '開發/附件')
  assert.equal(fs.readFileSync(note, 'utf8'), 'hello')
  assert.equal(fs.existsSync(folder), false)
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-drop-'))
  const file = path.join(temp, '同名.png')
  const session = await page.context().newCDPSession(page)
  async function drag(toolbar) {
    const point = await page.evaluate(toolbar => {
      const view = client.editorView
      view.dispatch({selection: {anchor: toolbar ? 0 : 5}})
      const r = toolbar ? document.querySelector('.ps-writing').getBoundingClientRect() : view.coordsAtPos(2)
      return {x: r.left + (toolbar ? 80 : 0), y: (r.top + r.bottom) / 2}
    }, toolbar)
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await session.send('Input.dispatchDragEvent', {
        type, ...point, data: {items: [], files: toolbar ? [file] : [file, file], dragOperationsMask: 1}
      })
      if (type === 'dragOver') assert.equal(await page.locator('#sb-editor').getAttribute('data-ps-drop'), 'ready')
    }
    await page.waitForFunction(n => {
      const text = client.editorView.state.doc.toString()
      return text.split('![[').length === n + 1 && !client.ui.viewState.unsavedChanges &&
        document.querySelector('.ps-save-status')?.dataset.state === 'saved'
    }, toolbar ? 3 : 2, {timeout: 15000})
    const text = fs.readFileSync(note, 'utf8')
    const paths = [...text.matchAll(/!\[\[(開發\/附件\/image-[a-f0-9-]+\.png)\]\]/g)].map(m => m[1])
    assert.equal(new Set(paths).size, toolbar ? 3 : 2)
    assert.equal(fs.readdirSync(folder).length, paths.length)
    for (const key of paths) assert.deepEqual(fs.readFileSync(path.join(root, key)), bytes)
    return {text, paths}
  }
  try {
    fs.writeFileSync(file, bytes)
    const first = await drag(false)
    assert.equal(first.text, 'he![[' + first.paths[0] + ']]\n![[' + first.paths[1] + ']]llo')
    await page.reload()
    await page.waitForFunction(() => window.client?.fullIndexCompleted && document.querySelector('.ps-save-status'))
    await page.evaluate(() => client.editorView.dispatch({selection: {anchor: 0}}))
    await page.waitForFunction(() => [...document.querySelectorAll('#sb-editor .cm-content img')]
      .filter(img => img.naturalWidth === 1).length >= 2)
    const second = await drag(true)
    assert.equal(second.text, '![[' + second.paths[0] + ']]' + first.text)
  } finally {
    await session.detach()
    fs.rmSync(file, {force: true})
    fs.rmdirSync(temp)
  }
}
