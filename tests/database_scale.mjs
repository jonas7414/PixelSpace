// Run separately from the unit suite with node --expose-gc tests/database_scale.mjs.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {performance} from 'node:perf_hooks'
const load=async(name,extra='')=>{
  const text=await readFile(new URL('../Library/Jonas/'+name+'.js',import.meta.url),'utf8')
  return import('data:text/javascript;base64,'+Buffer.from(text+extra).toString('base64'))
}
const {createIndex}=await load('database-index')
const {parseRow,serialize,projectSchema,defaults,totals,taskFlags,project,recordDigest}=await load(
  'database-studio','\nexport {parseRow,serialize,projectSchema,defaults,totals,taskFlags,recordDigest}')
if(!global.gc)throw Error('Use node --expose-gc tests/database_scale.mjs')
const now=()=>performance.now()
const heap=()=>{global.gc();return process.memoryUsage().heapUsed}
const today='2026-08-04'
const db=projectSchema('Scale',true)
const version=JSON.stringify(db)
const view={...defaults(),search:'task',filters:[{key:'db_priority',op:'!=',val:'Low'}],
  sorts:[{key:'db_date',dir:'desc'},{key:'db_title',dir:'asc'}]}
const body='\nSynthetic paragraph.\n'.repeat(15)
function fixture(n){
  const entries=[],files=new Map(),ref=[]
  for(let i=1;i<=n;i++){
    const path='Databases/Scale/R-'+i
    const data={db_title:'Task '+i,db_status:db.fields[1].options[i%3],
      db_date:['2026-08-03',today,'','2026-08-05'][i%4],
      db_priority:db.fields[3].options[Math.floor(i/3)%3],db_milestone:'Group '+i%7}
    entries.push({path,version:'v1'})
    ref.push({path,data})
    // Flatten all generated strings before measuring the heap.
    files.set(path,Buffer.from(serialize(db,data,body)).toString())
  }
  // The same permutation of paths is used for every sample.
  let seed=4793
  for(let i=n-1;i>0;i--){
    seed=(seed*16807)%2147483647
    const j=seed%(i+1),tmp=entries[j]
    entries[j]=entries[i];entries[i]=tmp
  }
  return {entries,files,ref}
}
async function run(n){
  const {entries,files,ref}=fixture(n)
  const index=createIndex(),proofs=new Map()
  let reads=0,calls=0,first,firstReads
  const read=async path=>{
    reads++
    const text=files.get(path)
    const {data}=parseRow(db,text)
    proofs.set(path,await recordDigest(text))
    return data
  }
  const flags=(data,day)=>{calls++;return taskFlags(db,data,day)}
  const elapsed={}
  async function measure(key,expectedReads,expectedCounts,preview){
    reads=calls=0
    const start=now()
    const result=await index.refresh({db,version,entries,read,flags,today,
      preview:preview?rows=>{elapsed.first=now()-start;first=rows;firstReads=reads}:null})
    elapsed[key]=now()-start
    if(preview)elapsed.heapMiB=(heap()-startHeap)/1048576
    assert.equal(reads,expectedReads)
    assert.equal(calls,expectedCounts)
    assert.equal(result.skipped,0)
    assert.deepEqual(result.stats,totals(db,ref,today))
    assert.deepEqual(result.records,ref)
    return result.records
  }
  const startHeap=heap()
  const cold=await measure('cold',n,n,true)
  assert.equal(firstReads,50)
  assert.deepEqual(first,ref.slice(0,50))
  assert.equal(proofs.size,n)
  const start=now()
  const filtered=project(db,cold,view)
  elapsed.filter=now()-start
  const reference=project(db,ref,view)
  assert.equal(filtered.length,reference.length)
  for(let i=0;i<reference.length;i+=50)assert.deepEqual(filtered.slice(i,i+50),reference.slice(i,i+50))

  const item=ref[0]
  item.data={...item.data,db_title:'Changed',db_status:'Done',db_date:today}
  files.set(item.path,serialize(db,item.data,body))
  entries.find(e=>e.path===item.path).version='v2'
  const changed=await measure('edit',1,1)
  assert.deepEqual(project(db,changed,view),project(db,ref,view))
  await measure('reopen',0,0)
  const removed=ref.pop()
  entries.splice(entries.findIndex(e=>e.path===removed.path),1)
  files.delete(removed.path)
  proofs.delete(removed.path)
  const remaining=await measure('remove',0,0)
  assert.deepEqual(project(db,remaining,view),project(db,ref,view))
  return elapsed
}
console.log('In-memory, ms except heapMiB, 5 samples per size after warmup.',process.version)
await run(300)
for(const size of [300,3000,10000]){
  const samples=[]
  for(let i=0;i<5;i++)samples.push(await run(size))
  const median={}
  for(const key of Object.keys(samples[0]))median[key]=+samples.map(r=>r[key]).sort((a,b)=>a-b)[2].toFixed(2)
  console.log(size,JSON.stringify(median))
}
console.log('PASS first 50, filtered pages, refreshed fields, project totals, 1/0/0 edit/reopen/remove reads and flag calls')
