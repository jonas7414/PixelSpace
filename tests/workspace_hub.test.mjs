import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const load=async(name,extra='')=>import('data:text/javascript;base64,'+Buffer.from(
  await readFile(new URL('../Library/Jonas/'+name+'.js',import.meta.url),'utf8')+extra
).toString('base64'))
const {visible,inventory,matchNames,excerpts,syncOperations}=await load('workspace-hub')
const {previewPage,fields,serialize}=await load('database-studio','\nexport {fields,serialize}')
test('reserved paths and hidden folders never enter the picker',()=>{
  for(const path of ['Config.md','logs/CONFIG.md','Library/Config.md','LIBRARY/foo.md','a/../b','/root.md','a\\.b','./a','a//b','.trash/file','ps-recycle/n.md','_plug/test','http://example.com','@eaDir/icon','hidden.psbin'])
    assert.equal(visible(path),false,path)
  assert(visible('開發筆記/SBOM/目前流程.md'))
})
test('name, nested folder, fuzzy text and attachment scope',()=>{
  const list=inventory(['A/Kernel.md','A/sub/管線.md','AB/x.md','A/test.pdf','Config.md'].map(name=>({name})))
  assert.deepEqual(matchNames(list,'knl','pages').map(r=>r.path),['A/Kernel.md'])
  assert.equal(matchNames(list,'管','all','a/')[0].name,'A/sub/管線')
  assert.equal(matchNames(list,'','all','A').length,3)
  assert.deepEqual(matchNames(list,'','files').map(r=>r.name),['A/test.pdf'])
})
test('search hits must belong to the current inventory and preserve UTF-16 positions',()=>{
  const raw={items:[{page:'OldSpace'},{page:'Library/Private'},{page:'本頁',pos:0,excerpt:'測試',highlights:[[0,2]]}]}
  assert.deepEqual(excerpts(raw,new Set(['本頁'])),[{name:'本頁',path:'本頁.md',kind:'text',pos:0,text:'測試',marks:[[0,2]]}])
})
test('large previews read only 50, handle the tail, and count malformed records',async()=>{
  const db={fields:fields(true)}
  const names=Array.from({length:10001},(_,i)=>String(i).padStart(5,'0'))
  const reads=[]
  const store={async read(path){
    reads.push(path)
    return {text:path==='00200'?'invalid':serialize(db,{db_title:path,db_status:'Done',db_date:''},'')}
  }}
  const page=await previewPage(store,db,names,4)
  assert.deepEqual(reads,names.slice(200,250))
  assert.equal(page.skipped,1)
  assert.equal(page.records.length,49)
  assert.equal((await previewPage(store,db,names,200)).records.length,1)
  assert.equal(reads.length,51)
  assert.equal(await previewPage(store,db,names,0,()=>false),null)
  for(const n of [-1,201,0.5])await assert.rejects(previewPage(store,db,names,n))
  assert.equal(reads.length,51)
})

test('never report a single file event as a completed Space sync',()=>{
  assert.equal(syncOperations(0),0)
  assert.equal(syncOperations({type:'space-sync-complete',operations:5}),5)
  for(const result of [null,-1,'5',{}, {type:'file-sync-complete',path:'a.md',operations:1}]){
    assert.equal(syncOperations(result),null)
  }
})
