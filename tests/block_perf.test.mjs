import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const code=fs.readFileSync('Library/Jonas/KnowledgeBase/block-drag.js','utf8')
assert.equal(code,fs.readFileSync('Library/Jonas/CorgiSpace/block-drag.js','utf8'))
const src='const document={baseURI:"https://space.invalid/lab/"}\n'+code+'\nexport { blockSource,recentBlocks }'
const {blockSource,recentBlocks}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
const long='A'.repeat(40000)
function doc(text){
  return {
    toString:()=>text,
    sliceString:(a,b)=>text.slice(a,b),
    lineAt:()=>({from:0,to:text.length})
  }
}
function fixture(){
  const f={name:'Long',path:'Long.md',perm:'rw',count:0,grammar:{}}
  const system={
    async localSyscall(name,[text]){
      assert.equal(name,'markdown.parseMarkdown')
      f.count++
      if(f.onParse)await f.onParse()
      return {children:[{type:'Paragraph',from:0,to:text.length}]}
    }
  }
  const client=f.client={
    space:{},clientSystem:system,config:{get:()=>f.grammar},
    currentName:()=>f.name,currentPath:()=>f.path,currentPageMeta:()=>({perm:f.perm}),
    isReadOnlyMode:()=>f.readOnly
  }
  f.open=(text=long)=>{
    const view=client.editorView={state:{doc:doc(text)}}
    const signal=f.controller=new AbortController()
    const source=blockSource(client,view,signal.signal)
    f.active=source.current
    return source.read(view.state.doc)
  }
  return f
}
test('same long document revisited five times around a short note uses one long parse',async()=>{
  const f=fixture()
  const first=await f.open()
  for(let i=0;i<5;i++){
    f.name='Short';f.path='Short.md'
    await f.open('unrelated')
    f.name='Long';f.path='Long.md'
    assert.strictEqual(await f.open(),first)
  }
  assert.equal(f.count,6)
  const cache=recentBlocks.get(f.client)
  assert.equal(cache.digest.length,32)
  assert.deepEqual(cache.items,[{type:'Paragraph',from:0,to:long.length}])
  assert.ok(!JSON.stringify(cache).includes(long))
})
test('same-length middle edit, syntax, path, title, Space or parser change forces a fresh parse',async()=>{
  for(const change of [
    f=>{f.text=long.slice(0,20000)+'B'+long.slice(20001)},
    f=>{f.grammar.demo={name:'Custom',mode:'block'}},
    f=>{f.path='Folder/Long.md'},f=>{f.name='Renamed'},
    f=>{f.client.space={}},f=>{f.client.clientSystem={...f.client.clientSystem}}
  ]){
    const f=fixture()
    await f.open()
    change(f)
    await f.open(f.text)
    assert.equal(f.count,2)
  }
})
test('one-entry bound, no short, oversized, malformed UTF-16 or unverified permission entries',async()=>{
  const f=fixture()
  await f.open()
  await f.open(long+'B')
  await f.open()
  assert.equal(f.count,3)
  for(const text of ['a'.repeat(32768),'a'.repeat(524289),long+'\ud800']){
    const other=fixture()
    await other.open(text);await other.open(text)
    assert.equal(other.count,2)
    assert.equal(recentBlocks.has(other.client),false)
  }
  f.perm=undefined
  await f.open()
  assert.equal(f.count,4)
})
test('a read-only view invalidates the cached index and no stale handles are returned',async()=>{
  const f=fixture()
  await f.open()
  f.perm='ro'
  assert.equal(f.active(),false)
  assert.equal(await f.open(),undefined)
  assert.equal(recentBlocks.has(f.client),false)
  f.perm='rw'
  await f.open()
  assert.equal(f.count,2)
  f.client.editorView.state.readOnly=true
  assert.equal(f.active(),false)
})
test('in-flight parses are discarded after page, Space, view, permission, document or IME changes',async()=>{
  for(const change of [
    f=>{f.name='Next'},f=>{f.path='Other.md'},f=>{f.client.space={}},
    f=>{f.client.editorView={}},f=>{f.readOnly=true},f=>{f.perm='ro'},
    f=>{f.client.editorView.state.doc=doc('new')},f=>{f.client.editorView.composing=true},
    f=>f.controller.abort()
  ]){
    const f=fixture()
    f.onParse=()=>change(f)
    assert.equal(await f.open(),undefined)
    assert.equal(recentBlocks.has(f.client),false)
  }
})
test('abort during a potential cache hit discards the result',async()=>{
  const f=fixture()
  await f.open()
  const hit=f.open()
  f.controller.abort()
  assert.equal(await hit,undefined)
  assert.equal(f.count,1)
})

