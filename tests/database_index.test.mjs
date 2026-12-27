import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'

async function load(name,extra=''){
  const source=await readFile(new URL('../Library/Jonas/'+name+'.js',import.meta.url),'utf8')
  return import('data:text/javascript;base64,'+Buffer.from(source+extra).toString('base64'))
}
const {createIndex}=await load('database-index')
const {projectSchema,taskFlags,totals,project,defaults}=await load('database-studio',
  '\nexport {projectSchema,taskFlags,totals,defaults}')
const path=i=>'Databases/Test/R-'+i
const entry=(i,version='v1')=>({path:path(i),version})
const day='2026-08-04'
function setup(n=10){
  const index=createIndex(),db=projectSchema('Test',true)
  const entries=Array.from({length:n},(_,i)=>entry(n-i))
  const rows=new Map(entries.map(({path},i)=>[path,{db_title:'Task '+i,db_status:db.fields[1].options[i%3],
    db_priority:db.fields[3].options[i%3],db_date:['2026-08-03',day,'','2026-08-05'][i%4],db_milestone:''}]))
  let reads=[],count=0
  const read=async p=>{reads.push(p);return rows.get(p)}
  const flags=(data,today)=>{count++;return taskFlags(db,data,today)}
  const refresh=(extra={})=>index.refresh({db,entries,read,version:'schema',flags,today:day,...extra})
  function verify(result,list=entries,today=day){
    const all=list.filter(({path})=>rows.get(path)).map(({path})=>({path,data:rows.get(path)}))
    assert.deepEqual(result.records,project(db,all,defaults()))
    assert.deepEqual(result.stats,totals(db,all,today))
    assert.equal(result.skipped,list.length-all.length)
  }
  return {index,db,rows,entries,read,refresh,verify,calls:()=>({reads:reads.splice(0),flags:count}),reset:()=>{reads=[];count=0}}
}

test('reads only 50 rows before preview, natural order, up to eight at once, copies only schema fields',async()=>{
  const f=setup(121)
  let live=0,peak=0,previewed=false
  const loaded=await f.refresh({read:async p=>{
    peak=Math.max(peak,++live)
    await Promise.resolve()
    live--
    return {...await f.read(p),text:'cannot cache',body:'cannot cache'}
  },preview:rows=>{
    assert.equal(rows.length,50)
    assert.equal(f.calls().reads.length,50)
    assert.equal(rows[0].path,path(1))
    assert.equal(rows[49].path,path(50))
    rows[0].data.db_title='preview edit'
    previewed=true
  }})
  assert.equal(peak,8)
  assert.ok(previewed)
  f.verify(loaded)
  loaded.records[0].data.db_title='external edit'
  loaded.stats.done=1000
  f.reset()
  f.verify(await f.refresh())
  assert.deepEqual(f.calls(),{reads:[],flags:0})
})

test('edit, explicit invalidation, disappearance, permission loss, restoration and midnight equal full totals',async()=>{
  const f=setup(120)
  f.verify(await f.refresh())
  f.reset()
  f.rows.get(path(2)).db_status='Done'
  f.entries.find(r=>r.path===path(2)).version='v2'
  f.verify(await f.refresh())
  assert.deepEqual(f.calls(),{reads:[path(2)],flags:1})
  f.reset()
  f.rows.get(path(1)).db_priority='Low'
  f.index.invalidate(path(1)+'.md')
  f.verify(await f.refresh())
  assert.deepEqual(f.calls(),{reads:[path(1)],flags:1})
  f.reset()
  const subset=f.entries.slice(2)
  f.verify(await f.refresh({entries:subset}),subset)
  assert.deepEqual(f.calls(),{reads:[],flags:0})
  f.verify(await f.refresh())
  assert.deepEqual(f.calls(),{reads:[path(119),path(120)],flags:2})
  f.reset()
  const tomorrow='2026-08-05'
  f.verify(await f.refresh({today:tomorrow}),f.entries,tomorrow)
  assert.deepEqual(f.calls(),{reads:[],flags:120})
  f.verify(await f.refresh({entries:[]}),[])
})

