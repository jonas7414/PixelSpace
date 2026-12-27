import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {proposeDiagram} from './page-fixture.mjs'
import {send,idle} from './web.mjs'

const flow=i=>'flowchart TD\n A[輸入'+i+'] --> B{驗證}\n B -->|通過| C[完成]\n B -->|失敗| D[停止]'
const revised=i=>flow(i).replace('D[停止]','A')
const fence=text=>'```mermaid\n'+text+'\n```'
export const pageDoc=i=>'AAA'+i+' synthetic note\n\n# 建置\n\n'+fence(flow(i))+'\n\n'+fence(flow(i))+'\n\n# 結尾\n\nKEEP-'+i+'\n'
export async function realPages({page,q,i,worker,file,untouched,other,open,oneShot,mark}){
  const read=path=>readFileSync(path,'utf8')
  const out=process.env.LAB,stats=[]
  const checked=async()=>page.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('#refresh').disabled)
  const reload=async()=>{
    await page.reload()
    await page.waitForFunction(()=>window.client?.clientSystem?.scriptsLoaded)
    await page.locator('.ps-writing').first().waitFor({state:'attached'})
    if(process.env.PAGE_CHECK_TOOL==='1')await oneShot()
    await open()
  }
  mark('page diagnostic')
  await send(page,'測試 MCP')
  await idle(page)
  assert((await q('notice').textContent()).includes('沒有寫入'))
  assert.equal(read(file),pageDoc(i))
  let doc=pageDoc(i)
  if(process.env.STUDIO_PAGE_LIVE==='1'&&(!process.env.PAGE_LIVE_INDEX||Number(process.env.PAGE_LIVE_INDEX)===i)){
    mark('live synthetic diagram')
    await (await import('./page-live-flow.mjs')).livePreview({worker,page,i,q,doc})
    assert.equal(read(file),doc)
    assert.equal(read(untouched),other)
  }
  for(let n=0;n<Number(process.env.STUDIO_PAGE);n++){
    const from=n%2?revised(i):flow(i),to=n%2?flow(i):revised(i)
    const start=doc.indexOf('```'),end=doc.indexOf('\n\n# 結尾')
    const next=doc.slice(0,doc.lastIndexOf(from))+to+doc.slice(doc.lastIndexOf(from)+from.length)
    mark('page select '+n)
    await q('mode').selectOption('page')
    await q('pageIntent').selectOption('edit')
    await page.evaluate(([start,end])=>client.editorView.dispatch({selection:{anchor:start,head:end}}),[start,end])
    const before=Date.now()
    worker.pipe.pageRuns.push(proposeDiagram({expected:from,content:to}))
    await send(page,'只改第二張流程圖')
    await q('pageApproval').waitFor()
    const summary=await q('pageList').textContent()
    assert(!summary.includes('KEEP-')&&!summary.includes('建置')&&!summary.includes('AAA'))
    assert.equal(await q('pageList').locator('details').count(),2)
    assert.equal(read(file),doc)
    mark('page preview '+n)
    await q('pageAllow').click()
    await checked()
    assert(await q('proposal').isVisible())
    assert.equal(await q('inlineDraft').locator('figure img').count(),2)
    assert.equal(read(file),doc)
    assert.equal(await page.evaluate(()=>client.editorView.state.sliceDoc()),doc)
    const preview=Date.now()
    if(!n)await page.screenshot({path:join(out,'page-'+i+'-verified.png'),animations:'disabled'})
    mark('page apply '+n)
    await q('apply').click()
    await idle(page)
    assert((await q('notice').textContent()).includes('已核對'))
    assert.equal(read(file),next)
    assert.equal(read(untouched),other)
    stats.push({preview:preview-before,save:Date.now()-preview})
    doc=next
    mark('page reload '+n)
    await reload()
    mark('page sync '+n)
    await page.waitForFunction(expected=>client.editorView.state.sliceDoc()===expected,doc,{timeout:20000})
    mark('page restored chat '+n)
    assert.equal(await q('log').locator('article.mine').count(),1)
    assert.equal(await q('proposal').isVisible(),false)
    if((n+1)%10===0)console.log('Verified page and reload',i,n+1)
  }
  console.log('PASS real SB',i,'page MCP approval, identical diagrams, dry-run and verified disk',JSON.stringify(stats))
  return doc
}