// Functional checks on realistic and worst-case matcher workloads. Do not
// assert elapsed times here. The parser supplies UTF-16 offsets into the text.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/knowledge-audit.js',import.meta.url))
const {analyze}=await import('data:text/javascript;base64,'+src.toString('base64'))
function page(name,spans=[]){
  let text=''
  const prose=[]
  for(const span of spans){
    if(text)text+='[[間隔]]'
    const start=text.length
    text+=span
    prose.push([start,text.length])
  }
  return {path:'Docs/'+name+'.md',text,parsed:{links:[],prose}}
}
const scan=pages=>analyze(pages,pages.map(p=>p.path),[])
test('ranges have independent offsets, longest literal first and one match per target per source',()=>{
  const source=page('Source',['😀 砂糖水','砂糖水 和砂糖','C++ co(m) [x]','xfoo foo2 _foo foo_','FOO BAR','Foo','😀星','ſS SS','間','隔'])
  const names=['砂糖','砂糖水','C++','co(m)','[x]','foo','Foo bar','😀星','SS','間隔']
  const result=scan([source,...names.map(n=>page(n))])
  const expected=(name,needle,start=0)=>({path:source.path,other:'Docs/'+name+'.md',pos:source.text.indexOf(needle,start)})
  assert.deepEqual(result.mention,[
    expected('砂糖水','砂糖水'),expected('砂糖','砂糖',source.text.indexOf('和')),
    expected('C++','C++'),expected('co(m)','co(m)'),expected('[x]','[x]'),
    expected('Foo bar','FOO BAR'),expected('foo','Foo'),expected('😀星','😀星'),expected('SS','SS')
  ])
  assert.equal(result.capped,false)
})
test('200 sources and thousands of prose ranges preserve document order, UTF-16 offsets and full coverage',()=>{
  const name=i=>'會議記錄 '+String(i).padStart(3,'0')
  const pages=[],expected=[]
  for(let i=0;i<200;i++){
    const target=name((i+1)%200)
    const spans=Array.from({length:40},(_,j)=>'排程 '+i+' 組 '+j+' 📝')
    spans[i%39]+=' '+target
    spans[39]+=' '+target
    const source=page(name(i),spans)
    pages.push(source)
    expected.push({path:source.path,other:'Docs/'+target+'.md',pos:source.text.indexOf(target)})
  }
  const result=scan(pages)
  assert.deepEqual(result.mention,expected)
  assert.equal(result.isolated.length,200)
  assert.equal(result.capped,false)
})
test('the 250-result cap truncates in source order even in the middle of a range',()=>{
  const names=Array.from({length:150},(_,i)=>'Term'+i)
  const sources=[page('First',[names.join(' ')]),page('Second',[names.join(' ')])]
  const result=scan([...sources,...names.map(n=>page(n))])
  assert.deepEqual(result.mention,sources.flatMap(s=>names.map(n=>({
    path:s.path,other:'Docs/'+n+'.md',pos:s.text.indexOf(n)
  }))).slice(0,250))
  assert.equal(result.capped,true)
})
test('the examination budget includes rejected word boundaries and is shared across ranges',()=>{
  const run=spans=>scan([page('aa'),page('Source',spans)])
  const exact='aa'.repeat(100000)
  assert.equal(run([exact]).capped,false)
  for(const spans of [[exact+'aa'],[exact,'aa']]){
    const result=run(spans)
    assert.equal(result.capped,true)
    assert.deepEqual(result.mention,[])
  }
  const result=run(['aa'.repeat(99999),'aa'])
  assert.equal(result.capped,false)
  assert.deepEqual(result.mention,[{path:'Docs/Source.md',other:'Docs/aa.md',pos:199998+'[[間隔]]'.length}])
})
