import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawnSync,spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import test from 'node:test'
const script='scripts/attachment-index.mjs'

function fixture(t){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ocr-test-'))
  fs.chmodSync(temp,0o700)
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}))
  const root=path.join(temp,'source'),dest=path.join(temp,'index.json')
  fs.mkdirSync(root)
  const args=(mode,scope='/demo/',file=dest)=>[script,mode,scope,root,file]
  const run=(...a)=>spawnSync(process.execPath,args(...a),{encoding:'utf8',timeout:25000})
  return {root,dest,temp,args,run}
}
test('auto indexing skips protected, linked and broken sources, guards ownership and drift',t=>{
  const {root,dest,temp,run}=fixture(t)
  fs.mkdirSync(path.join(root,'Library'))
  fs.writeFileSync(path.join(root,'Library','private.pdf'),'private')
  fs.writeFileSync(path.join(root,'Config.png'),'private')
  fs.writeFileSync(path.join(root,'bad.png'),'bad')
  fs.symlinkSync('bad.png',path.join(root,'alias.png'))
  fs.linkSync(path.join(root,'Config.png'),path.join(root,'link.png'))
  const r=run('--update')
  assert.equal(r.status,0,r.stderr)
  assert.match(r.stdout,/failed=1/)
  assert.deepEqual(JSON.parse(fs.readFileSync(dest)).files,[])
  assert.equal(fs.statSync(dest).mode&0o777,0o600)
  assert.equal(run('--update','/another/').status,1)
  assert.equal(run('--update','/demo/',path.join(root,'index.json')).status,1)
  assert.equal(run('--update','/demo/',path.join(temp,'alias.json')).status,0)
  fs.writeFileSync(dest,'other edits')
  for(const mode of ['--clear','--update','--rebuild']){
    assert.equal(run(mode).status,1)
    assert.equal(fs.readFileSync(dest,'utf8'),'other edits')
  }
})
test('unrelated output, symlink and shallow copies of a Space cannot be indexed',t=>{
  const {root,dest,temp,run}=fixture(t)
  fs.writeFileSync(dest,'foreign',{mode:0o600})
  for(const mode of ['--update','--rebuild','--clear'])assert.equal(run(mode).status,1)
  fs.symlinkSync(dest,path.join(temp,'alias.json'))
  assert.equal(run('--update','/demo/',path.join(temp,'alias.json')).status,1)
  fs.mkdirSync(path.join(root,'Library'))
  fs.writeFileSync(path.join(root,'Library','Config.md'),'simulated')
  assert.equal(run('--update','/demo/',path.join(temp,'new.json')).status,1)
  assert.equal(fs.readFileSync(dest,'utf8'),'foreign')
})
test('watch supports pause, resume, rebuild and explicit clearing', {timeout:30000},async t=>{
  const {args,dest,run}=fixture(t)
  const sub=spawn(process.execPath,args('--watch'),{stdio:['pipe','pipe','pipe']})
  t.after(()=>{if(sub.exitCode===null)sub.kill()})
  const exited=new Promise(resolve=>sub.once('exit',resolve))
  const lines=createInterface({input:sub.stdout})[Symbol.asyncIterator]()
  const wait=async pattern=>{
    for(;;){
      const {value,done}=await lines.next()
      assert(!done,'unexpected watch exit')
      if(pattern.test(value))return
    }
  }
  await wait(/^Indexed/)
  sub.stdin.write('pause\n')
  await wait(/^Paused/)
  assert.equal(run('--clear').status,1)
  sub.stdin.write('resume\n')
  await wait(/^Indexed/)
  sub.stdin.write('rebuild\n')
  await wait(/^Indexed/)
  sub.stdin.write('clear\n')
  await wait(/^Cleared/)
  assert(!fs.existsSync(dest))
  sub.stdin.write('quit\n')
  assert.equal(await exited,0)
})

test('watch skips unchanged overflow until space returns, content changes or rebuild', {timeout:30000},async t=>{
  const {root,dest,temp,args}=fixture(t)
  // Run the watcher with a small byte budget and count calls to a synthetic OCR worker.
  const copy=path.join(temp,script),calls=path.join(temp,'calls')
  fs.mkdirSync(path.dirname(copy))
  fs.mkdirSync(path.join(temp,'Library','Jonas'),{recursive:true})
  fs.copyFileSync('Library/Jonas/study-desk.js',path.join(temp,'Library','Jonas','study-desk.js'))
  const source=fs.readFileSync(script,'utf8')
  assert.match(source,/maxFile=8\*1024\*1024/)
  fs.writeFileSync(copy,source.replace('maxFile=8*1024*1024','maxFile=1024'))
  fs.writeFileSync(path.join(temp,'scripts','ocr-recognize.mjs'),`
    import fs from 'node:fs'
    const token=fs.readFileSync(0,'utf8')
    fs.appendFileSync(new URL('../calls',import.meta.url),token)
    process.stdout.write(JSON.stringify({text:'中'.repeat(180)}))
  `)
  const a=path.join(root,'a.png'),b=path.join(root,'b.png')
  fs.writeFileSync(a,'A')
  fs.writeFileSync(b,'B')
  const sub=spawn(process.execPath,[copy,...args('--watch').slice(1)],{stdio:['pipe','pipe','pipe']})
  t.after(()=>{if(sub.exitCode===null)sub.kill()})
  const exited=new Promise(resolve=>sub.once('exit',resolve))
  const lines=createInterface({input:sub.stdout})[Symbol.asyncIterator]()
  async function round(command,expected,included){
    if(command)sub.stdin.write(command+'\n')
    for(;;){
      const {value,done}=await lines.next()
      assert(!done,'unexpected watch exit')
      if(/^Indexed/.test(value))break
    }
    assert.equal(fs.readFileSync(calls,'utf8'),expected)
    assert.deepEqual(JSON.parse(fs.readFileSync(dest)).files.map(item=>item.path),[included])
  }
  await round('','AB','a.png')
  await round('resume','AB','a.png')
  fs.writeFileSync(b,'C')
  await round('resume','ABC','a.png')
  await round('rebuild','ABCAC','a.png')
  fs.unlinkSync(a)
  await round('resume','ABCACC','b.png')
  sub.stdin.write('quit\n')
  assert.equal(await exited,0)
})
