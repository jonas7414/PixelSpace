import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'

const src=await readFile(new URL('../Library/Jonas/workspace-hub.js',import.meta.url))
const {openHub,inventory,findAttachments,verifyAttachment,attachmentListingChanged}=await import('data:text/javascript;base64,'+src.toString('base64'))
const encode=s=>new TextEncoder().encode(s)
function fixture(entries){
  const records=new Map(Object.entries(entries).map(([path,data])=>[path,encode(data)]))
  const reads=[],pages=[]
  const files=[...records].map(([name,bytes])=>({name,size:bytes.length,perm:'ro',lastModified:1234567890000}))
  const space={async readDocument(name){
    reads.push(name)
    const data=records.get(name)
    if(!data)throw Error('Not found')
    return {data:data.slice(),meta:{name,size:data.length,perm:'ro'}}
  }}
  const client={space,pageListSource:'index',ui:{viewState:{allPages:pages}}}
  const rows=inventory(files)
  const search=(q,index,live)=>findAttachments(client,q,rows,index,live)
  return {client,space,files,records,pages,reads,rows,search}
}

test('one query combines direct, verified PDF and image passages, including UTF-16 marks',async()=>{
  const f=fixture({'a.txt':'😀 Cafe\u0301 蘋果','b.csv':'AB,蘋果','c.tsv':'xx\t蘋果','scan.png':'png','note.md':'蘋果','d.pdf':'pdf','extra.zip':'蘋果'})
  let refreshed=0
  const index={async refresh(client){assert.equal(client,f.client);refreshed++;return true},
    async pagesFor(client,name,bytes){
      assert.equal(client,f.client)
      assert.deepEqual(bytes,f.records.get(name))
      return name==='d.pdf'?[{page:1,text:'未命中'},{page:2,text:'蘋果'},{page:7,text:'蘋果汁'}]:[{page:1,text:'青蘋果'}]
    }}
  const {matches,skipped}=await f.search('蘋果',index)
  assert.equal(refreshed,1)
  assert.equal(skipped,0)
  assert.deepEqual(matches.map(m=>m.path),['a.txt','b.csv','c.tsv','scan.png','d.pdf','d.pdf'])
  assert.deepEqual(matches.filter(m=>m.path==='d.pdf').map(m=>m.page),[2,7])
  for(const m of matches)assert.equal(m.text.slice(...m.marks[0]),'蘋果')
  assert.equal((await f.search('CAFÉ')).matches.length,1)
  assert(!f.reads.includes('note.md'))
})

test('missing, stale and inaccessible indexes allow plain text without reading unindexed binaries',async()=>{
  const f=fixture({'a.txt':'needle','wrong.pdf':'x','empty.jpg':'x'})
  for(const refresh of [()=>false,()=>{throw Error('closed')}]){
    const {matches,skipped}=await f.search('needle',{refresh})
    assert.deepEqual(matches.map(m=>m.path),['a.txt'])
    assert.equal(skipped,2)
    assert(f.reads.every(path=>path==='a.txt'))
  }
  const {matches,skipped}=await f.search('needle',{refresh:()=>true,pagesFor:()=>[]})
  assert.equal(matches.length,1)
  assert.equal(skipped,2)
})

test('skip protected, hidden, wrong-permission and oversized files before opening',async()=>{
  const bad=['Config.txt','A/Settings.tsv','Library/a.txt','x/.hidden.txt','_private/c.csv','Templates/1.pdf','PS-Recycle/test.txt','../private.txt','Databases/a.txt','a/Index.csv','System/info.txt',' .invalid.txt','test.psbin']
  const f=fixture(Object.fromEntries([...bad,'large.txt','Unknown.txt','Hidden.txt','good.txt'].map(name=>[name,'hit'])))
  f.rows.find(r=>r.name==='large.txt').size=1048577
  f.rows.find(r=>r.name==='Unknown.txt').perm='denied'
  f.pages.push({name:'Hidden',pageDecoration:{hide:true}})
  const {matches}=await f.search('hit')
  assert.deepEqual([...new Set(f.reads)],['good.txt'])
  assert.deepEqual(matches.map(m=>m.path),['good.txt'])
})

