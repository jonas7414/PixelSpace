import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const src=fs.readFileSync(new URL('../Library/Jonas/KnowledgeBase/image-tools.js',import.meta.url),'utf8')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
try{
  const page=await browser.newPage()
  const target='https://image.invalid/test.png'
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  let hits=0
  await page.route('https://notes.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}))
  await page.route('https://image.invalid/**',async r=>{
    hits++
    const headers=await r.request().allHeaders()
    assert.ok(!headers.cookie&&!headers.authorization&&!headers.referer)
    const path=new URL(r.request().url()).pathname
    await r.fulfill({headers:path==='/blocked'?{'Access-Control-Allow-Origin':'https://other.invalid'}:{'Access-Control-Allow-Origin':'*'},contentType:path==='/text'?'text/html':'image/png',body:bytes})
  })
  await page.goto('https://notes.invalid/')
  await page.evaluate(async src=>{
    const mod=await import(URL.createObjectURL(new Blob([src],{type:'text/javascript'})))
    window.webImage=mod.webImage
    window.confirm=()=>true
  },src)
  const read=(url,n=2000)=>page.evaluate(async({url,n})=>{
    try{return (await window.webImage(url,n,new AbortController().signal,true)).size}
    catch{return -1}
  },{url,n})
  assert.equal(await read(target),bytes.length)
  assert.equal(await read('https://image.invalid/blocked'),-1)
  assert.equal(await read('https://image.invalid/text'),-1)
  assert.equal(await read(target,3),-1)
  assert.equal(await read('http://image.invalid/'),-1)
  assert.equal(hits,4)
  console.log('Chromium CORS, type, limit, HTTP rejection and header checks PASS')
}finally{await browser.close()}
