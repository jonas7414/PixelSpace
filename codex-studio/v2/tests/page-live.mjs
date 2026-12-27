// Explicit opt-in only. Real model and CLI. No browser profile or note files.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {AppServer} from '../server/pipe.mjs'
import {Studio} from '../server/session.mjs'
import {StudioStore} from '../server/store.mjs'
if(process.env.STUDIO_LIVE_AUTHORIZED!=='1'||!process.env.LAB)throw Error('Requires authorized test account and synthetic LAB')
const home=process.env.HOME,cwd=join(process.env.LAB,'scratch')
const pipe=new AppServer({cwd,home:join(home,'.codex'),env:{HOME:home},
  // The optional local development profile also registers native MCP.
  args:process.env.STUDIO_TEST_NATIVE==='1'?['-c','mcp_servers.silverbullet.enabled=false']:[]})
const store=new StudioStore()
const app=new Studio({pipe,store,cwd,timeout:110000})
const principal=['/synthetic/','test']
const block=(text,kind='text')=>({ref:randomUUID(),kind,text,edit:true})
try{
  const {ready,binding,pageTools}=await app.handle(principal,{action:'status',studio:2})
  assert(ready&&pageTools===1)
  assert((await app.handle(principal,{action:'pageCheck',binding})).verified)
  console.log('PASS live CLI tool discovery and synthetic read')
  const catalog=await app.getModels(binding)
  const effort='low',model=(catalog.find(m=>m.default&&m.efforts.includes(effort))||catalog.find(m=>m.efforts.includes(effort))).id
  const check=async(mode,blocks,question,validate,extra={})=>{
    const start=performance.now(),request=randomUUID(),tools=[]
    let finish,first,firstTool
    const done=new Promise(resolve=>finish=resolve)
    await app.handle(principal,{action:'turn',kind:'note',binding,request,question,prompt:question,model,effort,revision:0,
      pageScope:{mode,range:'selection',blocks,...extra}},(_,listen)=>listen(e=>{
        const ms=Math.round(performance.now()-start)
        if(e.type==='tool'){tools.push(e.tool);firstTool??=ms}
        if(e.type==='delta')first??=ms
        if(e.type==='done')finish(e)
      }))
    const e=await done
    const pass=e.status==='completed'&&!!validate(e)
    console.log(JSON.stringify({mode,model,effort,tools,firstTool,first,total:Math.round(performance.now()-start),status:e.status,code:e.code,pass}))
    assert(pass)
  }
  const marker='TEST-'+randomUUID().slice(0,8)
  const single=block('合成筆記，建置代號為 '+marker+'。')
  if(process.env.STUDIO_PAGE_EXTRA!=='1'){
    await check('read',[single],'只回答選取片段的完整建置代號。',e=>e.page.reads.includes(single.ref)&&!e.page.proposal&&e.answer.includes(marker))
    const first=block('flowchart TD\n  X[起點] --> Y[終點]','flowchart')
    const second=block('flowchart TD\n  A[輸入] --> B{驗證}\n  B -->|成功| C[完成]\n  B -->|失敗| D[停止]','flowchart')
    await check('edit',[first,second],'只改第二張流程圖，把失敗分支改回到輸入 A，刪除不再用的 D，其他邊完全保留。',e=>{
      const p=e.page.proposal
      return p?.ref===second.ref&&p.op==='replace'&&/失敗\s*\|\s*A/.test(p.content)&&p.content.includes('成功')&&!p.content.includes('停止')
    })
  }else{
    const source='SRC-'+randomUUID().slice(0,8)
    const title='檢查發行清單'
    await check('read',[single],'請用 search_sources 查看我附加的節錄，回答額外來源的代號並附上來源名稱。',e=>
      e.page.sources.length===1&&e.answer.includes(source)&&e.answer.includes('SampleSource')&&!e.page.proposal,
      {sources:[{name:'SampleSource',ref:randomUUID(),text:'合成來源代號 '+source}]})
    await check('tasks',[block('下一步需要「'+title+'」。')],'只提出一筆專案待辦，沿用原文引號裡的完整標題。',e=>
      e.page.proposal?.titles?.length===1&&e.page.proposal.titles[0]===title)
  }
  assert.equal(store.list(binding).rows.length,0)
}finally{
  clearTimeout(app.sleepTimer)
  pipe.disconnect()
  store.close()
}