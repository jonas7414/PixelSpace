import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {checkDual} from './dual_ui.mjs'
const roots=new Map()
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
}
export async function checkHub(p,open,pack,{secondDevice}){
  const root=roots.get(pack)
  const prefix='jonas.'+(pack==='KnowledgeBase'?'PixelSpace':pack)+'.workspace.v1.'
  const read=(page,key)=>page.evaluate(key=>client.clientSystem.localSyscall('clientStore.get',[key]),prefix+key)
  const write=(page,key,value)=>page.evaluate(args=>client.clientSystem.localSyscall('clientStore.set',args),[prefix+key,value])
  const invoke=page=>page.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: Continue workspace']))
  const dialog=page=>page.locator('#jsd-continuity[open]')
  const act=(page,action)=>dialog(page).locator('[data-action="'+action+'"]').first().click()
  const preview=page=>dialog(page).locator('[data-preview]').filter({hasText:'Test'}).waitFor()
  const done=page=>dialog(page).getByText(/重新整理後套用/).first().waitFor()
  await p.context().addInitScript(()=>{
    const fetcher=window.fetch.bind(window)
    window.fetch=(input,init)=>typeof input==='string'&&input.startsWith('/public/share/')?
      Promise.resolve(Response.json({links:[]})):fetcher(input,init)
  })
  await write(p,'stars',['Other.md'])
  await write(p,'tabs',['Test.md','Other.md'])
  await write(p,'tabPins',['Other.md'])
  await write(p,'tools.v1',{motion:'light',uiStyle:'minimal'})
  await p.evaluate(()=>{const v=client.editorView;v.dispatch({selection:{anchor:3}})})
  await invoke(p)
  await dialog(p).locator('input[name=label]').fill('Desk')
  await act(p,'save')
  await dialog(p).locator('[data-action=restore]').first().waitFor()
  await act(p,'close')
  await write(p,'stars',[])
  await invoke(p)
  await act(p,'restore')
  await preview(p)
  await act(p,'apply')
  await done(p)
  assert.deepEqual(await read(p,'stars'),['Other.md'])
  await act(p,'close')
  console.log(pack,'local desk, explicit preview and restore PASS')
  await p.evaluate(()=>{
    const v=client.editorView
    v.dispatch({selection:{anchor:3}})
    v.scrollDOM.scrollTop=Math.round(v.scrollDOM.scrollHeight/2)
  })
  await p.waitForFunction(()=>client.editorView.visibleRanges[0].from>1000)
  const visible=await p.evaluate(()=>{
    const v=client.editorView,rect=v.scrollDOM.getBoundingClientRect()
    return {head:v.state.selection.main.head,
      from:v.lineBlockAtHeight(Math.max(0,rect.top-v.documentTop)).from,
      to:v.lineBlockAtHeight(rect.bottom-v.documentTop).to}
  })
  assert.equal(visible.head,3)
  assert(visible.from>1000)
  await invoke(p)
  await dialog(p).locator('input[name=label]').fill('Away')
  p.once('dialog',d=>d.accept())
  await act(p,'send')
  await p.waitForFunction(()=>/^[0-9a-f]{32}$/.test(document.querySelector('#jsd-continuity input[name=code]')?.value))
  const code=await dialog(p).locator('input[name=code]').inputValue()
  await act(p,'close')
  const folder=path.join(root,'WorkspaceTransfers')
  const names=fs.readdirSync(folder)
  assert.equal(names.length,1)
  assert.match(names[0],/^[a-f0-9]{64}\.json$/)
  const packet=fs.readFileSync(path.join(folder,names[0]),'utf8')
  assert(!packet.includes(code)&&!packet.includes('Other.md')&&!packet.includes('Away'))
  await secondDevice(async q=>{
    await write(q,'tools.v1',{limit:42,uiStyle:'classic'})
    await invoke(q)
    await dialog(q).locator('input[name=code]').fill(code)
    await act(q,'receive')
    await preview(q)
    assert.equal((await read(q,'tools.v1')).uiStyle,'classic')
    assert(await dialog(q).evaluate(d=>d.scrollWidth<=d.clientWidth+1))
    await write(q,'tools.v1',{limit:43,uiStyle:'classic'})
    await act(q,'apply')
    await dialog(q).getByText(/操作未確認/).waitFor()
    assert.deepEqual(await read(q,'tools.v1'),{limit:43,uiStyle:'classic'})
    await act(q,'receive')
    await preview(q)
    await q.evaluate(()=>{
      const original=window.fetch.bind(window)
      window.fetchBeforeDrift=original
      window.fetch=async(input,options)=>{
        const response=await original(input,options)
        if(new URL(input,document.baseURI).pathname.endsWith('/.fs/Test.md')){
          const headers=new Headers(response.headers)
          headers.set('ETag','"sha256:'+('0'.repeat(64))+'"')
          window.driftSeen=true
          return new Response(response.body,{status:response.status,headers})
        }
        return response
      }
    })
    await act(q,'apply')
    await dialog(q).getByText(/操作未確認/).waitFor()
    assert(await q.evaluate(()=>{window.fetch=window.fetchBeforeDrift;return window.driftSeen}))
    assert.deepEqual(await read(q,'tools.v1'),{limit:43,uiStyle:'classic'})
    await act(q,'receive')
    await preview(q)
    await act(q,'apply')
    await done(q)
    assert.deepEqual(await read(q,'stars'),['Other.md'])
    assert.deepEqual(await read(q,'tabPins'),['Other.md'])
    assert.deepEqual(await read(q,'tabs'),['Test.md','Other.md'])
    const prefs=await read(q,'tools.v1')
    assert.equal(prefs.limit,43)
    assert.equal(prefs.uiStyle,'minimal')
    await act(q,'resume')
    await q.waitForFunction(range=>client.currentName()==='Test'&&
      client.editorView.state.selection.main.head>=range.from&&client.editorView.state.selection.main.head<=range.to,visible)
    assert(await q.evaluate(()=>client.editorView.state.selection.main.head!==3))
    await q.reload()
    await q.waitForFunction(()=>window.client?.fullIndexCompleted&&document.querySelector('.ps-save-status'),null,{timeout:60000})
    assert.deepEqual(await read(q,'stars'),['Other.md'])
  })
  console.log(pack,'second device, encrypted transfer, mobile preview, resume, reload PASS')
  const {left,right}=await checkDual(p,pack)
  const until=Date.now()+60000
  for(;;){
    const a=fs.readFileSync(path.join(root,'Test.md'),'utf8')
    const b=fs.readFileSync(path.join(root,'Other.md'),'utf8')
    if(a.includes(left)&&b.includes(right)){
      assert(!a.includes(right)&&!b.includes(left))
      break
    }
    assert(Date.now()<until,'dual note writes not found')
    await pause(150)
  }
  console.log(pack,'independent dual editor writes confirmed on disk PASS')
}
