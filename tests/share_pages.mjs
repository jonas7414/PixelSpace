import assert from 'node:assert/strict'
import {openShare} from './share.mjs'

export async function checkPages(page,browser,pack){
  assert.equal(new URL(page.url()).hostname,'127.0.0.1')
  const icon=page.locator('.psw-tree-toggle').first()
  assert.equal(await icon.innerText(),'')
  assert.ok(await icon.evaluate(n=>getComputedStyle(n,'::before').maskImage.includes('svg')))
  assert.equal(await icon.evaluate(n=>n.parentElement.firstElementChild===n),true)
  const tree=page.locator('.sb-nav-root [aria-label="Space tree actions"]')
  await icon.click()
  await tree.first().waitFor()
  await icon.click()
  await tree.first().waitFor({state:'hidden'})
  console.log(pack,'tree toggle PASS')
  const source='# Main\n[[Linked|Link]] [Other](Other.md) [[Library/Config]] [[Sample]] [[Missing]]\n\n`[[Skip]]`' + [
    '', '', '- ▸ Steps', '  - Toggle body', '', '```groovy', 'def x = 42 // example', '```',
    '', '', '```svg', '<svg viewBox="0 0 60 30"><text x="2" y="15">Client</text></svg>', '```',
    '', '```html-diagram', '<style>.layer{color:blue}</style><div class="layer">Application</div>', '```'
  ].join('\n')
  await page.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}})
  },source)
  await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  await openShare(page)
  const dialog=page.locator('dialog.ps-share')
  const items=dialog.locator('.ps-share-pages')
  const linked=dialog.locator('[name=linked]'),children=dialog.locator('[name=subpages]')
  const submit=dialog.locator('[type=submit]')
  await dialog.getByText('尚無分享',{exact:true}).waitFor()
  assert.ok(!await linked.isChecked()&&!await children.isChecked())
  await linked.check()
  await items.locator('small').waitFor()
  console.log(pack,'links',await items.innerText())
  assert.deepEqual(await items.locator('label').allTextContents(),['Linked','Other'])
  assert.ok(await submit.isDisabled())
  await children.check()
  await items.getByText('Sample/Child',{exact:true}).waitFor()
  assert.deepEqual(await items.locator('label').allTextContents(),['Linked','Other','Sample/Child','Sample/Child/Deep','Sample/Unsafe'])
  assert.ok(await dialog.locator('[name=live]').isDisabled())
  const select=text=>items.getByText(text,{exact:true}).click()
  await select('Sample/Unsafe')
  await dialog.getByText(/無法預覽所選/).waitFor()
  assert.ok(await submit.isDisabled())
  await select('Sample/Unsafe')
  await select('Linked')
  await select('Sample/Child')
  await dialog.getByText(/將公開 3 頁/).waitFor()
  await submit.click()
  const result=dialog.locator('.ps-share-result input')
  await result.waitFor()
  const visitor=await browser.newPage()
  try{
    const url=await result.inputValue()
    assert.equal(new URL(url).origin,new URL(page.url()).origin)
    await visitor.goto(url)
    await visitor.locator('main details').first().waitFor({timeout:10000})
    const text=await visitor.locator('main').innerText()
    const snippet=visitor.locator('main pre[data-lang=groovy]')
    assert.equal(await snippet.locator('.gr-keyword').textContent({timeout:4000}),'def')
    assert.equal(await snippet.locator('.gr-number').textContent(),'42')
    assert.equal(await snippet.locator('.gr-comment').textContent(),'// example')
    const figures=visitor.locator('main img.diagram')
    assert.equal(await figures.count(),2)
    assert(await figures.evaluateAll(async imgs=>{for(const i of imgs){await i.decode();if(!i.src.startsWith('data:image/png;')||i.naturalWidth!==2160)return false}return true}))
    assert.doesNotMatch(text,/Application|<svg|<style/)
    console.log(pack,'visitor SVG and HTML diagram PNG only PASS')
    assert.match(text,/Child body/)
    assert.match(text,/Linked body/)
    assert.doesNotMatch(text,/EXCLUDED|PRIVATE/)
    const toggle=visitor.locator('main li details summary').filter({hasText:'Steps'})
    await toggle.click({timeout:5000})
    assert.equal(await visitor.getByText('Toggle body',{exact:true}).isVisible(),false)
    await toggle.click()
    assert.equal(await visitor.getByText('Toggle body',{exact:true}).isVisible(),true)
    assert.equal(await visitor.locator('main details').count(),3)
    const filter=dialog.locator('.ps-share-list select')
    await filter.selectOption({index:1})
    assert.equal(await dialog.locator('.ps-share-list>div:visible').count(),0)
    await filter.selectOption({index:2})
    assert.equal(await dialog.locator('.ps-share-list>div:visible').count(),1)
    page.once('dialog',d=>d.accept())
    await dialog.getByText('撤銷',{exact:true}).click()
    await dialog.getByText('已撤銷',{exact:true}).waitFor()
    await visitor.reload()
    await visitor.getByText(/連結無效/).waitFor()
    console.log(pack,'selection, exclusion, static bundle, revoke PASS')
  }finally{await visitor.close()}
  await dialog.locator('header button').click()
  await page.locator('.ps-write-row [popovertarget$="-write-more"]').first().click()
  await page.locator('.ps-write-menu:popover-open').getByText('新增子筆記',{exact:true}).click()
  const input=page.locator('dialog input:visible,.sb-prompt input:visible,.sb-modal input:visible').first()
  await input.fill('TestChild')
  await input.press('Enter')
  await page.waitForFunction(()=>client.currentName()==='Sample/TestChild')
  assert.equal(await page.evaluate(async()=> (await client.space.readPage('Sample/TestChild')).text),'')
  assert.equal(await page.evaluate(async()=> (await client.space.readPage('Sample')).text),source)
  console.log(pack,'new subpage PASS')
}

