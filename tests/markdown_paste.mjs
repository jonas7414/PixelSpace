import assert from 'node:assert/strict'

// Run against a disposable local note. Clipboard writes are synthetic fixtures.
export async function checkMarkdownPaste(page,call,pack,fixture) {
  const {origin,hostname}=new URL(page.url())
  assert.equal(hostname,'127.0.0.1')
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin})
  await page.bringToFront()
  async function paste(text,html,key='Control+v'){
    await page.evaluate(async({text,html})=>{
      const v=client.editorView
      v.focus()
      v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'old'},selection:{anchor:0,head:3}})
      const data={'text/plain':new Blob([text],{type:'text/plain'})}
      if (html!==null) {
        const source=html??text.split('\n').map(l=>'<p>'+l.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</p>').join('')
        data['text/html']=new Blob([source],{type:'text/html'})
      }
      await navigator.clipboard.write([new ClipboardItem(data)])
    },{text,html})
    await page.keyboard.press(key)
    await page.waitForFunction(()=>client.editorView.state.doc.length>0&&client.editorView.state.sliceDoc()!=='old')
    return page.evaluate(()=>client.editorView.state.sliceDoc())
  }
  const source=fixture??'# README\n\n## Setup\n\n| A | B |\n|---|---|\n| x | y |\n\n~~~text\nexample\n~~~'
  assert.equal(await paste(source),source)
  await call(page,'lua.evalExpression',(pack==='KnowledgeBase'?'jonasKB':'corgiSpace')+'.readMode()')
  const dialog=page.locator('dialog.psw-reading')
  await dialog.waitFor()
  const counts=await dialog.evaluate(el=>['h1,h2,h3,h4,h5,h6','table','.psx-mermaid svg','.pele-error'].map(q=>el.querySelectorAll(q).length))
  console.log(pack,'headings, tables, diagrams, errors',counts)
  if (fixture) assert.deepEqual(counts,[43,10,6,0])
  else assert.deepEqual(counts,[2,1,0,0])
  await dialog.evaluate(el=>el.close())
  for(const text of ['# Title\n\nBody','| A | B |\n|---|---|\n| a | b |','~~~js\nlet a=1\n~~~']) assert.equal(await paste(text),text)
  assert.equal(await paste('test link','<p><strong>test</strong> <a href="https://example.org/">link</a></p>'),'**test** [link](https://example.org/)')
  assert.equal(await paste('plain text',null),'plain text')
  assert.equal(await paste('Original','<b>Original</b>','Control+Shift+v'),'Original')
  console.log(pack,'Markdown and rich text PASS')
}
