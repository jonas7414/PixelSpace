import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
const pdf='QA/Guide.pdf',photo='QA/Scan.png',text='QA/Article.txt'
const excerpt='Keep the blue section'
export function addDocuments(write,pack,fence,root){
  fs.mkdirSync(path.join(root,'QA'),{recursive:true})
  write(pdf,'%PDF-1.4\nsynthetic '+pack+'\n%%EOF\n')
  write(photo,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
  write(text,'First\r\nSecond\rThird\n')
  write('QA/Unsafe.txt','do not send\nsecret: fixture only\n')
  write('QA/Passwords.txt','fixture only')
}
export async function checkDocuments(p,open,pack,root){
  const scope=pack==='KnowledgeBase'?'/jonas-notes/':'/clay-notes/'
  const disk=name=>fs.readFileSync(path.join(root,name))
  const before=[pdf,photo,text].map(disk)
  const entry=(path,pages)=>({path,sha256:createHash('sha256').update(disk(path)).digest('hex'),pages})
  const index={format:'ocr/1',scope,files:[
    entry(pdf,[{page:1,text:'Unselected paragraph.'},{page:7,text:'Margin. '+excerpt+' only.'}]),
    entry(photo,[{page:1,text:'Image text'}])
  ]}
  await p.evaluate(()=>{
    if(!window.testCodexBridge)throw Error('missing mock')
    window.beforeDocReply=window.codexReply
    window.docCalls=[]
    window.codexReply=({input})=>{
      const data=JSON.parse(input)
      window.docCalls.push(input)
      const source=data.sources[0]
      const answer='<img src=x onerror=alert(1)>'
      const citation={id:source.id,page:source.page,quote:source.text}
      if(data.question==='bad')citation.page++
      return {response:JSON.stringify({answer,citations:[citation]})}
    }
  })
  const size=p.viewportSize()
  await p.setViewportSize({width:360,height:790})
  const dialog=p.locator('#jsd-documents-ai[open]')
  const calls=()=>p.evaluate(()=>window.docCalls)
  const act=action=>dialog.locator('[data-action='+action+']').click()
  const files=dialog.locator('[name=path]'),source=dialog.locator('[name=source]'),question=dialog.locator('[name=question]')
  const select=async (name,body)=>{
    await files.selectOption(name)
    await p.waitForFunction(t=>document.querySelector('#jsd-documents-ai [name=source]')?.value===t,body)
  }
  const add=async(from,to)=>{
    await source.evaluate((el,[a,b])=>el.setSelectionRange(a,b),[from,to])
    await act('add')
  }
  await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: AI documents']))
  await files.locator('option[value="'+pdf+'"]').waitFor({state:'attached'})
  assert(!/Passwords/.test(await files.textContent()))
  await files.selectOption('QA/Unsafe.txt')
  await dialog.getByText(/無法核對來源|Source unavailable/).waitFor()
  assert.equal(await source.inputValue(),'')
  await act('reload')
  await select(text,'First\nSecond\nThird\n')
  await add(6,12)
  await question.fill('what?')
  await act('preview')
  const preview=dialog.locator('[data-preview] pre')
  assert.deepEqual(JSON.parse(await preview.innerText()).sources,[{id:1,page:1,text:'Second'}])
  await act('cancel')
  assert.deepEqual(await calls(),[])
  await dialog.locator('.jwa-controls input[type=file]').setInputFiles({
    name:'ocr.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(index))
  })
  await dialog.locator('.jwa-controls').getByText(/清除索引|Clear index/).waitFor()
  await select(photo,'Image text')
  await select(pdf,'Unselected paragraph.')
  await dialog.locator('[name=page]').selectOption('7')
  await add(8,8+excerpt.length)
  await question.fill('blue?')
  await act('preview')
  const input=await preview.innerText()
  assert.deepEqual(JSON.parse(input),{question:'blue?',sources:[{id:1,page:7,text:excerpt}]})
  assert.deepEqual(await calls(),[])
  await act('send')
  const answer=dialog.locator('.jsd-answer')
  await answer.locator('blockquote').waitFor()
  assert.equal(await answer.locator('img').count(),0)
  assert.match(await answer.textContent(),/<img.*QA\/Guide\.pdf.*7[\s\S]*blue/)
  assert.deepEqual(await calls(),[input])
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await question.fill('bad')
  await act('preview')
  await act('send')
  await dialog.getByText(/引用不符|Invalid response/).waitFor()
  assert.equal(await answer.textContent(),'')
  await act('preview')
  await preview.waitFor()
  await dialog.locator('.jwa-controls').getByText(/清除索引|Clear index/).click()
  assert.equal(await preview.count(),0)
  assert.equal(await source.inputValue(),'')
  assert.equal((await calls()).length,2)
  await act('close')
  await p.evaluate(()=>{window.codexReply=window.beforeDocReply;delete window.beforeDocReply;delete window.docCalls})
  await p.setViewportSize(size)
  assert.deepEqual([pdf,photo,text].map(disk),before)
  console.log(pack,'AI document OCR, TXT, scope, cancellation, sensitive data, exact quotes, mobile and unchanged files PASS')
}
