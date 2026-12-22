// Run from the repository root with Playwright and a Chromium browser.
import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
const widgets=fs.readFileSync('Library/Jonas/EditorStudio.md','utf8')
const samples=['svg','html-diagram'].map((lang,i)=>({
 lang,block:widgets.split('local figures={')[1].split('[=[')[i+1].split(']=]')[0]
}))
try{
for(const theme of ['KnowledgeBase','CorgiSpace']){
 const p=await browser.newPage()
 p.setDefaultTimeout(4000)
 const requests=[]
 await p.route('**/*',r=>{requests.push(r.request().resourceType());r.abort()})
 const src=fs.readFileSync('Library/Jonas/'+theme+'/export.js','utf8')
 const printable=await p.evaluate(async({src,samples})=>{
  const module=await import(URL.createObjectURL(new Blob([src+'\nexport {figureXML,figurePNG,snapshot,build}'],{type:'text/javascript'})))
  const check=(ok,label)=>{if(!ok)throw Error(label)}
  const article=document.createElement('article')
  document.body.append(article)
  for(const {lang,block} of samples){
   const pre=document.createElement('pre')
   pre.dataset.lang=lang
   pre.textContent=block
   article.append(pre)
   for(const dark of [true,false]){
    const url=await module.figurePNG(module.figureXML(lang,block,dark))
    check(url.startsWith('data:image/png;base64,')&&url.length>5000,'PNG '+lang)
    const img=new Image();img.src=url;await img.decode()
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
    const pixel=(x,y)=>ctx.getImageData(img.width*x,img.height*y,1,1).data.join(',')
    check(pixel(.2,.18)!==pixel(.005,.005)||pixel(.2,.5)!==pixel(.005,.005),'empty '+lang)
   }
  }
  for(const pdf of [false,true]){
   const {output}=await module.build('<pre data-lang="groovy">def x = 42<br>// example</pre>',null,null,{filename:'Demo',pdf,size:'A4',scale:100})
   const pre=new DOMParser().parseFromString(output,'text/html').querySelector('pre')
   check(pre.textContent==='def x = 42\n// example'&&pre.querySelector('.gr-keyword')?.textContent==='def','Groovy export')
  }
  const html=article.innerHTML
  const snap=JSON.stringify(await module.snapshot(html,null,null,true,'Synthetic',new Map()))
  check(snap.split('data:image/png;').length===3&&!snap.includes('Application')&&!snap.includes('svg+xml'),'frozen')
  const output=await module.build(html,null,null,{filename:'Synthetic',images:true})
  check(JSON.stringify(output).split('data:image/png;').length===3,'export')
  // Bad diagrams must not stop later figures or leak markup into the document.
  const invalid='<pre data-lang="svg">&lt;svg&gt;<br>&lt;script&gt;bad()&lt;/script&gt;&lt;/svg&gt;</pre>'
  const badLayout='<pre data-lang="html-diagram">&lt;iframe&gt;&lt;/iframe&gt;</pre>'
  const brokenMermaid='<pre data-lang="mermaid">broken</pre>'
  const mixed='<p>Before</p>'+article.firstChild.outerHTML+invalid+badLayout+brokenMermaid+article.lastChild.outerHTML+'<p>After</p>'
  let printable
  for(const pdf of [false,true]){
    const pele={render:()=>({svg:'invalid XML'})}
    const result=await module.build(mixed,null,pele,{filename:'Mixed',images:true,pdf,size:'A4',scale:100})
    const doc=new DOMParser().parseFromString(result.output,'text/html')
    if(pdf)printable=result.output
    check(result.missing===3,'count each bad diagram')
    check(doc.body.firstChild.textContent==='Before'&&doc.body.lastChild.textContent==='After','preserve surrounding text')
    check(doc.images.length===2&&[...doc.images].every(img=>img.src.startsWith('data:image/png;')),'keep both good diagrams')
    check(!doc.querySelector('script,iframe,svg'),'fallback is inert')
    const blocks=[...doc.querySelectorAll('pre')].map(x=>x.textContent)
    check(blocks.length===3&&blocks[0]==='<svg>\n<script>bad()</script></svg>'&&blocks[1]==='<iframe></iframe>'&&blocks[2]==='broken','preserve sources in order')
  }
  let rejected=false
  try{await module.snapshot(invalid,null,null,true,'Synthetic',new Map())}catch(e){rejected=e.message==='diagram'}
  check(rejected,'public share must never fall back to raw diagram source')
  const client={currentName:()=>'Mixed',editorView:{state:{doc:'Synthetic'}}}
  const pele={render:()=>({svg:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle r="5"/></svg>'})}
  module.openExport(client,'Mixed','Synthetic',invalid+'<pre data-lang="mermaid">valid</pre><p>After</p>',pele)
  module.readFigures(article,false)
  for(const [lang,text] of [['svg','<svg onload="x()"></svg>'],['svg','<svg><image href="https://example.invalid/"/></svg>'],['svg','<svg><foreignObject/></svg>'],['html-diagram','<iframe></iframe>'],['html-diagram','<style>@import "bad";</style><div>test</div>'],['html-diagram','<div style="background:url(https://example.invalid)">test</div>'],['html-diagram','<div onclick="x()">test</div>'],['html-diagram','<script>x()</script>'],['svg','<svg><style>text{fill:u\\72l(bad)}</style></svg>']]){
   let denied=false
   try{module.figureXML(lang,text,false)}catch{denied=true}
   check(denied,'disallowed content')
  }
  return printable
 },{src,samples})
 const dialog=p.locator('dialog.ps-export')
 await dialog.locator('select[name=format]').selectOption('HTML')
 await dialog.locator('[type=submit]').click()
 await dialog.getByText('仍要匯出',{exact:true}).waitFor()
 assert.match(await dialog.locator('[role=status]').innerText(),/^1 /)
 const saved=p.waitForEvent('download')
 await dialog.getByText('仍要匯出',{exact:true}).click()
 const html=fs.readFileSync(await (await saved).path(),'utf8')
 assert.match(html,/&lt;script&gt;bad/)
 assert.match(html,/data:image\/svg\+xml/)
 assert.match(html,/<p>After<\/p>/)
 const print=await browser.newPage()
 await print.route('**/*',r=>{requests.push(r.request().resourceType());r.abort()})
 await print.setContent(printable)
 await print.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())))
 const pdf=await print.pdf({preferCSSPageSize:true})
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
 await print.close()
 console.log(theme,'mixed diagram fallback, HTML download, Chromium PDF, strict sharing PASS')
 for(const f of await p.locator('.jes-figure').all()){
  await f.locator('img').click()
  await p.getByText('+',{exact:true}).click()
  await p.getByText('125%').waitFor()
  await p.getByText('全螢幕').click()
  await p.waitForFunction(()=>document.fullscreenElement||document.querySelector('.jes-figure-overlay')?.shadowRoot.querySelector('dialog.full'),null,{timeout:4000})
  await p.evaluate(async()=>{if(document.fullscreenElement)await document.exitFullscreen()})
  await p.getByText('關閉').click()
  for(const type of ['SVG','PNG']){
   await f.locator('summary').click()
   const download=p.waitForEvent('download')
   await f.getByText('下載 '+type).click()
   assert.equal((await download).suggestedFilename(),'diagram.'+type.toLowerCase())
  }
 }
 assert.equal(requests.length,0)
 console.log(theme,'guide, dark/light pixels, static export, frozen share, zoom, downloads, blocked content PASS')
 await p.close()
}
}finally{await browser.close()}
