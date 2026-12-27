import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash,webcrypto} from 'node:crypto'
if(!globalThis.crypto)globalThis.crypto=webcrypto
const code=await readFile(new URL('../Library/Jonas/review-cards.js',import.meta.url))
const {schedule,dailyNotes,reviewEngine,cardPath}=await import('data:text/javascript;base64,'+code.toString('base64'))
const hash=text=>createHash('sha256').update(text).digest('hex')
const answer='Never store this answer'
const path='Notes/Test.md',question='What did I select?'
const current='2026-12-28'
// Two independent review engines share a datastore, as two same-origin tabs do.
const queues=new Map()
const locks={request(key,work){
  const task=(queues.get(key)||Promise.resolve()).then(work,work)
  queues.set(key,task.catch(()=>{}))
  return task
}}
Object.defineProperty(globalThis,'navigator',{value:{locks},configurable:true})
function secondTab(client){
  const selection={ranges:[{}],main:{from:1,to:5}}
  return reviewEngine({...client,editorView:{state:{...client.editorView.state,selection}}},()=>true)
}

function fixture(){
  const base='https://example.invalid/jonas-notes/'
  globalThis.location=new URL('Test',base)
  globalThis.document={baseURI:base}
  const cfg={spaceFolderPath:'one',shareOwnerId:hash('person'),readOnly:false}
  const deck=new Map()
  const ds={get:async key=>structuredClone(deck.get(JSON.stringify(key))),
    set:async(key,value)=>deck.set(JSON.stringify(key),structuredClone(value))}
  const selection={ranges:[{}],main:{from:0,to:answer.length}}
  const state={text:answer,config:{...cfg},perm:'rw',revision:hash(answer)}
  const client={bootConfig:cfg,ds,currentPath:()=>path,getIndexRef:()=>({path:'index.md'}),isReadOnlyMode:()=>false,
    editorView:{state:{selection,doc:{toString:()=>state.text}}},pageListSource:'index',fullIndexCompleted:true,
    ui:{viewState:{allPages:[{name:'Notes/Test'}]}},space:{},clientSystem:{localSyscall:async(command,args)=>{
      assert.equal(command,'space.readFileWithMeta')
      assert.equal(args[0],path)
      return {meta:{name:path,perm:state.perm},data:new TextEncoder().encode(state.text)}
    }}}
  globalThis.fetch=async(url,opts)=>{
    assert.equal(opts.credentials,'same-origin')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.cache,'no-store')
    const target=new URL(url,base)
    assert(target.href.startsWith(base))
    if(target.pathname.endsWith('/.config'))return Response.json(state.config)
    assert(target.pathname.endsWith('/.fs/'+path))
    assert.equal(opts.headers['X-Get-Meta'],'true')
    return new Response(null,{headers:{'X-Permission':state.perm,ETag:'"sha256:'+state.revision+'"'}})
  }
  const api=reviewEngine(client,()=>true)
  return {client,state,deck,api}
}
test('day transitions follow local dates, clamp at the maximum, and reject premature or invalid answers',()=>{
  assert.deepEqual(schedule({step:0,due:current},'good',current),{step:1,due:'2026-12-31'})
  assert.deepEqual(schedule({step:6,due:current},'again','2027-02-28'),{step:0,due:'2027-03-01'})
  assert.deepEqual(schedule({step:0,due:current},'easy','2028-02-25'),{step:2,due:'2028-03-03'})
  assert.deepEqual(schedule({step:8,due:current},'good','2027-03-14'),{step:8,due:'2028-03-13'})
  assert.throws(()=>schedule({step:0,due:'2026-12-29'},'good',current))
  assert.throws(()=>schedule({step:0,due:current},'other',current))
  assert.throws(()=>schedule({step:0,due:current},'good','2027-02-31'))
})
test('daily rediscovery excludes recently read, edited, hidden and non-note paths',()=>{
  const old=Date.parse('2026-09-01')
  const files=['A.md','B.md','C.md','D.md','Recent.md','Library/F.md','Databases/A.md','Notes/Test.md','index.md','Secret.md']
    .map(name=>({name,lastModified:old,perm:'rw',size:26}))
  files.push({name:'Just edited.md',lastModified:Date.parse(current),perm:'rw',size:1})
  const choose=day=>dailyNotes(files,[{name:'Recent'}],new Set(['Secret']),path,day)
  const pages=choose(current)
  assert.equal(pages.length,3)
  assert(pages.every(p=>['A.md','B.md','C.md','D.md'].includes(p)))
  assert.deepEqual(choose(current),pages)
  assert.notDeepEqual(choose('2026-12-29'),pages)
  for(const name of ['.secret.md','A/../B.md','PS-Recycle/S.md','Other.txt','C.md.md','https://host/x.md','x#ref.md'])
    assert.equal(cardPath(name),false,name)
})
test('only the prompt and anchors persist locally and duplicate selections are rejected',async()=>{
  const {api,deck}=fixture()
  const card=await api.create(question)
  assert.equal(await api.answer(card),answer)
  assert(!JSON.stringify([...deck]).includes(answer))
  assert.equal(deck.size,1)
  await assert.rejects(api.create('Another prompt'))
  await api.grade(card,'good')
  await assert.rejects(api.grade(card,'good'))
  const [next]=await api.list()
  assert.equal(next.step,1)
  await api.remove(next)
  assert.deepEqual(await api.list(),[])
})
test('changed source, changed owner, changed space, hidden pages and revoked access never expose a stored answer',async()=>{
  for(const change of [
    x=>{x.state.text='new text'},x=>{x.state.revision=hash('new remote version')},
    x=>{x.state.perm='ro'},x=>{x.state.config.readOnly=true},x=>{x.client.space={}},
    x=>{x.state.config.shareOwnerId=hash('other')},x=>{x.client.ui.viewState.unsavedChanges=true},
    x=>{x.client.ui.viewState.allPages[0].pageDecoration={hide:true}},()=>{location.pathname='/clay-notes/Test'}
  ]){
    const x=fixture(),card=await x.api.create(question)
    change(x)
    await assert.rejects(x.api.answer(card))
    await assert.rejects(x.api.grade(card,'good'))
    assert(!JSON.stringify([...x.deck]).includes(answer))
  }
})
test('do not persist a stale selection or silently repair corrupted cards',async()=>{
  const {api,state,deck}=fixture()
  state.revision=hash('different')
  await assert.rejects(api.create(question))
  assert.equal(deck.size,0)
  state.revision=hash(answer)
  await api.create(question)
  const card=[...deck.values()][0][0]
  card.path='Library/Config.md'
  await assert.rejects(api.list())
  await assert.rejects(api.create(question))
  assert.equal(card.path,'Library/Config.md')
})

