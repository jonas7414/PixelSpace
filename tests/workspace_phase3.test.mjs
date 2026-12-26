import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
function load(file,extra=''){
  const src=readFileSync('Library/Jonas/'+file+'.js','utf8')
  return import('data:text/javascript;base64,'+Buffer.from(src+'\n'+extra).toString('base64'))
}
const tasks=await load('KnowledgeBase/projects')
const db=await load('database-studio','export {value,projectSchema,blank,parseRow,serialize,validate}')
const desk=await load('study-desk')
const board=(due,repeat)=>({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[{label:'Demo',done:false,due,repeat}]}]})
test('monthly clamp returns to original day, preserves old board and prevents duplicates',()=>{
 const original=board('2024-01-31','month')
 const feb=tasks.setDone(original,0,0,true,'2024-01-31')
 assert.equal(original.projects[0].tasks.length,1)
 assert.equal(feb.projects[0].tasks[1].due,'2024-02-29')
 const mar=tasks.setDone(tasks.parseBoard(JSON.stringify(feb)),0,1,true,'2024-02-29')
 assert.equal(mar.projects[0].tasks[2].due,'2024-03-31')
 assert.deepEqual(tasks.setDone(tasks.setDone(mar,0,1,false),0,1,true),mar)
})
test('missed dates skip to first future occurrence and next seven includes today',()=>{
 const due=(repeat,now)=>tasks.setDone(board('2023-01-31',repeat),0,0,true,now).projects[0].tasks[1].due
 assert.equal(due('month','2025-02-22'),'2025-02-28')
 assert.equal(due('month','2025-02-28'),'2025-03-31')
 assert.equal(due('day','2025-02-28'),'2025-03-01')
 for(const n of [1,7,8])assert.equal(tasks.visibleTask({due:'2025-01-0'+n},'week','2025-01-01'),n!==8)
 const b=board('2023-01-31','month')
 b.projects[0].tasks[0].anchor=32
 assert.equal(tasks.parseBoard(JSON.stringify(b)),null)
})
test('database URL, tags and filtered numeric summary',()=>{
 for(const url of ['javascript:alert(1)','http://a:b@host','//host','file:///abc'])assert.throws(()=>db.value({type:'url'},url))
 assert.equal(db.value({type:'url'},'https://example.org'),'https://example.org')
 assert.equal(db.value({type:'tags'},'a， b, a'),'a, b')
 assert.deepEqual(db.summaries([0,'',3].map(x=>({data:{x}})),'x'),{sum:3,mean:1.5})
})
test('older project reads with blank milestone and body intact',()=>{
 const schema=db.projectSchema('Demo',true)
 const old=db.validate({...schema,fields:schema.fields.slice(0,4)})
 const row=db.parseRow(schema,db.serialize(old,{...db.blank(old),db_title:'Task'},'\nBody\n'))
 assert.equal(row.data.db_milestone,'')
 assert.equal(row.body,'\nBody\n')
 const rows=['Done','To do','To do'].map((db_status,i)=>({data:{db_status,db_date:'2025-01-0'+(i+1),db_milestone:'M'}}))
 assert.deepEqual(db.milestones(schema,rows),[{name:'M',total:3,done:1,next:'2025-01-02'}])
})
test('clip restricts protocols, fences, credentials and active syntax',()=>{
 for(const url of ['data:text/plain,demo','https://u:p@host'])assert.throws(()=>desk.makeClip('x',url,'y'))
 const clip=t=>desk.makeClip('x','https://example.org/a?q=1#b',t)
 assert.throws(()=>clip('space-lua'))
 assert.throws(()=>clip('$'+'{demo}'))
 assert.equal(clip('\x60\x60\x60').split('\n')[1],'\x60\x60\x60\x60text')
 assert.ok(desk.insideFence('~~~js\nx\n'))
 assert.ok(!desk.insideFence('~~~js\nx\n~~~\n'))
})