test('invalid encoding, suspected secrets and mismatched identities cannot expose a snippet',async()=>{
  const f=fixture({'band.txt':'secret=hidden Needle','bad.tsv':'xy','denied.csv':'Needle','other.txt':'Needle'})
  f.records.set('bad.tsv',new Uint8Array([255,254]))
  const read=f.space.readDocument
  f.space.readDocument=async name=>{
    const result=await read(name)
    if(name==='denied.csv')result.meta.perm='none'
    if(name==='other.txt')result.meta.name='else.txt'
    return result
  }
  const {matches,skipped}=await f.search('Needle')
  assert.deepEqual(matches,[])
  assert.equal(skipped,4)
})

test('revalidate matching bytes before display and navigation, even when size is unchanged',async()=>{
  for(const change of ['removed','replacement','hidden','denied']){
    const f=fixture({'a.txt':'needle','b.pdf':'pdf'})
    const edit=()=>{
      if(change==='hidden')f.pages.push({name:'a.txt',pageDecoration:{hide:true}})
      if(change==='removed')f.records.delete('a.txt')
      if(change==='replacement')f.records.set('a.txt',encode('change'))
      if(change==='denied')f.space.readDocument=async()=>{throw Error('forbidden')}
    }
    const hit=(await f.search('needle')).matches[0]
    const result=await f.search('needle',{refresh:()=>true,pagesFor(){edit();return []}})
    assert.deepEqual(result.matches,[])
    assert.equal(await verifyAttachment(f.client,hit),false)
  }
})

test('discard stale asynchronous results after superseding query or switching Space',async()=>{
  for(const toggle of ['space','query']){
    const f=fixture({'scan.jpeg':'image'})
    let valid=true
    const index={refresh:()=>true,async pagesFor(){
      if(toggle==='space')f.client.space={}
      else valid=false
      return [{page:1,text:'needle'}]
    }}
    assert.equal(await f.search('needle',index,()=>valid),null)
  }
})

test('bounded scan yields at most fifty hits and reports uncovered files',async()=>{
  const f=fixture(Object.fromEntries(Array.from({length:250},(_,i)=>[i+'.txt','item'])))
  const result=await f.search('absent')
  assert.equal(f.reads.length,100)
  assert.equal(result.skipped,150)
  const many=await f.search('item')
  assert.equal(many.matches.length,50)
  assert.equal(many.capped,true)
})

test('a new file listing invalidates old snippets after ACL-only changes',async()=>{
  const f=fixture({'f.txt':'needle','other.txt':'rest'})
  const {matches}=await f.search('needle')
  assert.equal(attachmentListingChanged(matches,f.files),false)
  for(const change of [{perm:'denied'},{pageDecoration:{hide:true}},{size:0},{lastModified:1}]){
    assert.equal(attachmentListingChanged(matches,[{...f.files[0],...change},f.files[1]]),true)
  }
  assert.equal(attachmentListingChanged(matches,[f.files[1]]),true)
  assert.equal(attachmentListingChanged(matches,[f.files[0]]),false)
})
test('ordinary filenames with punctuation stay searchable by name without reading content',async()=>{
  const f=fixture({'A/Team@work [1].txt':'needle'})
  assert.equal(f.rows.length,1)
  assert.equal((await f.search('needle')).matches.length,0)
  assert.equal(f.reads.length,0)
})

test('skip binaries absent from a loaded index before reserving the read budget',async()=>{
  const f=fixture({...Object.fromEntries(Array.from({length:110},(_,i)=>[i+'.png','image'])),'wanted.pdf':'pdf'})
  const index={refresh:()=>true,hasEntry:(client,path)=>path==='wanted.pdf',pagesFor:()=>[{page:2,text:'needle'}]}
  const result=await f.search('needle',index)
  assert.equal(result.matches.length,1)
  assert.equal(result.skipped,110)
  assert.ok(f.reads.length>0&&f.reads.every(name=>name==='wanted.pdf'))
})

