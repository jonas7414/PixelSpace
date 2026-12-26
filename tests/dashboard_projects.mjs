// Disposable local Space with a preexisting, unrelated Markdown checklist.
import assert from 'node:assert/strict'
import fs from 'node:fs'
export async function checkProjects(p,root,pack,out) {
  assert.equal(new URL(p.url()).hostname,'127.0.0.1')
  const path='Library/DashboardData/tasks.json'
  const file=root+path
  const note=root+'專案待辦.md'
  const original=fs.readFileSync(note,'utf8')
  assert.ok(original.includes('筆記清單'))
  const markdown=()=>fs.readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.md')).sort()
  const before=markdown()
  assert.ok(!fs.existsSync(file))
  const board=p.locator('.ps-projects').first()
  const button=name=>board.getByRole('button',{name,exact:true})
  const dialog=p.locator('dialog.pt-dialog')
  async function submit(name,text,dest) {
    await button(name).click()
    await dialog.locator('input').first().fill(text)
    if (dest) await dialog.getByLabel('所屬專案').selectOption({label:dest})
    await dialog.locator('input').first().press('Enter')
    await dialog.waitFor({state:'hidden',timeout:5000})
  }
  await button('新增專案').waitFor()
  assert.equal(await board.locator('.pt-group').count(),1)
  assert.ok(!(await board.innerText()).includes('筆記清單'))
  await submit('新增專案',pack)
  await button('新增專案').click()
  await dialog.locator('input').first().fill(pack)
  await dialog.locator('input').first().press('Enter')
  await dialog.getByText('已有同名專案。').waitFor()
  await dialog.getByText('取消').click()
  await submit('新增待辦至'+pack,'整理文件')
  await submit('新增待辦至收件匣','聯絡客戶')
  const check=board.getByRole('checkbox',{name:'整理文件'})
  await check.click()
  await board.locator('.pt-done').waitFor()
  const data=()=>JSON.parse(fs.readFileSync(file,'utf8')).projects
  assert.equal(data()[1].name,pack)
  assert.deepEqual(data()[1].tasks,[{label:'整理文件',done:true}])
  await button('切換已完成項目').click()
  assert.equal(await check.count(),0)
  await button('切換已完成項目').click()
  await button(pack).click()
  assert.ok(!await check.isVisible())
  await button(pack).click()
  await p.reload()
  await check.waitFor()
  assert.ok(await check.isChecked())
  await check.click()
  await board.getByText('2 項未完成').waitFor()
  await p.setViewportSize({width:390,height:820})
  await submit('編輯專案 '+pack,'新專案')
  await submit('編輯待辦 聯絡客戶','回電','新專案')
  assert.equal(data()[0].tasks.length,0)
  assert.equal(data()[1].tasks[1].label,'回電')
  await button('編輯專案 新專案').click()
  await dialog.getByText('刪除').click()
  await dialog.getByText(/請先移動/).waitFor()
  await dialog.getByText('取消').click()
  if (out) {
    // A save may replace the page-top widget while Playwright loads fonts.
    const capture=()=>board.screenshot({path:out+'-'+pack+'-mobile.png'})
    try {await capture()} catch (error) {
      if (!/not attached to the DOM|Node is either not visible/.test(error.message)) throw error
      await button('編輯待辦 回電').waitFor()
      await capture()
    }
  }
  assert.ok(await board.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  async function remove(name) {
    await button(name).click()
    p.once('dialog',d=>d.accept())
    await dialog.getByText('刪除').click()
    await dialog.waitFor({state:'hidden'})
  }
  await remove('編輯待辦 回電')
  await submit('新增專案','空專案')
  await remove('編輯專案 空專案')
  assert.equal(data().length,2)
  assert.equal(data()[1].tasks.length,1)
  assert.deepEqual(markdown(),before)
  assert.equal(fs.readFileSync(note,'utf8'),original)
  console.log(pack,'dashboard CRUD, move, mobile, reload and Markdown unchanged PASS')
  const saved=fs.readFileSync(file,'utf8')
  await p.setViewportSize({width:1100,height:820})
  await p.evaluate(()=>client.open({path:'專案待辦.md'}))
  await p.locator('.ps-save-status').waitFor()
  await p.evaluate(()=>{const v=client.editorView;v.dispatch({changes:{from:v.state.doc.length,insert:'\n\n'},selection:{anchor:v.state.doc.length+2}});v.focus()})
  await p.keyboard.type('/checklist',{delay:80})
  await p.locator('.cm-tooltip-autocomplete .cm-completionLabel').filter({hasText:'待辦清單'}).first().click()
  await p.waitForFunction(count=>client.editorView.state.doc.toString().split('[ ]').length===count+3,original.split('[ ]').length)
  await p.keyboard.insertText('只在筆記')
  await p.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  assert.ok(fs.readFileSync(note,'utf8').includes('只在筆記'))
  await p.locator('#sb-top .sb-actions button[title*="index page" i],#sb-top .sb-actions button[title^="回到首頁"]').first().click()
  await check.waitFor()
  assert.equal(await board.getByRole('checkbox').count(),1)
  assert.equal(fs.readFileSync(file,'utf8'),saved)
  console.log(pack,'checklist did not change dashboard PASS')
  await p.evaluate(()=>{client.isReadOnlyMode=()=>true})
  await button('重新整理待辦').click()
  await board.locator('input:disabled').first().waitFor()
  assert.equal(await button('新增專案').count(),0)
  await p.evaluate(()=>{delete client.isReadOnlyMode})
  await button('重新整理待辦').click()
  await button('新增專案').waitFor()
  const previous=fs.readFileSync(file,'utf8')
  await check.evaluate((el,path)=>{
    const space=client.space
    const read=space.readDocument.bind(space)
    space.readDocument=async name=>{
      const file=await read(name)
      return name===path?{...file,data:new TextEncoder().encode('changed')}:file
    }
    el.click()
  },path)
  await p.getByText(/待辦資料已變更/).first().waitFor()
  assert.equal(fs.readFileSync(file,'utf8'),previous)
  await p.evaluate(async path=>{
    delete client.space.readDocument
    await client.space.writeDocument(path,new TextEncoder().encode('invalid'))
  },path)
  await button('重新整理待辦').click()
  await board.getByText(/未覆寫原檔/).waitFor()
  assert.equal(await button('新增專案').count(),0)
  assert.equal(fs.readFileSync(file,'utf8'),'invalid')
  console.log(pack,'read-only, conflict, malformed file PASS')
}
