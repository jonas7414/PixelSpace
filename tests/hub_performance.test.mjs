import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const src=await readFile(new URL('../Library/Jonas/workspace-hub.js',import.meta.url))
const {inventory,matchNames}=await import('data:text/javascript;base64,'+src.toString('base64'))

// Reference the original full, stable sort, independent of any early cutoffs.
function reference(rows,query,mode,folder=''){
  const q=query.toLowerCase(),prefix=folder.trim().replace(/\/+$/,'').toLowerCase()
  const hits=[]
  for(const row of rows){
    if(mode!=='all'&&mode!==row.kind)continue
    const name=row.name.toLowerCase()
    if(prefix&&!name.startsWith(prefix+'/'))continue
    let score=name.slice(name.lastIndexOf('/')+1).startsWith(q)?0:name.includes(q)?1:2
    if(score===2){
      let at=0
      for(const char of q){
        const i=name.indexOf(char,at)
        if(i<0){score=3;break}
        at=i+char.length
      }
    }
    if(score<3)hits.push({row,score})
  }
  return hits.sort((a,b)=>a.score-b.score||a.row.name.length-b.row.name.length).slice(0,40).map(h=>h.row)
}
function check(rows,...args){
  const expected=reference(rows,...args),actual=matchNames(rows,...args)
  assert.equal(actual.length,expected.length)
  actual.forEach((r,i)=>assert.equal(r,expected[i]))
}

test('large name searches retain the same exact rows and stable ties in each mode and folder',()=>{
  const stems=['AdB','📝B','İstanbul','開會','A B','Ab','開發會議','共用','a 📝 b']
  const folders=['Team','team/Sub','Team2','Archive','Library']
  const files=Array.from({length:3600},(_,i)=>({
    name:folders[i%folders.length]+'/'+stems[i%stems.length]+i+(i%7?'.md':'.txt'),
    perm:i%17?'ro':'none',pageDecoration:{hide:i%19===0}
  }))
  const rows=Object.freeze(inventory(files).map(Object.freeze))
  for(const mode of ['pages','files','all'])for(const folder of ['', ' teAM/// ']){
    for(const query of ['','AB','開會','會','📝b','i̇','no-match'])check(rows,query,mode,folder)
  }
})

test('later better matches replace shorter fuzzy hits and equal-length ties keep input order',()=>{
  for(const count of [0,39,40,41,79,80,81,320]){
    const rows=['A-B','abcAB','AB'].flatMap(stem=>Array.from({length:count},(_,i)=>({
      kind:'commands',name:stem+'x'.repeat(Math.floor((count-i)/7))
    })))
    check(rows,'Ab','commands')
    check(rows,'','commands')
  }
  const ties=Array.from({length:500},()=>({name:'same',kind:'pages'}))
  check(ties,'sam','all')
  ties[499].name='sam'
  check(ties,'sam','all')
})
