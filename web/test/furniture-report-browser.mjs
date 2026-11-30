import assert from 'node:assert/strict';
import path from 'node:path';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const server = await serveFiles({ '/home.html': path.join(WEB_DIR, 'dist/home.html') });
let browser;
try {
  browser = await launchBrowser({ gpu: 'swiftshader' });
  const page = await browser.newPage();
  await page.goto(server.url + '/home.html?auto=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.V3?.furniturePlay?.state().ready);
  await page.evaluate(() => {
    window.furnitureReports = [];
    window.rockerEvents = [];
    const originalFetch = window.fetch;
    window.fetch = async (url, init) => {
      if (!String(url).startsWith('/api/cabin')) return originalFetch(url, init);
      if (String(url).endsWith('/event')) {
        const event = JSON.parse(init.body);
        if (event.type === 'furniture_state') furnitureReports.push(event.detail.items);
        if (event.type.startsWith('rocking_')) rockerEvents.push(event.type);
      }
      return Response.json({ ok: true });
    };
  });
  await page.addScriptTag({ path: path.join(WEB_DIR, '../integration/web/cabin-bridge.js') });
  await page.waitForFunction(() => window.furnitureReports.length);
  const items = await page.evaluate(() => furnitureReports[0]);
  const chair = items.find(i => i.name === '摇椅');
  assert.deepEqual(chair, { name: '摇椅', floor: '一楼', use: '坐下轻摇、起身', count: 1 });
  assert.ok(items.some(i => i.floor === '二楼阁楼'));
  assert.ok(items.some(i => i.use.includes('煮饭')));
  await page.evaluate(() => {
    const rocker = V3.furniturePlay.state().items.find(r => r.kind === 'rocker');
    V3.nav.walkable = () => false;
    V3.furniturePlay.action(rocker.key, 'sit');
  });
  await page.waitForFunction(() => rockerEvents.length);
  assert.deepEqual(await page.evaluate(() => rockerEvents), ['rocking_failed']);
  console.log('Verified page furniture snapshot:', items.length, 'entries;', chair);
} finally {
  if (browser) await browser.close();
  await server.close();
}
