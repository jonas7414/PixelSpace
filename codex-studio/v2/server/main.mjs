import {pathToFileURL} from 'node:url'
import {AppServer} from './pipe.mjs'
import {pageBridge} from './page-bridge.mjs'
import {pageTools} from './page-tools.mjs'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {StudioStore} from './store.mjs'
import {Studio} from './session.mjs'
import {createStudioServer} from './http.mjs'

// Release check. Run from a disposable, networkless candidate container
// without any user volumes or application secrets. No model call.
export async function pageSelfCheck(){
  const cwd=await mkdtemp(join(tmpdir(),'studio-check-'))
  const ref='synthetic-check'
  const tools=pageTools({range:'selection',mode:'edit',blocks:[{kind:'text',text:'before',edit:true,ref}]})
  let pipe,bridge
  try{
    bridge=await pageBridge(tools)
    pipe=new AppServer({cwd,home:cwd,args:bridge.args,env:{HOME:cwd}})
    const {thread}=await pipe.rpc('thread/start',{cwd,ephemeral:true,sandbox:'read-only',approvalPolicy:'never'})
    await bridge.verify(pipe,thread.id)
    for(const [tool,args] of [['note_outline',{}],['read_block',{ref}],['propose_patch',{ref,op:'replace',content:'after'}]]){
      const result=await pipe.rpc('mcpServer/tool/call',{threadId:thread.id,server:'note_studio',tool,arguments:args})
      if(result.isError)throw Error('Tool failed')
    }
    if(tools.result().proposal?.content!=='after')throw Error('Proposal missing')
    return true
  }finally{
    pipe?.disconnect(undefined,true)
    await bridge?.close()
    await rm(cwd,{recursive:true,force:true,maxRetries:2})
  }
}

export function runtime(env,{pipe,store,request}={}){
  const {ROLE,SECRET,ROUTES,ORIGIN,JONAS_SECRET,CLAY_SECRET,STUDIO_IMAGES}=env
  const images=STUDIO_IMAGES==='1'
  const studio=ROLE==='worker'?new Studio({
    pipe:pipe??new AppServer(),store:store??new StudioStore('/data'),images,
    pages:(env.STUDIO_PAGE_TOOLS??'1')==='1',
  }):null
  const app=createStudioServer({role:ROLE,secret:SECRET,routes:JSON.parse(ROUTES||'[]'),origin:ORIGIN,studio,
    secrets:{'jonas-private':JONAS_SECRET,'clay-private':CLAY_SECRET},request})
  app.once('close',()=>{
    if(studio){
      clearTimeout(studio.sleepTimer)
      studio.clearDrafts()
      if(studio.active?.body.pageScope)studio.interrupt(studio.active)
      studio.pipe.disconnect?.()
      studio.store.close()
    }
  })
  return app
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077)
  runtime(process.env).listen(8080)
}
