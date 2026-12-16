// Static, single-note export. Never attach the renderer's raw HTML to the live page.
const tags = new Set('p div span br hr h1 h2 h3 h4 h5 h6 b i strong em u s del mark small sub sup blockquote pre code ol ul li table thead tbody tr th td a input img details summary kbd'.split(' '))
const styles = [
  'body{font:1rem/1.65 system-ui,sans-serif;color:#252729;background:white;margin:2rem auto;padding:0 5%;max-width:48rem;overflow-wrap:anywhere}',
  'h1,h2,h3,h4,h5,h6{line-height:1.3;break-after:avoid}h1{font-size:2em}a{color:#2356a6}',
  'pre,code{background:#f4f5f6;border-radius:4px;font-size:.92em}pre{padding:1em;white-space:pre-wrap;overflow-wrap:anywhere}',
  'blockquote{border-left:3px solid #a3a7ae;padding-left:1em;margin-left:0}hr{border:0;border-top:1px solid #ccc}',
  'table{border-collapse:collapse;width:100%}th,td{padding:.4em .6em;border:1px solid #bbb;overflow-wrap:anywhere}',
  'li:has(>span>input){list-style:none}input{vertical-align:middle}img{max-width:100%;height:auto;vertical-align:middle}',
  'tr,img,li{break-inside:avoid} @media print{body{max-width:none;padding:0;margin:0}img{max-height:88vh;object-fit:contain}}'
].join('\n')

function safeTree(html) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const el of template.content.querySelectorAll('*')) {
    if (!tags.has(el.localName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      el.remove()
      continue
    }
    const attr = name=>el.getAttribute(name) || ''
    const href=attr('href'), src=attr('src'), alt=attr('alt'), width=el.style.width
    const checked=el.hasAttribute('checked'), type=attr('type'), lang=attr('data-lang')
    for (const name of el.getAttributeNames()) el.removeAttribute(name)
    if (el.localName==='a' && /^https?:\/\/|^mailto:|^#/i.test(href)) {
      el.setAttribute('href',href)
      el.rel='noopener noreferrer'
    }
    if (el.localName==='input') {
      if (type!=='checkbox') {el.remove();continue}
      el.type='checkbox'
      el.disabled=true
      el.defaultChecked=checked
    }
    if (el.localName==='img') {
      el.dataset.source=src
      el.alt=alt
      if (/^\d+(\.\d+)?(px|%)$/.test(width)) el.style.width=width
    }
    if (el.localName==='pre' && lang==='mermaid') el.dataset.diagram='1'
    if (el.localName==='details') el.open=true
  }
  return template
}

async function embed(img,client) {
  const src=img.dataset.source
  delete img.dataset.source
  if (!src.startsWith('.fs/')) return false
  const path=decodeURIComponent(src.slice(4))
  if (path.split('/').some(p=>!p || /^(?:\.|_plug$|library$|ps-recycle$|@eadir$)/i.test(p)) ||
      /[:\\?#\x00-\x1f]/.test(path) || !/\.(png|jpe?g|webp|gif|avif)$/i.test(path)) return false
  const {data}=await client.space.readDocument(path)
  const type=path.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg')
  const blob=new Blob([data],{type:'image/'+type})
  const reader=new FileReader()
  const url=await new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result)
    reader.onerror=reject
    reader.readAsDataURL(blob)
  })
  const test=new Image()
  test.src=url
  await test.decode()
  img.src=url
  return true
}

async function build(html,client,pele,opts) {
  const template=safeTree(html)
  const root=template.content
  let missing=0
  for (const img of root.querySelectorAll('img')) {
    if (!opts.images) {img.remove();continue}
    try {
      if (await embed(img,client)) continue
    } catch { /* Keep a visible placeholder for unreadable attachments. */ }
    missing++
    img.replaceWith(document.createTextNode('〔'+(img.alt || '未嵌入圖片')+'〕'))
  }
  for (const pre of root.querySelectorAll('pre[data-diagram]')) {
    pre.querySelectorAll('br').forEach(br=>br.replaceWith('\n'))
    try {
      const {svg}=pele.render(pre.textContent.replaceAll('\u00a0',' '))
      const img=document.createElement('img')
      img.alt='Mermaid'
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
      pre.replaceWith(img)
    } catch { missing++; delete pre.dataset.diagram }
  }
  const first=root.firstElementChild
  if (opts.title && !(first?.matches('h1') && first.textContent.trim()===opts.heading)) {
    const h=document.createElement('h1')
    h.textContent=opts.heading
    root.prepend(h)
  }
  const title=document.createElement('title')
  title.textContent=opts.filename
  const css=styles+(opts.pdf?'\n@page{size:'+opts.size+';margin:16mm}html{font-size:'+opts.scale+'%}':'')
  const output='<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">'+
    title.outerHTML+'<style>'+css+'</style></head><body>'+template.innerHTML+'</body></html>'
  return {output,missing}
}

