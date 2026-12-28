import {randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {clean, requireLife as check, digest, pantry, menu, checkNeeds, updateSettings, novel} from './life-library.mjs';
import {uuid, shanghai, publish} from './life-store.mjs';
import {createInventoryStore, lifeSnacks} from './cabin-inventory.mjs';
import {backupRecipes} from './cabin-recipes.mjs';

const meals=[[480,570,'早餐'],[690,780,'午餐'],[1050,1170,'晚餐']];
const slot = at => meals.find(([start,end])=>at>=start&&at<end)?.[2];
const riceId='house-rice';
const versionOf=dish=>digest([dish.id,dish.name,dish.updatedAt,dish.needs]);
const shoppingList=dish=>dish.shortage.map(n=>n.name+' '+n.qty+n.unit).join('、');
const snack = sku=>lifeSnacks.find(r=>r.sku===sku);
const pending = order=>['reserving','committing','refunding'].includes(order?.status);
const timed = (now,at,max)=>Number.isSafeInteger(at)&&at<=now+5000&&now-at<max;

export class CabinLife {
  constructor(store,options,ipc){
    this.store=store;this.options=options;this.ipc=ipc;
    this.inventory=createInventoryStore(options);
    this.viewers=new Map();
    this.lastTick=0;this.cooldown=0;
  }
  get s(){return this.store.state;}
  get cfg(){return this.s.settings;}
  get clock(){return shanghai(this.now);}
  get sleeping(){const m=this.clock.minute;return this.body?.sleeping===true||m>=this.cfg.sleepStart||m<this.cfg.sleepEnd;}
  get auto(){return this.cfg.auto && !this.suspended && !this.sleeping && !!this.body
    && (this.client ? this.viewers.get(this.client).auto : this.cfg.offline);}
  get source(){return this.client?'cabin':'offline';}
  get foods(){return pantry.map(f=>({...f,qty:this.s.stock[f.id]}));}
  get recipes(){return menu(this.s,backupRecipes(this.options));}
  get foodBudget(){
    if(!this.cfg.meals||!this.cfg.shop||!this.cfg.autoBuy)return 0;
    const wallet=this.inventory.get();
    return wallet.initialized?Math.max(0,Math.min(this.cfg.autoBuy-this.usage.bought,
      wallet.inventory.coins-this.cfg.minCoins)):0;
  }
  // The assistant receives no recipe instructions or authority to change prices.
  mealMenu(){
    const budget=this.foodBudget;
    const recipes=this.recipes.sort((a,b)=>Number(a.editable)-Number(b.editable));
    const dishes=recipes.slice(0,32).map(r=>({id:r.id,version:versionOf(r),name:r.name,
      missing:shoppingList(r),cost:r.cost,confirmed:!!r.needs.length,
      available:!!r.needs.length&&r.cost<=budget}));
    return {budget,dishes};
  }
  get usage(){
    const day=this.clock.day;
    if(this.s.daily.day!==day)this.s.daily={day,review:0,draw:0,bought:0};
    return this.s.daily;
  }
  get snacks(){
    return this.inventory.get().inventory.snacks.map(r=>{
      const item=snack(r.sku);return {...r,name:item.name,count:item.count};
    });
  }
  visible(){
    const recent=this.store.recent(30);
    return {recent,preferences:this.store.preferences(),settings:this.cfg,sleeping:this.sleeping,
      revoked:this.s.revoked,suspended:this.suspended,
      catalog:this.cfg.shop?lifeSnacks:[],snacks:this.cfg.items?this.snacks:[]};
  }
  forWorkers(){
    return {...this.visible(),effects:this.s.effects.slice(0,32),jobs:this.s.jobs,
      ...(this.cfg.meals&&!this.suspended?{menu:this.mealMenu()}:{}),
      requestAcks:this.s.acks.slice(-64)};
  }
  view(before) {
    const {body,assistant}=this;
    const timeline=this.store.recent(80,before);
    return {ok:true,generation:this.options.generation(),...this.visible(),
      body:body?{vitals:body.vitals,sleeping:body.sleeping,balance:body.balance,gifts:this.cfg.items?body.gifts:[]}:null,
      online:{body:!!body,assistant:!!assistant},coins:this.inventory.get().inventory.coins,foods:this.foods,
      recipes:this.recipes,foodBudget:this.foodBudget,books:this.store.books(),art:this.store.listArt(),timeline,usage:this.usage,
      privateDiary:this.cfg.diary?this.store.diary():[],
      task:this.s.task,order:this.s.order,ready:this.s.ready,warning:this.s.warning||'',mood:this.cfg.mood?clean(assistant?.mood,15):''};
  }
  effect(kind,title,extra={},id=randomUUID()) {
    check(this.s.effects.length<256,'身体记录等待同步，请稍后重试');
    this.s.effects.push({id,kind,title:clean(title,120),at:this.now,...extra,bodyEpoch:this.s.bodyEpoch??'0'});
    return id;
  }
  activity(kind,title,extra={},note='',source=this.source,id=randomUUID()) {
    this.store.log(id,kind,title,this.now,source,note);
    this.effect(kind,title,extra,id);return id;
  }
  acquire(food,qty,id){
    const item=pantry.find(f=>f.id===food);
    check(item&&Number.isInteger(qty)&&qty>0&&qty<=99&&this.s.stock[food]+qty<=999,'食材数量无效');
    const cost=item.price*qty;
    this.inventory.kitchen(id,cost);
    this.s.stock[food]+=qty;
  }
  buy(cmd) {
    check(this.cfg.shop&&this.cfg.items,'商店未开启');
    const sk=snack(cmd.sku);check(sk,'未知商品');
    if(cmd.pay==='coins'){
      this.inventory.post({op:'buy',id:cmd.id,sku:sk.sku,qty:1});return;
    }
    check(cmd.pay==='points'&&cmd.rate===this.cfg.rate,'请检查最新点数价格');
    check(this.body&&this.s.bodyEpoch&&!this.suspended,'Body 未连接，请稍后再试');
    check(this.inventory.get().initialized,'请在小屋中初始化背包后再购买');
    check(!pending(this.s.order),'前一笔订单正在核对');
    const amount=sk.price*this.cfg.rate;
    check(this.body.balance>=amount,'点数不足');
    const ref=this.effect('reserve',sk.name,{amount},cmd.id);
    this.s.order={id:ref,sku:sk.sku,status:'reserving',amount,title:sk.name,bodyEpoch:this.s.bodyEpoch};
  }
  settle(){
    if(!this.body||!Array.isArray(this.body.acks))return;
    const acks=new Map(this.body.acks.map(a=>[a.id,a]));
    for(const eff of [...this.s.effects]){
      const a=acks.get(eff.id);
      if(typeof a?.ok!=='boolean')continue;
      const order=this.s.order;
      if(order && order.id===(eff.ref||eff.id)&&pending(order)){
        if(!a.ok){
          order.status=eff.kind==='reserve'?'declined':'check';
          this.s.warning='点数交易未完成，请核实 Body 交易记录';
        }else if(eff.kind==='reserve'){
          try{
            this.inventory.kitchen(order.id,0,order.sku);
            order.status='committing';
          }catch(error){
            // Only a definitive refusal permits a refund. An indeterminate
            // write is reconciled by retrying the same inventory key.
            if(!['inventory_limit','inventory_capacity','unknown_item'].includes(error.code))continue;
            order.status='refunding';
          }
          this.effect(order.status==='committing'?'commit':'refund',order.title,{ref:order.id,amount:order.amount});
        }else order.status=eff.kind==='commit'?'done':'refunded';
      }else if(!a.ok){
        this.s.warning='部分身体变化未结算。'+clean(a.error,60);
        if(eff.kind==='gift')this.store.retract(eff.id);
      }
      this.s.effects=this.s.effects.filter(e=>e.id!==eff.id);
    }
  }
  ate(sku,id=randomUUID()){
    const item=snack(sku);if(!item)return;
    const amount=Math.min(15,Math.max(1,Math.ceil((item.pack==='cup'?9:18)/item.count)));
    this.activity('snack','吃了'+item.name,{amount},'',this.source,id);
  }
  consume(cmd){
    check(this.cfg.items&&this.body&&!this.sleeping,'请先连接 Body 并确认已醒来');
    const item=this.snacks.find(s=>s.uid===cmd.uid);
    check(item,'这份零食已经吃完');
    const result=this.inventory.post({op:'consume',uid:cmd.uid,id:cmd.id,by:'player'});
    if(result.applied)this.ate(item.sku,cmd.id);
  }
  askMeal(task){
    if(!this.assistant||this.s.jobs.length||(this.usage.meal||0)>=4)return false;
    const {budget,dishes}=this.mealMenu();
    const choices=dishes.filter(r=>r.available&&r.id!==riceId);
    if(!choices.length)return false;
    task.phase='choosing';task.title='正在看菜单';
    this.usage.meal=(this.usage.meal||0)+1;
    this.s.jobs=[{id:task.id,kind:'meal',title:slot(this.clock.minute)||'用餐',choices,budget,
      automatic:task.automatic,source:this.source,day:this.clock.day,at:this.now,expires:this.now+45000}];
    return true;
  }
  // Reserve one meal only after a decision. A single wallet operation pays for
  // all missing units together. Bought ingredients stay in stock on cancellation.
  prepareMeal(task,recipeId,choice){
    task.phase='started';task.started=this.now;
    if(this.s.ready){Object.assign(task,this.s.ready,{served:true});return;}
    const recipes=this.recipes, rice=recipes.find(r=>r.id===riceId);
    const requested=recipeId&&recipes.find(r=>r.id===recipeId);
    if(recipeId&&!choice)check(requested?.needs.length,requested?'请先确认食材用量':'找不到这道菜');
    let dish=requested||rice;
    if(choice&&(!requested||versionOf(requested)!==choice.version||requested.cost>choice.cost))dish=rice;
    const budget=dish.cost?this.foodBudget:0;
    if(dish.cost>budget)dish=rice;
    if(dish.cost>budget)dish={id:'relief',name:'基础餐',needs:[],cost:0};
    const notes=[];
    if(recipeId&&recipeId!==dish.id)notes.push('原菜品暂时无法制作，改吃'+dish.name);
    else if(choice)notes.push('自己选了'+dish.name);
    if(dish.cost){
      this.inventory.kitchen(task.id,dish.cost);
      for(const n of dish.shortage)this.s.stock[n.id]+=n.qty;
      this.usage.bought+=dish.cost;
      task.purchase='自动购买'+shoppingList(dish)+'，花费 '+dish.cost+' 贝币';
      notes.push(task.purchase);
    }
    for(const n of dish.needs)this.s.stock[n.id]-=n.qty;
    Object.assign(task,{title:dish.name,recipeId:dish.id,version:dish.updatedAt,needs:dish.needs,note:notes.join('。')});
  }
  resolveMeal(task){
    const job=this.s.jobs.find(j=>j.kind==='meal'&&j.id===task.id);
    const result=this.assistant?.results?.find(r=>r.id===task.id);
    const valid=job&&this.assistant&&job.day===this.clock.day&&this.now<job.expires;
    if(valid&&!result)return;
    const choice=valid&&result?.ok===true&&Number.isInteger(result.choice)&&result.choice>0
      ? job.choices[result.choice-1] : undefined;
    this.prepareMeal(task,choice?.id,choice);
    if(job)this.s.jobs=[];
  }
  start(kind,cmd,automatic=false) {
    const f={read:'reading',meal:'meals',draw:'drawing'};
    check(this.cfg[f[kind]],'这项活动已暂停');
    check(!this.sleeping&&this.body&&!this.suspended,'正在休息或等待身体连接');
    if(kind==='meal'&&cmd.recipeId&&this.s.task?.phase==='choosing'){
      check(this.recipes.some(r=>r.id===cmd.recipeId&&r.needs.length),'请先确认菜谱和食材用量');
      this.cancel();
    }
    check(!this.s.task,'正在忙另一件事');
    const task={id:cmd.id,kind,phase:'started',started:this.now,client:this.client||null,
      seconds:{meal:20,read:300,draw:30}[kind],automatic};
    if(kind==='meal'){
      if(cmd.recipeId||this.s.ready||!this.askMeal(task))this.prepareMeal(task,cmd.recipeId);
    }else if(kind==='read'){
      const books=this.store.books();
      const b=cmd.bookId?books.find(x=>x.id===cmd.bookId):books.find(x=>x.offset<x.length);
      check(b&&b.offset<b.length,'请添加尚未读完的书籍');
      task.title=b.title;task.bookId=b.id;
      task.seconds=Math.max(10,Math.min(300,Math.ceil(60*(b.length-b.offset)/this.cfg.speed)));
    }else{
      check(this.usage.draw<4&&this.assistant&&this.store.listArt().length<300,'今日绘画额度用尽、画册已满或助手离线');
      task.title='自由创作';
    }
    this.s.task=task;
  }
  begin(){
    const t=this.s.task;
    if(!t||t.phase!=='started')return;
    t.phase='action';t.actionAt=this.now;
    if(t.kind==='meal')this.s.ready={title:t.title,recipeId:t.recipeId,version:t.version,needs:t.needs,note:t.note};
  }
  cancel() {
    const t=this.s.task;
    if(t?.phase==='choosing')this.s.jobs=this.s.jobs.filter(j=>j.id!==t.id);
    if(t?.kind==='meal'&&!t.served&&t.phase==='started'){
      for(const item of t.needs)this.s.stock[item.id]+=item.qty;
      if(t.purchase)this.store.log(randomUUID(),'cook','食材已入库，用餐已取消',this.now,this.source,t.purchase);
    }
    this.s.task=null;this.cooldown=this.now+60000;
  }
  finish() {
    const t=this.s.task;
    if(!t)return;
    this.begin();
    const source=t.client?'cabin':'offline';
    const seconds=Math.max(1,Math.min(t.seconds,Math.round((this.now-t.actionAt)/1000)));
    if(t.kind==='meal'){
      this.eaten(t.title,source,t.id,t.note||'');
      this.s.ready=null;
    }else if(t.kind==='read'){
      this.read(t.bookId,seconds,source,t.id,t.automatic);
    }else if(t.kind==='draw'){
      this.enqueue({id:t.id,kind:'draw',title:'海边小屋的日常',source,automatic:t.automatic});
    }
    this.s.task=null;
  }
  eaten(title,source,id,note=''){
    this.activity('meal','吃了'+title,{},note,source,id);
    this.s.lastMeal=this.now;
    const {day,minute}=this.clock, when=slot(minute);
    if(when)this.s.meals[when]=day;
  }
  read(bookId,seconds,source,id,automatic=true){
    const b=this.store.book(bookId,undefined,Math.max(1,Math.floor(seconds*this.cfg.speed/60)));
    if(!b.text)return;
    this.store.db.prepare('UPDATE books SET pos=? WHERE id=?').run(b.next,bookId);
    this.activity('read','读了《'+b.title+'》',{minutes:seconds/60},b.chapter+' · 第 '+(b.offset+1)+'–'+b.next+' 字',source,id);
    if(this.assistant&&this.cfg.reading&&this.usage.review<4){
      this.enqueue({id:randomUUID(),kind:'review',title:b.title,excerpt:Array.from(b.text).slice(0,2000).join(''),parent:id,source,automatic});
    }
  }
  enqueue(job){
    if(this.s.queue.length>=8)return;
    this.s.queue.push({...job,day:this.clock.day,at:this.now});
  }
  model(){
    const cur=this.s.jobs[0];
    if(cur){
      const result=this.assistant?.results?.find(r=>r.id===cur.id);
      if(result||cur.expires<this.now||cur.day!==this.clock.day){
        if(result?.ok===true&&cur.day===this.clock.day){
          const title=clean(result.title)||cur.title;
          if(cur.kind==='draw'){
            try{
              const png=this.store.saveArt(cur.id,title,this.now,result.image);
              const dir=path.join(this.ipc,'art');
              fs.mkdirSync(dir,{recursive:true});
              publish(path.join(dir,cur.id+'.png'),png);
              this.store.log(cur.id,'art','画了《'+title+'》',this.now,cur.source,'',null,cur.id);
              this.effect('draw','画了《'+title+'》',{},cur.id);
            }catch{this.s.warning='新画未能保存，请检查画册空间和生成结果';}
          }else if(clean(result.note,600)&&!this.s.revoked.includes(cur.parent)){
            this.store.log(cur.id,'review','读后感 · '+cur.title,this.now,cur.source,result.note,cur.parent);
          }
        }else this.s.warning='这次创作未完成，已保留额度使用记录';
        this.s.jobs=[];
      }
    }
    if(!this.s.jobs.length&&this.assistant&&!this.sleeping&&!this.suspended){
      while(this.s.queue.length){
        const j=this.s.queue.shift();
        if(!this.cfg[j.kind==='draw'?'drawing':'reading']||this.usage[j.kind]>=4||j.day!==this.clock.day)continue;
        this.usage[j.kind]++;
        this.s.jobs=[{...j,at:this.now,expires:this.now+180000}];break;
      }
    }
  }

  elect(){
    for(const [client,v] of this.viewers)if(!timed(this.now,v.at,15000))this.viewers.delete(client);
    if(!this.viewers.has(this.client))this.client=this.viewers.keys().next().value||null;
  }
  dispatch(c) {
    check(c&&uuid(c.id),'请求编号无效');
    if(c.op==='heartbeat'){
      check(uuid(c.client),'未知页面');
      if(c.active===true)this.viewers.set(c.client,{at:this.now,auto:c.auto===true});else this.viewers.delete(c.client);
      this.elect();return {ok:true,task:this.s.task?.phase==='choosing'?null:this.s.task,leader:this.client===c.client};
    }
    return this.store.once(c.id,digest(c),()=>{
      const t=this.s.task;
      switch(c.op){
        case 'phase':{
          check(t&&t.client===c.client&&t.id===c.ref,'活动已经结束或转交');
          if(c.phase==='action')this.begin();
          else if(c.phase==='completed'&&t.phase==='action')this.finish();
          else if(c.phase==='cancelled')this.cancel();
          else check(false,'活动阶段不符');
          break;
        }
        case 'activity':{
          check(c.client===this.client&&Number.isFinite(c.seconds)&&c.seconds>=0,'请在当前小屋页面操作');
          const k=c.kind;
          if(!this.body||this.suspended||(this.sleeping&&!['sleep','wake'].includes(k)))break;
          if(this.s.task&&this.s.task.kind===k)break;
          if(k==='meal'&&this.cfg.meals&&this.now-this.s.lastMeal>60000){
            const meal={id:c.id};
            this.prepareMeal(meal,riceId);
            this.eaten(meal.title,'cabin',c.id,meal.note);this.s.ready=null;
          }
          if(k==='draw'&&this.cfg.drawing)this.activity(k,'完成了邀请作品'+(clean(c.title)?'《'+clean(c.title)+'》':''),{},'','cabin',c.id);
          if(k==='sketch'&&this.cfg.drawing)this.activity(k,'在画垫上涂鸦',{minutes:Math.min(30,c.seconds/60)},'','cabin',c.id);
          if(k==='read'&&this.cfg.reading){
            const book=this.store.books().find(b=>b.offset<b.length);
            if(book)this.read(book.id,Math.max(1,Math.min(1800,c.seconds)),'cabin',c.id);
            else this.activity('read','在书架前翻书',{minutes:Math.min(30,c.seconds/60)},'','cabin',c.id);
          }
          if(k==='sleep'||k==='wake')this.sleep(k==='sleep');
          break;
        }
        case 'settings':{
          this.s.settings=updateSettings(this.cfg,c.patch);
          const keep=j=>(!j.automatic||this.cfg.auto)&&this.cfg[{draw:'drawing',review:'reading',meal:'meals'}[j.kind]];
          this.s.jobs=this.s.jobs.filter(keep);
          this.s.queue=this.s.queue.filter(keep);
          if(t&&((!this.cfg.auto&&t.automatic)||!this.cfg[{meal:'meals',read:'reading',draw:'drawing'}[t.kind]]))this.cancel();
          break;
        }
        case 'buyFood':check(this.cfg.meals,'用餐已停用');this.acquire(c.foodId,c.qty,c.id);break;
        case 'recipe':{
          const dish=this.recipes.find(r=>r.id===c.recipeId);
          check(dish?.editable,'内置配方不可修改');
          this.s.mapping[dish.id]={[dish.updatedAt]:checkNeeds(c.needs)};break;
        }
        case 'import':return {ok:true,bookId:this.store.putBook(c.title,c.text)};
        case 'cancel':check(t&&t.id===c.ref,'活动已结束');this.cancel();break;
        case 'read':case 'meal':case 'draw':this.start(c.op,c);break;
        case 'buySnack':this.buy(c);break;
        case 'consume':this.consume(c);break;
        case 'gift':{
          check(this.body&&this.cfg.items&&!this.sleeping,'请连接 Body 并确认已醒来');
          const gift=this.body.gifts?.find(g=>g.id===c.giftId&&g.edible);
          check(gift&&!this.s.effects.some(e=>e.giftId===c.giftId),'礼物已用过或正在处理');
          this.activity('gift','吃了礼物 · '+clean(gift.name),{giftId:gift.id},'','cabin',c.id);break;
        }
        case 'undo':{
          const row=this.store.retract(c.ref);
          if(!['review','diary'].includes(row.kind))this.effect('undo','撤销生活记录',{ref:c.ref});
          break;
        }
        default:check(false,'不支持的操作');
      }
      return {ok:true};
    });
  }
  inbox(requests,types){
    if(!Array.isArray(requests))return;
    for(const r of requests.slice(0,16)){
      if(!uuid(r?.id)||!types.includes(r.op)||this.s.acks.some(a=>a.id===r.id))continue;
      const c={id:r.id,op:r.op,sku:r.sku,uid:r.uid,giftId:r.giftId,pay:r.pay,rate:r.rate};
      try{
        if(r.op==='meal'&&r.title){
          c.recipeId=this.recipes.find(f=>f.name===r.title)?.id;
          check(c.recipeId,'没有对应菜谱');
        }
        if(r.op==='read'&&r.title){
          c.bookId=this.store.books().find(f=>f.title===r.title)?.id;
          check(c.bookId,'书架中没有这本书');
        }
        this.dispatch(c);this.s.acks.push({id:r.id,ok:true});
      }catch(e){this.s.acks.push({id:r.id,ok:false,error:e.life?e.message:'操作未完成'});}
    }
    this.s.acks=this.s.acks.slice(-64);
  }
  sleep(asleep){
    if(this.s.sleep===asleep)return;
    if(this.s.sleep!=null)this.activity(asleep?'sleep':'wake',asleep?'入睡了':'醒来了');
    this.s.sleep=asleep;
  }
  tick(now,body,assistant,owner,paused=false) {
    this.now=now;this.body=body;this.assistant=assistant;this.suspended=paused;this.elect();
    const s=this.s;
    if(body&&s.bodyEpoch!==body.bodyEpoch){
      if(s.bodyEpoch!==null){
        this.cancel();s.effects=[];s.jobs=[];s.queue=[];s.order=null;
        s.warning='Body 存档已切换，旧指令停止处理';
      }
      s.bodyEpoch=body.bodyEpoch;
    }
    this.settle();
    if(body&&this.cfg.items&&body.gifts?.some(g=>g.sku==='light_novel'))this.store.putBook(...novel);
    if(owner&&body&&owner.bodyEpoch===body.bodyEpoch)this.inbox(owner.requests,['buySnack','consume','gift']);
    if(!paused&&this.cfg.events)this.inbox(assistant?.requests,['read','meal','draw']);
    const gap=!this.lastTick||!timed(now,this.lastTick,90000);
    this.lastTick=now;
    if(gap)this.cooldown=now+15000;
    if(this.suspended||!this.body||this.sleeping||gap||(s.task?.automatic&&!this.auto)){
      if(s.task)this.cancel();
    }
    if(this.body&&this.cfg.auto&&!this.suspended)this.sleep(this.sleeping);
    const task=s.task;
    if(task?.phase==='choosing'){
      if(task.client&&!this.viewers.has(task.client))this.cancel();
      else this.resolveMeal(task);
      return;
    }
    this.model();
    if(task){
      if(task.client){
        if(!this.viewers.has(task.client)||!timed(now,task.started,(task.seconds+180)*1000))this.cancel();
      }else{
        if(task.phase==='started'&&now-task.started>=5000)this.begin();
        if(task.phase==='action'&&now-task.actionAt>=task.seconds*1000)this.finish();
      }
      return;
    }
    if(!this.auto||now<this.cooldown||s.effects.length>=32)return;
    const {day,minute}=this.clock, meal=slot(minute);
    const vitals=body.vitals||{};
    if(this.cfg.meals&&now-s.lastMeal>=7200000&&
      ((meal&&s.meals[meal]!==day)||(vitals.hunger>=70&&now-s.lastMeal>=10800000))){
      this.start('meal',{id:randomUUID()},true);return;
    }
    if(!s.leisureAt){s.leisureAt=now+600000;return;}
    if(now<s.leisureAt)return;
    s.leisureAt=now+5400000;
    if(vitals.fatigue>=70||vitals.energy<=30){
      this.activity('rest','安静休息了一会儿');return;
    }
    const books=this.cfg.reading&&this.store.books().some(b=>b.offset<b.length);
    const art=this.cfg.drawing&&this.assistant&&this.usage.draw<4&&this.store.listArt().length<300;
    const happy=this.cfg.mood&&/喜|兴奋|开心|愉快/.test(assistant?.mood||'');
    if(art&&(!books||(!s.lastArt&&happy)||s.lastLeisure==='read')){
      this.start('draw',{id:randomUUID()},true);s.lastArt=now;s.lastLeisure='draw';
    }else if(books){this.start('read',{id:randomUUID()},true);s.lastLeisure='read';}
    else if(this.cfg.drawing&&this.source==='offline')this.activity('sketch','在画垫上涂鸦',{minutes:3});
  }
}
