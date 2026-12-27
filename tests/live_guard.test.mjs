import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'

const code=fs.readFileSync('Library/Jonas/KnowledgeBase/export.js','utf8')
const mod=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const digest=text=>createHash('sha256').update(text).digest('hex')
const page='Notes/同名',path=page+'.md',old=digest(page)
globalThis.location={pathname:'/jonas-notes/'}
const cache=new Map()
globalThis.sessionStorage={getItem:key=>cache.get(key)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)}
let active=[],requests=[]
globalThis.fetch=async url=>{
  requests.push(url)
  return Response.json({links:active})
}
test('a reused legacy path must not render or transmit the replacement',async()=>{
  active=[{note:old,id:'a'.repeat(64),revision:0}]
  let rendered=0
  const client={space:{readPage:async()=>({text:'new'})},ui:{flashNotification(){}},isReadOnlyMode:()=>false}
  await mod.syncSaved(client,page,'new',()=>{rendered++},false,'unrelated',42)
  await mod.shareIdle()
  assert.equal(rendered,0)
  assert.ok(!requests.some(url=>url.endsWith('/update')))
})
test('old and guarded link scopes are distinct, both block a move or restore',async()=>{
  const scope=await mod.liveScope(page)
  assert.notEqual(scope,old)
  for(const note of [old,scope]){
    active=[{note,id:'a'.repeat(64),revision:0}]
    assert.equal(await mod.checkSharePaths(['Other.md',path]),false)
    assert.equal(await mod.checkSharePaths(['Other.md']),true)
  }
})
test('continuity requires exact previous text, modification time, link, space and revision',async()=>{
  const note=await mod.liveScope(page),link={id:'b'.repeat(64),revision:0,note}
  const before=await mod.baseStamp('old',42)
  const key=mod.bindingKey(link)
  cache.set(key,mod.bindingValue(link,before))
  assert.ok(mod.permits(link,before))
  assert.ok(!mod.permits(link,await mod.baseStamp('new',42)))
  assert.ok(!mod.permits(link,await mod.baseStamp('old',43)))
  assert.ok(!mod.permits(link,await mod.baseStamp('old',undefined)))
  assert.ok(!mod.permits({...link,revision:1},before))
  assert.ok(!mod.permits({...link,id:'c'.repeat(64)},before))
  assert.ok(!mod.permits({...link,note:old},before))
  location.pathname='/clay-notes/'
  assert.ok(!mod.permits(link,before))
  location.pathname='/jonas-notes/'
  assert.ok(!cache.get(key).includes('old'))
})

test('missing route, malformed list or lost access never authorizes a move',async()=>{
  const saved=globalThis.fetch
  try{
    for(const status of [403,404,405,503]){
      globalThis.fetch=async()=>new Response('',{status})
      await assert.rejects(mod.checkSharePaths([path]))
    }
    globalThis.fetch=async()=>Response.json({links:[{}]})
    await assert.rejects(mod.checkSharePaths([path]))
    globalThis.fetch=async u=>u.endsWith('health')?
      Response.json({service:'note-share',version:1,sync:false}):new Response('',{status:404})
    assert.equal(await mod.checkSharePaths([path]),true)
  }finally{globalThis.fetch=saved}
})

test('confirmed revoke of a specific orphan link never proceeds with the same move',async()=>{
  const saved=globalThis.fetch
  const note=await mod.liveScope(page),id='e'.repeat(64)
  const revoked=[]
  globalThis.fetch=async(url,options)=>{
    if(url.endsWith('/revoke'))revoked.push(JSON.parse(options.body))
    return Response.json({links:[{note,id}]})
  }
  try{
    for(const ok of [false,true]){
      globalThis.window={confirm:msg=>msg.includes(page)&&ok}
      assert.equal(await mod.checkSharePaths([path],true),false)
      assert.equal(revoked.length,Number(ok))
    }
    assert.deepEqual(revoked,[{space:'jonas-notes',note,id}])
  }finally{globalThis.fetch=saved;delete globalThis.window}
})

test('no storage access can authorize an update',()=>{
  const original=globalThis.sessionStorage
  try{
    globalThis.sessionStorage={getItem(){throw Error('private mode')}}
    assert.equal(mod.permits({id:'a'},'stamp'),false)
  }finally{globalThis.sessionStorage=original}
})

test('slow active lookup does not delay saves, rapid edits keep only a verified chain',async()=>{
  const saved=globalThis.fetch
  const note=await mod.liveScope(page),link={id:'a'.repeat(64),revision:0,note}
  const before=await mod.baseStamp('base',42)
  cache.set(mod.bindingKey(link),mod.bindingValue(link,before))
  let unblock,rendered=0
  const gate=new Promise(r=>{unblock=r})
  const manager={lastKnownDiskText:'first',lastKnownDiskModified:43}
  const client={contentManager:manager,currentName:()=>page,space:{readPage:async()=>({
    text:'second',meta:{name:page,perm:'rw',lastModified:new Date(44).toISOString()}
  })},ui:{flashNotification(){}},isReadOnlyMode:()=>false}
  globalThis.fetch=async()=>{await gate;return Response.json({links:[link]})}
  try{
    assert.equal(mod.syncSaved(client,page,'first',()=>{throw Error('overtaken')},false,'base',42),undefined)
    Object.assign(manager,{lastKnownDiskText:'second',lastKnownDiskModified:44})
    mod.syncSaved(client,page,'second',()=>{rendered++;return null},false,'first',43)
    unblock()
    await mod.shareIdle()
    assert.equal(rendered,1)
    assert.ok(mod.permits(link,await mod.baseStamp('first',43)))
  }finally{unblock();globalThis.fetch=saved}
})
