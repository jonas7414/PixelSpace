import {webLab,ready,idle,state,send} from './web.mjs'
import {enablePages,proposeDiagram} from './page-fixture.mjs'
import {pageDoc} from './page-silverbullet.mjs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const lab=await webLab()
const rounds=Number(process.env.PAGE_ROUNDS||30)
const metrics=[]
// Deterministic parser fixture for failure and stress cases. The real parser
// and CodeMirror are covered separately in STUDIO_PAGE silverbullet.mjs.
async function setup(page){
  await ready(page)
  await page.evaluate(()=>{
    const old=client.clientSystem.localSyscall
    const space=client.space={
      readDocument:async name=>({data:new TextEncoder().encode(space[name]||JSON.stringify({
        format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[]},{name:'Project',tasks:[]}]})),meta:{perm:'rw'}}),
      writeDocument:async(name,data)=>{space[name]=new TextDecoder().decode(data)}
    }
    client.clientSystem.localSyscall=async(name,args)=>{
      if(name==='space.listPages')return [{name:'Folder/A'},{name:'Folder/Config'},{name:'Library/HIDDEN'},{name:'Other/B'}]
      if(name!=='markdown.parseMarkdown')return old(name,args)
      const doc=args[0],children=[]
      for(const m of doc.matchAll(/(?:^|\n\n)([^\n](?:[^\n]|\n(?!\n))*)/g)){
        const value=m[1].trimEnd(),from=m.index+(m[0].startsWith('\n')?2:0)
        const type=value.startsWith('```')?'FencedCode':value.startsWith('#')?'ATXHeading1':
          value.startsWith('- ')?'BulletList':value.startsWith('|')?'Table':'Paragraph'
        children.push({type,from,to:from+value.length,
          children:type==='FencedCode'?[...value.matchAll(/^```/gm)].map(()=>({type:'CodeMark'})):[]})
      }
      return {children}
    }
  })
}
function pct(data,p){return data.slice().sort((a,b)=>a-b)[Math.ceil(p*data.length)-1]}
const stat=data=>({p50:pct(data,.5),p95:pct(data,.95)})
async function run(w,i){
  enablePages(w.pipe)
  const page=await lab.pageFor(w)
  const ui=page.locator('#sb-codex'),q=name=>ui.locator('#'+name)
  const click=async id=>q(id).click()
  const action=async value=>q('pageIntent').selectOption(value)
  const refresh=async()=>page.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('#refresh').disabled)
  const allow=async()=>{await click('pageAllow');await refresh()}
  const start=async(text='test draft')=>{await send(page,text);await q('pageApproval').waitFor()}
  const set=async(text,a=0,b=text.length)=>{
    w.text=text
    await page.evaluate(([text,a,b])=>{setDoc(text);selectText(a,b)},[text,a,b])
  }
  const logs=()=>w.pipe.ledger.length
  const textbox=ui.locator('section textarea')
  const blockScript=(content,op='replace')=>async (call,record)=>{
    const {blocks}=await call('note_outline')
    const ref=blocks[0].ref
    record.sample=(await call('read_block',{ref})).text
    await call('propose_patch',{ref,op,content})
    return 'test preview'
  }
  let step='connect'
  const durations=[],checks=[],saves=[],loadTimes=[]
  try{
    await setup(page)
    await q('mode').selectOption('page')
    assert.equal(await q('pageRange').inputValue(),'selection')
    await click('connect')
    await idle(page)
    await click('pageTest')
    await idle(page)
    assert((await state(page)).status.includes('沒有寫入'))
    assert.equal(w.writes+w.edits+w.reads,0)
    await send(page,'測試 MCP')
    await idle(page)
    assert.equal(logs(),0)
    step='no selection'
    await send(page,'no selection')
    await idle(page)
    assert.equal(logs(),0)
    assert((await state(page)).status.includes('選取'))
    step='review and cancel'
    await set('PRIVATE_HEADING\n\n中文選取\n\nNEVER_INCLUDE',17,21)
    await start()
    assert(!(await q('pageList').textContent()).includes('NEVER_INCLUDE'))
    await click('pageBack')
    await idle(page)
    assert.equal(logs(),0)
    step='changed selection'
    await start()
    await page.evaluate(()=>selectText(0,2))
    await allow()
    assert.equal(logs(),0)
    step='partial fence and unsafe selection'
    for(const [text,end] of [['```mermaid\nflowchart TD\n A-->B\n```',15],['```mermaid\nsome text',12],['password = EXAMPLE_ONLY',23]]){
      await set(text,0,end)
      await send(page,'skip')
      await idle(page)
    }
    assert.equal(logs(),0)
    step='bounded read'
    const sample='原文片段'+i
    const full='# Hidden heading\n\n'+sample+'\n\nNEVER_INCLUDE'
    await set(full,full.indexOf(sample),full.indexOf(sample)+sample.length)
    w.pipe.pageRuns.push(async(call,record)=>{
      assert.deepEqual(record.offered,['note_outline','read_block'])
      const {blocks}=await call('note_outline')
      assert.equal(blocks.length,1)
      assert.equal(blocks[0].section,undefined)
      const b=await call('read_block',{ref:blocks[0].ref})
      assert.equal(b.text,sample)
      assert(!record.prompt.includes(sample))
      return '{"proposal":{"op":"delete"}}'
    })
    await start()
    await allow()
    assert.equal(w.dry,0)
    assert.equal(await q('log').locator('.pageCites button').count(),1)
    assert.equal(await q('proposal').isVisible(),false)
    step='pick a single block in a multi-block scope'
    await set('# Confidential heading\n\nTarget\n\nOutside')
    w.pipe.pageRuns.push(async call=>{
      const {blocks}=await call('note_outline')
      assert.equal(blocks.length,1)
      assert.equal(blocks[0].section,undefined)
      assert.equal((await call('read_block',{ref:blocks[0].ref})).text,'Target')
      return 'verified'
    })
    await start()
    const one=q('pageList').locator('details').nth(1)
    await one.locator('summary').click()
    await one.locator('button').click()
    assert.equal(await q('pageList').locator('details').count(),1)
    assert(!(await q('pageList').textContent()).includes('Confidential'))
    await allow()
    step='section and sources'
    w.sources={Source:'source excerpt '+i,'Library/Config':'EXCLUDED',Config:'EXCLUDED'}
    await set('# One\n\nA\n\n# Two\n\nB',3,3)
    await q('pageRange').selectOption('section')
    await click('pageSources')
    await q('pageQuery').fill('Folder/')
    await click('pageFind')
    await idle(page)
    assert.equal(await q('sourceResults').textContent(),'Folder/A')
    await q('pageQuery').fill('source')
    await click('pageFind')
    await idle(page)
    assert.equal(await q('sourceResults').locator('button').count(),1)
    await q('sourceResults').locator('button').click()
    await idle(page)
    await q('sourceResults').locator('button').click()
    w.pipe.pageRuns.push(async call=>{
      const res=await call('search_sources',{query:'excerpt'})
      assert.equal(res.excerpts.length,1)
      assert.equal(res.excerpts[0].text,'source excerpt '+i)
      return 'source'
    })
    await start()
    assert(!(await q('pageList').textContent()).includes('Two'))
    await allow()
    assert((await q('log').textContent()).includes('Source'))
    step='changed source after scope review'
    const sent=logs()
    await start()
    w.sources.Source='new material '+i
    await allow()
    assert.equal(logs(),sent)
    assert((await state(page)).status.includes('來源已變更'))
    await q('sourceList').locator('button').click()
    await click('pageSources')
    await q('pageRange').selectOption('selection')
    step='project draft'
    await action('tasks')
    await set('Task '+i)
    const task=async call=>{
      const ref=(await call('note_outline')).blocks[0].ref
      await call('read_block',{ref})
      await call('propose_tasks',{ref,titles:['Build '+i,'Build '+i]})
      return 'pending'
    }
    w.pipe.pageRuns.push(task)
    await start()
    await allow()
    const board=()=>page.evaluate(()=>client.space['Library/DashboardData/tasks.json'])
    assert.equal(await board(),undefined)
    await q('log').locator('.pageTask').last().click()
    const dialog=page.locator('dialog.pt-dialog')
    await dialog.waitFor()
    await dialog.locator('select[aria-label="所屬專案"]').selectOption('1')
    assert.equal(await board(),undefined)
    await dialog.locator('[type=submit]').click()
    await dialog.waitFor({state:'hidden'})
    const saved=JSON.parse(await board())
    assert.equal(saved.projects[1].tasks[0].label,'Build '+i)
    assert.equal(w.edits+w.dry+w.writes,0)
    step='duplicate project draft'
    w.pipe.pageRuns.push(task)
    await start()
    await allow()
    await q('log').locator('.pageTask').last().click()
    await dialog.waitFor()
    await dialog.locator('select[aria-label="所屬專案"]').selectOption('1')
    await dialog.locator('[type=submit]').click()
    assert((await dialog.locator('[role=alert]').textContent()).includes('相同待辦'))
    await dialog.getByText('取消').click()
    assert.deepEqual(JSON.parse(await board()),saved)
    step='preview conflict'
    await action('edit')
    await set('相同段落\n\n相同段落',6,10)
    w.pipe.pageRuns.push(blockScript('建議文字'))
    await start()
    await allow()
    assert(await q('proposal').isVisible())
    w.rev++
    await click('apply')
    await refresh()
    assert.equal(w.edits,0)
    assert((await state(page)).status.includes('變更'))
    await click('cancel')
    step='permission revoked before apply'
    w.pipe.pageRuns.push(blockScript('只改這裡'))
    await start()
    await allow()
    assert(await q('proposal').isVisible())
    await page.evaluate(()=>{client.editorView.state.readOnly=true})
    await click('apply')
    await refresh()
    assert.equal(w.edits,0)
    assert((await state(page)).status.includes('唯讀'))
    await page.evaluate(()=>{client.editorView.state.readOnly=false})
    await click('cancel')
    step='tampered preview'
    w.wrongDiff=true
    w.pipe.pageRuns.push(blockScript('只改這裡'))
    await start()
    await allow()
    assert(!await q('proposal').isVisible())
    w.wrongDiff=false
    step='invalid chart'
    const diagram='```mermaid\nflowchart TD\n A-->B\n```'
    await set(diagram)
    const dry=w.dry
    w.pipe.pageRuns.push(blockScript('flowchart TD\n click A "https://invalid.example"'))
    await start()
    await allow()
    assert.equal(w.dry,dry)
    assert(!await q('proposal').isVisible())
    step='insert all diagram kinds'
    await set('段落')
    for(const [kind,body] of [
      ['sequence','sequenceDiagram\n participant U as 使用者\n participant S as 服務\n U->>S: 請求\n S-->>U: 結果'],
      ['mindmap','mindmap\n  root((專案))\n    分析\n    執行'],
      ['gantt','gantt\n dateFormat YYYY-MM-DD\n section 專案\n 規劃 :a1, 2026-01-01, 3d\n 開發 :a2, after a1, 5d'],
      ['svg','<svg viewBox="0 0 300 100"><rect x="1" y="1" width="295" height="96" fill="#eff6ff"/></svg>'],
      ['html-diagram','<div style="padding:16px;color:#2563eb">步驟一</div>']
    ]){
      step='insert '+kind
      await q('pageInsert').selectOption(kind)
      w.pipe.pageRuns.push(blockScript(body,'insert_after'))
      await start('測試新增'+kind)
      await allow()
      assert.equal(await q('inlineDraft').locator('img').count(),1)
      await click('cancel')
      assert.equal(w.edits,0)
    }
    await q('pageInsert').selectOption('text')
    step='revise and cancel'
    await set('# Confidential heading\n\n整段文字\n\nOutside')
    w.pipe.pageRuns.push(blockScript('第一份草稿'))
    await start()
    await one.locator('summary').click()
    await one.locator('button').click()
    await allow()
    await click('pageRevise')
    await idle(page)
    w.pipe.pageRuns.push(async(call,record)=>{
      const {blocks}=await call('note_outline')
      assert.equal(blocks.length,1)
      assert.equal(blocks[0].section,undefined)
      assert(!record.prompt.includes('Confidential'))
      return blockScript('第二份草稿')(call,record)
    })
    await start()
    assert(!(await q('pageList').textContent()).includes('Confidential'))
    assert((await q('pageList').textContent()).includes('第一份草稿'))
    await allow()
    assert((await q('diff').textContent()).includes('第二份草稿'))
    await click('cancel')
    assert.equal(w.edits,0)
    step='insert with lost response'
    await set('中文測試')
    await q('pageInsert').selectOption('flowchart')
    w.pipe.pageRuns.push(blockScript('flowchart TD\n A-->B','insert_after'))
    await start()
    await allow()
    w.loseReply=true
    await click('apply')
    await idle(page)
    assert.equal(w.text,'中文測試\n\n'+diagram)
    assert.equal(w.edits,1)
    assert((await q('log').textContent()).includes('中斷'))
    step='cancel on page lifecycle exit'
    await set('選段畫面')
    await action('read')
    w.pipe.pageRuns.push(async call=>{
      const {blocks}=await call('note_outline')
      await call('read_block',{ref:blocks[0].ref})
      return null
    })
    await start('close this tab')
    await click('pageAllow')
    await page.waitForFunction(()=>document.querySelector('#sb-codex').shadowRoot.querySelector('#progress').textContent.includes('讀取區塊'))
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
    await idle(page)
    assert(!w.studio.active)
    assert.equal(w.edits,1)
    step='navigation cancels before transfer'
    const beforeSwitch=logs()
    await set('not to be sent')
    await start('cancel on navigate')
    await page.evaluate(()=>{currentPage='Next';client.eventHook.dispatchEvent('editor:pageLoaded')})
    await idle(page)
    assert.equal(logs(),beforeSwitch)
    assert.equal(await q('log').locator('[data-page-turn]').count(),0)
    await page.evaluate(()=>{currentPage='Demo';client.eventHook.dispatchEvent('editor:pageLoaded')})
    const strict=w.edits
    const flow='flowchart TD\n A[輸入'+i+'] --> B{驗證}\n B -->|通過| C[完成]\n B -->|失敗| D[停止]'
    const to=flow.replace('D[停止]','A')
    const all=pageDoc(i),a=all.indexOf('```'),b=all.indexOf('\n\n# 結尾')
    for(let n=0;n<rounds;n++){
      step='repeat '+n
      if(n%10===0){
        await page.setViewportSize(n%30===10?{width:390,height:844}:n%30===20?{width:320,height:680}:{width:1366,height:900})
        const since=performance.now()
        await page.reload()
        await setup(page)
        loadTimes.push(Math.round(performance.now()-since))
        await q('mode').selectOption('page')
        await action('edit')
      }
      await page.evaluate(dark=>{document.documentElement.dataset.sbTheme=dark?'dark':'light'},!!(n%2))
      await set(all,a,b)
      w.pipe.pageRuns.push(proposeDiagram({expected:flow,content:to}))
      const t=performance.now()
      await start()
      const approved=performance.now()
      await allow()
      const preview=performance.now()
      assert.equal(await q('inlineDraft').locator('img').count(),2)
      assert.equal(w.text,all)
      assert.equal(w.edits,strict+n)
      const check=await state(page)
      assert(check.overflow<=1)
      if(n===10||n===20){
        const image=q('pageCompare').locator('img')
        assert(await image.isVisible())
        assert((await image.boundingBox()).height>85)
        const modified=await image.getAttribute('src')
        await q('pageCompare').locator('button').first().click()
        assert.notEqual(await image.getAttribute('src'),modified)
        await q('pageCompare').locator('button').nth(1).click()
        assert.equal(await image.getAttribute('src'),modified)
        assert(await q('apply').isVisible())
      }
      if(n===0||n===10||n===20){
        const zoom=n===0?q('inlineDraft').locator('figcaption button').last():q('pageCompare').getByText('放大')
        await zoom.click()
        const dialog=q('expandFigure')
        await dialog.waitFor()
        const img=dialog.locator('img').first(),size=await img.boundingBox()
        assert(size.height<=page.viewportSize().height*.71)
        await dialog.getByText('+',{exact:true}).click()
        assert((await img.boundingBox()).width>size.width)
        await dialog.getByText('前後對照').click()
        assert.equal(await dialog.locator('img').count(),2)
        if(n===20)await page.screenshot({path:join(process.env.LAB,'page-'+i+'-zoom.png'),animations:'disabled'})
        await dialog.getByText('關閉').click()
        await dialog.waitFor({state:'hidden'})
        assert.equal(w.edits,strict+n)
      }
      if(n<2||n===10||n===20)await page.screenshot({path:join(process.env.LAB,'page-'+i+'-'+n+'.png'),animations:'disabled'})
      const ts=performance.now()
      await page.evaluate(()=>{const btn=document.querySelector('#sb-codex').shadowRoot.querySelector('#apply');btn.click();btn.click()})
      await idle(page)
      checks.push(Math.round(approved-t))
      durations.push(Math.round(preview-approved))
      saves.push(Math.round(performance.now()-ts))
      assert.equal(w.text,all.slice(0,all.lastIndexOf(flow))+to+all.slice(all.lastIndexOf(flow)+flow.length))
      assert.equal(w.edits,strict+n+1)
      assert.equal(w.writes,0)
      assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,0)
      assert((await state(page)).status.includes('已核對'))
    }
    assert.equal(new Set(w.pipe.ledger.filter(r=>r.ref).map(r=>r.ref)).size,rounds)
    metrics.push({theme:w.theme,rounds,cold:stat(loadTimes),review:stat(checks),preview:stat(durations),apply:stat(saves)})
  }catch(e){
    console.log('FAIL',w.theme,step,e.name,(await state(page)).status.slice(0,85),e.stack?.split('\n').find(l=>l.includes('page-browser.mjs'))?.trim().slice(-88))
    throw e
  }finally{await page.context().close()}
}
try{
  const result=await Promise.allSettled(lab.workers.map(run))
  if(result.some(r=>r.status==='rejected'))throw result.find(r=>r.status==='rejected').reason
  assert.equal(lab.errors.length,0)
  console.log('PASS interleaved page scopes',JSON.stringify(metrics))
}finally{await lab.close()}