// Run only against the disposable Spaces created by run_share_pages.mjs.
export async function checkBundle(page,browser,pack,fixture){
  const origin=new URL(page.url()).origin
  assert.equal(new URL(origin).hostname,'127.0.0.1')
  const own=pack==='KnowledgeBase'?'jonas-notes':'clay-notes'
  const other=own==='jonas-notes'?'clay-notes':'jonas-notes'
  const requests=[]
  const track=req=>{
    const path=new URL(req.url()).pathname
    if(path==='/public/share/create')requests.push(req.postDataJSON().space)
    if(path.startsWith('/'+other+'/'))requests.push('wrong-space')
  }
  page.on('request',track)
  const d=page.locator('dialog.ps-share'),items=d.locator('.ps-share-pages')
  const submit=d.locator('[type=submit]'),images=d.locator('[name=images]')
  const child='Sample/Child',asset='Sample/asset.png'
  const original='Child body '+pack+'\n\n![local](asset.png)\n\n![remote](https://example.invalid/omit.png)\n\n![hidden](/Library/hidden.png)'
  await fixture.write(child+'.md',original)
  const source='# Bundle\n[[Linked]] [[Config]] [[CONFIG]] [[Library/Config]] [[Sample/Config]] [[Sample/Child/cOnFiG]]'
  await page.evaluate(text=>{
    const v=client.editorView
    v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text}})
  },source)
  await page.waitForFunction(()=>!client.ui.viewState.unsavedChanges)
  const ready=()=>d.getByText(/將公開 3 頁/).waitFor()
  async function selectBundle(){
    await openShare(page)
    await d.getByText('尚無分享',{exact:true}).waitFor()
    await d.locator('[name=linked]').check()
    await items.getByText('Linked',{exact:true}).waitFor()
    assert.deepEqual(await items.locator('label').allTextContents(),['Linked'])
    await d.locator('[name=subpages]').check()
    await items.getByText(child,{exact:true}).waitFor()
    assert.deepEqual(await items.locator('label').allTextContents(),['Linked',child,child+'/Deep','Sample/TestChild','Sample/Unsafe'])
    const toggle=name=>items.getByText(name,{exact:true}).click()
    await toggle('Linked')
    await toggle(child)
    await ready()
    assert.equal(await d.locator('article img').count(),0)
    await images.check()
    await ready()
    assert.equal(await d.locator('article img').count(),1)
  }
  await selectBundle()
  console.log(pack,'Config exclusions and relative image opt-in PASS')
  async function blocked(label,change,restore,reopen=false){
    await change()
    await submit.click()
    try{
      await d.getByText(/請重新開啟分享並確認預覽/).waitFor()
      assert.ok(await submit.isDisabled())
      assert.equal(await d.locator('article details').count(),0)
      assert.deepEqual(requests,[])
    }finally{await restore()}
    if(reopen){
      await d.locator('header button').click()
      await d.waitFor({state:'detached'})
      await selectBundle()
    }else{
      await images.uncheck()
      await ready()
      await images.check()
      await ready()
    }
    console.log(pack,label,'PASS')
  }
  // Replace only the permission metadata returned by the actual Space read.
  const deny=(method,name)=>page.evaluate(([method,name])=>{
    const space=client.space,read=space[method]
    window.restoreRead=()=>{space[method]=read}
    space[method]=async function(path,...args){
      const result=await read.call(this,path,...args)
      return path===name?{...result,meta:{...result.meta,perm:'ro'}}:result
    }
  },[method,name])
  const restore=()=>page.evaluate(()=>{window.restoreRead();delete window.restoreRead})
  await blocked('child permission',()=>deny('readPage',child),restore)
  await blocked('attachment permission',()=>deny('readDocument',asset),restore)
  // Simulate the origin revoking access while the local copy remains writable.
  const file=origin+'/'+own+'/.fs/'+child+'.md'
  for(const perm of ['ro',null]){
    let hit=false
    const intercept=async route=>{
      if(!route.request().headers().accept?.includes('text/event-stream'))return route.fallback()
      hit=true
      const response=await route.fetch()
      const headers=response.headers()
      if(perm)headers['x-permission']=perm
      else delete headers['x-permission']
      await route.fulfill({status:200,headers,body:await response.body()})
    }
    await blocked('origin permission '+(perm||'missing'),()=>page.route(file,intercept),()=>page.unroute(file,intercept))
    assert.ok(hit)
  }
  await blocked('child changed',()=>fixture.write(child+'.md',original.replace('body','edit')),()=>fixture.write(child+'.md',original))
  await blocked('linked page removed',()=>fixture.move('Linked.md','Moved.md'),async()=>{
    fixture.move('Moved.md','Linked.md')
    await page.waitForFunction(async()=> (await client.space.spacePrimitives.fetchFileList())
      .some(f=>f.name==='Linked.md'&&f.perm==='rw'),null,{polling:250})
  },true)
  await blocked('attachment changed',()=>fixture.write(asset,fixture.replacement),()=>fixture.write(asset,fixture.image))
  await blocked('attachment removed',()=>fixture.move(asset,'Hidden.png'),()=>fixture.move('Hidden.png',asset))
  // Change the source during encryption, after the synchronous submit guard.
  await page.evaluate(()=>{
    const encrypt=crypto.subtle.encrypt
    crypto.subtle.encrypt=async function(...args){
      crypto.subtle.encrypt=encrypt
      await new Promise(resolve=>{window.finishSeal=resolve})
      return encrypt.apply(this,args)
    }
  })
  await submit.click()
  await page.waitForFunction(()=>typeof window.finishSeal==='function')
  await fixture.write(child+'.md',original+' after click')
  await page.evaluate(()=>window.finishSeal())
  await d.getByText(/請重新開啟分享並確認預覽/).waitFor()
  assert.deepEqual(requests,[])
  await fixture.write(child+'.md',original)
  await images.uncheck()
  await ready()
  await images.check()
  await ready()
  console.log(pack,'change during encryption PASS')
  const path=await page.evaluate(()=>location.pathname)
  const switchTo=path=>page.evaluate(value=>history.replaceState(history.state,'',value),path)
  await blocked('Space changed',()=>switchTo('/'+other+'/Sample'),()=>switchTo(path))
  // No automatic inclusion of newly added pages. Only data from the reviewed tree is published.
  await fixture.write('Sample/Late.md','EXCLUDED')
  const preview=await d.locator('article details').allTextContents()
  const image=await d.locator('article img').getAttribute('src')
  await submit.click()
  const result=d.locator('.ps-share-result input')
  await result.waitFor()
  assert.deepEqual(requests,[own])
  await fixture.write(child+'.md','EXCLUDED AFTER CREATE')
  await fixture.write(asset,fixture.replacement)
  const visitor=await browser.newPage()
  try{
    await visitor.goto(await result.inputValue())
    await visitor.locator('main details').first().waitFor({timeout:10000})
    assert.deepEqual(await visitor.locator('main details').allTextContents(),preview)
    const text=await visitor.locator('main').innerText()
    assert.ok(text.includes('Child body '+pack))
    assert.doesNotMatch(text,/EXCLUDED|PRIVATE|example.invalid|hidden.png/)
    assert.equal(await visitor.locator('main img').getAttribute('src'),image)
    assert.equal(await visitor.locator('main img').evaluate(async i=>{await i.decode();return i.naturalWidth}),fixture.width)
    console.log(pack,'same-name Space isolation and immutable reviewed snapshot PASS')
  }finally{await visitor.close();page.off('request',track)}
  await d.locator('header button').click()
}
