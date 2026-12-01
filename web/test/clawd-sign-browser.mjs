// Real click/renderer check on an isolated static server and temporary Edge profile.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const output = path.resolve(process.env.CLAWD_PHOTOS || path.join(WEB_DIR, '../docs/clawd'));
const build = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist');
const server = await serveFiles({ '/cabin.html': path.join(build, 'cabin.html') });
await mkdir(output, { recursive: true });
let browser;
try {
  browser = await launchBrowser({ width: 1200, height: 840, gpu: 'swiftshader' });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url + '/cabin.html?auto=0&wx=clear&time=morning', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__READY && V3.sealife?.crab?.poke && V3.shore?.state, { timeout: 120000 });
  const initial = await page.evaluate(() => {
    V3.game.set('crabAppearance', 'clawd');
    const crab = V3.sealife.crab, neighbors = V3.scene.parts.find(p => p.id === 'shore-neighbors');
    // Finish the ordinary first gift so the joke never interrupts delivery.
    for (let step=0; step<2400 && (crab.state().startled || V3.shore.state.delivery !== 'dropped'); step++) {
      const time=crab.state().t+.05; crab.pose(time); neighbors.update(.05,time);
    }
    const seg = crab.plan.seg.find(s => s.k === 'idle' && s.d > 1 && s.p0[1] <= crab.plan.MZ && Math.hypot(s.p0[0]-crab.plan.HX,s.p0[1]-crab.plan.MZ)>.65);
    if (!seg) throw Error('No open-sand idle segment');
    const base = crab.state().offset + Math.ceil((crab.state().t-crab.state().offset)/crab.plan.T)*crab.plan.T;
    const time = base + seg.t0 + .35;
    crab.pose(time); V3.R.freeze(time);
    const pose = crab.now();
    V3.R.setView({pos:[pose.x+.2,pose.y+.43,pose.z-1.8],target:[pose.x,pose.y+.15,pose.z]});
    V3.R.scene.updateMatrixWorld(true);
    const rect = V3.R.canvas.getBoundingClientRect(), point = new THREE.Vector3(pose.x,pose.y+.15,pose.z).project(V3.R.camera);
    const x = rect.left+(point.x+1)*rect.width/2, y=rect.top+(1-point.y)*rect.height/2;
    if (V3.cabinTargets.pick({clientX:x,clientY:y})?.what !== 'crab') throw Error('Crab click is occluded');
    // Only force the rare branch; click dispatch and interaction remain production code.
    const poke = crab.poke;
    window.clawdSignClickCount = 0;
    crab.poke = function() { window.clawdSignClickCount++; crab.poke=poke; return poke({sign:true}); };
    window.clawdSignBefore = {pose:{...pose},state:{...crab.state()}};
    return {x,y,time,delivery:V3.shore.state.delivery};
  });
  assert.equal(initial.delivery, 'dropped');
  await page.mouse.click(initial.x,initial.y);
  assert.deepEqual(await page.evaluate(() => ({count:window.clawdSignClickCount,phase:V3.sealife.crab.state().phase,startled:V3.sealife.crab.state().startled})),
    {count:1,phase:'sign',startled:false});
  const raised = await page.evaluate(() => {
    const crab=V3.sealife.crab, start=crab.state().t, pose=crab.now();
    window.clawdSignStarted=start;
    // Compose the whole body and board; moving the camera must turn the sign too.
    V3.R.setView({pos:[pose.x+.38,pose.y+.48,pose.z-2.05],target:[pose.x,pose.y+.24,pose.z]});
    crab.pose(start+1.25); V3.R.freeze(start+1.25); V3.R.scene.updateMatrixWorld(true);
    const mesh=V3.models.current().root.getObjectByName('sealife:crab'), sign=mesh.getObjectByName('clawd:sign');
    const toCamera=new THREE.Vector3().subVectors(V3.R.camera.position,mesh.position); toCamera.y=0;toCamera.normalize();
    const front=new THREE.Vector3(0,0,1).transformDirection(mesh.matrixWorld);
    const bounds=new THREE.Box3().setFromObject(sign), corners=[];
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]) corners.push(new THREE.Vector3(x,y,z).project(V3.R.camera));
    return {visible:sign?.visible,message:sign?.userData.message,text:!!sign?.getObjectByName('clawd:sign:text'),phase:crab.state().phase,
      facing:front.dot(toCamera),fitted:corners.every(p=>Math.abs(p.x)<.95&&Math.abs(p.y)<.95&&Math.abs(p.z)<1),left:crab.state().left,
      stationary:Math.hypot(crab.now().x-window.clawdSignBefore.pose.x,crab.now().z-window.clawdSignBefore.pose.z)};
  });
  assert.ok(raised.visible && raised.text && raised.fitted && raised.facing>.999 && raised.stationary<1e-9, JSON.stringify(raised));
  assert.equal(raised.message,'您的账户已经被封禁');
  assert.equal(raised.phase,'sign');
  await page.mouse.move(3,3); await page.evaluate(()=>V3.R.render());
  await page.screenshot({path:path.join(output,'clawd-account-sign.png')});
  const repeated = await page.evaluate(() => {
    const crab=V3.sealife.crab, before=crab.state().left, mesh=V3.models.current().root.getObjectByName('sealife:crab');
    V3.cabinTargets.act({what:'crab',obj:mesh});
    return {before,after:crab.state().left,phase:crab.state().phase};
  });
  assert.equal(repeated.before,repeated.after);assert.equal(repeated.phase,'sign');
  const resumed = await page.evaluate(() => {
    const crab=V3.sealife.crab, before=window.clawdSignBefore;
    const end=crab.state().t+crab.state().left;
    crab.pose(end);V3.R.freeze(end);
    const sign=V3.models.current().root.getObjectByName('sealife:crab').getObjectByName('clawd:sign');
    return {phase:crab.state().phase,hidden:!sign.visible,position:Math.hypot(crab.now().x-before.pose.x,crab.now().z-before.pose.z),
      yaw:Math.abs(Math.atan2(Math.sin(crab.now().yaw-before.pose.yaw),Math.cos(crab.now().yaw-before.pose.yaw))),pause:crab.state().offset-before.state.offset};
  });
  assert.equal(resumed.phase,'routine');assert.ok(resumed.hidden&&resumed.position<1e-9&&resumed.yaw<1e-9);assert.ok(Math.abs(resumed.pause-5.2)<1e-8);
  const cancelled = await page.evaluate(() => {
    const crab=V3.sealife.crab;
    const started=crab.poke({sign:true});crab.pose(crab.state().t+1);V3.R.freeze(crab.state().t);
    V3.game.set('crabAppearance','classic');
    const mesh=V3.models.current().root.getObjectByName('sealife:crab');
    return {started,skin:crab.appearance,phase:crab.state().phase,noSign:!mesh.getObjectByName('clawd:sign')};
  });
  assert.deepEqual(cancelled,{started:true,skin:'classic',phase:'routine',noSign:true});
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__errors||[]),[]);
  await writeFile(path.join(output,'clawd-sign-check.json'),JSON.stringify({ok:true,initial,raised,repeated,resumed,cancelled,errors},null,2));
  console.log('PASS real poke dispatch, readable camera-facing sign, no flee, pause/resume, repeat click and appearance cleanup');
  console.log(path.join(output,'clawd-account-sign.png'));
} finally { await browser?.close();await server.close(); }
