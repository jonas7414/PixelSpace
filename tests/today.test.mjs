import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const moduleFrom=source=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
const {collectToday,period,localDay}=await moduleFrom(fs.readFileSync('Library/Jonas/today.js','utf8'))
const db=await moduleFrom(fs.readFileSync('Library/Jonas/database-studio.js','utf8')+'\nexport {projectSchema,serialize,encode,blank}')
const {setDone}=await moduleFrom(fs.readFileSync('Library/Jonas/KnowledgeBase/projects.js','utf8'))
const schema=db.projectSchema('Demo',false)
const boardPath='Library/DashboardData/tasks.json'
const record=(name,due='',status='待處理')=>db.serialize(schema,{...db.blank(schema),db_title:name,db_status:status,db_date:due},'')
const home=tasks=>({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks}]})
const task=(label,due)=>({label,done:false,due})
const row=(page,body,pos=0)=>[page,pos,body,body,' ',false,'','']
function fixture(files={},hidden=[]){
  const reads=[]
  const read=async path=>{
    reads.push(path)
    if(typeof files[path]!=='string')throw Error('denied')
    return files[path]
  }
  const space={
    async readPage(name){return {text:await read(name+'.md'),meta:{name,perm:'rw'}}},
    async readDocument(name){return {data:new TextEncoder().encode(await read(name)),meta:{name,perm:'ro'}}}
  }
  const client={space,fullIndexCompleted:true,pageListSource:'index',
    ui:{viewState:{allPages:Object.keys(files).map(path=>({name:path.slice(0,-3),pageDecoration:{hide:hidden.includes(path)}}))}},
    clientSystem:{localSyscall:async op=>{
      assert.equal(op,'space.listFiles')
      return Object.keys(files).map(name=>({name,size:files[name]?.length??0}))
    }}}
  return {client,reads}
}

test('today uses calendar days including leap dates, midnight and seven full future dates',()=>{
  const tonight=localDay(new Date(2028,1,28,23,59,59))
  const tomorrow=localDay(new Date(2028,1,29,0,0))
  assert.equal(tonight,'2028-02-28')
  assert.equal(period(tonight,tonight),'today')
  assert.equal(period(tonight,tomorrow),'late')
  assert.equal(period(tomorrow,tonight),'week')
  assert.equal(period('2028-03-06',tonight),'week')
  assert.equal(period('2028-03-07',tonight),null)
  assert.equal(period('2027-02-29',tonight),null)
  assert.equal(period('',tomorrow),'none')
  assert.equal(period('2027-01-04','2026-12-28'),'week')
  assert.equal(period('2027-03-17','2027-03-10'),'week')
})

test('today reads three separate sources, preserves same-label tasks and never creates another occurrence',async()=>{
  const board=setDone(home([{...task('Standup','2027-01-01'),weekly:true}]),0,0,true,'2027-01-01')
  const files={
    [boardPath]:JSON.stringify(board),
    'Databases/Demo/Database.md':db.encode(schema),
    'Databases/Demo/R-abc.md':record('Standup','2027-01-01'),
    'Databases/Demo/R-def.md':record('Done','','已完成'),
    'Team.md':'* [ ] Standup [due: 2027-01-03]\n- [ ] Undated\n'
  }
  const original=structuredClone(files)
  const {client,reads}=fixture(files)
  const first=row('Team','Standup [due: 2027-01-03]')
  const get=()=>[first,first,row('Team','Undated',files['Team.md'].indexOf('- [ ]'))]
  for(let i=0;i<2;i++){
    const {items,partial}=await collectToday(client,get)
    assert.equal(partial,false)
    assert.equal(items.length,4)
    assert.deepEqual(items.filter(x=>x.source==='home').map(x=>x.due),['2027-01-08'])
    assert.deepEqual(items.filter(x=>x.source==='project').map(x=>x.due),['2027-01-01'])
    assert.deepEqual(items.filter(x=>x.source==='markdown').map(x=>x.due),['2027-01-03',''])
  }
  assert.equal(reads.filter(path=>path==='Team.md').length,2)
  assert.deepEqual(files,original)
})

test('today ignores protected, stale, hidden, denied and completed Markdown rows',async()=>{
  const files={'Test.md':'* [x] Removed','Other.md':'* [ ] New','No.md':null,
    'Read.md':'- [ ] <img onerror=alert(1)> 📅 2028-01-02'}
  for(const name of ['Library/X','PS-Recycle/X','_a/X','Hidden','Databases/Demo/R-abc','../Work','Config','A/.hidden'])files[name+'.md']='* [ ] secret'
  const {client,reads}=fixture(files,['Hidden.md'])
  const rows=Object.keys(files).map(f=>row(f.slice(0,-3),'secret'))
  rows.push(row('Read','<img onerror=alert(1)> 📅 2028-01-02'))
  const {items,partial}=await collectToday(client,()=>rows)
  assert.equal(partial,true)
  assert.equal(items.length,1)
  assert.equal(items[0].due,'2028-01-02')
  assert.equal(items[0].path,'Read.md')
  assert.ok(reads.every(path=>['Test.md','No.md','Other.md','Read.md'].includes(path)))
})

