import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../Library/Jonas/curate.js',import.meta.url),'utf8')
const {capped,allocations}=await import('data:text/javascript;base64,'+Buffer.from(
  'export const allocations=[];const Uint8Array=new Proxy(globalThis.Uint8Array,{construct(t,args){if(typeof args[0]==="number")allocations.push(args[0]);return new t(...args)}});'+source+'\nexport {capped}').toString('base64'))
const encode=text=>new TextEncoder().encode(text)
const make=list=>new Response(new ReadableStream({start(stream){
  for(const chunk of list)stream.enqueue(chunk)
  stream.close()
}}))
test('small reads do not reserve the maximum file size',async()=>{
  const before=allocations.length
  assert.equal(await capped(make([encode('ok')]),8388608),'ok')
  assert(!allocations.slice(before).includes(8388608))
})
test('preserve multibyte text, split BOM, empty chunks, line endings and exact byte cap',async()=>{
  const text='\uFEFF第一段\r\n😀 test\r最後。',data=encode(text)
  for(let i=0;i<=data.length;i++){
    const parts=[data.subarray(0,i),new Uint8Array(0),data.subarray(i)]
    assert.equal(await capped(make(parts),data.length),text)
    await assert.rejects(capped(make(parts),data.length-1))
  }
  assert.equal(await capped(make([]),0),'')
})
test('incomplete, broken and overlong UTF-8 is rejected and the source is cancelled on overflow',async()=>{
  for(const b of [[0xe4,0xb8],[0xf0,0xff],[0xc0,0x8a],[0xed,0xa0,0x80]])
    await assert.rejects(capped(make(b.map(v=>Uint8Array.of(v))),99))
  let cancelled=false
  const open=new Response(new ReadableStream({pull(c){c.enqueue(encode('大'))},cancel(){cancelled=true}}))
  await assert.rejects(capped(open,5))
  assert(cancelled)
})
