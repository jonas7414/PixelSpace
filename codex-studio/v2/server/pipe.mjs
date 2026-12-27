import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

export class Fault extends Error {
  constructor(status, code) { super(code); this.status=status; this.code=code }
}
export function requireField(value, status=400, code='invalid') {
  if (!value) throw new Fault(status,code)
}

// A usual chat shares a process. Page work gets a separate temporary CLI.
// Neither stderr nor RPC payloads
// belong in access logs. Never pass the worker secret to a child.
export class AppServer {
  constructor({bin='codex',cwd='/work',home='/data',args=[],env={},rpcTimeout=30000}={}) {
    Object.assign(this,{bin,cwd,home,args,env,rpcTimeout})
    this.pending=new Map()
    this.seq=0
    this.images=false
  }
  scoped(args) {
    return new AppServer({bin:this.bin,cwd:this.cwd,home:this.home,
      args:[...this.args,...args],env:this.env,rpcTimeout:this.rpcTimeout})
  }
  async connect() {
    if (this.connecting) return this.connecting
    const child=spawn(this.bin,[
      ...['shell_tool','memories','multi_agent','multi_agent_v2','view_image','goals',
          'apps','external_agent_memory_import','tool_suggest']
        .flatMap(feature=>['-c','features.'+feature+'=false']),
      '-c','web_search="disabled"','-c','project_doc_max_bytes=0','-c','analytics.enabled=false',
      ...this.args,'-c','features.image_generation='+this.images,'app-server',
    ],{cwd:this.cwd,env:{PATH:process.env.PATH,HOME:'/home/node',CODEX_HOME:this.home,
        SSL_CERT_FILE:'/etc/ssl/certs/ca-certificates.crt',...this.env},stdio:['pipe','pipe','ignore']})
    this.child=child
    const lost=()=>this.disconnect(child)
    child.on('error',lost)
    child.on('exit',lost)
    child.stdin.on('error',lost)
    const lines=createInterface({input:child.stdout})
    lines.on('error',lost)
    lines.on('line',line=>{
      if (child!==this.child) return
      try {
        const msg=JSON.parse(line)
        if (msg.id!=null && msg.method) {
          this.write({id:msg.id,error:{code:-32601,message:'Disabled'}})
        } else if (msg.id!=null) {
          const entry=this.pending.get(msg.id)
          if (!entry) return
          this.pending.delete(msg.id)
          clearTimeout(entry.timer)
          if (!msg.error) entry.resolve(msg.result)
          else entry.reject(msg.error.code===-32601
            ? new Fault(501,'unsupported') : new Fault(502,'rpc_error'))
        } else if (msg.method) {
          this.notify?.(msg.method,msg.params||{})
        }
      } catch { lost() }
    })
    this.connecting=this.request('initialize',{clientInfo:{name:'sb_studio',version:'2.0.0'}})
      .then(()=>{ if (this.child!==child) throw new Fault(502,'offline')
        this.write({method:'initialized',params:{}}) })
      .catch(e=>{ lost(); throw e })
    return this.connecting
  }
  // Command-line overrides take priority over a resumed thread's settings.
  // Start a fresh CLI only at the boundary between image and text work.
  setImageMode(images){
    if(this.images===images)return false
    this.disconnect(this.child,true)
    this.images=images
    return true
  }
  disconnect(child=this.child,intentional=false) {
    if (!child || child!==this.child) return
    this.child=null
    this.connecting=null
    for (const {timer,reject} of this.pending.values()) {
      clearTimeout(timer)
      reject(new Fault(502,'offline'))
    }
    this.pending.clear()
    child.kill()
    if(!intentional)this.onLost?.()
  }
  write(msg) {
    requireField(this.child?.stdin.writable,502,'offline')
    this.child.stdin.write(JSON.stringify(msg)+'\n')
  }
  request(method,params) {
    return new Promise((resolve,reject)=>{
      const id=++this.seq
      const timer=setTimeout(()=>{
        this.pending.delete(id)
        reject(new Fault(504,'rpc_timeout'))
      },this.rpcTimeout)
      this.pending.set(id,{timer,resolve,reject})
      try { this.write({id,method,params}) } catch(e) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(e)
      }
    })
  }
  async rpc(method,params) {
    await this.connect()
    return this.request(method,params)
  }
}
