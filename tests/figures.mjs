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
 await p.evaluate(async({src,samples})=>{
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
  module.readFigures(article,false)
  for(const [lang,text] of [['svg','<svg onload="x()"></svg>'],['svg','<svg><image href="https://example.invalid/"/></svg>'],['svg','<svg><foreignObject/></svg>'],['html-diagram','<iframe></iframe>'],['html-diagram','<style>@import "bad";</style><div>test</div>'],['html-diagram','<div style="background:url(https://example.invalid)">test</div>'],['html-diagram','<div onclick="x()">test</div>'],['html-diagram','<script>x()</script>'],['svg','<svg><style>text{fill:u\\72l(bad)}</style></svg>']]){
   let denied=false
   try{module.figureXML(lang,text,false)}catch{denied=true}
   check(denied,'disallowed content')
  }
 },{src,samples})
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
