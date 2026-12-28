import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {WEB_DIR,launchBrowser,serveFiles} from '../tools/mc-lib.mjs';
const srv=await serveFiles({'/cabin.html':path.join(WEB_DIR,'dist/cabin.html')});
const browser=await launchBrowser({width:1280,height:800}), errors=[];
const out=path.join(WEB_DIR,'shots/furniture-play');fs.mkdirSync(out,{recursive:true});
try{
 const page=await browser.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(srv.url+'/cabin.html?wx=clear&live=0',{waitUntil:'load',timeout:120000});
 await page.waitForFunction(()=>window.__READY && V3.furniturePlay.state().ready,{timeout:120000});
 await page.evaluate(async()=>{await V3.view('floor=ground+time=noon+cam=0_17_-7_0_1_-10');V3.actor.hold(true);});
 const items=await page.evaluate(()=>V3.furniturePlay.state().items);console.log(JSON.stringify(items));
 const click=async kind=>{
   const p=await page.evaluate(async kind=>{
    const it=V3.furniturePlay.state().items.find(r=>r.kind===kind);if(!it)return null;
    const o=V3.furniturePlay.candidates().find(o=>o.userData.furnitureKey===it.key);if(!o)return null;
    const b=new THREE.Box3().setFromObject(o),c=b.getCenter(new THREE.Vector3());
    const front=V3.furnMc.rotate([0,0,-1],it.facing||'south');
    await V3.view('cam='+[c.x+front[0]*2,c.y+1.6,c.z+front[2]*2,c.x,c.y,c.z].join('_'));
    await V3.nextFrames(3);
    const p=c.clone().project(V3.R.camera),r=V3.R.canvas.getBoundingClientRect();return {key:it.key,x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};
   },kind);
   assert.ok(p,'candidate '+kind);await page.mouse.click(p.x,p.y);
   await page.waitForFunction(key=>V3.furniturePlay.state().selected===key,{timeout:5000},p.key);
   return p.key;
 };
 const tv=await click('tv');assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.on,tv),true);
 await page.click('[data-action="next"]');assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.channel,tv),1);
 await page.screenshot({path:path.join(out,'television.png')});await page.click('[aria-label="关闭家具面板"]');
 const cooker=await click('cooker');assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.phase,cooker),'cooking');
 await page.screenshot({path:path.join(out,'cooking.png')});
 await page.evaluate(()=>{const p=V3.scene.parts.find(p=>p.id==='furniture-play');p.update(31,31);});
 assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.phase,cooker),'ready');
 await page.click('[data-action="serve"]');assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.bowl,cooker),true);
 await page.evaluate(()=>V3.nextFrames(3));
 assert.ok(await page.evaluate(()=>{let n=0;V3.models.current().root.traverse(o=>{if(o.name!=='vox:rice')return;for(let p=o;p;p=p.parent)if(!p.visible)return;n++;});return n>=2;}),'both bowl and basin rice visibly rendered');
 await page.screenshot({path:path.join(out,'rice-served.png')});await page.click('[data-action="eat"]');
 assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.bowl,cooker),false);
 const riceIcon=await page.$eval('.hud-food img',async img=>{
   await img.decode();return [img.naturalWidth,img.parentElement.textContent,img.src];
 });
 assert.deepEqual(riceIcon.slice(0,2),[96,'吃了白米饭']);
 await page.reload({waitUntil:'load'});await page.waitForFunction(()=>window.__READY&&V3.furniturePlay.state().ready,{timeout:120000});
 assert.equal(await page.evaluate(k=>V3.furniturePlay.state().items.find(r=>r.key===k).state.channel,tv),1);
 const dumpling=await page.evaluate(()=>{
  const part=V3.scene.parts.find(p=>p.id==='furniture-play'), task={id:'browser-dumpling',kind:'meal',title:'水饺',recipeId:'house-dumpling'};
  V3.cabinLife={task,get mealTitle(){return this.task.title;},get mealRecipeId(){return this.task.recipeId;}};
  V3.actor.behavior={kind:'eat'};V3.actor.mealBowl=out=>{out.set(0,1,0);return 1;};
  window.__mealEvents=[];V3.on('game:cabin-event',e=>window.__mealEvents.push(e));
  const inspect=()=>{
   const bowl=V3.models.current().root.getObjectByName('furniture-play:bowl');let dumplings=false,rice=false;
   bowl?.traverse(o=>{if(o.name==='furniture-play:dumpling-meal')dumplings=o.visible;if((o.name==='vox:rice'||o.name==='rice')&&o.visible)rice=true;});
   const p=new THREE.Vector3();bowl?.getWorldPosition(p);
   return {visible:!!bowl?.visible,dumplings,rice,position:p.toArray()};
  };
  V3.emit('actor:meal',{step:'pickup'});part.update(.1,.1);return inspect();
 });
 const {position:bowlPosition,...dumplingState}=dumpling;
 assert.deepEqual(dumplingState,{visible:true,dumplings:true,rice:false},'the carried dumpling bowl shows dumplings without rice');
 await page.evaluate(async p=>{await V3.view(`cam=${p[0]+.22}_${p[1]+.27}_${p[2]+.22}_${p[0]}_${p[1]+.035}_${p[2]}`);await V3.nextFrames(4);},bowlPosition);
 await page.screenshot({path:path.join(out,'dumplings.png')});
 const outcome=await page.evaluate(()=>{
  const part=V3.scene.parts.find(p=>p.id==='furniture-play');
  V3.emit('actor:behavior',{kind:'eat',phase:'cancelled'});const cancelled=window.__mealEvents.length;
  if(document.querySelector('.hud-food'))throw Error('cancelled meal displayed as eaten');
  V3.actor.behavior={kind:'eat'};V3.emit('actor:meal',{step:'pickup'});part.update(.1,.2);
  V3.emit('actor:behavior',{kind:'eat',phase:'completed'});return {cancelled,events:window.__mealEvents};
 });
 assert.equal(outcome.cancelled,0,'an interrupted meal is not logged as eaten');
 assert.equal(outcome.events.length,1);assert.equal(outcome.events[0].type,'meal_eat');
 assert.equal(outcome.events[0].id,'meal_eat_browser-dumpling');assert.equal(outcome.events[0].text,'吃了水饺');assert.equal(outcome.events[0].detail.recipeId,'house-dumpling');
 const icons=new Set();
 const checkMeal=async name=>{
  const images=await page.$$eval('.hud-food img',async nodes=>Promise.all(nodes.map(async img=>{
   await img.decode();return [img.naturalWidth,img.parentElement.textContent,img.src];
  })));
  assert.equal(images.length,1);assert.equal(images[0][0],96);assert.equal(images[0][1],'吃了'+name);
  icons.add(images[0][2]);
 };
 await checkMeal('水饺');
 for(const [kind,name] of [['soup','青菜汤面'],['morning','牛奶烤面包'],['oyako','鸡肉亲子饭'],['tomato','番茄炒蛋饭']]){
  const result=await page.evaluate(({kind,name})=>{
   const part=V3.scene.parts.find(p=>p.id==='furniture-play');
   V3.cabinLife.task={id:'browser-'+kind,kind:'meal',title:name,recipeId:'house-'+kind};
   V3.actor.behavior={kind:'eat'};V3.emit('actor:meal',{step:'pickup'});part.update(.1,.2);
   const bowl=V3.models.current().root.getObjectByName('furniture-play:bowl');
   const food=bowl.getObjectByName('furniture-play:'+kind+'-meal');
   const visible=!!(food?.visible && bowl.visible && food.geometry.boundingSphere.radius>0);
   V3.emit('actor:behavior',{kind:'eat',phase:'completed'});
   return [visible,window.__mealEvents.at(-1).text];
  },{kind,name});
  assert.deepEqual(result,[true,'吃了'+name]);
  await checkMeal(name);
 }
 assert.equal(icons.size,5,'each dish has its own image');
 assert.ok(!icons.has(riceIcon[2]),'rice has its own image');
 assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__errors||[]),[]);
 console.log('PASS real clicks TV/cooker, preserved rice state, and rendered/logged the dumpling life meal');
}finally{await browser.close();await srv.close();}
