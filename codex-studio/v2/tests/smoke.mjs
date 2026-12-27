import {webLab,state,ready,idle,send} from './web.mjs'
import assert from 'node:assert/strict'
const lab=await webLab()
try{
  const w=lab.workers[0]
  const page=await lab.pageFor(w)
  try{
    await ready(page)
    console.log('Opened',await state(page))
    await send(page,'合成測試')
    await idle(page)
    console.log('Reply',await state(page))
    await page.reload()
    await ready(page)
    assert.equal((await state(page)).count,1)
    console.log('Reload PASS')
    await page.screenshot({path:process.env.LAB+'/first.png'})
  }catch(e){console.log(e.name,e.message.slice(0,150),lab.errors,await state(page));process.exitCode=1}
}finally{await lab.close()}
