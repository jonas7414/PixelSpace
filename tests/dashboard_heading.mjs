import assert from 'node:assert/strict'
export {addHubFixtures} from './gestures.mjs'

export async function checkHub(page,open,pack){
  page.setDefaultTimeout(20000)
  const settings=page.locator('.psw-settings')
  const title=settings.getByLabel('首頁標題',{exact:true})
  const subtitle=settings.getByLabel('首頁副標題',{exact:true})
  const edit=async()=>{
    await page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Probe: Settings']))
    await settings.getByText('首頁與外觀',{exact:true}).click()
    await settings.getByLabel('動態效果').waitFor()
  }
  await edit()
  if(pack!=='KnowledgeBase'){
    assert.equal(await title.count(),0)
    assert.equal(await subtitle.count(),0)
    console.log('PASS CorgiSpace settings')
    return
  }
  const save=async(name,description)=>{
    await title.fill(name)
    await subtitle.fill(description)
    await settings.getByText('儲存首頁文字',{exact:true}).click()
    await settings.getByText('首頁文字已儲存。',{exact:true}).waitFor()
    await settings.getByText('關閉',{exact:true}).click()
    await settings.waitFor({state:'detached'})
  }
  const check=async(name,description)=>{
    await page.waitForFunction(([a,b])=>document.querySelector('.jkb-hero h1')?.textContent===a &&
      document.querySelector('.jkb-subtitle')?.textContent===b,[name,description])
  }
  const name='我的 <筆記>', description='開發 & '+ 'X'.repeat(80)
  await save('  '+name+'  ',description)
  await check(name,description)
  await page.reload()
  await check(name,description)
  await page.setViewportSize({width:390,height:844})
  assert(await page.locator('.jkb-hero').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await edit()
  assert.equal(await title.inputValue(),name)
  assert.equal(await subtitle.inputValue(),description)
  await save('','  ')
  await check('PixelSpace','技術筆記與專案知識')
  console.log('PASS PixelSpace heading, reload, mobile and defaults')
}
