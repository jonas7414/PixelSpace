import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'

const source=fs.readFileSync(new URL('../Library/Jonas/database-studio.js',import.meta.url),'utf8')
const db=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {fields,serialize,encode}').toString('base64'))
const roots=new Map()
const body=pack=>'\n## Keep '+pack+'\n\nBody **unchanged**.\n'
const cost=pack=>pack==='KnowledgeBase'?12:44
const first='Databases/Cost/R-aaa',second='Databases/Cost/R-bbb'
const item='Databases/Example/R-299.md'

export function addHubFixtures(write,pack,fence,root){
  roots.set(pack,root)
  const schema=(name,key,label)=>({format:'studio/1',name,views:[],
    fields:[...db.fields(false),{key,label,type:'number'}]})
  const example=schema('Example','db_hours','工時'),target=schema('Cost','db_amount','金額')
  fs.mkdirSync(path.join(root,'Databases/Cost'),{recursive:true})
  for(const table of [example,target])write('Databases/'+table.name+'/Database.md',db.encode(table))
  const row=(table,title,data)=>db.serialize(table,{db_title:title,db_status:'待處理',db_date:'',...data},body(pack))
  for(let i=0;i<300;i++){
    const id=String(i).padStart(3,'0')
    write('Databases/Example/R-'+id+'.md',row(example,'Item '+id,{db_hours:i}))
  }
  write(first+'.md',row(target,'Cost A '+pack,{db_amount:cost(pack)}))
  write(second+'.md',row(target,'Cost B '+pack,{db_amount:8}))
}

