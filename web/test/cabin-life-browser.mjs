import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = path.dirname(fileURLToPath(import.meta.url));
const file = name => readFileSync(path.join(dir, name),'utf8');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH || undefined,
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const sticker = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const now=Date.now(), calls=[],errors=[];
const view={ok:true,generation:'0',online:{body:true,assistant:true},body:{vitals:{energy:76,fatigue:18,hunger:33,comfort:85},balance:500,
  gifts:[{name:'草莓蛋糕',edible:true,id:'one'}]},
  settings:{auto:true,offline:true,events:true,reading:true,drawing:true,meals:true,items:true,shop:true,diary:true,autoBuy:6,minCoins:10,speed:300,rate:25,sleepStart:1410,sleepEnd:480},
  preferences:['番茄炒蛋饭','贝壳里的旧车站'],coins:85, usage:{draw:1,review:0},
  timeline:[{kind:'read',title:'读了《等潮水回信》',source:'offline',note:'第一章 退潮时的邮筒 · 第 1–227 字',id:'r',at:now},
    {kind:'meal',title:'吃了番茄炒蛋饭',source:'cabin',id:'m',at:now-300000},
    {kind:'art',title:'画了《海边的风车》',artId:'a',id:'a',at:now-900000}],
  foodBudget:6,recipes:[{name:'番茄炒蛋饭',id:'t',editable:true,canCook:true,ingredients:'鸡蛋一个',needs:[{id:'egg',qty:1}]},
    {name:'青菜汤面',id:'house-soup',canCook:false,needs:[{id:'noodle',qty:1}],missing:['面条'],cost:1}],
  foods:[{id:'egg',name:'鸡蛋',qty:3,unit:'个',price:1}],catalog:[{sku:'cake',name:'蛋糕',count:4,unit:'块',price:8}],
  snacks:[{name:'曲奇',sku:'cookie',left:4,count:8,uid:'c'}],
  books:[{title:'潮水',id:'b',offset:20,length:180,chapter:'第一章',chapters:2}],
  art:[{title:'海边的风车',id:'a',at:now}],privateDiary:[{day:'2026-12-19',text:'今天的海风带着盐的味道。'}]};
