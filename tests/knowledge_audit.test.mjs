import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../Library/Jonas/knowledge-audit.js',import.meta.url))
const {originInventory,verifyMeta,eligible,folderPrefix,analyze,collectAudit}=await import('data:text/javascript;base64,'+src.toString('base64'))
const md=(path,text,children=[])=>({path,text,tree:{type:'Document',from:0,to:text.length,children}})
const node=(type,from,to,children=[])=>({type,from,to,children})
test('protect reserved, escaped and hidden paths and ensure exact folder boundaries',()=>{
  for(const path of ['','.tmp/Read.md','Library/N.md','foo/config.md','@eaDir/X.md','../X.md','/X.md','A//B.md','A\\B.md','A/%2e.md','A.pdf.md','Folder/A.v1.md','A/.x','https://x','PS-Recycle/A.md','WorkspaceTransfers/1.json','Databases/X.md','index.md','_plug/x'])
    assert.equal(eligible(path),false,path)
  assert.equal(folderPrefix('A'),'A/')
  assert.equal(folderPrefix('A/'),'A/')
  assert.equal(folderPrefix(''),'')
  assert.throws(()=>folderPrefix('Library/'))
})
test('finds six categories without interpreting code or linked text as unlinked mentions',()=>{
  const body='中文名 原文 [[Known]] [[Lost]] ![file](ok.png) code Known'
  const mark=(type,token,sub,target)=>{
    const from=body.indexOf(token),pos=body.indexOf(target,from)
    return node(type,from,from+token.length,[node(sub,pos,pos+target.length)])
  }
  const pages=[
    md('A/Source.md',body,[
      mark('WikiLink','[[Known]]','WikiLinkPage','Known'),mark('WikiLink','[[Lost]]','WikiLinkPage','Lost'),
      mark('Image','![file](ok.png)','URL','ok.png'),node('InlineCode',body.indexOf('code'),body.length)]),
    md('A/Known.md','known body'),md('A/中文名.md','candidate'),md('A/Blank.md','  \n'),
    md('A/Copy.md','candidate'),md('A/Alone.md','unrelated words')
  ]
  const result=analyze(pages,[...pages.map(r=>r.path),'A/ok.png','A/unused.pdf'],['A/ok.png','A/unused.pdf'])
  assert.deepEqual(result.empty.map(r=>r.path),['A/Blank.md'])
  assert.equal(result.duplicate.length,1)
  assert.equal(result.broken.length,1)
  assert.equal(result.broken[0].other,'Lost')
  assert.equal(result.mention.length,1)
  assert.equal(result.mention[0].pos,0)
  assert.equal(result.mention[0].other,'A/中文名.md')
  assert.deepEqual(result.attachment.map(r=>r.path),['A/unused.pdf'])
  assert(result.isolated.some(r=>r.path==='A/Alone.md'))
  assert(!result.isolated.some(r=>r.path==='A/Known.md'))
})
test('ambiguous basenames, word boundaries and code are excluded',()=>{
  const pages=[md('A/Box.md','Shape'),md('B/Box.md','Another'),md('A/Pen.md','Color'),
    md('A/Body.md','Box Pencil Pen',[node('FencedCode',11,14)])]
  const result=analyze(pages,pages.map(r=>r.path),[])
  assert.equal(result.mention.length,0)
  assert.deepEqual(result.broken,[])
})
function fixture(){
  const names=['A/Ok.md','A/Denied.md','A/Big.md','A/Hidden.md','AB/Elsewhere.md','Library/Config.md']
  const files=names.map(name=>({name,perm:'ro',size:name.includes('Big')?300000:5,lastModified:1}))
  const reads=[]
  const client={space:{readPage:async name=>{
    reads.push(name)
    if(name==='A/Denied')throw Error('Access')
    return {text:'hello',meta:{name,perm:'ro'}}
  }},clientSystem:{localSyscall:async name=>{
    if(name==='space.listFiles')return files
    assert.equal(name,'markdown.parseMarkdown')
    return node('Document',0,5)
  }},ui:{viewState:{allPages:names.map(path=>({name:path.slice(0,-3),pageDecoration:{hide:path.includes('Hidden')}}))}},
  fullIndexCompleted:true,pageListSource:'index',getIndexRef:()=>({path:'index.md'})}
  client.listOrigin=async()=>files
  return {client,reads,files}
}
test('coverage counts unreadable and oversize pages; no out-of-scope reads',async()=>{
  const {client,reads}=fixture()
  const result=await collectAudit(client,'A',()=>true,client.listOrigin)
  assert.equal(result.total,3)
  assert.equal(result.checked,1)
  assert.equal(result.partial,true)
  assert.deepEqual(reads.sort(),['A/Denied','A/Ok'])
})
test('scope and visibility are rechecked after async work',async()=>{
  const {client}=fixture()
  const read=client.space.readPage
  client.space.readPage=async name=>{
    const result=await read(name)
    client.ui.viewState.allPages[0].pageDecoration.hide=true
    return result
  }
  await assert.rejects(collectAudit(client,'A',()=>true,client.listOrigin))
  const other=fixture()
  other.client.space.readPage=async()=>{other.client.space={};throw Error('switched')}
  await assert.rejects(collectAudit(other.client,'A',()=>true,other.client.listOrigin))
})
test('bounded audit never reads attachments or beyond its 200-page cap',async()=>{
  const {client,reads,files}=fixture()
  files.length=0
  for(let i=0;i<203;i++)files.push({name:'A/N'+i+'.md',perm:'ro',size:5,lastModified:1})
  for(let i=0;i<501;i++)files.push({name:'A/M'+i+'.png',perm:'ro',size:200})
  const result=await collectAudit(client,'A/',()=>true,client.listOrigin)
  assert.equal(result.total,203)
  assert.equal(result.checked,200)
  assert.equal(reads.length,200)
  assert.equal(result.attachmentCount,500)
  assert.equal(result.groups.attachment.length,250)
  assert(result.partial)
})
test('a stale file listing or an index still loading cannot clear a report',async()=>{
  const {client,files}=fixture()
  const call=client.clientSystem.localSyscall
  let counter=0
  client.clientSystem.localSyscall=async key=>{
    if(key==='space.listFiles'&&++counter===2)return files.map(f=>({...f,perm:'rw'}))
    return call(key)
  }
  await assert.rejects(collectAudit(client,'A',()=>true,client.listOrigin))
  client.fullIndexCompleted=false
  await assert.rejects(collectAudit(client,'A',()=>true,client.listOrigin))
})
test('origin listing removes stale local names and rejects mid-scan revocation',async()=>{
  const {client,reads,files}=fixture()
  const remote=async()=>files.filter(f=>f.name!=='A/Ok.md')
  const result=await collectAudit(client,'A',()=>true,remote)
  assert.equal(result.checked,0)
  assert(!reads.includes('A/Ok'))
  let count=0
  await assert.rejects(collectAudit(client,'A',()=>true,async()=>++count===1?files:remote()))
})
test('network inventory and file metadata require same Space and exact permission, size, mtime and revision',async()=>{
  const files=[{name:'A.md',size:5,lastModified:1234,perm:'ro'}]
  const listing=root=>Response.json(files,{headers:{'X-Space-Path':root}})
  await assert.rejects(originInventory(listing('/other'),'/data'))
  await assert.rejects(originInventory(new Response(null,{status:403}),'/data'))
  assert.deepEqual(await originInventory(listing('/data'),'/data'),files)
  const v='3'.repeat(64)
  const headers={'X-Permission':'ro','X-Content-Length':'5','X-Last-Modified':'1234',ETag:'"sha256:'+v+'"'}
  const meta=(override={},status=200)=>new Response(null,{headers:{...headers,...override},status})
  assert.doesNotThrow(()=>verifyMeta(meta(),files[0],v))
  for(const patch of [{'X-Permission':'rw'},{'X-Permission':''},{'X-Content-Length':'7'},{'X-Last-Modified':'1235'},{ETag:'"sha256:'+'4'.repeat(64)+'"'}])
    assert.throws(()=>verifyMeta(meta(patch),files[0],v))
  for(const status of [403,404])assert.throws(()=>verifyMeta(meta({},status),files[0],v))
})
test('CRLF and bare CR match the Markdown editor while versioning the original bytes',async()=>{
  for(const eol of ['\r\n','\r']){
    const original='開頭'+eol+'專用詞'+eol+'[[Lost]]'
    const expected='開頭\n專用詞\n[[Lost]]'
    const files=['Source','專用詞'].map(name=>({name:name+'.md',size:64,lastModified:1,perm:'ro'}))
    const parsed=[]
    const client={
      fullIndexCompleted:true,pageListSource:'index',ui:{viewState:{allPages:[]}},getIndexRef:()=>({path:'index.md'}),
      space:{readPage:async name=>({text:name==='Source'?original:'文字',meta:{name,perm:'ro'}})},
      clientSystem:{localSyscall:async(key,args)=>{
        if(key==='space.listFiles')return files
        const [text]=args
        parsed.push(text)
        const at=text.indexOf('[[')
        return node('Document',0,text.length,at<0?[]:[node('WikiLink',at,at+8,[node('WikiLinkPage',at+2,at+6)])])
      }}
    }
    const result=await collectAudit(client,'',()=>true,async()=>files)
    assert(parsed.includes(expected))
    assert.equal(result.groups.mention[0].pos,expected.indexOf('專用詞'))
    assert.equal(result.groups.broken[0].pos,expected.indexOf('[['))
    assert.equal(result.versions.get('Source.md'),Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(original))).toString('hex'))
  }
})
