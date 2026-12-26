import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/database-studio.js',import.meta.url),'utf8')
const {project}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
const cmp=(x,y)=>String(x).localeCompare(String(y),'zh-Hant',{numeric:true,sensitivity:'base'})
const fields=['測試10','測試2','A2','a02','Á2','a20','A1','流程','流程2','工程','工件','']
const rows=fields.map((name,i)=>({data:{name,score:i%3,done:!!(i%2)},path:'Demo/R-'+(fields.length-i)}))
const view={search:'',sorts:[],filters:[]}
test('studio matches the existing numeric zh-Hant path, field and tie ordering',()=>{
 const order=(a,b)=>cmp(a.path,b.path)
 const initial=structuredClone(rows)
 assert.deepEqual(project({},rows,view),rows.slice().sort(order))
 for(const dir of ['asc','desc']){
   const ref=rows.slice().sort((a,b)=>{
     const x=a.data.name,y=b.data.name
     if(x!==y&&(!x||!y))return !x?1:-1
     return (dir==='asc'?1:-1)*cmp(x,y)||b.data.score-a.data.score||order(a,b)
   })
   const sorts=[{key:'name',dir},{key:'score',dir:'desc'}]
   assert.deepEqual(project({},rows,{...view,sorts}),ref)
 }
 assert.deepEqual(rows,initial)
})
test('filter equality follows field type and respects edits',()=>{
 const pick=(key,val)=>project({},rows,{...view,filters:[{key,op:'=',val}]}).map(x=>x.data.name).sort()
 assert.deepEqual(pick('name','a2'),['A2','a02','Á2'].sort())
 assert.deepEqual(pick('score','2'),rows.filter(x=>x.data.score===2).map(x=>x.data.name).sort())
 assert.deepEqual(pick('done','true'),rows.filter(x=>x.data.done).map(x=>x.data.name).sort())
 const changed=structuredClone(rows)
 changed[1].data.name='示例'
 assert.equal(project({},changed,{...view,search:'示例'})[0],changed[1])
})
