import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'

const source = readFileSync(new URL('../Library/Jonas/save-status.js',import.meta.url))
const {watchRevision} = await import('data:text/javascript;base64,'+source.toString('base64'))

function setup(t){
  const bus = new EventTarget(), sw = new EventTarget()
  sw.controller = {}
  const nav = {onLine:true,serviceWorker:sw}
  for (const [name,value] of [['window',bus],['navigator',nav]]) {
    const prev=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>{if(prev)Object.defineProperty(globalThis,name,prev);else delete globalThis[name]})
  }
  const client={currentPath:()=> 'A.md',contentManager:{lastKnownDiskText:'合成草稿'},
    realtimeEvents:{source:new EventTarget()},ui:{viewState:{isOnline:true}}}
  const ctrl=new AbortController()
  t.after(()=>ctrl.abort())
  let calls=0
  const check=watchRevision(client,ctrl.signal,()=>{calls++;check('sync')})
  function change(text,name='A.md',stream=client.realtimeEvents.source){
    const revision={algorithm:'sha256',hash:createHash('sha256').update(text).digest('hex')}
    stream.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({action:'change',name,revision})}))
  }
  function worker(type,path,source=sw.controller){
    sw.dispatchEvent(Object.assign(new Event('message'),{data:{path,type},source}))
  }
  return {check,change,client,worker,nav,bus,ctrl,calls:()=>calls}
}

test('local, offline, exact server acknowledgement and subsequent edit',async t=>{
  const f=setup(t)
  assert.equal(f.check('saved'),'local')
  f.nav.onLine=false
  f.bus.dispatchEvent(new Event('offline'))
  assert.equal(f.check(),'offline')
  f.nav.onLine=true
  f.worker('file-sync-complete','A.md')
  assert.equal(f.check(),'local')
  f.change('合成草稿')
  await waitFor(()=>f.check()==='synced')
  assert.equal(f.check('modified'),'local')
  assert.equal(f.check('saved'),'local')
})

test('rejects stale, other-page and detached stream events',async t=>{
  const f=setup(t)
  f.change('舊的版本')
  f.change('合成草稿','B.md')
  const old=f.client.realtimeEvents.source
  f.client.realtimeEvents.source=new EventTarget()
  f.check()
  f.change('合成草稿','A.md',old)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.check(),'local')
  f.change('合成草稿')
  f.check('modified')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.check(),'local')
  f.ctrl.abort()
  const before=f.calls()
  f.change('合成草稿')
  f.bus.dispatchEvent(new Event('online'))
  assert.equal(f.calls(),before)
})

test('revision before local save and worker error/conflict isolation',async t=>{
  const f=setup(t)
  f.change('新版本')
  f.client.contentManager.lastKnownDiskText='新版本'
  f.check('saved')
  await waitFor(()=>f.check()==='synced')
  f.worker('sync-error','A.md',{})
  f.worker('sync-error','B.md')
  assert.equal(f.check(),'synced')
  f.worker('sync-error','A.md')
  assert.equal(f.check(),'error')
  f.worker('sync-conflict','A.md')
  assert.equal(f.check(),'conflict')
  f.client.currentPath=()=> 'B.md'
  assert.equal(f.check(),'local')
})

test('an old confirmation cannot survive a disconnect or a replacement stream',async t=>{
  const f=setup(t)
  f.change('合成草稿')
  await waitFor(()=>f.check()==='synced')
  f.nav.onLine=false
  assert.equal(f.check('sync'),'offline')
  f.nav.onLine=true
  assert.equal(f.check('sync'),'local')
  f.change('合成草稿')
  await waitFor(()=>f.check()==='synced')
  f.client.realtimeEvents.source=new EventTarget()
  assert.equal(f.check('sync'),'local')
  f.change('合成草稿')
  await waitFor(()=>f.check()==='synced')
})

async function waitFor(fn){
  const until=Date.now()+2000
  while(!fn()){
    assert.ok(Date.now()<until,'server verification timeout')
    await new Promise(resolve=>setImmediate(resolve))
  }
}
