// Feed an updated sidebar on stdin. Execute only its review functions in an
// isolated page, with fake note data and a local mock MCP, no account or auth.
import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const src=fs.readFileSync(0,'utf8')
const part=(a,b)=>{
  const start=src.indexOf(a),end=src.indexOf(b,start)
  assert(start>=0&&end>start)
  return src.slice(start,end)
}
const code=part('  function selectReview(','  // Capture the insertion')
const guard=part('  function checkPage(', '\n  }')+'\n  }'
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage()
  await page.route('**/*',r=>r.abort())
  await page.setContent('<pre id="diff"></pre><b id="targetTitle"></b><button id="apply"></button><button id="cancel"></button><button id="locate"></button>')
  const result=await page.evaluate(async([code,guard])=>{
    const impl=Function(guard+'\n'+code+'\nreturn {preview,run,test};\n'+String.raw`
      function ensure(ok,msg){if(!ok)throw Error(msg)}
      function $(q){return document.querySelector(q)}
      function current(){return 'Open'}
      function selected(){return 'Demo'}
      function valid(){return true}
      function isNew(){return false}
      function parseAnswer(value){return JSON.parse(value)}
      function discard(){proposal?.cleanup?.(); proposal=null}
      function task(fn){return fn()}
      function identify(){}
      function api(){return true}
      function sync(){return true}
      function inert(v){if(!v.trim())throw Error('empty')}
      function bubble(){}
      function run(){return $('#apply').onclick()}
      async function test(){
        const job={page:'Demo',mode:'edit',open:'Open',create:false,note:{revision:'r1',text:'one two three'}}
        const draft=JSON.stringify({edits:[{oldText:'one',newText:'<img src=x>'},{oldText:'three',newText:'3'}]})
        await preview(job,draft)
        ensure(!$('#diff img'),'HTML injected')
        $('#diff button').click()
        let blocked=false
        try{await run()}catch{blocked=true}
        ensure(blocked&&writes===0,'Empty changes not blocked')
        $('#diff input').click()
        await run()
        ensure(writes===0&&dry===2,'Second review missing')
        ensure($('#diff').querySelectorAll('input').length===1,'Wrong selection')
        await run()
        ensure(writes===1&&saved.edits.length===1&&saved.edits[0].oldText==='one'&&saved.ifRevision==='r1','Wrong payload')
        await preview(job,draft)
        $('#diff input').click()
        revision='r2'
        let stale=false
        try{await run()}catch{stale=true}
        ensure(stale&&writes===1,'Stale preview not blocked')
        return true
      }
    `)
    // Inject explicit test dependencies into the isolated global scope.
    Object.assign(window,{proposal:null,waiting:{},busy:false,ready:true,mode:{value:'edit'},notice:{},dry:0,writes:0,revision:'r1',
      mcp:{async tool(kind,args){
        if(kind!=='edit')throw Error('unexpected write')
        if(args.dryRun){window.dry++;return {page:'Demo',revision:window.revision,dryRun:true,text:'mock'}}
        window.saved=args;window.writes++;return {page:'Demo',revision:'r2'}
      }}})
    return impl().test()
  },[code,guard])
  assert.equal(result,true)
  console.log('Checkboxes, partial dry-run, revision, inert output and stale response PASS')
}finally{await browser.close()}
