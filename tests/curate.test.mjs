import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const src=readFileSync(new URL('../Library/Jonas/curate.js',import.meta.url))
const {ordinary,tags,rename,combine,writeVersion}=await import('data:text/javascript;base64,'+src.toString('base64'))
test('ordinary editable notes only',()=>{
  for(const path of ['A/../B.md','A/Config.md','Library/A.md','Databases/X.md','PS-Recycle/A.md','a#b.md','index.md','Inbox/A.md','A/.x.md','B.md\n'])assert(!ordinary(path),path)
  assert(ordinary('A/工作.md'))
})
test('only native hashtag spans change; preserve protected syntax and similar names',()=>{
  const text='#old #older '+String.fromCharCode(96)+'#old'+String.fromCharCode(96)
  const children=[{type:'Hashtag',from:0,to:4},{type:'Hashtag',from:5,to:11},
    {type:'InlineCode',children:[{type:'Hashtag',from:13,to:17}]}]
  const spans=tags(text,{children})
  assert.deepEqual(spans.map(s=>s.name),['old','older'])
  assert.equal(rename(text,spans,'old','新標籤'),'#新標籤'+text.slice(4))
  for(const value of ['x /','x\n#y','000','meta','meta/x','x-'])assert.throws(()=>rename(text,spans,'old',value))
  assert.throws(()=>rename('drift',spans,'old','new'))
})
test('merged page keeps backlinks and safely fences active material',()=>{
  const text=String.fromCharCode(96).repeat(3)+'space-lua\nprint(1)'
  const out=combine([{path:'A.md',text},{path:'B.md',text:'Body'}])
  assert(out.includes('[[A]]')&&out.includes('[[B]]')&&out.includes(String.fromCharCode(96).repeat(4)+'text'))
})
test('conditional writes never retry a conflict or assume success without readback',async()=>{
  let writes=0
  const send=async opts=>{writes++;assert.equal(opts.headers['If-Match'],'old');return new Response('',{status:412})}
  await assert.rejects(writeVersion(send,()=>assert.fail(),'old','new','abc'))
  assert.equal(writes,1)
  await assert.rejects(writeVersion(async opts=>{
    assert.equal(opts.headers['If-None-Match'],'*')
    return new Response('',{headers:{ETag:'new'}})
  },async()=>({text:'different'}),null,'new','abc'))
})
test('native offsets are mapped back to mixed line endings and embedded CR cannot shorten fences',()=>{
  const text='#old\r\n#old\n#old\r\n'
  const spans=tags(text,{children:[0,5,10].map(from=>({type:'Hashtag',from,to:from+4}))})
  assert.equal(rename(text,spans,'old','new'),text.replaceAll('#old','#new'))
  const tick=String.fromCharCode(96)
  const out=combine([{path:'A.md',text:tick.repeat(2)+'\r'+tick+'space-lua'},{path:'B.md',text:'Body'}])
  assert(out.includes(tick.repeat(4)+'text'))
  for(const n of ['A.v1.md','A.pdf.md'])assert(!ordinary(n))
})
test('scope and conflict checks remain in force through the final write',async()=>{
  const {noteAccess}=await import('data:text/javascript;base64,'+src.toString('base64'))
  const {createHash}=await import('node:crypto')
  const base='https://example.invalid/jonas-notes/'
  globalThis.location=new URL('Current',base)
  globalThis.document={baseURI:base}
  Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true})
  const cfg={spaceFolderPath:'fixture',shareOwnerId:'a'.repeat(64),readOnly:false}
  const path='Editable.md',allPages=[{name:'Hidden',pageDecoration:{hide:true}}]
  const client={bootConfig:cfg,space:{},isReadOnlyMode:()=>false,currentPath:()=>'Current.md',
    getIndexRef:()=>({path:'Landing.md'}),ui:{viewState:{allPages}},fullIndexCompleted:true,
    psOfflineErrors:new Map(),pageListSource:'index',clientSystem:{localSyscall:async(name,args)=>{
      if(name==='sync.isEnabled'||name==='sync.hasInitialSyncCompleted')return true
      if(name==='sync.performFileSync'){synced.push(args[0]);throw Error('worker unavailable')}
      assert.equal(name,'space.readFileWithMeta')
      return {data:new TextEncoder().encode(text),meta:{name:path,perm:'rw'}}
    }}}
  const synced=[]
  let text='first',puts=0
  globalThis.fetch=async(url,opts)=>{
    const revision=()=>'"sha256:'+createHash('sha256').update(text).digest('hex')+'"'
    if(opts.method==='PUT'){
      puts++
      if(opts.headers['If-Match']!==revision())return new Response(null,{status:412})
      text=opts.body
      return new Response(null,{headers:{ETag:revision()}})
    }
    if(url.pathname.endsWith('.config'))return Response.json(cfg)
    if(url.pathname.endsWith('.fs'))return Response.json([path,'Hidden.md','Current.md','Landing.md'].map(name=>({name,perm:'rw',size:10})),{headers:{'X-Space-Path':'fixture'}})
    return new Response(text,{headers:{'X-Permission':'rw','X-Content-Type':'text/markdown',
      'Content-Type':'application/octet-stream','X-SilverBullet-Revision':'"sha256:'+createHash('sha256').update(text).digest('hex')+'"'}})
  }
  const api=noteAccess(client,()=>true,async()=>true)
  assert.deepEqual(await api.list(),[path])
  const prior=await api.read(path)
  await assert.rejects(api.write(path,prior,'new',[],Date.now()-1))
  text='<<<<<<< conflict'
  await assert.rejects(api.read(path))
  text='first'
  client.psOfflineErrors.set(path,'conflict')
  await assert.rejects(api.read(path))
  client.psOfflineErrors.clear()
  allPages.push({name:'Editable',pageDecoration:{hide:true}})
  await assert.rejects(api.write(path,prior,'new'))
  location=new URL('https://example.invalid/clay-notes/Current')
  await assert.rejects(api.identity())
  assert.equal(puts,0)
  location=new URL('Current',base)
  allPages.pop()
  const after=await api.write(path,prior,'new')
  assert.equal(text,'new')
  assert.equal(puts,1)
  text='second editor'
  await assert.rejects(api.write(path,after,prior.text))
  assert.equal(puts,1)
  assert.equal(text,'second editor')
  text='new'
  const restored=await api.write(path,after,prior.text)
  assert.deepEqual(restored,prior)
  assert.equal(text,'first')
  assert.equal(puts,2)
  assert.deepEqual(synced,[path,path])
})
