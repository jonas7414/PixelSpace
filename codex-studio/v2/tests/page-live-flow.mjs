// Optional full path with native SilverBullet OAuth and a live model. The
// browser only knows the local fixture account. Never pass a user note or an
// account response to this adapter. Only ephemeral page turns are delegated.
import {join} from 'node:path'
import {AppServer} from '../server/pipe.mjs'
import {send} from './web.mjs'
import {pageDoc} from './page-silverbullet.mjs'
import assert from 'node:assert/strict'

export async function livePreview({worker,page,i,q,doc}){
  assert(process.env.STUDIO_LIVE_AUTHORIZED==='1'&&process.env.STUDIO_PAGE_LIVE==='1')
  assert.equal(doc,pageDoc(i))
  const home=process.env.HOME,cwd=join(process.env.LAB,'scratch')
  const before=worker.pipe.scoped,timeout=worker.studio.timeout
  worker.studio.timeout=140000
  const question='請只修改第二張流程圖，失敗分支改為回到 A，保留通過分支和其他節點。不要寫入或改動第一張圖。'
  const calls=[]
  let actual,model
  try{
    worker.pipe.scoped=args=>{
      const p=actual=new AppServer({cwd,home:join(home,'.codex'),env:{HOME:home},
        args:[...(process.env.STUDIO_TEST_NATIVE==='1'?['-c','mcp_servers.silverbullet.enabled=false']:[]),...args]})
      const rpc=p.rpc.bind(p)
      let owner
      p.rpc=async(method,params)=>{
        if(method==='account/read'){
          const status=await rpc(method,params)
          const subject=status.userId||status.account?.email
          if(!subject||status.account?.type!=='chatgpt'||owner&&subject!==owner)throw Error('test profile unavailable')
          owner=subject
          if(!model){
            const {data}=await rpc('model/list',{includeHidden:false,limit:100})
            model=data.find(m=>m.isDefault&&m.supportedReasoningEfforts.some(e=>e.reasoningEffort==='low'))?.model
            if(!model)throw Error('test model unavailable')
          }
          return worker.pipe.rpc(method,params)
        }
        if(method==='thread/start'){
          assert(params.ephemeral&&params.sandbox==='read-only')
          params={...params,cwd,model}
          const notify=p.notify
          p.notify=(name,event)=>{
            if(name==='item/completed'&&event.item?.type==='mcpToolCall')calls.push(event.item.tool)
            notify(name,event)
          }
        }else if(method==='turn/start'){
          assert.equal(params.input.length,1)
          assert(params.input[0].text.endsWith(question))
          params={...params,model,effort:'low'}
        }else assert(['mcpServerStatus/list','turn/interrupt'].includes(method))
        return rpc(method,params)
      }
      return p
    }
    await q('mode').selectOption('page')
    await q('pageIntent').selectOption('edit')
    await page.evaluate(([a,b])=>client.editorView.dispatch({selection:{anchor:a,head:b}}),
      [doc.indexOf('```'),doc.indexOf('\n\n# 結尾')])
    await send(page,question)
    await q('pageApproval').waitFor()
    assert.equal(await q('pageList').locator('details').count(),2)
    const start=Date.now()
    await q('pageAllow').click()
    await page.waitForFunction(()=>!document.querySelector('#sb-codex').shadowRoot.querySelector('#refresh').disabled,null,{timeout:165000})
    const diff=await q('diff').textContent()
    const ok=await q('proposal').isVisible()&&(await q('targetTitle').textContent()).includes('流程圖 2')&&
      await q('inlineDraft').locator('figure img').count()===2&&/失敗\s*\|\s*A/.test(diff)&&diff.includes('通過')
    console.log('Live preview',JSON.stringify({i,model,calls,ms:Date.now()-start,ok}))
    assert(ok)
    await q('cancel').click()
    assert.equal(await page.evaluate(()=>client.editorView.state.sliceDoc()),doc)
  }finally{
    worker.pipe.scoped=before
    worker.studio.timeout=timeout
    actual?.disconnect()
  }
}
