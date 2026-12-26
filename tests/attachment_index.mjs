import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {chromium} from 'playwright'
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'index-test-'))
const root=path.join(temp,'source'),dest=path.join(temp,'out.json')
fs.mkdirSync(root)
const run=(out,...args)=>spawnSync(process.execPath,['scripts/attachment-index.mjs','/test/',root,out,...args],{timeout:60000,encoding:'utf8'})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
try{
  const p=await browser.newPage()
  await p.setContent('<div style="font: bold 58px sans-serif; padding:30px;width:820px;color:black;background:white">HELLO SILVERBULLET</div>')
  await p.locator('div').screenshot({path:path.join(root,'hello.png')})
  await p.pdf({path:path.join(root,'hello.pdf')})
  fs.symlinkSync('hello.png',path.join(root,'link.png'))
  for(const name of ['link.png','../hello.png','Config.png'])assert.equal(run(dest,name).status,1)
  assert.equal(run(path.join(root,'out.json'),'hello.pdf').status,1)
  const r=run(dest,'hello.png','hello.pdf')
  assert.equal(r.status,0,r.stderr.slice(-300))
  const {files}=JSON.parse(fs.readFileSync(dest))
  assert.equal(files.length,2)
  for(const item of files)assert.match(item.text.replace(/\s/g,''),/HELLOSILVERBULLET/)
  assert.equal(run(dest,'hello.pdf').status,1)
  console.log('Offline OCR, text PDF, protected files, no overwrite PASS')
}finally{
  await browser.close()
  fs.rmSync(temp,{recursive:true,force:true})
}
