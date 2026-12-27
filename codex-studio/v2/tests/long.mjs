// Real elapsed-time test. Keep both browser tabs and workers alive, including
// one full idle expiry. No real CLI, account, notes, credentials or model usage.
import {webLab,ready,idle,state,send} from './web.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
const started=performance.now()
const lab=await webLab()
const p=await Promise.all(lab.workers.map(w=>lab.pageFor(w)))
const passes=Number(process.env.SUSTAIN||48)
const pause=Number(process.env.TICK_MS||3000)
const expiry=Number(process.env.IDLE_MS||300000)
try{
  for(const w of lab.workers)w.studio.idle=expiry
  await Promise.all(p.map(ready))
  for(let i=0;i<passes;i++){
    await Promise.all(p.map(async(page,n)=>{
      const w=lab.workers[n]
      const marker=w.theme+'-'+i
      w.pipe.answers.push({text:marker+' '.repeat(200)+'長文字'.repeat(200)})
      await send(page,'test '+marker)
      await idle(page)
      if(i%8===7){await page.reload();await ready(page)}
      const content=await page.locator('#log').textContent()
      assert(content.includes(marker)&&!content.includes(lab.workers[1-n].theme+'-'))
      assert.equal(w.pipe.total,i+1)
      assert(w.studio.active==null)
    }))
    if((i+1)%12===0)console.log('Paired turns',i+1,'resident KiB',Math.round(process.memoryUsage().rss/1024))
    if(i+1<passes)await delay(pause)
  }
  for(const page of p){
    if(passes>20){
      await page.locator('#moreTurns').click()
      await idle(page)
      assert.equal((await state(page)).count,Math.min(passes,40))
    }
    await page.locator('#temporary').click()
    await idle(page)
    await send(page,'ephemeral-context')
    await idle(page)
    await page.locator('#min').click()
  }
  const previous=lab.counters.get('post')
  const cpu=process.cpuUsage()
  await delay(expiry+1500)
  const used=process.cpuUsage(cpu)
  assert.equal(lab.counters.get('post'),previous)
  console.log('Idle ms',expiry,'background requests 0. Harness CPU ms',Math.round((used.user+used.system)/1000))
  await Promise.all(p.map(async(page,n)=>{
    const w=lab.workers[n]
    assert.equal(w.studio.loaded,null)
    await page.locator('#tab').click()
    await ready(page)
    await send(page,'after expiry')
    await idle(page)
    assert((await state(page)).status.includes('到期'))
    assert.equal(w.pipe.total,passes+1)
    await page.reload()
    await ready(page)
    assert(!(await page.locator('#log').textContent()).includes('ephemeral-context'))
    assert.equal((await state(page)).count,Math.min(20,passes))
    await send(page,'resume persistent')
    await idle(page)
    assert.equal(w.pipe.total,passes+2)
    assert(w.pipe.calls.some(x=>x.method==='thread/resume'))
    assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,passes+1)
  }))
  assert.deepEqual(lab.errors,[])
  console.log('PASS long-lived tabs and expiry. Elapsed ms',Math.round(performance.now()-started))
}finally{await lab.close()}
