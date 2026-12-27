// Use the verified on-disk v1 program, never its configuration, network or data.
import {readFileSync} from 'node:fs'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {PassThrough} from 'node:stream'
import {createInterface} from 'node:readline'
import http from 'node:http'
import assert from 'node:assert/strict'
import {origin,listen} from './fixture.mjs'
import {webLab,idle,send} from './web.mjs'

const source=readFileSync(process.env.V1_SOURCE||'/volume1/docker/codex-studio/server.mjs','utf8')
assert.equal(createHash('sha256').update(source).digest('hex'),'f196c33ca5d56416dce5ed9357372342873128228178a8c14c9f85db9168d0ac')
const evaluate=new Function('http','spawn','createInterface','timingSafeEqual','process','fetch',
  source.replace(/^import .+$/gm,''))
const apps=[]
const mockSpawn=pipe=>{
  const input=new PassThrough(),output=new PassThrough()
  const write=msg=>output.write(JSON.stringify(msg)+'\n')
  pipe.notify=(method,params)=>write({method,params})
  createInterface({input}).on('line',async line=>{
    const {id,method,params}=JSON.parse(line)
    if(!id)return
    const result=method==='initialize'?{}:await pipe.rpc(method,params)
    write({id,result})
  })
  return {stdin:input,stdout:output,on(){}}
}
function instance(env,pipe,request){
  let app
  const shim={createServer(fn){app=http.createServer(fn);apps.push(app);return {listen(){}}}}
  evaluate(shim,()=>mockSpawn(pipe),createInterface,timingSafeEqual,{env,exit(){throw Error('unexpected exit')}},request)
  return app
}
const lab=await webLab()
try{
  const routes=[],env={ROLE:'router',ORIGIN:origin},urls=[]
  for(const [index,w] of lab.workers.entries()){
    const name=index?'clay':'jonas'
    const secret=randomBytes(32).toString('hex')
    env[name.toUpperCase()+'_SECRET']=secret
    urls.push(await listen(instance({SECRET:secret,ROLE:'worker'},w.pipe)))
    routes.push({base:w.base,host:name+'-private',user:w.user})
  }
  env.ROUTES=JSON.stringify(routes)
  const router=instance(env,null,async(url,opts)=>{
    const index=routes.findIndex(route=>url===origin+route.base+'.accounts')
    if(index!==-1)return Response.json([{me:lab.workers[index].cookie===opts.headers.cookie,username:routes[index].user}])
    const n=routes.findIndex(route=>url==='http://'+route.host+':8080/')
    assert(n>=0)
    return fetch(urls[n],opts)
  })
  lab.router.removeAllListeners('request')
  lab.router.on('request',router.listeners('request')[0])
  for(const w of lab.workers){
    const p=await lab.pageFor(w)
    // The fixture loads its profile asynchronously before mounting the panel.
    await p.locator('#sb-codex #refresh:enabled').waitFor({state:'attached'})
    assert.equal(await p.locator('main[data-next]').count(),0)
    assert(await p.locator('#studio2').isHidden())
    assert(await p.locator('section textarea').isEnabled())
    w.pipe.answers.push({text:'V1_PANEL_OK'})
    await send(p,'legacy fixture')
    await idle(p)
    assert((await p.locator('#log').textContent()).includes('V1_PANEL_OK'))
    w.pipe.answers.push({text:'flowchart TD\n A --> B'})
    const reply=await p.evaluate(async()=>{
      const tool=await import('./.fs/Library/Jonas/codex-tools.js')
      return tool.askCodex(client,'Return one flowchart','synthetic request')
    })
    assert(reply.startsWith('flowchart TD'))
    assert.equal(w.pipe.total,2)
    assert(w.pipe.calls.filter(c=>c.method==='thread/start').every(c=>c.p.ephemeral))
    assert.equal((await lab.call(w,{action:'status',user:'wrong'})).status,403)
    console.log('PASS v1 router and worker, new panel fallback, Codex tool, identity, ephemeral',w.theme)
  }
  assert.deepEqual(lab.errors,[])
}finally{
  for(const app of apps){if(app.listening){app.closeAllConnections();app.close()}}
  await lab.close()
}
