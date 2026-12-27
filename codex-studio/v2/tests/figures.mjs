import {webLab,ready,idle,state,send} from './web.mjs'
import {png} from './fixture.mjs'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const fence=(kind,text)=>'```'+kind+'\n'+text+'\n```'
const flow=s=>fence('mermaid',s)
const label='建立任務、檢查依賴與保留輸出'
const samples=[]
for(let i=0;i<5;i++){
  const variants=['TD','LR','RL','BT','TB']
  samples.push(
    ['flow',flow('flowchart '+variants[i]+'\n  A["'+label+' '+i+'"] --> B[檢查]\n  B --> C[發布]')],
    ['sequence',flow('sequenceDiagram\n  participant U as 使用者\n  participant S as 服務\n  U->>S: 送出請求 '+i+'\n  S-->>U: 結果')],
    ['mindmap',flow('mindmap\n  root((專案 '+i+'))\n    分析\n      需求\n    執行')],
    ['gantt',flow('gantt\n  dateFormat YYYY-MM-DD\n  section 專案\n  規劃 :a1, 2026-01-0'+(i+1)+', 3d\n  開發 :a2, after a1, 5d')],
    ['svg',fence('svg','<svg viewBox="0 0 760 280"><rect x="10" y="18" width="740" height="230" fill="#e0f2fe" rx="18"/><text x="380" y="140" text-anchor="middle" font-size="27">'+label+' '+i+'</text></svg>')],
    ['html-diagram',fence('html-diagram','<style>.grid{display:grid;grid-template-columns:1fr 80px 1fr;gap:12px;text-align:center;padding:32px;color:#1e293b}.step{background:#eff6ff;border:2px solid #2563eb;border-radius:14px;padding:24px}</style><div class="grid" data-height="180"><div class="step">輸入 '+i+'</div><div>→</div><div class="step">輸出</div></div>')]
  )
}
const negatives=[
  fence('mermaid','not a diagram'),
  fence('svg','<svg viewBox="0 0 200 200"><script>window.studioInjection=true</script></svg>'),
  fence('svg','<svg viewBox="0 0 100 100" onload="window.studioInjection=true"></svg>'),
  fence('html-diagram','<div style="background:url(https://invalid.example/test)">X</div>'),
  fence('html-diagram','<iframe src="https://invalid.example"></iframe>'),
  fence('svg','<svg viewBox="0 0 9000 9000"></svg>'),
]
const lab=await webLab()
const summary=[]
async function run(w){
  const page=await lab.pageFor(w,w.theme==='pixel'?1290:390,w.theme==='pixel'?880:844)
  try{
    await ready(page)
    async function generate(text,query='Diagram test'){
      w.pipe.answers.push({text})
      await send(page,query)
      await idle(page)
      const group=page.locator('#log article').last()
      await group.scrollIntoViewIfNeeded()
      await page.waitForFunction(()=>{
        const root=document.querySelector('#sb-codex').shadowRoot
        const box=root.querySelector('#log article:last-child .viz')
        return box&&(box.querySelector('img,.movie')||box.dataset.invalid)
      })
      return group
    }
    for(const [kind,text] of samples){
      const result=await generate(text)
      const valid=await result.locator('.viz img').count()
      if(!valid)console.log('UNRENDERED',w.theme,kind)
      const fit=await result.locator('.viz').evaluate(el=>el.scrollWidth<=el.clientWidth+1)
      summary.push({space:w.theme,kind,valid:!!valid,fit})
      if(!fit)console.log('overflow',kind)
    }
    const last=page.locator('#log article').last()
    const downloads=[]
    for(const type of ['SVG','PNG']){
      const waiter=page.waitForEvent('download')
      await last.getByRole('button',{name:type,exact:true}).click()
      const item=await waiter
      const bytes=readFileSync(await item.path())
      if(type==='PNG'){
        assert.equal(bytes.readUInt32BE(16),2160)
        assert(bytes.readUInt32BE(20)>0)
      }
      downloads.push(bytes.length)
    }
    await last.locator('.viz img').click()
    await page.locator('#expandFigure').getByText('前後對照').click()
    assert.equal(await page.locator('#expandFigure img').count(),2)
    await page.keyboard.press('Escape')
    await page.locator('#expandFigure').waitFor({state:'hidden'})
    await last.getByText('續改').click()
    await generate(samples[5][1],'同一張圖改為藍色')
    const p=w.pipe.calls.filter(x=>x.method==='turn/start').at(-1).p
    assert((await last.locator('.legend').textContent()).includes('第 2 版'))
    assert(p.input[0].text.includes('figure')&&p.input[0].text.includes('grid'))
    for(const invalid of negatives){
      const result=await generate(invalid+'\n\n'+samples[4][1])
      const good=result.locator('.viz').last()
      await good.scrollIntoViewIfNeeded()
      await good.locator('img').waitFor()
      assert.equal(await result.locator('.viz[data-invalid]').count(),1)
      assert.equal(await result.locator('.viz pre').count(),2)
    }
    assert(!await page.evaluate(()=>window.studioInjection))
    const script=fence('js-animation','function draw(t){ctx.fillStyle="#11aa88";ctx.fillRect(0,0,width,height);ctx.fillText(String(t),300,200)}')
    const movie=await generate(script)
    assert.equal(await page.locator('iframe').count(),0)
    await movie.locator('.movie button').click()
    const player=page.locator('dialog.jes-animation-player')
    await player.locator('iframe').waitFor()
    assert.equal(await player.locator('iframe').getAttribute('sandbox'),'allow-scripts')
    await page.keyboard.press('Escape')
    await player.waitFor({state:'hidden'})
    w.pipe.answers.push({png})
    await send(page,'/image simple icon')
    await idle(page)
    await last.locator('.viz img').waitFor()
    assert.equal(await page.evaluate(()=>attachmentRequests),0)
    await last.getByText('插入附件').click()
    await idle(page)
    assert.equal(await page.evaluate(()=>attachmentRequests),1)
    await last.getByText('續改').click()
    w.pipe.answers.push({png})
    await send(page,'/image make it blue')
    await idle(page)
    const reference=w.pipe.calls.filter(x=>x.method==='turn/start').at(-1).p
    assert.equal(reference.input[1]?.type,'image')
    assert.equal(reference.input[1].url,'data:image/png;base64,'+png)
    await page.reload()
    await ready(page)
    await last.locator('.viz img').waitFor()
    assert((await last.locator('.legend').textContent()).includes('第 2 版'))
    console.log(w.theme,'two downloads, animation, reference and restored image',downloads)
    console.log(w.theme,'valid',summary.filter(s=>s.space===w.theme&&s.valid).length,'of',samples.length)
  }catch(e){
    console.log('Failed',w.theme,e.name,e.message.slice(0,130),await state(page))
    await page.screenshot({path:join(process.env.LAB,w.theme+'-issue.png')})
    throw e
  }finally{await page.close()}
}
try{
  const done=await Promise.allSettled(lab.workers.map(run))
  assert.deepEqual(lab.errors,[])
  for(const record of done)if(record.status==='rejected')throw record.reason
  writeFileSync(join(process.env.LAB,'figures.json'),JSON.stringify(summary))
  assert(summary.every(s=>s.valid&&s.fit))
  console.log('PASS',summary.length,'rendered fixtures,',negatives.length*2,'isolated bad diagrams')
}finally{await lab.close()}
