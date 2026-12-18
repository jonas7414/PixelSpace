import assert from 'node:assert/strict'
import http from 'node:http'

// Emulate only the Tunnel path split. All requests stay in the local lab.
export function proxy(port,sb,share){
  return http.createServer((req,res)=>{
    const target=req.url.startsWith('/public/share/')?share:sb
    const up=http.request({host:'127.0.0.1',port:target,path:req.url,method:req.method,headers:req.headers},r=>{
      if(target===share)console.log('share',req.url.split('?')[0],r.statusCode)
      res.writeHead(r.statusCode,r.headers)
      r.pipe(res)
    })
    up.on('error',()=>{res.writeHead(502);res.end()})
    res.on('close',()=>up.destroy())
    req.pipe(up)
  }).listen(port,'127.0.0.1')
}

export async function openShare(page){
  const actions=page.locator('.psw-tab-actions').first()
  await actions.getByText('筆記工具',{exact:true}).waitFor()
  assert.equal(await page.locator('.psw-tab-actions').getByText('分享',{exact:true}).count(),0)
  await page.locator('.ps-write-row [popovertarget$="-write-more"]').first().click()
  await page.locator('.ps-write-menu:popover-open').getByText('分享…',{exact:true}).click()
  await page.locator('dialog.ps-share').waitFor()
}

export async function checkShare(page,browser,pack,dark) {
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const note='---\nprivate: DO_NOT_SHARE\n---\n# Demo\n\nHello **World**\n\n<!-- HIDDEN -->\n\n[link](https://example.invalid/secret)\n\n'+String.fromCharCode(96).repeat(3)+'mermaid\nflowchart TD\n  A --> B\n'+String.fromCharCode(96).repeat(3)
  await page.evaluate(text=>{const v=client.editorView;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}})},note)
  await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  await page.evaluate(()=>{
    const original=window.fetch
    window.fetch=function(url,...args){
      if(url==='/public/share/health'){
        window.fetch=original
        return Promise.resolve(new Response('<html>SilverBullet</html>',{status:404}))
      }
      return original.call(this,url,...args)
    }
  })
  await openShare(page)
  const dialog=page.locator('dialog.ps-share')
  await dialog.waitFor()
  await dialog.locator('article h1').waitFor()
  assert.equal(await dialog.locator('article img').count(),1)
  await dialog.getByText(/分享路由未就緒/).waitFor()
  assert.equal(await dialog.locator('[type=submit]').isDisabled(),true)
  await dialog.locator('[data-retry]').click()
  await dialog.getByText('尚無分享',{exact:true}).waitFor()
  console.log(pack,'route failure, disabled create and recovery PASS')
  await dialog.locator('select[name=ttl]').selectOption('600')
  await dialog.locator('[type=submit]').click()
  const result=dialog.locator('.ps-share-result input')
  await result.waitFor()
  const link=await result.inputValue()
  assert.ok(/\/public\/share\/#[0-9a-f]{64}$/.test(link))
  const visitor=await browser.newPage()
  try {
    visitor.setDefaultTimeout(10000)
    await visitor.goto(link)
    await visitor.locator('main h1').waitFor()
    const checkTop=async(tab,top)=>{
      assert.equal(await tab.locator('body > header, body > time').count(),0)
      assert.doesNotMatch(await tab.locator('body').innerText(),/唯讀分享|同步分享|有效至/)
      assert.equal((await tab.locator('main').boundingBox()).y,top)
    }
    await checkTop(visitor,24)
    const html=await visitor.locator('main').innerHTML()
    assert.ok(!/DO_NOT_SHARE|HIDDEN|example.invalid|<script/.test(html))
    assert.equal(await visitor.locator('main strong').first().innerText(),'World')
    assert.equal(await visitor.locator('main img').count(),1)
    assert.equal(await visitor.locator('html').getAttribute('data-pack'),pack==='KnowledgeBase'?'PixelSpace':'CorgiSpace')
    assert.equal(await visitor.evaluate(()=>document.documentElement.classList.contains('dark')),dark)
    const code=await visitor.evaluate(async()=> (await fetch('/public/share/list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({space:'jonas-notes',note:'a'.repeat(64)})})).status)
    assert.equal(code,403)
    const live=dialog.locator('[name=live]')
    assert.equal(await live.isChecked(),false)
    await live.check()
    await dialog.locator('[type=submit]').click()
    await dialog.getByText(/^同步 ·/).waitFor()
    const url=await result.inputValue()
    assert.ok(url!==link)
    const reader=await browser.newPage()
    try{
      reader.setDefaultTimeout(18000)
      await reader.setViewportSize({width:390,height:844})
      await reader.goto(url)
      await reader.locator('main strong').waitFor()
      await checkTop(reader,16)
      await dialog.locator('header button').click()
      await page.reload()
      await page.waitForFunction(()=>window.client?.systemReady&&client.fullIndexCompleted&&client.editorView.state.doc.toString().includes('Hello **World**'))
      await page.locator('.ps-save-status').waitFor()
      await page.evaluate(()=>{
        const v=client.editorView
        v.dispatch({changes:{from:v.state.doc.length,insert:'\n\nPublished revision two'}})
      })
      await reader.getByText('Published revision two',{exact:true}).waitFor()
      await checkTop(reader,16)
      assert.equal(await reader.locator('main img').count(),1)
      assert.ok(!/DO_NOT_SHARE|HIDDEN|example.invalid/.test(await reader.locator('main').innerHTML()))
      await visitor.reload()
      await visitor.locator('main strong').waitFor()
      assert.equal(await visitor.getByText('Published revision two').count(),0)
      await page.evaluate(()=>{
        const v=client.editorView
        v.dispatch({changes:{from:v.state.doc.length,insert:'\n\n<!-- unfinished'}})
      })
      await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
      await openShare(page)
      await dialog.getByText(/暫停同步/).waitFor()
      assert.equal(await dialog.locator('[type=submit]').isDisabled(),true)
      page.once('dialog',d=>d.accept())
      await dialog.getByText(/^同步 ·/).locator('button').click()
      await reader.getByText(/連結無效/).waitFor()
      console.log(pack,'live autosave, static unchanged, live revocation PASS')
    }finally{await reader.close()}
    page.once('dialog',d=>d.accept())
    await dialog.getByText('撤銷',{exact:true}).click()
    await dialog.getByText('已撤銷',{exact:true}).waitFor()
    await visitor.reload()
    await visitor.getByText(/連結無效/).waitFor()
    assert.equal(await visitor.locator('main h1').count(),0)
    assert.equal(await page.evaluate(()=>client.editorView.state.sliceDoc()),note+"\n\nPublished revision two\n\n<!-- unfinished")
    console.log(pack,'create, preview, anonymous read, theme, denial, revoke PASS')
  } finally {await visitor.close()}
}
