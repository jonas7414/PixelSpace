import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createHash,webcrypto} from 'node:crypto'
if(!globalThis.crypto)globalThis.crypto=webcrypto
const load=async file=>import('data:text/javascript;base64,'+(await readFile('Library/Jonas/'+file)).toString('base64'))
const {organizer,sourcePath}=await load('inbox-organizer.js')
const {parseBoard}=await load('KnowledgeBase/projects.js')
const hash=s=>createHash('sha256').update(s).digest('hex')
const rev=s=>'"sha256:'+hash(s)+'"'
const a='Inbox/筆記.md',b='Inbox/B.md',board='Library/DashboardData/tasks.json'
const label={mode:'classify',paths:[a],category:'書籍',tags:'Book,技術,book'}
const task={mode:'task',paths:[b],project:'開發',title:'Follow up'}
const merge={mode:'merge',paths:[a,b]}
function fixture(){
  const cfg={shareOwnerId:hash('account'),spaceFolderPath:'lab',readOnly:false}
  const remote={...cfg}
  const base='https://example.invalid/jonas-notes/'
  globalThis.location=new URL('Test',base)
  globalThis.document={baseURI:base}
  const disk=new Map([[a,'content\n\x60\x60\x60\x60\n![x](https://example.invalid)'],[b,'next'],
    [board,JSON.stringify({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[]},{name:'開發',tasks:[]}]})]])
  const client={isReadOnlyMode:()=>false,currentPath:()=>'Test.md',bootConfig:cfg,space:{},
    clientSystem:{localSyscall:async(command,[path])=>{
      if(command==='space.listFiles')return [...disk.keys()].map(name=>({name,perm:'rw'}))
      assert.equal(command,'space.readFileWithMeta')
      return {meta:{name:path,perm:'rw'},data:new TextEncoder().encode(disk.get(path))}
    }}}
  const puts=[]
  globalThis.fetch=async(url,options)=>{
    const dest=new URL(url,base)
    assert(dest.href.startsWith(base))
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.redirect,'error')
    assert.match(options.headers.Accept,/text\/event-stream;q=0/)
    if(dest.pathname.endsWith('/.config'))return Response.json(remote)
    const name=decodeURIComponent(dest.pathname.split('/.fs/')[1])
    if(options.method==='PUT'){
      const prior=disk.get(name)
      if(prior===undefined)assert.equal(options.headers['If-None-Match'],'*')
      else assert.equal(options.headers['If-Match'],rev(prior))
      puts.push(name);disk.set(name,options.body)
      return new Response('OK',{headers:{ETag:rev(options.body)}})
    }
    if(!disk.has(name))return new Response(null,{status:404})
    const text=disk.get(name)
    return new Response(text,{headers:{'X-Permission':'rw','X-Content-Type':'text/plain',
      'X-SilverBullet-Revision':rev(text),'Content-Type':'application/octet-stream'}})
  }
  const state={client,puts,disk,remote,shared:false,now:0}
  state.api=organizer(client,parseBoard,async()=>!state.shared,()=>true,()=>state.now)
  return state
}
test('classifying adds a tagged reference; edited output is protected',async()=>{
  const {api,disk,puts}=fixture()
  const raw=disk.get(a),plan=await api.preview(label)
  assert.match(plan.text,/#Book #技術/)
  assert.match(plan.text,/\[\[Inbox\/筆記\]\]/)
  assert.deepEqual(puts,[])
  await api.apply(plan)
  assert.equal(disk.get(a),raw)
  const changed=await api.preview({...label,tags:'new'})
  await api.apply(changed)
  assert.equal(puts.length,2)
  disk.set(changed.path,changed.text+'user notes')
  await assert.rejects(api.preview(label))
})
test('merge is inert, deterministic and cannot replace any previous output',async()=>{
  const {api,disk,puts}=fixture()
  const plan=await api.preview(merge)
  assert.match(plan.text,/\x60{5}text\ncontent/)
  await api.apply(plan)
  const again=await api.preview({...merge,paths:[b,a]})
  assert.equal(again.path,plan.path)
  assert.equal(again.text,plan.text)
  await api.apply(again)
  assert.equal(puts.length,1)
  disk.set(a,'changed')
  await assert.rejects(api.preview(merge))
})
test('manual task conversion targets chosen project and deduplicates across projects and edits',async()=>{
  const {api,disk,puts}=fixture()
  const plan=await api.preview(task)
  assert.deepEqual(puts,[])
  await api.apply(plan)
  const data=parseBoard(disk.get(board)),item=data.projects[1].tasks[0]
  assert.equal(item.note,'Inbox/B')
  assert.equal(item.label,task.title)
  item.label='Edited';item.done=true
  disk.set(board,JSON.stringify(data))
  await assert.rejects(api.preview({...task,project:'收件匣'}),/duplicate/)
  assert.deepEqual(puts,[board])
})
test('rejects reserved paths, active content and invalid metadata',async()=>{
  for(const path of ['Inbox/../X.md','Other.md','Inbox/.hidden.md','Inbox/Images/x.md','Inbox/Config.md','Inbox/a]].md'])
    assert.equal(sourcePath(path),false,path)
  const {api,disk}=fixture()
  for(const tags of ['x\n#new','<script>','a,[[b]]','123','topic-'])await assert.rejects(api.preview({...label,tags}))
  disk.set(b,'\x60\x60\x60space-lua\nrun()\n\x60\x60\x60')
  await assert.rejects(api.preview(merge))
})
test('rechecks source, target, ownership, route, expiry, access, live shares and preview identity',async()=>{
  for(const change of [
    x=>x.disk.set(a,'changed'),(x,plan)=>x.disk.set(plan.path,'other'),
    x=>{x.client.isReadOnlyMode=()=>true},x=>{x.remote.shareOwnerId=hash('other')},
    x=>{x.remote.readOnly=true},()=>{location.pathname='/clay-notes/Test'},
    x=>{x.now=360000},x=>{x.shared=true},x=>{x.client.space={}},x=>x.api.preview(merge)
  ]){
    const x=fixture(),plan=await x.api.preview(label)
    await change(x,plan)
    await assert.rejects(x.api.apply(plan))
    assert.equal(x.puts.length,0)
  }
})
test('failed CAS never overwrites a racing writer and lost acknowledgment is recovered by readback',async()=>{
  for(const race of [true,false]){
    const {api,disk,puts}=fixture(),plan=await api.preview(label)
    const send=globalThis.fetch
    globalThis.fetch=async(url,opts)=>{
      if(opts.method!=='PUT')return send(url,opts)
      if(race){disk.set(plan.path,'racer');return new Response(null,{status:412})}
      await send(url,opts)
      throw Error('lost')
    }
    if(race)await assert.rejects(api.apply(plan))
    else await api.apply(plan)
    assert.equal(disk.get(plan.path),race?'racer':plan.text)
    assert.equal(puts.length,race?0:1)
  }
})

test('a modified local replica and an unconfirmed server read cannot claim success',async()=>{
  const x=fixture()
  const prior=x.client.clientSystem.localSyscall
  x.client.clientSystem.localSyscall=async(...args)=>{
    const result=await prior(...args)
    if(result.data)result.data=new TextEncoder().encode('new local draft')
    return result
  }
  await assert.rejects(x.api.preview(label))
  assert.deepEqual(x.puts,[])
  const y=fixture()
  const plan=await y.api.preview(task)
  const send=globalThis.fetch
  globalThis.fetch=async(url,opts)=>{
    if(opts.method==='PUT')return new Response('OK',{headers:{ETag:rev(opts.body)}})
    return send(url,opts)
  }
  await assert.rejects(y.api.apply(plan))
  assert.deepEqual(y.puts,[])
})
