import {createServer} from 'node:net'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {requireField as check} from './pipe.mjs'

// The stdio process is a fixed byte relay. No model-supplied command, path,
// environment, URL or argument is ever used to start it.
const relay=[
  "const s=require('node:net').createConnection(process.argv[1])",
  "s.on('error',()=>process.exit(1))",
  "s.on('close',()=>process.exit(0))",
  "process.stdin.pipe(s).pipe(process.stdout)"
].join(';')
const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
function serve(socket,tools){
  let stage=0,pending=''
  socket.setEncoding('utf8')
  socket.on('error',()=>socket.destroy())
  socket.on('data',chunk=>{
    pending+=chunk
    while(!socket.destroyed){
      const end=pending.indexOf('\n')
      if(end>65536||(end<0&&pending.length>65536))return socket.destroy()
      if(end<0)return
      const line=pending.slice(0,end)
      pending=pending.slice(end+1)
      try{
        const {id,jsonrpc,method,params}=JSON.parse(line)
        if(jsonrpc!=='2.0'||typeof method!=='string')return socket.destroy()
        if(id===undefined){
          if(stage===1&&method==='notifications/initialized')stage=2
          continue
        }
        if(typeof id!=='string'&&!Number.isSafeInteger(id))return socket.destroy()
        const send=payload=>socket.write(JSON.stringify({jsonrpc,id,...payload})+'\n')
        if(method==='ping')send({result:{}})
        else if(method==='initialize'&&!stage){
          stage=1
          const version=params?.protocolVersion
          send({result:{protocolVersion:protocols.includes(version)?version:protocols[0],
            capabilities:{tools:{}},serverInfo:{name:'note_studio',version:'1.0.0'}}})
        }else if(stage===2&&method==='tools/list'){
          send({result:{tools:tools.list}})
        }else if(stage===2&&method==='tools/call'){
          const result=tools.call(params?.name,params?.arguments??{})
          send({result:{content:[{type:'text',text:JSON.stringify(result)}],isError:!!result.error}})
        }else send({error:{code:-32601,message:'Method unavailable'}})
      }catch{return socket.destroy()}
    }
  })
}

// Private Unix socket in a 0700 directory. One lifespan per ephemeral thread.
// Discovery may start a second stdio client. Both share a single tool budget.
export async function pageBridge(tools){
  const dir=await mkdtemp(join(tmpdir(),'sb-page-'))
  const path=join(dir,'rpc')
  const peers=new Set()
  const server=createServer(socket=>{
    peers.add(socket)
    socket.once('close',()=>peers.delete(socket))
    serve(socket,tools)
  })
  server.maxConnections=4
  const close=async()=>{
    tools.close()
    for(const peer of peers)peer.destroy()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await rm(dir,{recursive:true,force:true,maxRetries:2})
  }
  try{
    server.listen(path)
    await once(server,'listening')
    const enabled=tools.list.map(t=>t.name)
    const config={
      command:process.execPath,args:['--permission','--no-warnings','-e',relay,path],
      enabled_tools:enabled,required:true,startup_timeout_sec:12,tool_timeout_sec:10
    }
    const args=['history.persistence="none"','log_dir='+JSON.stringify(dir),'sqlite_home='+JSON.stringify(dir),
      ...Object.entries(config).map(([k,v])=>'mcp_servers.note_studio.'+k+'='+JSON.stringify(v))].flatMap(c=>['-c',c])
    return {args,close,async verify(pipe,threadId){
      const inventory=await pipe.rpc('mcpServerStatus/list',{threadId,limit:10})
      // 0.180 also lists disabled registrations. Ignore one only when this
      // exact CLI launched with it disabled and it advertises nothing.
      const exposed=(inventory.data||[]).filter(s=>!(
        /^[a-zA-Z0-9_-]+$/.test(s.name)&&s.authStatus==='unsupported'&&
        pipe.args.includes('mcp_servers.'+s.name+'.enabled=false')&&
        !Object.keys(s.tools||{}).length&&!s.resources?.length&&!s.resourceTemplates?.length))
      const [entry]=exposed
      const actual=Object.keys(entry?.tools||{})
      check(!inventory.nextCursor&&exposed.length===1&&entry?.name==='note_studio'&&
        actual.length===enabled.length&&enabled.every(n=>actual.includes(n)),502,'page_tools')
    }}
  }catch(error){await close();throw error}
}
