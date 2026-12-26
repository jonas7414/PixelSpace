import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
const dir=fs.mkdtempSync(tmpdir()+'/toggle-')
const port=process.env.TEST_PORT||'19897',origin='http://127.0.0.1:'+port
const exe=process.env.SB_BIN||'silverbullet',password=randomUUID()
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
let server
const fence=String.fromCharCode(96).repeat(3)
const source='Start\n\n'
try{
execFileSync(exe,['setup',dir,'--admin','lab:'+password,'--space','lab','--at','/a/'],{stdio:'ignore'})
const spaces=JSON.parse(fs.readFileSync(dir+'/spaces.json'))
const first=Object.values(spaces)[0],key=randomUUID()
spaces[key]={...first,folder:'spaces/'+key,name:'second',binding:{prefix:'/b'}}
fs.writeFileSync(dir+'/spaces.json',JSON.stringify(spaces))
for(const s of Object.values(spaces)){
 const theme=s===first?'KnowledgeBase':'CorgiSpace',root=dir+'/'+s.folder+'/'
 fs.mkdirSync(root+'Library/Jonas',{recursive:true})
 fs.cpSync('Library/Jonas/'+theme,root+'Library/Jonas/'+theme,{recursive:true})
 fs.copyFileSync('Library/Jonas/save-status.js',root+'Library/Jonas/save-status.js')
 fs.writeFileSync(root+'Other.md',source)
 fs.writeFileSync(root+'index.md','Synthetic only')
 fs.writeFileSync(root+'Library/Config.md',fence+'space-lua\n-- boot: true\nconfig.set("theme","Library/Jonas/'+theme+'/Light")\n'+fence)
}
server=spawn(exe,['-L','127.0.0.1','-p',port,dir],{env:{...process.env,SB_UPDATE_CHECK:'0'},stdio:'ignore'})
for(let i=0;i<80;i++){try{await fetch(origin);break}catch{await new Promise(r=>setTimeout(r,100))}}
for(const base of ['/a/','/b/']){
 const p=await browser.newPage({viewport:{width:1350,height:900}})
 p.setDefaultTimeout(10000)
 await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
 assert((await p.request.post(origin+'/.dashboard/api/login',{data:{username:'lab',password}})).ok())
 await p.goto(origin+base)
 await p.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted&&client.clientSystem.scriptsLoaded)
 await p.evaluate(()=>client.clientSystem.localSyscall('editor.open',['Other']))
 await p.locator('.psw-tab-actions button').waitFor()
 const read=()=>p.evaluate(()=>client.editorView.state.doc.toString())
 await p.evaluate(()=>{const v=client.editorView;v.dispatch({selection:{anchor:v.state.doc.length}});v.focus()})
 await p.keyboard.type('/toggle',{delay:80})
 await p.locator('.cm-tooltip-autocomplete').getByText('摺疊區塊',{exact:true}).first().click()
 await p.waitForFunction(()=>client.editorView.state.doc.toString().includes('▸ '))
 const selected=await p.evaluate(()=>{const v=client.editorView,r=v.state.selection.main;return v.state.sliceDoc(r.from,r.to)})
 assert.equal(selected,'標題')
 await p.keyboard.insertText('部署計畫')
 await p.keyboard.press('Enter')
 await p.keyboard.insertText('第一步')
 const expected=source+'- ▸ 部署計畫\n  - 第一步'
 assert.equal(await read(),expected)
 const btn=p.locator('button.ps-toggle-arrow')
 await btn.click()
 await p.locator('.ps-toggle-line .cm-foldPlaceholder').waitFor()
 assert.equal(await read(),expected)
 await p.keyboard.press('Control+Enter')
 await p.locator('.cm-foldPlaceholder').waitFor({state:'detached'})
 await p.keyboard.press('Enter')
 await p.keyboard.insertText('確認')
 assert.equal(await read(),expected.replace('第一步','確認第一步'))
 await btn.click()
 await p.locator('.cm-foldPlaceholder').waitFor()
 await btn.click()
 await p.locator('.cm-foldPlaceholder').waitFor({state:'detached'})
 await p.locator('.psw-tab-actions button').click()
 await p.getByText('閱讀',{exact:true}).first().click()
 const summary=p.locator('.psw-reading article summary')
 assert.equal(await summary.textContent(),'部署計畫')
 await summary.click()
 assert.equal(await summary.evaluate(el=>el.parentElement.open),false)
 await summary.click()
 assert.equal(await summary.evaluate(el=>el.parentElement.open),true)
 console.log(base,'toggle slash, title, Enter, click, keyboard, reading PASS')
 await p.locator('dialog.psw-reading').evaluate(el=>el.close())
 await p.evaluate(()=>{const v=client.editorView;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'- ▸ Empty'}})})
 await p.locator('button.ps-toggle-arrow[aria-expanded=false]').click()
 assert.equal(await read(),'- ▸ Empty\n  - ')
 await p.keyboard.insertText('Body')
 await p.evaluate(()=>{const v=client.editorView;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'- Plain\n  - Child'}})})
 await btn.waitFor({state:'detached'})
 console.log(base,'empty toggle and plain list PASS')
 await p.close()
}
}finally{server?.kill();await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
