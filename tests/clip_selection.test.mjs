import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate} from 'node:timers/promises'
import test from 'node:test'
import {runInNewContext} from 'node:vm'

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
const source=read('scripts/clip-selection.js').trim()
const url='https://example.org/reading?q=clip#section'
const title='文章\r\n段落    📖'
const body='選取\r\n<img src=x onerror="alert(1)">'

async function run({href=url,name=title,text=body,allow=true,fail=false}={}){
  const writes=[],events=[],prompts=[]
  const context={
    URL,location:{href},document:{title:name},getSelection:()=>text,
    alert:()=>events.push('alert'),
    confirm:message=>{prompts.push(message);events.push('confirm');return allow},
    navigator:{clipboard:{writeText:async value=>{
      events.push('write')
      if(fail)throw Error('denied')
      writes.push(value)
    }}}
  }
  assert.equal(runInNewContext(source,context),undefined)
  await setImmediate()
  return {writes,events,prompts}
}

test('installed bookmark exactly matches the audited script',()=>{
  const lines=read('docs/Clip.md').split('\n').filter(l=>l.startsWith('javascript:'))
  assert.deepEqual(lines,['javascript:'+encodeURIComponent(source)])
  assert(!/\b(?:fetch|eval|Function|innerHTML|open|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|cookie)\b/.test(source))
})
test('one confirmation and a text-only clip without search or fragment',async()=>{
  const {writes,events,prompts}=await run()
  assert.deepEqual(writes,['PixelSpace Clip v1\nhttps://example.org/reading\n文章 段落    📖\n'+body.replace('\r','')])
  assert.deepEqual(events.slice(0,2),['confirm','write'])
  assert.match(prompts[0],/example\.org\/reading/)
  assert.doesNotMatch(prompts[0],/q=clip|#section/)
})
test('empty selection keeps an empty fourth field and falls back to the host',async()=>{
  assert.deepEqual((await run({name:' ',text:''})).writes,['PixelSpace Clip v1\nhttps://example.org/reading\nexample.org\n'])
})
test('cancellation and denied writes do not copy or retry',async()=>{
  assert.deepEqual((await run({allow:false})).events,['confirm'])
  const denied=await run({fail:true})
  assert.deepEqual(denied.events,['confirm','write','alert'])
  assert.deepEqual(denied.writes,[])
})
test('refuse unsafe sources, control characters and excess length without truncating',async()=>{
  const options=['file:///tmp/a','data:text/plain,a','javascript:1','https://user@example.org','https://user:pass@example.org','https://example.org/'+'a'.repeat(2048)].map(href=>({href}))
  options.push({name:'a'.repeat(181)},{text:'a'.repeat(32001)},{text:'a\u0000'},{text:'\u202Eevil'})
  for(const item of options)assert.deepEqual((await run(item)).events,['alert'])
  assert.equal((await run({text:'a'.repeat(32000),name:'字'.repeat(180)})).writes.length,1)
})
