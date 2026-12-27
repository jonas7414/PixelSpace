import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/planner.js',import.meta.url))
const {monthDays,moveMonth,byDate,localDate,journalName,sameTask}=await import('data:text/javascript;base64,'+src.toString('base64'))
test('month cells start Monday, include leap day and clamp across years',()=>{
  const feb=monthDays('2028-02-10')
  assert.equal(feb[0],null)
  assert.equal(feb[1],'2028-02-01')
  assert.equal(feb.filter(Boolean).length,29)
  assert.equal(feb.length%7,0)
  assert.equal(monthDays('2027-02-28').length,28)
  assert.equal(moveMonth('2028-01-31',1),'2028-02-29')
  assert.equal(moveMonth('2027-03-31',-1),'2027-02-28')
  assert.equal(moveMonth('2027-01-15',-1),'2026-12-15')
  assert.equal(moveMonth('2026-12-31',1),'2027-01-31')
  assert.throws(()=>monthDays('2027-02-29'))
})
test('source order is separate even for identical labels; no phantom repeating tasks',()=>{
  const date='2027-03-01'
  const items=['project','home','markdown'].map(source=>({source,due:date,label:'same',path:source,context:'Work'}))
  const rows=[...items,{...items[0],due:'2027-02-28'},{...items[0],due:''},{...items[1],due:'2027-07-01'},{...items[0],due:'2027-02-30'}]
  const original=structuredClone(rows)
  const result=byDate(rows,date)
  assert.equal(result.days.get(date).length,3)
  assert.equal(result.days.size,3)
  assert.equal(result.late.length,1)
  assert.equal(result.none.length,1)
  assert.equal(result.days.get('2027-07-01').length,1)
  assert.deepEqual(rows,original)
  assert.equal(sameTask(items[0],items[1]),false)
  assert.equal(sameTask(items[2],{...items[2],pos:2}),false)
})
test('uses local calendar boundaries rather than UTC hours',()=>{
  const a=localDate(new Date(2027,2,13,23,59,59)),b=localDate(new Date(2027,2,14,0,0))
  assert.equal(a,'2027-03-13')
  assert.equal(b,'2027-03-14')
  const item={source:'home',label:'due today',due:a}
  assert.equal(byDate([item],a).late.length,0)
  assert.equal(byDate([item],b).late.length,1)
})
test('journal prefix respects disabled and protected destinations',()=>{
  const day='2027-02-28'
  for(const prefix of ['',null,'../','/abs/','Library/','X/Config/','PS-Recycle/','http://example.org','_plug/','X//','A#B','A%2f'])
    assert.equal(journalName(prefix,day),null,prefix)
  assert.equal(journalName('讀書/日記/',day),'讀書/日記/'+day)
  assert.equal(journalName('Daily-',day),'Daily-'+day)
  assert.equal(journalName('Journal/','2027-02-29'),null)
})
