import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {clean, digest, requireLife as check} from './life-library.mjs';
import {LifeStore, publish, readJSON, uuid} from './life-store.mjs';
import {CabinLife} from './life-engine.mjs';
import {ensurePrivate,guardLocalOrigin,readJson} from './cabin-inventory.mjs';

// Only the linked, local desktop installation opts in. Portable installations
// and fixture servers without their own binding continue to serve the old app.
export function createLifeService(options,{
  root=process.env.CABIN_LIFE_ROOT || (!process.env.CABIN_INVENTORY_DATA_DIR && path.resolve(import.meta.dirname,'../surfcore')),
  home=process.env.DSH_HOME || path.join(os.homedir(),'.dsh'),clock=Date.now
}={}){
  let session,signature,timer,lastError;
  const read=(file,n)=>readJSON(file,n);
  const dir=root&&path.join(root,'state','life-ipc');
  const close=()=>{session?.engine.store.close();session=null;signature=null;};
  function binding(){
    if(!root)return null;
    const link=read(path.join(root,'state/body-daily.json'),2048);
    if(!link?.enabled||link.enhanced!==true||link.lifeVersion!==2||link.schema!==1||
        !Number.isSafeInteger(link.since)||link.since>clock())return null;
    const user=read(path.join(home,'surfcore/characters/current.json'),8192);
    if(!user||!user.id||user.id!==link.characterId||!Number.isSafeInteger(user.epoch)||user.epoch<1)return null;
    const cfg=read(path.join(root,'config.json'),2097152);
    const owner=String(cfg?.ownerQQ??'').trim();
    if(!/^\d+$/.test(owner)||cfg?.cabin?.enabled!==true||digest([owner,user.id])!==link.binding)return null;
    return {v:2,binding:link.binding,epoch:user.epoch,characterId:user.id,generation:options.generation()};
  }
  function active(){
    const scope=binding();
    if(!scope){close();return;}
    if(signature===JSON.stringify(scope))return session;
    close();
    ensurePrivate(options.dataDir,options.webRoot);
    fs.mkdirSync(options.dataDir,{recursive:true});
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const file=path.join(options.dataDir,'cabin-life-'+scope.binding+'.sqlite');
    if(fs.existsSync(file))check(fs.lstatSync(file).isFile()&&fs.lstatSync(file).nlink===1,'生活存档路径异常');
    const store=new LifeStore(file);
    const engine=new CabinLife(store,options,dir);
    store.transaction(()=>{
      const s=store.state;
      if(s.epoch&&s.epoch!==scope.epoch){
        engine.cancel();s.queue=[];s.jobs=[];s.effects=[];s.order=null;s.acks=[];
        s.warning='角色已切换，旧的待处理任务已停止';
      }
      s.epoch=scope.epoch;
    });
    signature=JSON.stringify(scope);
    session={scope,engine,since:read(path.join(root,'state/body-daily.json'),2048)?.since};return session;
  }
  function poll(current=active()){
    if(!current)return;
    const {scope,engine}=current,now=clock();
    function receive(file,limit){
      const data=read(path.join(dir,file),limit);
      if(!data||Object.entries(scope).some(([key,val])=>val!==data[key])||!Number.isSafeInteger(data.at)
         ||data.at>now+5000||now-data.at>60000)return null;
      return data;
    }
    const body=receive('body.json'),assistant=receive('assistant.json',4*1024*1024);
    const profile=read(path.join(home,'body-public/companion/settings.json'),256*1024);
    const suspended=profile?.features?.body!==true||profile.local?.life!==true;
    engine.store.transaction(()=>engine.tick(now,body,assistant,receive('owner-requests.json'),suspended));
    publish(path.join(dir,'cabin.json'),JSON.stringify({...scope,since:current.since,at:now,...engine.forWorkers()}));
    lastError=null;
  }
  function safePoll(){
    try{poll();}
    catch(e){
      const code=clean(e.code,40)||'life_unavailable';
      if(lastError!==code)console.warn('[小屋生活] 暂停本次更新',code);
      lastError=code;
    }
  }
  async function handle(req,res,send){
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    try{
      guardLocalOrigin(req);
      const url=new URL(req.url,'http://localhost');
      const sub=url.pathname.slice('/api/cabin/life'.length);
      let cmd;
      if(req.method==='POST'&&!sub){
        if(req.headers['x-cabin-life']!=='1')return send(res,403,{ok:false,error:'csrf_header_required'});
        cmd=await readJson(req,4*1024*1024);
        options.guardGeneration(req);
        check(cmd?.generation===options.generation(),'stale_generation');
      }else if(req.method!=='GET')return send(res,405,{ok:false,error:'method_not_allowed'});
      const current=active();
      if(!current)return send(res,503,{ok:false,error:'当前角色尚未连接小屋生活'});
      const {engine:e}=current;
      if(!e.lastTick||Math.abs(clock()-e.lastTick)>=5000)poll(current);
      const id=url.searchParams.get('id');
      if(sub==='/art'){
        check(uuid(id),'画作编号无效');
        const buf=e.store.getArt(id);
        res.setHeader('Content-Type','image/png');res.end(buf);return;
      }
      if(sub==='/book')return send(res,200,{ok:true,...e.store.book(id,url.searchParams.get('offset'))});
      if(sub)return send(res,404,{ok:false,error:'not_found'});
      if(!cmd)return send(res,200,e.view(Number(url.searchParams.get('before'))||undefined));
      e.now=clock();
      const result=e.store.transaction(()=>e.dispatch(cmd));
      return send(res,200,{...result,generation:options.generation()});
    }catch(error){
      if(!req.complete)res.setHeader('Connection','close');
      const reason=error.life ? error.message : error.code==='stale_generation'?'stale_generation':
        ({not_enough_coins:'贝币不足',inventory_limit:'背包已满',snack_gone:'已被吃完'})[error.code]||'暂时无法完成，请稍后重试';
      return send(res,error.status||503,{ok:false,error:reason});
    }
  }
  function consume(store,cmd){
    // A successful inventory transaction remains successful if Body is offline.
    const result=store.post(cmd);
    if(result.applied)try{
      const engine=active()?.engine;
      if(engine?.body&&!engine.suspended&&engine.cfg.items&&!engine.sleeping){
        engine.now=clock();
        engine.store.transaction(()=>engine.ate(result.sku,randomUUID()));
      }
    }catch{}
    return result;
  }
  return {handle,consume,poll,active,
    start(){if(!timer){safePoll();timer=setInterval(safePoll,5000);timer.unref?.();}},
    stop(){clearInterval(timer);timer=null;close();}
  };
}
