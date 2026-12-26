import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/study-desk.js',import.meta.url))
const {safePath,archivePlan,passages,relocate,formatJson}=await import('data:text/javascript;base64,'+src.toString('base64'))
test('exclude configuration, reserved and ambiguous paths',()=>{
  for(const s of ['Library/Config.md','Dev/Settings.md','Dev/System','../Private','a/.b','Config','Index','dev/home.md','A/../B','a//b','A:b','A/DatabaseS','a\\b','_plug','file.psbin','ps-recycle/Old.md','Foo/@eaDir','bad\npath','A/模板/C.md']){
    assert.equal(safePath(s),false,s)
  }
  assert(safePath('開發筆記/Linux 技術手冊.pdf'))
})
const file=(name,perm='rw')=>({name,perm,size:123,lastModified:432})
test('archive includes nested attachments and does not pick similar prefixes',()=>{
  const files=[file('Foo/Note.md'),file('Foo/sub/picture.png'),file('Foo2/B.md')]
  const out=archivePlan(files,'Foo','Bar','Custom.md')
  assert.deepEqual(out.map(x=>x.dest).sort(),['Bar/Note.md','Bar/sub/picture.png'])
  assert.notDeepEqual(archivePlan(files,'Foo','Bar','Custom.md'),archivePlan([{...files[0],lastModified:444},...files.slice(1)],'Foo','Bar','Custom.md'))
})
test('reject collisions, protected folders, partial permissions and home',()=>{
  const data=[file('A/Note.md')]
  for(const to of ['B','A/sub','A','a','Library','../B','Config']){
    assert.throws(()=>archivePlan([...data,file('b/NOTE.md')],'A',to))
  }
  assert.throws(()=>archivePlan(data,'A','C','A/Note.md'))
  for(const f of [file('A/Config.md'),file('A/B.md','ro'),file('A/.git/HEAD')])
    assert.throws(()=>archivePlan([...data,f],'A','C'))
  assert.throws(()=>archivePlan(Array.from({length:101},(_,i)=>file('A/'+i+'.md')),'A','C'))
})
test('answer sources retain unicode offsets beyond 128 KiB and remain balanced',()=>{
  const text='技術😀'.repeat(48000)+' VFS '+ 'x'.repeat(2000)+'VFS'
  const hits=passages([{name:'甲',text},{name:'乙',text:'VFS 說明'}],'VFS')
  assert.deepEqual(hits.map(h=>h.name),['甲','乙','甲'])
  assert.equal(hits[0].pos,text.indexOf('VFS'))
  assert.equal(relocate(hits[0],'extra '+text),hits[0].pos+6)
  assert.equal(relocate(hits[0],text.replace('VFS','VFU')),null)
  assert.equal(relocate(hits[0],'prefix'+hits[0].text+hits[0].text),null)
  assert(passages([{name:'甲',text:'虛擬檔案系統'}],'如何操作檔案系統？').length)
})
test('research excludes executable content and common secret markers',()=>{
  const rejected=['space-lua','\${x}','api_key: test','Bearer example','password = example','access_token: value','x'.repeat(1048577)]
  for(const text of rejected)assert.equal(passages([{name:'Lab',text:'probe '+text}],'probe').length,0)
  assert.equal(passages([{name:'Library/Config',text:'probe'}],'probe').length,0)
  assert.equal(passages([{name:'Lab',text:'hello'}],'   ').length,0)
})
test('JSON formatting preserves duplicate keys, escapes and large literals',()=>{
  const text='{"id":9007199254740993,"id":0.200,"str":"x\\\"y","obj":[{},[]]}'
  assert.equal(formatJson(text).replace(/\s/g,''),text)
  assert.throws(()=>formatJson('{broken'))
  assert.throws(()=>formatJson('['.repeat(145)+']'.repeat(145)))
})
