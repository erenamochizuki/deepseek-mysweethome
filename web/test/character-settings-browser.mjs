import assert from 'node:assert/strict';
import path from 'node:path';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const server = await serveFiles({ '/home.html': path.join(WEB_DIR, 'dist/home.html') });
let browser;
try {
  browser = await launchBrowser({ gpu: 'swiftshader' });
  const page = await browser.newPage();
  const ready = () => page.waitForFunction(() => window.__READY && V3.actor?.root && V3.hud.mounted);
  const value = selector => page.$eval(selector, input => input.value);
  async function setText(selector, text) {
    await page.click(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type(text);
    assert.equal(await value(selector), text);
    await page.keyboard.press('Enter');
  }
  await page.goto(server.url + '/home.html?auto=0', { waitUntil: 'domcontentloaded' });
  await ready();
  for (const name of ['cabin-bridge.js', 'cabin-gallery.js']) {
    await page.addScriptTag({ path: path.join(WEB_DIR, '../integration/web', name) });
  }
  await page.click('.hud-settings');
  await page.click('button.set-tab[data-tab="角色"]');
  assert.equal(await value('#set-girlName'), '小鲸鱼');
  assert.equal(await value('#set-girlPronoun'), '她');
  assert.equal(await page.$eval('#set-showGirlName', e => e.checked), false);
  await setText('#set-girlName', '她的蓝鲸');
  await setText('#set-girlPronoun', 'TA');
  await page.click('[data-key="showGirlName"] .set-switch');
  assert.deepEqual(await page.evaluate(() => [V3.game.S.girlName, V3.game.S.girlPronoun, V3.game.S.showGirlName]), ['她的蓝鲸', 'TA', true]);
  await page.waitForFunction(() => {
    const tag = document.querySelector('.v3-actor-name');
    return tag?.textContent === '她的蓝鲸' && !tag.hidden;
  });
  assert.equal(await page.$eval('.cb-chat-toggle', e => e.textContent), '和TA说话');
  assert.equal(await page.$eval('.cb-panel-title', e => e.textContent), '和她的蓝鲸说说话');
  assert.equal(await page.$eval('[data-key="gardenHelp"] .set-label', e => e.textContent), 'TA帮忙浇花');
  assert.equal(await page.evaluate(() => V3.interactionHover.label({ what: 'girl', obj: V3.actor.root })), '她的蓝鲸 · 戳一戳');
  assert.equal(await page.evaluate(() => V3.characterEventText({ type: 'snack_eat', text: '哥哥喂她吃了一份饼干' })), '哥哥喂TA吃了一份饼干');
  await page.evaluate(() => V3.game.flushPending());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  assert.deepEqual(await page.evaluate(() => [V3.game.S.girlName, V3.game.S.girlPronoun, V3.game.S.showGirlName]), ['她的蓝鲸', 'TA', true]);
  await page.evaluate(() => V3.game.set('showGirlName', false));
  await page.waitForFunction(() => !document.querySelector('.v3-actor-name') || document.querySelector('.v3-actor-name').hidden);
  assert.equal(await page.evaluate(() => V3.game.set('girlName', '  ')), '小鲸鱼');
  console.log('PASS character settings, nameplate, interaction labels, chat and persistence');
} finally {
  await browser?.close();
  await server.close();
}