export async function checkHub(p,open,pack){
  const root=roots.get(pack)
  const disk=file=>fs.readFileSync(path.join(root,file),'utf8')
  const persisted=async(file,check)=>{
    const end=Date.now()+60000
    for(;;){
      const content=fs.existsSync(path.join(root,file))?disk(file):null
      if(check(content))return content
      assert(Date.now()<end,'Timed out verifying '+file)
      await pause(100)
    }
  }
  const dialog=p.locator('dialog.jds[open]')
  const button=name=>dialog.getByRole('button',{name,exact:true})
  const close=async()=>{
    await dialog.locator('.jds-close').click()
    await dialog.waitFor({state:'hidden'})
  }
  const enter=async page=>{
    await p.evaluate(()=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: Database Studio']))
    await dialog.getByText('Example',{exact:true}).click()
    if(page){
      await button('下一頁').click()
      await dialog.getByText('Item 050',{exact:true}).waitFor()
      assert.equal(await dialog.locator('tbody tr').count(),50)
      const restore=await p.evaluateHandle(()=>{
        const space=client.space,read=space.readPage,own=Object.getOwnPropertyDescriptor(space,'readPage')
        space.readPage=async function(name,...args){
          if(name==='Databases/Example/Database')throw Error('Synthetic preview failure')
          return read.call(this,name,...args)
        }
        return ()=>{if(own)Object.defineProperty(space,'readPage',own);else delete space.readPage}
      })
      try{
        await button('下一頁').click()
        await button('更新').waitFor()
        assert.equal(await dialog.locator('table').count(),0)
        assert.doesNotMatch(await dialog.innerText(),/Item 050/)
      }finally{
        await restore.evaluate(fn=>fn())
        await restore.dispose()
      }
      console.log(pack,'failed second preview request clears old rows PASS')
      await close()
      return enter(false)
    }
    await button('載入全部以搜尋與編輯').click()
    await dialog.locator('.jds-tools input[type=search]').waitFor()
  }
  const search=async()=>{
    await dialog.locator('.jds-tools input[type=search]').fill('Item 299')
    await p.waitForFunction(()=>{
      const rows=document.querySelectorAll('dialog.jds[open] .jds-output tbody tr')
      return rows.length===1&&rows[0].querySelector('input')?.value==='Item 299'
    })
  }
  const form=dialog.locator('.jds-form')
  const field=async(label,type,configure)=>{
    await button('＋ 欄位').click()
    await form.getByPlaceholder('欄位名稱').fill(label)
    await form.locator('select[aria-label=Type]').selectOption(type)
    await configure()
    await button('儲存').click()
    await dialog.locator('th').filter({hasText:label}).waitFor()
  }
  const values=async(sum,twice)=>{
    await search()
    for(const [label,value] of [['合計',sum],['加倍',twice]]){
      const cell=dialog.locator('.jds-output tbody [data-db-value="db_'+label+'"]')
      await cell.filter({hasText:String(value)}).waitFor()
      assert.equal((await cell.textContent()).trim(),String(value))
    }
  }
  const select=(key,value)=>form.locator('[data-db-'+key+']').selectOption(value)
  const original=disk(item),before=disk(first+'.md'),other=disk(second+'.md')
  console.log(pack,'Opening 300-row database')
  await enter(true)
  await button('下一頁').click()
  const firstRow=dialog.locator('.jds-output tbody tr input').first()
  assert.equal(await firstRow.inputValue(),'Item 050')
  assert.equal(await dialog.locator('.jds-output tbody tr').count(),50)
  await button('上一頁').click()
  assert.equal(await firstRow.inputValue(),'Item 000')
  console.log(pack,'Paged preview and indexed search table ready')
  await button('＋ 欄位').click()
  await form.locator('select[aria-label=Type]').selectOption('relation')
  const chooser=await form.locator('[data-db-target]').elementHandle()
  assert.match(await chooser.evaluate(n=>n.innerText),/Cost/)
  await p.evaluate(async()=>{
    const files=await client.clientSystem.localSyscall('space.listFiles',[])
    await client.eventHook.dispatchEvent('file:listed',files.filter(f=>f.name!=='Databases/Cost/Database.md'))
  })
  assert.equal(await chooser.evaluate(n=>n.options.length),0)
  await chooser.dispose()
  await button('更新').click()
  await dialog.locator('.jds-tools input[type=search]').waitFor()
  console.log(pack,'withdrawn target removed from new-field picker PASS')
  await field('成本','relation',()=>select('target','Cost'))
  await field('合計','rollup',async()=>{
    await select('relation','db_成本')
    await select('aggregate','sum')
    await select('source','db_amount')
  })
  await field('加倍','formula',()=>form.locator('[data-db-expression]').fill('[合計] * 2'))
  console.log(pack,'Relation, rollup and formula columns created')
  await persisted('Databases/Example/Database.md',text=>text?.includes('[合計] * 2'))
  assert.equal(disk(item),original)
  await search()
  await dialog.locator('[data-db-link="db_成本"]').click()
  const links=form.locator('select[multiple][data-db-select="db_成本"]')
  assert.match(await links.innerText(),new RegExp('Cost A '+pack))
  await links.selectOption(['R-aaa','R-bbb'])
  await button('儲存').click()
  const sum=cost(pack)+8
  await values(sum,sum*2)
  const stored=await persisted(item,text=>text?.includes('R-bbb'))
  assert.match(stored,/^db_成本: "R-aaa, *R-bbb"$/m)
  assert.doesNotMatch(stored,/^db_(合計|加倍):/m)
  assert.equal(stored.replace(/^db_成本: .*\n/m,''),original)
  console.log(pack,'300-row preview, final row search, cross-table links, rollup, formula and disk body PASS')
  await close()
  await enter(false)
  console.log(pack,'Reopened database with calculated fields')
  await values(sum,sum*2)
  assert.equal(disk(first+'.md'),before)
  assert.equal(disk(second+'.md'),other)

  const revoke=()=>p.evaluate(async name=>{
    const files=await client.clientSystem.localSyscall('space.listFiles',[])
    if(!files.some(f=>f.name===name&&['ro','rw'].includes(f.perm)))throw Error('Missing readable fixture')
    await client.eventHook.dispatchEvent('file:listed',files.map(f=>f.name===name?{...f,perm:'none'}:f))
  },first+'.md')
  const cleared=async()=>{
    assert.equal(await dialog.locator('table,[data-db-select] option,[data-db-value],[data-db-link]').count(),0)
    assert.doesNotMatch(await dialog.textContent(),/Cost [AB] |Item 29\d/)
    const stale=await dialog.locator('input:not([type=search]),textarea').evaluateAll(nodes=>
      nodes.some(n=>/Cost [AB] |Item 29\d|^299$/.test(n.value)))
    assert.equal(stale,false,'Original record fields remain after loss of access')
  }
  const reload=async()=>{
    const draft=dialog.locator('textarea[readonly]')
    if(await draft.count()){
      assert.match(await draft.inputValue(),/^Unsaved (inline|detail)$/)
      p.once('dialog',prompt=>prompt.accept())
    }
    await button('更新').click()
    await values(sum,sum*2)
    assert.equal(disk(item),stored)
  }
  // A stale input callback must not restore options even via a detached picker.
  await dialog.locator('[data-db-link="db_成本"]').click()
  await form.locator('input[aria-label="名稱"]').fill('Unsaved detail')
  const filter=await form.locator('.jds-links input[type=search]').elementHandle()
  const picker=await links.elementHandle()
  assert.match(await links.innerText(),/Cost A /)
  await revoke()
  await cleared()
  await filter.evaluate(n=>{n.value='Cost';n.dispatchEvent(new Event('input',{bubbles:true}))})
  assert.equal(await picker.evaluate(n=>n.options.length),0,'Stale filter restored revoked options')
  await filter.dispose()
  await picker.dispose()
  await cleared()
  await reload()
  console.log(pack,'dirty detail invalidated, stale relation picker cannot repopulate PASS')

  await dialog.locator('.jds-tools input[type=search]').fill('Item 29')
  await p.waitForFunction(()=>document.querySelectorAll('dialog.jds[open] tbody tr').length===10)
  const inline=dialog.locator('tbody tr').last().locator('input[aria-label="名稱"]')
  assert.equal(await inline.inputValue(),'Item 299')
  await inline.fill('Unsaved inline')
  await dialog.locator('tr.jds-dirty').waitFor()
  await p.evaluate(async()=>{
    const files=await client.clientSystem.localSyscall('space.listFiles',[])
    await client.eventHook.dispatchEvent('file:changed','Databases/Example/R-295.md')
    await client.eventHook.dispatchEvent('file:listed',files)
  })
  await cleared()
  await dialog.locator('textarea[readonly]').waitFor()
  await reload()
  await dialog.locator('tbody tr input').first().fill('Unsaved inline')
  await revoke()
  await cleared()
  await reload()
  console.log(pack,'dirty inline edit, untouched records and computed cells invalidated PASS')

  for(const scenario of ['revoke','hidden','failure']){
    const fail=scenario==='failure'
    // Intercept the parent schema before it can reveal the set of linked tables.
    const probe=await p.evaluateHandle(fail=>{
      const space=client.space,read=space.readPage
      const original=Object.getOwnPropertyDescriptor(space,'readPage')
      const state={started:false,restore(){
        state.release()
        if(original)Object.defineProperty(space,'readPage',original)
        else delete space.readPage
      }}
      const gate=new Promise(resolve=>{state.release=resolve})
      space.readPage=async function(name,...args){
        if(name==='Databases/Example/Database'&&!state.started){
          state.started=true
          if(fail)throw Error('Synthetic schema read failure')
          await gate
        }
        return read.call(this,name,...args)
      }
      return state
    },fail)
    let unhide
    try{
      await button('更新').click()
      await p.waitForFunction(state=>state.started,probe)
      if(!fail){
        if(scenario==='hidden'){
          unhide=await p.evaluateHandle(async name=>{
            const pages=client.ui.viewState.allPages
            const item={name,pageDecoration:{hide:true}}
            pages.push(item)
            await client.eventHook.dispatchEvent('page:indexed',name)
            return ()=>{const index=pages.indexOf(item);if(index!==-1)pages.splice(index,1)}
          },first)
        }else await revoke()
        await cleared()
        await probe.evaluate(state=>state.release())
      }
      await p.waitForFunction(()=>document.querySelector('dialog.jds[open] section')?.inert===false)
      await cleared()
    }finally{
      if(unhide){
        await unhide.evaluate(fn=>fn())
        await unhide.dispose()
      }
      await probe.evaluate(state=>state.restore())
      await probe.dispose()
    }
    await reload()
    console.log(pack,scenario,'during schema refresh, no stale completion PASS')
  }

  // A normal write to a related page must invalidate even a same-sized value.
  const changed=before.replace('db_amount: '+cost(pack),'db_amount: '+(cost(pack)+1))
  assert.notEqual(changed,before)
  await p.evaluate(async({first,before,changed})=>{
    if((await client.space.readPage(first)).text!==before)throw Error('Unexpected fixture')
    await client.space.writePage(first,changed)
  },{first,before,changed})
  await persisted(first+'.md',text=>text===changed)
  await button('更新').click()
  await values(sum+1,(sum+1)*2)
  await p.evaluate(async({second,other})=>{
    if((await client.space.readPage(second)).text!==other)throw Error('Unexpected fixture')
    await client.space.deletePage(second)
  },{second,other})
  await persisted(second+'.md',text=>text===null)
  await button('更新').click()
  await values('#REF!','#REF!')
  assert.equal(disk(item),stored)
  await close()
  console.log(pack,'reopen, related amount change, deletion and no partial rollup PASS')
}
