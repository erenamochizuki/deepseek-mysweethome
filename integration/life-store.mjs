import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {defaults, originals, pantry, indexBook, chapterAt, clean, requireLife} from './life-library.mjs';

export const uuid = s=>typeof s==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
export function shanghai(now) {
  const d=new Date(now+28800000);
  return {day:d.toISOString().slice(0,10), minute:d.getUTCHours()*60+d.getUTCMinutes()};
}
export function readJSON(file,limit=512*1024) {
  try {
    const stat=fs.lstatSync(file);
    if (!stat.isFile()||stat.size>limit||stat.nlink!==1) return null;
    return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  } catch { return null; }
}
export function publish(file,content) {
  const temp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(temp,content,{mode:0o600, flag:'wx'});
  for(let i=0;;i++){
    try{fs.renameSync(temp,file);return;}
    catch(error){
      if(i>=4||!['EPERM','EACCES','EBUSY'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,[10,30,80,200][i]);
    }
  }
}
const init = ()=>({settings:{...defaults},stock:Object.fromEntries(pantry.map(r=>[r.id,r.initial])),
  mapping:{},queue:[],effects:[],jobs:[],order:null,task:null,ready:null,revoked:[],acks:[],
  meals:{},daily:{},sleep:null,leisureAt:0,bodyEpoch:null,lastMeal:0});

export class LifeStore {
  constructor(file) {
    this.db=new DatabaseSync(file);
    this.db.exec('PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);'+
      'CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,at INTEGER,kind TEXT,title TEXT,note TEXT,source TEXT,artId TEXT,parent TEXT,revoked INTEGER DEFAULT 0);'+
      'CREATE INDEX IF NOT EXISTS by_time ON events(at); CREATE TABLE IF NOT EXISTS once_only(id TEXT PRIMARY KEY,hash TEXT,result TEXT);'+
      'CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY,title TEXT,body TEXT,chapters TEXT,pos INTEGER DEFAULT 0);'+
      'CREATE TABLE IF NOT EXISTS art(id TEXT PRIMARY KEY,title TEXT,at INTEGER,png BLOB);');
    this.state=this.load();
    if (!this.db.prepare('SELECT id FROM books LIMIT 1').get()) {
      for(const book of originals)this.putBook(...book);
    }
  }
  close(){this.db.close();}
  load(){return JSON.parse(this.db.prepare("SELECT v FROM meta WHERE k='state'").get()?.v||'null')||init();}
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const old=this.saved;
      const value=fn(),raw=JSON.stringify(this.state);
      if(raw!==old)this.db.prepare("INSERT OR REPLACE INTO meta VALUES('state',?)").run(raw);
      this.db.exec('COMMIT');this.saved=raw;
      return value;
    }catch(error){
      this.db.exec('ROLLBACK');this.state=this.load();this.saved=undefined;throw error;
    }
  }
  once(id,hash,fn){
    requireLife(uuid(id),'请求编号无效');
    const prior=this.db.prepare('SELECT hash,result FROM once_only WHERE id=?').get(id);
    if(prior){requireLife(prior.hash===hash,'请求编号与内容不符');return JSON.parse(prior.result);}
    const result=fn()||{ok:true};
    this.db.prepare('INSERT INTO once_only VALUES(?,?,?)').run(id,hash,JSON.stringify(result));
    return result;
  }
  putBook(title,body) {
    const b=indexBook(title,body);
    const prior=this.db.prepare('SELECT id FROM books WHERE id=?').get(b.id);
    if(prior)return b.id;
    const {used,n}=this.db.prepare('SELECT sum(length(body)) AS used,count(*) AS n FROM books').get();
    requireLife(n<500 && used+b.text.length<32000000,'私人书库已满');
    this.db.prepare('INSERT INTO books(id,title,body,chapters) VALUES(?,?,?,?)')
      .run(b.id,b.title,b.text,JSON.stringify(b.chapters));
    return b.id;
  }
  books() {
    return this.db.prepare('SELECT id,title,chapters,pos AS offset,length(body) AS length FROM books ORDER BY rowid DESC').all().map(r=>{
      const chapters=JSON.parse(r.chapters);
      return {...r,chapters:chapters.length,chapter:chapterAt(chapters,r.offset)};
    });
  }
  book(id,offset,limit=1200) {
    const b=this.db.prepare('SELECT title,body,chapters,pos FROM books WHERE id=?').get(id);
    requireLife(b,'读物不存在');
    const chars=Array.from(b.body);
    offset=offset==null ? b.pos : Number(offset);
    requireLife(Number.isSafeInteger(offset)&&offset>=0&&offset<=chars.length,'页码无效');
    const next=Math.min(chars.length,offset+limit);
    return {title:b.title,text:chars.slice(offset,next).join(''),chapter:chapterAt(JSON.parse(b.chapters),offset),
      offset,next,length:chars.length};
  }
  recent(n,before=Number.MAX_SAFE_INTEGER) {
    return this.db.prepare('SELECT id,at,kind,title,note,source,artId FROM events WHERE revoked=0 AND at<? ORDER BY at DESC,rowid DESC LIMIT ?').all(before,n);
  }
  preferences(){
    // Scheduled staples and owner orders are not statements of taste.
    return this.db.prepare("SELECT title,count(*) AS n FROM events WHERE revoked=0 AND kind IN ('read','snack') GROUP BY title HAVING n>=2 ORDER BY n DESC,max(at) DESC LIMIT 5")
      .all().map(r=>r.title+'（'+r.n+'次）');
  }
  diary(){
    const days=new Map();
    const rows=this.db.prepare("SELECT * FROM events WHERE revoked=0 ORDER BY at DESC,rowid DESC LIMIT 6000").all();
    for(const r of rows){
      const stamp=new Date(r.at+28800000).toISOString(),day=stamp.slice(0,10);
      if(!days.has(day))days.set(day,{day,ids:[],at:r.at,lines:[]});
      const d=days.get(day);
      d.ids.unshift(r.id);
      d.lines.unshift(stamp.slice(11,16)+'  '+(r.source==='offline'?'离开期间 · ':'')+r.title+(r.note?'  '+r.note:''));
    }
    return [...days.values()].map(({lines,...d})=>({...d,text:lines.join('\n')}));
  }
  log(id,kind,title,at,source='cabin',note='',parent=null,artId=null){
    this.db.prepare('INSERT INTO events(id,at,kind,title,note,source,artId,parent) VALUES(?,?,?,?,?,?,?,?)')
      .run(id,at,kind,clean(title,140),clean(note,600),source,artId,parent);
  }
  retract(ref){
    const row=this.db.prepare('SELECT * FROM events WHERE id=? AND revoked=0').get(ref);
    requireLife(row,'记录不存在或已撤销');
    this.db.prepare('UPDATE events SET revoked=1 WHERE id=? OR parent=?').run(ref,ref);
    this.state.revoked=[ref,...this.state.revoked].slice(0,256);
    this.state.queue=this.state.queue.filter(j=>j.parent!==ref);
    this.state.jobs=this.state.jobs.filter(j=>j.parent!==ref);
    return row;
  }
  listArt(){
    return this.db.prepare('SELECT id,title,at FROM art WHERE id IN (SELECT artId FROM events WHERE revoked=0) ORDER BY at DESC LIMIT 300').all();
  }
  getArt(id){
    const row=this.db.prepare('SELECT png FROM art WHERE id=? AND id IN (SELECT artId FROM events WHERE revoked=0)').get(id);
    requireLife(row,'作品不存在');return Buffer.from(row.png);
  }
  saveArt(id,title,at,image) {
    const data=Buffer.from(image,'base64');
    requireLife(data.length>32&&data.length<=2097152&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
      &&data.readUInt32BE(16)<=4096&&data.readUInt32BE(20)<=4096,'画作格式无效');
    requireLife(this.db.prepare('SELECT count(*) AS n FROM art').get().n<300,'私人画册已满');
    this.db.prepare('INSERT INTO art VALUES(?,?,?,?)').run(id,clean(title),at,data);
    return data;
  }
}
