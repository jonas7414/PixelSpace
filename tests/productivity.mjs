import assert from 'node:assert/strict'
import {addPlanner,checkPlanner} from './planner_ui.mjs'
import {addOrganizer,checkOrganizer} from './organizer_ui.mjs'
const roots=new Map()
export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  addPlanner(write,pack,fence,root)
  addOrganizer(write,pack,fence,root)
}
export async function checkHub(p,open,pack){
  const root=roots.get(pack)
  await checkPlanner(p,pack,root)
  const run=name=>p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: '+name]),name)
  await p.evaluate(()=>{
    window.originalNotification=Object.getOwnPropertyDescriptor(window,'Notification')
    window.prompts=0
    Object.defineProperty(window,'Notification',{configurable:true,value:{
      permission:'denied',requestPermission:async()=>{window.prompts++;return 'denied'}
    }})
  })
  const dialog=p.locator('#jsd-reminders[open]')
  const click=action=>dialog.locator('[data-action='+action+']').click()
  await run('Calendar')
  await p.locator('#jsd-planner [data-action=reminders]').click()
  await dialog.locator('input').fill('00:00')
  assert.equal(await p.evaluate(()=>window.prompts),0)
  await p.evaluate(()=>{
    window.promptNow=Notification.requestPermission
    Notification.requestPermission=()=>new Promise(resolve=>{window.finishPrompt=resolve})
  })
  await click('notify')
  await p.waitForFunction(()=>typeof window.finishPrompt==='function')
  await click('disable')
  await p.evaluate(()=>{Notification.requestPermission=window.promptNow;window.finishPrompt('granted')})
  await p.waitForFunction(()=>!document.querySelector('#jsd-reminders').hasAttribute('aria-busy'))
  assert.equal(await p.evaluate(()=>localStorage.getItem('ps.reminders:'+new URL(document.baseURI).pathname+client.bootConfig.shareOwnerId)),null)
  await click('notify')
  await dialog.getByText(/逾期、今天、明天/).waitFor({timeout:45000})
  const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('ps.reminders:'+new URL(document.baseURI).pathname+client.bootConfig.shareOwnerId)))
  const done=await read()
  assert(!done.system&&done.day)
  assert.equal(await p.evaluate(()=>window.prompts),1)
  await click('later')
  await dialog.getByText(/下一次/).waitFor()
  assert((await read()).snooze>await p.evaluate(()=>Date.now()))
  await click('close')
  await p.evaluate(()=>{
    if(window.originalNotification)Object.defineProperty(window,'Notification',window.originalNotification)
    else delete window.Notification
    client.psRemindersStop()
    delete client.psRemindersStop
  })
  await p.reload()
  await p.waitForFunction(()=>window.client?.fullIndexCompleted&&typeof client.psRemindersStop==='function'&&
    document.querySelector('.ps-save-status'),null,{timeout:60000})
  await run('Task reminders')
  await click('disable')
  assert.equal(await read(),null)
  await click('close')
  console.log(pack,'reminder denial, in-app fallback, snooze, startup and disable PASS')
  await checkOrganizer(p,pack,root)
}
