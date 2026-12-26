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
test('same-directory target, names and complete fences',()=>{
 assert.equal(targetPath('研究/流程','測試'),'研究/測試')
 for(const name of ['../oops','/bad','a.md','Config','Other/Path','[[embed]]','_plug','x#y','C:','測'.repeat(100)]) assert.equal(targetPath('Lab/Source',name),null)
 assert.equal(targetPath('Library/Config','Ordinary'),null)
 const raw='~~~mermaid\nflowchart TD\nA --> B\n~~~\n'
 assert.equal(extraction(raw,12,23,'Lab/A'),null)
 assert.equal(extraction(raw,0,14,'Lab/A'),null)
 assert.equal(extraction(raw,0,raw.length,'Lab/A').to,raw.length-1)
 assert.ok(extraction(raw,0,raw.length,'Lab/A').body.includes('[[Lab/A]]'))
})
function setup(type) {
 const writes=[],edits=[]
 let active=true
 const ctx={page:'Folder/Note',doc:'Original',valid:()=>type!=='offline'&&active,active:()=>active,view:{dispatch:change=>edits.push(change)},
   call:async(method,path,text)=>{
    if (method==='listFiles')return type==='collision'?[{name:'Folder/COPY.md'}]:[]
    if (method==='fileExists')return type==='exists'
    if (method==='writePage'){
      writes.push({path,text})
      if(type==='throw')throw Error('refused')
      if(type==='switch')active=false
      return true
    }
    assert.equal(method,'readPage')
    if (path===ctx.page)return type==='conflict'&&writes.length?'Remote':'Original'
    return type==='badcopy'?'Mismatch':'Body'
   }}
 return {writes,edits,commit:()=>copyAndVerify(ctx,'Copy','Body',()=>type!=='cancel',{from:0,to:8})}
}
for (const type of ['offline','switch','throw','cancel','collision','exists','conflict','badcopy','success']) {
 test('copy then replace · '+type,async()=>{
   const t=setup(type)
   if(type==='throw')await assert.rejects(t.commit(),/refused/)
   else await t.commit()
   assert.equal(t.writes.length,['offline','cancel','collision','exists'].includes(type)?0:1)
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
