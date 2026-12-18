import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const file=new URL('../Library/Jonas/KnowledgeBase/image-tools.js',import.meta.url)
const source=readFileSync(file,'utf8')+'\nexport {chartRows,flowSource}'
const {chartRows,flowSource}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))

test('gantt rejects implicit schedule changes and separates sections',()=>{
  for(const task of ['Build :5d','Test :crit, active, 3d','Publish :after task1, 1d']){
    assert.throws(()=>chartRows('gantt\nPlan :2026-01-01, 2d\n'+task,'gantt'))
  }
  const [a,b]=chartRows('gantt\nsection A\nPlan :a, 2026-01-01, 2d\nsection B\nTest :after a, 1d','gantt')
  assert.notEqual(a.group,b.group)
})

test('mind map ranges stop before siblings and preserve nested branches',()=>{
  const [,a,x,b,y]=chartRows('mindmap\n  root\n    A\n      X\n    B\n      Y','mindmap')
  assert.equal(a.end,b.i)
  assert.equal(a.group,b.group)
  assert.notEqual(x.group,y.group)
})
test('sequence control blocks and extra fences cannot be applied',()=>{
  for(const line of ['loop retry','```','%%{init: {}}%%','<script>']){
    assert.throws(()=>flowSource('sequenceDiagram\n A->>B: Hello\n'+line,'sequenceDiagram'))
  }
})

const renderer=new URL('../Library/Jonas/KnowledgeBase/pele-1.13.0.js',import.meta.url)
const {render,parse}=await import('data:text/javascript;base64,'+readFileSync(renderer).toString('base64'))

test('one AI diagram can have prose outside its fence and common flowchart formatting',()=>{
  const code='flowchart TD;\r\n%% 說明\r\nA[登入 (API)] --> B{"完成<br/>驗證?"}'
  for(const tag of ['','mermaid','Mermaid']){
    const reply='以下為圖表\n```'+tag+'\n'+code+'\n```\n說明'
    const result=flowSource(reply)
    assert.equal(result,'flowchart TD\nA["登入 (API)"] --> B{"完成 驗證?"}')
    assert.match(render(result).svg,/<svg/)
    assert.equal(parse(result).edges.length,1)
  }
  assert.equal(flowSource('A --> B'),'flowchart TD\nA --> B')
  assert.match(render(flowSource('graph LR; A --> B;')).svg,/<svg/)
  const shaped='flowchart LR\nA[(DB)] --> B["label (v2)"]'
  assert.equal(flowSource(shaped),shaped)
})

test('reject ambiguous or executable AI blocks and preserve typed diagram constraints',()=>{
  const code='flowchart TD\n A --> B'
  const fence='```mermaid\n'+code+'\n```'
  for(const reply of ['',fence+'\n'+fence,fence+'\n```space-lua\nprint(1)\n```',
    '```lua\n'+code+'\n```',code+'\n%%{init:{}}%%',code+'\nclick A "url"',
    code+'\n<script>',code+'\nstyle A fill:#fff',code+'\n${bad}',code+'\n```']){
    assert.throws(()=>flowSource(reply))
  }
  const sequence='sequenceDiagram\n U->>S: Hello'
  assert.equal(flowSource('說明\n```\n'+sequence+'\n```','sequenceDiagram'),sequence)
  assert.throws(()=>flowSource(fence,'sequenceDiagram'))
})
