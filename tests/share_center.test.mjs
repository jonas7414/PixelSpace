import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash,webcrypto} from 'node:crypto'

if(!globalThis.crypto)globalThis.crypto=webcrypto
const src=await readFile(new URL('../Library/Jonas/share-center.js',import.meta.url))
const {shareDirectory,linkState}=await import('data:text/javascript;base64,'+src.toString('base64'))
const hash=s=>createHash('sha256').update(s).digest('hex')
const id=hash('live'),old=hash('old'),snap=hash('snapshot'),gone=hash('missing')
const path='工作/Review',note=hash('live-v2\0'+path),legacy=hash(path),orphan=hash('Old')
const expires=Math.floor(Date.now()/1000)+600
const files=[path,'Other','Library/Config','.hide','PS-Recycle/X'].map(name=>({name:name+'.md'}))
function setup(names=files){
  globalThis.location=new URL('https://example.invalid/jonas-notes/Other')
  globalThis.document={baseURI:'https://example.invalid/jonas-notes/'}
  const calls=[],cache=new Map()
  globalThis.sessionStorage={getItem:k=>cache.get(k),removeItem:k=>cache.delete(k)}
  const client={space:{},isReadOnlyMode:()=>false,clientSystem:{localSyscall:async key=>{
    assert.equal(key,'space.listFiles')
    return names
  }}}
  const active=[{id,note,revision:3},{id:old,note:legacy,revision:0},{id:gone,note:orphan,revision:2}]
  const listed=new Map([[note,[{id,expires,live:true}]],
    [legacy,[{id:old,expires,live:true},{id:snap,expires:expires-100,live:false}]],
    [orphan,[{id:gone,expires,live:true}]]])
  globalThis.fetch=async(url,init)=>{
    const data=JSON.parse(init.body)
    calls.push({url,...data})
    assert.equal(data.space,'jonas-notes')
    assert.equal(init.redirect,'error')
    assert.equal(init.credentials,'same-origin')
    if(url==='/public/share/active')return Response.json({links:active})
    if(url==='/public/share/list')return Response.json({links:listed.get(data.note)??[]})
    if(url==='/public/share/revoke')return Response.json({})
    throw Error('unexpected')
  }
  return {client,calls,cache,active,listed,dir:shareDirectory(client,()=>true)}
}
test('owner live links, snapshots and a removed source use only digests, deduplicated by scope',async()=>{
  const {dir,calls,cache}=setup()
  await dir.start()
  assert.equal(dir.rows().length,4)
  assert.equal(dir.rows()[0].id,snap)
  assert.equal(dir.rows().find(r=>r.id===gone).path,undefined)
  const row=dir.rows().find(r=>r.id===id)
  assert.equal(row.path,path)
  assert.equal(linkState(row,'jonas-notes'),'unbound')
  assert.equal(linkState(dir.rows().find(r=>r.id===old),'jonas-notes'),'legacy')
  cache.set('ps.live.v2.jonas-notes.'+id,JSON.stringify([note,2,hash('base')]))
  assert.equal(linkState(row,'jonas-notes'),'unbound')
  cache.set('ps.live.v2.jonas-notes.'+id,JSON.stringify([note,3,hash('base')]))
  assert.equal(linkState(row,'jonas-notes'),'bound')
  assert.equal(linkState(row,'clay-notes'),'unbound')
  assert.deepEqual(calls.map(c=>c.note).sort(),[undefined,note,legacy,orphan,hash('Other')].sort())
  assert.doesNotMatch(JSON.stringify(calls),/Review|Other|工作/)
  await dir.lookup('Old')
  assert.equal(dir.rows().find(r=>r.id===gone).path,'Old')
  await dir.revoke(row,()=>false)
  assert.equal(calls.filter(c=>c.url.endsWith('/revoke')).length,0)
  await dir.revoke(row,()=>true)
  assert.deepEqual(calls.at(-1),{url:'/public/share/revoke',space:'jonas-notes',note,id})
  assert.equal(cache.size,0)
  assert.equal(dir.rows().length,3)
  await assert.rejects(dir.revoke(row,()=>true))
})
test('bounded batches and failed lookups never imply complete snapshot coverage',async()=>{
  const {calls,active,dir,listed}=setup(Array.from({length:40},(_,i)=>({name:i+'.md'})))
  active.length=0
  listed.set(hash('0'),[{id:'bad',expires}])
  await dir.start()
  assert.equal(calls.length,9)
  assert.equal(dir.remaining(),32)
  assert.equal(dir.failed(),1)
  await dir.more()
  assert.equal(dir.remaining(),24)
  assert.equal(calls.length,17)
  await assert.rejects(dir.lookup('../Old'))
  await assert.rejects(dir.lookup('Library/Config'))
  assert.equal(calls.length,17)
})
test('Space changes, lost write access and failed revocation cannot report success',async()=>{
  for(const mode of ['base','slug','client','readonly','failure']){
    const {client,dir,calls}=setup()
    await dir.start()
    const row=dir.rows()[0]
    await assert.rejects(dir.revoke(row,()=>{
      if(mode==='base')document.baseURI='https://example.invalid/clay-notes/'
      if(mode==='slug')location.pathname='/clay-notes/'
      if(mode==='client')client.space={}
      if(mode==='readonly')client.isReadOnlyMode=()=>true
      if(mode==='failure')globalThis.fetch=async()=>new Response('',{status:404})
      return true
    }))
    assert.equal(calls.filter(c=>c.url.endsWith('/revoke')).length,0)
    assert.ok(dir.rows().includes(row))
  }
})
test('old snapshot-only service and invalid or denied active list are distinguished',async()=>{
  const {dir}=setup()
  globalThis.fetch=async(url,init)=>{
    if(url.endsWith('/active'))return new Response('',{status:404})
    if(url.endsWith('/health'))return Response.json({service:'note-share',version:1})
    const {note}=JSON.parse(init.body)
    return Response.json({links:note===legacy?[{id:snap,expires}]:[]})
  }
  await dir.start()
  assert.equal(dir.rows()[0].live,false)
  for(const bad of [Response.json({links:[{}]}),new Response('',{status:403})]){
    const {dir}=setup()
    globalThis.fetch=async()=>bad
    await assert.rejects(dir.start())
  }
})

test('access is checked again after responses and before any list request',async()=>{
  const {dir,calls,client}=setup()
  const original=globalThis.fetch
  globalThis.fetch=async(...args)=>{
    const response=await original(...args)
    client.isReadOnlyMode=()=>true
    return response
  }
  await assert.rejects(dir.start(),/access/)
  assert.equal(calls.length,1)
  assert.equal(dir.rows().length,0)
  const fresh=setup()
  location.pathname='/unknown/'
  await assert.rejects(fresh.dir.start(),/access/)
  assert.deepEqual(fresh.calls,[])
})
test('failed expiry query keeps unrecognized live link revocable without claiming the note was found',async()=>{
  const {dir,listed}=setup()
  listed.set(orphan,[{id:gone,expires:-1,live:true}])
  await dir.start()
  const row=dir.rows().find(r=>r.id===gone)
  assert.equal(dir.failed(),1)
  assert.equal(row.path,undefined)
  assert.equal(row.expires,undefined)
  assert.equal(linkState(row,dir.slug),'unknown')
  assert.equal(await dir.revoke(row,()=>true),true)
})
test('first batch checks the current page before unrelated paths',async()=>{
  const {dir,client,calls,active}=setup(Array.from({length:40},(_,i)=>({name:i+'.md'})))
  client.currentName=()=>'39'
  active.length=0
  await dir.start()
  assert.equal(calls[1].note,hash('39'))
})
