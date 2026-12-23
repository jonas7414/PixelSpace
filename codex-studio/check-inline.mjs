import assert from 'node:assert/strict'
import fs from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
const source=fs.readFileSync(process.argv[3],'utf8')
const extract=(s,start,end)=>{const i=s.indexOf(start),j=s.indexOf(end,i);assert(i>=0&&j>i);return s.slice(i,j)}
const ensure=(ok,m)=>assert(ok,m)
const {insertion}=Function('ensure','inert','NoteError',extract(source,'  function insertion(','  // Preview in')+';return {insertion}')(ensure,()=>{},Error)
for(const [text,pos,expected] of [
 ['A\nB',1,'A\n\nX\n\nB'],['',0,'X'],['repeat\nrepeat\nend',13,'repeat\nrepeat\n\nX\n\nend'],
 ['A\n\nB',2,'A\n\nX\n\nB'],['A',1,'A\n\nX'],['\nB',0,'X\n\nB']
]){
 const result=insertion({note:{text},block:{pos}},'X')
 assert.equal(text?text.replace(result.edits[0].oldText,()=>result.edits[0].newText):result.content,expected)
}
assert.throws(()=>insertion({note:{text:'a'.repeat(12000)},block:{pos:6000}},'X'),/重複/)
console.log('Insert boundaries and repeated text PASS')
const full='Title\n'+'Long private paragraph. '.repeat(240)
const state={doc:{lineAt:()=>({text:'Title',number:1,to:5}),toString:()=>full},selection:{main:{from:5,to:5}},sliceDoc:(a,b)=>full.slice(a,b)}
async function bench(src,mode){
 const functions=extract(src,'  async function prepareNote(','  function parseAnswer(')
 const start=src.includes('function blockPosition()')?'        const position=mode.value':'        if(turns.length||mode.value'
 const preflight=extract(src,start,'        pending=bubble(')
 let active=0,parallel=0
 async function network(){parallel=Math.max(parallel,++active);await sleep(100);active--;return true}
 const env={mode:{value:mode},window:{client:{editorView:{state}}},turns:mode==='chat'?[{user:'q',assistant:'a'.repeat(6800)}]:[],
   ensure,current:()=>'Demo',selected:()=>'Demo',isNew:()=>false,safeNote:()=>true,checkPage:()=>{},selection:{checked:false},
   api:network,identify:network,sync:()=>true,valid:()=>true,guideFor:()=>'',explicitSkill:()=>false,inert:()=>{},
   mcp:{tool:async()=>({text:full,page:'Demo',revision:'1'})}}
 const run=Function(...Object.keys(env),src.slice(0,src.indexOf('export function openStudio'))+
  (src.includes('function blockPosition()')?extract(src,'  function blockPosition()','  function insertion('):'')+
  functions+';return async text=>{let job,prompt;'+preflight+';return prompt}')( ...Object.values(env))
 const t=performance.now(),prompt=await run('加一段')
 const result={parallel,ms:Math.round(performance.now()-t),chars:prompt.length}
 console.log(mode,result)
 return result
}
const prev=fs.readFileSync(process.argv[2],'utf8')
const original=await bench(prev,'edit'),insert=await bench(source,'insert')
assert.equal(original.parallel,1)
assert.equal(insert.parallel,2)
assert(insert.chars<original.chars/10)
assert((await bench(source,'chat')).chars<(await bench(prev,'chat')).chars)
