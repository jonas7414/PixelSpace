// Pass a Playwright page opened on a disposable local note with tests/vfs.mmd
// inside a mermaid fence and an ordinary paragraph above it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source = fs.readFileSync(new URL('./vfs.mmd', import.meta.url), 'utf8')
const labels = Object.fromEntries([...source.matchAll(/([A-Z])\["([^"]+)"\]/g)].map(m => [m[1], m[2]]))
const edges = ['U_S', 'S_V', 'V_E', 'E_D', 'V_Y', 'Y_K', 'V_P', 'P_R']
  .map(pair => 'L_' + pair + '_0').sort()
const normalize = s => s.replace(/\s+/g, '')

export async function verifyVfs(locator) {
  await locator.locator('.pele-node').nth(8).waitFor()
  const result = await locator.evaluate(el => ({
    nodes: [...el.querySelectorAll('.pele-node')].map(n => [n.dataset.id, n.textContent]),
    edges: [...el.querySelectorAll('.pele-edge')].map(e => e.dataset.id).sort(),
    width: el.getBoundingClientRect().width
  }))
  assert.equal(result.nodes.length, 9)
  for (const [id, text] of result.nodes) assert.equal(normalize(text), normalize(labels[id]))
  assert.deepEqual(result.edges, edges)
  assert.ok(result.width > 0)
}

export async function checkSourceEditing(page) {
  assert.equal(new URL(page.url()).hostname, '127.0.0.1')
  const diagram = page.locator('#sb-editor .psx-mermaid svg.pele-flowchart')
  const original = await page.evaluate(() => client.editorView.state.doc.toString())
  assert.ok(original.includes(source.trim()))
  await page.evaluate(() => {
    const view = client.editorView
    view.dispatch({selection: {anchor: view.state.doc.toString().indexOf('flowchart TD') + 3}})
    view.focus()
  })
  await diagram.waitFor({state:'hidden'})
  await page.evaluate(() => {
    const view = client.editorView
    const from = view.state.doc.toString().indexOf('Kernel 物件')
    view.dispatch({changes: {from, to: from + 6, insert: 'Linux'}, selection: {anchor: 0}})
  })
  await diagram.locator('[data-id="K"]').filter({hasText:'Linux'}).waitFor()
  await page.evaluate(text => {
    const view = client.editorView
    view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: text}, selection: {anchor: 0}})
  }, original)
  await diagram.locator('[data-id="K"]').filter({hasText:'Kernel'}).waitFor()
  await verifyVfs(diagram)
}