let leader=true,task;
try {
  const page=await browser.newPage({viewport:{width:1280,height:860}});
  page.setDefaultTimeout(4800);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>void d.accept());
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    let data={ok:true};
    if(url.pathname==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body style="background:#a0d0d9"></body></html>'});
    if(url.pathname==='/api/cabin/life') {
      if (req.method()==='GET')data=url.searchParams.has('before') ? {...view,timeline:[
        {at:Number(url.searchParams.get('before'))-1,id:'old',kind:'read',title:'昨日旧书',source:'offline'}]} : view;
      else {
        const body=req.postDataJSON();calls.push(body);
        assert.equal(req.headers()['x-cabin-life'],'1');
        assert.equal(body.generation,'0');
        if (body.op==='heartbeat')data={ok:true,leader,task:task?{...task,client:body.client}:null};
        if (body.op==='settings')Object.assign(view.settings,body.patch);
      }
    } else if(url.pathname.endsWith('/book'))data={ok:true,chapter:'第一章',text:'<img onerror="window.injected=true">这是一页书。',offset:20,next:180,length:180};
    else if(url.pathname.endsWith('/art'))return route.fulfill({contentType:'image/png',body:Buffer.from(sticker,'base64')});
    else return route.fulfill({status:503,json:{ok:false}});
    return route.fulfill({json:data});
  });
  await page.goto('http://127.0.0.1/');
  const setup = 'window.__V3_PAGE="home";';
  const stubs = 'window.__READY=true; V3.cabinProgress={generation:"0"}; V3.game={live:true,auto:true}; V3.actor={state:"idle",startBehavior(kind){this.behavior={kind}; V3.emit("actor:behavior",{kind,phase:"started"});return true;}};';
  for(const name of ['../src/67-hud.css','../src/87-cabin-life.css','../../integration/web/cabin-bridge.css'])
    await page.addStyleTag({content:file(name)});
  for(const content of [setup,file('../vendor/three.min.js'),file('../src/00-core.js'),stubs,file('../src/67-hud.js'),file('../src/87-cabin-life-ui.js'),
      file('../src/87-cabin-life.js'),file('../../integration/web/cabin-bridge.js')])await page.addScriptTag({content});
  await page.evaluate(()=>V3.emit('ready'));
  const button = name => page.getByRole('button',{name,exact:true}).first().click();
  const seen = s => page.getByText(s,{exact:false}).first().waitFor({state:'visible'});
  const op=async operation=>{
    await page.waitForFunction(()=>!document.querySelector('.hl[aria-busy]'));
    assert(calls.some(c=>c.op===operation),'missing '+operation);
  };
  const screenshot = name => process.env.LIFE_SHOTS ? page.screenshot({path:path.join(process.env.LIFE_SHOTS,name+'.png')}) : Promise.resolve();
  await button('海音的生活');
  await seen('生活足迹');await page.waitForTimeout(350);
  await screenshot('journal');
  await button('离开期间');
  assert.equal(await page.getByText('吃了番茄炒蛋饭').count(),0);
  view.timeline.push(...Array.from({length:77},(_,i)=>({kind:'read',title:'午后',at:now-1000000-i,id:'fill'+i})));
  view.privateDiary.push(...Array.from({length:12},(_,i)=>({day:'2026-11-'+String(i+1).padStart(2,'0'),text:'旧日记第'+(i+1)+'页'})));
  await button('刷新');await button('加载更早的记录');await seen('昨日旧书');
  view.timeline.length=3;
  await button('撤销');await op('undo');
  await button('厨房');await button('编辑用量');await button('保存用量');await op('recipe');await button('点这道菜');await op('meal');
  await seen('默认吃白米饭');await seen('补齐需 1 贝币');await button('补齐并点菜');await op('meal');
  assert.equal(calls.filter(c=>c.op==='meal').at(-1).recipeId,'house-soup');
  await button('商店');await button('购买 · 1 贝币');await op('buyFood');
  await button('购买零食');await button('Body 点数');await button('购买 · 200 点');await op('buySnack');
  await button('背包与礼物');await button('喂一份');await op('consume');await button('享用礼物');await op('gift');
  await button('书架');await button('翻阅');await seen('这是一页书');
  assert.equal(await page.locator('.hl-reader img').count(),0);
  await button('‹ 书架');await button('继续读');await op('read');
  await page.setInputFiles('.hl input[type=file]',{name:'书名.txt',mimeType:'text/plain',buffer:Buffer.from('第一章 开端')});
  await seen('新书已经放上书架');await op('import');
  await button('画册');await button('请海音创作');await op('draw');
  await page.locator('.hl-work').first().click();await seen('在阁楼欣赏');
  await button('日记');await seen('海风');
  await button('查看更早的日记');await seen('旧日记第1页');
  await button('设置');await page.getByLabel('QQ 私聊生活指令').uncheck();await button('保存设置');await op('settings');
  assert.equal(view.settings.events,false);
  await page.setViewportSize({width:375,height:780});await button('今天');await screenshot('journal-mobile');
  assert(await page.evaluate(()=>document.querySelector('.hl').scrollWidth<=innerWidth));
  await button('合上生活手账');
  leader=false;
  task={kind:'draw',id:'one',seconds:30};
  await page.evaluate(()=>V3.cabinLife.heartbeat());
  assert.equal(await page.evaluate(()=>V3.actor.behavior),undefined);
  leader=true;
  await page.evaluate(async()=>{
    await V3.cabinLife.heartbeat();
    V3.emit('actor:behavior',{kind:'draw',phase:'action'});
    V3.emit('actor:behavior',{kind:'draw',phase:'completed'});
    V3.emit('actor:behavior',{kind:'draw',phase:'completed'});
    V3.emit('actor:behavior',{kind:'draw',phase:'started'});
    V3.emit('actor:behavior',{kind:'draw',phase:'completed'});
    V3.emit('actor:behavior',{kind:'draw',phase:'started',leisure:true});
    V3.emit('actor:behavior',{kind:'draw',phase:'action',leisure:true});
    V3.emit('actor:behavior',{kind:'draw',phase:'completed',leisure:true,durationMs:20000});
  });
  await page.waitForTimeout(400);
  assert.deepEqual(calls.filter(c=>c.op==='phase').map(c=>c.phase),['action','completed']);
  assert.deepEqual(calls.filter(c=>c.op==='activity').map(c=>c.kind),['sketch']);
  task={kind:'meal',id:'two',title:'番茄炒蛋饭',seconds:20};
  const selected=await page.evaluate(async()=>{
    V3.actor.behavior=null;
    V3.actor.startBehavior=(kind,options)=>{V3.emit('actor:behavior',{kind,phase:'started'});V3.actor.said=options.text;return true;};
    V3.furniturePlay={mealReady:()=>false};
    await V3.cabinLife.heartbeat();
    const cooking=V3.cabinLife.mealTitle;
    V3.furniturePlay.mealReady=()=>true;
    await V3.cabinLife.heartbeat();
    V3.emit('actor:behavior',{kind:'eat',phase:'action'});
    V3.emit('actor:behavior',{kind:'eat',phase:'completed'});
    return [cooking,V3.actor.said,V3.cabinLife.mealTitle,V3.cabinLife.mealRecipeId];
  });
  assert.deepEqual(selected,['番茄炒蛋饭','今天吃番茄炒蛋饭，开动啦。','','']);
  task={kind:'meal',id:'dumpling-task',title:'水饺',recipeId:'house-dumpling',seconds:20};
  const dumpling=await page.evaluate(async()=>{
    let waits=0;
    V3.actor.behavior=null;
    V3.furniturePlay.mealReady=()=>{waits++;return false;};
    await V3.cabinLife.heartbeat();
    return [V3.cabinLife.mealTitle,V3.cabinLife.mealRecipeId,V3.actor.said,waits];
  });
  assert.deepEqual(dumpling,['水饺','house-dumpling','今天吃水饺，开动啦。',0],'dumplings start without waiting for the rice cooker');
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>window.__errors),[]);
  console.log('生活手账浏览器测试通过，包括七个栏目、订单、文本、手机宽度、活动分派与重复回执。');
  await page.close();
  if(process.env.CABIN_BUILD_DIR){
    const build=process.env.CABIN_BUILD_DIR;
    const rules=(await import(pathToFileURL(path.join(build,'inventory-rules.mjs')))).default;
    for(const name of ['home','cabin']){
      const game=await browser.newPage({viewport:{width:1200,height:750}});
      const markup=readFileSync(path.join(build,name+'.html'),'utf8')
        .replace('<head>','<head><meta name="cabin-progress" content="1"><meta name="cabin-save-generation" content="0">')
        .replace('</body>','<link rel="stylesheet" href="/cabin-bridge.css"><script src="/cabin-bridge.js" defer></script></body>');
      game.on('pageerror',err=>errors.push(err.message));
      await game.route('**/*',route=>{
        const req=route.request(), url=new URL(req.url()), name=url.pathname;
        if(name==='/')return route.fulfill({contentType:'text/html',body:markup});
        if(['/cabin-bridge.js','/cabin-bridge.css'].includes(name))
          return route.fulfill({contentType:name.endsWith('.js')?'application/javascript':'text/css',body:file('../../integration/web'+name)});
        if(name==='/api/cabin/inventory')return route.fulfill({json:{ok:true,...rules.freshState()}});
        if(name==='/api/cabin/progress'){
          const changes=req.method()==='PUT'?req.postDataJSON().changes:[];
          return route.fulfill({json:{ok:true,records:{},revisions:Object.fromEntries(changes.map(c=>[c.key,c.base+1]))}});
        }
        if(name==='/api/cabin/life')return route.fulfill({json:req.method()==='GET'?view:{ok:true,leader:true}});
        return route.fulfill({status:503,json:{ok:false}});
      });
      await game.goto('http://127.0.0.1/?time=noon&wx=clear&auto=0');
      await game.waitForFunction(()=>window.__READY&&V3.cabinLife?.connected());
      await game.getByRole('button',{name:'海音的生活'}).click();
      await game.getByText('生活足迹').waitFor();
      await game.waitForTimeout(500);
      if(process.env.LIFE_SHOTS)await game.screenshot({path:path.join(process.env.LIFE_SHOTS,name+'-life.png')});
      await game.getByRole('button',{name:'商店',exact:true}).click();
      const photo=game.locator('.hl-product-photo').first();
      await photo.waitFor();
      assert.equal(await photo.locator('img').evaluate(async i=>{await i.decode();return i.naturalWidth;}),176);
      await photo.click();
      await game.locator('.shop-view-stage canvas').waitFor();
      await game.keyboard.press('Escape');
      await game.locator('.shop-viewer').waitFor({state:'detached'});
      await game.getByRole('button',{name:'购买零食',exact:true}).click();
      await photo.click();
      await game.locator('.shop-view-stage canvas').waitFor();
      await game.getByRole('button',{name:'关闭商品详情'}).click();
      await game.locator('.hl-product-photo').waitFor();
      assert.equal(await game.locator('.hl-pager').count(),1);
      assert.equal(await game.locator('.hl-pager').isVisible(),false,'单件零食无需分页');
      assert.deepEqual(await game.evaluate(()=>window.__errors),[]);
      assert.deepEqual(errors,[]);
      await game.close();
      console.log('内置场景连通测试通过',name);
    }
  }
} finally {await browser.close();}
