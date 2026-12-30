import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {lab,png,catalog} from './fixture.mjs'
import {identify} from '../server/http.mjs'
import {StudioStore} from '../server/store.mjs'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

async function waitUntil(check){
  const deadline=Date.now()+3000
  while(!check()){
    assert(Date.now()<deadline,'Expected a job to start')
    await delay(2)
  }
}
async function suite(t){
  const fixture=await lab()
  t.after(()=>fixture.close())
  for(const w of fixture.workers){
    w.api=(action,data={})=>fixture.call(w,{action,binding:w.binding,...data})
    w.read=async(action,data,status=200)=>{
      const r=await w.api(action,data)
      assert.equal(r.status,status)
      assert(r.headers.get('cache-control')?.includes('no-store'))
      return await r.json()
    }
    w.status=()=>w.read('status',{studio:2,restore:true})
    w.binding=(await w.status()).binding
    w.form=(options={})=>({request:randomUUID(),kind:'chat',model:'mock-one',effort:'low',question:'fixture',prompt:'test prompt',revision:0,...options})
    w.turn=async(data={},type='turn')=>{
      const r=await w.api(type,w.form(data))
      assert.equal(r.status,200)
      assert.equal(r.headers.get('x-accel-buffering'),'no')
      const rows=(await r.text()).trim().split('\n').map(JSON.parse)
      assert.equal(rows.shift().binding,w.binding)
      const result=rows.at(-1)
      assert.equal(result.type,'done')
      return {rows,...result}
    }
  }
  return fixture
}
test('routing and legacy compatibility',async t=>{
  const {workers:[a,b],call,deny}=await suite(t)
  const body={action:'status'}
  assert.notEqual(a.binding,b.binding)
  for(const header of [{origin:''},{'X-Studio':''},{'Content-Type':'text/plain'},{cookie:b.cookie},{cookie:''}]){
    assert.equal((await call(a,body,header)).status,403)
  }
  assert.equal((await call(a,{...body,user:b.user})).status,403)
  assert.equal((await call(a,body,{},b.base)).status,403)
  assert.equal((await fetch(a.url)).status,403)
  assert(!identify([{me:true,username:a.user},{me:true,username:b.user}],a.user,a.base,[a,b]))
  assert(!identify([{me:true,username:a.user}],a.user,a.base,[a,a]))
  deny(true)
  await a.read('status',{},403)
  deny(false)
  const old=await a.read('ask',{prompt:'old panel'})
  assert(old.answer.startsWith('回覆'))
  assert.equal((await a.read('list')).rows.length,0)
})
test('user + space + Codex identity isolate history, images, preferences and every mutation',async t=>{
  const {workers:[a,b]}=await suite(t)
  a.pipe.answers.push({png})
  const one=await a.turn({image:true})
  assert(one.hasImage)
  const fields={chat:one.chat,pos:one.pos,request:one.request}
  await a.read('prefs',{prefs:{personal:'profile-a'}})
  assert.equal((await a.read('image',fields)).png,png)
  assert.equal((await b.read('list')).rows.length,0)
  assert.equal((await b.status()).prefs.personal,'')
  for(const action of ['update','delete','image','open','state','watch']){
    await b.read(action,fields,404)
    await b.read(action,{...fields,binding:a.binding},403)
  }
  const uid=a.pipe.uid
  a.pipe.uid=randomUUID()
  const changed=await a.status()
  assert.notEqual(changed.binding,a.binding)
  assert.equal(changed.session,undefined)
  assert.equal(changed.prefs.personal,'')
  await a.read('image',fields,403)
  a.pipe.uid=uid
  const chat=await a.read('open',fields)
  assert.equal(chat.session.revision,1)
  const visible=JSON.stringify(chat)
  assert(!visible.includes('native')&&!visible.includes('test prompt')&&!visible.includes(png))
  const second=await a.turn({chat:one.chat,revision:1,image:true,reference:1})
  assert.equal(second.code,'image_unavailable')
  assert.equal(a.pipe.calls.filter(x=>x.method==='turn/start').at(-1).p.input[1].url,'data:image/png;base64,'+png)
  await a.read('delete',fields)
  await a.read('image',fields,404)
  assert.equal(a.store.db.prepare('select count(*) n from turns').get().n,0)
})
test('catalog cache, allow-list, prompt constraints, preferences and model changes',async t=>{
  const {workers:[w]}=await suite(t)
  const get=()=>w.read('models')
  w.pipe.catalogDelay=18
  const [a,b]=await Promise.all([get(),get()])
  assert.deepEqual(a,b)
  assert.equal(a.models.length,2)
  assert.equal(w.pipe.calls.filter(x=>x.method==='model/list').length,1)
  await w.read('prefs',{prefs:{language:'en',model:'mock-two',effort:'low'}},422)
  await w.read('prefs',{prefs:{personal:'a'.repeat(1001)}},400)
  await w.read('prefs',{prefs:{personal:'Test style',language:'en',length:'detail',model:'mock-two',effort:'high'}})
  await w.read('turn',w.form({prompt:'a'.repeat(8001)}),400)
  const one=await w.turn({quick:true})
  assert.equal(one.status,'completed')
  const first=w.pipe.calls.find(x=>x.method==='turn/start').p
  assert.deepEqual([first.model,first.effort],['mock-one','low'])
  assert(first.input[0].text.includes('English')&&first.input[0].text.includes('Test style')&&first.input[0].text.includes('精簡'))
  const two=await w.turn({chat:one.chat,revision:1,model:'mock-two',effort:'xhigh'})
  assert.equal(two.status,'completed')
  const last=w.pipe.calls.filter(x=>x.method==='turn/start').at(-1).p
  assert.equal(last.threadId,first.threadId)
  assert.equal(last.effort,'xhigh')
  assert(last.input[0].text.includes('逐步詳述'))
  w.pipe.models=catalog.slice(1)
  await w.read('models',{refresh:true})
  assert.equal((await w.turn()).code,'model')
  assert.equal((await w.turn({model:'mock-two',effort:'low'})).code,'model')
  assert.equal(w.pipe.total,2)
})
test('active stream fanout, disconnect, polling, replay without generation, stop and recovery',async t=>{
  const {workers:[w]}=await suite(t)
  w.pipe.early=true
  w.pipe.answers.push({hold:true})
  const body=w.form()
  const response=await w.api('turn',body)
  const reader=response.body.getReader()
  let bytes=''
  while(!bytes.includes('"delta"'))bytes+=Buffer.from((await reader.read()).value).toString()
  await reader.cancel()
  const status=await w.status()
  assert.equal(status.active,body.request)
  const event=(await w.read('state',body)).event
  assert.equal(event.type,'snapshot')
  assert(event.text.length>0)
  await w.read('turn',w.form(),409)
  await w.read('logout',{},409)
  const again=w.turn(body)
  const watch=w.turn(body,'watch')
  await w.read('stop',body)
  for(const result of await Promise.all([watch,again,w.turn(body)]))assert.equal(result.status,'interrupted')
  assert.equal(w.pipe.total,1)
  assert.equal((await w.read('state',body)).event.status,'interrupted')
  const after=await w.turn({chat:event.chat,revision:1})
  assert.equal(after.status,'completed')
  assert.equal((await w.turn({chat:event.chat,revision:1})).code,'stale')
  assert.equal(w.pipe.total,2)
  assert.equal((await w.status()).turns.length,2)
})
test('temporary and selected note contexts are not persisted or silently resumed',async t=>{
  const {workers:[w]}=await suite(t)
  const temp=randomUUID()
  const saved=await w.turn()
  const a=await w.turn({kind:'temporary',temp})
  const b=await w.turn({kind:'temporary',temp,continuing:true})
  assert.equal(a.chat,undefined)
  assert.equal(b.status,'completed')
  const c=await w.turn({kind:'note',prompt:'private-fixture-only'})
  assert.equal(c.status,'completed')
  const nodes=w.pipe.calls.filter(x=>x.method==='turn/start').map(x=>x.p.threadId)
  assert.equal(new Set(nodes).size,3)
  assert.equal(nodes[1],nodes[2])
  const d=await w.turn({kind:'temporary',temp,continuing:true})
  assert.equal(d.code,'temporary_expired')
  const page=await w.status()
  assert.equal(page.session.id,saved.chat)
  assert.equal(page.turns.length,1)
  assert(!JSON.stringify(page).includes('private-fixture-only'))
  await w.read('turn',w.form({kind:'note',image:true}),400)
  await w.read('turn',w.form({kind:'note',chat:saved.chat}),400)
  assert.equal((await w.turn({request:c.request},'watch')).answer,c.answer)
})
test('persistent SQLite re-open, paging, title search, archive and delete',async t=>{
  const home=await mkdtemp(join(tmpdir(),'studio-history-'))
  let store=new StudioStore(home)
  t.after(async()=>{store.close();await rm(home,{recursive:true,force:true,maxRetries:3})})
  const owner='synthetic'
  let chat
  for(let i=0;i<52;i++){
    const body={question:'synthetic',request:randomUUID()}
    const r=store.begin(owner,chat,'id',body,'one','low')
    if(i<51)store.finish(owner,body.request,'completed','text')
    chat=store.find(owner,r.chat)
  }
  store.close()
  store=new StudioStore(home)
  const page=store.page(owner,chat.id)
  assert.equal(page.turns.length,20)
  assert.equal(page.before,33)
  assert.equal(page.turns.at(-1).status,'interrupted')
  assert.equal(store.page(owner,chat.id,13).turns.length,12)
  assert.equal((await stat(join(home,'studio-v2/history.db'))).mode&0o777,0o600)
  for(let i=0;i<32;i++){
    const body={question:'message '+i,request:randomUUID()}
    store.begin(owner,null,'demo-'+i,body,'one','')
  }
  assert.equal(store.list(owner).rows.length,30)
  assert.equal(store.list(owner,{offset:30}).rows.length,3)
  store.update(owner,chat.id,'title','請測試 AB')
  store.update(owner,chat.id,'pinned',true)
  assert.equal(store.list(owner,{query:'ab'}).rows[0].id,chat.id)
  assert.equal(store.list(owner).rows[0].id,chat.id)
  store.select(owner,chat.id)
  store.update(owner,chat.id,'archived',true)
  assert.equal(store.profile(owner).last,null)
  assert.equal(store.list(owner,{archived:true}).rows.length,1)
  assert.throws(()=>store.update(owner,chat.id,'model','bad'))
  store.remove(owner,chat.id)
  assert.throws(()=>store.find(owner,chat.id))
})
test('cancel before start, timeout, lost pipe, failed model and valid next reply',async t=>{
  const {workers:[w]}=await suite(t)
  w.pipe.setupDelay=80
  const body=w.form()
  const reply=w.turn(body)
  await waitUntil(()=>w.studio.active)
  await w.read('stop',body)
  assert.equal((await reply).status,'interrupted')
  w.studio.timeout=90
  w.pipe.answers.push({hold:true},{status:'failed'})
  assert.equal((await w.turn()).code,'timeout')
  assert.equal((await w.turn()).status,'failed')
  w.pipe.answers.push({hold:true})
  const running=w.turn()
  await waitUntil(()=>w.studio.active?.turn)
  w.pipe.onLost()
  assert.equal((await running).code,'offline')
  assert.equal((await w.turn()).status,'completed')
})

