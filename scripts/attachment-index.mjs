// Manual local tool. Pass only trusted exports. Never place the output in a Space.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
const [scope,folder,destination,...paths]=process.argv.slice(2)
const require=createRequire(import.meta.url)
const desk=readFileSync(new URL('../Library/Jonas/study-desk.js',import.meta.url))
const {safePath}=await import('data:text/javascript;base64,'+desk.toString('base64'))
let worker,tmp
try{
  if(!/^\/(?:[\w-]+\/)*$/.test(scope)||!paths.length||paths.length>100)throw Error()
  const root=fs.realpathSync(folder)
  const output=path.join(fs.realpathSync(path.dirname(destination)),path.basename(destination))
  if(output.startsWith(root+path.sep)||!output.endsWith('.json'))throw Error()
  const files=[]
  let bytes=0
  for(const name of new Set(paths)){
    if(!safePath(name)||!/\.(png|jpe?g|pdf)$/i.test(name))throw Error()
    const file=path.join(root,name)
    const stat=fs.lstatSync(file)
    if(!stat.isFile()||fs.realpathSync(file)!==file||stat.size>8388608||(bytes+=stat.size)>33554432)throw Error()
    const data=fs.readFileSync(file)
    let text
    if(/\.pdf$/i.test(name)){
      text=execFileSync('pdftotext',['-enc','UTF-8','-','-'],{input:data,encoding:'utf8',timeout:30000,stdio:['pipe','pipe','ignore']})
    }else{
      if(!worker){
        tmp=fs.mkdtempSync(path.join(os.tmpdir(),'note-ocr-'))
        const languages=['chi_tra','eng']
        for(const lang of languages){
          const name=lang+'.traineddata.gz'
          fs.copyFileSync(require.resolve('@tesseract.js-data/'+lang+'/4.0.0_best_int/'+name),path.join(tmp,name))
        }
        worker=await require('tesseract.js').createWorker(languages,1,{langPath:tmp,cacheMethod:'none',errorHandler:()=>{throw Error('OCR failed')}})
      }
      text=(await worker.recognize(data)).data.text
    }
    if(!text.trim()||text.length>1048576)throw Error()
    files.push({path:name,sha256:createHash('sha256').update(data).digest('hex'),text})
  }
  const json=JSON.stringify({format:'ocr/1',scope,files})
  if(Buffer.byteLength(json)>8388608)throw Error()
  fs.writeFileSync(output,json,{mode:0o600,flag:'wx'})
  console.log('Indexed files',files.length)
}catch{
  console.error('Index failed. Check local paths, dependencies, text layer, size limits and output name.')
  process.exitCode=1
}finally{
  if(worker)await worker.terminate()
  if(tmp)fs.rmSync(tmp,{recursive:true,force:true})
}
