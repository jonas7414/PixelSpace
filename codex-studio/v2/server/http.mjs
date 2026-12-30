import http from 'node:http'
import {timingSafeEqual} from 'node:crypto'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {Fault,requireField as check} from './pipe.mjs'

export function identify(accounts,claimed,base,routes){
  if(!Array.isArray(accounts)||typeof claimed!=='string'||!claimed.trim()||claimed==='me')return
  const mine=accounts.filter(a=>a?.me===true)
  if(mine.length!==1||mine[0].username!==claimed)return
  const matches=routes.filter(r=>r.base===base&&r.user===claimed)
  if(matches.length===1&&routes.filter(r=>r.host===matches[0].host).length===1)return matches[0]
}
const headers={'Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'}
const streamType='application/x-ndjson'
function isSecret(value,expected){
  if(typeof value!=='string'||typeof expected!=='string'||expected.length<40)return false
  const a=Buffer.from(value),b=Buffer.from(expected)
  return a.length===b.length&&timingSafeEqual(a,b)
}
function streaming(res,identity,listen) {
  res.writeHead(200,{...headers,'Content-Type':streamType,'X-Accel-Buffering':'no'})
  const write=message=>{
    if(res.destroyed||res.writableEnded)return
    if(res.writableLength>1024*1024){res.destroy();return}
    res.write(JSON.stringify(message)+'\n')
    if(message.type==='done')res.end()
  }
  write({type:'hello',...identity})
  const timer=setInterval(()=>write({type:'ping'}),10000)
  let remove
  const cleanup=()=>{clearInterval(timer); remove?.()}
  res.once('close',cleanup)
  remove=listen(write)
  if(res.writableEnded||res.destroyed)cleanup()
}
async function parse(req){
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    raw+=chunk
    check(raw.length<54000,413,'too_long')
  }
  try{
    const data=JSON.parse(raw)
    check(data&&typeof data==='object'&&!Array.isArray(data))
    return data
  }catch{throw new Fault(400,'invalid')}
}

export function createStudioServer({role,studio,origin,routes=[],secrets={},secret,request=fetch}){
  if(role==='router'){
    check(new URL(origin).origin===origin&&origin.startsWith('https://'))
    for(const route of routes){
      check(/^[a-z0-9-]+$/.test(route.host)&&/^\/[a-zA-Z0-9_-]+\/$/.test(route.base))
      check(Object.hasOwn(secrets,route.host)&&secrets[route.host]?.length>=40)
    }
  }else check(role==='worker'&&secret?.length>=40)
  return http.createServer(async(req,res)=>{
    const send=(status,data={})=>{
      if(res.destroyed||res.writableEnded)return
      res.writeHead(status,{...headers,'Content-Type':'application/json'})
      res.end(JSON.stringify(data))
    }
    try {
      const h=req.headers
      check(req.method==='POST'&&h['content-type']==='application/json',403,'denied')
      if(role==='worker'){
        check(req.url==='/'&&isSecret(h.authorization,secret),403,'denied')
        const body=await parse(req)
        const {base,user}=body
        const legacy=!base&&!user&&['ask','status','login','logout'].includes(body.action)
        check(legacy||(typeof base==='string'&&typeof user==='string'&&!!user),403,'denied')
        const result=await studio.handle([base,user],body,(data,listen)=>streaming(res,{...data,base,user},listen))
        if(!res.headersSent){
          if(legacy){
            // A v1 router forwards only action/prompt and cannot carry the v2
            // binding. Never advertise sessions in this mixed installation.
            const {ready,email,userCode,verificationUrl,answer}=result
            send(200,{ready,email,userCode,verificationUrl,answer})
          }else send(200,result)
        }
        return
      }
      const base=routes.find(r=>r.base+'.codex-studio'===req.url)?.base
      check(base&&h.origin===origin&&h['x-studio']==='1'&&h.cookie,403,'denied')
      const body=await parse(req)
      const {user}=body
      const account=await request(origin+base+'.accounts',{headers:{cookie:h.cookie,accept:'application/json','cache-control':'no-cache'},redirect:'error',signal:AbortSignal.timeout(5000)})
      check(account.ok,403,'denied')
      const route=identify(await account.json(),user,base,routes)
      check(route,403,'denied')
      // Derive the principal exclusively from the verified route.
      const controller=new AbortController()
      res.once('close',()=>controller.abort())
      const longStream=body.action==='watch'||(body.action==='turn'&&body.noteEdit)
      const reply=await request('http://'+route.host+':8080/',{
        method:'POST',headers:{authorization:secrets[route.host],'content-type':'application/json'},
        body:JSON.stringify({...body,base:route.base,user:route.user}),redirect:'error',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(longStream?660000:240000)])
      })
      if(!reply.ok){
        const err=await reply.json().catch(()=>({}))
        return send(reply.status,{error:err.error||'unavailable'})
      }
      if(reply.headers.get('content-type')===streamType){
        res.writeHead(200,{...headers,'Content-Type':streamType,'X-Accel-Buffering':'no'})
        await pipeline(Readable.fromWeb(reply.body),res)
      }else send(200,{...await reply.json(),base,user})
    }catch(e){
      if(res.headersSent){res.destroy();return}
      send(e instanceof Fault?e.status:502,{error:e instanceof Fault?e.code:'unavailable'})
    }
  })
}
