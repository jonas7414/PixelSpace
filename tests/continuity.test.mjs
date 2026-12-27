import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/continuity.js',import.meta.url))
const {readingPosition,scopeOf,eligible,shape,seal,unseal,address,createPacket,prepare,storeRows}=await import('data:text/javascript;base64,'+src.toString('base64'))
const cfg={spaceFolderPath:'/test',shareOwnerId:'a'.repeat(64),readOnly:false}
const base='https://localhost/jonas-notes/'
const scope=scopeOf(cfg,base,base+'Test','KnowledgeBase')
const code='8'.repeat(32)
const now=Date.now()
const files=['A.md','Notes/使用.md','Other.pdf'].map(name=>({name,perm:'rw'}))
const local=[['A.md','Notes/','Other.pdf'],['A.md'],['A.md'],{uiStyle:'minimal',homeTitle:'secret',localOnly:true},{font:'mono',size:16,top:false}]
const focus={path:'A.md',pos:3,version:'b'.repeat(64)}
test('site, pack, account and writable context are mandatory',()=>{
  for(const alt of ['https://localhost/clay-notes/Test','https://localhost/jonas-notes-2/Test','https://elsewhere/jonas-notes/'])
    assert.throws(()=>scopeOf(cfg,base,alt,'KnowledgeBase'))
  assert.throws(()=>scopeOf(cfg,base,base,'CorgiSpace'))
  assert.throws(()=>scopeOf({...cfg,shareOwnerId:''},base,base,'KnowledgeBase'))
  assert.throws(()=>scopeOf({...cfg,readOnly:true},base,base,'KnowledgeBase'))
  for(const path of ['A/../b.md','/other.md','A/Config.md','@eaDir/q','\.x/k','A//b','PS-Recycle/tmp','WorkspaceTransfers/xx','Library/B.md','A/%2f.md','https://e'])assert.equal(eligible(path),false,path)
})
test('transfer code authenticates the exact space, owner, and packet; collisions never overwrite',async()=>{
  const envelope=await seal(scope,code,{label:'test note',value:9})
  assert(!envelope.includes('test note'))
  assert.deepEqual(await unseal(scope,code,envelope),{label:'test note',value:9})
  await assert.rejects(unseal(scope,'0'.repeat(32),envelope))
  await assert.rejects(unseal(scope+'y',code,envelope))
  await assert.rejects(unseal(scope,code,envelope.slice(0,-5)+'00000'))
  assert.match(await address(scope,code),/^WorkspaceTransfers\/[a-f0-9]{64}\.json$/)
  let count=0
  await assert.rejects(createPacket(async(path,opts)=>{
    count++
    assert.equal(opts.headers['If-None-Match'],'*')
    assert.equal(opts.method,'PUT')
    return new Response('',{status:412})
  },'target',envelope))
  assert.equal(count,1)
})
test('whitelist keeps order, folder stars, pins and appearance while preserving device-private settings',()=>{
  const snapshot=shape(local,focus,files,'desk',now)
  assert.deepEqual(snapshot.stars,local[0])
  assert.deepEqual(snapshot.tabPins,['A.md'])
  assert.equal(JSON.stringify(snapshot).includes('secret'),false)
  assert.equal(JSON.stringify(snapshot).includes('localOnly'),false)
  const fresh=prepare(snapshot,files,now,true)
  const next=storeRows(fresh,[[],[],[],{homeTitle:'local',localOnly:false},{}],'PixelSpace')
  assert.equal(next[3].value.homeTitle,'local')
  assert.equal(next[3].value.uiStyle,'minimal')
  assert.equal(next[3].value.localOnly,false)
  assert.equal(next[4].value.size,16)
  assert.deepEqual(next[2].key,['client','jonas.PixelSpace.workspace.v1.tabPins'])
})
test('reject expired, malformed, moved and revoked targets before local writes',()=>{
  const data=shape(local,focus,files,'desk',now)
  for(const patch of [{v:0},{at:now-8*86400000},{at:now+86400000},{tabs:[]},{tabPins:['Other.pdf']},{stars:['../out.md']},{stars:['Library/B.md']},{focus:{...focus,pos:-1}},{focus:{...focus,version:'no'}}])
    assert.throws(()=>prepare({...data,...patch},files,now,true))
  assert.throws(()=>prepare(data,files.slice(1),now,true))
  assert.throws(()=>prepare(data,files.map(f=>({...f,perm:'ro'})),now,true))
  assert.doesNotThrow(()=>prepare({...data,at:now-8*86400000},files,now,false))
})

test('a visible caret takes priority; scrolling past it resumes at the top visible paragraph',()=>{
  const view={
    state:{selection:{main:{head:3}},doc:{length:4000}},
    scrollDOM:{scrollTop:940,getBoundingClientRect:()=>({top:60,bottom:440})},
    coordsAtPos:()=>({top:64,bottom:84}),
    lineBlockAtHeight:y=>({from:y===952?1270:0})
  }
  assert.equal(readingPosition(view),3)
  view.coordsAtPos=()=>null
  assert.equal(readingPosition(view),1270)
  view.coordsAtPos=()=>({top:510,bottom:530})
  assert.equal(readingPosition(view),1270)
  view.coordsAtPos=()=>({top:-112,bottom:-92})
  assert.equal(readingPosition(view),1270)
})
