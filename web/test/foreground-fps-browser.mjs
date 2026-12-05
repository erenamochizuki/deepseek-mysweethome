import assert from 'node:assert/strict';
import path from 'node:path';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const dir = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist');
const server = await serveFiles({ '/home.html': path.join(dir, 'home.html') });
let browser;
try {
  browser = await launchBrowser({ width: 800, height: 600 });
  const page = await browser.newPage();
  const ready = () => page.waitForFunction(() => window.__READY && V3.game.started);
  const slider = '#set-foregroundFps';
  const openSettings = async () => {
    await page.click('.hud-settings');
    await page.click('.set-tab[data-tab="运行"]');
    await page.focus(slider);
  };
  await page.goto(server.url + '/home.html?auto=0&wx=clear');
  await ready();
  await openSettings();
  assert.deepEqual(await page.$eval(slider, el => [el.min, el.max, el.step, el.value]), ['12', '60', '1', '60']);
  const msaa = '#set-sceneMsaa';
  assert.equal(await page.$eval(msaa, el => el.value), 'auto');
  for (const choice of ['2', '0', 'auto', '0']) {
    await page.select(msaa, choice);
    await page.waitForFunction(choice => V3.post.active && V3.post.stats.samples ===
      Math.min(V3.R.renderer.capabilities.maxSamples, Number(choice === 'auto' ? 4 : choice)), {}, choice);
  }
  await page.focus(slider);

  // Exercise every supported cap on displays whose refresh rates are not necessarily multiples of it.
  await page.evaluate(() => {
    for (const hz of [60, 75, 120, 144, 165]) {
      for (let cap = 12; cap <= 60; cap++) {
        V3.game.S.foregroundFps = cap;
        const due = V3.util.framePacer();
        let frames = 0;
        for (let i = 0; i < hz * 10; i++) if (due(i * 1000 / hz)) frames++;
        if (Math.abs(frames - cap * 10) > 1) throw Error(hz + ' Hz, cap ' + cap + ', frames ' + frames);
      }
    }
    V3.game.S.foregroundFps = 60;
  });

  // Count real scene draws separately from the simulation clock.
  for (const [key, cap] of [['End', 60], ['Home', 12], ['ArrowRight', 13]]) {
    await page.keyboard.press(key);
    assert.equal(await page.$eval(slider, el => Number(el.value)), cap);
    const result = await page.evaluate(async () => {
      const r = V3.R, draw = r.render, start = performance.now(), sceneTime = r.t;
      let frames = 0;
      r.render = dt => { frames++; return draw(dt); };
      try {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const seconds = (performance.now() - start) / 1000;
        return { fps: frames / seconds, seconds, simulated: r.t - sceneTime };
      } finally { r.render = draw; }
    });
    assert.ok(result.fps > 0 && result.fps <= cap + 1, JSON.stringify(result));
    if (cap < 60) assert.ok(result.simulated >= result.seconds * 0.85, JSON.stringify(result));
    console.log(cap, result);
  }
  await page.reload();
  await ready();
  await openSettings();
  assert.equal(await page.$eval(slider, el => el.value), '13');
  assert.equal(await page.$eval(msaa, el => el.value), '0');
  await page.waitForFunction(() => V3.post.active && V3.post.stats.samples === 0);
  console.log('PASS: foreground frame cap, refresh-rate pacing, live controls, game clock and persistence');
} finally {
  await browser?.close();
  await server.close();
}
