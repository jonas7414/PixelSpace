// Only the model is scripted. Exercise the real relay, JSON-RPC protocol,
// tool validation, event stream and turn lifecycle with synthetic input.
import {createConnection} from 'node:net'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

export function enablePages(parent){
  parent.pageRuns=[]
  parent.ledger=[]
  parent.pageClients=0
  parent.scoped=args=>{
    const readArg=k=>JSON.parse(args.find(s=>s.startsWith('mcp_servers.note_studio.'+k+'=')).split('=').slice(1).join('='))
    const socket=createConnection(readArg('args').at(-1))
    const input=createInterface({input:socket})
    socket.once('close',()=>input.close())
    const replies=input[Symbol.asyncIterator]()
    let id=0,list
    const write=msg=>socket.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')
    async function rpc(method,params){
      write({id:++id,method,params})
      const next=await replies.next()
      if(next.done)throw Error('Relay closed')
      const msg=JSON.parse(next.value)
      assert.equal(msg.id,id)
      assert(msg.result)
      return msg.result
    }
    const call=(name,args)=>rpc('tools/call',{name,arguments:args})
    const tool=async(name,args={})=>{
      const result=await call(name,args)
      const data=JSON.parse(result.content[0].text)
      assert(!result.isError)
      return data
    }
    parent.pageClients++
    socket.once('close',()=>parent.pageClients--)
    const scope={
      args,
      disconnect(){socket.destroy()},
      async rpc(method,p){
        if(method==='account/read')return parent.rpc(method,p)
        if(method==='thread/start'){
          assert.equal(p.approvalPolicy,'never')
          assert.equal(p.sandbox,'read-only')
          assert.equal(p.ephemeral,true)
          await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{}})
          write({method:'notifications/initialized'})
          list=(await rpc('tools/list',{})).tools
          assert.deepEqual(list.map(t=>t.name),readArg('enabled_tools'))
          return {thread:{id:randomUUID()}}
        }
        if(method==='mcpServerStatus/list')return {data:[{name:'note_studio',tools:Object.fromEntries(list.map(t=>[t.name,t]))}]}
        if(method==='mcpServer/tool/call')return call(p.tool,p.arguments)
        assert.equal(method,'turn/start')
        const record={offered:list.map(t=>t.name),prompt:p.input[0].text}
        parent.ledger.push(record)
        const fn=parent.pageRuns.shift()
        assert(fn,'Missing synthetic tool script')
        const answer=await fn(tool,record)
        const id=randomUUID(),data={threadId:p.threadId,turnId:id}
        if(answer!==null)queueMicrotask(()=>{
          scope.notify('item/completed',{...data,item:{type:'agentMessage',text:answer||'Synthetic response'}})
          scope.notify('turn/completed',{threadId:p.threadId,turn:{id,status:'completed'}})
        })
        return {turn:{id}}
      }
    }
    return scope
  }
}
export function proposeDiagram({number=2,expected,content}){
  return async(tool,record)=>{
    const {blocks}=await tool('note_outline',{kind:'flowchart'})
    assert.equal(blocks.length,2)
    const {ref}=blocks.find(b=>b.number===number)
    const b=await tool('read_block',{ref})
    assert.equal(b.text,expected)
    record.ref=ref
    record.text=b.text
    const result=await tool('propose_patch',{ref,op:'replace',content})
    assert.equal(result.status,'pending_preview')
    return 'Test diagram'
  }
}