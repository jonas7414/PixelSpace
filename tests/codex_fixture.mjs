// Browser-only stub for isolated theme tests. No model and no installed AI plug.
export async function installCodexFixture(page){
  if(new URL(page.url()).hostname!=='127.0.0.1')throw Error('Loopback required')
  await page.evaluate(()=>{
    if(window.testCodexBridge)return
    window.testCodexBridge=true
    const send=window.fetch.bind(window)
    const sys=window.client.clientSystem
    const native=sys.localSyscall.bind(sys)
    sys.localSyscall=(key,args)=>key==='system.getProfile'?Promise.resolve({username:'synthetic'}):native(key,args)
    window.fetch=async(url,options)=>{
      if(typeof url!=='string'||!url.endsWith('/.codex-studio'))return send(url,options)
      const {user,action,prompt,binding}=JSON.parse(options.body)
      const base=new URL(document.baseURI).pathname
      if(url!==base+'.codex-studio'||user!=='synthetic'||options.redirect!=='error'||
        options.credentials!=='same-origin'||options.headers['X-Studio']!=='1')throw Error('invalid routing')
      const identity={base,user,email:'fixture@example.invalid',ready:true,version:2,binding:'fixture'}
      if(action==='status')return Response.json(identity)
      if(action!=='ask'||binding!=='fixture')throw Error('invalid action')
      const data=JSON.parse(prompt.split('\n').at(-1))
      const result=await window.codexReply({instruction:prompt,input:data.input})
      return Response.json({...identity,answer:result.response})
    }
  })
}
