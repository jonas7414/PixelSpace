// Coordinates never leave the editor. The MCP receives fresh opaque refs.
const pageKinds={text:'段落',heading:'標題',list:'清單',table:'表格',toggle:'摺疊',code:'程式碼',flowchart:'流程圖',
  sequence:'時序圖',mindmap:'心智圖',gantt:'甘特圖',svg:'SVG','html-diagram':'HTML','js-animation':'動畫',other:'其他'}
const diagramKinds=['flowchart','sequence','mindmap','gantt']
const pageTheme=base+'.fs/Library/Jonas/'+(base==='/clay-notes/'?'CorgiSpace/':'KnowledgeBase/')
const pageBytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength
const pageKind=k=>t(pageKinds[k]||k,k)
const pageWarning='筆記、選取或授權已變更，請重新比較。'
function pageSafe(text){
  inert(text)
  ensure(!/(?:BEGIN [\w ]*PRIVATE KEY|\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password)\s*[:=]\s*\S|Bearer\s+[\w.-]{12,}|\bsk-[a-zA-Z0-9_-]{14,})/i.test(text),
    '片段疑似含憑證，請先移除。')
  ensure(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)&&!/[\ud800-\udfff]/u.test(text),'文字編碼異常。')
}
function pageDiagram(text){
  const header=text.trimStart().split('\n').find(line=>!line.trim().startsWith('%%')&&line.trim())||''
  if(/^\s*(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b/.test(header))return 'flowchart'
  if(/^\s*sequenceDiagram\b/.test(header))return 'sequence'
  if(/^\s*mindmap\b/.test(header))return 'mindmap'
  if(/^\s*gantt\b/.test(header))return 'gantt'
}
function pageItem(text,{type,from,to}){
  const raw=text.slice(from,to)
  const data={type,from,to,raw,text:raw,kind:'other',edit:false}
  if(type==='FencedCode'){
    const match=/^( {0,3})(`{3,}|~{3,})[ \t]*([^\n]*)\n([\s\S]*?)\n( {0,3}(?:`{3,}|~{3,})[ \t]*)$/.exec(raw)
    data.kind='code'
    if(match){
      const language=match[3].trim().toLowerCase()
      const kind=language==='mermaid'?pageDiagram(match[4]):['svg','html-diagram','js-animation'].includes(language)?language:null
      if(kind){
        data.kind=kind
        data.edit=kind!=='js-animation'
        data.text=match[4]
        data.prefix=raw.slice(0,raw.indexOf('\n')+1)
        data.suffix='\n'+match[5]
      }
    }
  }else if(/^#{1,6}(?:\s|$)/.test(raw)||/Heading/.test(type)){
    data.kind='heading'
    data.level=raw.match(/^#+/)?.[0].length||Number(type.match(/\d/)?.[0])||1
  }else if(/List/.test(type))data.kind=/^ *- ▸ /m.test(raw)?'toggle':'list'
  else if(/Table/.test(type))data.kind='table'
  else if(type==='Paragraph'){
    data.kind='text'
    data.edit=!/^[ \t]*(?:[>#]|[-+*]\s|\d+[.)]\s|\||`{3,}|~{3,}|---|<)/m.test(raw)
  }
  return data
}
async function pageParse(text){
  const [{blocks},tree]=await Promise.all([import(pageTheme+'block-drag.js'),
    window.client.clientSystem.localSyscall('markdown.parseMarkdown',[text])])
  // Same line coordinates as a CodeMirror Text, also for an uncommitted draft.
  const doc={sliceString:(a,b)=>text.slice(a,b),lineAt(pos){
    const end=text.indexOf('\n',pos)
    return {from:pos===0?0:text.lastIndexOf('\n',pos-1)+1,to:end<0?text.length:end}
  }}
  const nodes=blocks(doc,tree,text)
  ensure(nodes.length&&nodes.length<=8192,'區塊無法完整解析。請檢查圍欄和筆記長度。')
  return nodes.map(n=>pageItem(text,n))
}
function pageSlice(items,range,{from,to}){
  if(range==='page')return items
  if(range==='section'){
    const start=items.findLastIndex(b=>b.kind==='heading'&&b.from<=from)
    ensure(start>=0,'請將游標移到要處理的小節，或改用選取。')
    const end=items.findIndex((b,i)=>i>start&&b.kind==='heading'&&b.level<=items[start].level)
    return items.slice(start,end<0?undefined:end)
  }
  ensure(range==='selection'&&from<to,'請先選取要處理的文字或完整圖表。')
  return items.filter(b=>b.to>from&&b.from<to).map(b=>{
    if(from<=b.from&&to>=b.to)return b
    ensure(b.kind==='text','請完整選取圖表、標題、清單或其他結構區塊。')
    const start=Math.max(from,b.from),end=Math.min(to,b.to)
    const text=b.raw.slice(start-b.from,end-b.from)
    return {...b,from:start,to:end,raw:text,text,partial:true}
  })
}
function pageMap(job){
  const result=[],counts={}
  let section=''
  for(const b of pageSlice(job.items,job.range,job.cursor)){
    if(!b.text.trim())continue
    pageSafe(b.text)
    ensure(b.text.length<=16000,'單一區塊過大，請縮小選取範圍。')
    if(b.kind==='heading')section=b.text.replace(/^#+\s*/,'').trim().slice(0,120).replace(/[\ud800-\udbff]$/,'')
    const ref=uid(),number=counts[b.kind]=(counts[b.kind]||0)+1
    job.map.set(ref,{...b,number})
    result.push({ref,kind:b.kind,text:b.text,edit:b.edit,...(section?{section}:{})})
  }
  ensure(result.length>0&&result.length<=60,'請選取 1 至 60 個一般區塊，頁首設定不會送出。')
  return result
}
// Only native MCP sees the unique anchor. Extra context is identical on both
// sides, even if the selected source occurs twice in the document.
function pageAnchor(text,from,to,value){
  for(let radius=0;radius<=4096;radius=radius?radius*2:8){
    let start=Math.max(0,from-radius),end=Math.min(text.length,to+radius)
    if(/[\udc00-\udfff]/.test(text[start]))start--
    if(/[\udc00-\udfff]/.test(text[end]))end++
    const oldText=text.slice(start,end)
    if(!oldText||text.indexOf(oldText)!==start||text.lastIndexOf(oldText)!==start)continue
    return {oldText,newText:text.slice(start,from)+value+text.slice(to,end)}
  }
  throw new NoteError('找不到唯一修改位置，請縮小選取範圍。')
}
// Verify that the dry-run diff really describes our locally calculated text.
// Native MCP uses unified diffs with optional missing-newline markers.
function pageDiff(before,after,diff){
  if(typeof diff!=='string')return false
  if(diff===after)return true
  const rows=diff.replaceAll('\r\n','\n').split('\n')
  if(!rows[0]?.startsWith('--- ')||!rows[1]?.startsWith('+++ '))return false
  const lines=before.match(/[^\n]*\n|[^\n]+$/g)||[]
  let pos=0,index=2,changed=false
  const out=[]
  while(index<rows.length&&rows[index]){
    const m=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(rows[index++])
    if(!m)return false
    let minus=Number(m[2]??1),plus=Number(m[4]??1)
    const start=Number(m[1])-(minus?1:0)
    if(start<pos||start>lines.length)return false
    out.push(...lines.slice(pos,start))
    pos=start
    if(out.length!==Number(m[3])-(plus?1:0))return false
    while(minus||plus){
      const row=rows[index++]
      if(!row||!/^[-+ ]/.test(row))return false
      let value=row.slice(1)+'\n'
      if(rows[index]==='\\ No newline at end of file'){index++;value=row.slice(1)}
      if(row[0]!=='+'){if(--minus<0||lines[pos++]!==value)return false}
      if(row[0]!=='-'){if(--plus<0)return false;out.push(value)}
      if(row[0]!==' ')changed=true
    }
  }
  return changed&&!rows.slice(index).some(Boolean)&&out.concat(lines.slice(pos)).join('')===after
}
