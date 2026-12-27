import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const a='Inbox/Alpha.md',b='Inbox/Second.md',board='Library/DashboardData/tasks.json'
export function addOrganizer(write,pack,fence,root){
  fs.mkdirSync(path.join(root,'Inbox'),{recursive:true})
  write(a,fence+'text\nAlpha '+pack+'\n'+fence+'\n')
  write(b,'Another '+pack+'\n')
}
export async function checkOrganizer(p,pack,root){
  const read=name=>fs.readFileSync(path.join(root,name),'utf8')
  const before=[read(a),read(b)],data=JSON.parse(read(board))
  const dialog=p.locator('#jsd-organizer[open]')
  const status=dialog.locator('[role=status]')
  const act=key=>dialog.locator('[data-action='+key+']').click()
  const field=name=>dialog.locator('[name='+name+']')
  const input=name=>dialog.locator('[data-path="'+name+'"]')
  const preview=dialog.locator('[data-preview]')
  const save=async()=>{
    await act('preview')
    await preview.waitFor()
    await act('apply')
    await status.filter({hasText:'伺服器已核對'}).waitFor()
  }
  const viewport=p.viewportSize()
  await p.setViewportSize({width:390,height:844})
  await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: Organize inbox']))
  await input(a).check()
  await field('category').fill('資料')
  await field('tags').fill('Lab,測試,lab')
  await act('preview')
  await preview.waitFor()
  assert(!fs.existsSync(path.join(root,'Organized')))
  await field('tags').fill('Lab,備忘,lab')
  assert(await preview.isHidden())
  await save()
  const output=prefix=>{
    const files=fs.readdirSync(path.join(root,'Organized')).filter(n=>n.startsWith(prefix))
    assert.equal(files.length,1)
    return read('Organized/'+files[0])
  }
  assert.match(output('Item-'),/\[\[Inbox\/Alpha\]\]\n\n#category\/資料\n#Lab #備忘/)
  await field('mode').selectOption('merge')
  await input(b).check()
  await save()
  const merged=output('Merge-')
  assert(merged.includes(before[0])&&merged.includes(before[1])&&merged.includes('[[Inbox/Second]]'))
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  await field('mode').selectOption('task')
  await input(b).uncheck()
  await field('project').selectOption('收件匣')
  const title='Review capture '+pack
  await field('title').fill(title)
  await save()
  const after=JSON.parse(read(board)),added=after.projects[0].tasks.pop()
  assert.equal(added.note,'Inbox/Alpha')
  assert.equal(added.label,title)
  assert.equal(added.done,false)
  assert.deepEqual(after,data)
  assert.deepEqual([read(a),read(b)],before)
  await act('close')
  await p.setViewportSize(viewport)
  console.log(pack,'organizer preview reset, classification, inert merge, board conversion and original disk bytes PASS')
}
