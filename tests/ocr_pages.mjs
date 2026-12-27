// With the dependencies in docs/AutoOCR.md. Only generated local data.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {deflateSync} from 'node:zlib'
const {PNG}=createRequire(import.meta.url)('pngjs')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ocr-pages-'))
fs.chmodSync(temp,0o700)
const root=path.join(temp,'export'),out=path.join(temp,'index.json')
fs.mkdirSync(root)
const width=980,height=360,source=Buffer.alloc(width*height,255)
function rectangle(x,y,w,h){
  for(let i=y;i<y+h;i++)source.fill(0,i*width+x,i*width+x+w)
}
// Original test glyphs. Avoid relying on system fonts in a headless environment.
const glyphs={H:[17,17,17,31,17,17,17],E:[31,16,16,30,16,16,31],L:[16,16,16,16,16,16,31],
  O:[14,17,17,17,17,17,14],T:[31,4,4,4,4,4,4],S:[15,16,16,14,1,1,30],N:[17,25,25,21,19,19,17]}
let x=140
for(const c of 'HELLO TEST'){
  if(c==='O'){
    for(let y=-36;y<=36;y++)for(let dx=-29;dx<=29;dx++){
      if((dx/29)**2+(y/36)**2<=1&&(dx/19)**2+(y/26)**2>=1)rectangle(x+25+dx,105+y,1,1)
    }
  }else glyphs[c]?.forEach((row,y)=>{for(let i=0;i<5;i++)if(row&(16>>i))rectangle(x+i*10,70+y*10,10,10)})
  x+=70
}
function stroke(x,y,u,v){
  for(let i=0;i<=100;i++)rectangle(Math.round(x+(u-x)*i/100),Math.round(y+(v-y)*i/100),6,6)
}
for(const left of [140,365,590]){
  rectangle(left,227,76,7);rectangle(left,268,76,7)
  rectangle(left,227,7,58);rectangle(left+69,227,7,58)
  rectangle(left+35,205,7,98)
  stroke(left+143,205,left+149,217)
  rectangle(left+103,222,88,7)
  stroke(left+121,230,left+138,260)
  stroke(left+138,260,left+161,281)
  stroke(left+161,281,left+189,295)
  stroke(left+169,230,left+153,260)
  stroke(left+153,260,left+130,281)
  stroke(left+130,281,left+102,295)
}
const pixels=Buffer.alloc(width*height*4,255)
source.forEach((v,i)=>pixels.fill(v,i*4,i*4+3))
const image=PNG.sync.write({width,height,data:pixels})

function pdf(scans){
  const stream=(extra,bytes)=>'<< '+extra+' /Length '+bytes.length+' >>\nstream\n'+bytes+'\nendstream'
  const raster=deflateSync(source).toString('latin1')
  const items=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+scans.length+' /Kids ['+scans.map((_,i)=>(5+2*i)+' 0 R').join(' ')+'] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode',raster)]
  for(const [i,scan] of scans.entries()){
    items.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 490 180] /Resources << /Font << /F1 3 0 R >> /XObject << /I 4 0 R >> >> /Contents '+(6+2*i)+' 0 R >>')
    items.push(stream('',scan?'q 490 0 0 180 0 0 cm /I Do Q':'BT /F1 24 Tf 35 55 Td (Hello text page '+(i+1)+') Tj ET'))
  }
  let s='%PDF-1.4\n',xref='0000000000 65535 f \n'
  for(const [i,item] of items.entries()){
    xref+=String(s.length).padStart(10,'0')+' 00000 n \n'
    s+=(i+1)+' 0 obj\n'+item+'\nendobj\n'
  }
  return Buffer.from(s+'xref\n0 '+(items.length+1)+'\n'+xref+'trailer\n<< /Size '+(items.length+1)+' /Root 1 0 R >>\nstartxref\n'+s.length+'\n%%EOF\n','latin1')
}
function run(...args){
  return spawnSync(process.execPath,['scripts/attachment-index.mjs',...args],{encoding:'utf8',timeout:180000})
}
function check(mode){
  const result=run(mode,'/local/',root,out)
  assert.equal(result.status,0,result.stderr)
  console.log(result.stdout.trim())
  return JSON.parse(fs.readFileSync(out)).files
}
try{
  const input={'plain.pdf':pdf([false]),'image.png':image,'scanned.pdf':pdf([true]),'mixed.pdf':pdf([false,true,false])}
  for(const [name,bytes] of Object.entries(input))fs.writeFileSync(path.join(root,name),bytes)
  const before=check('--update')
  assert.equal(before.length,4)
  const entries=Object.fromEntries(before.map(item=>[item.path,item]))
  for(const [key,item] of Object.entries(entries)){
    console.log(key,item.text.trim())
    assert.deepEqual(fs.readFileSync(path.join(root,key)),input[key])
  }
  assert.equal(entries['plain.pdf'].text,'Hello text page 1')
  const mixed=entries['mixed.pdf'].pages
  assert.deepEqual(mixed.map(p=>p.page),[1,2,3])
  assert.equal(mixed[0].text,'Hello text page 1')
  assert.equal(mixed[2].text,'Hello text page 3')
  for(const text of [mixed[1].text,entries['scanned.pdf'].text,entries['image.png'].text]){
    assert.match(text.replace(/\s/g,''),/HELLO/)
    assert.match(text,/中/)
    assert.match(text.replace(/\s/g,''),/中文/)
    assert.match(text,/中文/)
  }
  const stamp=fs.statSync(out).ino
  assert.deepEqual(check('--update'),before)
  assert.equal(fs.statSync(out).ino,stamp)
  fs.unlinkSync(path.join(root,'scanned.pdf'))
  fs.writeFileSync(path.join(root,'mixed.pdf'),input['plain.pdf'])
  const after=check('--update')
  assert.equal(after.length,3)
  assert.equal(after.some(x=>x.path==='scanned.pdf'),false)
  assert.equal(after.find(x=>x.path==='mixed.pdf').pages.length,1)
  const dest=path.join(temp,'manual.json')
  const manual=()=>run('/local/',root,dest,'plain.pdf','image.png')
  assert.equal(manual().status,0)
  assert.equal(manual().status,1)
  assert.equal(run('--clear','/local/',root,out).status,0)
  assert(!fs.existsSync(out))
  console.log('PASS image OCR, text, scanned & mixed PDFs, cache, replacement, deletion, manual compatibility')
}finally{
  fs.rmSync(temp,{recursive:true,force:true})
}