test('long note edits allow larger inputs and request structured whole drafts only for new or blank notes',async t=>{
  const {workers:[w]}=await suite(t)
  const prompt='長篇合成筆記'.repeat(3200)
  const data={kind:'note',noteEdit:'draft',prompt}
  const content='## 示範\n\n'+'繁中與 "quotes"\\路徑\n'.repeat(1400)
  const text=JSON.stringify({content})
  w.pipe.answers.push({text})
  const result=await w.turn(data)
  assert.equal(result.status,'completed')
  assert.equal(result.answer,text)
  const start=()=>w.pipe.calls.filter(c=>c.method==='turn/start').at(-1).p
  assert(start().input[0].text.endsWith(prompt))
  assert.deepEqual(start().outputSchema,{type:'object',properties:{content:{type:'string'}},required:['content'],additionalProperties:false})
  assert.equal((await w.turn({...data,noteEdit:'edits'})).status,'completed')
  assert.equal(start().outputSchema,undefined)
  await w.read('turn',w.form({...data,prompt:'a'.repeat(32001)}),413)
  for(const invalid of [{kind:'chat'},{kind:'temporary',temp:randomUUID()},{pageScope:{}},{noteEdit:'other'}]){
    await w.read('turn',w.form({...data,prompt:'small',...invalid}),400)
  }
  await w.read('turn',w.form({kind:'note',prompt}),400)
  assert.equal(w.pipe.total,2)
  assert.equal(w.store.db.prepare('select count(*) n from turns').get().n,0)
})
test('note drafts renew only on output, with both idle and total time limits',async t=>{
  const {workers:[w]}=await suite(t)
  const fields={kind:'note',noteEdit:'draft'}
  // Drive a real worker with a virtual clock so the test never sleeps through a deadline.
  t.mock.timers.enable({apis:['setTimeout']})
  const start=async()=>{
    const body=w.form({action:'turn',binding:w.binding,...fields})
    w.pipe.answers.push({hold:true})
    const events=[]
    await w.studio.handle([w.base,w.user],body,(_,listen)=>listen(e=>events.push(e)))
    await new Promise(r=>setImmediate(r))
    assert(w.studio.active?.turn)
    await tick(w.pipe.first)
    const {native:threadId,turn:turnId}=w.studio.active
    return {events,send:(method,p)=>w.pipe.notify(method,{threadId,turnId,...p})}
  }
  const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(r=>setImmediate(r))}
  w.studio.timeout=180000
  const {events,send}=await start()
  await tick(100000)
  send('item/agentMessage/delta',{itemId:'draft',delta:'合成'})
  await tick(100000)
  assert.equal(events.at(-1).type,'delta')
  send('item/completed',{item:{type:'agentMessage',text:'{"content":"合成"}'}})
  send('turn/completed',{turn:{id:w.studio.active.turn,status:'completed'}})
  await tick(0)
  assert.equal(events.at(-1).status,'completed')
  const idle=await start()
  await tick(100000)
  idle.send('item/agentMessage/delta',{itemId:'draft',delta:''})
  await tick(80000)
  await tick(1)
  assert.equal(idle.events.at(-1).code,'timeout')
  const capped=await start()
  for(let i=0;i<6;i++){
    await tick(90000)
    capped.send('item/agentMessage/delta',{itemId:'draft',delta:'仍在產生'})
    assert.equal(capped.events.at(-1).type,'delta')
  }
  await tick(60000)
  await tick(1)
  assert.equal(capped.events.at(-1).code,'timeout')
  assert.equal(capped.events.at(-1).answer,'')
  assert.equal(w.pipe.calls.filter(c=>c.method==='turn/interrupt').length,2)
})

