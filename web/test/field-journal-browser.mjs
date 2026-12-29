import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launchBrowser, serveFiles, WEB_DIR } from '../tools/mc-lib.mjs';

const dist = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist');
const server = await serveFiles({ '/cabin.html': path.join(dist, 'cabin.html') });
let browser;
try {
  browser = await launchBrowser({ width: 1080, height: 800, gpu: 'swiftshader' });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.url + '/cabin.html?auto=0&wx=clear&time=noon');
  await page.waitForFunction(() => window.__READY && V3.cabinInventory.ready && V3.hud.mounted, { timeout: 120000 });

  await page.evaluate(() => {
    const { cabinInventory: client, game, inventoryRules: rules } = V3;
    const inv = client.data.inventory;
    const shell = game.kinds().find(kind => kind.category === 'collectible');
    const seed = V3.washupCatalog.seeds[0];
    const fishId = Object.keys(rules.FISH)[0];
    const now = Date.now();
    const size = rules.sizeRange(shell)[1];
    inv.found[shell.id] = { n: 1, first: now - 300000, last: now - 300000,
      items: [{ uid: 'field-journal-shell', at: now - 300000, size, pat: 'iris' }] };
    inv.shore.observed = [...new Set([...inv.shore.observed, fishId])];
    inv.shore.fish = [...inv.shore.fish.filter(row => row.uid !== 'field-journal-fish'),
      { uid: 'field-journal-fish', kind: fishId, form: 'base' }];
    inv.shore.captures ||= {};
    inv.shore.captures[fishId] = [{ uid: 'field-journal-fish', form: 'base', caughtAt: now - 100000 }];
    inv.garden.seen = [...new Set([...inv.garden.seen, seed.id])];
    inv.garden.bloomed[seed.id] = now - 200000;
    V3.__fieldJournalExpectedCrowns = Number(!!rules.crown(shell, size)) + Number(!!rules.fishTraits(fishId, 'field-journal-fish').crown);
    V3.collection.open('shells');
  });
  assert.deepEqual(await page.$$eval('.col-bookmarks [role="tab"]', tabs => tabs.map(tab => tab.textContent)),
    ['海滩收藏', '鱼类图鉴', '花盆手记', '潮汐手账']);
  await page.focus('#col-tab-shells');
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'col-tab-journal');
  await page.waitForFunction(() => document.querySelectorAll('.field-journal-row').length === 3);
  assert.equal(await page.$eval('#col-tab-journal', node => node.getAttribute('aria-selected')), 'true');
  assert.deepEqual(await page.$$eval('.field-journal-stat strong', nodes => nodes.map(node => node.textContent)), [
    '1 / 65', '1 / 43', '1 / 6', await page.evaluate(() => `${V3.__fieldJournalExpectedCrowns} 枚`),
  ]);
  assert.deepEqual(await page.$$eval('.field-journal-row', rows => rows.map(row => row.dataset.record)), ['fish', 'flower', 'shell']);
  assert.match(await page.$eval('.field-journal-intro', node => node.textContent), /旧记录没有保存的天气不会补写/);
  await page.setViewport({ width: 390, height: 844 });
  const mobile = await page.evaluate(() => ({
    folioWidth: document.querySelector('.col-folio').getBoundingClientRect().width,
    columns: getComputedStyle(document.querySelector('.field-journal-stats')).gridTemplateColumns.split(' ').length,
    journalFits: document.querySelector('.field-journal-page').scrollWidth <= document.querySelector('.field-journal-page').clientWidth + 1,
    tabsFit: document.querySelector('.col-bookmarks').scrollWidth <= document.querySelector('.col-bookmarks').clientWidth + 1,
  }));
  assert.ok(mobile.folioWidth <= 390, JSON.stringify(mobile));
  assert.equal(mobile.columns, 2, JSON.stringify(mobile));
  assert.equal(mobile.journalFits, true, JSON.stringify(mobile));
  assert.equal(mobile.tabsFit, true, JSON.stringify(mobile));
  if (process.env.FIELD_JOURNAL_SHOT) {
    await fs.mkdir(path.dirname(process.env.FIELD_JOURNAL_SHOT), { recursive: true });
    await page.screenshot({ path: process.env.FIELD_JOURNAL_SHOT });
  }
  assert.equal(errors.length, 0, errors.join('\n'));

  await page.$eval('[data-journal-open="fish"]', node => node.click());
  assert.equal(await page.$eval('#col-tab-fish', node => node.getAttribute('aria-selected')), 'true');
  assert.ok(await page.$('.fish-index'));
  console.log('PASS field journal summaries, recent-record ordering, saved-only weather note and links to the fish guide');
} finally {
  await browser?.close();
  await server.close();
}
