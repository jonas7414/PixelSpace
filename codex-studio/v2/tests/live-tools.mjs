// Explicit opt-in. A real, temporary Codex turn for each hardcoded sample.
// The local browser has no network access outside this synthetic fixture.
import {join} from 'node:path'
import {webLab,ready} from './web.mjs'
import {AppServer} from '../server/pipe.mjs'
import assert from 'node:assert/strict'
if(process.env.STUDIO_LIVE_AUTHORIZED!=='1')throw Error('Not authorized')
const home=process.env.HOME
const cwd=join(process.env.LAB,'scratch')
const pipe=new AppServer({cwd,home:join(home,'.codex'),env:{HOME:home}})
const lab=await webLab()
const prompts=[
  ['flowchart','使用者進入首頁，檢查後結束。'],
  ['mindmap','主題是開發，兩個分支為測試與文件。'],
  ['gantt','2026-01-05 開始，規劃三天，然後實作五天。'],
  ['sequenceDiagram','使用者向服務送出申請，服務回覆完成。']
]
try{
  const state=await pipe.rpc('account/read',{refreshToken:false})
  assert(state.account?.type==='chatgpt')
  const list=await pipe.rpc('model/list',{includeHidden:false,limit:100})
  const best=list.data.find(m=>m.isDefault&&m.supportedReasoningEfforts.some(e=>e.reasoningEffort==='low'))
  assert(best)
  const w=lab.workers[0],mock=w.pipe,original=mock.rpc.bind(mock)
  mock.models=[best]
  w.studio.cwd=cwd
  w.studio.timeout=175000
  const {binding}=await w.studio.handle([w.base,w.user],{action:'status'})
  await w.studio.handle([w.base,w.user],{action:'prefs',binding,prefs:{model:best.model||best.id,effort:'low'}})
  let size=0,calls=0
  pipe.notify=(m,p)=>mock.notify(m,p)
  pipe.onLost=()=>mock.onLost()
  mock.rpc=async(method,p)=>{
    if(['account/read','model/list'].includes(method))return original(method,p)
    assert(['thread/start','turn/start','thread/unsubscribe','turn/interrupt'].includes(method))
    if(method==='thread/start')assert(p.ephemeral&&p.sandbox==='read-only'&&p.approvalPolicy==='never')
    if(method==='turn/start'){
      const text=p.input[0].text
      assert(p.input.length===1&&p.effort==='low'&&text.length<5000&&calls<prompts.length)
      assert(text.endsWith(JSON.stringify({input:prompts[calls++][1]}))&&!text.includes('NEVER_INCLUDE'))
      size=text.length
    }
    return pipe.rpc(method,p)
  }
  const page=await lab.pageFor(w)
  await ready(page)
  page.setDefaultTimeout(190000)
  for(const [kind,description] of prompts){
    await page.evaluate(async type=>{
      const root='./.fs/Library/Jonas/KnowledgeBase/'
      const widgets=await import(root+'image-tools.js')
      const engine=(await import(root+'flow-editor.js')).engine(await import(root+'pele-1.13.0.js'))
      const dialog=widgets.flowDialog(client,{dispatch:()=>{throw Error('Do not apply')}},{},v=>v,()=>true,()=>engine,type==='flowchart'?null:type)
      document.body.append(dialog)
      dialog.showModal()
    },kind)
    const dialog=page.locator('dialog.ps-flow')
    await dialog.locator('textarea').fill(description)
    const start=performance.now()
    await dialog.getByText('產生預覽',{exact:true}).click()
    await page.waitForFunction(()=>!document.querySelector('dialog.ps-flow textarea').disabled)
    const passed=await dialog.getByText('套用',{exact:true}).isEnabled()&&!!await dialog.locator('svg').count()
    console.log(JSON.stringify({name:kind,model:best.model||best.id,chars:size,total:Math.round(performance.now()-start),passed}))
    if(!passed)process.exitCode=1
    await dialog.evaluate(d=>{d.close();d.remove()})
  }
  assert.equal(calls,4)
  assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,0)
  assert.equal(w.studio.temporary.size,0)
  assert(!lab.errors.length)
}catch(e){console.log(JSON.stringify({name:'live-tools',failed:true,category:e.name}));process.exitCode=1}
finally{pipe.disconnect();await lab.close()}
