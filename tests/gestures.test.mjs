import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source=fs.readFileSync('Library/Jonas/KnowledgeBase/block-drag.js')
const {readGrid,writeGrid,pasteGrid}=await import('data:text/javascript;base64,'+source.toString('base64'))
test('two-column layout survives a Markdown round trip including proportions',()=>{
  const rows=[['',''],['-'.repeat(35),'-'.repeat(65)],['一','![chart](diagram.png)']]
  assert.deepEqual(readGrid(writeGrid(rows)),rows)
})
test('keep alignment and reject ambiguous grid edits',()=>{
  const text='| A | B |\n| :--- | ---: |\n| 1 | 2 |'
  assert.equal(writeGrid(readGrid(text)),text)
  for(const bad of [text+'\n| missing |',text+'\n| x\\|y | z |',text+'\n| \x60code\x60 | x |','| A | B |',text.replace(':---','xx')]){
    assert.throws(()=>readGrid(bad))
  }
  for(const value of ['break\nline','break|cell','trailing\\','\x60code'])assert.throws(()=>writeGrid([[value]]))
})
test('reject excessively large tables before drawing controls',()=>{
  assert.throws(()=>readGrid('| A |\n| --- |'+'\n| x |'.repeat(101)))
})
test('gesture implementations match between themes',()=>{
  assert.deepEqual(source,fs.readFileSync('Library/Jonas/CorgiSpace/block-drag.js'))
})

test('paste at table header, first data cell or offset respects visible row limits',()=>{
  const tsv=n=>Array.from({length:n},(_,i)=>'R'+i+'\tV').join('\n')
  for(const [start,maximum] of [[0,101],[2,100],[4,98]]){
    for(const n of [maximum-1,maximum,maximum+1]){
      const rows=readGrid('| A | B |\n| --- | --- |'+'\n| 1 | 2 |'.repeat(3))
      const before=writeGrid(rows)
      const limit=pasteGrid(rows,start,0,tsv(n))
      if(n>maximum){
        assert.deepEqual(limit,{rows:maximum})
        assert.equal(writeGrid(rows),before)
      }else{
        assert.equal(limit,null)
        assert.deepEqual(rows[1],['---','---'])
        assert.deepEqual(rows.at(-1),['R'+(n-1),'V'])
        assert.deepEqual(readGrid(writeGrid(rows)),rows)
      }
    }
  }
})
test('reject an oversized final line without editing earlier rows',()=>{
  const rows=[Array(19).fill('A'),Array(19).fill('---'),Array(19).fill('')]
  const before=writeGrid(rows)
  assert.deepEqual(pasteGrid(rows,2,18,'a\tb\nx\ty\tz'),{cols:2})
  assert.equal(writeGrid(rows),before)
  assert.equal(pasteGrid(rows,2,18,'a\tb'),null)
  assert.equal(rows[1][19],'---')
  assert.equal(rows[2][19],'b')
})
