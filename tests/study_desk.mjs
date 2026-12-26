import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
function pdf(){
  let text='%PDF-1.4\n',xref='0000000000 65535 f \n'
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources <<>> >>']
  for(const [i,content] of objects.entries()){
    xref+=String(text.length).padStart(10,'0')+' 00000 n \n'
    text+=(i+1)+' 0 obj\n'+content+'\nendobj\n'
  }
  return text+'xref\n0 4\n'+xref+'trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n'+text.length+'\n%%EOF\n'
}
export function addHubFixtures(write,pack,fence,root){
  const app=pack==='KnowledgeBase'?'jonasKB':'corgiSpace'
  write('Library/Probe.md',fence+'space-lua\ncommand.define{name="Probe: Reading",run=function() '+app+'.readMode() end}\n'+fence+'\n')
  write('Code.md',fence+'json\n{"x":9007199254740993}\n'+fence+'\n')
  write('Sheet.pdf',pdf())
  fs.mkdirSync(path.join(root,'Staging'))
  write('Staging/First.md','範例 '+pack+' Needle\n')
  write('Staging/Second.md','另一篇 Needle\n')
  write('Unsafe.md','apiKey = "EXAMPLE_ONLY"\nNeedle')
  write('Sensitive.md','space-lua\nNeedle')
  write('Ref.md','See [[Staging/First]]\n')
}
export async function checkHub(p,open,pack){
  const command=name=>p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',[name]),name)
  const desk=p.locator('#jsd-reference'),tools=p.locator('#jsd-tools')
  const click=(root,text)=>root.getByText(text,{exact:true}).click()
  await command('Workspace: Reference pane')
  const width=await desk.evaluate(el=>el.getBoundingClientRect().width)
  await desk.locator('input[type=range]').fill('30')
  assert(await desk.evaluate(el=>el.getBoundingClientRect().width)<width)
  await click(desk,'Staging/First.md')
  await desk.locator('pre').waitFor()
  assert.match(await desk.locator('pre').innerText(),new RegExp(pack))
  await p.locator('.cm-content[contenteditable=true]').first().focus()
  await p.keyboard.insertText('editable')
  await p.waitForFunction(()=>client.editorView.state.doc.toString().includes('editable'))
  await desk.getByPlaceholder('在此文件搜尋').fill('Needle')
  await click(desk,'下一筆')
  assert.equal(await desk.locator('mark').textContent(),'Needle')
  await click(desk,'切換文件')
  await click(desk,'Sheet.pdf')
  await desk.locator('object').waitFor({state:'attached'})
  assert.match(await desk.locator('object').getAttribute('data'),/^blob:.*#page=1$/)
  await desk.getByPlaceholder('頁面註記').fill('Sample note')
  await click(desk,'引用至游標')
  await p.waitForFunction(()=>client.editorView.state.doc.toString().includes('[[Sheet.pdf]]'))
  await click(desk,'關閉')
  await p.evaluate(()=>client.clientSystem.localSyscall('editor.save',[]))
  console.log(pack,'reference, edit, PDF citation PASS')
  await command('Workspace: Research notes')
  for(const name of ['Staging/First.md','Staging/Second.md','Unsafe.md','Sensitive.md'])await tools.getByLabel(name,{exact:true}).check()
  await tools.getByPlaceholder('問題或關鍵字').fill('Needle')
  await click(tools,'找出引用片段')
  const prompt=await tools.locator('pre').innerText()
  assert(prompt.includes('Staging/First')&&prompt.includes('Staging/Second')&&!prompt.includes('EXAMPLE_ONLY')&&!prompt.includes('space-lua'))
  await p.evaluate(()=>{
    const sys=client.clientSystem,original=sys.localSyscall.bind(sys)
    sys.localSyscall=(k,args)=>{
      if(k==='system.invokeFunction'&&args[0]==='silverbullet-ai.chat'){
        window.probeSafe=args[1].useTools===false
        return Promise.resolve({response:'See [1] [99] <img src=x>'})
      }
      return original(k,args)
    }
  })
  await click(tools,'確認送至 AI')
  await tools.locator('.jsd-answer mark').waitFor()
  assert(await p.evaluate(()=>window.probeSafe))
  assert.equal(await tools.locator('.jsd-answer img').count(),0)
  await tools.locator('.jsd-answer button').click()
  await p.waitForFunction(()=>client.currentName()==='Staging/First')
  console.log(pack,'research, withheld sources and citation jump PASS')
  await open('Code')
  await command('Probe: Reading')
  const reader=p.locator('.psw-reading[open]')
  await click(reader,'放大')
  const code=p.locator('dialog.jsd')
  await click(code,'格式化 / 原文')
  assert((await code.locator('pre').textContent()).includes('\n  "x": 9007199254740993'))
  await click(code,'關閉')
  await click(reader,'返回編輯')
  console.log(pack,'code view PASS')
  await command('Workspace: Archive folder')
  await tools.getByPlaceholder('來源資料夾').fill('Staging')
  await tools.getByPlaceholder('目標資料夾').fill('Archived')
  await click(tools,'預覽搬移')
  await tools.locator('.jsd-list p').first().waitFor()
  assert.equal(await tools.locator('.jsd-list p').count(),2)
  await click(tools,'確認整批搬移')
  await tools.waitFor({state:'hidden'})
  await p.waitForFunction(()=>document.body.innerText.includes('Rename prefix'))
  await p.locator('.sb-prompt-buttons button').filter({hasText:'Ok'}).click()
  await p.waitForFunction(async()=>{
    const files=(await client.clientSystem.localSyscall('space.listFiles',[])).map(f=>f.name)
    return files.includes('Archived/First.md')&&files.includes('Archived/Second.md')&&!files.some(f=>f.startsWith('Staging/'))
  })
  await p.waitForFunction(async()=>!(await client.space.readPage('Ref')).text.includes('Staging/First'))
  console.log(pack,'native folder archive and backlink rewrite PASS')
}
