import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
export function addHubFixtures(write,pack,fence,root){
  fs.mkdirSync(path.join(root,'Ready'))
  write('Ready/A.md','archive '+pack)
  write('Ready/B.md','second '+pack)
}
export async function checkHub(p,open,pack,{offlineEdit,setOffline}){
  const cmd=name=>p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',[name]),name)
  const hub=p.locator('dialog.jwh[open]')
  const click=(root,text)=>root.getByText(text,{exact:true}).click()
  const safety=async()=>{
    await cmd('Workspace: Sync and History')
    await hub.getByText('復原中心',{exact:true}).waitFor()
    assert.equal(await hub.getByText('本頁版本與還原',{exact:true}).count(),pack==='KnowledgeBase'?1:0)
    assert.equal(await hub.getByText('回收桶與還原預覽',{exact:true}).count(),1)
  }
  await safety()
  await click(hub,'核對中斷的歸檔')
  const tools=p.locator('#jsd-tools[open]')
  await tools.getByText(/沒有未確認/).waitFor()
  await click(tools,'關閉')
  await cmd('Workspace: Archive folder')
  await tools.getByPlaceholder('來源資料夾').fill('Ready')
  await tools.getByPlaceholder('目標資料夾').fill('Moved')
  await click(tools,'預覽搬移')
  await tools.locator('.jsd-list p').first().waitFor()
  await click(tools,'確認整批搬移')
  await p.locator('.sb-prompt-buttons button').filter({hasText:'Cancel'}).click()
  await safety()
  await click(hub,'核對中斷的歸檔')
  await tools.getByText(/僅來源.*Ready\/A/).waitFor()
  assert.equal(await tools.locator('.jsd-list p').count(),2)
  p.once('dialog',d=>d.accept())
  await click(tools,'清除檢查紀錄')
  await tools.getByText(/沒有未確認/).waitFor()
  await click(tools,'關閉')
  console.log(pack,'archive cancel, inspect, clear PASS')
  await p.setViewportSize({width:390,height:844})
  const hash=name=>createHash('sha256').update(name).digest('hex')
  await p.evaluate(({slug,live,snapshot})=>{
    const original=window.fetch.bind(window)
    window.revoked=[]
    window.fetch=async(input,options)=>{
      if(typeof input!=='string'||!input.startsWith('/public/share/'))return original(input,options)
      const d=JSON.parse(options.body)
      if(d.space!==slug)throw Error('scope')
      const id='1'.repeat(64),expires=Math.floor(Date.now()/1000)+1000
      if(input.endsWith('/active'))return Response.json({links:[{id,note:live,revision:1}]})
      if(input.endsWith('/list'))return Response.json({links:d.note===live?[{id,expires,live:true}]:
        d.note===snapshot?[{id:'2'.repeat(64),expires,live:false}]:[]})
      if(input.endsWith('/revoke')&&d.note===live&&d.id===id){window.revoked.push(id);return Response.json({})}
      throw Error('unexpected')
    }
  },{slug:pack==='KnowledgeBase'?'jonas-notes':'clay-notes',live:hash('live-v2\0Test'),snapshot:hash('Other')})
  await safety()
  await click(hub,'我的分享')
  const shares=p.locator('#jsd-shares[open]')
  await shares.locator('input[name=path]').fill('Other')
  await shares.locator('[data-action=lookup]').click()
  await shares.locator('article').filter({hasText:'Other'}).waitFor()
  const revoke=shares.locator('article').filter({hasText:'Test'}).locator('button')
  p.once('dialog',d=>d.dismiss())
  await revoke.click()
  assert.deepEqual(await p.evaluate(()=>window.revoked),[])
  p.once('dialog',d=>d.accept())
  await revoke.click()
  await revoke.waitFor({state:'hidden'})
  assert.equal(await p.evaluate(()=>window.revoked.length),1)
  assert(await shares.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await click(shares,'關閉')
  console.log(pack,'personal live, snapshot, cancel and revoke PASS')
  await offlineEdit('Safety '+pack)
  await safety()
  await click(hub,'同步與離線管理')
  const dialog=p.locator('dialog.jsd[open]')
  const field=dialog.locator('input[data-path]')
  await dialog.locator('button[data-action=scan]').click().catch(async error=>{
    console.log('offline tool state',await p.evaluate(()=>[...document.querySelectorAll('dialog[open],.sb-notification')].map(x=>x.innerText.slice(0,400))))
    throw error
  })
  await dialog.getByText(/請逐檔核對/).waitFor()
  await field.fill('Test.md')
  await dialog.locator('button[data-action=verify]').click()
  await dialog.locator('[data-path="Test.md"][data-state=verified]').waitFor()
  await field.fill('Ready/')
  p.once('dialog',d=>d.accept())
  await dialog.locator('button[data-action=pin]').click()
  await dialog.locator('[data-pin="Ready/A.md"]').waitFor()
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await click(dialog,'關閉')
  await setOffline(true)
  try{
    await cmd('Workspace: Offline center')
    const copy=dialog.locator('[data-pin="Ready/A.md"]')
    await copy.locator('[data-action=read]').click()
    await dialog.getByText('archive '+pack,{exact:true}).waitFor()
    p.once('dialog',d=>d.accept())
    await copy.locator('[data-action=remove]').click()
    await copy.waitFor({state:'hidden'})
    assert.equal(await dialog.locator('pre').count(),0)
    await dialog.locator('[data-pin="Ready/B.md"]').waitFor()
    await click(dialog,'關閉')
  }finally{await setOffline(false)}
  console.log(pack,'mobile, reconnect, scan, verify, offline folder read and removal PASS')
}
