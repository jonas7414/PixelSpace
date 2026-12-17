import assert from 'node:assert/strict'
import {openShare} from './share.mjs'

export async function appearance(page,browser,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const source='# 標題\n\n測試 **Bold**\n\n## 第二層\n\n### 第三層\n\n> 引用\n\n- [x] 完成\n\n![[附件/image-abcdef.png|90]]\n\n```mermaid\nflowchart LR\n A --> B\n```\n\nEnd'
  const styles=(tab,selectors)=>tab.evaluate(selectors=>selectors.map(selector=>{
    const node=document.querySelector(selector),s=getComputedStyle(node)
    return [s.fontFamily,s.fontSize,s.lineHeight,s.fontWeight,s.color,Math.round(node.getBoundingClientRect().width)]
  }),selectors)
  await page.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:text.length}})
  },source)
  await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  for(const custom of [false,true]){
    if(custom)await page.evaluate(()=>{
      const col=document.querySelector('#sb-editor')
      col.style.setProperty('--ps-typeface','"Noto Serif TC", Georgia, serif')
      col.style.setProperty('--ps-text-size','21px')
    })
    const expected=await styles(page,['.sb-line-h1','.sb-line-h2','.sb-line-h3','.sb-line-blockquote'])
    await openShare(page)
    const dialog=page.locator('dialog.ps-share')
    await dialog.locator('[name=images]').check()
    await dialog.locator('article img').nth(1).waitFor()
    await dialog.locator('[type=submit]').click()
    const result=dialog.locator('.ps-share-result input')
    await result.waitFor()
    const visitor=await browser.newPage({viewport:{width:1280,height:900}})
    try{
      const url=await result.inputValue()
      assert.equal(new URL(url).origin,new URL(page.url()).origin)
      await visitor.goto(url)
      await visitor.locator('main h1').waitFor({timeout:10000})
      const got=await styles(visitor,['main h1','main h2','main h3','main blockquote'])
      assert.deepEqual(got,expected)
      const gap=(tab,a,b)=>tab.evaluate(([a,b])=>document.querySelector(b).getBoundingClientRect().top-document.querySelector(a).getBoundingClientRect().top,[a,b])
      const originalGap=await gap(page,'.sb-line-h1','.sb-line-h2')
      const publicGap=await gap(visitor,'main h1','main h2')
      console.log(pack,custom,'typography PASS',originalGap,publicGap)
      assert.ok(Math.abs(originalGap-publicGap)<2)
      assert.equal(await visitor.locator('main img.diagram').count(),1)
      assert.equal(await visitor.locator('main img:not(.diagram)').evaluate(el=>el.width),90)
      assert.equal(await visitor.locator('main [aria-checked=true]').count(),1)
      await visitor.setViewportSize({width:390,height:844})
      assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      console.log(pack,custom,'image, chart, task, responsive PASS')
    }finally{await visitor.close()}
    await dialog.locator('header button').click()
  }
}
