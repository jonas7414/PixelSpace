import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/dual-window.js',import.meta.url))
const {dualSession,dualPath,windowFeatures}=await import('data:text/javascript;base64,'+src.toString('base64'))

const a='Notes/Test.md',b='筆記/第二 篇.md'
function setup(slug='jonas-notes'){
  const base='https://example.invalid/'+slug+'/'
  globalThis.document={baseURI:base}
  globalThis.location=new URL('Notes/Test',base)
  const calls=[],files=[a,b,'index.md','Library/X.md','notes/test.md','Only.md'].map(name=>({name,perm:name==='Only.md'?'ro':'rw'}))
  const cfg={shareOwnerId:'user-1',spaceFolderPath:'space-a',readOnly:false}
  const remote={...cfg}
  const client={bootConfig:cfg,space:{},isReadOnlyMode:()=>false,currentPath:()=>a,getIndexRef:()=>({path:'index.md'}),
    clientSystem:{localSyscall:async command=>{
      assert.equal(command,'space.listFiles')
      return files
    }}}
  globalThis.fetch=async(url,opts)=>{
    const target=new URL(url,base)
    calls.push(target.pathname)
    assert.equal(target.origin,location.origin)
    assert(target.href.startsWith(base))
    assert.equal(opts.redirect,'error')
    assert.equal(opts.credentials,'same-origin')
    assert.equal(opts.cache,'no-store')
    if(target.href===base+'.config')return Response.json(remote)
    assert.equal(opts.method,'HEAD')
    assert.match(opts.headers.Accept,/text\/event-stream;q=0/)
    return new Response(null,{headers:{'X-Permission':'rw','X-Content-Type':'text/markdown','Content-Type':'application/octet-stream'}})
  }
  const session=dualSession(client,()=>true)
  return {client,base,session,files,calls,remote}
}
test('noncanonical, system, hidden, ambiguous and extension-like names are excluded',()=>{
  for(const name of ['../x.md','/x.md','.index.md','x/..','A/B.txt','Library/X.md','A/Config.md','x/_plug/A.md',
    'X/.git/HEAD.md','A/ps-recycle/C.md','Templates/U.md','A#Title.md','A$pos.md','x%2fY.md','x@1.md',
    'A\\B.md','x/ /b.md','https://example.invalid/t.md','A\u202e.md','dir/.. /x.md','A.js.md','A.md.md',' ...md',' .md','Foo//x.md'])
    assert.equal(dualPath(name),false,name)
  assert(dualPath(b))
})
test('only another existing writable page can open in the current space without reading or writing bodies',async()=>{
  for(const slug of ['clay-notes','jonas-notes']){
    const {session,base,calls}=setup(slug)
    assert.deepEqual(await session.list(),[b])
    for(const name of [a,'notes/test.md','Only.md','index.md','Removed.md','../Other.md'])await assert.rejects(session.prepare(name))
    assert.equal(calls.length,0)
    const url=await session.prepare(b)
    assert.equal(url,base+encodeURI('筆記/第二 篇'))
    assert.equal(session.verify(b),url)
    assert.equal(calls.length,3)
    assert(calls.some(path=>path.endsWith('/.fs/Notes/Test.md')))
    assert(calls.some(path=>path.endsWith('/.fs/'+encodeURI(b))))
  }
})
test('role, identity, active file, site or session changes after selection invalidate the launch',async()=>{
  for(const mutate of [
    x=>{x.client.isReadOnlyMode=()=>true},x=>{x.client.bootConfig.readOnly=true},
    x=>{x.client.space={}},x=>{x.client.currentPath=()=>b},x=>{x.client.bootConfig.shareOwnerId='changed'},
    x=>{x.client.bootConfig.spaceFolderPath='other'},()=>{location.pathname='/clay-notes/Second'},
    ()=>{document.baseURI='https://other.invalid/jonas-notes/'}
  ]){
    const x=setup()
    await x.session.list()
    await x.session.prepare(b)
    mutate(x)
    assert.throws(()=>x.session.verify(b))
  }
})
test('permission, path or owner changes during lookup fail closed',async()=>{
  for(const failure of ['owner','folder','role','403','ro','delete','race']){
    const {client,session,remote,files}=setup()
    await session.list()
    if(failure==='owner')remote.shareOwnerId='another'
    if(failure==='folder')remote.spaceFolderPath='other'
    if(failure==='role')remote.readOnly=true
    if(failure==='delete')files.splice(1,1)
    const orig=globalThis.fetch
    globalThis.fetch=async(url,opts)=>{
      if(opts.method==='HEAD'){
        if(failure==='403')return new Response(null,{status:403})
        if(failure==='ro')return new Response(null,{headers:{'X-Permission':'ro'}})
        if(failure==='race')client.space={}
      }
      return orig(url,opts)
    }
    await assert.rejects(session.prepare(b))
    assert.throws(()=>session.verify(b))
  }
})
test('desktop popup requests right half of available screen, mobile navigation stays isolated',()=>{
  const screen={availWidth:1920,availHeight:1080,availLeft:0,availTop:0}
  const features=windowFeatures(1200,screen)
  assert.match(features,/noopener/)
  assert.match(features,/width=960/)
  assert.match(features,/left=960/)
  assert.equal(windowFeatures(390,screen),'noopener')
  assert.equal(windowFeatures(1360,{availWidth:360,availHeight:720}),'noopener')
})
