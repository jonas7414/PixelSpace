import http from 'node:http'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {lab,listen,origin} from './fixture.mjs'
import assert from 'node:assert/strict'

const root=process.env.LAB
const html=`<!doctype html><html lang="zh-Hant" data-ps-motion="standard"><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1.0">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui}
#sb-root{height:100dvh;padding:24px;overflow:auto;color:var(--root-color);background:var(--root-background-color)}
#editor{min-height:150px;white-space:pre-wrap}</style>
<body><main id="sb-root"><h2>Studio Lab</h2><div id="editor" contenteditable="true"></div></main>
<script type="module">
import {openStudio} from './panel.mjs'
let fake=await(await fetch('./fixture')).json()
const contentDOM=document.querySelector('#editor')
const editor={contentDOM,scrollDOM:document.querySelector('#sb-root'),documentTop:80,
  lineBlockAt:pos=>({top:80}),coordsAtPos:()=>({top:80,bottom:100})}
window.selectText=(from,to=from)=>{editor.state.selection={main:{from,to},eq:other=>other.main.from===from&&other.main.to===to}}
window.setDoc=value=>{
  contentDOM.textContent=value
  const doc={length:value.length,toString:()=>value,lineAt:pos=>{
    const number=value.slice(0,pos).split('\\n').length
    const end=value.indexOf('\\n',pos)
    return {number,text:value.split('\\n')[number-1],to:end<0?value.length:end}
  }}
  editor.state={doc,sliceDoc:(a,b)=>value.slice(a,b),readOnly:false}
  selectText(0)
}
setDoc(fake.text)
window.attachmentRequests=0
contentDOM.addEventListener('paste',e=>{
  if(e.clipboardData?.files[0]?.type==='image/png'){e.preventDefault();window.attachmentRequests++}
})
window.currentPage='Demo'
window.client={currentName:()=>currentPage,editorView:editor,ds:{get:async()=>fake.lang},isReadOnlyMode:()=>false}
window.client.clientSystem={localSyscall:async name=>{
  if(name==='system.getProfile')return {username:fake.user}
  throw Error('Unexpected syscall')
}}
const listeners=new Map()
window.client.eventHook={
  addLocalListener:(key,fn)=>listeners.set(key,fn),
  removeLocalListener:key=>listeners.delete(key),
  dispatchEvent:key=>listeners.get(key)?.()
}
window.openPanel=()=>openStudio(fake.user,fake.base)
openPanel()
</script>`
export async function webLab(){
  const ctx=await lab()
  const counters=new Map(),errors=[]
  const fixtures=ctx.workers
  let address
  for(const [i,w] of fixtures.entries()){
    w.text='DEMO_A\\nTEST_DETAIL\\nNEVER_INCLUDE'.replaceAll('\\n','\n')+'_'+i
    w.rev=1
    w.lang='zh-Hant'
    w.edits=w.dry=w.reads=w.writes=0
    w.auth='fake-client-'+(i?'b':'a')
    w.theme=i?'corgi':'pixel'
    w.snippets=[]
  }
  const grants=new Map()
  const server=http.createServer(async(req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1')
    const current=fixtures.find(w=>path.pathname.startsWith(w.base))
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
    const text=(value,type='text/html')=>{res.setHeader('Content-Type',type+';charset=utf-8');res.end(value)}
    const js=value=>text(value,'text/javascript')
    const body=async()=>{let s='';for await(const c of req)s+=c;return s}
    const deny=()=>{res.statusCode=403;json({})}
    const count=key=>counters.set(key,(counters.get(key)||0)+1)
    try{
      if(current){
        const w=current
        const rel=path.pathname.slice(w.base.length)
        if(rel===''){
          res.setHeader('Set-Cookie',w.cookie+'; Path='+w.base+'; HttpOnly; SameSite=Strict')
          return text(html)
        }
        if(rel==='.accounts')return json([{username:w.user,me:true}])
        if(rel==='fixture')return json({user:w.user,text:w.text,base:w.base,lang:w.lang})
        if(rel==='panel.mjs'){
          const file=join(root,'private',w.theme+(w.legacy?'':'-v2')+'.mjs')
          let script=readFileSync(file,'utf8')
          assert(script.includes(w.auth)&&script.includes('https://test.invalid'))
          script=script.replaceAll('https://test.invalid',address).replace('"/j/":','"/jonas-notes/":').replace('"/c/":','"/clay-notes/":')
          return js(script)
        }
        if(rel==='.codex-studio'){
          if(req.headers.origin!==address)return deny()
          req.headers.origin=origin
          count('post')
          ctx.router.emit('request',req,res)
          return
        }
        if(rel==='.fs/Library/Jonas/animation.js'){
          return js(readFileSync(join(root,'private','animation.js'),'utf8'))
        }
        const folder=w.theme==='pixel'?'KnowledgeBase':'CorgiSpace'
        if(rel==='.fs/Library/Jonas/codex-tools.js'){
          return js(readFileSync(new URL('../../../Library/Jonas/codex-tools.js',import.meta.url),'utf8'))
        }
        if(rel==='.fs/Library/Jonas/'+folder+'/image-tools.js'){
          return js(readFileSync(new URL('../../../Library/Jonas/'+folder+'/image-tools.js',import.meta.url),'utf8')+'\nexport {flowDialog}')
        }
        for(const name of ['flow-editor.js','pele-1.13.0.js','block-drag.js','projects.js']){
          if(rel==='.fs/Library/Jonas/'+folder+'/'+name){
            return js(readFileSync(new URL('../../../Library/Jonas/'+folder+'/'+name,import.meta.url),'utf8'))
          }
        }
      }
      if(path.pathname==='/.well-known/oauth-authorization-server')return json({token_endpoint:address+'/.auth/mcp/token'})
      if(path.pathname==='/.auth/mcp/authorize'){
        const dest=new URL('/.dashboard/profile',address)
        dest.searchParams.set('code','demo-only')
        dest.searchParams.set('state',path.searchParams.get('state'))
        res.writeHead(302,{location:dest.href})
        res.end()
        return
      }
      if(path.pathname==='/.dashboard/profile')return text('Demo OAuth')
      if(path.pathname==='/.auth/mcp/token'){
        const p=new URLSearchParams(await body())
        const w=fixtures.find(w=>w.auth===p.get('client_id'))
        if(!w)return deny()
        w.grant??=randomUUID()
        const token=use=>'test.'+Buffer.from(JSON.stringify({sub:w.user,client_id:w.auth,aud:address+'/.mcp',
          iss:address,scope:'mcp',grant:w.grant,exp:Date.now()/1000+3600,spaces:[w.id],token_use:use})).toString('base64url')+'.test'
        const access=token('mcp_access')
        grants.set('Bearer '+access,w)
        return json({access_token:access,refresh_token:token('mcp_refresh')})
      }
      if(path.pathname==='/.auth/revoke')return json({})
      if(path.pathname==='/.mcp'){
        const w=grants.get(req.headers.authorization)
        if(!w)return deny()
        const {id,method,params}=JSON.parse(await body())
        let result={}
        if(method==='tools/list')result={tools:['read','write','search','edit'].map(name=>({name}))}
        if(method==='tools/call'){
          const {name,arguments:args}=params
          if(args.space!==w.id)return deny()
          let page=args.page?.replace(/\.md$/,'')||'Demo',data
          if(name==='read'){w.reads++;data={page,text:w.sources?.[page]??w.text,revision:'r'+w.rev}}
          if(name==='search')data={items:[{page:'Demo'},...Object.keys(w.sources||{}).map(page=>({page}))]}
          if(name==='edit'&&args.ifRevision==='r'+w.rev){
            const after=args.edits.reduce((text,e)=>text.replace(e.oldText,e.newText),w.text)
            if(args.dryRun){w.dry++;data={page,text:w.wrongDiff?'unrelated change':after,dryRun:true,revision:'r'+w.rev}}
            else{w.edits++;w.text=after;data={page,revision:'r'+(++w.rev)}
              if(w.loseReply){w.loseReply=false;res.destroy();return}}
          }
          if(name==='write'&&page==='Demo'&&args.ifRevision==='r'+w.rev){
            w.writes++
            w.text=args.content
            data={page,revision:'r'+(++w.rev)}
          }
          if(name==='write'&&page!=='Demo'&&args.ifRevision===undefined){w.writes++;data={page,revision:'new'}}
          result=data?{structuredContent:data}:{isError:true}
        }
        return json({id,result})
      }
      res.writeHead(404);res.end()
    }catch(e){errors.push('fixture '+e.name);res.destroy()}
  })
  address=await listen(server)
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--disable-gpu','--disable-dev-shm-usage']})
  async function pageFor(w,width=1366,height=900){
    const context=await browser.newContext({viewport:{width,height}})
    const page=await context.newPage()
    page.setDefaultTimeout(6500)
    page.on('pageerror',e=>errors.push(e.name+' '+e.message.slice(0,100)))
    page.on('dialog',async dialog=>{await dialog.accept('Demo chat')})
    page.on('request',req=>{
      if(!req.url().startsWith(address+'/')&&!/^(?:data|blob|about):/.test(req.url()))errors.push('unexpected origin')
    })
    await page.context().route('**/*',r=>{
      if(!r.request().url().startsWith(address+'/'))return r.abort()
      return r.continue()
    })
    await page.goto(address+w.base)
    return page
  }
  async function close(){
    await browser.close()
    ctx.close()
    server.closeAllConnections()
    server.close()
  }
  return {...ctx,address,pageFor,close,errors,counters}
}
export const state=page=>page.evaluate(()=>{
  const host=document.getElementById('sb-codex'),ui=host?.shadowRoot
  if(!ui)return {}
  const el=sel=>ui.querySelector(sel)
  return {status:el('#notice').textContent,active:!!el('main[data-next]'),ready:!el('#new').disabled,model:el('#model')?.value,effort:el('#effort')?.value,
    count:ui.querySelectorAll('article.mine').length,reply:ui.querySelectorAll('article:not(.mine)').length,
    cards:ui.querySelectorAll('.viz img').length,bad:ui.querySelectorAll('[data-invalid]').length,
    width:host.offsetWidth,overflow:el('main').scrollWidth-el('main').clientWidth,logHeight:el('#log').offsetHeight}
})
export const ready=page=>page.waitForFunction(()=>{
  const q=s=>document.getElementById('sb-codex')?.shadowRoot?.querySelector(s)
  return q('main[data-next]')&&!q('#new').disabled&&q('#model').value
})
export const idle=page=>page.waitForFunction(()=>!document.getElementById('sb-codex').shadowRoot.querySelector('#new').disabled)
export const send=async(page,text)=>{
  const input=page.locator('#sb-codex section textarea')
  await input.fill(text)
  await input.press('Enter')
}
