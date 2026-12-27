// One bounded child per changed file. Input and output stay on private pipes.
import fs from 'node:fs'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
const require=createRequire(import.meta.url)
let worker,temp
const check=value=>{if(!value)throw Error('Unsupported attachment')}

function imageBounds(data,ext){
  let width,height
  if(ext==='png'){
    check(data.readUInt32BE(0)===0x89504e47&&data.readUInt32BE(4)===0x0d0a1a0a&&
      data.readUInt32BE(8)===13&&data.toString('ascii',12,16)==='IHDR')
    width=data.readUInt32BE(16);height=data.readUInt32BE(20)
  }else{
    check(['jpeg','jpg'].includes(ext)&&data.readUInt16BE(0)===0xffd8)
    let i=2
    while(i<data.length){
      check(data[i++]===255)
      while(data[i]===255)i++
      const code=data[i++],size=data.readUInt16BE(i)
      check(size>=2&&i+size<=data.length&&code!==0xda)
      if([0xc0,0xc1,0xc2].includes(code)){
        check(size>=8)
        height=data.readUInt16BE(i+3);width=data.readUInt16BE(i+5)
        break
      }
      i+=size
    }
  }
  check(width>0&&height>0&&width<=16384&&height<=16384&&width*height<=16000000)
}

async function recognize(image){
  if(!worker){
    temp=fs.mkdtempSync(path.join(os.tmpdir(),'local-ocr-'))
    const languages=['chi_tra','eng']
    for(const lang of languages){
      const name=lang+'.traineddata.gz'
      const language=require.resolve('@tesseract.js-data/'+lang+'/4.0.0_best_int/'+name)
      fs.copyFileSync(language,path.join(temp,name))
    }
    worker=await require('tesseract.js').createWorker(languages,1,{
      langPath:temp,cacheMethod:'none',errorHandler:()=>{throw Error('Local OCR failed')}
    })
  }
  return (await worker.recognize(image)).data.text.trim().replace(/(\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu,'$1')
}

async function pdf(data){
  check(data.subarray(0,5).toString()==='%PDF-')
  const extracted=execFileSync('pdftotext',['-enc','UTF-8','-l','65','-','-'],{
    input:data,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,stdio:['pipe','pipe','ignore']
  })
  const slices=extracted.split('\f')
  if(slices.at(-1)==='')slices.pop()
  check(slices.length>0&&slices.length<=64)
  const pages=slices.map((s,i)=>({page:i+1,text:s.trim()}))
  const scans=pages.filter(item=>!item.text)
  if(scans.length){
    check(scans.length<=16)
    const library=await require('@hyzyla/pdfium').PDFiumLibrary.init()
    let doc
    try{
      doc=await library.loadDocument(data)
      check(doc.getPageCount()===pages.length)
      const {PNG}=require('pngjs')
      for(const item of scans){
        const page=doc.getPage(item.page-1)
        try{
          const {originalWidth:w,originalHeight:h}=page.getOriginalSize()
          check(w>=1&&h>=1&&w<=14400&&h<=14400)
          const scale=Math.min(3,3200/Math.max(w,h),Math.sqrt(6000000/(w*h)))
          const image=await page.render({scale,colorSpace:'RGBA',renderFormFields:false,transparent:false,
            render:async({width,height,data})=>PNG.sync.write({width,height,data:Buffer.from(data)})})
          item.text=await recognize(image.data)
        }finally{page.close()}
      }
    }finally{doc?.destroy();library.destroy()}
  }
  return {pages,text:pages.map(item=>item.text).join('\n\n')}
}

try{
  const data=fs.readFileSync(0),ext=process.argv[2]
  check(data.length>0&&data.length<=8388608)
  if(ext!=='pdf')imageBounds(data,ext)
  const result=ext==='pdf'?await pdf(data):{text:await recognize(data)}
  check(result.text.trim()&&result.text.length<=1048576)
  process.stdout.write(JSON.stringify(result))
}catch{
  process.exitCode=1
}finally{
  if(worker)await worker.terminate()
  if(temp)fs.rmSync(temp,{recursive:true,force:true})
}
