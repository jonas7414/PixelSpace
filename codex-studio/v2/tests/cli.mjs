// Only the Codex CLI and a loopback Responses test double. No real account.
import http from 'node:http'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {AppServer} from '../server/pipe.mjs'
import {StudioStore} from '../server/store.mjs'
import {Studio} from '../server/session.mjs'
import {randomUUID} from 'node:crypto'
const root=await mkdtemp(join(tmpdir(),'studio-protocol-'))
const cwd=join(root,'work'),home=join(root,'codex')
await Promise.all([mkdir(cwd),mkdir(home)])
let count=0,contexts=[],started,capabilities=[],format
const draft=JSON.stringify({content:'長篇筆記與引號 "範例"\n'.repeat(1500)})
const origin=http.createServer(async(req,res)=>{
  if(!req.url.startsWith('/v1/responses')){res.writeHead(404);res.end();return}
  const parts=[]
  for await (const chunk of req) parts.push(chunk)
  const raw=Buffer.concat(parts)
  const text=req.headers['content-encoding']==='zstd'?(await import('node:zlib')).zstdDecompressSync(raw).toString():raw.toString()
  const request=JSON.parse(text)
  const offered=(request.tools||[]).map(t=>t.name||t.type)
  capabilities.push(offered)
  count++
  contexts.push(JSON.stringify(request.input))
  format=request.text?.format
  const id='resp_'+count,status='completed',msg=contexts.at(-1).includes('LONG_DRAFT')?draft:'answer #'+count
  const item={id:'msg_'+count,type:'message',role:'assistant',status,content:[{type:'output_text',text:msg,annotations:[]}]}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
  function event(type,data){res.write('event: '+type+'\ndata: '+JSON.stringify({type,...data})+'\n\n')}
  event('response.created',{response:{id,status:'in_progress',object:'response',output:[]}})
  event('response.output_item.added',{output_index:0,item:{...item,content:[],status:'in_progress'}})
  event('response.output_text.delta',{output_index:0,content_index:0,item_id:item.id,delta:msg})
  if(contexts.at(-1).includes('TEST_STOP')&&started){started();return}
  event('response.output_item.done',{output_index:0,item})
  event('response.completed',{response:{id,status,object:'response',output:[item],
    usage:{input_tokens:12,output_tokens:8,total_tokens:20}}})
  res.end()
})
origin.listen(0,'127.0.0.1')
await once(origin,'listening')
const base='http://127.0.0.1:'+origin.address().port+'/v1'
let pipe,studio,store
const httpProxy='http://127.0.0.1:1'
function connect(){
  const args=['model_provider="test-fixture"','model="gpt-5"','model_providers.test-fixture.name="Test"',
    'model_providers.test-fixture.base_url="'+base+'"','model_providers.test-fixture.wire_api="responses"',
    'model_providers.test-fixture.supports_websockets=false','analytics.enabled=false',
    'check_for_update_on_startup=false'].flatMap(s=>['-c',s])
  pipe=new AppServer({home,cwd,args,env:{HOME:root,HTTP_PROXY:httpProxy,HTTPS_PROXY:httpProxy,NO_PROXY:'127.0.0.1,localhost'}})
  const rpc=pipe.rpc.bind(pipe)
  pipe.rpc=async(method,params)=>{
    if(method==='account/read')return {userId:'fixture',account:{type:'chatgpt',email:'user@example.invalid'}}
    try{return await rpc(method,params)}catch(e){console.log('RPC',method,e.code);throw e}
  }
  store=new StudioStore(home)
  studio=new Studio({pipe,store,cwd,timeout:18000,images:true})
}
function close(){
  clearTimeout(studio.sleepTimer)
  pipe.disconnect()
  store.close()
}
const user=['/demo/','demo']
let t
async function turn(text,last,image=false){
  const request=randomUUID()
  const body={action:'turn',binding:t.binding,model:'',effort:'',kind:'chat',request,question:text,prompt:text,
    chat:last?.chat,revision:last?.pos||0,image}
  if(text==='LONG_DRAFT')Object.assign(body,{kind:'note',noteEdit:'draft'})
  const events=[]
  let finish
  const done=new Promise(resolve=>{finish=resolve})
  await studio.handle(user,body,(_,listen)=>listen(e=>{
    events.push(e.type)
    if(e.type==='done')finish(e)
  }))
  if(text==='TEST_STOP'){
    await waiting
    await studio.handle(user,{action:'stop',request,binding:t.binding})
  }
  const result=await done
  console.log('Turn',text,result.status,result.code||'-',events.join(','))
  if(image){assert.equal(result.code,'image_unavailable');return result}
  if(text!=='TEST_STOP') {
    assert.equal(result.status,'completed')
    assert.equal(result.answer,text==='LONG_DRAFT'?draft:'answer #'+count)
    assert(events.includes('delta'))
  }else assert.equal(result.status,'interrupted')
  return result
}
let waiting
try{
  connect()
  t=await studio.handle(user,{action:'status',studio:2})
  const models=await studio.handle(user,{action:'models',binding:t.binding})
  console.log('Catalog size',models.models.length)
  const first=await turn('DEMO_ALPHA')
  assert.equal(pipe.images,false)
  const next=await turn('DEMO_BETA',first)
  assert(contexts.at(-1).includes('DEMO_ALPHA'))
  await studio.unload()
  close()
  connect()
  t=await studio.handle(user,{action:'status',studio:2,restore:true})
  assert.equal(t.turns.length,2)
  const third=await turn('DEMO_GAMMA',next)
  assert(contexts.at(-1).includes('DEMO_ALPHA'))
  assert(contexts.at(-1).includes('DEMO_BETA'))
  waiting=new Promise(resolve=>{started=resolve})
  const stop=await turn('TEST_STOP',third)
  started=null
  const after=await turn('DEMO_AFTER',stop)
  const withImage=await turn('DEMO_IMAGE',after,true)
  assert.equal(pipe.images,true)
  const again=await turn('DEMO_NORMAL',withImage)
  assert.equal(pipe.images,false)
  console.log('Loopback text tools', [...new Set(capabilities.slice(0,3).flat())])
  assert(capabilities.slice(0,3).every(row=>row.every(name=>name==='message_user')))
  await studio.handle(user,{action:'delete',binding:t.binding,chat:again.chat})
  assert.equal(store.list(t.binding).rows.length,0)
  await turn('LONG_DRAFT')
  assert.equal(format?.type,'json_schema')
  assert.deepEqual(format.schema.required,['content'])
  assert.equal(format.schema.properties.content.type,'string')
  assert.equal(store.list(t.binding).rows.length,0)
  console.log('PASS CLI loopback, resume after restart, cancellation, deletion, structured note draft')
}finally{
  close()
  origin.closeAllConnections()
  origin.close()
  await rm(root,{recursive:true,force:true,maxRetries:4})
}
