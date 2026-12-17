import assert from 'node:assert/strict'

// Run on an authenticated, isolated Space with a tall dashboard and a long Scroll note.
export async function checkHomeScroll(page,call,pack) {
  const read=()=>page.evaluate(()=>client.editorView.scrollDOM.scrollTop)
  const frames=()=>page.evaluate(()=>new Promise(resolve=>{
    let remaining=12
    function tick(){if(--remaining) requestAnimationFrame(tick); else resolve()}
    requestAnimationFrame(tick)
  }))
  async function top(label){
    await page.waitForFunction(()=>window.client?.systemReady && client.fullIndexCompleted &&
      document.querySelector('.psw-layout-root') && document.querySelector('.jfi'))
    await frames()
    assert.equal(await read(),0,pack+' '+label)
    console.log(pack,label,'top PASS')
  }
  async function move(){
    await page.mouse.move(350,400)
    await page.mouse.wheel(0,3200)
    await page.waitForFunction(()=>client.editorView.scrollDOM.scrollTop>100)
    await frames()
    assert.ok(await read()>100,'manual scrolling must still work')
  }
  async function note(){
    await call(page,'editor.open','Scroll')
    await page.waitForFunction(()=>client.currentName()==='Scroll')
    await frames()
  }
  await top('cold')
  await move()
  await page.reload()
  await top('reload')
  await move()
  await note()
  await move()
  await page.goBack()
  await top('history back')
  await page.goForward()
  await page.waitForFunction(()=>client.currentName()==='Scroll')
  await frames()
  assert.ok(await read()>100,'ordinary note keeps its position')
  await call(page,'editor.navigate',{path:'',pos:0})
  await top('offset zero')
  await page.evaluate(()=>client.editorView.dispatch({selection:{anchor:0},scrollIntoView:true}))
  await top('late cursor reveal')
  await move()
  console.log(pack,'manual scroll and ordinary note restore PASS')
}