test('today handles an incomplete index, missing sources, changed identity and task limits',async()=>{
  const {client,reads}=fixture({[boardPath]:JSON.stringify(home([task('Local')])),'Test.md':'* [ ] Hello'})
  client.fullIndexCompleted=false
  const result=await collectToday(client,()=>[row('Test','Hello')])
  assert.equal(result.partial,true)
  assert.deepEqual(result.items.map(t=>t.label),['Local'])
  client.fullIndexCompleted=true
  assert.equal((await collectToday(client,()=>null)).partial,true)
  const large=await collectToday(client,()=>Array.from({length:1001},()=>row('Test','Hello')))
  assert.equal(large.partial,true)
  assert.equal(large.items.length,2)
  const old=client.space
  const changed=await collectToday(client,()=>{client.space={};return [row('Test','Hello')]})
  assert.equal(changed,null)
  client.space=old
  assert.equal(await collectToday(client,()=>[],()=>false),null)
  assert.equal(reads.filter(x=>x==='Test.md').length,1)
})

test('today does not scan every row of a large project or non-project records',async()=>{
  const files={
    'Databases/Demo/Database.md':db.encode(schema),
    'Databases/Extra/Database.md':db.encode({...schema,kind:undefined,name:'Extra'}),
    'Databases/Extra/R-abc.md':record('Not a project'),
    'Databases/Demo/R-bad.md':'---\ndb_title: "Malformed"\ndb_title: "Duplicate"\n---\n',
    'Databases/Demo/R-faf.md':'---\ndb_title: "Bad date"\ndb_date: "2025-02-29"\n---\n',
    'Databases/Demo/R-dead.md':null,
    'Databases/Demo/R-aaa.md':record('Unscheduled'),
    [boardPath]:'not JSON'
  }
  const large=record('Project item')
  for(let i=0;i<3000;i++)files['Databases/Demo/R-'+i+'.md']=large
  const {client,reads}=fixture(files)
  const {items,partial}=await collectToday(client,()=>[])
  assert.equal(partial,true)
  assert.ok(items.some(row=>row.label==='Unscheduled'&&row.due===''))
  assert.ok(items.every(row=>['Unscheduled','Project item'].includes(row.label)))
  assert.equal(reads.filter(name=>name.includes('/R-')).length,500)
  assert.ok(!reads.includes('Databases/Extra/R-abc.md'))
})

test('today checks file size before reads, permissions after reads, and the hidden set again before display',async()=>{
  const files={'Large.md':'x'.repeat(1048577),'Other.md':'* [ ] Other','Revoked.md':'* [ ] Revoked','Denied.md':'* [ ] Denied'}
  const {client,reads}=fixture(files)
  const get=client.space.readPage
  client.space.readPage=async name=>{
    const file=await get(name)
    if(name==='Other')file.meta.name='Elsewhere'
    if(name==='Denied')file.meta.perm='none'
    if(name==='Revoked')client.ui.viewState.allPages.find(p=>p.name==='Revoked').pageDecoration.hide=true
    return file
  }
  const {items,partial}=await collectToday(client,()=>['Large','Other','Revoked','Denied'].map(name=>row(name,name)))
  assert.equal(partial,true)
  assert.ok(!reads.includes('Large.md'))
  assert.deepEqual(items,[])
})

test('today accepts custom states, numbered tasks and UTC-independent date attributes',async()=>{
  const lines=['  1. [>] Route #tag [date: 2028-02-29]','+ [ ] Review 📅 2027-12-01','* [ ] No date','- [X] Done']
  const md=lines.join('\n')
  const {client}=fixture({'Team.md':md})
  const tasks=lines.map(line=>{
    const result=row('Team',line.split('] ')[1],md.indexOf(line))
    result[4]=line.match(/\[(.)\]/)[1]
    result[5]=result[4]==='X'
    return result
  })
  const {items,partial}=await collectToday(client,()=>tasks)
  assert.equal(partial,false)
  assert.deepEqual(items.map(item=>[item.label,item.due]),[['Route #tag','2028-02-29'],['Review','2027-12-01'],['No date','']])
  {
    client.space.readPage=async name=>({text:md.replace('[>]','[x]'),meta:{name,perm:'rw'}})
    const updated=await collectToday(client,()=>tasks)
    assert.equal(updated.items.length,2)
  }
})
