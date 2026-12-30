// Same-origin POSTs only. A reconnect subscribes to the original request.
// Never replay a turn, a grant, an attachment or a note edit on a timeout.
function studioTransport(owner) {
  const controller=new AbortController()
  const alive=()=>valid()&&!controller.signal.aborted
  const reasons={
    busy:'另一個要求正在處理，請稍後重試。',
    stale:'這段對話已變更。請從紀錄重開，草稿已保留。',
    model:'模型或推理選項已變更，請更新清單後重選。',
    generation:'模型未完成回覆。可切換模型，原訊息已保留。',
    image_unavailable:'未收到可用的 PNG。可修改描述後重試。',
    missing:'找不到此筆紀錄，或暫存回覆已到期。請查看對話紀錄。',
    temporary_expired:'臨時對話已到期。請開啟新的臨時對話。',
    timeout:'本次回覆逾時。請縮小範圍後再試。',
    rpc_timeout:'模型服務逾時。請先確認紀錄再重試。',
    too_long:'內容過長。請分段或只選取需要的文字。',
    storage:'儲存對話失敗。請確認可用空間及紀錄狀態。',
    page_scope:'授權區塊格式或大小不符，請縮小範圍。',
    page_tools:'頁面 MCP 未就緒，請檢查連線。',
    page_unread:'模型未讀取授權內容，沒有產生提案。請說明要讀取哪一段。',
    unsupported:'目前的 Codex 不支援這個操作。',
  }
  function fail(code) {
    if(!alive())throw new NoteError('面板已關閉。')
    if(code==='identity'||code==='denied'){
      forget()
      ready=false
      account=''
      $('summary').textContent='登入狀態已變更'
      details.open=true
      controls()
      throw new NoteError('登入身分或綁定已變更，請重新檢查。')
    }
    throw new NoteError(reasons[code]||'服務暫時無法使用。請先確認紀錄再重試。')
  }
  function verify(data){
    if(!alive()||data.version!==2||!data.ready||data.user!==user||data.base!==base||
      data.binding!==owner||data.email!==account)fail('identity')
    return data
  }
  async function post(action,fields={},stream=false,signal){
    if(!alive())fail('identity')
    const streamLimit=action==='watch'||fields.noteEdit?675000:255000
    const signals=[controller.signal,AbortSignal.timeout(stream?streamLimit:35000)]
    if(signal)signals.push(signal)
    const r=await fetch(base+'.codex-studio',{method:'POST',
      headers:{'Content-Type':'application/json','X-Studio':'1'},
      redirect:'error',credentials:'same-origin',cache:'no-store',signal:AbortSignal.any(signals),
      body:JSON.stringify({...fields,action,user,binding:owner})})
    if(!r.ok){
      if([401,403].includes(r.status))fail('identity')
      const err=await r.json().catch(()=>({}))
      if(stream&&r.status>=500)throw Error('stream')
      fail(err.error)
    }
    if(stream)return r
    try{return verify(await r.json())}catch(e){if(e instanceof NoteError)throw e;fail('offline')}
  }
  async function consume(action,body,update) {
    const wait=new AbortController()
    let watchdog
    const arm=()=>{
      clearTimeout(watchdog)
      watchdog=setTimeout(()=>wait.abort(),22000)
    }
    let reader
    try{
      arm()
      const r=await post(action,body,true,wait.signal)
      if(!r.headers.get('content-type')?.startsWith('application/x-ndjson'))throw Error('stream')
      reader=r.body.getReader()
      const decoder=new TextDecoder()
      let rest='',hello=false
      while(alive()){
        const {done,value}=await reader.read()
        if(done)break
        arm()
        rest+=decoder.decode(value,{stream:true})
        if(rest.length>1100000)throw Error('size')
        const lines=rest.split('\n')
        rest=lines.pop()
        for(const line of lines){
          if(!line)continue
          const e=JSON.parse(line)
          if(!hello){
            if(e.type!=='hello')fail('identity')
            verify(e)
            hello=true
          }else if(e.type!=='ping'){
            if(!alive()||e.request!==body.request)fail('identity')
            if(e.type==='done')return e
            update(e)
          }
        }
      }
      throw Error('incomplete')
    }finally{
      clearTimeout(watchdog)
      if(reader)await reader.cancel().catch(()=>{})
    }
  }
  async function generate(fields,update,resume=false){
    const ref={request:fields.request}
    for(let n=0;n<2;n++){
      try{
        if(n||resume)return await consume('watch',ref,update)
        return await consume('turn',fields,update)
      }catch(e){
        if(e instanceof NoteError||!alive())throw e
        notice.textContent='正在接回原本的回覆…'
      }
    }
    // Handles intermediaries with no readable stream. State is scoped like watch.
    const until=Date.now()+(fields.noteEdit?660000:210000)
    while(alive()&&Date.now()<until){
      let state
      try{state=(await post('state',ref)).event}
      catch(e){if(e instanceof NoteError||!alive())throw e}
      if(state){
        if(state.request!==ref.request)fail('identity')
        if(state.type==='done')return state
        update(state)
      }
      await new Promise(resolve=>setTimeout(resolve,1250))
    }
    fail('timeout')
  }
  // A page switch or F5 can abort the stream itself. An independent, small
  // keepalive only requests cancellation. Never replay a turn or a write.
  function cancelPage(request){
    fetch(base+'.codex-studio',{method:'POST',keepalive:true,redirect:'error',cache:'no-store',
      credentials:'same-origin',headers:{'Content-Type':'application/json','X-Studio':'1'},
      body:JSON.stringify({action:'stop',request,user,binding:owner})}).then(r=>{
        if(!r.ok&&r.status!==404&&alive())notice.textContent='尚未確認停止，請檢查連線。'
      },()=>{if(alive())notice.textContent='尚未確認停止，請檢查連線。'})
  }
  return {owner,post,generate,alive,fail,cancelPage,close:()=>controller.abort()}
}
