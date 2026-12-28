// Run after node web/build.mjs cabin. Use the static page and a temporary Edge profile.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const out = process.env.SHELL_DISPLAY_SHOTS || path.join(WEB_DIR, 'shots', 'shell-display');
const server = await serveFiles({ '/cabin.html': path.join(process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist'), 'cabin.html') });
let browser;
try {
  await mkdir(out, { recursive: true });
  browser = await launchBrowser({ width: 1280, height: 720, gpu: 'swiftshader' });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(server.url + '/cabin.html?wx=clear&time=noon&auto=0', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__READY && V3.cabinInventory.ready && V3.shellDecor.shellSill());
  await page.evaluate(() => V3.actor?.hold(true));
  const snap = name => page.screenshot({ path: path.join(out, name + '.png') });
  for (const [kind, key, floor, view] of [['shellSill', 'sill', 'loft', 'loft'], ['sandTray', 'tray', 'all', 'hero']]) {
    await page.setViewport({ width: 1280, height: 720 });
    await page.evaluate(async (floor, view) => {
      V3.R.ctl.set(V3.models.current().views[view]);
      await V3.view('floor=' + floor);
      await V3.nextFrames(4);
    }, floor, view);
    const click = async () => {
      const hit = await page.evaluate(kind => {
        const sill = kind === 'shellSill';
        const obj = sill ? V3.shellDecor.objects().find(o => o.userData.clickable === kind) : V3.sandTray.objects()[0];
        if (!obj) throw Error('missing ' + kind);
        V3.R.scene.updateMatrixWorld(true);
        const box = V3.R.canvas.getBoundingClientRect();
        const p = obj.localToWorld(new THREE.Vector3(0, sill ? .02 : V3.sandTray.SAND, 0)).project(V3.R.camera);
        const x = box.left + box.width * (1 + p.x) / 2, y = box.top + box.height * (1 - p.y) / 2;
        const picked = V3.cabinTargets.pick({ clientX: x, clientY: y })?.what;
        return { x, y, picked, before: V3.R.ctl.g.dist };
      }, kind);
      assert.equal(hit.picked, kind, JSON.stringify(hit));
      await page.mouse.click(hit.x, hit.y);
      await page.waitForSelector('.hud-card.tray', { visible: true });
      return hit.before;
    };
    const check = async label => {
      await page.evaluate(() => V3.nextFrames(5));
      await snap(key + '-' + label);
      const state = await page.evaluate(kind => {
        const sill = kind === 'shellSill';
        const obj = sill ? V3.shellDecor.objects().find(o => o.userData.clickable === kind) : V3.sandTray.objects()[0];
        const panel = document.querySelector('.hud-card.tray').getBoundingClientRect();
        const { camera, canvas, ctl } = V3.R, screen = canvas.getBoundingClientRect();
        const points = [[0, 0], [-.43, -.14], [.43, -.14], [-.43, .14], [.43, .14]].map(([x,z]) => {
          const p = obj.localToWorld(new THREE.Vector3(x, sill ? .02 : V3.sandTray.SAND, z)).project(camera);
          const clientX = screen.left + screen.width * (1 + p.x) / 2, clientY = screen.top + screen.height * (1 - p.y) / 2;
          const hit = V3.cabinTargets.pick({ clientX, clientY });
          return { visible: clientX >= 0 && clientY >= 0 && clientX < innerWidth && clientY < innerHeight &&
            (clientX < panel.left || clientY < panel.top), picked: hit?.what, clientX, clientY };
        });
        return { points, distance: ctl.dist, width: screen.width, height: screen.height, editor: document.querySelector('.tray-cv').clientHeight };
      }, kind);
      assert.ok(state.editor > 100 && state.distance < 8 && state.points.every(p => p.visible && p.picked === kind), JSON.stringify(state));
    };
    const close = async before => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(d => !V3.sandTray.isOpen() && Math.abs(V3.R.ctl.dist - d) < .001, {}, before);
    };
    await snap(key + '-start');
    const initial = await click();
    await check('empty');
    await close(initial);
    await page.evaluate(async surface => {
      const I = V3.cabinInventory;
      const items = [];
      for (const [i, kind] of ['scallop', 'moon', 'dollar', 'nautilus', 'cowrie'].entries()) {
        const uid = surface + '-' + i;
        const r = await I.perform({ op: 'collect', id: uid, kind, at: Date.now(), category: 'collectible' });
        if (!r.ok) throw Error(r.error);
        items.push({ uid, x: (i - 2) * 18, z: (i % 2 ? 1 : -1) * 4, ry: i * .6, flip: i === 1 });
      }
      const saved = await I.perform({ op: surface + '_set', items, id: 'display-' + surface, by: 'player', base: I.data.inventory[surface].rev });
      if (!saved.ok) throw Error(saved.error);
      await V3.nextFrames(3);
    }, key);
    const populated = await click();
    await check('populated');
    await page.setViewport({ width: 390, height: 844 });
    await page.waitForFunction(() => V3.R.canvas.clientWidth === 390);
    await check('mobile');
    await page.setViewport({ width: 844, height: 390 });
    await page.waitForFunction(() => V3.R.canvas.clientWidth === 844);
    await check('landscape');
    await close(populated);
    if(key==='sill'){
      await page.setViewport({width:1280,height:720});
      await page.evaluate(()=>V3.nextFrames(4));
      await click();
      const view=()=>page.evaluate(()=>JSON.stringify(V3.R.ctl.g));
      const framed=await view();
      await page.mouse.move(220,295);await page.mouse.down();await page.mouse.move(234,290,{steps:5});await page.mouse.up();
      assert.ok(await page.$('.tray-sill'));
      const turned=await view();assert.notEqual(turned,framed);
      await page.mouse.wheel({deltaY:50});
      await page.waitForFunction(old=>JSON.stringify(V3.R.ctl.g)!==old,{},turned);
      const userView=await view();
      await page.mouse.click(125,335);
      await page.waitForSelector('.tray-sill',{hidden:true});
      await page.evaluate(()=>V3.nextFrames(5));
      assert.equal(await view(),userView);
      assert.equal(await page.evaluate(()=>V3.sandTray.items('sill').length),5);
    }
    console.log('PASS', kind, 'pick, close-up, visible shell area, mobile resize, Escape');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
