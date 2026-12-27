// Offline fixtures. All identities, documents and message bodies are synthetic.
import http from 'node:http'
import {once} from 'node:events'
import {randomBytes,randomUUID} from 'node:crypto'
import {Studio} from '../server/session.mjs'
import {StudioStore} from '../server/store.mjs'
import {createStudioServer} from '../server/http.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import {deflateSync,crc32} from 'node:zlib'

const b32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(tag,bytes){
  const data=Buffer.concat([Buffer.from(tag),bytes])
  return Buffer.concat([b32(bytes.length),data,b32(crc32(data))])
}
export const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([b32(1),b32(1),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(Buffer.from([0,0,120,155]))),chunk('IEND',Buffer.alloc(0))]).toString('base64')
export const catalog=[
  {id:'mock-one',displayName:'Fixture 1',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:['low','medium','high']},
  {id:'mock-two',displayName:'Fixture 2',supportedReasoningEfforts:[{reasoningEffort:'high'},{reasoningEffort:'xhigh'}],defaultReasoningEffort:'high'},
  {id:'mock-hidden',hidden:true}]
export class TestPipe {
  constructor(){
    this.uid=randomUUID()
    this.calls=[]
    this.timers=new Set()
    this.models=catalog
    this.delay=24
    this.first=2
    this.logged=true
    this.answers=[]
    this.chunks=[]
    this.started=[]
    this.total=0
  }
  after(ms,fn){
    const timer=setTimeout(()=>{this.timers.delete(timer);fn()},ms)
    this.timers.add(timer)
  }
  close(){for(const timer of this.timers)clearTimeout(timer);this.timers.clear()}
  async rpc(method,p){
    if(method!=='account/read')this.calls.push({method,p})
    if(this.offline)throw Error('disconnected')
    if(method==='account/read')return {userId:this.uid,account:this.logged?{type:'chatgpt',email:'owner@example.invalid',workspaceName:'sandbox'}:null}
    if(method==='account/logout'){this.logged=false;return {}}
    if(method==='account/login/start'){this.logged=true;return {userCode:'demo',verificationUrl:'https://auth.openai.com'}}
    if(method==='model/list'){
      if(this.catalogDelay)await delay(this.catalogDelay)
      return {data:this.models}
    }
    if(method==='thread/start'||method==='thread/resume'){
      if(this.setupDelay)await delay(this.setupDelay)
      return {thread:{id:p.threadId||randomUUID()}}
    }
    if(method==='thread/unsubscribe'||method==='thread/delete')return {}
    if(method==='turn/interrupt'){
      this.close()
      this.after(1,()=>this.notify('turn/completed',{threadId:p.threadId,turn:{id:p.turnId,status:'interrupted'}}))
      return {}
    }
    if(method==='turn/start'){
      const id=randomUUID(),itemId=randomUUID(),data={threadId:p.threadId,turnId:id,itemId}
      this.total++
      this.started.push(Date.now())
      const chosen=this.answers.shift()??{text:'回覆 '+this.total+' · 只供測試。'}
      const text=chosen.text||'完成'
      const part=chosen.parts||[text.slice(0,3),text.slice(3)]
      const first=()=>{
        this.chunks.push(Date.now())
        this.notify('item/agentMessage/delta',{...data,delta:part[0]})
      }
      if(this.early)first()
      else this.after(this.first,first)
      if(!chosen.hold)this.after(chosen.delay??this.delay,()=>{
        for(const delta of part.slice(1))this.notify('item/agentMessage/delta',{...data,delta})
        if(chosen.png)this.notify('item/completed',{...data,item:{type:'imageGeneration',result:chosen.png}})
        this.notify('item/completed',{...data,item:{type:'agentMessage',phase:'final_answer',text}})
        this.notify('turn/completed',{threadId:p.threadId,turn:{id,status:chosen.status||'completed'}})
      })
      return {turn:{id}}
    }
    throw Error('unknown RPC method')
  }
}
export async function listen(server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return 'http://127.0.0.1:'+server.address().port
}
export const origin='https://studio.example.invalid'
export async function lab({account,userOverride}={}){
  const routes=[],workers=[],secrets={}
  let denied=false
  for(const [base,defaultUser,host,id] of [['/jonas-notes/','demo-a','mock-a','example-a'],['/clay-notes/','demo-b','mock-b','example-b']]){
    const user=userOverride||defaultUser
    const secret=randomBytes(32).toString('hex')
    const pipe=new TestPipe()
    const store=new StudioStore()
    const studio=new Studio({pipe,store,images:true,timeout:8500})
    const server=createStudioServer({role:'worker',secret,studio})
    const url=await listen(server)
    secrets[host]=secret
    routes.push({host,base,user})
    workers.push({base,user,host,id,server,url,pipe,store,studio,cookie:'lab='+randomUUID()})
  }
  const request=async(url,options)=>{
    if(url.startsWith(origin)){
      if(account)return account(url.slice(origin.length),options)
      const match=workers.find(w=>w.cookie===options.headers.cookie&&url===origin+w.base+'.accounts')
      return Response.json(match&&!denied?[{me:true,username:match.user}]:[])
    }
    const match=workers.find(w=>url==='http://'+w.host+':8080/')
    if(!match)throw Error('Non-fixture target')
    return fetch(match.url,options)
  }
  const router=createStudioServer({role:'router',origin,secrets,routes,request})
  const address=await listen(router)
  const call=(w,body,headers={},path=w.base)=>fetch(address+path+'.codex-studio',{
    method:'POST',headers:{'Content-Type':'application/json','X-Studio':'1',origin,cookie:w.cookie,...headers},
    body:JSON.stringify({user:w.user,...body})})
  const close=()=>{
    router.closeAllConnections();router.close()
    for(const {pipe,store,server,studio} of workers){
      clearTimeout(studio.sleepTimer)
      pipe.close()
      server.closeAllConnections()
      server.close()
      store.close()
    }
  }
  return {workers,call,router,close,deny:v=>{denied=v}}
}
