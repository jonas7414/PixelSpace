import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const moduleFor=name=>import('data:text/javascript;base64,'+readFileSync(new URL('../Library/Jonas/'+name+'.js',import.meta.url)).toString('base64'))
const {askCodex,askScopedCodex}=await moduleFor('codex-tools')
const cfg={base:'/jonas-notes/',ready:true,user:'mock',email:'mock@example.invalid',binding:'one',version:2}
const client={clientSystem:{localSyscall:async()=>({username:'mock'})}}
globalThis.document={baseURI:'https://example.invalid/jonas-notes/'}
globalThis.location=new URL(document.baseURI)
test('a cancellation or changed source during binding never sends the excerpt',async()=>{
  for(const abort of [true,false]){
    const controller=new AbortController(),sent=[]
    let moved=false
    globalThis.fetch=async(url,opts)=>{
      const {action}=JSON.parse(opts.body)
      sent.push(action)
      if(abort)controller.abort()
      else moved=true
      return Response.json({...cfg,answer:'example'})
    }
    await assert.rejects(askScopedCodex(client,'rewrite','brief',{signal:controller.signal,until:Date.now()+120000,check:async()=>assert(!moved)}))
    assert.deepEqual(sent,['status'])
  }
})
test('existing plain asks remain available, scoped asks reject unbound endpoints',async()=>{
  const sent=[]
  globalThis.fetch=async(url,opts)=>{
    sent.push(JSON.parse(opts.body).action)
    return Response.json({...cfg,binding:undefined,version:undefined,answer:'legacy'})
  }
  assert.equal(await askCodex(client,'rewrite','brief'),'legacy')
  await assert.rejects(askScopedCodex(client,'rewrite','brief',{until:Date.now()+120000,signal:new AbortController().signal,check:async()=>{}}))
  await assert.rejects(askScopedCodex(client,'rewrite','brief'))
  assert.deepEqual(sent,['status','ask','status'])
})
const passage=(text,from=0)=>({type:'Document',children:[{type:'Paragraph',from,to:from+text.length,children:[{text}]}]})
test('only approved plain prose is replaced and other Markdown stays byte exact',async()=>{
  const {excerpt,replacement}=await moduleFor('ai-batch')
  const body='一段清楚的文字。',prefix='# Heading\n\n',after='\n\n[[Link]]\n'
  const row={text:prefix+body+after,path:'Example.md'}
  const span=excerpt(row,passage(body,prefix.length))
  assert.equal(span.text,body)
  assert.equal(replacement(row,span,'更清楚的文字。'),prefix+'更清楚的文字。'+after)
  for(const value of ['','[[Link]]','<img src=x>','- [ ] task','x\nnext','abc\u202e','secret: X','\u0024{code}',body])
    assert.throws(()=>replacement(row,span,value))
  for(const text of ['password: nope','API_KEY=key','---\nsecret: value','a\rb','含有 Bearer abc'])
    assert.throws(()=>excerpt({...row,text},passage(text)))
  assert.throws(()=>excerpt(row,{type:'Document',children:[{...passage(body).children[0],type:'FencedCode'}]}))
  assert.throws(()=>replacement({...row,text:'modified'},span,'new'))
})
test('one batch cannot follow a different Studio account or send after expiration',async()=>{
  let calls=0,state={...cfg}
  const sent=[]
  const prompt=scope=>askScopedCodex(client,'rewrite','example',scope)
  const scope={signal:new AbortController().signal,check:async()=>{},until:Date.now()+120000}
  globalThis.fetch=async(url,opts)=>{
    const fields=JSON.parse(opts.body)
    if(fields.action==='ask')sent.push(fields.binding)
    return Response.json({...state,answer:'safe'})
  }
  assert.equal(await prompt(scope),'safe')
  state={...cfg,binding:'two'}
  await assert.rejects(prompt(scope))
  assert.deepEqual(sent,['one'])
  const expired={...scope,signal:new AbortController().signal,check:async()=>{calls++;expired.until=Date.now()-1}}
  await assert.rejects(prompt(expired))
  assert.equal(calls,1)
  assert.deepEqual(sent,['one'])
  const phases=[]
  const valid={...scope,signal:new AbortController().signal,check:async phase=>{
    phases.push(phase)
    if(phase==='after')valid.until=Date.now()-1
  }}
  assert.equal(await prompt(valid),'safe')
  assert.deepEqual(sent,['one','two'])
  assert.deepEqual(phases,['before','after'])
})
