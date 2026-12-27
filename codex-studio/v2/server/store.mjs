import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,chmodSync} from 'node:fs'
import {join} from 'node:path'
import {requireField} from './pipe.mjs'

const fields='id,title,updated,pinned,archived,revision,model,effort'
export class StudioStore {
  constructor(home) {
    let file=':memory:'
    if (home) {
      const dir=join(home,'studio-v2')
      mkdirSync(dir,{recursive:true,mode:0o700})
      file=join(dir,'history.db')
    }
    const db=this.db=new DatabaseSync(file)
    if (home) chmodSync(file,0o600)
    db.exec(`
      PRAGMA foreign_keys=ON;
      PRAGMA secure_delete=ON;
      PRAGMA busy_timeout=2000;
      CREATE TABLE IF NOT EXISTS profiles (
        owner TEXT PRIMARY KEY, last TEXT, prefs TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE IF NOT EXISTS sessions (
        owner TEXT NOT NULL, id TEXT NOT NULL, native TEXT NOT NULL,
        title TEXT NOT NULL, updated INTEGER NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0,
        revision INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL, effort TEXT NOT NULL,
        PRIMARY KEY(owner,id)
      );
      CREATE TABLE IF NOT EXISTS turns (
        owner TEXT NOT NULL, chat TEXT NOT NULL, pos INTEGER NOT NULL,
        request TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'working', created INTEGER NOT NULL,
        model TEXT NOT NULL, effort TEXT NOT NULL, image BLOB,
        PRIMARY KEY(owner,chat,pos), UNIQUE(owner,request),
        FOREIGN KEY(owner,chat) REFERENCES sessions(owner,id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS revisions (
        owner TEXT NOT NULL, chat TEXT NOT NULL, pos INTEGER NOT NULL, parent INTEGER NOT NULL, variant INTEGER NOT NULL,
        PRIMARY KEY(owner,chat,pos),
        FOREIGN KEY(owner,chat,pos) REFERENCES turns(owner,chat,pos) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS sessions_recent ON sessions(owner,archived,pinned,updated);
      UPDATE turns SET status='interrupted' WHERE status='working';
    `)
  }
  close(){this.db.close()}
  tx(fn){
    this.db.exec('BEGIN IMMEDIATE')
    try { const out=fn(); this.db.exec('COMMIT'); return out }
    catch(e){this.db.exec('ROLLBACK'); throw e}
  }
  profile(owner){
    const row=this.db.prepare('SELECT last,prefs FROM profiles WHERE owner=?').get(owner)
    return {last:row?.last||null,prefs:row?JSON.parse(row.prefs):{}}
  }
  savePrefs(owner,prefs){
    this.db.prepare('INSERT INTO profiles(owner,prefs) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET prefs=excluded.prefs').run(owner,JSON.stringify(prefs))
  }
  select(owner,id){
    this.db.prepare('INSERT INTO profiles(owner,last) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET last=excluded.last').run(owner,id)
  }
  list(owner,{archived=false,offset=0,query=''}={}){
    requireField(Number.isSafeInteger(offset)&&offset>=0&&typeof archived==='boolean'&&typeof query==='string'&&query.length<=128)
    const rows=this.db.prepare(`SELECT ${fields} FROM sessions WHERE owner=? AND archived=? AND instr(lower(title),lower(?))>0 ORDER BY pinned DESC,updated DESC,id LIMIT 31 OFFSET ?`)
      .all(owner,Number(archived),query,offset)
    return {rows:rows.slice(0,30),next:rows.length>30?offset+30:null}
  }
  find(owner,id){
    requireField(typeof id==='string')
    const row=this.db.prepare(`SELECT ${fields},native FROM sessions WHERE owner=? AND id=?`).get(owner,id)
    requireField(row,404,'missing')
    return row
  }
  page(owner,id,before=Number.MAX_SAFE_INTEGER){
    requireField(Number.isSafeInteger(before)&&before>0)
    const {native,...session}=this.find(owner,id)
    const rows=this.db.prepare(`SELECT pos,question,answer,status,created,model,effort,request,image IS NOT NULL AS hasImage,
      parent,coalesce(variant,1) AS variant FROM turns LEFT JOIN revisions USING(owner,chat,pos) WHERE owner=? AND chat=? AND pos<? ORDER BY pos DESC LIMIT 21`).all(owner,id,before)
    return {session,turns:rows.slice(0,20).reverse(),before:rows.length>20?rows[19].pos:null}
  }
  update(owner,id,op,value){
    const chat=this.find(owner,id)
    if(op==='title'){
      requireField(typeof value==='string'&&value.trim()&&value.length<=100&&!/[\x00-\x1f]/.test(value))
      this.db.prepare('UPDATE sessions SET title=? WHERE owner=? AND id=?').run(value.trim(),owner,id)
    }else{
      requireField((op==='pinned'||op==='archived')&&typeof value==='boolean')
      this.tx(()=>{
        this.db.prepare(`UPDATE sessions SET ${op}=? WHERE owner=? AND id=?`).run(Number(value),owner,id)
        if(op==='archived'&&value)this.unselect(owner,id)
      })
    }
  }
  unselect(owner,id){
    this.db.prepare('UPDATE profiles SET last=NULL WHERE owner=? AND last=?').run(owner,id)
  }
  remove(owner,id){
    this.tx(()=>{
      this.unselect(owner,id)
      this.db.prepare('DELETE FROM sessions WHERE owner=? AND id=?').run(owner,id)
    })
  }
  seen(owner,request){
    return this.db.prepare('SELECT chat,pos,status FROM turns WHERE owner=? AND request=?').get(owner,request)
  }
  image(owner,id,pos){
    requireField(Number.isSafeInteger(pos)&&pos>0&&typeof id==='string')
    const bytes=this.db.prepare('SELECT image FROM turns WHERE owner=? AND chat=? AND pos=?').get(owner,id,pos)?.image
    requireField(bytes,404,'missing')
    return Buffer.from(bytes)
  }
  parent(owner,id,pos){
    requireField(typeof id==='string'&&Number.isSafeInteger(pos)&&pos>0)
    const row=this.db.prepare(`SELECT coalesce(variant,1) AS variant FROM turns LEFT JOIN revisions
      USING(owner,chat,pos) WHERE owner=? AND chat=? AND pos=? AND status='completed'`).get(owner,id,pos)
    requireField(row,404,'missing')
    return row
  }
  begin(owner,chat,native,body,model,effort){
    return this.tx(()=>{
      const now=Date.now(),id=chat?.id||randomUUID()
      if(!chat){
        const title=Array.from(body.question.replace(/\s+/g,' ').trim()).slice(0,48).join('')
        this.db.prepare(`INSERT INTO sessions(owner,id,native,title,updated,model,effort)
          VALUES (?,?,?,?,?,?,?)`).run(owner,id,native,title,now,model,effort)
      }
      const pos=(chat?.revision||0)+1
      this.db.prepare('UPDATE sessions SET revision=?,updated=?,model=?,effort=? WHERE owner=? AND id=?')
        .run(pos,now,model,effort,owner,id)
      this.db.prepare(`INSERT INTO turns(owner,chat,pos,request,question,created,model,effort)
        VALUES(?,?,?,?,?,?,?,?)`).run(owner,id,pos,body.request,body.question,now,model,effort)
      const parent=body.parent??body.reference
      let variant=1
      if(parent!=null){
        variant=this.parent(owner,id,parent).variant+1
        this.db.prepare('INSERT INTO revisions VALUES(?,?,?,?,?)').run(owner,id,pos,parent,variant)
      }
      this.select(owner,id)
      return {chat:id,pos,parent,variant}
    })
  }
  finish(owner,request,status,answer,image){
    const done=this.db.prepare(`UPDATE turns SET status=?,answer=?,image=? WHERE owner=? AND request=? AND status='working'`)
      .run(status,answer,image||null,owner,request)
    requireField(done.changes===1,409,'stale')
  }
}
