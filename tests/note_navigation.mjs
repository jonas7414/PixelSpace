// HUB_TEST=navigation node tests/p1_notes.mjs (disposable loopback Spaces only)
import assert from 'node:assert/strict'

export function addHubFixtures(){}

export async function checkHub(p,open,pack){
  const tabs=p.locator('.psw-tab-list')
  const chip=name=>tabs.locator('[data-note="'+name+'.md"]')
  const active=async name=>{
    await p.waitForFunction(n=>client.currentName()===n&&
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
}
