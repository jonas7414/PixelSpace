// For a loopback SilverBullet login and synthetic Codex account only.
import assert from 'node:assert/strict'
export async function checkPromptFocus(page) {
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const studio=page.locator('#sb-codex')
  const settings=studio.locator('#settings')
  const field=studio.locator('#personal')
  await settings.click()
  await field.fill('Synthetic')
  await field.focus()
  assert(await field.evaluate(el=>el.getRootNode().activeElement===el))
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('測試')
  assert.equal(await field.inputValue(),'Synthetic\n測試')
  await studio.locator('#saveSettings').click()
  await page.waitForFunction(()=>!document.querySelector('#sb-codex').shadowRoot.querySelector('#settings').disabled)
  await settings.click()
  assert.equal(await field.inputValue(),'Synthetic\n測試')
  await studio.locator('#defaults').click()
  await studio.locator('#saveSettings').click()
  await page.waitForFunction(()=>!document.querySelector('#sb-codex').shadowRoot.querySelector('#settings').disabled)
}
