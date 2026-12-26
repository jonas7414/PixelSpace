import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
globalThis.document={baseURI:'http://127.0.0.1/phase2/'}
const read=name=>readFileSync(new URL('../Library/Jonas/KnowledgeBase/'+name+'.js',import.meta.url))
const load=name=>import('data:text/javascript;base64,'+read(name).toString('base64'))
const {extraction,targetPath,copyAndVerify}=await load('note-tools')
const {setDone,localDay,parseBoard,visibleTask}=await load('projects')
const {readRows}=await load('../database-studio')
const board=(due,weekly=true)=>({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[{label:'Meeting',done:false,due,weekly,note:'Dev/Doc'}]}]})
test('date and format validation reject invalid recurrence, inaccessible paths and bad dates',()=>{
 for(const due of ['2024-02-30','2025-02-29',null,{},undefined])assert.equal(parseBoard(JSON.stringify(board(due))),null)
 for(const note of ['../clay','Library/Secret','/notes','a//b','http://example.test']) {
  const data=board('2024-02-29')
  data.projects[0].tasks[0].note=note
  assert.equal(parseBoard(JSON.stringify(data)),null)
 }
 assert.ok(parseBoard(JSON.stringify(board('2024-02-29'))))
})
test('repeating a completion or completing on two snapshots schedules exactly one identical task',()=>{
 const initial=board('2026-12-26')
 const first=setDone(initial,0,0,true,'2026-12-26')
 const again=setDone(setDone(first,0,0,false),0,0,true,'2026-12-26')
 assert.deepEqual(first,again)
 assert.deepEqual(first,setDone(structuredClone(initial),0,0,true,'2026-12-26'))
 assert.equal(initial.projects[0].tasks.length,1)
 assert.equal(first.projects[0].tasks.length,2)
 assert.equal(first.projects[0].tasks[1].due,'2027-01-02')
 assert.equal(first.projects[0].tasks[1].note,'Dev/Doc')
})
test('overdue weeks skip missed days and calendar recurrence respects DST',()=>{
 assert.equal(setDone(board('2025-03-02'),0,0,true,'2025-03-03').projects[0].tasks[1].due,'2025-03-09')
 assert.equal(setDone(board('2025-03-02'),0,0,true,'2025-03-16').projects[0].tasks[1].due,'2025-03-23')
 assert.equal(localDay(new Date(2026,0,1,0,1)),'2026-01-01')
 assert.ok(!visibleTask({done:true,due:'2026-01-01'},'late','2026-01-02'))
 assert.ok(visibleTask({done:false,due:'2026-01-01'},'late','2026-01-02'))
 assert.ok(visibleTask({done:false,due:'2026-01-01'},'today','2026-01-01'))
})
function extract(text,from,to,node){
 return extraction(text,from,to,'Lab/A',{type:'Document',from:0,to:text.length,children:[node]})
}
test('same-directory target, names and complete fences',()=>{
 assert.equal(targetPath('研究/流程','測試'),'研究/測試')
 for(const name of ['../oops','/bad','a.md','Config','Other/Path','[[embed]]','_plug','x#y','C:','測'.repeat(100)]) assert.equal(targetPath('Lab/Source',name),null)
 assert.equal(targetPath('Library/Config','Ordinary'),null)
 const raw='~~~mermaid\nflowchart TD\nA --> B\n~~~\n'
 const fence={type:'FencedCode',from:0,to:raw.length-1,children:[{type:'CodeMark',from:0,to:3},{type:'CodeMark',from:raw.length-4,to:raw.length-1}]}
 const split=(raw,from,to)=>extract(raw,from,to,fence)
 assert.equal(split(raw,12,23),null)
 assert.equal(split(raw,0,14),null)
 assert.equal(split(raw,0,raw.length).to,raw.length-1)
 assert.ok(split(raw,0,raw.length).body.includes('[[Lab/A]]'))
})
test('require intact structured ranges, complete syntax trees and UTF-16 boundaries',()=>{
 const text='[[Lab/Other]]\nnext'
 const span={from:0,to:13}
 for(const type of ['WikiLink','InlineCode','Image','Link','FencedCode']){
   const token={type,...span,children:[{type:'CodeMark',from:0,to:3},{type:'CodeMark',from:10,to:13}]}
   const paragraph={type:'Paragraph',from:0,to:text.length,children:[token]}
   for(const [from,to] of [[0,1],[1,13],[2,11],[12,16]]) assert.equal(extract(text,from,to,paragraph),null)
   assert.ok(extract(text,0,13,paragraph))
   assert.ok(extract(text,14,18,paragraph))
 }
 assert.equal(extract(text,0,14,{type:'FencedCode',...span,children:[]}),null)
 assert.equal(extract(text,0,14,{type:'FrontMatter',...span}),null)
 assert.equal(extraction(text,0,2,'Lab/A'),null)
 assert.equal(extraction(text,0,2,'Lab/A',{type:'Document',from:0,to:4}),null)
 const unicode='a\u{20000}b'
 assert.equal(extract(unicode,1,2,{type:'Paragraph',from:0,to:4}),null)
 assert.ok(extract(unicode,1,3,{type:'Paragraph',from:0,to:4}))
})
test('both themes ship identical note tools',()=>{
 assert.deepEqual(read('note-tools'),readFileSync(new URL('../Library/Jonas/CorgiSpace/note-tools.js',import.meta.url)))
})
function setup(type) {
 const writes=[],edits=[]
 let active=true
 const ctx={page:'Folder/Note',doc:'Original',valid:()=>type!=='offline'&&active,active:()=>active,view:{dispatch:change=>edits.push(change)},
   matchesOrigin:async()=>type!=='different' && (type!=='remote-change' || !writes.length),
   createOnly:async(path,text)=>{
      writes.push({path,text})
      if(type==='throw')throw Error('refused')
      if(type==='switch')active=false
      return type==='racing'?'exists':type==='unconfirmed'?'unconfirmed':type==='denied'?'denied':'ok'
   },
   call:async(method,path)=>{
    if (method==='listFiles')return type==='collision'?[{name:'Folder/COPY.md'}]:[]
    if (method==='fileExists')return type==='exists'
    assert.equal(method,'readPage')
    if (path===ctx.page)return type==='conflict'&&writes.length?'Remote':'Original'
    return type==='badcopy'?'Mismatch':'Body'
   }}
 return {writes,edits,commit:(replace=true)=>copyAndVerify(ctx,'Copy','Body',()=>type!=='cancel',replace?{from:0,to:8}:null)}
}
for (const type of ['offline','switch','throw','cancel','collision','exists','conflict','badcopy','success','unconfirmed','denied','different','remote-change','racing']) {
 test('copy then replace · '+type,async()=>{
   const t=setup(type)
   if(type==='throw')await assert.rejects(t.commit(),/refused/)
   else await t.commit()
   assert.equal(t.writes.length,['offline','cancel','collision','exists','different'].includes(type)?0:1)
   assert.equal(t.edits.length,type==='success'?1:0)
   if(t.edits.length) assert.equal(t.edits[0].changes.insert,'[[Folder/Copy]]')
 })
}
test('closing a database stops queued reads after a single batch',async()=>{
 let reads=0
 const rows=await readRows({read:async()=>{reads++;return null}}, {},Array(2000).fill('row'),null,()=>!reads)
 assert.equal(rows,null)
 assert.equal(reads,8)
})

