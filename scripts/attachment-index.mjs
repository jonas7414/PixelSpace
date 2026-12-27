// Run on trusted, local copies only. No credentials, network clients or Space writes.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createInterface} from 'node:readline'
import {execFileSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {setImmediate as yieldTurn} from 'node:timers/promises'

const desk=fs.readFileSync(new URL('../Library/Jonas/study-desk.js',import.meta.url))
const {safePath}=await import('data:text/javascript;base64,'+desk.toString('base64'))
const helper=fileURLToPath(new URL('./ocr-recognize.mjs',import.meta.url))
const hash=b=>createHash('sha256').update(b).digest('hex')
const ensure=condition=>{if(!condition)throw Error('Invalid local index settings or files')}
const imageOrPdf=name=>safePath(name)&&/\.(png|jpe?g|pdf)$/i.test(name)
const maxFile=8*1024*1024,maxTotal=32*1024*1024,maxCount=100
const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})
const privateFile=file=>{
  const s=stat(file)
  ensure(s?.isFile()&&s.nlink===1&&s.uid===process.getuid()&&(s.mode&0o777)===0o600&&s.size<=maxFile)
  return fs.readFileSync(file)
}
function outsideSpace(dir){
  for(;;){
    ensure(!stat(path.join(dir,'Library','Config.md'))&&!stat(path.join(dir,'spaces.json')))
    const parent=path.dirname(dir)
    if(dir===parent)return
    dir=parent
  }
}
function discover(root){
  const files=[]
  let seen=0,skipped=0
  function visit(folder,depth){
    const handle=fs.opendirSync(path.join(root,folder))
    try{
      let entry
      while((entry=handle.readSync())){
        if(++seen>5000||files.length>=maxCount){skipped++;break}
        const name=folder?folder+'/'+entry.name:entry.name
        if(!safePath(name)||entry.isSymbolicLink())continue
        if(entry.isDirectory()){
          if(depth>=12){skipped++;continue}
          const sub=path.join(root,name)
          if(fs.realpathSync(sub)===sub&&!stat(path.join(sub,'Library','Config.md'))&&!stat(path.join(sub,'spaces.json')))
            visit(name,depth+1)
        }else if(entry.isFile()&&imageOrPdf(name)&&stat(path.join(root,name))?.nlink===1)files.push(name)
      }
    }finally{handle.closeSync()}
  }
  visit('',0)
  return {files:files.sort(),skipped}
}
function readCopy(root,name,budget){
  ensure(imageOrPdf(name))
  const file=path.join(root,name)
  ensure(fs.realpathSync(file)===file)
  const prior=stat(file)
  ensure(prior?.isFile()&&prior.nlink===1&&prior.size>0&&prior.size<=maxFile&&prior.size<=budget)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    const current=()=>{
      const s=fs.fstatSync(fd)
      ensure(s.isFile()&&s.nlink===1&&s.dev===prior.dev&&s.ino===prior.ino&&s.size===prior.size&&s.ctimeMs===prior.ctimeMs)
    }
    current()
    const data=Buffer.alloc(prior.size)
    let offset=0
    while(offset<data.length){
      const bytes=fs.readSync(fd,data,offset,data.length-offset,null)
      ensure(bytes>0)
      offset+=bytes
    }
    current()
    return {data,prior}
  }finally{fs.closeSync(fd)}
}
function recognize(name,data){
  const ext=path.extname(name).slice(1).toLowerCase()
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ocr-job-'))
  try{
    const result=execFileSync(process.execPath,['--max-old-space-size=256',helper,ext],{
      env:{...process.env,TMPDIR:temp},input:data,timeout:120000,killSignal:'SIGKILL',
      stdio:['pipe','pipe','ignore'],maxBuffer:maxFile
    })
    return JSON.parse(result)
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
}

// New outputs are linked without replacement. Existing auto indexes require a
// private receipt for this exact input directory, scope, destination and bytes.
function publish(file,data,previous){
  const staged=file+'.'+randomUUID()+'.tmp'
  const fd=fs.openSync(staged,'wx',0o600)
  try{
    fs.fchmodSync(fd,0o600)
    fs.writeFileSync(fd,data)
    fs.fsyncSync(fd)
    if(previous){
      ensure(hash(privateFile(file))===previous)
      fs.renameSync(staged,file)
    }else fs.linkSync(staged,file)
  }finally{
    fs.closeSync(fd)
    if(stat(staged))fs.unlinkSync(staged)
  }
}
function storage(scope,root,out){
  const owner=out+'.owner',identity=hash(JSON.stringify([scope,root,out]))
  let saved,receipt
  function open(){
    outsideSpace(root)
    outsideSpace(path.dirname(out))
    ensure(fs.realpathSync(root)===root&&fs.realpathSync(path.dirname(out))===path.dirname(out))
    const parent=stat(path.dirname(out))
    ensure(parent.isDirectory()&&parent.uid===process.getuid()&&(parent.mode&0o777)===0o700)
    if(!stat(out)&&!stat(owner)){
      ensure(!saved&&!receipt)
      return []
    }
    const data=privateFile(out),stamp=privateFile(owner),digest=hash(data),stampHash=hash(stamp)
    const info=JSON.parse(stamp)
    ensure(info.id===identity&&info.hash===digest&&(!saved||saved===digest)&&(!receipt||receipt===stampHash))
    const index=JSON.parse(data)
    ensure(index.format==='ocr/1'&&index.scope===scope&&Array.isArray(index.files))
    saved=digest;receipt=stampHash
    return index.files
  }
  function write(data){
    open()
    const digest=hash(data)
    if(digest===saved)return
    const stamp=JSON.stringify({id:identity,hash:digest})
    publish(out,data,saved)
    publish(owner,stamp,receipt)
    saved=digest;receipt=hash(stamp)
  }
  function clear(){
    open()
    if(saved&&receipt){fs.unlinkSync(out);fs.unlinkSync(owner)}
    saved=receipt=undefined
    console.log('Cleared; paused')
  }
  return {open,write,clear}
}

async function main(){
  process.umask(0o077)
  const args=process.argv.slice(2)
  const mode=args[0]?.startsWith('--')?args.shift():'manual'
  const [scope,folder,destination,...names]=args
  const automatic=mode!=='manual'
  ensure(scope?.length<=512&&/^\/(?:[\w-]+\/)*$/.test(scope)&&folder&&destination)
  ensure(automatic?['--watch','--update','--rebuild','--clear'].includes(mode)&&!names.length:
    names.length&&names.length<=maxCount)
  const root=path.resolve(folder),out=path.resolve(destination),parent=path.dirname(out)
  ensure(root!==path.parse(root).root&&fs.realpathSync(root)===root&&stat(root).isDirectory())
  ensure(fs.realpathSync(parent)===parent&&!out.startsWith(root+path.sep)&&out!==root&&out.endsWith('.json'))
  outsideSpace(root)
  outsideSpace(parent)
  const store=storage(scope,root,out)
  const watch=mode==='--watch'
  let paused=false,done=false
  // Remember only a digest and byte cost for excluded files during this watch.
  // A worker failure has no known size and needs changed input or a rebuild.
  const rejected=new Map()
  async function scan(rebuild=false){
    if(rebuild)rejected.clear()
    const old=automatic?store.open():[]
    const cache=new Map((rebuild?[]:old).map(item=>[item.path,item]))
    const found=automatic?discover(root):{files:[...new Set(names)],skipped:0}
    const namesNow=new Set(found.files)
    for(const name of rejected.keys())if(!namesNow.has(name))rejected.delete(name)
    const files=[],observed=new Map()
    let bytes=0,encoded=128+Buffer.byteLength(scope),failed=0,reused=0
    for(const name of found.files){
      await yieldTurn()
      if(paused||done)return
      try{
        const {data,prior:meta}=readCopy(root,name,maxTotal-bytes)
        bytes+=data.length
        const sha256=hash(data),prior=cache.get(name)
        let item
        if(prior?.sha256===sha256){item=prior;reused++}
        else{
          const rejectedItem=rejected.get(name)
          if(rejectedItem?.sha256===sha256&&encoded+rejectedItem.size>maxFile){
            failed++
            continue
          }
          try{item={path:name,sha256,...recognize(name,data)}}
          catch(error){rejected.set(name,{sha256,size:Infinity});throw error}
        }
        const size=Buffer.byteLength(JSON.stringify(item))+1
        if(encoded+size>maxFile){
          rejected.set(name,{sha256,size})
          throw Error('Index byte limit exceeded')
        }
        rejected.delete(name)
        encoded+=size
        files.push(item)
        observed.set(name,meta)
      }catch(error){
        if(!automatic)throw error
        failed++
      }
    }
    if(paused||done)return
    // A previous file could have been replaced while processing later files.
    for(let i=files.length-1;i>=0;i--){
      const name=files[i].path,prior=observed.get(name),file=path.join(root,name)
      try{
        const s=stat(file)
        ensure(s?.isFile()&&s.nlink===1&&s.dev===prior.dev&&s.ino===prior.ino&&s.ctimeMs===prior.ctimeMs&&
          s.mtimeMs===prior.mtimeMs&&s.size===prior.size&&fs.realpathSync(file)===file)
      }catch(error){
        if(!automatic)throw error
        files.splice(i,1);failed++
      }
    }
    const json=JSON.stringify({format:'ocr/1',scope,files})
    ensure(Buffer.byteLength(json)<=maxFile)
    if(automatic)store.write(json)
    else publish(out,json)
    console.log('Indexed files',files.length,'reused='+reused,'failed='+failed,'skipped='+found.skipped)
  }
  if(!automatic){
    ensure(!stat(out))
    await scan()
    return
  }
  store.open()
  const lock=out+'.lock'
  fs.mkdirSync(lock,{mode:0o700})
  try{
    if(mode==='--clear'){store.clear();return}
    if(!watch){await scan(mode==='--rebuild');return}
    console.log('Watching local export. Commands: pause, resume, rebuild, clear, quit.')
    const input=createInterface({input:process.stdin})
    let timer,wake,rebuild=false,clear=false
    const quit=()=>{done=true;wake?.()}
    input.on('line',line=>{
      switch(line.trim()){
        case 'pause':paused=true;console.log('Paused');break
        case 'resume':paused=false;break
        case 'rebuild':paused=false;rebuild=true;break
        case 'clear':paused=true;clear=true;break
        case 'quit':quit();return
        default:return
      }
      wake?.()
    })
    input.on('close',quit)
    process.on('SIGINT',quit)
    process.on('SIGTERM',quit)
    try{
      while(!done){
        if(clear){store.clear();clear=false;rejected.clear()}
        if(!paused){
          const force=rebuild;rebuild=false
          await scan(force)
          if(done||clear||rebuild)continue
        }
        await new Promise(resolve=>{wake=resolve;timer=setTimeout(resolve,15000)})
        clearTimeout(timer)
      }
    }finally{input.close();clearTimeout(timer)}
  }finally{fs.rmdirSync(lock)}
}
main().catch(()=>{
  console.error('Index stopped. Check private paths, scope, ownership, limits, worker dependencies, and any existing lock.')
  process.exitCode=1
})
