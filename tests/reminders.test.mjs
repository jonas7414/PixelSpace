import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const data=readFileSync(new URL('../Library/Jonas/reminders.js',import.meta.url))
const {nextCheck,afterCheck,countDue,reminderScope,deliver}=await import('data:text/javascript;base64,'+data.toString('base64'))
test('calendar boundaries, snooze, late opening and once per day',()=>{
  const options={time:'09:00',day:'',snooze:0}
  const now=new Date(2027,2,14,9,30)
  assert(nextCheck(options,now)<=+now)
  assert.equal(nextCheck({...options,day:'2027-03-14'},now),+new Date(2027,2,15,9))
  assert.equal(nextCheck({...options,snooze:+now+600000},now),+now+600000)
  assert.equal(nextCheck({...options,snooze:+now-20},now),+now-20)
  assert.equal(nextCheck({...options,time:'99:73'},now),Infinity)
  assert.equal(nextCheck(null,now),Infinity)
  assert.deepEqual(countDue([{due:''},{due:'2027-03-13'},{due:'2027-03-14'},{due:'2027-03-15'},{due:'2027-03-17'}],now),[1,1,1])
})
test('snoozing past midnight leaves the next regular check intact',()=>{
  const now=new Date(2027,2,15,0,10)
  const opts={time:'09:00',day:'2027-03-14',snooze:+now}
  assert.equal(nextCheck(afterCheck(opts,now),now),+new Date(2027,2,15,9))
  const noon=new Date(2027,2,15,12)
  assert.equal(nextCheck(afterCheck(opts,noon),noon),+new Date(2027,2,16,9))
})
test('origin, account, route and permissions',()=>{
  const cfg={shareOwnerId:'a'.repeat(64),spaceFolderPath:'one'}
  const root='https://localhost/jonas-notes/'
  assert(reminderScope(root,root+'Note',cfg,{...cfg}))
  for(const alt of [{readOnly:true},{shareOwnerId:'b'.repeat(64)},{ephemeralStorage:true},{spaceFolderPath:'other'}]){
    assert.throws(()=>reminderScope(root,root,cfg,{...cfg,...alt}))
  }
  assert.throws(()=>reminderScope(root,'https://localhost/clay-notes/',cfg,cfg))
})
test('denial, unsupported delivery and worker failure fall back without requesting permission',async()=>{
  let shown=0,flashes=0
  const flash=()=>{flashes++}
  const show=async()=>{shown++}
  for(const status of ['default','denied',undefined])await deliver(status,show,flash)
  await deliver('granted',()=>Promise.reject(Error()),flash)
  assert.equal(flashes,4)
  assert.equal(shown,0)
  await deliver('granted',show,flash)
  assert.equal(shown,1)
})
