// HUB_TEST=navigation node tests/p1_notes.mjs (disposable loopback Spaces only)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const roots=new Map()
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  fs.mkdirSync(path.join(root,'專案/進度'),{recursive:true})
  fs.mkdirSync(path.join(root,'目錄'))
  write('專案.md','母筆記 '+pack)
  write('專案/進度.md','子筆記 '+pack)
  write('專案/進度/待辦.md','孫筆記 '+pack)
  write('目錄/一般.md','一般筆記 '+pack)
}

export async function checkHub(p,open,pack){
  assert.equal(new URL(p.url()).hostname,'127.0.0.1')
  const tabs=p.locator('.psw-tab-list')
  const prefix='jonas.'+(pack==='KnowledgeBase'?'PixelSpace':'CorgiSpace')+'.workspace.v1.'
  const put=(key,value)=>p.evaluate(args=>client.clientSystem.localSyscall('clientStore.set',args),[prefix+key,value])
  const chip=name=>tabs.locator('[data-note="'+name+'.md"]')
  const active=async name=>{
    await p.waitForFunction(n=>window.client?.systemReady&&client.currentName()===n&&
      document.querySelector('.psw-chip[aria-current="page"]')?.dataset.note===n+'.md',name)
  }
  const close=name=>chip(name).getByTitle('關閉 '+name+'.md',{exact:true}).click()
  const tree=p.locator('.sb-nav-root-lhs')
  const fromTree=async name=>{
    await tree.locator('[data-path="'+name+'"] .sb-nav-primary').click()
    await active(name)
  }
  await active('Test')
  await p.locator('.psw-tree-toggle').click()
  await fromTree('Other')
  await close('Other')
  await active('Test')
  assert.equal(await tabs.locator('[data-note]').count(),1)
  console.log(pack,'tree open and close PASS')
  await fromTree('Other')
  await chip('Test').getByTitle('Test.md',{exact:true}).click()
  await active('Test')
  await fromTree('Long')
  await close('Long')
  await active('Test')
  assert.deepEqual(await tabs.locator('[data-note]').evaluateAll(rows=>rows.map(r=>r.dataset.note)),['Test.md','Other.md'])
  await close('Other')
  await chip('Other').waitFor({state:'detached'})
  await active('Test')
  await close('Test')
  await p.locator('.sb-page-slot-page-top .jfi').first().waitFor()
  assert.equal(await p.evaluate(()=>client.currentName()),'index')
  console.log(pack,'last active note, background close and last tab PASS')

  const recent=p.locator('.jkb-note-title,.corgispace-note-text strong,.psm-note strong')
  const checkHome=async()=>{
    await recent.filter({hasText:'專案'}).waitFor()
    const names=await recent.allTextContents()
    assert.ok(names.includes('一般')&&names.includes('專案'),JSON.stringify(names))
    for(const child of ['進度','待辦','會議','規劃表','議程'])assert.ok(!names.includes(child),JSON.stringify(names))
  }
  await checkHome()
  await recent.filter({hasText:'專案'}).click()
  await active('專案')
  const picker=p.locator('.sb-filter-box')
  const pick=name=>picker.getByText(name,{exact:true}).click()
  const subnotes=async()=>{
    await p.locator('.psw-subnotes').click()
    await picker.waitFor()
  }
  await subnotes()
  assert.equal(await picker.getByText('待辦',{exact:true}).count(),0)
  // Exercise the real Space Lua bridge before the disk timestamp is available.
  const restore=await p.evaluateHandle(()=>{
    const manager=client.contentManager
    let ms=manager.lastKnownDiskModified
    Object.defineProperty(manager,'lastKnownDiskModified',{
      configurable:true,
      get(){return client.currentName()==='專案/進度'?undefined:ms},
      set(value){ms=value}
    })
    return ()=>Object.defineProperty(manager,'lastKnownDiskModified',{configurable:true,writable:true,enumerable:true,value:ms})
  })
  const oldBadge=await p.evaluateHandle(()=>document.querySelector('.ps-save-status'))
  await pick('進度')
  await p.waitForFunction(previous=>client.currentName().endsWith('/Editor')||
    (!previous.isConnected&&document.querySelector('.ps-save-status[data-state]')),oldBadge)
  assert.equal(await p.evaluate(()=>client.currentName()),'專案/進度')
  assert.match(await p.locator('.ps-save-status').getAttribute('title'),/\d{4}-\d\d-\d\d/)
  await restore.evaluate(fn=>fn())
  await restore.dispose()
  await oldBadge.dispose()
  await active('專案/進度')
  console.log(pack,'child metadata timestamp PASS')
  await subnotes()
  await pick('待辦')
  await active('專案/進度/待辦')
  await close('專案/進度/待辦')
  await active('專案/進度')
  await subnotes()
  await picker.getByText(/回到母筆記/).click()
  await active('專案')
  await close('專案/進度')
  await chip('專案/進度').waitFor({state:'detached'})
  await subnotes()
  await pick('新增子筆記')
  const prompt=p.locator('.sb-prompt-input')
  await prompt.fill('會議')
  await prompt.press('Enter')
  await active('專案/會議')
  const folder=roots.get(pack)
  const disk=name=>fs.readFileSync(path.join(folder,name+'.md'),'utf8')
  await p.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  assert.equal(disk('專案'),'母筆記 '+pack)
  assert.equal(disk('專案/會議'),'')
  assert.equal(disk('專案/進度'),'子筆記 '+pack)
  await close('專案/會議')
  await active('專案')
  if(!await tree.isVisible())await p.locator('.psw-tree-toggle').click()
  const row=tree.locator('[data-path="專案"]')
  await row.waitFor()
  if(!await tree.locator('[data-path="專案/進度"]').isVisible())await row.locator('.sb-nav-chevron').click()
  await fromTree('專案/進度')
  await p.locator('.psw-tree-toggle').click()
  await tree.waitFor({state:'hidden'})
  await close('專案/進度')
  await active('專案')
  console.log(pack,'subnote creation, parent and tree navigation PASS')
  // A slash command inserts a native wiki link exactly where the query was removed.
  const slash=async(query='/subnote',pos=4)=>{
    await p.evaluate(anchor=>{
      const view=client.editorView
      view.dispatch({selection:{anchor}})
      view.focus()
    },pos)
    await p.keyboard.type(query)
    const entry=p.locator('.cm-tooltip-autocomplete').getByText('新增子筆記',{exact:true})
    await entry.first().click({timeout:5000})
    await prompt.waitFor()
  }
  const before='母筆記 '+pack
  await slash()
  await prompt.press('Escape')
  await prompt.waitFor({state:'hidden'})
  assert.equal(await p.evaluate(()=>client.editorView.state.doc.toString()),before)
  await slash()
  await prompt.fill('規劃表')
  await prompt.press('Enter')
  const linked='母筆記 [[專案/規劃表]]'+pack
  await p.waitForFunction(text=>client.editorView.state.doc.toString()===text&&!client.ui.viewState.unsavedChanges,linked)
  await active('專案')
  assert.equal(disk('專案'),linked)
  assert.equal(disk('專案/規劃表'),'')
  await p.reload()
  await active('專案')
  await p.waitForFunction(text=>client.editorView.state.doc.toString()===text,linked)
  await p.evaluate(()=>{
    const view=client.editorView
    view.dispatch({selection:{anchor:0}})
    view.focus()
  })
  await p.locator('.cm-content').getByText('規劃表',{exact:false}).first().click()
  await active('專案/規劃表')
  await close('專案/規劃表')
  await active('專案')
  console.log(pack,'slash command, cancel, saved wiki link and navigation PASS')

  await p.reload()
  await active('專案')
  await p.waitForFunction(()=>client.fullIndexCompleted)
  await p.setViewportSize({width:390,height:820})
  assert.equal(await p.locator('.psw-subnotes').isVisible(),false)
  await p.locator('.ps-write-more > button').click()
  await p.locator('.ps-write-menu:popover-open').getByText('子筆記',{exact:true}).click()
  await picker.locator('input').fill('會議')
  await picker.getByText('會議',{exact:true}).waitFor()
  await picker.locator('.sb-nav-input').press('Enter')
  await active('專案/會議')
  await slash('/',0)
  await prompt.fill('議程')
  await prompt.press('Enter')
  const nested='[[專案/會議/議程]]'
  await p.waitForFunction(text=>client.editorView.state.doc.toString()===text&&!client.ui.viewState.unsavedChanges,nested)
  assert.equal(disk('專案/會議'),nested)
  assert.equal(disk('專案/會議/議程'),'')
  assert.equal(disk('專案'),linked)
  await p.reload()
  await active('專案/會議')
  await p.waitForFunction(text=>client.editorView.state.doc.toString()===text,nested)
  console.log(pack,'mobile slash menu and nested subnote link after reload PASS')
  await p.locator('.psw-tabs .pge-toggle').waitFor()
  await chip('專案/會議').locator('button').first().click()
  await p.locator('.pge-switcher').getByTitle('關閉 專案/會議',{exact:true}).click()
  await active('專案')
  await p.setViewportSize({width:1366,height:850})
  await close('專案')
  await checkHome()
  console.log(pack,'subnotes in tree and picker, saved parent, mobile close, reload and recent notes PASS')

  // A restored strip may still refer to a page moved on another device.
  await put('tabs',['Other.md','Missing.md','index.md'])
  await put('tools.v1',{uiStyle:'minimal'})
  await p.reload()
  await p.locator('.psm-recent').waitFor()
  await checkHome()
  await open('專案')
  await p.locator('.psw-tabs .pge-toggle').waitFor()
  await p.locator('.psm-focus').click()
  await p.locator('.psw-subnotes').waitFor({state:'hidden'})
  await p.locator('.psm-focus').click()
  await p.locator('.psw-subnotes').waitFor()
  const sizes=[]
  for(const width of [320,390,768,850,960,1060,1366]){
    await p.setViewportSize({width,height:820})
    const bounds=await p.locator('.psw-tabs').evaluate(el=>({
      width:el.clientWidth,overflow:el.scrollWidth-el.clientWidth,
      list:el.querySelector('.psw-tab-list').clientWidth,
      subnotes:el.querySelector('.psw-subnotes').offsetWidth
    }))
    sizes.push({viewport:width,...bounds})
  }
  assert.ok(sizes.every(b=>b.list>30&&b.overflow<=1),JSON.stringify(sizes))
  await close('專案')
  await active('Other')
  console.log(pack,'minimal home, toolbar widths and restored tabs PASS')
}
