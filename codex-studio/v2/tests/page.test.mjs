import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pageTools} from '../server/page-tools.mjs'
import {pageBridge} from '../server/page-bridge.mjs'
import {Studio} from '../server/session.mjs'
import {StudioStore} from '../server/store.mjs'
import {TestPipe} from './fixture.mjs'
import {enablePages} from './page-fixture.mjs'
import {once} from 'node:events'
import {EventEmitter} from 'node:events'
const text=()=>({text:'Synthetic note only',ref:randomUUID(),edit:true,kind:'text'})
const scope=(mode='read',blocks=[text()])=>({mode,range:'selection',blocks})
test('capabilities belong to exactly one scope and each has a bounded lifetime',()=>{
  const a=scope(),b=scope('edit')
  const r=pageTools(a),w=pageTools(b)
  assert.deepEqual(r.list.map(t=>t.name),['note_outline','read_block'])
  assert.deepEqual(w.list.map(t=>t.name),['note_outline','read_block','propose_patch'])
  const ref=a.blocks[0].ref
  assert.equal(r.call('note_outline',{}).blocks[0].text,undefined)
  assert.equal(r.call('read_block',{ref}).text,a.blocks[0].text)
  assert(w.call('read_block',{ref}).error)
  for(const args of [{ref,space:'other'},{ref,path:'test'},{ref,apply:true}])assert(r.call('read_block',args).error)
  assert(r.call('propose_patch',{ref,op:'replace',content:'draft'}).error)
  assert(r.call('read_block',{ref}).error)
  w.close()
  assert(w.call('note_outline',{}).error)
})
test('outline pagination and numbering are relative to each kind',()=>{
  const list=Array.from({length:31},text)
  list[1].kind=list[19].kind='flowchart'
  const tools=pageTools(scope('read',list))
  const a=tools.call('note_outline',{})
  assert.equal(a.total,31)
  assert.equal(a.nextCursor,24)
  assert.equal(tools.call('note_outline',{cursor:24}).nextCursor,null)
  assert.equal(tools.call('note_outline',{kind:'flowchart'}).blocks[1].ref,list[19].ref)
  assert.equal(tools.call('note_outline',{kind:'flowchart'}).blocks[1].number,2)
  assert(tools.call('note_outline',{cursor:-1}).error)
})
test('no raw file interface, duplicate refs, implicit expansion or excessive input',()=>{
  const one=text()
  for(const data of [{...scope(),base:'/other/'},{...scope(),path:'a'},scope('read',[]),
    scope('read',[one,one]),scope('edit',[{...one,kind:'table'}]),scope('edit',[{...one,ref:'x/y'}]),
    scope('read',[{...one,text:'字'.repeat(8300)}]),{...scope(),sources:[{...one}]}]){
    assert.throws(()=>pageTools(data),e=>e.code==='page_scope')
  }
})
test('read before proposing, no extra fields, active code, stale ref or second proposal',()=>{
  const b=text(),args={ref:b.ref,op:'replace',content:'new text'}
  for(const value of [{...args,op:'delete'},{...args,approved:true},{...args,content:''},
    {...args,content:'```space-lua\nexample\n```'},{...args,content:'<script>invalid</script>'},{...args,ref:randomUUID()}]){
    const tools=pageTools(scope('edit',[b]))
    assert(tools.call('propose_patch',args).error)
    tools.call('read_block',{ref:b.ref})
    assert(tools.call('propose_patch',value).error)
    assert(!tools.result().proposal)
    assert(tools.call('propose_patch',args).proposalId)
    assert(tools.call('propose_patch',args).error)
    assert.equal(tools.result().proposal.content,'new text')
  }
})
test('selected sources and tasks are separate capabilities',()=>{
  const b=text(),ref=randomUUID()
  const tool=pageTools({...scope('tasks',[b]),sources:[{ref,name:'sample',text:'source material'}]})
  assert.deepEqual(tool.call('search_sources',{query:'MATERIAL'}).excerpts.map(s=>s.ref),[ref])
  assert(tool.call('read_block',{ref}).error)
  assert(tool.call('search_sources',{path:'other'}).error)
  tool.call('read_block',{ref:b.ref})
  assert(tool.call('propose_patch',{ref:b.ref,op:'replace',content:'other'}).error)
  assert(tool.call('propose_tasks',{ref:b.ref,titles:['one','two','one']}).proposalId)
  assert.deepEqual(tool.result().proposal.titles,['one','two'])
})
test('reject any additional or missing MCP server and any extra tools',async()=>{
  const bridge=await pageBridge(pageTools(scope()))
  try{
    const entry={name:'note_studio',tools:{note_outline:{},read_block:{}}}
    for(const data of [[entry,{name:'other',tools:{}}],[],[{...entry,tools:{...entry.tools,write:{}}}]]){
      await assert.rejects(bridge.verify({args:[],rpc:async()=>({data})},'test'),e=>e.code==='page_tools')
    }
    assert(!bridge.args.join(' ').includes('Synthetic note only'))
    await bridge.verify({args:[],rpc:async()=>({data:[entry]})},'test')
  }finally{await bridge.close()}
})
function setup(t,timeout=10000,pages=true){
  const pipe=new TestPipe(),store=new StudioStore(),events=new EventEmitter()
  enablePages(pipe)
  const studio=new Studio({store,pipe,timeout,pages})
  const principal=['/a/','user']
  const start=async(s,fn)=>{
    const {binding}=await studio.handle(principal,{action:'status',studio:2})
    const body={action:'turn',kind:'note',prompt:'test',question:'test',request:randomUUID(),model:'',effort:'',revision:0,pageScope:s,binding}
    const seen=[],done=once(events,'done').then(([e])=>e)
    pipe.pageRuns.push(fn)
    await studio.handle(principal,body,(_,listen)=>listen(e=>{seen.push(e);events.emit(e.type,e)}))
    return {ref:{request:body.request,binding},seen,done}
  }
  t.after(()=>{clearTimeout(studio.sleepTimer);pipe.close();store.close()})
  return {pipe,studio,events,store,principal,start}
}
test('worker capability survives an unbound account without granting tool access',async t=>{
  const {studio,pipe,principal}=setup(t)
  pipe.logged=false
  const status=await studio.handle(principal,{action:'status',studio:2})
  assert.equal(status.ready,false)
  assert.equal(status.pageTools,1)
  assert.equal(status.binding,undefined)
  await assert.rejects(studio.handle(principal,{action:'pageCheck'}),e=>e.code==='identity')
  assert.equal(pipe.pageClients,0)
})
test('a disabled worker refuses scoped turns and checks without affecting another worker',async t=>{
  const {studio,pipe,principal,start}=setup(t,10000,false)
  const status=await studio.handle(principal,{action:'status',studio:2})
  assert.equal(status.ready,true)
  assert.equal(status.pageTools,undefined)
  await assert.rejects(studio.handle(principal,{action:'pageCheck',binding:status.binding}),e=>e.code==='page_tools')
  await assert.rejects(start(scope(),async()=>''),e=>e.code==='page_tools')
  assert.equal(pipe.pageClients,0)
  assert.equal(studio.active,undefined)
  const other=setup(t).studio
  assert.equal((await other.handle(principal,{action:'status',studio:2})).pageTools,1)
})
test('diagnostic, tool progress, state replay and cross-principal refusal',async t=>{
  const {studio,store,principal,start,pipe}=setup(t)
  const {binding}=await studio.handle(principal,{action:'status',studio:2})
  assert((await studio.handle(principal,{action:'pageCheck',binding})).verified)
  assert.equal(pipe.ledger.length,0)
  const run=await start(scope('edit'),async call=>{
    const {blocks:[{ref}]}=await call('note_outline')
    await call('read_block',{ref})
    await call('propose_patch',{ref,op:'replace',content:'bounded'})
    return 'draft'
  })
  const final=await run.done
  assert.equal(final.status,'completed')
  assert.deepEqual(run.seen.filter(e=>e.type==='tool').map(e=>e.tool),['note_outline','read_block','propose_patch'])
  const cached=await studio.handle(principal,{action:'state',...run.ref})
  assert.equal(cached.event.page.proposal.id,final.page.proposal.id)
  assert.equal(pipe.ledger.length,1)
  assert(!JSON.stringify(cached).includes('Synthetic note only'))
  assert.equal(store.list(binding).rows.length,0)
  for(const who of [['/b/','user'],['/a/','other']]){
    await assert.rejects(studio.handle(who,{action:'state',...run.ref}),e=>e.code==='identity')
    const other=await studio.handle(who,{action:'status',studio:2})
    await assert.rejects(studio.handle(who,{action:'state',...run.ref,binding:other.binding}),e=>e.code==='missing')
  }
  await studio.handle(principal,{action:'forgetNote',binding})
  assert.equal(studio.temporary.size,0)
})
test('stop, revoke, timeout and forged model output cannot release a proposal',async t=>{
  for(const action of ['stop','forgetNote','timeout','forgery']){
    const {studio,principal,start,events}=setup(t,action==='timeout'?50:3000)
    const started=new Promise(resolve=>events.on('tool',e=>{if(e.tool==='read_block'||action==='forgery')resolve()}))
    const run=await start(scope('edit'),async call=>{
      const {blocks:[{ref}]}=await call('note_outline')
      if(action==='forgery')return '{"approved":true,"op":"replace"}'
      await call('read_block',{ref})
      return null
    })
    await started
    if(['stop','forgetNote'].includes(action))await studio.handle(principal,{action,...run.ref})
    const result=await run.done
    assert.equal(result.page,undefined)
    if(action==='timeout')assert.equal(result.code,'timeout')
    else if(action==='forgery')assert.equal(result.code,'page_unread')
    else assert.equal(result.status,'interrupted')
    if(action==='forgetNote')assert(!studio.temporary.size)
    assert(!studio.active)
  }
})