test('a change of signed-in user between origin reads cancels an answer',async()=>{
  const x=fixture()
  const card=await x.api.create(question)
  const send=globalThis.fetch
  globalThis.fetch=async(url,opts)=>{
    const res=await send(url,opts)
    if(url.includes('/.fs/'))x.state.config.shareOwnerId=hash('another user')
    return res
  }
  await assert.rejects(x.api.answer(card))
})
test('concurrent edits in another window cannot overwrite a newer local deck during grading',async()=>{
  const x=fixture()
  const card=await x.api.create(question)
  const send=globalThis.fetch
  globalThis.fetch=async(url,opts)=>{
    if(url.includes('/.fs/'))[...x.deck.values()][0][0].question='Updated elsewhere'
    return send(url,opts)
  }
  await assert.rejects(x.api.grade(card,'easy'))
  const [other]=await x.api.list()
  assert.equal(other.question,'Updated elsewhere')
  assert.equal(other.step,0)
})

test('without Web Locks both tabs must reject mutations and preserve the existing deck',async()=>{
  const {api,client,deck}=fixture()
  const first=await api.create(question)
  const second=secondTab(client)
  navigator.locks=undefined
  try{
    const before=JSON.stringify([...deck])
    await Promise.all([api.grade(first,'good'),second.create('Other tab'),api.remove(first)]
      .map(op=>assert.rejects(op,/locks/)))
    assert.equal(JSON.stringify([...deck]),before)
    assert.deepEqual(await second.list(),[first])
  }finally{navigator.locks=locks}
})
test('parallel additions from two tabs keep both questions',async()=>{
  const {api,client}=fixture()
  const second=secondTab(client)
  await Promise.all([api.create(question),second.create('Other tab')])
  assert.deepEqual((await api.list()).map(c=>c.question),[question,'Other tab'])
})
test('midnight between flip and rating returns the due date actually stored',async()=>{
  const {api}=fixture(),RealDate=Date
  let wall='2026-12-31T23:59:59'
  globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[wall]))}}
  try{
    const card=await api.create(question)
    await api.answer(card)
    assert.equal(schedule(card,'good').due,'2027-01-03')
    wall='2027-01-01T00:00:02'
    const saved=await api.grade(card,'good')
    assert.equal(saved,'2027-01-04')
    assert.equal((await api.list())[0].due,saved)
  }finally{globalThis.Date=RealDate}
})
