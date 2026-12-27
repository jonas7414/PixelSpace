import {webLab,ready,idle,state,send} from './web.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
const rounds=Number(process.env.CYCLES||30)
const report={rounds}
const resources=process.resourceUsage()
const started=performance.now()
const lab=await webLab()
function summary(values){
  const sorted=values.slice().sort((a,b)=>a-b)
  return {n:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)}
}
async function mark(page,text){
  await page.evaluate(value=>{
    const $=q=>document.querySelector('#sb-codex').shadowRoot.querySelector(q)
    const input=$('section textarea')
    input.value=value
    input.dispatchEvent(new Event('input'))
    window.measurement={start:Date.now()}
    const clock=window.measurement
    const existing=new Set($('#log').querySelectorAll('article'))
    const observer=new MutationObserver(()=>{
      const last=$('#log article:last-child')
      if(last&&!existing.has(last)&&!last.classList.contains('mine')&&last.textContent.length&&!clock.first){
        clock.first=Date.now()
        requestAnimationFrame(()=>clock.frame??=Date.now())
      }
      const latestMine=Array.from($('#log').querySelectorAll('article.mine')).at(-1)
      if(latestMine&&!existing.has(latestMine)){
        clock.mine??=Date.now()
      }
      if(clock.first&&!$('#new').disabled){
        clock.end=Date.now()
        observer.disconnect()
      }
    })
    const ui=document.querySelector('#sb-codex').shadowRoot
    observer.observe(ui,{subtree:true,attributes:true,characterData:true,childList:true})
    $('#send').click()
  },text)
  await idle(page)
  await page.waitForFunction(()=>window.measurement.frame&&window.measurement.end)
  return await page.evaluate(()=>window.measurement)
}
async function run(w){
  const series={own:[],first:[],frame:[],bridge:[],end:[],restore:[],legacy:[]}
  let completed=0
  let page
  try{
    w.legacy=true
    w.pipe.delay=110
    page=await lab.pageFor(w)
    await idle(page)
    for(let n=0;n<rounds;n++){
      const value=await mark(page,'demo-v1-'+n)
      assert(value.first-value.start>=w.pipe.delay)
      series.legacy.push(value.first-value.start)
    }
    w.legacy=false
    await page.reload()
    await ready(page)
    const baseline=w.pipe.total
    assert.equal((await state(page)).count,0)
    for(let i=0;i<rounds;i++){
      const question=w.theme+'-'+i
      w.pipe.answers.push({text:'有效 '+question,delay:110})
      const m=await mark(page,question)
      series.own.push(m.mine-m.start)
      series.first.push(m.first-m.start)
      series.frame.push(m.frame-m.start)
      series.bridge.push(m.frame-w.pipe.chunks.at(-1))
      series.end.push(m.end-m.start)
      const before=performance.now()
      await page.reload()
      await ready(page)
      series.restore.push(Math.round(performance.now()-before))
      const text=await page.locator('#log').textContent()
      assert(text.includes(question)&&!text.includes(w.theme==='pixel'?'corgi-':'pixel-'))
      assert.equal(await page.locator('#log .mine').filter({hasText:new RegExp('^'+question+'$')}).count(),1)
      assert.equal((await state(page)).count,Math.min(2*i+1,20))
      w.pipe.answers.push({hold:true,text:'暫停測試'})
      await send(page,'stop-'+i)
      await page.waitForFunction(()=>document.querySelector('#sb-codex').shadowRoot.querySelector('.stream')?.textContent)
      await page.locator('#stop').click()
      await idle(page)
      assert.equal(await page.locator('#log article').last().textContent(),'已停止。')
      assert.equal(w.pipe.total,baseline+2*(i+1))
      completed++
      if(completed%10===0)console.log(w.theme,completed,'cycles')
    }
    const data=await w.studio.handle([w.base,w.user],{action:'status',studio:2,restore:true})
    assert.equal(data.session.revision,2*rounds)
    assert.equal(w.store.list(data.binding).rows.length,1)
    const db=w.store.db
    assert.equal(db.prepare("select count(*) n from turns where status='completed'").get().n,rounds)
    assert.equal(db.prepare("select count(*) n from turns where status='interrupted'").get().n,rounds)
    const size=db.prepare('pragma page_count').get().page_count*db.prepare('pragma page_size').get().page_size
    const numbers=Object.fromEntries(Object.entries(series).map(([k,v])=>[k,summary(v)]))
    report[w.theme]={completed,bytes:size,ms:numbers}
    console.log(w.theme,JSON.stringify(report[w.theme]))
    await page.close()
  }catch(e){
    console.error('Interrupted',w.theme,completed,e.name,e.message.slice(0,180),page&&await state(page).catch(()=>({})))
    throw e
  }
}
try{
  const checks=await Promise.allSettled(lab.workers.map(run))
  assert.deepEqual(lab.errors,[])
  for(const result of checks)if(result.status==='rejected')throw result.reason
  const end=process.resourceUsage()
  report.wrapper={elapsedMs:Math.round(performance.now()-started),
    userMs:Math.round((end.userCPUTime-resources.userCPUTime)/1000),systemMs:Math.round((end.systemCPUTime-resources.systemCPUTime)/1000),
    maxRSSKiB:end.maxRSS}
  writeFileSync(join(process.env.LAB,'soak-results.json'),JSON.stringify(report,null,2))
  console.log('PASS two simultaneous isolated Spaces',JSON.stringify(report.wrapper))
}finally{await lab.close()}
