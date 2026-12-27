import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

async function internals(module,helper) {
  const source=fs.readFileSync('Library/Jonas/KnowledgeBase/'+module,'utf8')
  assert.equal(source,fs.readFileSync('Library/Jonas/CorgiSpace/'+module,'utf8'))
  const code=Buffer.from(source+'\nexport { '+helper+' }').toString('base64')
  return import('data:text/javascript;base64,'+code)
}
const {groovyIndex}=await internals('export.js','groovyIndex')
const {headingAt}=await internals('block-drag.js','headingAt')

function note(text){
  const reads={lines:0,slices:0}
  const doc={
    length:text.length,
    iterLines(){
      const lines=text.split('\n')
      return {next:()=>({value:lines[reads.lines++]})}
    },
    sliceString(a,b){reads.slices++;return text.slice(a,b)},
    toString(){throw Error('Should not serialize the document')}
  }
  const scan=groovyIndex(doc)
  const tokens=(from=0,to=text.length)=>[...scan(from,to)]
    .filter(([a,b])=>b>from&&a<to)
    .map(([a,b,k])=>[text.slice(a,b),k])
  return {tokens,reads}
}

test('short viewport does not scan long offscreen content or retokenize when scrolling back',()=>{
  const text='標題\n第一行\n'+'plain\n'.repeat(16000)+'~~~groovy\ndef n=42\n~~~'
  const {tokens,reads}=note(text)
  assert.deepEqual(tokens(0,5),[])
  assert.deepEqual(reads,{lines:2,slices:0})
  assert.deepEqual(tokens(text.indexOf('def')), [['def','keyword'],['42','number']])
  const prior={...reads}
  assert.deepEqual(tokens(0,2),[])
  assert.deepEqual(tokens(text.indexOf('42')), [['42','number']])
  assert.deepEqual(reads,prior)
})

test('skip unrelated fences, preserve multiline tokens and lazy-load visible code only',()=>{
  const text=['~~~text','~~~groovy','def fake=1','~~~','','   ~~~~Jenkinsfile','/* def','continued */','def n=9','~~~~','~~~gradle','echo 17','~~~'].join('\n')
  const {tokens,reads}=note(text)
  assert.deepEqual(tokens(text.indexOf('echo')), [['echo','call'],['17','number']])
  assert.equal(reads.slices,1)
  assert.deepEqual(tokens(text.indexOf('continued'),text.indexOf('continued')+3),[['/* def\ncontinued */','comment']])
  assert.deepEqual(tokens(0,text.indexOf('/*')),[])
  assert.equal(reads.slices,2)
})

test('unclosed short blocks still highlight, oversized blocks remain unprocessed',()=>{
  assert.deepEqual(note('~~~groovy\ndef i=42').tokens(),[['def','keyword'],['42','number']])
  const long=note('~~~groovy\n'+'def n=7\n'.repeat(16000))
  assert.deepEqual(long.tokens(0,30),[])
  assert.equal(long.reads.slices,0)
  assert.ok(long.reads.lines<16000)
})

test('outline index uses logarithmic lookups, including before the first and after the last heading',()=>{
  let calls=0
  const entries=Array.from({length:8192},(_,i)=>({get at(){calls++;return 5+i*10}}))
  assert.equal(headingAt([],0),undefined)
  assert.equal(headingAt(entries,4),undefined)
  assert.equal(headingAt(entries,5),entries[0])
  assert.equal(headingAt(entries,449),entries[44])
  assert.equal(headingAt(entries,95000),entries.at(-1))
  assert.ok(calls<=56)
})
