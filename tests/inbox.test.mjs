import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/inbox.js',import.meta.url))
const {prepareInbox,saveInbox,parseInbox,openInbox,openShared}=await import('data:text/javascript;base64,'+src.toString('base64'))
const link='https://example.org/p?tracking=x#secret'
const clip='PixelSpace Clip v1\n'+link+'\n標題\n第一段\n第二段'
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const png=()=>new File([bytes],'../../Config.png',{type:'image/png'})
function fixture(){
  const files=new Map(),writes=[],guards=[]
  const read=name=>{
    if(!files.has(name))throw Error('Not found')
    return files.get(name)
  }
  const client={config:{get:(_key,defaultValue)=>defaultValue},currentName:()=>'Other',isReadOnlyMode:()=>false,clientSystem:{allKnownFiles:new Set()},space:{
    async readPage(name){return {text:read(name+'.md'),meta:{name,perm:'rw'}}},
    async readDocument(name){return {data:read(name),meta:{name,perm:'rw'}}},
    async writePage(name,data){writes.push(name+'.md');files.set(name+'.md',data)},
    async writeDocument(name,data){writes.push(name);files.set(name,data)}
  }}
  const guard=async names=>{guards.push(names);return true}
  return {client,files,writes,guards,guard}
}
test('paste plain text, a single URL, and multiline bookmark selections without query/fragment',async()=>{
  assert.deepEqual(parseInbox('筆記'),{title:'',url:'',text:'筆記'})
  assert.deepEqual(parseInbox(link),{title:'',url:'https://example.org/p',text:''})
  const draft=parseInbox(clip.replaceAll('\n','\r\n'))
  assert.deepEqual(draft,{title:'標題',url:'https://example.org/p',text:'第一段\n第二段'})
  assert.equal(parseInbox('PixelSpace Clip v1\n'+link+'\n標題\n').text,'')
  assert.throws(()=>parseInbox('PixelSpace Clip v1\nbroken'))
  const plan=await prepareInbox(draft)
  assert.match(plan.note,/第一段\n第二段/)
  assert(!plan.note.includes('secret'))
  assert.equal((await prepareInbox({...draft,url:link})).path,plan.path)
  const single=await prepareInbox({url:link})
  assert.equal(single.url,'https://example.org/p')
  assert.equal((await prepareInbox({url:link,text:link})).path,single.path)
  assert.equal((await prepareInbox({text:link})).path,single.path)
})
test('reject active, malformed, oversize and untrusted input, keep ordinary Markdown inert',async()=>{
  for(const value of [{},{url:'file:///etc'},{url:'javascript:alert(1)'},{url:'https://u:p@example.org/'},
    {title:'a\nb',text:'c'},{text:'space-lua'},{text:'$'+'{1+1}'},{text:'abc\x00'},
    {text:'<script>alert(1)</script>'},{text:'a'.repeat(32001)},{title:'a'.repeat(181)},
    {url:'https://a.test/'+'b'.repeat(2050)},{text:'a\u202Eabc'},{text:'password=hidden'}]){
    await assert.rejects(prepareInbox(value))
  }
  const plan=await prepareInbox({title:'../Config',text:'\x60\x60\x60\n[[Library/Config]]'})
  assert.match(plan.path,/^Inbox\/[^/]+\.md$/)
  assert.match(plan.note,/^\x60{4}text\n/)
  assert.match(plan.note,/\n\x60{4}\n$/)
})
test('refuse invalid image types, forged headers, large dimensions and excessive bytes',async()=>{
  const fake=new File(['<svg/>'],'a.png',{type:'image/png'})
  const wide=Buffer.from(bytes);wide.writeUInt32BE(1000000,16)
  for(const files of [[fake],[new File([wide],'x.png',{type:'image/png'})],
    [new File([bytes],'a.jpg',{type:'image/jpeg'})],[new File([bytes],'a.svg',{type:'image/svg+xml'})],
    [new File([new Uint8Array(8388609)],'a.png',{type:'image/png'})],Array(5).fill(png())]){
    await assert.rejects(prepareInbox({files}))
  }
})
test('preview does not write and exact retries deduplicate without assuming a filename is proof',async()=>{
  const {client,files,writes,guard,guards}=fixture()
  const p=await prepareInbox({text:'一頁'})
  assert(!files.size)
  await saveInbox(client,p,guard)
  assert.deepEqual(writes,[p.path])
  assert.equal(files.get(p.path),p.note)
  assert.deepEqual(guards[0],[p.path])
  await saveInbox(client,await prepareInbox({text:'一頁'}),guard)
  assert.equal(writes.length,1)
  files.set(p.path,'other')
  await assert.rejects(saveInbox(client,p,guard))
  assert.equal(files.get(p.path),'other')
  await assert.rejects(saveInbox(client,{...p,path:'Library/Config.md'},guard))
})
test('image-only capture, failure during note save, retry, and original attachment conflict',async()=>{
  const {client,files,writes,guard}=fixture()
  const p=await prepareInbox({files:[png()]})
  assert(!p.note.includes('Config'))
  const write=client.space.writePage
  client.space.writePage=async()=>{throw Error('offline')}
  await assert.rejects(saveInbox(client,p,guard))
  assert.equal(files.size,1)
  const image=writes[0]
  assert.match(image,/^Inbox\/.+\.png$/)
  assert(p.note.includes(image))
  client.space.writePage=write
  await saveInbox(client,p,guard)
  assert.deepEqual(writes,[image,p.path])
  files.set(image,new Uint8Array([1]))
  await assert.rejects(saveInbox(client,p,guard))
  assert.equal(writes.length,2)
})
test('recheck permissions, Space, open page, and temporary read failures before writing',async()=>{
  const p=await prepareInbox({text:'草稿'})
  for(const mutate of [
    s=>s.client.isReadOnlyMode=()=>true,
    s=>s.client.currentName=()=>p.path.slice(0,-3),
    s=>s.client.space.readPage=async()=>{throw Error('offline')},
    s=>s.client.clientSystem.allKnownFiles.add(p.path),
    s=>s.client.clientSystem={},
    s=>s.guard=async()=>false,
    s=>s.guard=async()=>{s.client.space={...s.client.space};return true},
    s=>s.guard=async()=>{s.client.isReadOnlyMode=()=>true;return true},
    s=>s.guard=async()=>{s.files.set(p.path,'other');return true}
  ]){
    const state=fixture()
    mutate(state)
    await assert.rejects(saveInbox(state.client,p,state.guard))
    assert.equal(state.writes.length,0)
  }
})
test('ambiguous save response verifies on retry, read-back drift refuses confirmation',async()=>{
  const {client,guard,writes}=fixture()
  const p=await prepareInbox({text:'草稿'})
  const write=client.space.writePage
  client.space.writePage=async(...args)=>{await write(...args);throw Error('response lost')}
  await assert.rejects(saveInbox(client,p,guard))
  await saveInbox(client,p,guard)
  assert.equal(writes.length,1)
  client.space.writePage=async name=>write(name,'changed')
  await assert.rejects(saveInbox(client,await prepareInbox({text:'second'}),guard))
})

