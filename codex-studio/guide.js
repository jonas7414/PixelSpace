// The build embeds only the local, reviewed reference. No Space lookup.
const editorGuide=__EDITOR_GUIDE__
function guideFor(text,excerpt,budget,chat=false){
  const [intro,...examples]=editorGuide.split('\n## ')
  const query=text+'\n'+(excerpt||'')
  const patterns=[/流程圖|flowchart|流程图|流程示意/i,/時序|序列圖|时序|sequence/i,/心智|腦圖|思[维維]导图|mindmap|mind map/i,/甘特|排程圖|gantt/i,/動畫|动画|動態演示|流程演示|演示流程|animation|canvas|draw\(t\)/i,/svg|向量圖|架構圖|拓撲|原理圖|記憶體配置|architecture/i,/html|css|資訊圖|分層|圖卡|卡片|佈局|排版圖/i]
  const general=/mermaid|圖表|图表|diagram/i.test(query)
  const skill=explicitSkill(text)
  if(!skill&&chat&&!general&&!patterns.some(re=>re.test(query))&&!/筆記|markdown|待辦|清單|標題|表格/i.test(text))return ''
  const base=chat?intro.split('編輯與建立時')[0]+'對話模式只提供說明與可貼上的 Markdown，不聲稱已編輯。':intro
  if(skill){
    const lead=base+'\n使用技能 /'+skill.name+'（'+skill.title+'）。遵守本次模式的輸出格式，僅處理指定內容。\n'
    const all=lead+skill.body+'\n'
    if(all.length<=budget)return all
    const brief=lead+skill.body.split('```')[0]+'\n'
    ensure(brief.length<=budget,'技能與內容過長，請縮短輸入或只送選取段落。')
    return brief
  }
  let out=base+'\n'
  if(out.length>budget)return ''
  const keys=patterns.map((re,i)=>[i,re.test(text)?3:re.test(excerpt||'')?2:general&&i<4?1:0])
  for(const [i,priority] of keys.sort((a,b)=>b[1]-a[1])){
    if(!priority)continue
    const section='## '+examples[i]+'\n'
    const brief=section.split('```')[0]
    if(out.length+section.length<=budget)out+=section
    else if(out.length+brief.length<=budget)out+=brief
  }
  return out
}
