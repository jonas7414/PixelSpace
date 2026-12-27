import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const rootByPack=new Map()
const phrases=['Welcome','OakNeedle is here.']
function pdf(){
  const pages=phrases.map((_,i)=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 5 0 R >> >> /Contents '+(6+i)+' 0 R >>')
  const streams=phrases.map(text=>{
    const out='BT /F1 18 Tf 30 350 Td ('+text+') Tj ET\n'
    return '<< /Length '+out.length+' >>\nstream\n'+out+'endstream'
  })
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',...pages,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',...streams]
  let data='%PDF-1.4\n',xref='0000000000 65535 f \n'
  for(const [i,obj] of objects.entries()){
    xref+=String(data.length).padStart(10,'0')+' 00000 n \n'
    data+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
  }
  return data+'xref\n0 8\n'+xref+'trailer\n<< /Root 1 0 R /Size 8 >>\nstartxref\n'+data.length+'\n%%EOF\n'
}
export function addHubFixtures(write,pack,fence,root){
  rootByPack.set(pack,root)
  write('Manual.pdf',pdf())
  write('Notes.md','A short OakNeedle note for '+pack)
  for(const ext of ['txt','tsv','csv'])write('Table.'+ext,'Column,OakNeedle\n')
  write('Config.txt','OakNeedle excluded')
}
export async function checkHub(p,open,pack){
  const root=rootByPack.get(pack)
  const original=fs.readFileSync(path.join(root,'Manual.pdf'))
  const scope=await p.evaluate(()=>new URL(document.baseURI).pathname)
  const command=name=>p.evaluate(name=>client.clientSystem.localSyscall('system.invokeCommand',['Workspace: '+name]),name)
  const hub=p.locator('.jwh[open]'),desk=p.locator('#jsd-reference')
  const input=hub.locator('input[type=search]')
  const key='OakNeedle'
  const attachment=name=>hub.locator('.jwh-results button[data-source=attachment][data-path="'+name+'"]')
  const result=attachment('Manual.pdf')
  const upload=async(scope,sha256)=>{
    const entry={path:'Manual.pdf',sha256,text:phrases.join('\n'),pages:phrases.map((text,i)=>({text,page:i+1}))}
    const image='附件/image-abcdef.png'
    const photo={path:image,sha256:digest(fs.readFileSync(path.join(root,image))),text:'Photo '+key}
    const buffer=Buffer.from(JSON.stringify({format:'ocr/1',scope,files:[entry,photo]}))
    await hub.locator('.jwa-controls input[type=file]').setInputFiles({buffer,mimeType:'application/json',name:'local.json'})
  }
  const search=async()=>{
    await input.fill('')
    await input.fill(key)
    await attachment('Table.csv').waitFor()
    await hub.locator('[data-attachment-summary]').waitFor()
  }
  await command('Unified Search')
  await search()
  for(const ext of ['tsv','txt'])await attachment('Table.'+ext).waitFor()
  await hub.locator('.jwh-results button').filter({hasText:'Notes'}).first().waitFor()
  assert.equal(await attachment('Config.txt').count(),0)
  assert.equal(await result.count(),0)
  await upload('/another/',digest(original))
  await hub.locator('.jwa-controls small').filter({hasText:'無法讀取'}).waitFor()
  await search()
  assert.equal(await result.count(),0)
  await upload(scope,digest('wrong'))
  await hub.locator('.jwa-controls small').filter({hasText:'單次載入'}).waitFor()
  await search()
  await attachment('附件/image-abcdef.png').waitFor()
  assert.equal(await result.count(),0)
  console.log(pack,'mixed note/CSV/TSV/TXT, image, protected names, isolated index and stale PDF PASS')
  await upload(scope,digest(original))
  await search()
  await hub.locator('button[data-source=attachment][data-path="Manual.pdf"][data-page="2"]').click()
  await desk.locator('[data-pdf-text]').filter({hasText:key}).waitFor()
  assert.match(await desk.locator('object').getAttribute('data'),/#page=2$/)
  await desk.getByPlaceholder('頁面註記').fill('Local annotation '+pack)
  await desk.locator('[data-pdf-text]').evaluate(el=>{
    const node=el.firstChild
    const selection=getSelection()
    selection.setBaseAndExtent(node,0,node,9)
    document.dispatchEvent(new Event('selectionchange'))
    el.dispatchEvent(new Event('mouseup',{bubbles:true}))
  })
  await desk.locator('[data-pdf-save]').click()
  const highlight=desk.locator('[data-pdf-text] mark')
  await highlight.waitFor()
  assert.equal(await highlight.first().textContent(),key)
  await desk.getByText('關閉',{exact:true}).click()
  await command('Reference pane')
  await desk.getByText('Manual.pdf',{exact:true}).click()
  await desk.locator('[data-pdf-jump]').first().click()
  await highlight.waitFor()
  assert.equal(await highlight.first().textContent(),key)
  assert.match(await desk.innerText(),new RegExp('Local annotation '+pack))
  assert.match(await desk.locator('object').getAttribute('data'),/#page=2$/)
  p.once('dialog',d=>d.accept())
  await desk.locator('[data-pdf-delete]').first().click()
  await highlight.waitFor({state:'detached'})
  assert.deepEqual(fs.readFileSync(path.join(root,'Manual.pdf')),original)
  await desk.getByText('關閉',{exact:true}).click()
  console.log(pack,'page jump, selection, persisted annotation, removal and unchanged PDF bytes PASS')
  await command('Unified Search')
  await hub.getByText('清除索引',{exact:true}).click()
  await search()
  assert.equal(await result.count(),0)
  assert.equal(await attachment('附件/image-abcdef.png').count(),0)
  await hub.getByText('關閉',{exact:true}).click()
  console.log(pack,'disconnect removes OCR snippets PASS')
}
