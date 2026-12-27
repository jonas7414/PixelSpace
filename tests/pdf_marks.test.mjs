import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
const source=await readFile(new URL('../Library/Jonas/study-desk.js',import.meta.url),'utf8')
const {pdfSession,pdfMark,pdfRanges,openDesk}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {pdfSession,pdfMark,pdfRanges}').toString('base64'))
const path='Books/白皮書.pdf'
function setup(){
  const db=new Map(),writes=[]
  const file={data:new TextEncoder().encode('%PDF-1.7\nsample\n'),perm:'rw'}
  const meta=()=>({name:path,perm:file.perm,size:file.data.byteLength})
  const space={
    async getDocumentMeta(){if(file.gone)throw Error('gone');return meta()},
    async readDocument(){return {meta:meta(),data:file.data.slice()}}
  }
  const client={space,pageListSource:"index",ui:{viewState:{allPages:[]}},bootConfig:{shareOwnerId:'reader'},isReadOnlyMode:()=>false,clientSystem:{
    async localSyscall(op,[key,value]){
      if(op==='clientStore.get')return structuredClone(db.get(key))
      writes.push(op)
      if(op==='clientStore.set')db.set(key,structuredClone(value))
      else if(op==='clientStore.delete')db.delete(key)
      else throw Error('unexpected write')
    }
  }}
  const session=(scope='one',name=path,live=()=>true)=>pdfSession(client,name,scope,live)
  return {client,file,writes,db,session}
}
test('local PDF notes round-trip, avoid duplicates, delete the last entry and leave the document untouched',async()=>{
  const {file,writes,db,session}=setup()
  const before=file.data.slice()
  const a=session()
  assert.deepEqual((await a.read()).marks,[])
  const mark=await pdfMark(4,'Memo')
  await a.change(mark)
  await a.change(mark)
  assert.deepEqual((await session().read()).marks,[mark])
  assert.deepEqual((await session('other').read()).marks,[])
  assert.deepEqual(file.data,before)
  await a.change(mark,true)
  assert.equal(db.size,0)
  assert.deepEqual(writes,['clientStore.set','clientStore.delete'])
})
test('selection uses page, UTF-16 positions and text digest; no copy of original excerpt',async()=>{
  const text='段落一\n文字🗃️與重複文字'
  const mark=await pdfMark(2,'',text,4,10)
  assert(!JSON.stringify(mark).includes('文字'))
  assert.deepEqual(await pdfRanges([mark],2,text),[[4,10]])
  assert.deepEqual(await pdfRanges([mark],1,text),[])
  assert.deepEqual(await pdfRanges([mark],2,text+'X'),[])
  assert.deepEqual(await pdfRanges([mark,await pdfMark(2,'Second',text,9,12)],2,text),[[4,12]])
  for(const args of [[0,'X'],[2.5,'X'],[2,''],[1,'X'.repeat(2001)],[2,'',text,3,2],[2,'',text,1,99]])
    await assert.rejects(pdfMark(...args))
})
test('replacement, removal and permission drift invalidate prior reads and prevent writes',async()=>{
  const {file,session,writes,client}=setup()
  const a=session()
  const mark=await pdfMark(1,'Private')
  await a.read()
  await a.change(mark)
  file.data[file.data.length-1]++
  await assert.rejects(a.change(mark,true))
  await assert.rejects(a.read())
  assert.deepEqual((await session().read()).marks,[])
  file.data[file.data.length-1]--
  file.perm='none'
  await assert.rejects(a.read())
  file.perm='ro'
  await assert.rejects(a.change(mark,true))
  file.perm='rw'
  file.gone=true
  await assert.rejects(a.read())
  file.gone=false
  client.bootConfig.shareOwnerId='other'
  await assert.rejects(a.read())
  assert.deepEqual((await session().read()).marks,[])
  assert.equal(writes.length,1)
})
test('stale clients, malformed records, protected paths and revoked access during a read fail closed',async()=>{
  const {client,session,db,file,writes}=setup()
  const mark=await pdfMark(3,'ABC')
  for(const name of ['Library/Doc.pdf','../Doc.pdf','Doc.jpg'])assert.throws(()=>session('s',name))
  const a=session()
  await a.read()
  const raw=client.clientSystem.localSyscall
  client.clientSystem.localSyscall=async(...args)=>{
    const result=await raw(...args)
    file.perm='none'
    return result
  }
  await assert.rejects(a.change(mark))
  assert.equal(writes.length,0)
  client.clientSystem.localSyscall=raw
  file.perm='rw'
  await a.change(mark)
  db.set([...db.keys()][0],[{page:0,text:'bad'}])
  await assert.rejects(a.read())
  await assert.rejects(session('one',path,()=>false).read())
  client.space={...client.space}
  await assert.rejects(a.change(mark))
})


