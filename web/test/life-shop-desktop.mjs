// Run the complete built page in the installed desktop browser, including Edge
// versions without dvh, :has or the checkVisibility API used by role selectors.
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {pantry} from '../../integration/life-library.mjs';
const build=process.env.CABIN_BUILD_DIR||join(import.meta.dirname,'../dist');
const rules=(await import(pathToFileURL(join(build,'inventory-rules.mjs')))).default;
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined,
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  for(const name of ['home','cabin']){
    const page=await browser.newPage({viewport:{width:1684,height:898},deviceScaleFactor:1.15});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,160));});
    const html=readFileSync(join(build,name+'.html'),'utf8')
      .replace('<head>','<head><meta name="cabin-progress" content="1"><meta name="cabin-save-generation" content="0">');
    await page.route('**/*',route=>{
      const req=route.request(),p=new URL(req.url()).pathname;
      if(p==='/')return route.fulfill({contentType:'text/html',body:html});
      if(p==='/api/cabin/inventory')return route.fulfill({json:{ok:true,...rules.freshState()}});
      if(p==='/api/cabin/progress'){
        const changes=req.method()==='PUT'?req.postDataJSON().changes:[];
        return route.fulfill({json:{ok:true,records:{},revisions:Object.fromEntries(changes.map(c=>[c.key,c.base+1]))}});
      }
      return route.fulfill({status:503,json:{ok:false}});
    });
    await page.goto('http://127.0.0.1/?auto=0&time=night&wx=clear');
    await page.waitForFunction(()=>window.__READY&&V3.hud.mounted,null,{timeout:90000});
    await page.evaluate(foods=>{
      const state={foods:foods.map(f=>({...f,qty:f.initial})),catalog:V3.snackCatalog.list,coins:43,
        body:{balance:1000},online:{body:true,assistant:true},settings:{autoBuy:6,minCoins:10,shop:true,meals:true,rate:25,items:true}};
      V3.openLifePanel({refresh:async()=>state},'shop');
    },pantry);
    await page.waitForFunction(()=>document.querySelector('.hl-product-photo'));
    await page.evaluate(async()=>Promise.all(Array.from(document.querySelectorAll('.hl-product-photo img'),img=>img.decode())));
    const report=await page.evaluate(()=>({
      dvh:CSS.supports('height','100dvh'),height:document.querySelector('.hl').offsetHeight,
      foods:document.querySelectorAll('.hl-product').length,pages:document.querySelector('.hl-pager select').length,
      bottom:document.querySelector('.hl-products').getBoundingClientRect().bottom,viewport:innerHeight
    }));
    console.log(name,browser.version(),report);
    assert.equal(report.height,800);assert.equal(report.foods,24);assert.equal(report.pages,1);
    assert(report.bottom<=report.viewport);
    if(process.env.LIFE_SHOTS)await page.screenshot({path:join(process.env.LIFE_SHOTS,name+'-edge.png')});
    const click=async selector=>{
      const [x,y]=await page.evaluate(s=>{
        const el=document.querySelector(s),b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
        if(!el.contains(document.elementFromPoint(x,y)))throw Error('Control obscured: '+s);
        return [x,y];
      },selector);
      await page.mouse.click(x,y);
    };
    await click('.hl-product-photo');
    await page.waitForFunction(()=>document.querySelector('.shop-view-stage canvas')?.clientHeight>=325);
    await page.keyboard.press('Escape');
    await click('.hl-shelves button:nth-child(2)');
    const goods=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.hl-product h3'),h=>h.textContent));
    const first=await goods();
    await click('.hl-pager button:nth-of-type(2)');
    const all=new Set([...first,...await goods()]);
    assert.equal(all.size,35);
    console.log('3D preview and 2 pages of snacks OK',all.size);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
