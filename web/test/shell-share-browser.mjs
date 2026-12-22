import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { launchBrowser, serveFiles, WEB_DIR } from '../tools/mc-lib.mjs';

const dir = path.join(WEB_DIR,'shots','shell-share');
const server = await serveFiles({ '/cabin.html':path.join(WEB_DIR,'dist','cabin.html') });
let browser;
try {
  await fs.mkdir(dir,{recursive:true});
  browser = await launchBrowser({width:1280,height:760,gpu:'swiftshader'});
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message);});
  const wait=fn=>page.waitForFunction(fn,{timeout:45000});
  await page.goto(server.url+'/cabin.html?auto=0&time=noon&wx=clear');
  await wait(()=>window.__READY && V3.cabinInventory.canSill() && V3.shellDecor.shellSill());
  const picture = async (name,url) => {
    assert.match(url,/^data:image\/jpeg;base64,/);
    assert.ok(url.length<=2*1024*1024);
    await fs.writeFile(path.join(dir,name+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
  };
  const photos=await page.evaluate(async()=>{
    if (V3.cabinInventory.remote) throw Error('Use an isolated save');
    window.sent=[];
    window.__cabinBridge={api:{shareShellPhoto:async(image,surface,by='player',comparison)=>{
      sent.push({image,surface,by,comparison}); return {ok:true,reply:'我看到啦！',qqSent:true};
    }}};
    await V3.game.setFound(25);
    const all=Object.keys(V3.game.inventory().found).filter(k=>V3.inventoryRules.decoratable(V3.game.kind(k)));
    const ops=all.slice(0,10).map((kind,i)=>({op:'place',kind,x:(i%5-2)*18,z:i<5?-8:8,ry:i*35,flip:i===2}));
    const res=await V3.cabinTools.call('window_sill',{action:'apply',ops,share:false});
    if(!res.ok||!res.image)throw Error(res.text+JSON.stringify(window.__errors));
    const items=V3.sandTray.items('sill');
    const close=V3.sandTray.snapshot({surface:'sill',items:items.map((t,i)=>({...t,x:(i%5-2)*7,z:i<5?-3:3})),labeled:true});
    const many=all.flatMap(k=>V3.game.inventory().found[k].items.map(item=>item.uid)).slice(0,32).map((uid,i)=>({uid,x:(i%8-3.5)*10,z:(Math.floor(i/8)-1.5)*14,ry:i}));
    const dense=V3.sandTray.snapshot({surface:'tray',items:many,labeled:true});
    V3.sandTray.open('sill');
    return {sill:res.image, close, dense};
  });
  for(const [name,url] of Object.entries(photos))await picture(name,url);
  await page.screenshot({path:path.join(dir,'editor.png')});
  assert.ok(await page.$eval('.tray-cv',c=>c.clientHeight>120));
  await page.click('.tray-share');
  await wait(()=>sent.length===1);
  assert.deepEqual(await page.evaluate(()=>[sent[0].surface,sent[0].by,document.querySelector('.tray-reply').textContent]),['sill','player','我看到啦！']);
  await page.click('.tray-pick');
  assert.equal(await page.evaluate(()=>V3.sandTray.items('sill').length),10);
  await page.evaluate(()=>{V3.sandTray.close();V3.sandTray.open('tray');});
  await page.click('.tray-pick');
  await wait(()=>document.querySelector('.tray-sel-name'));
  await wait(()=>V3.sandTray.items().length===1);
  const before=await page.evaluate(()=>V3.sandTray.items()[0]);
  const box=await (await page.$('.tray-cv')).boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.64,box.y+box.height*.59,{steps:4});
  await page.mouse.up();
  await wait(()=>V3.sandTray.items()[0].x>6);
  await page.click('.tray-sel button:nth-of-type(2)');
  await page.click('.tray-sel button:nth-of-type(3)');
  await page.click('.tray-share');
  await wait(()=>sent.length===2);
  const active=await page.evaluate(()=>V3.sandTray.items()[0]);
  assert.equal(active.flip,true);
  assert.ok(Math.abs(active.ry-before.ry+Math.PI/12)<.001);
  assert.ok(active.x>6 && active.z>2);
  await picture('tray',await page.evaluate(()=>sent[1].image));
  await page.evaluate(async()=>{
    V3.sandTray.close();
    const move = (x) => V3.cabinTools.call('sand_tray',{action:'apply',image:false,ops:[{op:'move',uid:V3.sandTray.items()[0].uid,x}]});
    if(!(await move(-10)).ok || !(await move(14)).ok)throw Error('move failed');
  });
  await wait(()=>sent.length>=3);
  assert.deepEqual(await page.evaluate(()=>sent.map(s=>[s.surface,s.by])),[['sill','player'],['tray','player'],['tray','girl']]);
  assert.equal(await page.evaluate(()=>V3.sandTray.items()[0].x),14);
  const changes = await page.evaluate(()=>sent[2].comparison);
  assert.equal(changes.added.length,0);
  assert.equal(changes.adjusted.length,1);
  assert.equal(changes.adjusted[0][1][0],active.x);
  assert.equal(changes.adjusted[0][2][0],14);
  await page.reload();
  await wait(()=>window.__READY && V3.cabinInventory.canSill());
  assert.deepEqual(await page.evaluate(()=>[V3.sandTray.items('sill').length,V3.sandTray.items()[0].x]),[10,14]);
  const returns=await page.evaluate(async()=>{
    const t=V3.sandTray.items('sill')[3];
    const {kind}=V3.sandTray.owners().get(t.uid);
    const ui=V3.shellControls.detail(kind,t.uid);
    const button=[...ui.querySelectorAll('button')].find(b=>b.textContent==='从阁楼窗台收回');
    button.click();
    const until=performance.now()+10000;
    while(!V3.cabinInventory.available(kind).some(it=>it.uid===t.uid)){
      if(performance.now()>until)throw Error('return did not free the selected uid');
      await new Promise(r=>setTimeout(r,100));
    }
    const count=V3.sandTray.items('sill').length;
    const r=await V3.shellControls.place(kind,'loft-window','player',t.uid);
    return [count,r.ok,V3.sandTray.items('sill').length];
  });
  assert.deepEqual(returns,[9,true,10]);
  assert.deepEqual(errors,[]);
  console.log('PASS labeled shell photos, manual share, autonomous share, save and reload');
} finally {await browser?.close();server.close();}
