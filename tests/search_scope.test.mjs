import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/workspace-hub.js',import.meta.url))
const {findScopedText,inventory}=await import('data:text/javascript;base64,'+src.toString('base64'))
const scope=inventory(['Scoped/Target.md','Scoped/Config.md','Scoped/Hidden.md','Scoped/File.pdf'].map(name=>({name})))
function client(search){
  return {pageListSource:'index',ui:{viewState:{allPages:[{name:'Scoped/Hidden',pageDecoration:{hide:true}}]}},
    clientSystem:{localSyscall:search}}
}
test('folder, tag and date scoping happens before limiting 50 text matches',async()=>{
  const hits=Array.from({length:51},(_,i)=>({page:i===50?'Scoped/Target':'Elsewhere/'+i,pos:i}))
  const c=client((name,[q,options])=>{
    assert.equal(name,'search.find')
    assert.equal(q,'needle')
    assert.deepEqual(options,{mode:'words',scope:'pages',limit:50,include:['Scoped/Target']})
    return {items:hits.filter(h=>options.include.includes(h.page)).slice(0,50)}
  })
  const {matches}=await findScopedText(c,'needle','words',scope,true)
  assert.deepEqual(matches.map(m=>[m.path,m.pos]),[['Scoped/Target.md',50]])
})
test('hidden pages are checked again and unscoped, out-of-Space results never appear',async()=>{
  const c=client(()=>{
    c.ui.viewState.allPages.push({name:'Scoped/Target',pageDecoration:{hide:true}})
    return {items:['Scoped/Target','OtherSpace/Extra','Scoped/Hidden','Scoped/Config'].map(page=>({page}))}
  })
  assert.deepEqual(await findScopedText(c,'abc','words',scope,true),{matches:[],reason:'partial'})
})
test('no blind retry on empty, unverified or oversized explicit scopes',async()=>{
  const c=client(()=>assert.fail('must not broaden a filtered search'))
  assert.deepEqual(await findScopedText(c,'abc','words',[],true),{matches:[]})
  const huge=inventory(Array.from({length:8000},(_,i)=>({name:'圖'.repeat(90)+i+'.md'})))
  assert.equal((await findScopedText(c,'abc','words',huge,true)).reason,'size')
  c.pageListSource='listing'
  assert.equal((await findScopedText(c,'abc','words',scope,true)).reason,'index')
})
test('unfiltered queries retain native ranking and report partial responses',async()=>{
  const c=client((_,[,options])=>{
    assert.equal('include' in options,false)
    return {items:[{page:'Scoped/Target'}],partial:true}
  })
  const {matches,reason}=await findScopedText(c,'abc','phrase',scope,false)
  assert.equal(matches[0].name,'Scoped/Target')
  assert.equal(reason,'partial')
})
