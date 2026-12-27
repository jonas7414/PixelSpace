// Import the real bundled entrypoint and exercise it through loopback only.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'
import {TestPipe,listen,origin} from './fixture.mjs'
import {StudioStore} from '../server/store.mjs'
import assert from 'node:assert/strict'
const {runtime}=await import(pathToFileURL(resolve(process.argv[2])).href)
const secret=()=>randomBytes(32).toString('hex')
const secrets=[secret(),secret()],cookie=secret()
const common={ROLE:'router',JONAS_SECRET:secrets[0],CLAY_SECRET:secrets[1],ORIGIN:origin}
const routes=['jonas','clay'].map((name,i)=>({base:'/'+name+'-notes/',user:'fixture-'+i,host:name+'-private'}))
const endpoints=[]
const apps=[]
const serve=async app=>{apps.push(app);return listen(app)}
try{
  for(const [i,key] of secrets.entries()){
    endpoints.push(await serve(runtime({ROLE:'worker',SECRET:key,STUDIO_IMAGES:i?'1':'0'},
      {pipe:new TestPipe(),store:new StudioStore()})))
  }
  const proxy=await serve(runtime({...common,ROUTES:JSON.stringify(routes)},{request:async(url,opts)=>{
    const i=routes.findIndex(r=>url===origin+r.base+'.accounts')
    if(i!==-1)return Response.json(opts.headers.cookie===cookie?[{me:true,username:routes[i].user}]:[])
    const n=routes.findIndex(r=>url==='http://'+r.host+':8080/')
    assert(n>=0)
    return fetch(endpoints[n],opts)
  }}))
  for(const [i,route] of routes.entries()){
    const body={action:'status',studio:2,user:route.user}
    const get=(more={})=>fetch(proxy+route.base+'.codex-studio',{method:'POST',
      headers:{'Content-Type':'application/json','X-Studio':'1',origin,cookie},body:JSON.stringify({...body,...more})})
    const status=await (await get()).json()
    assert.equal(status.version,2)
    assert.equal(status.images,i===1)
    assert.equal(status.base,route.base)
    assert.equal((await get({user:routes[1-i].user})).status,403)
    const call=await get({action:'turn',question:'fixture',prompt:'fixture',binding:status.binding,
      request:randomUUID(),kind:'chat',model:'mock-one',effort:'low',revision:0})
    assert.equal(call.status,200)
    const result=(await call.text()).trim().split('\n').map(JSON.parse)
    assert.equal(result.at(-1).status,'completed')
    assert.equal((await (await get({restore:true})).json()).turns.length,1)
    const legacy=await fetch(endpoints[i],{method:'POST',headers:{authorization:secrets[i],'Content-Type':'application/json'},body:'{"action":"status"}'})
    const old=await legacy.json()
    assert(old.ready&&!old.version&&!old.binding)
  }
  console.log('PASS bundled ESM, distinct secrets, v1 status, v2 status, v2 stream and restore, image opt-in')
}finally{
  for(const server of apps){server.closeAllConnections();server.close()}
}
