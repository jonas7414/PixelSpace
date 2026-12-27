// Run the packaged installation probe against the real loopback HTTP worker.
// The account, CLI, CA check and two external HTTPS responses are fixtures.
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {StudioStore} from '../server/store.mjs'
import {listen,TestPipe} from './fixture.mjs'
import {enablePages} from './page-fixture.mjs'

const script=readFileSync(0,'utf8')
const versions=[process.argv[2],process.argv[3]]
for(const [index,kit] of versions.entries()){
  const {runtime}=await import(pathToFileURL(resolve(kit,'server.mjs')))
  for(const bound of [false,true]){
    const pipe=new TestPipe(),store=new StudioStore()
    const env={ROLE:'worker',STUDIO_IMAGES:'1',SECRET:randomBytes(32).toString('hex')}
    pipe.logged=bound
    enablePages(pipe)
    const app=runtime(env,{pipe,store})
    const local=await listen(app)
    const calls=[]
    let data
    const processFixture={env}
    try{
      await runInNewContext(script,{
        process:processFixture,AbortSignal,
        require:name=>{
          if(name==='node:assert/strict')return assert
          assert.equal(name,'node:fs')
          return {statSync:()=>({size:1})}
        },
        console:{log:body=>{data=JSON.parse(body)}},
        fetch:(url,opt)=>{
          if(url==='http://127.0.0.1:8080/'){
            calls.push(JSON.parse(opt.body).action)
            return fetch(local+'/',opt)
          }
          assert(['https://auth.openai.com/','https://chatgpt.com/'].includes(url))
          return Promise.resolve(new Response('fixture'))
        }
      })
      assert(!processFixture.exitCode)
      assert.deepEqual(calls,index&&bound?['status','pageCheck']:['status'])
      assert.equal(data.bound,bound)
      assert.equal(data.page,!!index)
      assert.equal(!!data.probed,!!index&&bound)
      assert.equal(data.version,2)
      assert.equal(pipe.ledger.length,0)
      assert.equal(pipe.total,0)
    }finally{
      const closed=once(app,'close')
      app.close()
      app.closeAllConnections()
      await closed
      pipe.close()
    }
  }
}
console.log('PASS packaged worker HTTP probe before/after, bound/unbound, no model calls')
