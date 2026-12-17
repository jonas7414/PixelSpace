import assert from 'node:assert/strict'
export async function checkBlocks(page,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const read=()=>page.evaluate(()=>client.editorView.state.sliceDoc())
  const meta='---\ntags: [sample]\n---\n'
  const parts=['# 第一個標題','段落甲\n第二行','![[附件/image-abcdef.png|96]]','## 標題乙','```mermaid\nflowchart LR\n A --> B\n\n B --> C\n```','尾段','- [ ] 任務一\n- [x] 任務二']
  const expected=()=>meta+parts.join('\n\n')+'\n'
  await page.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:0}})
  },expected())
  const grip=i=>page.locator('.ps-block-grip[data-index="'+i+'"]')
  const ready=async()=>{await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges);await grip(0).waitFor()}
  await ready()
  await page.locator('#sb-editor .psx-mermaid svg').waitFor()
  await page.locator('#sb-editor .sb-inline-content img').first().waitFor()
  const drag=async(i,j,cancel=false)=>{
    const a=await grip(i).boundingBox(),b=await grip(j).boundingBox()
    assert.ok(a&&b)
    await page.mouse.move(a.x+10,a.y+10)
    await page.mouse.down()
    await page.mouse.move(b.x+65,b.y+(i<j?21:2),{steps:10})
    await page.locator('.ps-block-drop').waitFor()
    if(cancel)await page.keyboard.press('Escape')
    await page.mouse.up()
    if(!cancel)parts.splice(j,0,...parts.splice(i,1))
    assert.equal(await read(),expected())
    await ready()
  }
  await drag(1,0,true)
  await drag(1,0)
  await page.evaluate(()=>client.clientSystem.localSyscall('editor.undo',[]))
  parts.splice(1,0,...parts.splice(0,1))
  assert.equal(await read(),expected())
  await ready()
  await drag(0,3)
  await drag(parts.indexOf('![[附件/image-abcdef.png|96]]'),0)
  await drag(4,1)
  await page.reload()
  await page.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted)
  await ready()
  await page.locator('#sb-editor .psx-mermaid svg').waitFor()
  assert.equal(await read(),expected())
  const compact=meta+'標題下方\n![[附件/image-abcdef.png|96]]\n另一段\n\n# 末端'
  await page.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:0}})
  },compact)
  await ready()
  await page.locator('.ps-block-grip[data-index="1"][data-kind=Image]').waitFor()
  await grip(1).press('ArrowDown')
  assert.equal(await read(),meta+'標題下方\n\n另一段\n\n![[附件/image-abcdef.png|96]]\n\n# 末端')
  await ready()
  if(await page.evaluate(()=>navigator.maxTouchPoints>0)){
    const session=await page.context().newCDPSession(page)
    const a=await grip(2).boundingBox(),b=await grip(0).boundingBox()
    const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    await touch('touchStart',[{x:a.x+10,y:a.y+10}])
    await touch('touchMove',[{x:b.x+50,y:b.y+2}])
    await page.locator('.ps-block-drop').waitFor()
    await touch('touchEnd',[])
    await session.detach()
    assert.equal(await read(),meta+'![[附件/image-abcdef.png|96]]\n\n標題下方\n\n另一段\n\n# 末端')
    await ready()
    console.log(pack,'touch drag PASS')
  }
  const r=await grip(0).boundingBox()
  await page.mouse.move(r.x+10,r.y+10)
  await page.mouse.down()
  await page.mouse.move(r.x+15,r.y+160,{steps:5})
  await page.evaluate(()=>client.editorView.dispatch({changes:{from:client.editorView.state.doc.length,insert:' changed'}}))
  const edited=await read()
  await page.mouse.up()
  assert.equal(await read(),edited)
  console.log(pack,'standalone image, keyboard and stale drop PASS')
  console.log(pack,'heading, paragraph, image, Mermaid, YAML, cancel, undo and reload PASS')
}
