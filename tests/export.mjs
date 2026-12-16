// Playwright Chromium, disposable local Space with 開發/附件/test.png.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
export async function checkExport(p,out) {
  assert.equal(new URL(p.url()).hostname,'127.0.0.1')
  const fence=String.fromCharCode(96).repeat(3)
  const source=['# 範例','','- [x] 已完成','- [ ] 待辦事項','','![[開發/附件/test.png|60%]]',
    '','![本機](附件/test.png)','','![遠端](https://example.invalid/test.png)','',
    String.fromCharCode(36)+'{3456 + 1234}','','| 第一欄 | 第二欄 |','| --- | --- |','| abc | xyz |','',fence+'mermaid','flowchart TD',' A --> B',fence,
    '',fence+'js','const n = 1',fence,'','[[Other]]','','[網站](https://example.com)','',
    '<script>window.bad=true</script>','','普通文字\n\n'.repeat(45),'last paragraph'].join('\n')
  await p.route('https://example.invalid/**',r=>r.abort())
  await p.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:0}})
  },source)
  const dlg=p.locator('dialog.ps-export')
  async function open() {
    await p.locator('[title="更多格式與設定"]').click()
    await p.locator('[title="匯出 PDF 或 HTML"]').click()
    await dlg.waitFor({timeout:5000})
  }
  const submit=dlg.locator('button[type=submit]')
  await open()
  await dlg.locator('[name=format]').selectOption('HTML')
  assert.equal(await dlg.locator('[name=paper]').isVisible(),false)
  await dlg.locator('[name=filename]').fill('測試文件')
  const download=p.waitForEvent('download',{timeout:8000})
  await submit.click()
  const d=await download
  assert.equal(d.suggestedFilename(),'測試文件.html')
  await d.saveAs(out+'.html')
  const html=fs.readFileSync(out+'.html','utf8')
  assert.ok(!html.includes('<script>') && !html.includes('.fs/'))
  const page=await p.context().browser().newPage()
  try {
    await page.context().setOffline(true)
    await page.setContent(html)
    const check=async()=>{
      assert.equal(await page.locator('input:checked').count(),1)
      assert.equal(await page.locator('input:disabled').count(),2)
      assert.equal(await page.locator('table').count(),1)
      assert.equal(await page.locator('img').count(),3)
      assert.ok(await page.evaluate(()=>Array.from(document.images).every(i=>i.naturalWidth>0 && i.src.startsWith('data:'))))
      assert.equal(await page.locator('img').first().evaluate(i=>i.style.width),'60%')
    }
    await check()
    assert.ok(!html.includes('4690') && !html.includes('example.invalid'))
    console.log('offline HTML PASS')
    await open()
    await dlg.locator('[name=paper]').selectOption('Letter')
    await dlg.locator('[name=scale]').selectOption('90')
    await p.evaluate(()=>{
      const obs=new MutationObserver(()=>{
        const frame=document.querySelector('.ps-export iframe')
        if (!frame) return
        obs.disconnect()
        frame.addEventListener('load',()=>{
          frame.contentWindow.print=()=>{frame.dataset.printed='yes'}
        },{capture:true})
      })
      obs.observe(document.body,{subtree:true,childList:true})
    })
    await submit.click()
    const frame=dlg.locator('iframe[data-printed=yes]')
    await frame.waitFor({state:'attached',timeout:7000})
    const doc=await frame.getAttribute('srcdoc')
    assert.ok(doc.includes('font-size:90%'))
    await page.setContent(doc)
    await check()
    await page.pdf({path:out+'.pdf',preferCSSPageSize:true,printBackground:true})
    const text=execFileSync('pdftotext',[out+'.pdf','-'],{encoding:'utf8'})
    assert.ok(text.includes('待辦事項') && text.includes('last paragraph') && !text.includes('匯出格式'))
    assert.ok(text.split('\f').length>=3)
    assert.ok(fs.readFileSync(out+'.pdf','latin1').includes('/MediaBox [0 0 612 792]'))
    console.log('print path, PDF text, Letter size and pagination PASS')
    await frame.evaluate(f=>f.contentWindow.dispatchEvent(new Event('afterprint')))
    await dlg.waitFor({state:'hidden'})
    assert.equal(await p.evaluate(()=>client.editorView.state.doc.toString()),source)
    await open()
    await dlg.getByText('取消',{exact:true}).click()
    assert.equal(await p.evaluate(()=>client.editorView.state.doc.toString()),source)
    await open()
    await p.setViewportSize({width:390,height:740})
    assert.ok(await dlg.evaluate(d=>d.clientWidth>=d.scrollWidth))
    await dlg.locator('[name=format]').selectOption('HTML')
    await dlg.locator('[name=images]').uncheck()
    await dlg.locator('[name=heading]').uncheck()
    const minimal=p.waitForEvent('download')
    await submit.click()
    const compact=fs.readFileSync(await (await minimal).path(),'utf8')
    assert.ok(!compact.includes('data:image/png') && !compact.includes('<h1>說明</h1>'))
    await open()
    await p.evaluate(()=>client.editorView.dispatch({changes:{from:0,insert:'changed '}}))
    await submit.click()
    await dlg.getByText(/筆記已變更/).waitFor()
    await p.keyboard.press('Escape')
    await dlg.waitFor({state:'hidden'})
    console.log('mobile, options, cancel and stale guard PASS')
  } finally {await page.close()}
}