// A one-pixel grayscale JPEG with a single zero DCT block.
const jpeg=()=>new File([Uint8Array.of(
  0xff,0xd8,0xff,0xdb,0,67,0,...Array(64).fill(1),
  0xff,0xc0,0,11,8,0,1,0,1,1,1,0x11,0,
  0xff,0xc4,0,38,0,1,...Array(15).fill(0),0,0x10,1,...Array(15).fill(0),0,
  0xff,0xda,0,8,1,1,0,0,63,0,0x3f,0xff,0xd9
)],'../../a.jpg',{type:'image/jpeg'})

test('JPEG and PNG are content-addressed, independently reusable, and names never come from the intake',async()=>{
  const {client,guard,writes,files}=fixture()
  const p=await prepareInbox({files:[png(),jpeg(),png()]})
  await saveInbox(client,p,guard)
  assert.equal(writes.length,3)
  assert.match(writes[1],/^Inbox\/Images\/[a-f0-9]+\.jpg$/)
  assert.deepEqual(files.get(writes[1]),new Uint8Array(await jpeg().arrayBuffer()))
  const q=await prepareInbox({files:[jpeg()],title:'照片'})
  await saveInbox(client,q,guard)
  assert.equal(writes.length,4)
  assert(q.note.includes(writes[1]))
})

test('serialize concurrent identical submissions and abort if the Space changes after the first attachment',async()=>{
  const p=await prepareInbox({files:[png()]})
  const s=fixture()
  await Promise.all([saveInbox(s.client,p,s.guard),saveInbox(s.client,p,s.guard)])
  assert.equal(s.writes.length,2)
  const another=fixture()
  const put=another.client.space.writeDocument
  another.client.space.writeDocument=async(...args)=>{
    await put(...args)
    another.client.space={...another.client.space}
  }
  await assert.rejects(saveInbox(another.client,p,another.guard))
  assert.equal(another.writes.length,1)
  assert(!another.files.has(p.path))
})

