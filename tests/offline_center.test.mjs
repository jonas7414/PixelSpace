import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/offline-center.js',import.meta.url))
const {retryAllowed,retainConflict,boundedBytes,candidates,eligible,selectFiles,compare,requestRetry,makeScope,validateOrigin}=await import('data:text/javascript;base64,'+src.toString('base64'))
const sample=name=>({name,size:7,perm:'rw'})
const inventory=['A/n.md','A/z/p.pdf','AB/u.md','A/Config.md','Library/Code.md','A/.p/k','A/s.psbin'].map(sample)
test('selection is restricted to visible files and strict folder descendants',()=>{
  for(const name of ['','/A','../p','A/%2e%2e/k','A/../g','A/.git/c','A//n','Library/Code.md','PS-Recycle/X','A/Config.md','A/config','a\\b','A/n.md?x','https://e','A/a.plug.js'])
    assert.equal(eligible(name),false,name)
  assert.deepEqual(selectFiles(inventory,'A/').map(x=>x.name),['A/n.md','A/z/p.pdf'])
  assert.deepEqual(selectFiles(inventory,'A/n.md'),[inventory[0]])
  assert.throws(()=>selectFiles(inventory,'A/z'))
  assert.throws(()=>selectFiles([sample('A/1'),{...sample('A/2'),perm:'ro'}],'A/'))
  assert.throws(()=>selectFiles([{...sample('A/1'),size:17*1024*1024}],'A/'))
})
test('base path, account, and Space scope cannot be silently switched',()=>{
  const cfg={spaceFolderPath:'/data',shareOwnerId:'abc'}
  const base='https://example.org/jonas-notes/'
  const address='https://example.org/jonas-notes/Page'
  assert.notDeepEqual(makeScope(cfg,base,address),makeScope({...cfg,shareOwnerId:'def'},base,address))
  for(const href of ['https://example.org/clay-notes/Page','https://example.org/jonas-notes2/Page','https://elsewhere.org/jonas-notes/Page'])
    assert.throws(()=>makeScope(cfg,base,href))
  assert.throws(()=>makeScope({...cfg,shareOwnerId:''},base,address))
  assert.throws(()=>validateOrigin(cfg,{...cfg,shareOwnerId:'xyz'}))
  assert.throws(()=>validateOrigin(cfg,{...cfg,spaceFolderPath:'other'}))
})
test('only identical stable bytes count; conflicts survive matching data',()=>{
  const data=s=>new TextEncoder().encode(s)
  const a=data('a'),b=data('b')
  assert.equal(compare('x.md',a,a,a),'verified')
  assert.equal(compare('x.md',a,b,a),'pending')
  assert.equal(compare('x.md',a,a,b),'pending')
  const both=data('<<<<<<< local\na\n=======\nb\n>>>>>>> server\n')
  assert.equal(compare('x.md',both,both,both),'conflict')
  assert.equal(compare('x.conflicted-fbbb13.pdf',a,a,a),'conflict')
})
test('concurrent retries are deduplicated; worker success is never proof',async()=>{
  const active=new Set(),sent=[]
  const send=async path=>{sent.push(path);return {type:'space-sync-complete'}}
  await Promise.all([requestRetry(active,'A.md',()=>true,send),requestRetry(active,'A.md',()=>true,send)])
  assert.deepEqual(sent,['A.md'])
  await assert.rejects(requestRetry(active,'A.md',()=>false,send))
  await assert.rejects(requestRetry(active,'../A.md',()=>true,send))
  assert.deepEqual(sent,['A.md'])
  await assert.rejects(requestRetry(active,'A.md',()=>true,async()=>{throw Error()}))
  assert.equal(active.size,0)
})

test('listing hints identify metadata drift without certifying unchanged files',()=>{
  const local=[...inventory,sample('lost.md')]
  const remote=inventory.map(f=>({...f,lastModified:f.name==='AB/u.md'?2:undefined}))
  remote[0].size++
  assert.deepEqual(candidates(local,remote).map(f=>f.name),['A/n.md','AB/u.md','lost.md'])
})

test('only missing files require explicit consent; access and network failures cannot retry',()=>{
  for(const code of [0,401,403,500,503,undefined])
    for(const state of ['missing','pending','failed','conflict'])assert.equal(retryAllowed(state,code,()=>assert.fail()),false)
  assert.equal(retryAllowed('conflict',404,()=>assert.fail()),false)
  assert.equal(retryAllowed('missing',404,()=>false),false)
  assert.equal(retryAllowed('missing',404,()=>true),true)
  assert.equal(retryAllowed('pending',200,()=>assert.fail()),true)
  for(const next of ['verified','pending','failed','missing'])assert.equal(retainConflict('conflict',next),'conflict')
})
test('bounded body rejects an oversized stream even for absent or wrong Content-Length',async()=>{
  for(const headers of [{},{'Content-Length':'1'},{'Content-Length':'9'}])
    await assert.rejects(boundedBytes(new Response('abcdef',{headers}),4))
  assert.deepEqual(await boundedBytes(new Response('abcd'),4),new TextEncoder().encode('abcd'))
})
