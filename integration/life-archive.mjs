import path from 'node:path';
import {LifeStore,uuid} from './life-store.mjs';
import {checkNeeds,clean,updateSettings,pantry,requireLife as check} from './life-library.mjs';

export function archiveLife(session) {
  if(!session)return undefined;
  const {engine:e,scope}=session, {store,s}=e;
  check(!['reserving','committing','refunding'].includes(s.order?.status),'请先等点数订单完成');
  const stock={...s.stock};
  if(s.task?.kind==='meal' && !s.task.served && s.task.phase==='started')
    for(const r of s.task.needs)stock[r.id]+=r.qty;
  return {v:1,binding:scope.binding,stock,settings:s.settings,mapping:s.mapping,ready:s.ready,
    meals:s.meals, lastMeal:s.lastMeal,daily:s.daily,
    books:store.db.prepare('SELECT title,body,pos FROM books').all(),
    events:store.db.prepare('SELECT * FROM events WHERE revoked=0 ORDER BY rowid').all(),
    art:store.listArt().map(r=>({...r,image:store.getArt(r.id).toString('base64')}))};
}

// Restore data only. Never import executable work, payment authorizations,
// queued model input, completed credits or pending action confirmations.
export function restoreLife(next,session,archive) {
  if(!session){check(!archive,'请在绑定原角色后再恢复生活档案');return;}
  const {scope,engine}=session;
  const old=archiveLife(session);
  const a=archive??old;
  check(a.v===1&&a.binding===scope.binding&&Array.isArray(a.books)&&Array.isArray(a.events)
    &&Array.isArray(a.art)&&a.books.length<=500&&a.events.length<=200000&&a.art.length<=300,'生活存档不匹配');
  const store=new LifeStore(path.join(next.dataDir,'cabin-life-'+scope.binding+'.sqlite'));
  try{
    store.transaction(()=>{
      const s=store.state;
      // A loaded archive cannot grant itself permission to spend or send.
      s.settings=updateSettings(s.settings,engine.cfg);
      for(const f of pantry){
        const qty=a.stock?.[f.id];check(Number.isInteger(qty)&&qty>=0&&qty<=1100,'存档中的食材数量无效');
        s.stock[f.id]=qty;
      }
      for(const [id,value] of Object.entries(a.mapping||{})){
        check(uuid(id),'配方编号无效');
        for(const [version,rows] of Object.entries(value)){
          check(Number.isFinite(Date.parse(version)),'配方版本无效');
          s.mapping[id]={[version]:checkNeeds(rows)};
        }
      }
      s.daily=old.daily;
      if(a.ready?.title)s.ready={title:clean(a.ready.title),needs:[],recipeId:'served'};
      for(const label of ['早餐','午餐','晚餐'])s.meals[label]=clean(a.meals?.[label],10);
      s.lastMeal=Math.min(Date.now(),Math.max(0,Number(a.lastMeal)||0));
      for(const b of a.books){
        const id=store.putBook(b.title,b.body);
        check(Number.isSafeInteger(b.pos)&&b.pos>=0&&b.pos<=Array.from(b.body).length,'书签无效');
        store.db.prepare('UPDATE books SET pos=? WHERE id=?').run(b.pos,id);
      }
      for(const r of a.events){
        check(uuid(r.id)&&Number.isSafeInteger(r.at)&&typeof r.kind==='string'&&r.kind.length<=24&&
          (!r.parent||uuid(r.parent))&&(!r.artId||uuid(r.artId)),'活动记录无效');
        store.log(r.id,r.kind,r.title,r.at,r.source==='offline'?'offline':'cabin',r.note,r.parent,r.artId);
      }
      for(const r of a.art){
        check(uuid(r.id)&&Number.isSafeInteger(r.at),'画作编号无效');
        store.saveArt(r.id,r.title,r.at,r.image);
      }
    });
  }finally{store.close();}
}
