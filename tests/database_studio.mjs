import {readFile} from 'node:fs/promises'
const source=await readFile(new URL('../Library/Jonas/database-studio.js',import.meta.url),'utf8')
const suite="export async function regression(){\n  const db={format:'studio/1',name:'Demo',fields:fields(false),views:[]}\n  db.fields.push({label:'分數',key:'db_score',type:'number'},{label:'有效',key:'db_valid',type:'check'})\n  const view={...defaults(),name:'Rank',filters:[{key:'db_score',op:'>=',val:'2'},{key:'db_valid',op:'=',val:'true'}],sorts:[{key:'db_score',dir:'desc'},{key:'db_title',dir:'asc'}]}\n  db.views.push(view)\n  const rows=[2,12,1,12,17].map((score,i)=>{\n    const row={...blank(db),db_title:['B','D','C','A','E'][i],db_score:score,db_valid:i<4}\n    const body='\\n## Keep\\n\\nBody\\n'\n    const saved=parseRow(db,serialize(db,row,body))\n    ensure(saved.body===body,'body changed')\n    return saved\n  })\n  ensure(project(db,rows,decode(encode(db)).views[0]).map(r=>r.data.db_title).join()==='A,D,B','filter/sort')\n  let failed=0\n  for(const fn of [()=>value(db.fields[2],'2025-02-29'),()=>value(db.fields[3],'bad'),()=>parseRow(db,'---\\nother: 1\\n---\\n'),()=>decode('broken')]){\n    try{fn()}catch{failed++}\n  }\n  ensure(failed===4,'validation')\n  let writes=0\n  const client={space:{readPage:async()=>({text:'new'}),writePage:async()=>{writes++}},currentName:()=>'',isReadOnlyMode:()=>false}\n  try{await adapter(client).put('sample','old','bad')}catch(e){ensure(e.message===stale,'guard')}\n  ensure(writes===0,'stale write')\n  return 'ok'\n}"
const projects="export function projectRegression(){\n  for(const en of [false,true]){\n    const db=decode(encode(projectSchema('Demo',en)))\n    const dates=['2025-12-31','2026-01-01','2026-01-02','','2025-12-30']\n    const rows=dates.map((d,i)=>({data:{db_title:'Task '+i,db_date:d,db_status:db.fields[1].options[i===4?2:0],db_priority:db.fields[3].options[i%3]}}))\n    const a=totals(db,rows,'2026-01-01')\n    ensure(a.done===1&&a.percent===20&&a.high===2&&a.today===1&&a.late===1,'deadline summary')\n    ensure(totals(db,[],'2026-01-01').percent===0,'zero')\n    rows[0].data.db_status=db.fields[1].options[2]\n    const b=totals(db,rows,'2026-01-01')\n    ensure(b.percent===40&&!b.late&&b.high===1,'completed')\n  }\n  return 'ok'\n}"
const code='const navigator={};\n'+source+'\n'+suite+'\n'+projects
const {regression,projectRegression}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
console.log('Database Studio',await regression(), 'Project Studio', projectRegression())

const dbTest=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {fields,serialize,defaults}').toString('base64'))
const schema={format:'studio/1',name:'Preview',fields:dbTest.fields(true),views:[]}
const paths=Array.from({length:500},(_,i)=>'Demo/R-'+String(499-i).padStart(3,'0'))
let reads=0,first,when
const loaded=await dbTest.readRows({async read(path){
  reads++
  return {text:dbTest.serialize(schema,{db_title:path,db_status:'Done',db_date:''},'body')}
}},schema,paths,rows=>{when=reads;first=rows.map(r=>r.path)})
const sorted=dbTest.project(schema,loaded,dbTest.defaults())
if(when!==50||reads!==500||first.length!==50||first.some((path,i)=>path!==sorted[i].path))throw Error('progressive table mismatch')
console.log('500 records, first 50 after 50 reads, baseline order PASS')
