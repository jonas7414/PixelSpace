import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
const dir=fs.mkdtempSync(tmpdir()+'/groovy-')
const port=process.env.TEST_PORT||'19896',origin='http://127.0.0.1:'+port
const exe=process.env.SB_BIN||'silverbullet',password=randomUUID()
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
let server
const fence=String.fromCharCode(96).repeat(3)
const raw=['pipeline {','  agent any','  stages {','    stage("Build") {','      steps {','        // def notCode = 9','        def n = 42','        echo "Build $n"','      }','    }','  }','}'].join('\n')
const source=['# Demo','',fence+'groovy',raw,fence,'',fence+'jenkinsfile','echo "test"',fence,'',fence+'gradle','plugins { id "java" }',fence,'',fence+'text','def plain = 91',fence,'','End'].join('\n')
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
 await p.waitForFunction(()=>CSS.highlights.get('ps-groovy-keyword')?.size)
 const tokens=kind=>p.evaluate(k=>[...CSS.highlights.get('ps-groovy-'+k)].map(r=>r.toString()),kind)
 assert.deepEqual(await tokens('keyword'),['def'])
 assert.deepEqual(await tokens('number'),['42'])
 assert.ok((await tokens('call')).includes('pipeline'))
 const replace=n=>p.evaluate(n=>{
   const view=client.editorView,from=view.state.doc.toString().indexOf('def n = ')+8
   view.dispatch({changes:{from,to:from+2,insert:n}})
 },n)
 await replace('43')
 await p.waitForFunction(()=>[...CSS.highlights.get('ps-groovy-number')].some(r=>r.toString()==='43'))
 // Repeated mutations in a long note should leave only current tokens.
 await p.evaluate(()=>{
   const v=client.editorView
   v.dispatch({changes:{from:v.state.doc.length,insert:'\n\nLong paragraph.\n'.repeat(2300)}})
 })
 await replace('44')
 await replace('45')
 await p.waitForFunction(()=>[...(CSS.highlights.get('ps-groovy-number')||[])].some(r=>r.toString()==='45'))
 assert.deepEqual(await tokens('number'),['45'])
 await p.evaluate(length=>client.editorView.dispatch({changes:{
   from:length,to:client.editorView.state.doc.length,insert:''
 }}),source.length)
 await replace('42')
 assert.equal((await p.evaluate(()=>client.editorView.state.doc.toString())).trim(),source)
 await p.locator('.psw-tab-actions button').click()
 await p.getByText('閱讀',{exact:true}).first().click()
 const pre=p.locator('.psw-reading pre[data-lang=groovy]')
 await pre.locator('.gr-call').first().waitFor()
 assert.equal(await pre.locator('code').textContent(),raw)
 // The gutter is populated lazily by its own toolbar, never on reader mount.
 const gutter=pre.locator('.psw-nums')
 const numbers=p.locator('.psw-reading .psw-code:has(+ pre[data-lang=groovy])').getByRole('button',{name:'行號',exact:true})
 assert.equal(await gutter.isHidden(),true)
 assert.equal(await gutter.textContent(),'')
 await numbers.click()
 await gutter.waitFor({state:'visible'})
 assert.equal(await gutter.textContent(),Array.from({length:12},(_,i)=>i+1).join('\n'))
 await numbers.click()
 await gutter.waitFor({state:'hidden'})
 assert.equal(await pre.locator('code').textContent(),raw)
 for(const [kind,value] of Object.entries({keyword:'def',call:'pipeline',string:'"Build $n"',number:'42',comment:'// def notCode = 9'}))
   assert.ok((await pre.locator('.gr-'+kind).allTextContents()).includes(value))
 for(const lang of ['jenkinsfile','gradle'])assert.ok(await p.locator('.psw-reading pre[data-lang='+lang+'] .gr-call').count())
 assert.equal(await p.locator('.psw-reading pre[data-lang=text] [class^=gr-]').count(),0)
 console.log(base,'PASS live update, reading, aliases, text integrity and line numbers')
 await p.close()
}
}finally{server?.kill();await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
