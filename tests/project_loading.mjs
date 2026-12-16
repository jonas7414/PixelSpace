import assert from 'node:assert/strict'

// Use a disposable localhost Space and a Playwright context with serviceWorkers:
// "block" so the browser cannot satisfy the injected HTTP errors from sync.
export async function interceptProjects(p) {
  const requests=[]
  let blocked=true
  await p.context().route(/\/projects\.js(?:\?.*)?$/,route=>{
    const url=new URL(route.request().url())
    if (url.hostname!=='127.0.0.1' || route.request().resourceType()!=='script') return route.continue()
    requests.push(url.search)
    return blocked ? route.fulfill({status:404,body:'Not found'}) : route.continue()
  })
  return async function verify(pack) {
    const host=p.locator('.ps-projects').first()
    await host.getByText(/待辦工具載入失敗/).waitFor()
    assert.ok(new Set(requests).size>=2,'expected automatic retry with a fresh module URL')
    blocked=false
    await host.getByRole('button',{name:'重試'}).click()
    await host.getByRole('button',{name:'新增專案'}).waitFor()
    assert.ok(new Set(requests).size>=3)
    assert.equal(await host.locator('.pt-top').count(),1)
    console.log(pack,'recovery PASS')
  }
}
