import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'

const src=await readFile(new URL('../Library/Jonas/database-calculations.js',import.meta.url))
const {compute,validateFields,relationIds}=await import('data:text/javascript;base64,'+src.toString('base64'))

const field=(key,type,props={})=>({key:'db_'+key,label:key,type,...props})
const formula=(key,expression)=>field(key,'formula',{expression})
const schema=(...cols)=>({name:'Jobs',fields:[field('title','text'),field('工時','number'),...cols]})
const relation=field('items','relation',{target:'Materials'})
const rollup=(key,aggregate)=>field(key,'rollup',{aggregate,relation:'db_items',field:aggregate==='count'?'':'db_value'})
function fixture(){
  const db=schema(formula('total','[sum]+2*[工時]'),relation,rollup('sum','sum'),rollup('n','count'),rollup('mean','avg'))
  const target={name:'Materials',fields:[field('value','number')]}
  const rows=new Map([['Databases/Materials/R-a',{db_value:7}],['Databases/Materials/R-b',{db_value:3}]])
  const targets=new Map([['Materials',{db:target,rows}]])
  const input=Object.freeze({db_title:'Build',db_工時:4,db_items:'R-a, R-b'})
  return {db,target,rows,targets,input}
}

test('formula precedence, unary signs, Unicode labels, keys, decimals and shared dependencies',()=>{
  const db=schema(formula('total','[hours] + [db_rate]*[hours] / 2'),
    formula('hours','+([工時] + 1) * -(-.5)'),formula('rate','2.5 * 4 - 7 + 1'))
  validateFields(db)
  const row=Object.freeze({db_工時:9,db_total:777})
  assert.deepEqual(compute(db,row),{db_工時:9,db_hours:5,db_rate:4,db_total:15})
  assert.equal(row.db_total,777)
  db.fields[3].expression='[db_工時] - 4 - 2'
  assert.equal(compute(db,row).db_hours,3)
  db.fields[4].expression='[total]'
  assert.throws(()=>validateFields(db),/cycle/i)
})

test('formula errors propagate without coercing blank values, text or infinite numbers',()=>{
  const db=schema(formula('x','1 / [工時]'),formula('y','2 + [x]'),formula('z','[工時] * 1000'))
  for(const [value,error] of [[0,'#DIV/0!'],['',''],[null,'#VALUE!'],['3','#VALUE!'],[Infinity,'#NUM!']]){
    assert.equal(compute(db,{db_工時:value}).db_y,error)
  }
  assert.equal(compute(db,{db_工時:1e308}).db_z,'#NUM!')
  assert.equal(compute(db,{db_工時:-2}).db_y,1.5)
})

test('reject syntax outside arithmetic, unsafe references, ambiguity, cycles and excessive work',()=>{
  for(const source of ['',null,'1 +','1..1','1 2','1e3','1\n+1','(1','1)','()','1**3','[]',
    '[missing]','[title]','[constructor]','[工時].x','Math.min(0,1)','globalThis.test=1',
    '('.repeat(25)+'1'+')'.repeat(25),'-'.repeat(25)+'1','1+'.repeat(65)+'1',
    ' '.repeat(512)+'1','9'.repeat(400)])assert.throws(()=>validateFields(schema(formula('bad',source))))
  assert.throws(()=>validateFields(schema(formula('a','[a]'))),/cycle/i)
  assert.throws(()=>validateFields(schema(formula('a','[b]'),formula('b','[c]'),formula('c','[a]'))),/cycle/i)
  assert.throws(()=>validateFields(schema(field('db_工時','number'),formula('a','[db_工時]'))))
  assert.throws(()=>validateFields(schema(...Array.from({length:65},(_,i)=>formula('n'+i,'1')))))
  assert.throws(()=>validateFields(schema(formula('double','[items] + 2'),relation)))
})

