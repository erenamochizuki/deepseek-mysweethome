import assert from 'node:assert/strict';
import path from 'node:path';
import {launchBrowser,serveFiles,WEB_DIR} from '../tools/mc-lib.mjs';
const server=await serveFiles({'/home.html':path.join(WEB_DIR,'dist/home.html')});
let browser;
try {
  browser=await launchBrowser({width:1080,height:760});
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.evaluateOnNewDocument(()=>{
    window.now=Date.UTC(2026,11,27,7,0);
    Date.now=()=>window.now;
  });
  await page.goto(server.url+'/home.html?auto=0&time=noon&wx=clear');
  await page.waitForFunction(()=>window.__READY && V3.actor && V3.shellDecor.shellSill() && V3.cabinInventory.ready,{timeout:90000});
  await page.evaluate(async()=>{
    const I=V3.cabinInventory;
    if(I.remote)throw Error('test requires isolated inventory');
    for(let i=0;i<6;i++){
      const r=await I.perform({op:'collect',id:'shell-test-'+i,kind:i%2?'pearl':'scallop',at:Date.now(),category:'collectible'});
      if(!r.ok)throw Error(JSON.stringify(r));
    }
    window.visits=[];window.photos=[];window.events=[];
    V3.on('actor:behavior',e=>events.push(e));
    V3.sandTray.offerPhoto=key=>photos.push(key);
    window.__cabinBridge={api:{
      shellAutoAllowed:async()=>true,
      planShells:async(surface,image,board)=>{
        const {phase,kind,leisure}=V3.actor.behavior;
        const target=surface==='sill'?V3.shellDecor.slots().find(s=>s.id==='loft-window'):V3.sandTray.spot();
        const p=V3.actor.pos;
        visits.push({surface,phase,kind,leisure,image:image.startsWith('data:image/'),board:board.includes('扇贝'),
          distance:Math.hypot(...p.map((v,i)=>v-target.approach[i]))});
        return {idea:'在两边留一点空隙。',steps:[[1,-14,2,40,false],[2,14,0,90,true]]};
      }
    }};
    Object.assign(V3.game.S,{girlAuto:false,gardenHelp:false,snackAuto:false});
    V3.game.auto=true;
  });
  for (const [surface,kind] of [['sill','window_sill'],['tray','sand_tray']]) {
    const started=await page.evaluate(async({surface,kind})=>{
      const def=V3.cabinRoutine.leisure.find(([k])=>k===kind);
      if(!def)throw Error('missing leisure '+kind);
      window.originalPool??=V3.cabinRoutine.leisure;
      V3.cabinRoutine.leisure=[def];
      window.now+=300000;
      V3.cabinRoutine.tick();
      await new Promise(r=>setTimeout(r,0));
      const a=V3.actor, part=V3.scene.parts.find(p=>p.id==='girl-actor');
      const start=a.behavior?.kind, initial=a.pos;
      for(let i=0;i<1200 && a.behavior && a.behavior.phase!=='action';i++)part.update(.05);
      return {start,initial,phase:a.behavior?.phase,events,errors:window.__errors,spot:V3.sandTray.leisureSpot(surface),
        reason:a.behaviorAvailability(kind,{interrupt:true})};
    },{surface,kind});
    assert.equal(started.start,kind,JSON.stringify(started));
    assert.equal(started.phase,'action',JSON.stringify(started));
    await page.waitForFunction(s=>V3.sandTray.items(s).length===2,{timeout:8000},surface);
    const result=await page.evaluate(async surface=>{
      const visit=visits.at(-1), a=V3.actor;
      let max=0;
      for(let i=0;i<100 && max<.4;i++){max=Math.max(max,V3.sandTray.reach(surface));await V3.nextFrames(1);}
      a.cancelBehavior('test');
      V3.cabinRoutine.leisure=originalPool;
      V3.game.flushPending();
      return {visit,max,photos,errors:window.__errors,cooldown:V3.game.st.decorUntil};
    },surface);
    assert.equal(result.visit.kind,kind);
    assert.ok(result.visit.phase==='action' && result.visit.leisure && result.visit.board && result.visit.image &&
      result.visit.distance<.35 && result.max>.4,JSON.stringify(result));
    assert.equal(result.photos.at(-1),surface);
    assert.deepEqual(result.errors,[]);
    console.log(kind,result.visit,result.cooldown);
  }
  await page.reload();
  await page.waitForFunction(()=>window.__READY && V3.cabinInventory.ready,{timeout:90000});
  assert.deepEqual(await page.evaluate(()=>['sill','tray'].map(s=>[V3.shellControls.readyFor(s),V3.sandTray.items(s).length])),[[false,2],[false,2]]);
  assert.deepEqual(errors,[]);
} finally { await browser?.close();await server.close(); }
