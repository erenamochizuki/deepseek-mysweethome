import assert from 'node:assert/strict';
import path from 'node:path';
import { launchBrowser, serveFiles, WEB_DIR } from '../tools/mc-lib.mjs';

const server = await serveFiles({ '/home.html': path.join(WEB_DIR, 'dist/home.html') });
let browser;
try {
  browser = await launchBrowser({ width: 1120, height: 760 });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.url + '/home.html?auto=0&wx=clear&time=noon');
  const ready = () => page.waitForFunction(() => window.__READY && V3.hud.mounted && V3.cabinInventory.ready, {timeout:90000});
  await ready();
  await page.evaluate(() => V3.settingsPanel.open('消遣'));
  for (const [key,value] of [['sillChance',.35],['trayChance',0]]) {
    assert.equal(await page.$eval('#set-'+key,(input,value)=>{
      if (!input.getBoundingClientRect().width) throw Error('hidden slider');
      const original=input.value;
      input.value=value;
      input.dispatchEvent(new Event('input'));
      return original;
    },value),'1');
  }
  await page.evaluate(() => V3.game.flushPending());
  if (process.env.FOOD_SHOTS) await page.screenshot({path:path.join(process.env.FOOD_SHOTS,'settings.png')});
  await page.reload(); await ready();
  const values = await page.evaluate(()=>[V3.game.S.sillChance,V3.game.S.trayChance]);
  assert.ok(Math.abs(values[0]-.35)<1e-6);assert.equal(values[1],0);
  const result = await page.evaluate(async () => {
    const {viewTokens, snackBar, snackCatalog, cabinInventory, snackModels} = V3;
    const pictures=new Set(), renders=[], original=snackModels.icon;
    snackModels.icon=(id,opt)=>{renders.push(id);return original(id,opt);};
    if(cabinInventory.remote) throw Error('expected a local test inventory');
    const actor=V3.actor;
    actor.hold(true);
    await viewTokens.snack('cake');
    const get=sku=>cabinInventory.data.inventory.snacks.find(x=>x.sku===sku);
    await snackBar.feed(get('cake').uid);
    if(document.querySelector('.hud-food') || renders.length)throw Error('refusal rendered a snack');
    actor.hold(false);
    async function eat(sku,by) {
      const {uid,left}=get(sku);
      renders.length=0;
      const r=await snackBar.feed(uid,by);
      const images=document.querySelectorAll('.hud-food img'), img=images[0];
      if(!r.ok || images.length!==1 || renders.join()!==sku)throw Error([sku,r.error,images.length,renders].join(' '));
      await img.decode();
      const caption=img.parentElement.textContent;
      if(img.naturalWidth!==96 || img.src!==original(sku,{what:'piece',left,size:96}) ||
        !caption.includes(snackCatalog.get(sku).name) || !caption.startsWith(by==='girl'?'她自己':'你喂她')) throw Error(sku+' '+caption);
      pictures.add(img.src);
      return caption;
    }
    await eat('cake','player');
    // Bypass the pause between bites for the catalog sweep.
    const accept=actor.snack;
    actor.snack=()=>true;
    for(const item of snackCatalog.list){
      if(!get(item.sku))await viewTokens.snack(item.sku);
      await eat(item.sku,pictures.size%2?'girl':'player');
    }
    const distinct=pictures.size;
    await eat('cocoa','girl');
    const last=await eat('cocoa','player');
    await eat('cake','girl');
    actor.snack=accept;
    return {distinct,last,count:snackCatalog.list.length,errors:window.__errors};
  });
  assert.equal(result.distinct,result.count);
  assert.match(result.last,/空杯/);
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(errors,[]);
  if(process.env.FOOD_SHOTS) {
    await new Promise(r=>setTimeout(r,450));
    await page.screenshot({path:path.join(process.env.FOOD_SHOTS,'snack.png')});
  }
  await page.evaluate(()=>{
    const data={online:{body:true},body:{},settings:{items:true},
      snacks:[{uid:'test',sku:'cookie',name:'曲奇',left:1,count:8}]};
    V3.openLifePanel({refresh:async()=>data,command:async op=>{
      if(op!=='consume') throw Error('unexpected command');
      data.snacks=[];
      return {ok:true};
    }},'shop');
  });
  await page.waitForSelector('.hl-shelves button');
  await page.evaluate(()=>Array.from(document.querySelectorAll('.hl-shelves button')).find(b=>b.textContent==='背包与礼物').click());
  await page.click('.hl-product-actions button');
  await page.waitForSelector('.hl-banner img',{timeout:5000});
  assert.ok(await page.$eval('.hl-banner img',async img=>{
    await img.decode();
    return img.naturalWidth===96 && img.src===V3.snackBar.servingIcon('cookie',1) && img.parentElement.textContent.includes('曲奇');
  }));
  assert.deepEqual(errors,[]);
  console.log('PASS saved sliders, refused feeding, one image per serving for',result.count,'foods and final sip');
} finally {
  await browser?.close(); await server.close();
}
