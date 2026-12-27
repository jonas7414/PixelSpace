import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/ai-documents.js',import.meta.url))
const {allowed,excerpt,payload,verifiedAnswer,documentSession,dispatch}=await import('data:text/javascript;base64,'+src.toString('base64'))
const bytes=new TextEncoder().encode('private margin\nA sample line\nanother page')
const meta={name:'QA/Guide.txt',size:bytes.length,lastModified:777,perm:'rw'}
const sha=data=>createHash('sha256').update(data).digest('hex')
const pages=[{page:2,text:'private margin\nA sample line\nanother page'}]
const piece=()=>excerpt(pages[0],15,28)
test('strict paths, permissions and size limits',()=>{
  for(const name of ['QA/A.pdf','QA/A.JPG','QA/A.png','QA/A.jpeg',meta.name])assert(allowed({...meta,name}))
  for(const name of ['../Other.txt','QA/.secret.txt','QA/_plug.png','Library/Guide.pdf','WorkspaceTransfers/Today.txt','秘密/密碼.txt','Tokens.txt','A#B.txt','QA/Key.md','Home.txt','A.json','X%20.pdf','QA/Passwords.txt','Private/Diary.txt','QA/A.psbin.txt','config/info.jpg'])
    assert(!allowed({...meta,name}),name)
  for(const other of [{perm:'ro'},{size:0},{size:1048577},{size:8388609,name:'L.pdf'},{pageDecoration:{hide:true}}])assert(!allowed({...meta,...other}))
})
test('only explicit ranges and question leave the tab, with no path or metadata',()=>{
  const input=payload('What?', [piece()])
  assert.deepEqual(JSON.parse(input),{question:'What?',sources:[{id:1,page:2,text:'A sample line'}]})
  assert.throws(()=>payload('What?',[]))
  assert.throws(()=>payload('What?',Array(6).fill(piece())))
  assert.throws(()=>payload('What?', [{...piece(),text:'x'.repeat(8000)}]))
  for(const [from,to] of [[-1,2],[1,1],[1,100],[1,1.5]])assert.throws(()=>excerpt(pages[0],from,to))
  for(const text of ['😀abc','\ud800abc'])assert.throws(()=>excerpt({page:1,text},0,1))
})
test('secrets outside a selected line, inside questions and unsafe code fail closed',()=>{
  for(const text of ['password: hidden','#private','#私人','#機密','private: true','postgres://name:val@server','redis://name@host','gho_example','AKIA'+'X'.repeat(16),'tester@example.invalid','Authorization: Bearer val','-----BEGIN PRIVATE KEY-----','api_key=1','密碼：abc','cookie: id=val','access_token=x','space-lua','$'+'{x}','abc\0def','https://x/?token=foo','"secret": "x"']){
    assert.throws(()=>excerpt({page:1,text:'ok\n'+text},0,2),text)
    assert.throws(()=>payload(text,[piece()]),text)
  }
})
test('every citation must refer to an exact selected page, fragment and quote',()=>{
  const check=obj=>verifiedAnswer(JSON.stringify(obj),[piece()])
  const citation={id:1,page:2,quote:'sample'}
  const good={answer:'<img src=x onerror=alert(1)>',citations:[citation]}
  assert.deepEqual(check(good),good)
  for(const bad of [{page:1},{id:2},{id:'1'},{quote:'Sample'},{quote:'margin'},{quote:''},{quote:' '},{path:'Other'}])
    assert.throws(()=>check({...good,citations:[citation,{...citation,...bad}]}))
  for(const evil of [{citations:[]},{answer:''},{answer:1},{answer:'api_key=xx'},{html:'hello'}])
    assert.throws(()=>check({...good,...evil}))
})
function fixture(){
  const base='https://local.invalid/jonas-notes/'
  globalThis.document={baseURI:base}
  globalThis.location=new URL(base+'Test')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}})
  const cfg={readOnly:false,shareOwnerId:'owner',spaceFolderPath:'/scope'}
  const state={cfg:{...cfg},meta:{...meta},bytes:bytes.slice(),sha:sha(bytes),user:'fixture',index:pages,access:'rw',spacePath:'/scope'}
  const client={bootConfig:cfg,currentPath:()=>'Test.md',isReadOnlyMode:()=>false,
    clientSystem:{localSyscall:async(key,args)=>{
      if(key==='system.getProfile')return {username:state.user}
      assert.deepEqual(args,[state.meta.name])
      if(key==='space.getFileMeta')return state.meta
      assert.equal(key,'space.readFileWithMeta')
      return {data:state.bytes,meta:state.meta}
    }},
    fullIndexCompleted:true,pageListSource:'index',ui:{viewState:{allPages:[]}},
    space:{}}
  const attachments={refresh:async()=>true,pagesFor:async()=>state.index}
  globalThis.fetch=async(url,options)=>{
    assert.match(options.headers.Accept,/text\/event-stream;q=0/)
    assert.equal(options.redirect,'error')
    assert.equal(options.cache,'no-store')
    if(url==='/jonas-notes/.config')return Response.json(state.cfg)
    if(url==='/jonas-notes/.fs')return Response.json([state.meta],{headers:{'X-Space-Path':state.spacePath}})
    assert.equal(url,'/jonas-notes/.fs/'+state.meta.name)
    assert.equal(options.headers['X-Get-Meta'],'true')
    return new Response(null,{headers:{'X-Permission':state.access,'X-Content-Length':String(state.meta.size),
      'X-Last-Modified':'777',ETag:'"sha256:'+state.sha+'"'}})
  }
  const controller=new AbortController()
  const session=documentSession(client,attachments)
  const read=file=>session.read({...state.meta},controller.signal,file)
  return {state,client,session,read,controller}
}
test('Space and identity anchored before loading document and checked again before use',async()=>{
  for(const change of [
    x=>delete x.state.cfg.readOnly,x=>x.state.cfg.shareOwnerId='other',x=>x.state.cfg.spaceFolderPath='/other',x=>x.state.cfg.ephemeralStorage=true,
    x=>x.state.user='another',x=>x.client.space={},x=>x.client.isReadOnlyMode=()=>true,x=>x.controller.abort(),
    x=>x.state.access='ro',x=>x.state.meta.perm='ro',x=>x.state.sha='0'.repeat(64),x=>x.state.bytes[0]=120,
    x=>{x.state.bytes[0]=120;x.state.sha=sha(x.state.bytes)},x=>x.client.currentPath=()=>'Other.md',
    x=>x.client.ui.viewState.allPages.push({name:'QA/Guide',pageDecoration:{hide:true}}),
    ()=>document.baseURI='https://local.invalid/clay-notes/',()=>navigator.onLine=false
  ]){
    const x=fixture()
    const files=await x.session.list(x.controller.signal)
    assert.deepEqual(files,[meta])
    const file=await x.read()
    assert.equal(file.pages[0].text,new TextDecoder().decode(bytes))
    await x.read(file)
    change(x)
    await assert.rejects(x.read(file))
  }
  const x=fixture()
  x.state.spacePath='/other'
  await assert.rejects(x.session.list(x.controller.signal))
})
test('changed OCR index, stale hash or missing index invalidate selection',async()=>{
  const x=fixture()
  x.state.meta.name='QA/Guide.pdf'
  const file=await x.read()
  assert.deepEqual(file.pages,pages)
  for(const next of [[{page:2,text:'Edited'}],[],[{page:2,text:'secret: abc'}]]){
    x.state.index=next
    await assert.rejects(x.read(file))
  }
})
test('deadline applies at confirmation and dispatch only, never after an authorized request',async()=>{
  let now=10,sent=0,advance=0,verified=0
  const request=new AbortController()
  const send=()=>dispatch(async({signal,check,until})=>{
    assert.equal(signal,request.signal)
    assert.equal(until,20)
    await check('before')
    sent++
    now+=15
    await check('after')
    return 'ok'
  },request.signal,20,async()=>{now+=advance;verified++},()=>now)
  assert.equal(await send(),'ok')
  assert.equal(verified,2)
  await assert.rejects(send())
  now=19;advance=1
  await assert.rejects(send())
  now=10;request.abort()
  await assert.rejects(send())
  assert.equal(sent,1)
})
