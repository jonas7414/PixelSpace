import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const script=fs.readFileSync('Library/Jonas/database-studio.js','utf8')+'\nexport {projectSchema,serialize,encode,blank}'
const db=await import('data:text/javascript;base64,'+Buffer.from(script).toString('base64'))
const label=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const dates=new Map()
const board='Library/DashboardData/tasks.json'
export function addPlanner(write,pack,fence,root){
  const now=new Date(),day=label(now)
  dates.set(pack,day)
  const schema=db.projectSchema('Calendar',false)
  for(const dir of ['Databases/Calendar','Library/DashboardData','Journal'])fs.mkdirSync(path.join(root,dir),{recursive:true})
  write(board,JSON.stringify({format:'dashboard-tasks/1',projects:[{name:'收件匣',tasks:[
    {done:false,label:'Planner home '+pack,due:day},{done:true,label:'Already done',due:day}
  ]}]}))
  write('Databases/Calendar/Database.md',db.encode(schema))
  write('Databases/Calendar/R-abc.md',db.serialize(schema,{...db.blank(schema),db_title:'Planner project '+pack,db_status:'待處理',db_date:day},''))
  const yesterday=label(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1))
  write('CalendarList.md','* [ ] Planner markdown '+pack+' 📅 '+day+'\n* [ ] Planner late 📅 '+yesterday+'\n* [ ] Planner inbox\n')
  write('Journal/'+day+'.md','# Journal '+pack+'\n')
}
export async function checkPlanner(p,pack,root){
  const day=dates.get(pack)
  const files=[board,'Databases/Calendar/R-abc.md','CalendarList.md','Journal/'+day+'.md']
  const snapshot=()=>files.map(f=>fs.readFileSync(path.join(root,f),'utf8'))
  const before=snapshot(),viewport=p.viewportSize()
  const modal=p.locator('#jsd-planner[open]')
  const act=action=>modal.locator('[data-action="'+action+'"]').first().click()
  const open=async()=>{
    await p.evaluate(()=>client.clientSystem.localSyscall('editor.invokeCommand',['Workspace: Calendar']))
    await modal.locator('[data-day="'+day+'"][aria-current=date]').waitFor()
  }
  const goto=name=>p.waitForFunction(n=>client.currentName()===n,name)
  await p.evaluate(()=>{
    window.savedPlannerMode=client.isReadOnlyMode
    client.isReadOnlyMode=()=>true
  })
  try{
    await open()
    assert(await modal.locator('[data-action=reminders]').isDisabled())
    assert.equal(await modal.locator('[data-source]').count(),3)
    await act('close')
  }finally{
    await p.evaluate(()=>{client.isReadOnlyMode=window.savedPlannerMode;delete window.savedPlannerMode})
  }
  await open()
  const task=source=>modal.locator('[data-source="'+source+'"] [data-action=task]').filter({hasText:'Planner '+source+' '+pack})
  for(const id of ['home','project','markdown'])assert.equal(await task(id).count(),1,id+' task missing')
  assert.equal(await modal.getByText('Already done').count(),0)
  await act('next')
  assert.equal(await modal.locator('[aria-current=date]').count(),0)
  await act('today')
  await act('late')
  await modal.getByText('Planner late',{exact:true}).first().waitFor()
  await act('none')
  await modal.getByText('Planner inbox',{exact:true}).first().waitFor()
  await act('today')
  await task('markdown').click()
  await goto('CalendarList')
  await p.setViewportSize({width:360,height:790})
  await open()
  assert(await modal.evaluate(node=>node.scrollWidth<=node.clientWidth+1))
  await task('project').click()
  await goto('Databases/Calendar/R-abc')
  await open()
  await act('journal')
  await goto('Journal/'+day)
  await open()
  await task('home').click()
  await p.waitForFunction(()=>client.currentPath()===client.getIndexRef().path)
  assert.deepEqual(snapshot(),before)
  await p.setViewportSize(viewport)
  await p.evaluate(()=>client.clientSystem.localSyscall('editor.navigate',['Test']))
  await goto('Test')
  console.log(pack,'calendar three sources, read-only return paths, daily note, mobile and disk PASS')
}
