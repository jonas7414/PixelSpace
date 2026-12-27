// Loopback MCP with ephemeral, synthetic OAuth grants. Never pass site data.
import {webLab,ready,idle,state,send} from './web.mjs'
import assert from 'node:assert/strict'
const lab=await webLab()
async function run(w){
  const page=await lab.pageFor(w)
  const click=async id=>page.locator('#sb-codex #'+id).click()
  const data=()=>w.pipe.calls.filter(c=>c.method==='turn/start').at(-1).p.input[0].text
  const last=page.locator('#log article').last()
  const mode=value=>page.locator('#mode').selectOption(value)
  const stageAt=async where=>{
    await last.getByText('放到筆記…').click()
    await page.locator('[data-at="'+where+'"]').click()
    await page.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('#refresh').disabled)
  }
  const generate=async(query,value)=>{
    w.pipe.answers.push({text:value})
    await send(page,query)
    await page.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('#refresh').disabled)
  }
  let at='MCP'
  try{
    await ready(page)
    await mode('read')
    await click('connect')
    await idle(page)
    assert.equal(await page.locator('#connect').textContent(),'中斷 MCP')
    await page.evaluate(()=>selectText(0,6))
    await click('selection')
    at='selection and contextual isolation'
    await generate('請只檢查該段落','SYNTHETIC_PRIVATE_REPLY')
    assert(data().includes('DEMO_A')&&!data().includes('NEVER_INCLUDE'))
    await generate('上個結果是什麼','MORE')
    assert(data().includes('SYNTHETIC_PRIVATE_REPLY'))
    await page.evaluate(()=>selectText(7,18))
    await generate('看看這裡','OK')
    assert(!data().includes('SYNTHETIC_PRIVATE_REPLY')&&data().includes('TEST_DETAIL'))
    await mode('chat')
    await generate('ordinary chat','PUBLIC_SAMPLE')
    assert(!data().includes('TEST_DETAIL'))
    assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,1)
    await page.reload()
    await ready(page)
    assert.equal((await state(page)).count,1)
    assert(!(await page.locator('#log').textContent()).includes('SYNTHETIC_PRIVATE_REPLY'))
    assert.equal(await page.locator('#connect').textContent(),'中斷 MCP')
    at='direct insert with dry run and rejection'
    await page.evaluate(()=>selectText(6))
    await stageAt('cursor')
    assert.equal(w.edits,0)
    assert.equal(w.dry,1)
    assert(!w.studio.drafts.size)
    await click('keepDraft')
    await page.waitForFunction(()=>!document.querySelector('#sb-codex').shadowRoot.querySelector('#refresh').disabled)
    assert.equal(w.studio.drafts.size,1)
    assert(!JSON.stringify([...w.studio.drafts.values()][0].data).includes('NEVER_INCLUDE'))
    await page.reload()
    await ready(page)
    assert.equal(w.edits,0)
    await click('recoverDraft')
    await page.locator('#inlineDraft').waitFor()
    assert(await page.locator('#inlineDraft').isVisible())
    assert((await page.locator('#inlineDraft').textContent()).includes('PUBLIC_SAMPLE'))
    await click('cancel')
    await click('removeDraft')
    await idle(page)
    assert.equal(w.studio.drafts.size,0)
    await mode('chat')
    at='end of paragraph before numbered list'
    const original=w.text
    w.text='合成首段\n合成續行\n1. 清單一\n2. 清單二'
    await page.evaluate(text=>setDoc(text),w.text)
    await stageAt('after')
    assert.equal(await page.locator('#diff').textContent(),'合成首段\n合成續行\n\nPUBLIC_SAMPLE\n\n1. 清單一\n2. 清單二')
    assert.equal(w.dry,3)
    assert.equal(w.edits,0)
    await click('cancel')
    w.text=original
    await page.evaluate(text=>setDoc(text),w.text)
    at='new page'
    await stageAt('page')
    assert.equal(w.writes,0)
    assert(await page.locator('#proposal').isVisible())
    await click('cancel')
    at='replace selection'
    await page.evaluate(()=>selectText(0,6))
    await stageAt('replace')
    assert.equal(w.edits,0)
    assert.equal(w.dry,4)
    await click('cancel')
    at='read only safe paths'
    await mode('edit')
    for(const name of ['Library/Config','Config','Library/Tools','_private/hidden']){
      const before=w.reads
      await page.locator('#target').fill(name)
      await send(page,'測試')
      await idle(page)
      assert.equal(w.reads,before)
      assert((await state(page)).status.includes('一般筆記'))
    }
    at='untrusted edit, stale and explicit confirm'
    await page.locator('#target').fill('')
    await page.evaluate(()=>selectText(0,6))
    await page.locator('#selection').check()
    const edit=(oldText,newText)=>JSON.stringify({edits:[{oldText,newText}]})
    await generate('這段只修改標題',edit('TEST_DETAIL','outside'))
    assert((await state(page)).status.includes('範圍'))
    assert.equal(w.edits,0)
    await generate('這段只修改標題',edit('DEMO_A','<script>void 0</script>'))
    assert((await state(page)).status.includes('可執行'))
    assert.equal(w.edits,0)
    await generate('這段只修改標題',edit('DEMO_A','DEMO_B'))
    assert.equal(w.edits,0)
    await page.screenshot({path:process.env.LAB+'/'+w.theme+'-preview.png',animations:'disabled'})
    w.rev++
    await click('apply')
    await idle(page)
    assert.equal(w.edits,0)
    assert((await state(page)).status.includes('修改未套用'))
    await generate('這段只修改標題',edit('DEMO_A','DEMO_B'))
    await click('apply')
    await idle(page)
    assert.equal(w.edits,1)
    assert(w.text.startsWith('DEMO_B'))
    assert.equal(w.writes,0)
    assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,1)
    await page.evaluate(text=>setDoc(text),w.text)
    at='undo without immediate write'
    await click('revert')
    await page.locator('#inlineDraft').waitFor()
    assert.equal(w.edits,1)
    await click('apply')
    await idle(page)
    assert.equal(w.edits,2)
    assert(w.text.startsWith('DEMO_A'))
    await page.evaluate(text=>setDoc(text),w.text)
    at='insert at a block, no full-page context'
    await mode('insert')
    await page.evaluate(()=>selectText(3))
    await generate('加入一個區塊','## 文字區塊')
    assert(data().includes('DEMO_A')&&!data().includes('NEVER_INCLUDE'))
    await page.evaluate(()=>setDoc('changed'))
    await page.locator('#inlineDraft').waitFor({state:'detached'})
    assert.equal(w.edits,2)
    assert.equal(w.writes,0)
    at='revoke'
    await click('connect')
    await idle(page)
    assert.equal(await page.locator('#connect').textContent(),'連接 MCP')
    assert.equal(await page.locator('#log [data-private]').count(),0)
    assert(![...w.studio.temporary.values()].some(item=>item.kind==='note'))
    console.log('PASS',w.theme,'mock OAuth restore/revoke, selection isolation, 4 staging paths, untrusted content, conflict, explicit edit + reviewed undo and saved draft')
  }catch(e){
    console.log('FAIL',w.theme,at,e.name,e.message.slice(0,170),await state(page),lab.errors)
    await page.screenshot({path:process.env.LAB+'/'+w.theme+'-note-issue.png'})
    throw e
  }finally{await page.close()}
}
try{
  for(const w of lab.workers)await run(w)
  assert.deepEqual(lab.errors,[])
}finally{await lab.close()}
