import {pathToFileURL} from 'node:url'
import {AppServer} from './pipe.mjs'
import {StudioStore} from './store.mjs'
import {Studio} from './session.mjs'
import {createStudioServer} from './http.mjs'

export function runtime(env,{pipe,store,request}={}){
  const {ROLE,SECRET,ROUTES,ORIGIN,JONAS_SECRET,CLAY_SECRET,STUDIO_IMAGES}=env
  const images=STUDIO_IMAGES==='1'
  const studio=ROLE==='worker'?new Studio({
    pipe:pipe??new AppServer(),store:store??new StudioStore('/data'),images,
  }):null
  const app=createStudioServer({role:ROLE,secret:SECRET,routes:JSON.parse(ROUTES||'[]'),origin:ORIGIN,studio,
    secrets:{'jonas-private':JONAS_SECRET,'clay-private':CLAY_SECRET},request})
  app.once('close',()=>{
    if(studio){
      clearTimeout(studio.sleepTimer)
      studio.clearDrafts()
      studio.pipe.disconnect?.()
      studio.store.close()
    }
  })
  return app
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.umask(0o077)
  runtime(process.env).listen(8080)
}
