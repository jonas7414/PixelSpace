// Isolated Chromium Space, opened on a dashboard, with a long Scroll.md.
import assert from 'node:assert/strict'
export async function checkTop(p,call) {
  const home=p.locator('#sb-top .sb-actions button[title*="index page" i],#sb-top .sb-actions button[title^="回到首頁"]').first()
  const top=()=>p.evaluate(()=>client.editorView.scrollDOM.scrollTop)
  const scroll=async y=>{
    await p.evaluate(y=>{client.editorView.scrollDOM.scrollTop=y},y)
    await p.waitForFunction(()=>client.editorView.scrollDOM.scrollTop>100)
  }
  await p.setViewportSize({width:1100,height:460})
  const index=await p.evaluate(()=>client.currentName())
  async function verify() {
    await p.waitForFunction(index=>client.currentName()===index && document.querySelector('.jfi') &&
      client.editorView.scrollDOM.scrollTop===0,index,{timeout:4500})
    // Observe through asynchronous dashboard reflows, not just initial navigation.
    await p.waitForTimeout(800)
    assert.equal(await top(),0)
  }
  await scroll(99999)
  await call(p,'editor.open','Scroll')
  await p.locator('.ps-save-status').waitFor()
  await scroll(700)
  const saved=await top()
  await home.click()
  await verify()
  console.log(index,'return PASS')
  for (let i=0;i<3;i++) {
    await scroll(99999)
    const count=await p.evaluate(()=>history.length)
    await home.click()
    await verify()
    assert.equal(await p.evaluate(()=>history.length),count)
  }
  console.log(index,'repeat x3 PASS')
  await p.goBack()
  await p.waitForFunction(y=>client.currentName()==='Scroll' &&
    Math.abs(client.editorView.scrollDOM.scrollTop-y)<2,saved,{timeout:5000})
  console.log('back to note PASS',saved)
}