test('saved drafts are private, temporary and revoked across pending note jobs',{timeout:5000},async t=>{
  const {workers:[a,b]}=await suite(t)
  const draft={id:randomUUID(),answer:'synthetic review only',mode:'insert',page:'Example'}
  await a.read('saveDraft',{draft})
  assert.equal((await a.status()).draft,true)
  assert.equal((await a.read('draft')).draft.id,draft.id)
  assert.equal((await b.status()).draft,undefined)
  await b.read('draft',{},404)
  await b.read('draft',{binding:a.binding},403)
  const next={...draft,id:randomUUID()}
  await a.read('saveDraft',{draft:next})
  await a.read('discardDraft',{id:draft.id})
  assert.equal((await a.read('draft')).draft.id,next.id)
  await a.read('saveDraft',{draft:{...draft,answer:'a'.repeat(45001)}},400)
  const body=a.form({kind:'note',question:'Temporary note'})
  a.pipe.answers.push({hold:true})
  const response=a.turn(body)
  await waitUntil(()=>a.studio.active?.turn)
  await a.read('forgetNote')
  assert.equal((await response).status,'interrupted')
  await a.read('state',{request:body.request},404)
  await a.read('draft',{},404)
  assert.equal((await a.read('list')).rows.length,0)
  assert.equal(a.store.db.prepare('select count(*) n from turns').get().n,0)
  await a.read('saveDraft',{draft})
  await a.read('logout')
  await a.read('login')
  await a.read('draft',{},404)
})
test('unacknowledged and oversized turns cannot leave the worker generating',{timeout:5000},async t=>{
  const {workers:[w]}=await suite(t)
  const rpc=w.pipe.rpc.bind(w.pipe)
  let missing=true,disconnects=0
  w.pipe.disconnect=()=>{disconnects++;w.pipe.close();w.pipe.onLost()}
  w.pipe.rpc=(method,p)=>{
    if(method==='turn/start'&&missing){missing=false;return Promise.resolve({})}
    return rpc(method,p)
  }
  assert.equal((await w.turn()).code,'generation')
  assert.equal(disconnects,1)
  w.pipe.answers.push({hold:true,parts:['x'.repeat(100001)]})
  assert.equal((await w.turn()).code,'too_long')
  assert.equal(disconnects,2)
  assert.equal((await w.turn()).status,'completed')
})

