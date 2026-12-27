import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const source=fs.readFileSync(new URL('../Library/Jonas/database-studio.js',import.meta.url),'utf8')
const {catalog,entriesFor,fields,encode,decode,serialize,parseRow,unchanged,recordDigest,adapter}=await import(
  'data:text/javascript;base64,'+Buffer.from('const navigator={};\n'+source+'\nexport {catalog,entriesFor,fields,encode,decode,serialize,parseRow,unchanged,recordDigest,adapter}').toString('base64'))

const db={name:'Store',format:'studio/1',fields:[...fields(true),
  {key:'db_cost',label:'Cost',type:'relation',target:'Prices'},
  {key:'db_amount',label:'Amount',type:'rollup',relation:'db_cost',field:'db_price',aggregate:'sum'},
  {key:'db_due',label:'Due',type:'formula',expression:'[Amount] * 2'}],views:[]}
const note='---\ndb_title: "Book"\ndb_status: "Done"\ndb_date: ""\n---\n\nUnchanged body\n'
test('old notes open without new columns and derived values never enter Markdown',()=>{
  assert.deepEqual(decode(encode(db)),db)
  const row=parseRow(db,note)
  assert.equal(row.data.db_cost,'')
  const text=serialize(db,{...row.data,db_cost:'R-abc, R-12',db_amount:500,db_due:1000},row.body)
  assert.doesNotMatch(text,/db_amount|db_due/)
  assert.equal(parseRow(db,text).body,row.body)
  assert.throws(()=>parseRow(db,note.replace('db_date: ""','db_due: 15')))
  for(const db_cost of ['../R-1','R-1, R-1','R-1.md','R-abc/test'])
    assert.throws(()=>serialize(db,{...row.data,db_cost},row.body))
})
test('catalog limits relations and records to exact visible paths with read access',()=>{
  const base='Databases/Store/'
  const files=['Database','R-a','R-b','R-c','R-d','R-e','R-f','R-1/other/R-2','R-../R-1','R-a b'].map(
    (name,i)=>({name:base+name+'.md',size:25,perm:i===3?'none':'rw',lastModified:i===6?undefined:5,pageDecoration:{hide:i===4}}))
  const visible=catalog(files,new Set([base+'R-b']))
  const entries=entriesFor(visible,'Store')
  assert.deepEqual(entries.map(e=>e.path),['R-a','R-e','R-f'].map(name=>base+name))
  assert.equal(entries[2].version,null)
  assert.notEqual(entries[0].version,null)
  assert.notEqual(entries[0].version,entriesFor(catalog(files.map(f=>({...f,size:26})),new Set()),'Store')[0].version)
  assert.equal(entriesFor(visible,'Sto').length,0)
})
test('a cached record cannot silently replace a changed body or changed columns',async()=>{
  const proof=await recordDigest(note)
  await unchanged(note,proof)
  for(const text of [note.replace('Book','Cook'),note.replace('body','text')]){
    await assert.rejects(unchanged(text,proof))
  }
  await assert.rejects(unchanged(note,null))
})
test('stale row or schema, denied update or wrong response path never writes',async()=>{
  const path='Databases/Store/R-a',guard={path:'Databases/Store/Database',text:encode(db)}
  for(const problem of ['row','schema','perm','path']){
    let writes=0
    const client={space:{async readPage(name){
      const row=path===name
      return {text:row?(problem==='row'?'new':note):problem==='schema'?'new':guard.text,
        meta:{name:problem==='path'?'different':name,perm:problem==='perm'?'none':'rw'}}
    },async writePage(){writes++}},isReadOnlyMode:()=>false,currentName:()=>''}
    await assert.rejects(adapter(client).put(path,note,'bad',guard))
    assert.equal(writes,0)
  }
})
test('folder reservations include non-records, hidden rows and case variants',async()=>{
  const files=[
    {name:'databases/Example/Not a row.md'},
    {name:'Databases/Other/R-1.md',perm:'none',pageDecoration:{hide:true}},
    {name:'Databases/Third/nested/p.png'}
  ]
  const client={space:{},clientSystem:{localSyscall:async()=>files}}
  const store=adapter(client)
  for(const name of ['Example','OTHER','Third'])assert.equal(await store.occupied(name),true)
  assert.equal(await store.occupied('Exam'),false)
})
test('a changed record while awaiting the schema guard cancels the write',async()=>{
  const path='Databases/Example/R-a',guard={path:'Databases/Example/Database',text:'schema'}
  let changed=false,writes=0,notifications=0
  const client={space:{async readPage(name){
    if(name===guard.path){
      await Promise.resolve()
      changed=true
    }
    return {text:name===guard.path?'schema':changed?'changed':note,meta:{name,perm:'rw'}}
  },async writePage(){writes++}},isReadOnlyMode:()=>false,currentName:()=>''}
  await assert.rejects(adapter(client).put(path,note,'write',guard,()=>true,()=>{notifications++}))
  assert.equal(writes,0)
  assert.equal(notifications,0)
})
