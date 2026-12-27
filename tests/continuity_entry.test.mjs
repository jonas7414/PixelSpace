import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../Library/Jonas/'+path,import.meta.url),'utf8')
for(const pack of ['CorgiSpace','KnowledgeBase'])test(pack+' exposes both tools without eager imports',()=>{
  const kit=read('WorkspaceKit.md')
  for(const name of ['continuity','dual-window']){
    assert(read(pack+'.md').includes('- '+name+'.js\n'))
    assert(kit.includes('workspaceTool("'+name+'"'))
  }
  for(const command of ['Continue workspace','Dual window'])assert(kit.includes('Workspace: '+command+'"'))
  assert(read(pack+'/Workspace.md').includes('jonasWorkspaceKit.dual'))
})
