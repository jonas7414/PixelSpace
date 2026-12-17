// Disposable local Space with 開發/說明.md containing hello.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export async function checkNewNote(page,root) {
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const tab=page.locator('.psw-tabs')
  const plus=tab.getByRole('button',{name:'新增筆記',exact:true})
  const prompt=page.locator('.sb-prompt-input')
  const file=name=>path.join(root,'開發',name+'.md')
  const names=['專案會議紀錄一','專案會議紀錄二','專案會議紀錄三']
  async function layout(overflow) {
    await plus.waitFor()
    await page.waitForFunction(()=>{
      const list=document.querySelector('.psw-tab-list')
      return list && list.lastElementChild.getBoundingClientRect().right<=list.getBoundingClientRect().right+1
    })
    const result=await tab.evaluate(el=>{
      const list=el.querySelector('.psw-tab-list')
      const add=el.querySelector('.psw-add-note').getBoundingClientRect()
      const last=list.lastElementChild.getBoundingClientRect()
      const box=list.getBoundingClientRect()
      return [Math.round(add.left-last.right),list.scrollWidth>list.clientWidth,
        add.right<=el.getBoundingClientRect().right+1 && add.left>=box.right-1,
        el.querySelectorAll('.psw-add-note').length]
    })
    assert.ok(Math.abs(result[0]-2)<=2 && result[1]===overflow && result[2] && result[3]===1,JSON.stringify(result))
  }
  await layout(false)
  await plus.click()
  await prompt.press('Escape')
  await prompt.waitFor({state:'hidden'})
  for (const name of names) {
    assert.ok(!fs.existsSync(file(name)))
    await plus.click()
    await prompt.fill(name)
    await prompt.press('Enter')
    await tab.locator('[aria-current="page"]').getByText(name,{exact:true}).waitFor()
    assert.equal(fs.readFileSync(file(name),'utf8'),'')
  }
  await page.setViewportSize({width:390,height:820})
  await layout(true)
  await plus.click()
  await prompt.fill('說明')
  await prompt.press('Enter')
  await prompt.waitFor({state:'hidden'})
  assert.equal(fs.readFileSync(file('說明'),'utf8'),'hello')
  await tab.getByTitle('開發/說明.md',{exact:true}).click()
  await page.waitForFunction(()=>client.editorView.state.sliceDoc()==='hello')
  assert.equal(await page.getByText('快速筆記',{exact:true}).count(),0)
}