function download(html,name) {
  const link=document.createElement('a')
  link.download=name+'.html'
  link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

async function printPage(html,dialog) {
  dialog.querySelector('iframe')?.remove()
  const frame=document.createElement('iframe')
  frame.title='匯出列印預覽'
  frame.style.cssText='position:fixed;left:-10000px;width:800px;height:1000px;border:0'
  const ready=new Promise(resolve=>{frame.onload=resolve})
  frame.srcdoc=html
  dialog.append(frame)
  await ready
  if (!dialog.open) return
  try {
    await frame.contentDocument.fonts.ready
    await Promise.all([...frame.contentDocument.images].map(i=>i.decode()))
    if (!dialog.open) return
    frame.contentWindow.onafterprint=()=>dialog.close()
    frame.contentWindow.print()
  } catch (error) {frame.remove();throw error}
}

export function openExport(client,page,source,html,pele,english=false) {
  const tr=(zh,en)=>english?en:zh
  const dialog=document.createElement('dialog')
  dialog.className='ps-export'
  dialog.setAttribute('aria-label',tr('匯出筆記','Export note'))
  dialog.innerHTML=[
    '<form><header>'+tr('匯出筆記','Export note')+'<button type="button" aria-label="'+tr('關閉','Close')+'">×</button></header>',
    '<label>'+tr('匯出格式','Format')+'<select name="format"><option>PDF</option><option>HTML</option></select></label>',
    '<label>'+tr('檔案名稱','File name')+'<input name="filename" required maxlength="120"></label>',
    '<label>'+tr('紙張大小','Paper size')+'<select name="paper"><option>A4</option><option>A3</option><option>Letter</option></select></label>',
    '<label>'+tr('縮放比例','Scale')+'<select name="scale"><option value="75">75%</option><option value="90">90%</option><option value="100" selected>100%</option><option value="125">125%</option></select></label>',
    '<label>'+tr('包含筆記標題','Include note title')+'<input type="checkbox" name="heading" checked></label>',
    '<label>'+tr('嵌入本機圖片','Embed local images')+'<input type="checkbox" name="images" checked></label>',
    '<p role="status"></p><footer><button type="button">'+tr('取消','Cancel')+'</button><button type="submit">'+tr('匯出','Export')+'</button></footer></form>'
  ].join('')
  const form=dialog.firstChild, fields=form.elements
  const status=form.querySelector('p'), submit=form.querySelector('[type=submit]')
  const heading=page.split('/').pop()
  fields.filename.value=heading.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,120)
  for (const b of form.querySelectorAll('[type=button]')) b.onclick=()=>dialog.close()
  const pdf=()=>fields.format.value==='PDF'
  let prepared
  function refresh() {
    prepared=null
    fields.paper.parentElement.hidden=fields.scale.parentElement.hidden=!pdf()
    status.textContent=pdf()?tr('只匯出本頁。在列印視窗選擇「另存為 PDF」，並確認檔名。','Current page only. Choose Save as PDF in the print dialog and check the file name.'):tr('只匯出本頁，下載可離線開啟的 HTML。','Download the current page as a standalone HTML file.')
    submit.textContent=tr('匯出','Export')
  }
  form.oninput=refresh
  refresh()
  const valid=()=>client.currentName()===page && client.editorView.state.doc.toString()===source
  form.onsubmit=async e=>{
    e.preventDefault()
    const filename=fields.filename.value.trim().replace(/\.(pdf|html)$/i,'')
    if (!filename || /[\\/:*?"<>|\x00-\x1f]/.test(filename)) {
      status.textContent=tr('請輸入有效的檔案名稱。','Enter a valid file name.')
      return
    }
    if (!valid()) {status.textContent=tr('筆記已變更，請重新開啟匯出。','The note changed. Reopen the export dialog.');return}
    const opts={pdf:pdf(),size:fields.paper.value,scale:fields.scale.value,images:fields.images.checked,
      title:fields.heading.checked,heading,filename}
    const disable=flag=>form.querySelectorAll('input,select,[type=submit]').forEach(el=>el.disabled=flag)
    disable(true)
    status.textContent=tr('正在準備檔案…','Preparing file…')
    try {
      const result=prepared || await build(html,client,pele,opts)
      if (!dialog.open) return
      if (!valid()) {status.textContent=tr('筆記已變更，請重新開啟匯出。','The note changed. Reopen the export dialog.');return}
      if (result.missing && !prepared) {
        prepared=result
        status.textContent=result.missing+tr(' 個圖片或圖表無法嵌入，將保留文字或原始碼。',' images or diagrams could not be embedded. Text or source will be kept.')
        submit.textContent=tr('仍要匯出','Export anyway')
        return
      }
      if (opts.pdf) {
        status.textContent=tr('請在列印視窗選擇「另存為 PDF」。','Choose Save as PDF in the print dialog.')
        await printPage(result.output,dialog)
      } else {
        download(result.output,filename)
        dialog.close()
      }
    } catch {status.textContent=tr('無法匯出。請檢查附件或瀏覽器列印權限。','Export failed. Check attachments and print permissions.')}
    finally {disable(false)}
  }
  // The editor also binds Escape. Handle it before its document shortcuts.
  function escape(event) {
    if (event.key==='Escape' && !event.isComposing && dialog.open &&
        dialog.contains(document.activeElement)) {
      event.preventDefault()
      event.stopPropagation()
      dialog.close()
    }
  }
  window.addEventListener('keydown',escape,true)
  dialog.onclose=()=>{
    window.removeEventListener('keydown',escape,true)
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
}
