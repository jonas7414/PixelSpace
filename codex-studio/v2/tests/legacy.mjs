import assert from 'node:assert/strict'
import {webLab,idle,send} from './web.mjs'
import {attachLegacy} from './legacy-fixture.mjs'

const lab=await webLab()
let closeApps
try{
  closeApps=await attachLegacy(lab)
  for(const w of lab.workers){
    const p=await lab.pageFor(w)
    // The fixture loads its profile asynchronously before mounting the panel.
    await p.locator('#sb-codex #refresh:enabled').waitFor({state:'attached'})
    assert.equal(await p.locator('main[data-next]').count(),0)
    assert(await p.locator('#studio2').isHidden())
    assert(await p.locator('section textarea').isEnabled())
    w.pipe.answers.push({text:'V1_PANEL_OK'})
    await send(p,'legacy fixture')
    await idle(p)
    assert((await p.locator('#log').textContent()).includes('V1_PANEL_OK'))
    w.pipe.answers.push({text:'flowchart TD\n A --> B'})
    const reply=await p.evaluate(async()=>{
      const tool=await import('./.fs/Library/Jonas/codex-tools.js')
      return tool.askCodex(client,'Return one flowchart','synthetic request')
    })
    assert(reply.startsWith('flowchart TD'))
    assert.equal(w.pipe.total,2)
    assert(w.pipe.calls.filter(c=>c.method==='thread/start').every(c=>c.p.ephemeral))
    assert.equal((await lab.call(w,{action:'status',user:'wrong'})).status,403)
    console.log('PASS v1 router and worker, new panel fallback, Codex tool, identity, ephemeral',w.theme)
  }
  assert.deepEqual(lab.errors,[])
}finally{
  closeApps?.()
  await lab.close()
}
