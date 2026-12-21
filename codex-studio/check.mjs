import fs from 'node:fs'
import assert from 'node:assert/strict'
const raw=fs.readFileSync(process.argv[2],'utf8')
const {studioSkills,guideFor}=Function(raw.replace('export function openStudio','function openStudio')+';return {studioSkills,guideFor}')()
assert.equal(studioSkills.length,13)
for(const skill of studioSkills){
  const text='/'+skill.name+' test'
  for(const chat of [true,false]){
    const guide=guideFor(text,'flowchart svg html animation',8000,chat)
    assert(guide.includes(skill.body))
    for(const other of studioSkills)if(other!==skill)assert(!guide.includes(other.body))
    assert.throws(()=>guideFor(text,'',10,chat),/過長/)
  }
}
console.log('All 13 skills scoped to selected command, chat and note mode, overflow PASS')
