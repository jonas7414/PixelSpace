import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {installCodexFixture} from './codex_fixture.mjs'
import {addPlanner} from './planner_ui.mjs'
const roots=new Map()
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  addPlanner(write,pack,fence,root)
  write('Race.md','* [ ] Concurrent change\n')
  write('Later.md','* [ ] A future task\n')
  fs.mkdirSync(path.join(root,'Study'))
  for(const [name,score] of [['Alpha',2],['Beta',10]]){
    write('Study/'+name+'.md','---\nstatus: active\nscore: '+score+'\n---\n\nplanet '+pack+'\n')
  }
  write('Study/Other.txt','planet reference '+pack)
  write('Study/Skip.md','---\nstatus: closed\n---\n\nplanet\n')
}
export async function checkHub(p,open,pack,{persisted}){
  const root=roots.get(pack)
  const disk=name=>fs.readFileSync(path.join(root,name),'utf8')
  const stop=[]
  await p.route('**/.codex-studio',route=>{stop.push(1);return route.abort()})
  await installCodexFixture(p)
  await p.waitForFunction(()=>client.fullSyncCompleted||client.bootConfig.disableServiceWorker,null,{timeout:60000})
  await p.evaluate(()=>{
    window.sent=[]
    window.codexReply=({input})=>{
      window.sent.push(input)
      return {response:JSON.stringify({answer:'Mock <img>',citations:[{id:1,page:1,quote:'planet'}]})}
    }
  })
  const box=p.locator('dialog.jwb[open]')
  const action=id=>box.locator('[data-action="'+id+'"]')
  const click=async id=>{
    await action(id).first().click()
    if(id!=='close')await idle()
  }
  const field=name=>box.locator('[name="'+name+'"]')
  const idle=()=>p.waitForFunction(()=>!document.querySelector('dialog.jwb[aria-busy=true]'),null,{timeout:60000})
  const run=async title=>{
    await p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: '+name]),title)
    await box.waitFor()
    await idle()
  }
  const fits=async()=>assert(await box.evaluate(d=>[d,d.querySelector('main')].every(n=>n.scrollWidth<=n.clientWidth+1)))
  const status=()=>box.locator('[role=status]').innerText()
  const viewport=p.viewportSize()
  await run('Workbench')
  assert.equal(await box.locator('.bars span').count(),7,await status())
  await box.locator('summary').click()
  await click('down')
  assert.equal(await box.locator('.grid section').first().locator('h3').innerText(),'待辦分布')
  await click('query')
  await field('folder').fill('Study')
  await field('field').fill('status')
  await field('value').fill('active')
  await field('order').fill('score')
  await click('run')
  assert.deepEqual(await action('note').allInnerTexts(),['Study/Beta','Study/Alpha'],await status())
  for(const mode of ['board','list','gallery','table']){
    await field('mode').selectOption(mode)
    assert.equal(await action('note').count(),2)
  }
  await field('view-name').fill('Lab '+pack)
  await click('save-view')
  assert.equal(await action('preset').count(),1,await status())
  await click('close')
  await run('Workbench')
  assert.equal(await action('view').innerText(),'Lab '+pack)
  await p.setViewportSize({width:360,height:800})
  await fits()
  await click('view')
  await fits()
  console.log(pack,'saved frontmatter views and custom dashboard PASS')
  await click('week')
  await fits()
  for(const kind of ['home','project','markdown'])
    assert.equal(await action('open').filter({hasText:'Planner '+kind+' '+pack}).count(),1,await status())
  const file='CalendarList.md',before=disk(file)
  const edit=action('open').filter({hasText:'Planner markdown '+pack}).locator('..').locator('[data-action=edit]')
  await edit.click()
  await click('done')
  assert.equal(await action('confirm-task').count(),1,await status())
  assert.equal(disk(file),before)
  await click('confirm-task')
  assert.equal(disk(file),before.replace('[ ]','[x]'),await status())
  const processRow=async label=>{
    await action('open').filter({hasText:label}).locator('..').locator('[data-action=edit]').click()
    await idle()
  }
  await processRow('A future task')
  await field('due').fill('2032-03-01')
  await click('reschedule')
  await click('confirm-task')
  assert.equal(disk('Later.md'),'* [ ] A future task [due: 2032-03-01]\n',await status())
  await processRow('Concurrent change')
  await click('done')
  assert.equal(await action('confirm-task').count(),1)
  const concurrent='* [ ] Updated by another browser\n'
  fs.writeFileSync(path.join(root,'Race.md'),concurrent)
  await click('confirm-task')
  assert.match(await status(),/未確認完成/)
  assert.equal(disk('Race.md'),concurrent)
  assert(!disk('Library/DashboardData/tasks.json').includes('"done":true,"label":"Planner home'))
  console.log(pack,'three sources, completion, reschedule and concurrent modification refusal verified on disk PASS')
  await click('topics')
  for(const name of ['Study/Alpha.md','Study/Other.txt'])await box.locator('[data-path="'+name+'"]').check()
  await field('topic-name').fill('Reading')
  await click('save-topic')
  await click('close')
  await run('Research topics')
  await click('preset')
  assert.equal(await box.locator('input:checked').count(),2)
  await field('question').fill('planet')
  await click('preview')
  assert.equal(await action('send').count(),1,await status())
  const input=await box.locator('pre').innerText()
  assert.equal(JSON.parse(input).sources.length,2)
  assert(!input.includes('Study/'))
  await click('cancel')
  assert.deepEqual(await p.evaluate(()=>window.sent),[])
  await click('preview')
  await fits()
  await click('send')
  assert.equal(await action('citation').count(),1,await status())
  assert.equal(await box.locator('img').count(),0)
  assert.deepEqual(await p.evaluate(()=>window.sent),[input])
  assert.deepEqual(stop,[])
  console.log(pack,'topic reload, local-only preview, mixed source mock and citations PASS')
  await click('actions')
  await field('template').fill('## {{date}} {{input}}')
  await field('input').fill('Intro '+pack)
  await field('template-name').fill('Intro')
  await field('scope').fill('Study')
  await click('save-template')
  await fits()
  await click('close')
  await p.evaluate(()=>{
    const view=client.editorView
    view.dispatch({selection:{anchor:view.state.doc.length}})
  })
  await run('Quick templates')
  await click('preset')
  assert.equal(await field('input').inputValue(),'')
  await field('input').fill('Topic '+pack)
  await click('insert')
  if(await box.count())assert.fail('insert: '+await status())
  await persisted('Topic '+pack)
  assert(disk('Test.md').includes('Sample '))
  await open('Study/Beta')
  await run('Quick templates')
  assert.equal(await field('template-name').inputValue(),'Intro')
  assert.equal(await field('input').inputValue(),'')
  const source=disk('Study/Beta.md')
  await field('input').fill('Should not insert')
  await p.evaluate(()=>{
    window.initialOwner=client.bootConfig.shareOwnerId
    client.bootConfig.shareOwnerId='0'.repeat(64)
  })
  try{
    await click('insert')
    assert.equal(await box.count(),0)
    assert(!await p.evaluate(()=>client.editorView.state.doc.toString().includes('Should not insert')))
    assert.equal(disk('Study/Beta.md'),source)
    await run('Quick templates')
    assert.equal(await action('preset').count(),0)
    await click('close')
  }finally{
    await p.evaluate(()=>{
      client.bootConfig.shareOwnerId=window.initialOwner
      delete window.initialOwner
    })
  }
  await p.setViewportSize(viewport)
  console.log(pack,'template save, live preview, editor insertion, narrow viewport, folder rule and owner isolation PASS')
}