// Minimal DOM for the dialog's async lifecycle. Browser integration checks
// real image decoding and the connection to the current SilverBullet Space.
function dialog(t){
  const nodes=[]
  class Node extends EventTarget{
    constructor(tag){
      super()
      this.tag=tag
      this.dataset={}
      this.style={}
      this.value=''
      this.children=[]
      nodes.push(this)
    }
    append(...children){this.children.push(...children)}
    setAttribute(k,v){this[k]=v}
    replaceChildren(){this.children=[]}
    remove(){this.isConnected=false;this.open=false}
    showModal(){this.isConnected=true;this.open=true}
    focus(){}
  }
  const document=Object.assign(new EventTarget(),{
    baseURI:'https://example.test/one/',body:new Node('body'),
    createElement:tag=>new Node(tag),getElementById:id=>nodes.find(n=>n.id===id&&n.isConnected)
  })
  let reads=0
  const globals={window:new EventTarget(),document,location:{pathname:'/one/'},
    navigator:{onLine:true,clipboard:{readText:async()=>{reads++;return clip}}}}
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})
  }
  const action=name=>nodes.find(n=>n.dataset.action===name)
  return {
    field:name=>nodes.find(n=>n.name===name),
    action,
    click:async name=>{assert(!action(name).disabled,name);await action(name).onclick()},
    status:()=>nodes.find(n=>n.role==='status').textContent,
    reads:()=>reads
  }
}
test('clipboard is opt-in, preview edits invalidate consent, and failed saves retain the dialog and draft',async t=>{
  const d=dialog(t),s=fixture()
  let permit=false
  const pending=openInbox(s.client,false,{},async()=>permit)
  assert.equal(d.reads(),0)
  await d.click('paste')
  assert.equal(d.reads(),1)
  assert.equal(d.field('text').value,'第一段\n第二段')
  assert.equal(d.field('url').value,'https://example.org/p')
  assert(d.action('paste').disabled)
  await d.click('preview')
  assert.equal(s.files.size,0)
  assert(!d.action('save').disabled)
  d.field('text').value='修改後的草稿'
  d.field('text').oninput()
  assert(d.action('save').disabled)
  await d.click('preview')
  await d.click('save')
  assert.match(d.status(),/草稿/)
  assert.equal(d.field('text').value,'修改後的草稿')
  assert.equal(s.files.size,0)
  permit=true
  await d.click('save')
  assert.equal(await pending,true)
  assert.equal(s.files.size,1)
  assert.match([...s.files.values()][0],/修改後的草稿/)
})
test('read-only clients cannot submit, changing Space during verification closes without saving',async t=>{
  const d=dialog(t),s=fixture()
  s.client.isReadOnlyMode=()=>true
  assert.equal(await openInbox(s.client,true,{text:'read only'},s.guard),false)
  assert(!d.action('save'))
  s.client.isReadOnlyMode=()=>false
  const pending=openInbox(s.client,true,{text:'previous Space'},async()=>{
    location.pathname='/two/'
    document.baseURI='https://example.test/two/'
    return true
  })
  await d.click('preview')
  await d.click('save')
  assert.equal(await pending,false)
  assert.equal(s.writes.length,0)
})
test('clipboard denial allows manual entry and cancel never submits',async t=>{
  const d=dialog(t),s=fixture()
  navigator.clipboard.readText=async()=>{throw Error('denied')}
  const pending=openInbox(s.client,true,{},s.guard)
  await d.click('paste')
  assert.match(d.status(),/manually/)
  d.field('text').value='manual'
  d.field('text').oninput()
  await d.click('preview')
  await d.click('cancel')
  assert.equal(await pending,false)
  assert.equal(s.writes.length,0)
})

test('different selected URL and source both drop per-visit state and deduplicate',async()=>{
  const a=await prepareInbox({url:link,text:'https://example.org/other?tracking=A#frag'})
  const b=await prepareInbox({url:link,text:'https://example.org/other?tracking=B'})
  assert.equal(a.path,b.path)
  assert(!/[?#]/.test(a.note))
  assert.match(a.note,/https:\/\/example.org\/other/)
})

test('check Space document limits before reading native files, preview and after review',async t=>{
  const s=fixture()
  dialog(t)
  let mib=1,reads=0
  s.client.config={get:key=>{assert.equal(key,'maximumDocumentSize');return mib}}
  s.client.clientSystem.localSyscall=async()=>{reads++;return bytes}
  await assert.rejects(openShared(s.client,false,'import','','',[['f','photo.png','image/png',2*1048576]],s.guard))
  assert.equal(reads,0)
  const input={files:[png()]}
  const plan=await prepareInbox(input,s.client)
  mib=32/1048576
  await assert.rejects(prepareInbox(input,s.client))
  await assert.rejects(saveInbox(s.client,plan,s.guard))
  mib=1
  await assert.rejects(saveInbox(s.client,plan,async()=>{mib=32/1048576;return true}))
  assert.equal(s.writes.length,0)
})
