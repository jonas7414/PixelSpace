// Reuse the exact feature scenarios on the same installed modules, then
// check that long-editor input survives disk sync and a fresh load.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as poll} from 'node:timers/promises'
import * as knowledge from './knowledge.mjs'
import * as assistant from './assistant.mjs'
import * as documents from './documents.mjs'
const suites=[knowledge,assistant,documents],roots=new Map()
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  for(const suite of suites)suite.addHubFixtures(write,pack,fence,root)
}
export async function checkHub(p,open,pack,helpers){
  const disk=path.join(roots.get(pack),'Long.md')
  const original=fs.readFileSync(disk,'utf8')
  assert(original.length>100000)
  for(const suite of suites)await suite.checkHub(p,open,pack,helpers)
  await open('Long')
  await p.waitForFunction(n=>client.editorView.state.doc.length===n,original.length)
  await p.evaluate(()=>{
    const v=client.editorView
    v.dispatch({selection:{anchor:4}})
    v.focus()
  })
  const insert='長文輸入 '+pack+' '
  const expected=original.slice(0,4)+insert+original.slice(4)
  await p.keyboard.insertText(insert)
  await p.waitForFunction(text=>client.editorView.state.doc.sliceString(4,4+text.length)===text&&
    !client.ui.viewState.unsavedChanges,insert,{timeout:60000})
  const end=Date.now()+60000
  while(fs.readFileSync(disk,'utf8')!==expected){
    assert(Date.now()<end,'long-note disk mismatch')
    await poll(120)
  }
  await p.reload()
  // The index can already be warm before the view is attached on reload.
  await p.waitForFunction(n=>window.client?.systemReady&&client.fullIndexCompleted&&client.ui?.viewState&&
    client.currentName()==='Long'&&document.querySelector('.ps-save-status')&&
    client.editorView?.state.doc.length===n&&client.contentManager?.lastKnownDiskText?.length===n,
    expected.length,{timeout:60000})
  assert.equal(await p.evaluate(()=>client.editorView.state.doc.toString()===client.contentManager.lastKnownDiskText),true)
  assert.equal(await p.evaluate(text=>client.editorView.state.doc.toString()===text,expected),true)
  assert.equal(fs.readFileSync(disk,'utf8'),expected)
  console.log(pack,'long note UTF-8 input, full disk and reload equivalence PASS')
}
