// 隔离浏览器里快进云的等待时间和浇水日期，拾取、领奖、播种和存档都走小屋本身。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launchBrowser, serveFiles, WEB_DIR } from '../tools/mc-lib.mjs';

const dist = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR,'dist');
const dir = path.join(WEB_DIR,'shots','dot-cloud');
const server = await serveFiles({'/home.html':path.join(dist,'home.html'),'/cabin.html':path.join(dist,'cabin.html')});
const daisy = 'claude_star_daisy';
let browser;
try {
  await mkdir(dir,{recursive:true});
  browser = await launchBrowser({width:1280,height:800});
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.day = Number(sessionStorage.getItem('testDay')) || 0;
    Date.now = () => Date.UTC(2026,11,1,6) + window.day*86400000;
  });
  const ready = async () => {
    await page.waitForFunction(() => window.__READY && V3.cabinInventory.canGarden() && V3.hud.mounted, {timeout:90000});
    await page.evaluate(() => V3.actor.hold(true));
  };
  const photo = async key => {
    await page.evaluate(() => V3.nextFrames(3));
    if (key==='bloom' || key==='journal') await page.evaluate(async () => {
      await Promise.all(document.querySelector('.hud-modal').getAnimations({subtree:true})
        .filter(a=>a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished));
    });
    await page.screenshot({path:path.join(dir,key+'.png')});
  };
  async function fly(progress, roll) {
    const info = await page.evaluate(async (p,value) => {
      const {game,scene,models,R} = V3, model = models.current();
      const part = scene.parts.find(row => row.id === 'dot-cloud');
      const cloud = model.root.getObjectByName('dot-cloud');
      if (!cloud) throw Error('Dot 云没有加入小屋场景');
      game.auto = true;
      game.rnd = () => value;
      R.freeze(0);
      part.update(961,0,model.ctx);
      part.update(54*p,0,model.ctx);
      await V3.nextFrames(3);
      const point = cloud.getWorldPosition(new THREE.Vector3()).project(R.camera);
      const px = {clientX:innerWidth*(1+point.x)/2,clientY:innerHeight*(1-point.y)/2};
      const hit = V3.cabinTargets.pick(px);
      return {...px, target:hit?.what, canvas:document.elementFromPoint(px.clientX,px.clientY)===R.canvas,
        visible:cloud.visible, errors:window.__errors};
    },progress,roll);
    assert.equal(info.target,'dotCloud',JSON.stringify(info));
    assert.ok(info.canvas && info.visible,JSON.stringify(info));
    return [info.clientX,info.clientY];
  }
  await page.goto(server.url+'/home.html?wx=clear&time=noon&auto=0');
  await ready();
  const point = await fly(.70,.04);
  const faces = await page.evaluate(()=>{
    let n=0;
    V3.models.current().root.getObjectByName('dot-cloud').traverse(m=>{
      if (m.isMesh) n+=(m.geometry.index?.count ?? m.geometry.attributes.position.count)/3;
    });
    return n;
  });
  assert.ok(faces>0 && faces<=1000);
  console.log('Dot 云含双眼三角面',faces);
  await photo('passing');
  await page.mouse.move(...point);
  await page.waitForSelector('.interaction-hover[data-target="dotCloud"]:not([hidden])');
  assert.match(await page.$eval('.interaction-hover-tip',e=>e.textContent),/Dot 云/);
  await photo('hover');
  await page.mouse.click(...point,{clickCount:2});
  await page.waitForFunction(id=>V3.game.inventory().garden.seeds[id]===1,{},daisy);
  await page.waitForFunction(()=>document.querySelector('.hud-toasts')?.textContent.includes('Claude 星瓣菊种子'));
  await page.evaluate(()=>V3.R.freeze(null));
  await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.hud-toast')).opacity)>.99);
  await photo('gift');
  await page.waitForFunction(()=>!V3.models.current().root.getObjectByName('dot-cloud').visible);
  assert.equal(await page.evaluate(()=>V3.cabinInventory.data.rev),1);
  await page.reload(); await ready();
  assert.equal(await page.evaluate(id=>V3.game.inventory().garden.seeds[id],daisy),1);
  // 新存档第一件保底为藏品。之后只控制抽选用的两个随机数，沿用潮汐目录、落点与拾取逻辑。
  const beach = await page.evaluate(async id => {
    const {game, cabinTide:tide, beachItems, R} = V3;
    if (!game.st.firstDone) game.washNow(1);
    const pick = tide.pick, rolls = [0,.99999];
    try {
      tide.pick = options => pick({...options,random:()=>rolls.shift()});
      game.washNow(1);
    } finally { tide.pick = pick; }
    beachItems.settle();
    const seed = beachItems.objects().find(o=>o.userData.kind===id);
    if (!seed) throw Error('潮汐未送来星瓣菊种子');
    let triangles=0;
    seed.traverse(o=>{
      if (o.isMesh || o.isSprite) triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3;
    });
    const center = seed.getObjectByName('beach:pick').getWorldPosition(new THREE.Vector3());
    R.setView({pos:center.clone().add(new THREE.Vector3(.4,1.4,1.5)).toArray(),target:center.toArray()});
    await V3.nextFrames(3);
    const hit = V3.cabinTargets.pick({clientX:innerWidth/2,clientY:innerHeight/2});
    return {triangles, hit:hit?.what==='collect' && hit.obj===seed};
  },daisy);
  assert.ok(beach.hit && beach.triangles>0 && beach.triangles<=1000, JSON.stringify(beach));
  await page.mouse.click(640,400);
  await page.waitForFunction(id=>V3.game.inventory().garden.seeds[id]===2,{},daisy);
  console.log('通过：潮汐抽到星瓣菊，实机点选入袋。种子含拾取球和闪光片共',beach.triangles,'面。');
  await page.evaluate(async () => {
    await V3.view('floor=loft');
    const [x,y,z] = V3.shellDecor.gardenSill().position;
    V3.R.setView({pos:[x+3,y+4,z+6],target:[x,y+.085,z]});
    await V3.houseBlocks.live().setFloor('loft');
    await V3.nextFrames(4);
  });
  await page.mouse.click(640,400);
  const action = name => page.locator('[data-garden-action="'+name+'"]').click();
  await page.waitForSelector('[data-garden-action="plant"]:enabled');
  assert.equal(await page.$eval('[aria-label="选择种子"]',s=>s.value),daisy);
  await action('plant');
  await page.waitForFunction(id=>V3.game.inventory().garden.pot?.kind===id,{},daisy);
  assert.equal(await page.evaluate(id=>V3.game.inventory().garden.seeds[id],daisy),1);
  for (let i=0;i<15;i++) {
    await page.evaluate(n => {
      window.day=n; sessionStorage.setItem('testDay',n);
      V3.shore.redraw();
    },i);
    await action('water');
    await page.waitForFunction(n=>V3.game.inventory().garden.pot.watered.length===n,{},i+1);
    if (i===11) {
      await action('inspect');
      await page.waitForSelector('.garden-orbit canvas');
      await photo('bloom');
      await page.click('.garden-view .hud-x');
      await page.evaluate(() => V3.windowGarden.open());
    }
  }
  await action('harvest');
  await page.waitForFunction(()=>V3.game.inventory().garden.pot.harvestCount===1);
  const saved = await page.evaluate(() => V3.game.inventory().garden);
  assert.ok(saved.bloomed[daisy] && [2,3].includes(saved.seeds[daisy]));
  await page.reload(); await ready();
  assert.deepEqual(await page.evaluate(()=>V3.game.inventory().garden),saved);
  await page.evaluate(async()=>{
    const [x,y,z]=V3.shellDecor.gardenSill().position;
    V3.R.setView({pos:[x+.17,y+.68,z-1.48],target:[x,y+.28,z]});
    await V3.nextFrames(6);
  });
  await photo('sill');
  await page.click('.hud-box'); await page.click('#col-tab-garden');
  await page.waitForSelector('.garden-entry[data-kind="'+daisy+'"][data-state="bloomed"] time');
  await photo('journal');
  await page.click('#col-tab-journal');
  assert.equal(await page.$eval('.field-journal-row[data-record=flower]',e=>e.dataset.kind),daisy);
  assert.deepEqual(await page.evaluate(()=>window.__errors),[]);
  console.log('通过：Dot 云实机悬停和双击 → 一颗星瓣菊种子 → 点窗台播种 → 浇水、赏花、收种、刷新和两本手记。');

  await page.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
  await page.goto(server.url+'/cabin.html?wx=cloudy&time=golden&auto=0'); await ready();
  const mobile = await fly(.63,.6);
  await photo('mobile');
  await page.touchscreen.tap(...mobile);
  await page.waitForFunction(()=>V3.game.counts().items===1);
  assert.equal(await page.evaluate(()=>V3.game.counts().total),65);
  assert.deepEqual(await page.evaluate(()=>window.__errors),[]);
  await page.reload(); await ready();
  assert.equal(await page.evaluate(()=>V3.game.counts().items),1);
  assert.deepEqual(errors,[]);
  console.log('通过：390 像素触屏领到随机海滩藏品，刷新后仍在。');
} finally {
  await browser?.close();
  await server.close();
}