test('a conflicting create is terminal for both extract and history',async()=>{
 for(const replace of [false,true]){
  for(const [state,expected] of [['racing','exists'],['unconfirmed','unconfirmed'],['denied','denied']]){
    const t=setup(state)
    assert.equal(await t.commit(replace),expected)
    assert.equal(t.writes.length,1)
    assert.equal(t.edits.length,0)
  }
 }
})

test('conditional creation stays in the Space and requires a verified origin read before sync',async t=>{
 const code=read('note-tools')+'\nexport {createOnly}'
 const {createOnly}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
 const previous=globalThis.location
 globalThis.location=new URL(document.baseURI)
 t.after(()=>{if(previous===undefined)delete globalThis.location;else globalThis.location=previous})
 const requests=[],sync=[]
 const system={localSyscall:(name,args)=>sync.push([name,args])}
 let status,body
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   requests.push(options.method??'GET')
   assert.equal(url.href,'http://127.0.0.1/phase2/.fs/Lab/%E6%B8%AC%20A.md')
   assert.equal(options.credentials,'same-origin')
   assert.equal(options.redirect,'error')
   assert.equal(options.cache,'no-store')
   assert.equal(options.headers['X-Sync-Mode'],'true')
   if(options.method==='PUT'){
     assert.equal(options.headers['If-None-Match'],'*')
     assert.equal(new TextDecoder().decode(options.body),'copy')
     if(status==='shell')return new Response('<html>login</html>')
     return new Response('result',{status,headers:{'X-SilverBullet-Revision':'revision'}})
   }
   return new Response(body,{headers:{'X-SilverBullet-Revision':'revision','Content-Type':'application/octet-stream','X-Permission':'rw'}})
 })
 const create=()=>createOnly('Lab/測 A','copy',system)
 for(const [http,result] of [[412,'exists'],[403,'denied'],[500,'unconfirmed'],['shell','unconfirmed']]){
   status=http
   requests.length=0
   assert.equal(await create(),result)
   assert.deepEqual(requests,['PUT'])
 }
 status=200
 body='other'
 assert.equal(await create(),'unconfirmed')
 assert.equal(sync.length,0)
 body='copy'
 requests.length=0
 assert.equal(await create(),'ok')
 assert.deepEqual(requests,['PUT','GET'])
 assert.deepEqual(sync,[['sync.performFileSync',['Lab/測 A.md']]])
 globalThis.location=new URL('https://different.invalid/')
 await assert.rejects(create(),/Invalid space origin/)
 assert.deepEqual(requests,['PUT','GET'])
})
