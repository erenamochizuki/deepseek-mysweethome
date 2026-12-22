// Run against a fresh static build. Inventory belongs only to this temporary Edge profile.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const out = path.join(WEB_DIR, 'shots', 'shell-picker');
const server = await serveFiles({ '/cabin.html': path.join(process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist'), 'cabin.html') });
let browser;
try {
  await mkdir(out, { recursive: true });
  browser = await launchBrowser({ width: 1280, height: 800, gpu: 'swiftshader' });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(server.url + '/cabin.html?wx=clear&time=noon&auto=0', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__READY && V3.cabinInventory.ready && V3.shellDecor.shellSill());
  await page.evaluate(async () => {
    V3.actor?.hold(true);
    const I = V3.cabinInventory;
    if (I.remote || window.__cabinBridge) throw Error('Expected an isolated, local page');
    const perform = async op => {
      const result = await I.perform(op);
      if (!result.ok) throw Error(result.error);
    };
    const collect = (id, kind, size, pat) => perform({ op: 'collect', id, kind, size, pat, at: Date.now(), category: 'collectible' });
    for (const kind of ['scallop', 'clam', 'mussel', 'cowrie', 'starfish', 'dollar', 'conch', 'nautilus', 'pearl']) {
      await collect('free-' + kind, kind, V3.game.kind(kind).size * 1000, 'plain');
    }
    for (const [size, pat] of [[42,'sunset'], [78,'iris'], [60,'mist']]) await collect('moon-' + size, 'moon', size, pat);
    for (const surface of ['sill', 'tray']) {
      const items = [];
      for (const [kind, x, z, ry] of [['scallop',-32,-4,.3], ['cowrie',-14,5,-.4], ['nautilus',33,-4,.7]]) {
        const uid = surface + '-' + kind;
        await collect(uid, kind, V3.game.kind(kind).size * 1000, 'plain');
        items.push({ uid, x, z, ry });
      }
      await perform({ op: surface + '_set', id: surface + '-initial', base: 0, by: 'player', items });
    }
  });

  const drawer = '.tray-strip.chime-drawer', kinds = drawer + ' .chime-kind', picks = drawer + ' .chime-pick.tray-pick';
  const tab = id => kinds + '[data-kind="' + id + '"]', pick = uid => picks + '[data-uid="' + uid + '"]';
  const frames = () => page.evaluate(() => V3.nextFrames(3));
  const selected = () => page.$$eval(kinds + '[aria-pressed="true"]', tabs => tabs.map(b => b.dataset.kind));
  const check = async (kind, uids) => {
    assert.deepEqual(await selected(), [kind]);
    assert.equal(await page.$eval(tab(kind) + ' .chime-stock', b => Number(b.textContent)), uids.length);
    assert.deepEqual(await page.$$eval(picks, buttons => buttons.map(b => b.dataset.uid)), uids);
  };
  const moons = ['moon-78', 'moon-60', 'moon-42'];
  for (const surface of ['sill', 'tray']) {
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluate(async surface => {
      const sill = surface === 'sill';
      await V3.view('floor=' + (sill ? 'loft' : 'all'));
      const obj = sill ? V3.shellDecor.objects().find(o => o.userData.clickable === 'shellSill') : V3.sandTray.objects()[0];
      V3.cabinTargets.act({ what: obj.userData.clickable, obj });
    }, surface);
    await page.waitForSelector(drawer + ' .chime-items', { visible: true });
    const stock = await page.$$eval(kinds, async tabs => Promise.all(tabs.map(async tab => {
      const img = tab.querySelector('img');
      await img.decode();
      return [tab.dataset.kind, Number(tab.querySelector('.chime-stock').textContent),
        img.naturalWidth > 0 && tab.textContent.includes(V3.game.kind(tab.dataset.kind).name)];
    })));
    assert.equal(stock.length, 10);
    assert.ok(stock.every(([id, n, visible]) => visible && n === (id === 'moon' ? 3 : 1)), JSON.stringify(stock));
    for (const [mode, width, height] of [['desktop',1280,800], ['mobile',390,844]]) {
      await page.setViewport({ width, height });
      await frames();
      await page.click(tab('scallop'));
      await check('scallop', ['free-scallop']);
      await page.click(tab('moon'));
      await check('moon', moons);
      await frames();
      const details = await page.$$eval(picks, async buttons => Promise.all(buttons.map(async b => {
        const image = b.querySelector('img'), crown = b.querySelector('.col-crown'), box = b.getBoundingClientRect();
        await image.decode();
        return { text: b.textContent, icon: image.src, label: b.getAttribute('aria-label'),
          crown: crown?.classList.contains('big') ? 'big' : crown?.classList.contains('small') ? 'small' : null,
          fits: box.bottom <= innerHeight + 1 && b.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2)) };
      })));
      assert.deepEqual(details.map(b => b.crown), ['big', null, 'small']);
      assert.equal(new Set(details.map(b => b.icon)).size, 3, 'each pattern has its own thumbnail');
      for (const [index, mm, pat] of [[0,78,'虹彩'], [1,60,'雾蓝'], [2,42,'晚霞']]) {
        const b = details[index];
        assert.ok(b.fits && b.text.includes(mm + ' mm') && b.text.includes(pat) && b.label.includes('白玉螺'), b.label);
      }
      const layout = await page.$eval('.hud-card.tray', card => {
        const rect = card.getBoundingClientRect(), canvas = card.querySelector('canvas').getBoundingClientRect();
        const rail = card.querySelector('.chime-kinds'), tab = rail.querySelector('[aria-pressed="true"]'), button = tab.getBoundingClientRect();
        return { fits: rect.left >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1 && rect.top >= -1 &&
          card.scrollWidth <= card.clientWidth + 1 && canvas.height >= 100 &&
          tab.contains(document.elementFromPoint(button.x + button.width/2, button.y + button.height/2)),
          scrollable: rail.scrollWidth > rail.clientWidth, canvasHeight: canvas.height };
      });
      await page.screenshot({ path: path.join(out, surface + '-' + mode + '.png') });
      assert.ok(layout.fits && layout.scrollable, JSON.stringify(layout));
    }
    const saved = async expected => {
      await page.waitForFunction((key, ids) => {
        const items = V3.game.inventory()[key].items;
        return items.length === ids.length + 3 && ids.every(id => items.some(t => t.uid === id));
      }, {}, surface, expected);
    };
    const remove = async () => page.click('.tray-sel button[title*="收回"]');
    // A same-inventory notification must not unmount the focused pick or reset horizontal scroll.
    assert.ok(await page.$eval(pick('moon-78'), button => {
      const rail = document.querySelector('.tray-strip .chime-kinds');
      rail.dispatchEvent(new WheelEvent('wheel', { deltaY: 85, cancelable: true }));
      const scroll = rail.scrollLeft;
      button.focus();
      V3.emit('inventory:change', V3.cabinInventory.data);
      return scroll > 0 && rail.isConnected && rail.scrollLeft === scroll && document.activeElement === button;
    }));
    await page.keyboard.press('Enter');
    await saved(['moon-78']);
    await check('moon', moons.slice(1));
    const item = await (await page.$(pick('moon-60'))).boundingBox(), stage = await (await page.$('.tray-cv')).boundingBox();
    await page.mouse.move(item.x + item.width/2, item.y + item.height/2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * .62, stage.y + stage.height * .52, { steps: 5 });
    await page.mouse.up();
    await saved(['moon-78','moon-60']);
    await check('moon', ['moon-42']);
    assert.ok(await page.evaluate(key => V3.game.inventory()[key].items.find(t => t.uid === 'moon-60').x > 5, surface));
    await remove();
    await saved(['moon-78']);
    await check('moon', moons.slice(1));
    // Use the final specimen of another kind, then return it. The picker must
    // offer an available kind even when the previously selected tab disappears.
    await page.click(tab('pearl'));
    await check('pearl', ['free-pearl']);
    await page.click(pick('free-pearl'));
    await saved(['moon-78','free-pearl']);
    const other = await selected();
    assert.equal(other.length, 1);
    assert.notEqual(other[0], 'pearl');
    assert.equal(await page.$(tab('pearl')), null);
    await remove();
    await saved(['moon-78']);
    await page.click(tab('pearl'));
    await check('pearl', ['free-pearl']);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !V3.sandTray.isOpen());
    // Restore this test specimen before exercising the other surface.
    await page.evaluate(async surface => {
      const I = V3.cabinInventory, { items, rev } = I.data.inventory[surface];
      const result = await I.perform({ op: surface + '_set', by: 'player', id: surface + '-restore', base: rev, items: items.filter(t => t.uid !== 'moon-78') });
      if (!result.ok) throw Error(result.error);
    }, surface);
    console.log('PASS', surface, 'kind filters, crowns, variants, stock, click, drag, return, fallback, desktop and mobile');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
