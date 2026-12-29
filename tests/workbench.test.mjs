import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const load=name=>import('data:text/javascript;base64,'+readFileSync('Library/Jonas/'+name+'.js').toString('base64'))
const m=await load('workspace-model')
const {ordinary}=await load('curate')
const docs=await load('ai-documents')
const desk=await load('study-desk')
const {suitable}=await load('ai-insights')
const tools={ordinary,docs,desk,suitable}
const date='2026-12-31'
const notes=[
  {path:'Lab/甲.md',fields:{status:'進行中',progress:2,tags:['書','筆記']},modified:4},
  {path:'Lab/A/乙.md',fields:{status:'進行中',progress:10},modified:3},
  {path:'Lab2/丙.md',fields:{status:'進行中',progress:7},modified:2},
  {path:'Lab/丁.md',fields:{status:'結束'},modified:1}
]
test('folder boundary, typed sorting, arrays, no inherited keys',()=>{
  const query={folder:'Lab',field:'status',value:'進行中',order:'progress',desc:true}
  assert.deepEqual(m.matches(notes,query),[notes[1],notes[0]])
  assert.deepEqual(m.matches(notes,{field:'tags',value:'書'}),[notes[0]])
  assert.deepEqual(m.matches(notes,{field:'constructor',value:'Object'}),[])
  assert.equal(m.matches(notes,{search:'乙'}).length,1)
  assert.equal(m.matches(notes,{field:'progress',order:'progress'}).length,3)
})
test('note inventory skips forbidden, hidden and unsaved notes, flags truncation and denies a stale view',async()=>{
  const rows=['A','B','C','Secret','Library/X','Config','Databases/X','_sys','D']
  const client={fullIndexCompleted:true,pageListSource:'index',currentPath:()=>'B.md',
    ui:{viewState:{unsavedChanges:true,allPages:rows.map(name=>({name,pageDecoration:{hide:name==='Secret'}}))}},
    getIndexRef:()=>({path:'C.md'}),space:{readPage:async name=>{
      assert.equal(name,'A')
      return {text:'---\nstatus: ok\n---\n',meta:{name,perm:'rw'}}
    }},clientSystem:{localSyscall:async name=>name==='yaml.parse'?{status:'ok'}:
      rows.map(n=>({name:n+'.md',size:n==='D'?99999999:45,lastModified:1000,perm:'rw'}))}}
  const data=await m.inventory(client,ordinary,'',()=>true)
  assert.deepEqual(data.rows.map(r=>r.path),['A.md'])
  assert.equal(data.rows[0].fields.status,'ok')
  assert(data.partial)
  await assert.rejects(m.inventory(client,ordinary,'',()=>false))
  client.fullIndexCompleted=false
  await assert.rejects(m.inventory(client,ordinary,'',()=>true))
})
test('shortcuts expand only known fields, never scripting, malformed placeholders or hidden control text',()=>{
  assert.equal(m.expand('# {{title}} {{date}}\n- [ ] {{input}}','文章',date,'測試'),'# 文章 2026-12-31\n- [ ] 測試')
  for(const raw of ['{{unknown}}','{{input}}','~~~space-lua','<script>','油\0','\x60\x60\x60space-script','$'+'{code}'])
    assert.throws(()=>m.expand(raw,'Title',date,''))
  assert.throws(()=>m.expand('{{input}}','Title',date,'$'+'{foo}'))
})
test('only exact indexed ordinary checkboxes, no ambiguous dates, code or stale rows',()=>{
  const row={source:'markdown',label:'task',due:date,pos:2}
  const text='A\n- [ ] task 📅 '+date+'\r\n  child'
  const ast={type:'Document',children:[{type:'TaskState',from:4,to:7}]}
  assert.equal(m.editTask(text,row,ast,'done'),text.replace('[ ]','[x]'))
  assert.equal(m.editTask(text,row,ast,'2027-01-01'),text.replace(date,'2027-01-01'))
  assert.equal(m.editTask('A\n- [ ] task',{...row,due:''},ast,date),'A\n- [ ] task [due: '+date+']')
  for(const args of [[text,{...row,label:'other'},ast,date],[text,row,{},date],[text,row,ast,'2026-02-29'],
    [text,row,ast,''],[text,{...row,source:'project'},ast,date],[text.replace('[ ]','[>]'),row,ast,'done'],
    ['A\n- [ ] task 📅 '+date+' 📅 '+date,{...row,label:'task  📅 '+date},ast,'done']])
    assert.throws(()=>m.editTask(...args))
})
test('week crosses a year and uses calendar days',()=>{
  assert.deepEqual(m.week(date),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'])
  assert.equal(m.week('2026-03-08',1)[0],'2026-03-09')
})
test('research combines sources with verified citations, omits paths, rejects stale sources',async()=>{
  const rows=[{path:'Lab/First.md',text:'A planet example',etag:'v1'},
    {path:'Lab/Second.txt',pages:[{page:4,text:'Another planet example'}],sha:'v2'}]
  const result=m.research(rows,'planet',tools)
  assert(!result.input.includes('Lab/'))
  assert.deepEqual(JSON.parse(result.input).sources.map(s=>s.page),[1,4])
  assert.throws(()=>m.research([{...rows[0],text:'planet\n#private'}],'planet',tools))
  assert.throws(()=>m.research(rows,'password: abc',tools))
  let calls=0
  const read=async path=>rows.find(r=>r.path===path)
  const ask=async (c,instruction,input,scope)=>{
    await scope.check('before')
    calls++
    await scope.check('after')
    return JSON.stringify({answer:'Test',citations:[{id:2,page:4,quote:'planet'}]})
  }
  const send=()=>m.askResearch({},result,read,{...tools,ask},new AbortController().signal)
  assert.equal((await send()).citations[0].page,4)
  rows[0].etag='v3'
  await assert.rejects(send())
  assert.equal(calls,1)
})

test('folder rules choose longest complete path, then most recent, never sibling prefixes',()=>{
  const nested={scope:'Lab/Notes'},root={scope:'Lab'},other={scope:'Lab/N'}
  const items=[root,other,nested,{scope:'Lab/Notes'},{}]
  assert.equal(m.ruleFor(items,'Lab/Notes/Deep/A.md'),nested)
  assert.equal(m.ruleFor(items,'Lab/Notes2/A.md'),root)
  assert.equal(m.ruleFor(items,'Lab2/A.md'),undefined)
  assert.equal(m.ruleFor(items,'A.md'),undefined)
})
test('profiles bind to path, folder and account and require the two configured roots',()=>{
  const owner='a'.repeat(64)
  const key=m.profileKey('/jonas-notes/','space',owner)
  assert.notDeepEqual(key,m.profileKey('/clay-notes/','space',owner))
  assert.notDeepEqual(key,m.profileKey('/jonas-notes/','another',owner))
  assert.notDeepEqual(key,m.profileKey('/jonas-notes/','space','b'.repeat(64)))
  for(const path of ['/','/jonas-notes/../','/demo/'])assert.equal(m.profileKey(path,'space',owner),null)
  assert.equal(m.profileKey('/jonas-notes/','space',''),null)
})
test('absolute and relative date updates preserve CRLF and a concurrent replacement cannot be applied',()=>{
  const row={source:'markdown',label:'task',due:date,pos:3}
  const text='A\r\n* [ ] task [date: '+date+']\r\n'
  const ast={type:'TaskState',from:4,to:7}
  assert.equal(m.editTask(text,row,ast,'2027-01-03'),text.replace(date,'2027-01-03'))
  assert.throws(()=>m.editTask(text.replace('task','another'),row,ast,'done'))
})
test('a changed document or cancellation discards the pending answer',async()=>{
  const item={path:'Lab/Guide.pdf',pages:[{page:6,text:'planet'}],sha:'v1'}
  const plan=m.research([item],'planet',tools)
  let dispatched=0
  const ask=async(c,instruction,input,scope)=>{
    await scope.check('before')
    dispatched++
    item.sha='new'
    await scope.check('after')
    return JSON.stringify({answer:'Answer',citations:[{id:1,page:6,quote:'planet'}]})
  }
  const request=signal=>m.askResearch({},plan,async()=>item,{...tools,ask},signal)
  await assert.rejects(request(AbortSignal.abort()))
  assert.equal(dispatched,0)
  await assert.rejects(request(new AbortController().signal))
  assert.equal(dispatched,1)
})
