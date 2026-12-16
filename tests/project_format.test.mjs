import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const raw=fs.readFileSync(new URL('../Library/Jonas/KnowledgeBase/projects.js',import.meta.url))
const {parseBoard}=await import('data:text/javascript;base64,'+raw.toString('base64'))
const valid={format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[]},{name:'專案',tasks:[{label:'範例',done:true}]}]}
test('only the dashboard JSON format is accepted',()=>{
  assert.equal(parseBoard('- [ ] 普通清單'),null)
  assert.equal(parseBoard('null'),null)
  assert.equal(parseBoard('{"projects":[]}'),null)
  assert.deepEqual(parseBoard(JSON.stringify(valid)),valid)
})
test('reject duplicated names and invalid checkbox values',()=>{
  const copy=structuredClone(valid)
  copy.projects[1].name='收件匣'
  assert.equal(parseBoard(JSON.stringify(copy)),null)
  copy.projects[1].name='專案'
  copy.projects[1].tasks[0].done='false'
  assert.equal(parseBoard(JSON.stringify(copy)),null)
})
test('no Markdown page APIs or task index used by dashboard storage',()=>{
  assert.doesNotMatch(raw.toString(),/readPage|writePage|\.md\b|index\.tasks/)
})
