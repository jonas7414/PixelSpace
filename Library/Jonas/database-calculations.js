// No page access here. The caller supplies a fresh set of readable rows for this Space.
const ensure=(ok,message)=>{if(!ok)throw Error(message)}
const invalid='關聯或彙總設定無效 · Invalid relation or rollup'
const syntax='公式無效或太長 · Invalid or excessive formula'
const keyPattern=/^db_[\p{L}\p{N}_-]+$/u
const boundedName=s=>typeof s==='string'&&/^[\p{L}\p{N}_ -]{1,55}$/u.test(s)&&s===s.trim()
const derived=type=>type==='formula'||type==='rollup'

export function relationIds(value){
  if(value==='')return []
  ensure(typeof value==='string'&&value.length<=2000&&!/[\x00-\x1f]/.test(value),invalid)
  const ids=value.split(',').map(s=>s.trim())
  ensure(ids.length<=50&&new Set(ids).size===ids.length&&ids.every(id=>/^R-[a-f0-9-]+$/.test(id)),invalid)
  return ids
}

// Parse a bounded arithmetic grammar once into postfix tokens. A reference is
// resolved at compile time, never interpreted as a property path or source.
function parse(expression,columns){
  ensure(typeof expression==='string'&&expression.length<=512&&!/[\x00-\x1f]/.test(expression),syntax)
  const pattern=/\[[^[\]]+\]|\d+(?:\.\d+)?|\.\d+|[()+*/-]/y
  const tokens=[]
  for(let pos=0;pos<expression.length;){
    if(expression[pos]===' '){pos++;continue}
    pattern.lastIndex=pos
    const match=pattern.exec(expression)
    ensure(match&&tokens.length<128,syntax)
    tokens.push(match[0])
    pos=pattern.lastIndex
  }
  const output=[]
  let i=0
  function atom(depth){
    ensure(depth<=24&&i<tokens.length,syntax)
    const t=tokens[i++]
    if(t==='+'||t==='-'){
      atom(depth+1)
      if(t==='-')output.push('negate')
    }else if(t==='('){
      sum(depth+1)
      ensure(tokens[i++]===')',syntax)
    }else if(t.startsWith('[')){
      const field=columns.get(t.slice(1,-1))
      ensure(field&&(field.type==='number'||derived(field.type)),'請指定唯一的數值欄位 · Expected a unique numeric field')
      output.push(field)
    }else{
      const n=Number(t)
      ensure(Number.isFinite(n),syntax)
      output.push(n)
    }
  }
  function product(depth){
    atom(depth)
    while(tokens[i]==='*'||tokens[i]==='/'){
      const op=tokens[i++]
      atom(depth)
      output.push(op)
    }
  }
  function sum(depth){
    product(depth)
    while(tokens[i]==='+'||tokens[i]==='-'){
      const op=tokens[i++]
      product(depth)
      output.push(op)
    }
  }
  sum(0)
  ensure(i===tokens.length,syntax)
  return output
}

const plans=new WeakMap()
const sameField=(f,s)=>f.key===s.key&&f.label===s.label&&f.type===s.type&&
  f.target===s.target&&f.relation===s.relation&&f.aggregate===s.aggregate&&
  f.field===s.field&&f.expression===s.expression
function planFor(db){
  ensure(Array.isArray(db?.fields),invalid)
  const previous=plans.get(db)
  if(previous&&previous.fields.length===db.fields.length&&
      db.fields.every((f,i)=>sameField(f,previous.fields[i])))return previous.steps

  // Retain only schema details. A target, row and calculated value never
  // survive a call, even if the schema is shared across many queries.
  const fields=db.fields.map(({key,label,type,target,relation,aggregate,field,expression})=>
    ({key,label,type,target,relation,aggregate,field,expression}))
  const byKey=new Map(),columns=new Map()
  let count=0
  for(const f of fields){
    ensure(typeof f.key==='string'&&keyPattern.test(f.key)&&!byKey.has(f.key)&&boundedName(f.label),invalid)
    byKey.set(f.key,f)
    for(const name of new Set([f.key,f.label]))columns.set(name,columns.has(name)?null:f)
    if(f.type==='relation'||derived(f.type))ensure(++count<=64,'關聯與計算欄位合計上限為 64 · Up to 64 linked or computed fields')
    if(f.type==='relation')ensure(boundedName(f.target),invalid)
  }
  const visiting=new Set(),done=new Set(),steps=[]
  function visit(f){
    if(done.has(f)||!derived(f.type))return
    ensure(!visiting.has(f),'公式循環引用 · Formula cycle')
    visiting.add(f)
    if(f.type==='formula'){
      const tokens=parse(f.expression,columns)
      for(const token of tokens)if(typeof token==='object')visit(token)
      steps.push({f,tokens})
    }else{
      const link=byKey.get(f.relation)
      ensure(link?.type==='relation'&&['count','sum','avg'].includes(f.aggregate),invalid)
      ensure(f.aggregate==='count'?f.field===undefined||f.field==='':typeof f.field==='string'&&keyPattern.test(f.field),invalid)
      steps.push({f,link})
    }
    visiting.delete(f)
    done.add(f)
  }
  for(const f of fields)visit(f)
  plans.set(db,{fields,steps})
  return steps
}

export function validateFields(db){
  planFor(db)
  return db
}

const numeric=n=>n===''||n===undefined?'':typeof n!=='number'?'#VALUE!':Number.isFinite(n)?n:'#NUM!'
function evaluate(tokens,data){
  const stack=[]
  for(const token of tokens){
    if(typeof token==='number')stack.push(token)
    else if(typeof token==='object')stack.push(token.type==='number'?numeric(data[token.key]):data[token.key])
    else{
      const b=stack.pop(),a=token==='negate'?0:stack.pop()
      if(typeof a==='string'&&a)return a
      if(typeof b==='string'&&b)return b
      if(a===''||b===''){stack.push('');continue}
      if(token==='/'&&b===0)return '#DIV/0!'
      const value=token==='+'?a+b:token==='*'?a*b:token==='/'?a/b:a-b
      if(!Number.isFinite(value))return '#NUM!'
      stack.push(value)
    }
  }
  return stack[0]
}

function rollup(f,link,data,targets){
  const target=targets?.get(link.target)
  if(target?.db?.name!==link.target||!Array.isArray(target.db.fields)||typeof target.rows?.get!=='function')return '#REF!'
  if(f.aggregate!=='count'&&!target.db.fields.some(col=>col?.key===f.field&&col.type==='number'))return '#REF!'
  let ids
  try{ids=relationIds(data[link.key]===undefined?'':data[link.key])}catch{return '#REF!'}
  let total=0,filled=0
  for(const id of ids){
    const row=target.rows.get('Databases/'+link.target+'/'+id)
    if(!row||typeof row!=='object')return '#REF!'
    if(f.aggregate==='count')continue
    const n=numeric(row[f.field])
    if(n==='')continue
    if(typeof n==='string')return n
    total+=n
    if(!Number.isFinite(total))return '#NUM!'
    filled++
  }
  if(f.aggregate==='count')return ids.length
  return filled?f.aggregate==='avg'?total/filled:total:''
}

export function compute(db,data,targets){
  const out={...data}
  for(const {f,tokens,link} of planFor(db)){
    out[f.key]=tokens?evaluate(tokens,out):rollup(f,link,out,targets)
  }
  return out
}
