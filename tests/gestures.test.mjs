import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source=fs.readFileSync('Library/Jonas/KnowledgeBase/block-drag.js')
const {readGrid,writeGrid}=await import('data:text/javascript;base64,'+source.toString('base64'))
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