// Exercise the real search handlers. The two barriers represent slow reads,
// not timers: a listing or index event may arrive between any pair of reads.
function hubFixture(t,fixture,index){
  const nodes=[],listeners=new Map(),completed=[],open=[]
  class Element {
    constructor(tag){
      this.tag=tag;this.children=[];this.dataset={};this.value=''
      this.classList={toggle(){}}
      nodes.push(this)
    }
    set textContent(value){
      this.text=value
      if('attachmentSummary' in this.dataset&&value.startsWith('Attachment matches '))completed.shift()?.resolve()
    }
    get textContent(){return this.text}
    append(...nodes){this.children.push(...nodes)}
    add(option){if(!this.children.length)this.value=option.value;this.append(option)}
    replaceChildren(){this.children=[]}
    contains(el){return this.children.includes(el)}
    setAttribute(){}
    showModal(){this.open=true}
    focus(){document.activeElement=this}
    scrollIntoView(){}
    remove(){}
    close(){this.open=false;this.onclose?.()}
  }
  const globals={window:new EventTarget(),document:Object.assign(new EventTarget(),{
    createElement:tag=>new Element(tag),body:new Element('body'),baseURI:'https://example.test/Space/',querySelector:()=>null
  }),Option:class{constructor(label,value){this.value=value}}}
  t.after(()=>nodes.find(n=>n.tag==='dialog')?.close())
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key]})
  }
  const {client,files}=fixture
  client.clientSystem={localSyscall:async key=>key==='space.listFiles'?files:{ready:false}}
  client.eventHook={addLocalListener:(k,fn)=>listeners.set(k,fn),removeLocalListener:k=>listeners.delete(k)}
  openHub(client,true,false,true,null,index,(...args)=>open.push(args))
  const dialog=nodes.find(n=>n.tag==='dialog')
  const input=nodes.find(n=>n.type==='search')
  const list=nodes.find(n=>n.className==='jwh-results')
  return {dialog,list,open,
    query(){input.value='needle';input.oninput()},
    emit:listing=>listeners.get('file:listed')(listing),
    removed:path=>listeners.get('file:deleted')(path),
    done(){const end=Promise.withResolvers();completed.push(end);return end.promise}
  }
}

test('listing during final verification discards previously verified rows even if the file API is stale',{timeout:5000},async t=>{
  const f=fixture({'a.txt':'needle','b.txt':'needle','c.txt':'needle'})
  const barrier=Promise.withResolvers(),resume=Promise.withResolvers()
  const read=f.space.readDocument
  let times=0
  f.space.readDocument=async name=>{
    if(name==='c.txt'&&++times===2){barrier.resolve();await resume.promise}
    return read(name)
  }
  const hub=hubFixture(t,f)
  const complete=hub.done()
  hub.query()
  await barrier.promise
  const changed=[{...f.files[0],perm:'denied'},{...f.files[1],pageDecoration:{hide:true}},f.files[2]]
  hub.emit(changed)
  resume.resolve()
  await complete
  assert.deepEqual(hub.list.children.map(x=>x.dataset.path),['c.txt'])
  const button=hub.list.children[0]
  hub.emit(changed)
  assert.equal(hub.list.children[0],button)
})

test('switching OCR clears visible snippets synchronously and invalidates pending navigation',{timeout:5000},async t=>{
  const f=fixture({'a.pdf':'pdf'})
  const index={refresh:()=>true,pagesFor:()=>[{page:2,text:'needle'}]}
  const hub=hubFixture(t,f,index)
  const complete=hub.done()
  hub.query()
  await complete
  const click=hub.list.children[0].onclick()
  document.dispatchEvent(new Event('jwk-index-changed'))
  assert.equal(hub.list.children.length,0)
  await click
  assert.deepEqual(hub.open,[])
})

test('index changes from refresh reuse its completion without starting another refresh',{timeout:5000},async t=>{
  const f=fixture({'a.pdf':'pdf'})
  let refreshes=0
  const index={refresh(){
    refreshes++
    document.dispatchEvent(new Event('jwk-index-changed'))
    return true
  },pagesFor:()=>[{page:1,text:'needle'}]}
  const hub=hubFixture(t,f,index)
  const complete=hub.done()
  hub.query()
  await complete
  assert.equal(refreshes,1)
  assert.equal(hub.list.children[0].dataset.page,'1')
})


test('a cached listing cannot restore a later deletion',{timeout:5000},async t=>{
  const f=fixture({'a.txt':'needle','b.txt':'needle'})
  const hub=hubFixture(t,f)
  const complete=hub.done()
  hub.query()
  await complete
  hub.emit([...f.files])
  const refreshed=hub.done()
  f.files.shift()
  hub.removed('a.txt')
  await refreshed
  assert.deepEqual(hub.list.children.map(x=>x.dataset.path),['b.txt'])
})
