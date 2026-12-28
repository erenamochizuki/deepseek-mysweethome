import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {CabinLife} from '../../integration/life-engine.mjs';
import {LifeStore} from '../../integration/life-store.mjs';

function setup(t,{wallet=40,stock={},empty=false}={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'life-meal-'));
  const store=new LifeStore(':memory:');
  t.after(()=>store.close());
  const e=new CabinLife(store,{dataDir:dir,webRoot:path.join(dir,'web')},dir);
  const inv=e.inventory.backup();inv.initialized=true;inv.inventory.coins=wallet;e.inventory.restoreBackup(inv);
  if(empty)for(const key of Object.keys(e.s.stock))e.s.stock[key]=0;
  Object.assign(e.s.stock,stock);
  let now=Date.parse('2026-12-23T11:29:40+08:00');
  function tick(sec,assistant={}){now+=sec*1000;store.transaction(()=>e.tick(now,{bodyEpoch:'b',vitals:{}},assistant));}
  tick(0);
  function cmd(op,fields={},id=uid()){return store.transaction(()=>e.dispatch({op,id,...fields}));}
  const coins=()=>e.inventory.get().inventory.coins;
  function choose(recipeId){
    const [job]=e.s.jobs;
    const choice=job.choices.findIndex(r=>r.id===recipeId)+1;
    if(recipeId)assert.ok(choice);
    tick(5,{results:[{id:job.id,ok:true,choice}]});
  }
  return {e,tick,cmd,coins,choose};
}
test('scheduled meal waits for a choice without cooking or spending, then buys just the deficit',t=>{
  const {e,tick,choose,coins}=setup(t,{stock:{noodle:0}});
  tick(20);
  assert.equal(e.s.task.phase,'choosing');assert.equal(coins(),40);
  const dish=e.forWorkers().menu.dishes.find(r=>r.id==='house-soup');
  assert.equal(dish.missing,'面条 1份');assert.equal(dish.cost,1);
  const id=e.s.task.id;
  choose('house-soup');
  assert.equal(e.s.task.title,'青菜汤面');assert.equal(coins(),39);assert.equal(e.usage.bought,1);
  assert.equal(e.s.stock.noodle,0);assert.equal(e.s.stock.greens,2);assert.equal(e.s.stock.rice,4);
  tick(5);tick(20);tick(5,{results:[{id,ok:true,choice:1}]});
  assert.equal(e.s.effects.filter(r=>r.kind==='meal').length,1);
  assert.equal(e.s.lastMeal>0,true);assert.equal(e.s.meals['午餐'],'2026-12-23');
  assert.match(e.store.recent(1)[0].note,/自己选了青菜汤面.*面条.*1 贝币/);
  assert.equal(coins(),39);
});
test('default is plain rice even at breakfast, on failure, timeout, invalid or late results, or no assistant',t=>{
  for(const reason of ['breakfast','default','failed','invalid','timeout','offline','quota']){
    const {e,tick,coins,choose}=setup(t);
    if(reason==='breakfast'){e.now-=3*3600000;e.assistant=null;e.start('meal',{id:uid()});}
    else {
      if(reason==='quota')e.usage.meal=4;
      tick(20,reason==='offline'?null:{});
      if(reason==='default')choose();
      if(['failed','invalid','timeout'].includes(reason))
        tick(reason==='timeout'?45:5,{results:[{id:e.s.task.id,ok:reason!=='failed',choice:reason==='invalid'?999:1}]});
    }
    assert.equal(e.s.task.title,'白米饭',reason);assert.equal(coins(),40);
    assert.equal(e.s.stock.rice,3);assert.equal(e.s.jobs.length,0);
  }
});
test('all ingredients bought in one operation, retry, cancellation, serving and day budget',t=>{
  const {e,cmd,coins,tick}=setup(t,{empty:true});
  const recipeId='house-oyako',id=uid();
  cmd('meal',{recipeId},id);cmd('meal',{recipeId},id);
  assert.equal(e.s.task.title,'鸡肉亲子饭');assert.equal(coins(),35);assert.equal(e.usage.bought,5);
  assert.equal(Object.keys(e.inventory.backup().seen).length,1);
  cmd('cancel',{ref:id});
  for(const f of ['chicken','egg','rice'])assert.equal(e.s.stock[f],1);
  cmd('meal',{recipeId});tick(5);cmd('cancel',{ref:e.s.task.id});
  assert.equal(e.s.ready.title,'鸡肉亲子饭');
  cmd('meal',{recipeId:'house-dumpling'});assert.equal(e.s.task.title,'鸡肉亲子饭');
  tick(5);tick(20);assert.equal(coins(),35);
  cmd('meal',{recipeId:'house-dumpling'});assert.equal(e.s.task.title,'白米饭');assert.equal(coins(),34);
  tick(5);tick(20);cmd('meal',{recipeId});assert.equal(e.s.task.title,'基础餐');assert.equal(coins(),34);
});
test('no partial shopping below reserve, with shopping disabled, or after a budget change',t=>{
  {
    const {e,cmd,coins}=setup(t,{empty:true});
    cmd('settings',{patch:{autoBuy:1}});
    cmd('meal',{recipeId:'house-oyako'});
    assert.equal(e.s.task.title,'白米饭');assert.equal(coins(),39);
    assert.equal(e.usage.bought,1);assert.match(e.s.task.note,/自动购买大米/);
    assert.equal(e.s.stock.chicken,0);assert.equal(e.s.stock.egg,0);
  }
  for(const patch of [{minCoins:39},{shop:false},{autoBuy:0}]){
    const {e,cmd,coins,choose,tick}=setup(t,{stock:{meat:0,flour:0,greens:0}});
    tick(20);cmd('settings',{patch});choose('house-dumpling');
    assert.equal(e.s.task.title,'白米饭');assert.equal(coins(),40);assert.equal(e.usage.bought,0);
  }
  const {e,coins,cmd}=setup(t,{wallet:10,empty:true});
  cmd('meal',{recipeId:'house-dumpling'});assert.equal(e.s.task.title,'基础餐');assert.equal(coins(),10);
});
test('owner order wins during selection and only active, confirmed choices can be charged',t=>{
  const {e,tick,cmd,coins}=setup(t,{stock:{noodle:0}});
  const client=uid();cmd('heartbeat',{client,active:true,auto:true});
  tick(10);cmd('heartbeat',{client,active:true,auto:true});tick(10);
  assert.equal(cmd('heartbeat',{client,active:true,auto:true}).task,null);
  const id=e.s.task.id;
  tick(5,{requests:[{op:'meal',id:uid(),title:'青菜汤面'}],results:[{id,ok:true,choice:1}]});
  assert.equal(e.s.task.title,'青菜汤面');assert.equal(coins(),39);assert.equal(e.s.jobs.length,0);
  cmd('cancel',{ref:e.s.task.id});assert.equal(e.s.stock.noodle,1);
  cmd('meal');cmd('settings',{patch:{meals:false}});tick(5);
  assert.equal(e.s.task,null);assert.equal(e.s.jobs.length,0);assert.equal(coins(),39);
});
