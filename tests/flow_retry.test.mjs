import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

async function moduleFrom(name){
  const file=new URL('../Library/Jonas/KnowledgeBase/'+name,import.meta.url)
  return import('data:text/javascript;base64,'+readFileSync(file).toString('base64'))
}
const {parse}=await moduleFrom('pele-1.13.0.js')
const {hasRetryConflict}=await moduleFrom('flow-editor.js')
const login=`flowchart TD
    A[開始] --> B[輸入帳號密碼]
    B --> C[驗證帳號密碼]
    C -->|成功| D[進入首頁]
    C -->|失敗| E[顯示錯誤]
    E --> B
    D --> F[結束]`

test('reject an unconditional exit on the retry step of the original login example',()=>{
  assert.equal(hasRetryConflict(parse(login+'\n    E --> F[結束]')),true)
  assert.equal(hasRetryConflict(parse(login)),false)
})

test('allow a deliberate retry / cancel decision and ordinary parallel branches',()=>{
  const choice=login.replace('E --> B','E -->|重試| B\n    E -->|取消| F')
  assert.equal(hasRetryConflict(parse(choice)),false)
  assert.equal(hasRetryConflict(parse('flowchart TD\n A --> B\n A --> C[結束]')),false)
})