test('cold reads for unknown versions, changed schema, cleared cache and bad rows',async()=>{
  const f=setup(4)
  f.entries[0].version=null
  f.entries[1].version=''
  f.rows.set(path(2),null)
  f.verify(await f.refresh())
  f.reset()
  f.verify(await f.refresh())
  assert.deepEqual(f.calls().reads,[path(2),path(3),path(4)])
  for(const action of [
    ()=>({version:'v2'}),()=>({version:null}),()=>({version:null}),()=>({}),
    ()=>{f.db.fields[0].label='Renamed'},()=>f.index.invalidate('Databases/Test/Database'),
    ()=>f.index.clear()
  ]){
    f.reset()
    f.verify(await f.refresh(action()))
    assert.equal(f.calls().reads.length,4)
  }
  assert.equal((await f.refresh({flags:null})).stats,null)
  f.verify(await f.refresh())
})

test('rejected reads cannot publish partial rows and removed paths do not survive interrupted refresh',async()=>{
  const f=setup(12)
  f.verify(await f.refresh())
  f.reset()
  const next=f.entries.slice(1).concat(entry(13))
  await assert.rejects(f.refresh({entries:next,read:async()=>{throw Error('Unavailable')}}),/Unavailable/)
  f.verify(await f.refresh())
  assert.deepEqual(f.calls().reads,[path(12)])
  await assert.rejects(f.refresh({entries:[entry(1),entry(1)]}))
  await assert.rejects(f.refresh({entries:[{path:'Databases/Other/R-4',version:'v1'}]}))
})

test('invalidation during a pending read cancels publication, even with unchanged versions',async()=>{
  for(const stop of [index=>index.clear(),index=>index.invalidate(path(1)),index=>index.invalidate('Databases/Test/Database.md')]){
    const f=setup(12),hold=Promise.withResolvers()
    const pending=f.refresh({read:async p=>{await hold.promise;return f.read(p)}})
    stop(f.index)
    hold.resolve()
    assert.equal(await pending,null)
    f.reset()
    f.verify(await f.refresh())
    assert.equal(f.calls().reads.length,12)
  }
})

test('superseded read, failed obsolete read and cancelled preview cannot overwrite the latest snapshot',async()=>{
  for(const reject of [false,true]){
    const f=setup(2),hold=Promise.withResolvers()
    const stale=f.refresh({read:async p=>{
      const copy={...f.rows.get(p)}
      await hold.promise
      if(reject)throw Error('Expired')
      return copy
    }})
    f.rows.get(path(1)).db_title='Current'
    f.verify(await f.refresh())
    hold.resolve()
    assert.equal(await stale,null)
    f.reset()
    f.verify(await f.refresh())
    assert.equal(f.calls().reads.length,0)
  }
  const f=setup(100)
  assert.equal(await f.refresh({preview:()=>false}),null)
  assert.equal(f.calls().reads.length,50)
  let on=true
  assert.equal(await f.refresh({active:()=>on,read:async p=>{const r=await f.read(p);on=false;return r}}),null)
  assert.ok(f.calls().reads.length<=8)
  f.verify(await f.refresh())
  assert.equal(f.calls().reads.length,100)
})


test('reordered numeric ties and list additions match stable reference order',async()=>{
  const f=setup(9)
  f.entries.push(entry('01'))
  f.rows.set(path('01'),{...f.rows.get(path(1)),db_title:'Other'})
  f.verify(await f.refresh())
  f.entries.reverse()
  f.verify(await f.refresh())
  f.entries.splice(3,1)
  f.verify(await f.refresh())
  f.entries.push(entry(10))
  f.rows.set(path(10),{...f.rows.get(path(1)),db_title:'New'})
  f.verify(await f.refresh())
})

test('simultaneous old and new queries respect one eight-slot limit',async()=>{
  const f=setup(20),held=Promise.withResolvers()
  let live=0,peak=0
  const read=async path=>{
    peak=Math.max(++live,peak)
    await held.promise
    live--
    return f.read(path)
  }
  const first=f.refresh({read}),next=f.refresh({read})
  held.resolve()
  assert.equal(await first,null)
  f.verify(await next)
  assert.equal(peak,8)
})

test('a failed flag calculation cannot corrupt counts on the next refresh',async()=>{
  const f=setup(8)
  await f.refresh()
  const extra=entry(9)
  f.rows.set(extra.path,{...f.rows.get(path(1)),db_title:'New',db_status:'Done'})
  const ten=entry(10)
  f.rows.set(ten.path,{...f.rows.get(path(1)),db_title:'Fail'})
  await assert.rejects(f.refresh({entries:[...f.entries,extra,ten],flags:(data,today)=>{
    if(data.db_title==='Fail')throw Error('Flag calculation failed')
    return taskFlags(f.db,data,today)
  }}),/Flag calculation failed/)
  f.verify(await f.refresh())
})
