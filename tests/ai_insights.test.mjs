import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/ai-insights.js',import.meta.url))
const {insights,citations,suitable}=await import('data:text/javascript;base64,'+src.toString('base64'))
const a='PrivateFolder/A.md',b='PrivateFolder/B.md'
const day='2026-12-01'
const date=s=>+new Date(s+'T12:00:00')
function setup(){
  const state={now:date(day),authorized:true,calls:[],reads:[],abort:new AbortController()}
  const files=new Map([a,b].map((path,i)=>[path,{path,etag:'"sha256:'+String(i).repeat(64)+'"',text:'Plain text '+i,lastModified:date(day)}]))
  const access={
    guard(){if(!state.authorized)throw Error('access')},
    async identity(){this.guard()},async list(){return [...files.keys()]},
    async read(path){state.reads.push(path);return {...files.get(path)}}
  }
  const ask=async(client,instruction,input,opts)=>{
    assert.equal(opts.until,date(day)+120000)
    await state.beforeSend?.()
    await opts.check()
    state.calls.push({instruction,input})
    await state.beforeReply?.()
    return 'Example [1] [55] <img src=x>'
  }
  const api=insights({},false,access,ask,()=>state.now)
  return {files,api,state,signal:state.abort.signal}
}
test('each mode uses only approved excerpts. No automatic call or source filenames in model input',async()=>{
  const prompts=new Set()
  for(const mode of ['classify','related','merge','week','stale']){
    const {api,state,signal}=setup()
    const plan=await api.preview(mode,[a,b],day,signal)
    assert.equal(state.calls.length,0)
    assert.deepEqual(state.reads,[a,b])
    const reply=await api.send(plan,signal)
    assert.match(reply,/Example/)
    assert.equal(state.calls.length,1)
    assert(!state.calls[0].input.includes('PrivateFolder'))
    assert.equal(plan.input,state.calls[0].input)
    prompts.add(state.calls[0].instruction)
    await assert.rejects(api.send(plan,signal))
  }
  assert.equal(prompts.size,5)
})
test('reject unknown inputs before reading; sensitive content excludes whole source, including past truncation',async()=>{
  const {api,files,signal,state}=setup()
  for(const paths of [[],[a,a],['Other.md'],[b,a,'other']])await assert.rejects(api.preview('classify',paths,day,signal))
  assert.deepEqual(state.reads,[])
  for(const text of ['---\nprivate: true\n---','api_key=not-real','BEGIN RSA PRIVATE KEY','Cookie: session=x','Bearer secret','<script>','space-lua','<!-- private -->','password: x','user@example.invalid','${test}','ghp_'+'a'.repeat(36),'#private','密碼：範例','{"password":"example"}','{"token":"abc"}','Cookie: SID=abc','postgres://user:pass@db.invalid/db','token = value','sk-proj-example_1234567890']){
    assert.equal(suitable(text),false,text)
    files.get(b).text='x'.repeat(5000)+'\n'+text
    const draft=await api.preview('classify',[a,b],day,signal)
    assert.equal(draft.sources.length,1)
    assert.equal(draft.skipped,1)
    assert(!draft.input.includes(text))
    await assert.rejects(api.preview('merge',[a,b],day,signal))
  }
  assert.equal(state.calls.length,0)
})
test('weekly and stale filters use origin timestamps and date labels across month boundaries',async()=>{
  const {api,files,signal}=setup()
  files.get(a).lastModified=date('2026-11-25')
  files.get(b).lastModified=date('2026-11-24')
  assert.deepEqual((await api.preview('week',[a,b],day,signal)).sources.map(s=>s.path),[a])
  assert.deepEqual((await api.preview('stale',[a,b],'2026-11-24',signal)).sources.map(s=>s.path),[b])
  for(const d of ['2026-11-31','2026-12-02',''])await assert.rejects(api.preview('week',[a],d,signal))
  files.get(a).lastModified=NaN
  await assert.rejects(api.preview('week',[a],day,signal))
})
test('preflight catches cancellation, closed access, version drift, expiry and permission changes',async()=>{
  for(const mutate of [
    x=>x.state.abort.abort(),x=>x.files.delete(a),x=>{x.files.get(a).etag='different'},
    x=>{x.files.get(a).lastModified++},x=>{x.state.authorized=false},x=>{x.state.now+=180000}
  ]){
    const x=setup(),plan=await x.api.preview('classify',[a],day,x.signal)
    x.state.beforeSend=()=>mutate(x)
    await assert.rejects(x.api.send(plan,x.signal))
    assert.equal(x.state.calls.length,0)
  }
})
test('cancelled or stale responses are discarded; citations must be canonical source numbers',async()=>{
  for(const fn of [x=>x.state.abort.abort(),x=>{x.files.get(a).etag='different'}]){
    const x=setup(),plan=await x.api.preview('classify',[a],day,x.signal)
    x.state.beforeReply=()=>fn(x)
    await assert.rejects(x.api.send(plan,x.signal))
    assert.equal(x.state.calls.length,1)
  }
  const parsed=citations('Ok [1] [0] [02] [2] [99] <img src=x>',2)
  assert.deepEqual(parsed.filter(t=>t.index!==undefined).map(t=>t.index),[0,1])
  assert.equal(parsed.filter(t=>t.invalid).length,3)
  assert(parsed.at(-1).text.includes('<img'))
})

test('changing a date or choosing a different preview invalidates the previous request',async()=>{
  const {state,api,signal}=setup()
  const old=await api.preview('classify',[a],day,signal)
  const latest=await api.preview('related',[a,b],day,signal)
  await assert.rejects(api.send(old,signal))
  state.now=date('2026-12-02')
  await assert.rejects(api.send(latest,signal))
  assert.equal(state.calls.length,0)
})
test('large replies and oversized serialized prompts fail closed',async()=>{
  const {api,state,files,signal}=setup()
  assert.throws(()=>citations('x'.repeat(20001),2))
  assert.throws(()=>citations('[1] '.repeat(500),2))
  for(let i=0;i<4;i++)files.set('Note'+i+'.md',{...files.get(a),path:'Note'+i+'.md'})
  for(const file of files.values())file.text='"'.repeat(900)
  await assert.rejects(api.preview('classify',[...files.keys()],day,signal),/long/)
  assert.equal(state.calls.length,0)
})
