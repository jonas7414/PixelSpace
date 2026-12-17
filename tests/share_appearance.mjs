import assert from 'node:assert/strict'
import {openShare} from './share.mjs'

export async function appearance(page,browser,pack,shots){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const source='# Project Notes\n\nWelcome **Bold** to the editor\n\n## Release Plan\n\n### Roadmap\n\n> A short quote\n\n- [x] Done\n\n![[附件/image-abcdef.png|90]]\n\n```mermaid\nflowchart LR\n A --> B\n```\n\n| Phase | Status |\n| --- | --- |\n| Preview | Ready |\n\n> [!NOTE] Tip\n> Save your work.\n\n```js\nconst option = "ready"\n```\n\nEnd'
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
    const shot=async(tab,sel,side)=>{
      await tab.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))})
      const r=await tab.locator(sel).first().boundingBox()
      await tab.screenshot({path:shots+pack+side+'.png',clip:{x:r.x-10,y:r.y,width:r.width+20,height:Math.min(770,900-r.y)}})
    }
    if(shots&&!custom)await shot(page,'.sb-line-h1','editor')
    await openShare(page)
    const dialog=page.locator('dialog.ps-share')
    await dialog.locator('[name=images]').check()
    const preview=dialog.locator('article img.diagram')
    await preview.waitFor()
    const vector=await preview.getAttribute('src')
    assert.ok(vector.startsWith('data:image/svg+xml;charset=utf-8,'))
    const svg=decodeURIComponent(vector.split(',')[1])
    assert.match(svg,/<path\b/)
    assert.match(svg,/<text\b/)
    assert.doesNotMatch(svg,/<image\b/)
    await dialog.locator('[type=submit]').click()
    const result=dialog.locator('.ps-share-result input')
    await result.waitFor()
    const visitor=await browser.newPage({viewport:{width:1280,height:900}})
    try{
      const url=await result.inputValue()
      assert.equal(new URL(url).origin,new URL(page.url()).origin)
      await visitor.goto(url)
      await visitor.locator('main h1').waitFor({timeout:10000})
      if(shots&&!custom)await shot(visitor,'main h1','public')
      assert.equal(await visitor.locator('main [data-callout=note] .paper-label').innerText(),'Tip')
      assert.equal(await visitor.locator('main pre .paper-string').textContent(),'"ready"')
      assert.equal(await visitor.locator('main .paper-table').count(),1)
      const layout=(tab,h,t)=>tab.evaluate(([h,t])=>{
        const title=document.querySelector(h).getBoundingClientRect()
        const table=document.querySelector(t).getBoundingClientRect()
        return [table.top-title.top,table.width]
      },[h,t])
      const [y,w]=await layout(page,'.sb-line-h1','.sb-table-widget')
      const [vy,vw]=await layout(visitor,'main h1','main .paper-table')
      console.log(pack,'table offsets and widths',y,vy,w,vw)
      assert.ok(Math.abs(w-vw)<3&&Math.abs(y-vy)<12)
      const got=await styles(visitor,['main h1','main h2','main h3','main blockquote'])
      assert.deepEqual(got,expected)
      const gap=(tab,a,b)=>tab.evaluate(([a,b])=>document.querySelector(b).getBoundingClientRect().top-document.querySelector(a).getBoundingClientRect().top,[a,b])
      const originalGap=await gap(page,'.sb-line-h1','.sb-line-h2')
      const publicGap=await gap(visitor,'main h1','main h2')
      console.log(pack,custom,'typography PASS',originalGap,publicGap)
      assert.ok(Math.abs(originalGap-publicGap)<2)
      assert.ok(await visitor.evaluate(async()=>{
        const old=render(['img',document.querySelector('main img:not(.diagram)').src,'diagram'])
        await old.decode()
        const invalid=['<script/>','<foreignObject/>','<path onclick="noop()"/>','<image href="external"/>','<path fill="url(external)"/>']
        return old.className==='diagram'&&invalid.every(body=>
          chartURL('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">'+body+'</svg>')===null)
      }))
      const chart=visitor.locator('main img.diagram')
      assert.equal(await chart.getAttribute('src'),vector)
      const scale=await chart.evaluate(async img=>{
        await img.decode()
        const w=img.getBoundingClientRect().width
        img.style.transform='scale(4)'
        return img.getBoundingClientRect().width/w
      })
      assert.equal(scale,4)
      if(shots&&!custom)await chart.screenshot({path:shots+pack+'-4x.png'})
      await chart.evaluate(img=>img.style.removeProperty('transform'))
      assert.equal(await visitor.locator('main img:not(.diagram)').evaluate(el=>el.width),90)
      assert.equal(await visitor.locator('main [aria-checked=true]').count(),1)
      await visitor.setViewportSize({width:390,height:844})
      assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      console.log(pack,custom,'image, chart, task, responsive PASS')
    }finally{await visitor.close()}
    await dialog.locator('header button').click()
  }
}