test('relation ids stay inside one database, reject duplicates, delimiters, extensions and excess records',()=>{
  assert.deepEqual(relationIds(''),[])
  assert.deepEqual(relationIds('R-ab, R-b9-1'),['R-ab','R-b9-1'])
  const ids=Array.from({length:50},(_,i)=>'R-'+i)
  assert.deepEqual(relationIds(ids.join(',')),ids)
  for(const value of [null,5,{},['R-a'],' ', 'R-a,','R-a,R-a','r-a','R-a.md','R-A','R-a/b','R-a\n',
    'R-'+ 'a'.repeat(2000),ids.join(',')+',R-ff'])assert.throws(()=>relationIds(value))
  for(const name of ['../Other','A/B','A\\B',' X','A.md','X\n',null]){
    assert.throws(()=>validateFields(schema({...relation,target:name})))
  }
  for(const props of [{aggregate:'all'},{relation:'db_title'},{field:''},{field:'x/y'}]){
    assert.throws(()=>validateFields(schema(relation,{...rollup('amount','sum'),...props})))
  }
})

test('rollups read only the passed area, ignore blanks, and never return a partial result for unavailable records',()=>{
  const {db,target,rows,targets,input}=fixture()
  const result=()=>compute(db,input,targets)
  assert.deepEqual(result(),{...input,db_sum:10,db_mean:5,db_n:2,db_total:18})
  assert.deepEqual(compute(db,{db_items:''},targets),{db_items:'',db_sum:'',db_mean:'',db_n:0,db_total:''})
  rows.get('Databases/Materials/R-b').db_value=''
  assert.equal(result().db_mean,7)
  rows.get('Databases/Materials/R-a').db_value=''
  assert.equal(result().db_mean,'')
  assert.equal(result().db_n,2)
  rows.get('Databases/Materials/R-b').db_value='3'
  assert.equal(result().db_total,'#VALUE!')
  target.fields[0].type='formula'
  assert.equal(result().db_sum,'#REF!')
  target.fields[0].type='number'
  target.name='Elsewhere'
  assert.equal(result().db_n,'#REF!')
  target.name='Materials'
  rows.delete('Databases/Materials/R-b')
  assert.equal(result().db_n,'#REF!')
  assert.equal(result().db_total,'#REF!')
  assert.equal(compute(db,input,new Map()).db_total,'#REF!')
  assert.equal(compute(db,{...input,db_items:'R-a,../R-b'},targets).db_n,'#REF!')
  assert.equal(input.db_items,'R-a, R-b')
})

test('rollup validates each new snapshot, including the same id in another database',()=>{
  const {db,targets,input,rows}=fixture()
  assert.equal(compute(db,input,targets).db_total,18)
  rows.get('Databases/Materials/R-a').db_value=12
  assert.equal(compute(db,input,targets).db_total,23)
  rows.set('Databases/Other/R-a',{db_value:999})
  rows.delete('Databases/Materials/R-a')
  assert.equal(compute(db,input,targets).db_sum,'#REF!')
  rows.set('Databases/Materials/R-a',{db_value:Number.MAX_VALUE})
  rows.get('Databases/Materials/R-b').db_value=Number.MAX_VALUE
  assert.equal(compute(db,input,targets).db_sum,'#NUM!')
  assert.equal(compute(db,{...input,db_items:null},targets).db_n,'#REF!')
  db.fields.find(f=>f.type==='relation').target='Other'
  assert.equal(compute(db,input,targets).db_n,'#REF!')
})

test('bounded formula chains evaluate once per column regardless of declaration order',()=>{
  const chain=Array.from({length:64},(_,i)=>formula('v'+i,i?'[v'+(i-1)+'] + [v'+(i-1)+']':'1'))
  const db=schema(...chain.reverse())
  assert.equal(compute(db,{}).db_v63,2**63)
  db.fields.at(-1).expression='[v63]'
  assert.throws(()=>compute(db,{}),/cycle/i)
})
