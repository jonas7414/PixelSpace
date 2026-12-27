import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/study-desk.js',import.meta.url))
const {moveReceipt,inspectMove}=await import('data:text/javascript;base64,'+src.toString('base64'))
const pairs=['a','b','c','d'].map(x=>({path:'Before/'+x+'.md',dest:'After/'+x+'.md'}))
test('inspect an interrupted operation without retaining names or assuming completion',async()=>{
  const data=await moveReceipt(pairs,'one')
  assert.doesNotMatch(data,/Before|After/)
  const files=['Before/a.md','After/b.md','Before/c.md','After/c.md','Library/Settings.md'].map(name=>({name}))
  const report=await inspectMove(data,files,'one')
  assert.deepEqual(report.map(x=>[x.path,x.dest]),[
    ['Before/a.md',null],[null,'After/b.md'],['Before/c.md','After/c.md'],[null,null]])
  await assert.rejects(inspectMove(data,files,'two'))
  await assert.rejects(inspectMove('{"pairs":[]}',files,'one'))
  await assert.rejects(moveReceipt(Array(101).fill(pairs[0]),'one'))
})
