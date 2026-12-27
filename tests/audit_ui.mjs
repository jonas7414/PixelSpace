import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const contents=pack=>'未連結提及 主題詞彙。'+pack+'\n\n[[Audit/Missing]]\n\n![[Audit/Used.png]]\n'
export function addAudit(write,pack,fence,root){
  fs.mkdirSync(path.join(root,'Audit'),{recursive:true})
  write('Audit/Source.md',contents(pack))
  write('Audit/主題詞彙.md','Vocabulary '+pack+'\n')
  write('Audit/Copy.md','Vocabulary '+pack+'\n')
  write('Audit/Blank.md','  \n')
  write('Audit/Code.md',fence+'txt\n主題詞彙 [[Audit/Wrong]]\n'+fence+'\n')
  write('Audit/Used.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
  write('Audit/Spare.pdf','synthetic fixture')
}
export async function checkAudit(p,pack,root){
  const dir=path.join(root,'Audit')
  const entries=()=>fs.readdirSync(dir).sort().map(name=>[name,fs.readFileSync(path.join(dir,name))])
  const before=entries(),size=p.viewportSize()
  await p.setViewportSize({width:360,height:790})
  const modal=p.locator('#jsd-audit[open]')
  const field=modal.locator('input[name=folder]')
  const command=async()=>p.evaluate(()=>client.clientSystem.localSyscall('editor.invokeCommand',['Workspace: Knowledge audit']))
  await command()
  await field.fill('Audit')
  await modal.locator('[data-action=scan]').click()
  const group=key=>modal.locator('[data-group='+key+']')
  await group('mention').waitFor()
  assert.match(await modal.locator('[role=status]').textContent(),/5\/5/)
  for(const key of ['mention','broken','duplicate','empty','attachment'])assert.equal(await group(key).getAttribute('data-count'),'1',key)
  assert(Number(await group('isolated').getAttribute('data-count'))>0)
  assert.match(await group('attachment').textContent(),/Spare\.pdf/)
  assert(!/(Used\.png|Wrong)/.test(await modal.textContent()))
  assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await group('mention').locator('[data-action=source]').click()
  await p.waitForFunction(pos=>client.currentName()==='Audit/Source'&&client.editorView.state.selection.main.head===pos,contents(pack).indexOf('主題詞彙'))
  assert.deepEqual(entries(),before)
  await p.setViewportSize(size)
  await p.evaluate(()=>client.clientSystem.localSyscall('editor.navigate',['Test']))
  await p.waitForFunction(()=>client.currentName()==='Test')
  console.log(pack,'audit six groups, code exclusions, source position, mobile, disk unchanged PASS')
}