test('long-note indexing uses serialized Markdown once and does not walk CodeMirror for each block',async()=>{
  const f=fixture()
  const unit='## Heading\n\nA paragraph with **bold**.\n\n- item\n\n'
  const text=unit.repeat(2200)
  const children=[]
  for(let i=0;i<text.length;i+=unit.length){
    for(const [type,from,to] of [['ATXHeading2',0,10],['Paragraph',12,38],['BulletList',40,46]]){
      children.push({type,from:i+from,to:i+to})
    }
  }
  f.client.clientSystem.localSyscall=async(name,[s])=>{
    assert.equal(name,'markdown.parseMarkdown')
    assert.equal(s,text)
    return {children}
  }
  let reads=0,serializations=0
  const view=f.client.editorView={state:{doc:{
    toString(){serializations++;return text},
    lineAt(pos){
      reads++
      return {from:pos?text.lastIndexOf('\n',pos-1)+1:0,to:text.indexOf('\n',pos)}
    },
    sliceString(a,b){reads++;return text.slice(a,b)}
  }}}
  const source=blockSource(f.client,view,new AbortController().signal)
  assert.deepEqual(await source.read(view.state.doc),children)
  assert.equal(serializations,1)
  assert.equal(reads,0)
})

test('expanded source boundaries preserve blank lines, tabs, images and unfinished fences',async()=>{
  const {blocks}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
  const text='\n---\na: 1\n---\n\n  # 標題🐾  \n\n\t文字\n ![圖](a.png)<!--psw:64-->\n圖 ![行內](b.png)\n\n尾段'
  const lineAt=pos=>{
    const end=text.indexOf('\n',pos)
    return {from:pos?text.lastIndexOf('\n',pos-1)+1:0,to:end<0?text.length:end}
  }
  const node=(type,s)=>({type,from:text.indexOf(s),to:text.indexOf(s)+s.length})
  const children=[node('FrontMatter','---\na: 1\n---'),node('ATXHeading1','# 標題🐾'),
    {...node('Paragraph','文字\n ![圖](a.png)<!--psw:64-->\n圖 ![行內](b.png)'),children:[
      node('Image','![圖](a.png)'),node('Image','![行內](b.png)')]},node('Paragraph','尾段')]
  const d={...doc(text),lineAt}
  assert.deepEqual(blocks(d,{children}),[node('ATXHeading1','  # 標題🐾  '),node('Paragraph','\t文字'),
    node('Image',' ![圖](a.png)<!--psw:64-->'),node('Paragraph','圖 ![行內](b.png)'),node('Paragraph','尾段')])
  assert.deepEqual(blocks(d,{children:[...children,node('FencedCode','尾段')]}),[])
  assert.deepEqual(blocks(d,{children:[node('Paragraph','圖 !'),node('Image','![行內](b.png)')]}),[])
})

test('multi-block selection and context lookup stay logarithmic near the end of a long note',async()=>{
  const helpers=code+'\nexport {blockAt,blockRange}'
  const {blockAt,blockRange}=await import('data:text/javascript;base64,'+Buffer.from(helpers).toString('base64'))
  let reads=0
  const items=Array.from({length:8192},(_,i)=>({
    get from(){reads++;return i*10+2},
    get to(){reads++;return i*10+8}
  }))
  assert.deepEqual(blockRange(items,{from:81902,to:81918},8191),[8190,8191])
  assert.ok(reads<40)
  for(const pos of [0,1,9,10,11,81919])assert.equal(blockAt(items,pos),-1)
  for(const pos of [2,5,8])assert.equal(blockAt(items,pos),0)
  assert.equal(blockAt([],0),-1)
  assert.equal(blockAt(items,81918),8191)
  for(const [from,to] of [[1,28],[2,29],[3,28],[2,27],[0,10],[2,8],[22,28]]){
    assert.deepEqual(blockRange(items,{from,to},1),[1,1])
  }
  assert.deepEqual(blockRange(items,{from:2,to:28},1),[0,2])
  assert.equal(blockRange(items,{from:2,to:28},8192),undefined)
})
