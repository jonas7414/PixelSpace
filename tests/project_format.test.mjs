import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const raw=fs.readFileSync(new URL('../Library/Jonas/KnowledgeBase/projects.js',import.meta.url))
const {parseBoard}=await import('data:text/javascript;base64,'+raw.toString('base64'))
const header='<!-- dashboard-projects-v1 -->'
test('unmarked notes and incomplete project files are protected',()=>{
  assert.equal(parseBoard('## 收件匣\n- [ ] existing'),null)
  assert.equal(parseBoard(header),null)
  assert.equal(parseBoard(header+'\n## Work\n~~~js\nfoo'),null)
})
test('projects preserve custom notes and ignore fenced examples',()=>{
  const source=[header,'','## 收件匣','- [ ] 待辦','~~~','## Sample','- [ ] demo','~~~',
    '## 計畫','一般筆記','* [X] 已完成','  1. [ ] 子任務','- [>] waiting',''].join('\r\n')
  const {projects,lines,eol}=parseBoard(source)
  assert.deepEqual(projects.map(p=>p.name),['收件匣','計畫'])
  assert.deepEqual(projects[1].tasks.map(t=>t.done),[true,false])
  assert.equal(lines.join(eol),source)
  const t=projects[1].tasks[1]
  assert.equal(lines[t.line][t.offset],' ')
})
