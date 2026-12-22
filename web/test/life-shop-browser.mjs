// Exercise the real pantry renderer and shop against an in-memory inventory.
import { chromium } from 'playwright-core';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pantry } from '../../integration/life-library.mjs';
const dir=join(import.meta.dirname,'../src');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1684,height:898},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(5500);
  await page.setContent('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body class="page-cabin" style="background:#abcfd9"></body></html>');
  for(const css of ['67-hud','87-cabin-life','91-cabin'])await page.addStyleTag({path:join(dir,css+'.css')});
  await page.addScriptTag({content:'window.__V3_PAGE="home";'});
  const modules=['../vendor/three.min.js','00-core.js','03-vox.js','30-shell-kit.js',
    ...readdirSync(dir).filter(x=>/^32-(pantry|snack)-.*\.js$/.test(x)).sort(),
    '66-model-orbit.js','66-shell-icons.js','67-hud.js','69-shop-viewer.js','87-cabin-life-ui.js'];
  for(const f of modules)await page.addScriptTag({content:readFileSync(join(dir,f),'utf8')});
  await page.evaluate(foods=>{
    V3.R={renderer:new THREE.WebGLRenderer({alpha:true})};
    window.__READY=true;
    V3.emit('ready');
    const catalog=V3.snackCatalog.list;
    const gifts=[['light_novel','绝版轻小说合集'],['whale_pillow','小鲸鱼抱枕'],['sapphire_clip','深海蓝宝石发夹'],
      ['strawberry_cake','草莓奶油蛋糕'],['caramel_pudding','手工海盐焦糖布丁']].map(([sku,name],i)=>({id:String(i),sku,name,edible:i>2}));
    const data=window.storeFixture={foods:foods.map(f=>({...f,qty:f.initial})),catalog,online:{body:true,assistant:true},
      coins:43,body:{balance:1000,gifts},snacks:catalog.slice(0,4).map(s=>({...s,uid:s.sku,left:s.count})),
      settings:{meals:true,items:true,shop:true,rate:25,autoBuy:6,minCoins:10}};
    window.commands=[];
    V3.openLifePanel({refresh:async()=>data,command:async(op,args)=>{
      commands.push({op,...args});
      if(op==='buySnack')data.order={title:'草莓奶油蛋糕',status:'reserving'};
      if(op==='gift')data.body.gifts=data.body.gifts.filter(g=>g.id!==args.giftId);
      return {ok:true};
    }},'shop');
  },pantry);
  const button=name=>page.getByRole('button',{name,exact:true}).first().click();
  const photos=page.locator('.hl-product-photo');
  const pos=page.locator('.hl-pager select');
  const shot=name=>process.env.LIFE_SHOTS?page.screenshot({path:join(process.env.LIFE_SHOTS,name+'.png')}):null;
  const overflow=[];
  const validate=async(iconSize)=>{
    await page.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      await Promise.all([...document.querySelectorAll('.hl-product-photo img')].map(i=>i.decode()));
    });
    const check=await page.evaluate(()=>{
      const q=x=>document.querySelector(x), rect=e=>e.getBoundingClientRect();
      const cards=[...document.querySelectorAll('.hl-product')];
      const overflow=['.hl','.hl-content','.hl-products','.hl-pager','.hl-product','.hl-product-label',
        '.hl-product-actions','.hl-product-actions button'].filter(s=>[...document.querySelectorAll(s)].some(
          el=>el.scrollWidth-el.clientWidth>1||el.scrollHeight-el.clientHeight>1));
      if(rect(q('.hl-pager')).bottom>innerHeight||rect(q('.hl')).height>innerHeight+1)overflow.push('viewport');
      if(cards.some(c=>rect(c).bottom>innerHeight+1||rect(c).right>innerWidth+1))overflow.push('card');
      return {overflow,names:cards.map(c=>c.querySelector('h3').textContent),
        boxes:cards.map(c=>{const b=rect(c.querySelector('.hl-product-photo'));return [b.width,b.height];}),
        complete:cards.every(c=>c.querySelector('img')?.naturalWidth===176 && c.querySelector('img').height>20),
        size:[innerWidth,innerHeight],errors:window.__errors};
    });
    if(check.overflow.length)overflow.push([check.size,check.overflow]);
    assert.deepEqual(check.errors,[]);
    assert(check.names.length>0);
    if(iconSize)for(const box of check.boxes)assert.deepEqual(box,[iconSize,iconSize]);
    assert(check.complete,JSON.stringify(check));
    return check.names;
  };
  await photos.first().waitFor();
  assert.equal((await validate(72)).length,24);
  assert.equal(await page.locator('.hl').evaluate(el=>el.offsetHeight),800);
  await page.setViewportSize({width:1280,height:860});
  const names=await validate(72);
  assert.equal(names.length,24);
  assert.deepEqual(names,pantry.map(f=>f.name));
  assert.equal(await pos.isVisible(),false);
  await shot('shop-food');
  await photos.first().click();
  await page.locator('.shop-view-stage canvas').waitFor();
  assert(await page.locator('.shop-view-stage').evaluate(el=>el.clientHeight>=310));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog').count(),0);
  await button('购买零食');await button('Body 点数');await validate(72);await shot('shop-snacks');
  assert.equal(await pos.locator('option').count(),2);
  const seen=[];
  for(let i=0;i<2;i++){
    await pos.selectOption(String(i));
    seen.push(...await validate());
  }
  assert.equal(new Set(seen).size,35);
  assert.deepEqual(seen,await page.evaluate(()=>storeFixture.catalog.map(s=>s.name)));
  await page.locator('.hl-product-actions button').first().click();
  await validate();
  assert.equal(await pos.inputValue(),'1');
  assert.equal(await page.evaluate(()=>commands.at(-1).pay),'points');
  await button('背包与礼物');await validate();await shot('shop-bag');

  // Fill two pages so the pager stays visible after the final gift is eaten.
  await page.evaluate(()=>{storeFixture.snacks=storeFixture.catalog.map(s=>({...s,uid:s.sku,left:s.count}));});
  await button('刷新');
  const shelf=(await validate()).length;
  await page.evaluate(limit=>{
    const {snacks,body}=storeFixture;
    storeFixture.snacks=Array.from({length:2*limit+1-body.gifts.length},(_,i)=>({...snacks[i%snacks.length],uid:String(i)}));
  },shelf);
  await button('刷新');
  await button('下一页');
  await button('下一页');assert.deepEqual(await validate(),['手工海盐焦糖布丁']);
  await button('享用礼物');await validate();assert.equal(await pos.inputValue(),'1');
  assert.equal(await pos.locator('option').count(),2);
  await button('购买零食');assert.equal(await pos.inputValue(),'1');
  await button('采购食材');

  // Desktop fits the full pantry. Test paging and quantity drafts on a phone.
  await page.setViewportSize({width:390,height:844});
  const first=await validate(56);
  assert(first.length>=12 && first.length<24);
  await shot('shop-390');
  await button('下一页');
  const second=await validate(56);
  assert.deepEqual([...first,...second],names);
  await page.locator('.hl-product input').first().fill('3');
  await button('上一页');await button('下一页');
  assert.equal(await page.locator('.hl-product input').first().inputValue(),'3');
  await page.locator('.hl-product-actions button').first().click();
  await validate();
  assert.equal(await pos.inputValue(),'1');
  assert.deepEqual(await page.evaluate(()=>commands.at(-1)),{op:'buyFood',foodId:pantry[first.length].id,qty:3});
  await button('购买零食');await validate();
  await button('采购食材');assert.equal(await pos.inputValue(),'1');
  await button('上一页');
  for(const [width,height] of [[390,844],[320,568],[360,640],[768,1024],[1366,768],[1024,600],[844,390],[667,375],[568,320]]){
    await page.setViewportSize({width,height});
    const actual=await validate();
    if(height===375)await shot('shop-'+width);
    await button('购买零食');await validate();
    await button('采购食材');
    console.log(width,height,actual.length);
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(overflow,[]);
  console.log('Shop pagination, previews, checkout, last-page removal and layout passed.');
}finally{await browser.close();}
