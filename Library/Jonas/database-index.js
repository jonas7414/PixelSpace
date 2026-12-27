// One instance for a single client, identity and Space. The caller must supply
// a fresh readable listing and invalidate on file notifications, even if a
// replacement happens to have the same timestamp and size as the old file.
const order=new Intl.Collator('zh-Hant',{numeric:true,sensitivity:'base'})
const measures=['done','late','today','high']
const versioned=v=>typeof v==='string'&&v.length>0
const groups=()=>Object.fromEntries(measures.map(k=>[k,new Set()]))
const copy=({path,data})=>({path,data:{...data}})

export function createIndex(){
  let cache,epoch=0,available=8
  const queue=[]
  function clear(){
    epoch++
    cache=null
  }
  function drop(path){
    cache.rows.delete(path)
    if(cache.groups)for(const key of measures)cache.groups[key].delete(path)
  }
  function invalidate(name){
    if(!cache||typeof name!=='string')return
    const path=name.replace(/\.md$/i,'')
    if(!path.startsWith(cache.prefix))return
    if(path===cache.prefix+'Database')return clear()
    epoch++
    drop(path)
  }
  // Limit overlapping refreshes too. Retiring an old query does not abort an
  // outstanding read in Core, so its slot stays occupied until it settles.
  async function limited(path,read,live){
    if(available)available--
    else await new Promise(resolve=>queue.push(resolve))
    try{return live()?await read(path):null}
    finally{
      if(queue.length)queue.shift()()
      else available++
    }
  }
  async function refresh({db,version,entries,read,active=()=>true,flags,today,preview}){
    const ticket=++epoch
    const live=()=>ticket===epoch&&active()
    if(!live())return null
    const prefix='Databases/'+db.name+'/'
    const shape=JSON.stringify([db.kind,db.fields])
    if(!versioned(version)||cache?.version!==version||cache.prefix!==prefix||cache.shape!==shape)
      cache={prefix,version,shape,rows:new Map()}
    const next=new Map()
    for(const {path,version} of entries){
      if(typeof path!=='string'||!path.startsWith(prefix)||!/^R-[a-f0-9-]+$/.test(path.slice(prefix.length))||next.has(path)){
        clear()
        throw Error('Invalid database listing')
      }
      next.set(path,version)
    }
    // Purge before any asynchronous work, including on a failed refresh.
    for(const [path,row] of cache.rows)
      if(!versioned(row.version)||row.version!==next.get(path))drop(path)

    // Stable sorting can be reused when the incoming path sequence is the
    // same or a subsequence. A reordered listing might reorder numeric ties.
    const sequence=[...next.keys()]
    let cursor=0
    const subset=cache.sequence&&sequence.every(path=>{
      while(cursor<cache.sequence.length&&cache.sequence[cursor]!==path)cursor++
      return cursor++<cache.sequence.length
    })
    const ordered=subset?(sequence.length===cache.sequence.length?cache.ordered:
      cache.ordered.filter(path=>next.has(path))):sequence.slice().sort(order.compare)
    cache.sequence=sequence
    cache.ordered=ordered
    const records=[],pending=[]
    const keys=db.fields.map(f=>f.key)
    const first=preview&&ordered.length>50
    try{
      for(let i=0;i<ordered.length;){
        if(!live())return null
        const end=Math.min(ordered.length,i+8,first&&i<50?50:Infinity)
        const paths=ordered.slice(i,end)
        const missing=paths.filter(path=>!cache.rows.has(path))
        const fetched=missing.length?await Promise.all(missing.map(path=>limited(path,read,live))):[]
        if(!live())return null
        let j=0
        for(const path of paths){
          const prior=cache.rows.get(path)
          if(prior){
            records.push({path,data:{...prior.data}})
            continue
          }
          const raw=fetched[j++]
          if(!raw)continue
          // Hold just the flat, parsed fields, never Markdown or editor state.
          const data={}
          for(const key of keys){
            const v=raw[key]
            if(typeof v!=='string'&&typeof v!=='number'&&typeof v!=='boolean')
              throw Error('Invalid database field')
            data[key]=v
          }
          pending.push({path,data})
          records.push({path,data:{...data}})
        }
        i=end
        if(first&&i===50&&records.length===50){
          if(await preview(records.map(copy))===false||!live())return null
        }
      }
    }catch(error){
      if(!live())return null
      throw error
    }
    if(!live())return null
    // Publish new rows and counts together. A new day changes date-dependent
    // flags on unchanged records too, but doesn't require reading them again.
    const recount=flags&&(!cache.groups||today!==cache.today)
    const counts=flags?(recount?groups():cache.groups):null
    if(flags){
      const changed=recount?records:pending
      const changes=changed.map(row=>flags(row.data,today))
      if(!live())return null
      for(let i=0;i<changed.length;i++)
        for(const key of measures)if(changes[i][key])counts[key].add(changed[i].path)
    }
    for(const {path,data} of pending)cache.rows.set(path,{data,version:next.get(path)})
    cache.groups=counts
    cache.today=today
    let stats=null
    if(counts){
      stats=Object.fromEntries(measures.map(k=>[k,counts[k].size]))
      stats.percent=records.length?Math.round(100*stats.done/records.length):0
    }
    return {records,skipped:ordered.length-records.length,stats}
  }
  return {refresh,invalidate,clear}
}
