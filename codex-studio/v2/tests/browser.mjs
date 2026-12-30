import {webLab,ready,idle,state,send} from './web.mjs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const lab=await webLab()
const file=name=>join(process.env.LAB,name+'.png')
const shadow=(page,fn)=>page.locator('#sb-codex').evaluate((host,f)=>{return host.shadowRoot.querySelector(f)?.textContent},fn)
async function finished(page,n){
  await page.waitForFunction(n=>{
    // Reload may finish before the async fixture has mounted the restored panel.
    const s=document.querySelector('#sb-codex')?.shadowRoot
    return s?.querySelectorAll('article.mine').length===n&&!s.querySelector('.stream')&&!s.querySelector('#new').disabled
  },n)
}
async function test(w){
  const page=await lab.pageFor(w)
  const input=page.locator('#sb-codex section textarea')
  const click=id=>page.locator('#sb-codex #'+id).click()
  const respond=async text=>{await send(page,text);await idle(page)}
  const pick=(id,value)=>page.locator('#sb-codex #'+id).selectOption(value)
  const capture=name=>page.screenshot({path:file(w.theme+'-'+name)})
  const streaming=()=>page.waitForFunction(()=>document.querySelector('#sb-codex').shadowRoot.querySelector('.stream')?.textContent)
  const last=page.locator('#log article').last()
  let stage='open'
  try{
    await ready(page)
    assert.equal((await state(page)).model,'mock-one')
    stage='settings'
    await pick('model','mock-two')
    await pick('speed','deep')
    assert.equal((await state(page)).effort,'xhigh')
    await click('settings')
    await page.locator('#personal').fill('Fixture preferences '+w.theme)
    await pick('length','detail')
    await pick('figureStyle','mono')
    await capture('preferences')
    await click('saveSettings')
    await idle(page)
    await click('new')
    await idle(page)
    assert.equal((await state(page)).effort,'xhigh')
    stage='keyboard'
    await input.fill('/ima')
    await page.locator('#skill-image').waitFor()
    await input.press('Tab')
    assert.equal(await input.inputValue(),'/image ')
    await input.fill('測試')
    await input.dispatchEvent('keydown',{key:'Enter',isComposing:true,keyCode:229})
    assert.equal(w.pipe.total,0)
    await input.press('Shift+Enter')
    assert((await input.inputValue()).includes('\n'))
    stage='sidebar and queue'
    w.pipe.answers.push({text:'這是首輪回答。',delay:1200})
    await send(page,'first')
    await streaming()
    assert.equal((await last.textContent()).length,3)
    await send(page,'queued question')
    await page.locator('#queued').waitFor()
    await click('editQueue')
    assert.equal(await input.inputValue(),'queued question')
    await send(page,'confirmed next')
    await click('min')
    await page.locator('#editor').press('End')
    await page.keyboard.type('still editable')
    assert((await page.locator('#editor').innerText()).includes('still editable'))
    await finished(page,2)
    await click('tab')
    await ready(page)
    assert.equal(w.pipe.total,2)
    const requests=w.pipe.calls.filter(x=>x.method==='turn/start')
    assert.equal(requests[0].p.threadId,requests[1].p.threadId)
    assert.equal(requests[0].p.model,'mock-two')
    assert.equal(requests[0].p.effort,'xhigh')
    assert(!requests[1].p.input[0].text.includes('first'))
    assert(requests[1].p.input[0].text.includes(w.theme))
    stage='history'
    await click('library')
    const actions=page.locator('.session-row select').first()
    await actions.selectOption('title')
    await page.locator('.session-row button').filter({hasText:'Demo chat'}).waitFor()
    await actions.selectOption('pinned')
    await page.locator('.session-row button').filter({hasText:'◆'}).waitFor()
    await page.locator('#findChat').fill('no such title')
    await page.locator('#chatList').getByText('沒有符合的對話。').waitFor()
    await page.locator('#findChat').fill('demo')
    await actions.waitFor()
    await actions.selectOption('archived')
    await actions.waitFor({state:'hidden'})
    await click('archiveTab')
    await actions.selectOption('archived')
    await actions.waitFor({state:'hidden'})
    await click('archiveTab')
    await page.locator('.session-row button').first().click()
    await finished(page,2)
    await page.reload()
    await ready(page)
    assert.equal(await shadow(page,'#topic'),'Demo chat')
    stage='reload while streaming'
    w.pipe.answers.push({text:'唯一回答',delay:1200})
    await send(page,'survive-reload')
    await streaming()
    await page.reload()
    await finished(page,3)
    assert((await last.textContent()).includes('唯一回答'))
    assert.equal(w.pipe.total,3)
    stage='network interruption'
    await page.evaluate(()=>{
      const send=window.fetch
      window.fetch=async(...args)=>{
        const reply=await send(...args)
        if(args[1]?.method==='POST'&&String(args[0]).endsWith('.codex-studio')){
          const payload=JSON.parse(args[1].body)
          if(payload.action==='turn'||(payload.action==='watch'&&window.forcePoll)){
            await reply.body.cancel()
            throw TypeError('simulated interruption after acceptance')
          }
        }
        return reply
      }
    })
    await respond('no-replay')
    assert.equal(w.pipe.total,4)
    assert((await last.textContent()).includes('回覆 4'))
    await page.evaluate(()=>window.forcePoll=true)
    await respond('fallback')
    assert.equal(w.pipe.total,5)
    assert((await last.textContent()).includes('回覆 5'))
    await page.reload()
    await ready(page)
    stage='two tabs'
    const other=await lab.pageFor(w)
    await ready(other)
    await respond('same session but later revision')
    await send(other,'earlier revision')
    await idle(other)
    assert.equal(w.pipe.total,6)
    assert.equal((await other.locator('#sb-codex section textarea').inputValue()),'earlier revision')
    assert((await state(other)).status.includes('變更'))
    await other.close()
    stage='history when reloading before the CLI starts'
    await click('new')
    await idle(page)
    w.pipe.setupDelay=1400
    const count=w.pipe.total
    const accepted=page.waitForResponse(reply=>reply.url().endsWith('.codex-studio')&&reply.headers()['content-type']==='application/x-ndjson')
    await send(page,'pending start')
    await page.waitForFunction(()=>!!document.querySelector('#sb-codex').shadowRoot.querySelector('.stream'))
    await accepted
    assert.equal(w.pipe.total,count)
    await page.reload()
    await finished(page,1)
    assert.equal(w.pipe.total,count+1)
    assert((await shadow(page,'#log')).includes('pending start'))
    w.pipe.setupDelay=0
    await click('library')
    await page.locator('.session-row button').filter({hasText:'Demo chat'}).first().click()
    await finished(page,6)
    stage='temporary'
    await click('temporary')
    await idle(page)
    await respond('do not store')
    await respond('no local memory')
    const temp=w.pipe.calls.filter(x=>x.method==='turn/start').slice(-2)
    assert.equal(temp[0].p.threadId,temp[1].p.threadId)
    assert.notEqual(temp[0].p.threadId,requests[0].p.threadId)
    await page.reload()
    await ready(page)
    assert.equal((await state(page)).count,6)
    assert(!(await shadow(page,'#log')).includes('do not store'))
    stage='profile and mobile'
    await page.locator('#side').click()
    await page.locator('#resizer').press('ArrowRight')
    await page.locator('#side').click()
    for(const [width,height] of [[320,580],[390,844],[820,700],[1024,768],[1680,920]]){
      await page.setViewportSize({width,height})
      const result=await state(page)
      assert(result.overflow<2)
      assert(result.logHeight>40)
      assert(await page.locator('#contextLine').isVisible())
      if(width===390)await capture('mobile')
    }
    await page.evaluate(()=>{
      const style=document.querySelector('#sb-root').style
      style.setProperty('--root-color','#d7e1ee')
      style.setProperty('--root-background-color','#18222d')
      document.documentElement.dataset.psMotion='none'
    })
    await input.focus()
    await capture('dark')
    stage='failed model'
    w.pipe.answers.push({text:'discard',status:'failed'})
    await respond('preserve draft')
    assert.equal(await input.inputValue(),'preserve draft')
    w.pipe.models=w.pipe.models.slice(0,1)
    await click('settings')
    await click('refreshModels')
    await idle(page)
    await click('doneSettings')
    assert.equal((await state(page)).model,'')
    assert(await page.locator('#send').isDisabled())
    await pick('model','mock-one')
    stage='changed bound account'
    w.pipe.uid=randomUUID()
    await respond('bound changed')
    assert.equal((await state(page)).count,0)
    assert.equal(await input.inputValue(),'')
    assert.equal(await page.locator('#personal').inputValue(),'')
    await page.reload()
    await ready(page)
    assert.equal((await state(page)).count,0)
    assert.equal((await state(page)).model,'mock-one')
    w.lang='en'
    await page.reload()
    await ready(page)
    assert.equal(await shadow(page,'#topic'),'New chat')
    await capture('english')
    stage='logout'
    await respond('erase visible')
    const sibling=await page.context().newPage()
    await sibling.goto(page.url())
    await ready(sibling)
    assert.equal((await state(sibling)).count,1)
    await page.locator('#sb-codex summary').first().click()
    await click('logout')
    await idle(page)
    await sibling.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('main[data-next]'))
    assert.equal((await state(sibling)).count,0)
    await sibling.close()
    assert.equal((await state(page)).active,false)
    assert.equal((await state(page)).count,0)
    assert.equal(await input.inputValue(),'')
    const calls=lab.counters.get('post')
    await page.evaluate(()=>document.querySelector('#sb-codex').dispose())
    assert.equal(await page.locator('#sb-codex').count(),0)
    console.log('PASS',w.theme, 'settings, picker, IME, queue, dock, history, refresh, watch, fallback, tabs, temp, layouts, failed model, changed account, logout',calls)
  }catch(e){
    console.error('FAILED',w.theme,stage,e.name,e.message.slice(0,160),await state(page),lab.errors)
    await capture('error')
    throw e
  }finally{await page.close()}
}
try{
  for(const w of lab.workers)await test(w)
  assert.deepEqual(lab.errors,[])
}finally{await lab.close()}
