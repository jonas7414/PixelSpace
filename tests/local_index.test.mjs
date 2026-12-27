import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const src=await readFile(new URL('../Library/Jonas/attachment-index.js',import.meta.url))
const lib=await import('data:text/javascript;base64,'+src.toString('base64'))
const enc=new TextEncoder()
const bytes=enc.encode('%PDF-1.7\nfixture')
const sha256=createHash('sha256').update(bytes).digest('hex')
const row={path:'Work/Scan.pdf',sha256,text:'One\nTwo',pages:[{page:1,text:'One'},{page:2,text:'Two'}]}
const file=(files=[row],scope='/one/')=>new Blob([JSON.stringify({format:'ocr/1',scope,files})])
const setup=()=>{
  globalThis.document=Object.assign(new EventTarget(),{baseURI:'https://example.org/one/'})
  return {space:{}}
}
test('per-Space in-memory index, exact bytes, disconnection and legacy text',async()=>{
  const client=setup()
  const photo={path:'Work/Coffee.png',sha256,text:'coffee'}
  await lib.connect(client,file([row,photo]))
  assert.deepEqual(await lib.pagesFor(client,row.path,bytes),row.pages)
  assert.deepEqual(await lib.pagesFor(client,photo.path,bytes),[{page:1,text:'coffee'}])
  assert.deepEqual(await lib.pagesFor(client,row.path,enc.encode('different')),[])
  assert.deepEqual(await lib.pagesFor({space:{}},row.path,bytes),[])
  client.space={}
  assert.deepEqual(await lib.pagesFor(client,row.path,bytes),[])
  await lib.connect(client,file())
  lib.disconnect(client)
  assert.deepEqual(await lib.pagesFor(client,row.path,bytes),[])
})
test('a malformed, oversized or foreign index cannot leave old excerpts active',async()=>{
  const c=setup()
  for(const candidate of [file([row],'/two/'),file([row,row]),file([{...row,path:'Config/a.pdf'}]),
    file([{...row,path:'../outside.pdf'}]),file([{...row,pages:[{page:0,text:'zero'}]}]),
    file([{...row,pages:[{page:1,text:'A'},{page:1,text:'B'}]}]),
    {size:8388609,text:async()=>assert.fail('unexpected read')}]){
    await lib.connect(c,file())
    await assert.rejects(lib.connect(c,candidate))
    assert.deepEqual(await lib.pagesFor(c,row.path,bytes),[])
  }
})
test('local handle changes, removal and permission revocation stop returning old text',async()=>{
  const c=setup()
  let content=file(),permission='granted'
  const handle={getFile:async()=>content,queryPermission:async()=>permission}
  await lib.connect(c,handle)
  assert.equal(await lib.refresh(c),true)
  content=file([])
  await lib.refresh(c)
  assert.deepEqual(await lib.pagesFor(c,row.path,bytes),[])
  content=file()
  assert.equal(await lib.refresh(c),true)
  permission='denied'
  assert.equal(await lib.refresh(c),false)
  assert.deepEqual(await lib.pagesFor(c,row.path,bytes),[])
})
test('a late load cannot replace a newer choice or survive navigation',async()=>{
  const c=setup()
  let resolve
  const slow={size:100,text:()=>new Promise(r=>resolve=r)}
  const pending=lib.connect(c,slow)
  await Promise.resolve()
  await lib.connect(c,file([]))
  resolve(await file().text())
  await pending.catch(()=>{})
  assert.deepEqual(await lib.pagesFor(c,row.path,bytes),[])
  await lib.connect(c,file())
  document.baseURI='https://example.org/two/'
  assert.deepEqual(await lib.pagesFor(c,row.path,bytes),[])
})