test('Codex single-turn tools use the bound default and never enter chat history or watch cache',async t=>{
  const {workers:[w,b]}=await suite(t)
  await w.read('prefs',{prefs:{model:'mock-two',effort:'xhigh',personal:'BRIEF_FIXTURE'}})
  const saved=await w.turn({question:'normal thread'})
  const payload={studio:2,prompt:'just one synthetic excerpt'}
  await w.read('ask',{...payload,binding:b.binding},403)
  const result=await w.read('ask',payload)
  assert(result.answer)
  const turns=w.pipe.calls.filter(c=>c.method==='turn/start')
  assert.equal(turns.length,2)
  assert.notEqual(turns[1].p.threadId,turns[0].p.threadId)
  assert.equal(turns[1].p.model,'mock-two')
  assert.equal(turns[1].p.effort,'xhigh')
  assert(turns[1].p.input[0].text.includes('BRIEF_FIXTURE'))
  assert.equal(w.pipe.calls.filter(c=>c.method==='thread/start').at(-1).p.ephemeral,true)
  assert.equal(w.studio.temporary.size,0)
  assert.equal((await w.status()).session.id,saved.chat)
  assert.equal((await w.status()).turns.length,1)
  await w.read('ask',{...payload,prompt:'a'.repeat(7999)},413)
  w.pipe.models=w.pipe.models.slice(0,1)
  await w.read('models',{refresh:true})
  await w.read('ask',payload,422)
  assert.equal(w.pipe.total,2)
})