test('no writes in a read-only session or after closing the pane during an asynchronous read',async()=>{
  const {session,client,writes}=setup()
  let active=true
  const m=await pdfMark(1,'First')
  const a=session('one',path,()=>active)
  await a.read()
  client.isReadOnlyMode=()=>true
  await assert.rejects(a.change(m))
  client.isReadOnlyMode=()=>false
  const read=client.space.readDocument
  client.space.readDocument=async()=>{active=false;return read()}
  await assert.rejects(a.change(m))
  assert.equal(writes.length,0)
})
test('PDF reference jump, invalidated index during refresh and removal tear down stale views',async t=>{
  class Element extends EventTarget{
    constructor(){super();this.value='';this.dataset={};this.style={};this.kids=[];this.isConnected=false}
    append(...values){this.kids.push(...values);this.firstChild=this.kids[0]}
    replaceChildren(...values){this.kids=[];this.append(...values)}
    after(n){n.isConnected=true}
    remove(){this.isConnected=false}
    focus(){}
    checkValidity(){return true}
    setAttribute(k,v){this[k]=v}
  }
  const elements=[],editor=new Element()
  const document=Object.assign(new EventTarget(),{
    baseURI:'https://example.test/one/',
    createElement:tag=>{const e=new Element();e.tag=tag;elements.push(e);return e},
    getElementById:id=>id==='sb-editor'?editor:undefined
  })
  const globals={document,window:new EventTarget(),MutationObserver:class{observe(){}disconnect(){}}}
  for(const [name,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,value})
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name]})
  }
  const {client,file}=setup(),listeners=new Map()
  client.eventHook={
    addLocalListener:(key,fn)=>listeners.set(key,fn),
    removeLocalListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key)}
  }
  const base=client.clientSystem.localSyscall
  const entry={name:path,perm:'rw',size:file.data.length,lastModified:12345}
  let listing=[entry]
  client.clientSystem.localSyscall=(op,args)=>op==='space.listFiles'?listing:base(op,args)
  const has=name=>elements.find(e=>name in e.dataset)
  const wait=async ready=>{
    const deadline=Date.now()+4000
    while(!ready()){
      assert(Date.now()<deadline,String(ready))
      await new Promise(resolve=>setImmediate(resolve))
    }
  }
  let calls=0
  const attachments={
    async refresh(){if(++calls===3)throw Error('revoked');return calls!==4},
    async pagesFor(){
      if(calls===2)document.dispatchEvent(new Event('jwk-index-changed'))
      return [{page:2,text:'Reference'}]
    }
  }
  openDesk(client,false,'reference','index.md',null,attachments,{path,page:2})
  await wait(()=>has('pdfText'))
  const layer=has('pdfText')
  await wait(()=>layer.kids.includes('Reference'))
  assert.match(elements.find(e=>e.tag==='object').data,/#page=2$/)
  document.dispatchEvent(new Event('jwk-index-changed'))
  assert.equal(layer.kids.length,0)
  const number=elements.find(e=>e.type==='number')
  has('pdfRefresh').onclick()
  await wait(()=>calls===2&&!number.disabled)
  assert.equal(layer.kids.length,0)
  has('pdfRefresh').onclick()
  await wait(()=>calls===3&&!number.disabled)
  assert.equal(layer.kids.length,0,'do not fall back to a revoked index')
  has('pdfRefresh').onclick()
  await wait(()=>calls===4&&!number.disabled)
  assert.equal(layer.kids.length,0,'false signals an unavailable index')
  has('pdfRefresh').onclick()
  await wait(()=>layer.kids.includes('Reference'))
  listeners.get('file:deleted')(path)
  assert.equal(listeners.size,0)
  assert.equal(elements.find(e=>e.className==='jsd-view').kids.length,1)
  document.dispatchEvent(new Event('jwk-stop'))
  for(const event of ['resized','hidden','removed','hidden stem','index change','page indexed']){
    elements.length=0
    client.ui.viewState.allPages=[]
    listing=[entry]
    openDesk(client,false,'reference','index.md',null,attachments,{path,page:2})
    await wait(()=>has('pdfText')?.kids.includes('Reference'))
    listeners.get('file:listed')([entry])
    assert.equal(has('pdfText').kids[0],'Reference')
    if(event==='resized')listing=[{...entry,size:entry.size+1}]
    else if(event==='hidden')listing=[{...entry,pageDecoration:{hide:true}}]
    else if(event==='removed')listing=[]
    else client.ui.viewState.allPages=[{name:path.slice(0,-4),pageDecoration:{hide:true}}]
    if(event==='index change')document.dispatchEvent(new Event('jwk-index-changed'))
    else if(event==='page indexed')listeners.get('page:indexed')(path.slice(0,-4))
    else listeners.get('file:listed')(listing)
    assert.equal(has('pdfText').kids.length,0,event)
    assert.equal(listeners.size,0,event)
    assert.equal(elements.find(e=>e.className==='jsd-view').kids.length,1,event)
    document.dispatchEvent(new Event('jwk-stop'))
  }
  let reads=0
  client.space.readDocument=async()=>{reads++;throw Error('should not read')}
  for(const event of ['hidden','oversized','switched','unverified']){
    client.ui.viewState.allPages=[]
    elements.length=0
    client.pageListSource=event==='unverified'?'files':'index'
    const large={...entry,size:8388609}
    listing=event==='hidden'?[{...entry,pageDecoration:{hide:true}}]:event==='oversized'?[large]:[entry]
    if(event==='switched'){
      openDesk(client,false,'reference','index.md',null,attachments)
      await wait(()=>elements.some(e=>e.textContent===path))
      listing=[large]
      elements.find(e=>e.textContent===path).onclick()
    }else openDesk(client,false,'reference','index.md',null,attachments,{path,page:2})
    await wait(()=>elements.find(e=>e.role==='status')?.textContent)
    assert.equal(reads,0,event)
    assert(!elements.some(e=>e.tag==='object'),event)
    assert(!elements.find(e=>e.className==='jsd-list').kids.some(e=>e.textContent===path),event)
    document.dispatchEvent(new Event('jwk-stop'))
  }
})
test('reject hidden, oversized or resized PDFs before calling readDocument',async()=>{
  const {client,file,session}=setup()
  let reads=0
  const read=client.space.readDocument
  client.space.readDocument=async name=>{reads++;return read(name)}
  const meta=client.space.getDocumentMeta
  for(const spec of [{size:8388609},{size:-1},{size:NaN},{size:0},{pageDecoration:{hide:true}}]){
    client.space.getDocumentMeta=async()=>({...await meta(),...spec})
    await assert.rejects(session().read())
  }
  client.space.getDocumentMeta=meta
  for(const name of [path,path.slice(0,-4)]){
    client.ui.viewState.allPages=[{name,pageDecoration:{hide:true}}]
    await assert.rejects(session().read())
  }
  assert.equal(reads,0)
  client.ui.viewState.allPages=[]
  const opened=session()
  await opened.read()
  reads=0
  file.data=new Uint8Array(file.data.length+1)
  await assert.rejects(opened.read())
  assert.equal(reads,0)
})
test('a mismatched byte count or hidden document metadata excludes a changed PDF',async()=>{
  const {client,session}=setup()
  const read=client.space.readDocument
  for(const meta of [{size:300},{pageDecoration:{hide:true}}]){
    client.space.readDocument=async()=>{
      const record=await read()
      Object.assign(record.meta,meta)
      return record
    }
    await assert.rejects(session().read())
  }
})
