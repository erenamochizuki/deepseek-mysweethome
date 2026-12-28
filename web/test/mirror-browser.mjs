import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import {launchBrowser, WEB_DIR} from '../tools/mc-lib.mjs';

const dist = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR,'dist');
const home = fs.readFileSync(path.join(dist,'home.html'),'utf8');
assert.ok(home.includes('whale_mirror_view') && home.includes('hud-mirror'));
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(!['/','/cabin.html'].includes(p)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
  res.end(p==='/'?home:fs.readFileSync(path.join(dist,'cabin.html')));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser = await launchBrowser({width:1280,height:820});
const errors = [];
try {
  for (const entry of ['/','/cabin.html']) {
    const page=await browser.newPage();
    page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(base+entry+'?wx=clear&live=0&time=noon',{waitUntil:'load',timeout:120000});
    await page.waitForFunction(()=>window.__READY && V3.actor,{timeout:90000});
    if(entry==='/')assert.equal(await page.title(),'小鲸鱼之家');
    assert.equal(await page.evaluate(()=>V3.models.current().states.floor.value),'all');
    await page.waitForSelector('.hud-mirror',{visible:true,timeout:5000});
    if(entry==='/'){
      await page.click('.hud-floor[data-v=ground]');
      await page.waitForFunction(()=>Math.abs(V3.R.ctl.dist - V3.R.ctl.g.dist)<.01);
      const pixels=await page.evaluate(async()=>{
        // The real box is off to one side. Only its reflection can reach this point on the glass.
        const {R}=V3, saved=R.getView(), pane=V3.mirror.object.getObjectByName('mirror:surface');
        const local=(x,y,z)=>pane.localToWorld(new THREE.Vector3(x,y,z));
        const marker=new THREE.Mesh(new THREE.BoxGeometry(.20,.20,.10),new THREE.MeshBasicMaterial({color:0xff00ff}));
        const cv=document.createElement('canvas');cv.width=cv.height=1;
        const ctx=cv.getContext('2d',{willReadFrequently:true});
        const sample=async(eye,x,z)=>{
          marker.position.copy(local(x,0,z));
          R.setView({pos:local(eye,.12,4.2).toArray(),target:local(.18,0,0).toArray()});
          await new Promise(r=>setTimeout(r,110));
          R.render();
          ctx.drawImage(R.canvas,Math.floor(R.canvas.width/2),Math.floor(R.canvas.height/2),1,1,0,0,1,1);
          const [r,g,b]=ctx.getImageData(0,0,1,1).data;
          return [r,g,b];
        };
        R.scene.add(marker);
        try {
          return [await sample(-1,.49,1.1),await sample(-1,.95,1.1),await sample(-1,.49,1.1),await sample(-2.2,.49,1.1),await sample(-2.2,.80,1.1)];
        } finally {
          marker.removeFromParent();marker.geometry.dispose();marker.material.dispose();R.setView(saved);
        }
      });
      assert.deepEqual(pixels.map(([r,g,b])=>r>180&&g<90&&b>180),[true,false,true,false,true],
        'the idle mirror follows a moving object and the eye at the expected off-centre position '+JSON.stringify(pixels));
      await page.waitForFunction(()=>V3.houseBlocks.live().shown==='ground|se');
      const pt=await page.evaluate(()=>{
        const m=V3.mirror.object.getObjectByName('mirror:surface');
        const p=m.getWorldPosition(new THREE.Vector3()).project(V3.R.camera), r=V3.R.canvas.getBoundingClientRect();
        const hit={clientX:r.left+(p.x+1)*r.width/2,clientY:r.top+(1-p.y)*r.height/2};
        return {...hit,what:V3.cabinTargets.pick(hit)?.what,hasMap:!!m.material.map};
      });
      assert.equal(pt.what,'mirror');assert.equal(pt.hasMap,true);
      await page.mouse.move(pt.clientX,pt.clientY);
      await page.waitForFunction(()=>document.querySelector('.interaction-hover[data-target="mirror"]:not([hidden])')
        && V3.hoverOutline.stats.passes===3 && V3.hoverOutline.stats.meshes>1);
      assert.equal(await page.$eval('.interaction-hover-tip',e=>e.textContent),'落地镜 · 点击试穿和自拍');
      assert.equal(await page.evaluate(()=>getComputedStyle(V3.R.canvas).cursor),'pointer');
      await page.mouse.move(5,250);
      await page.waitForFunction(()=>document.querySelector('.interaction-hover').hidden && V3.hoverOutline.stats.passes===0);
      await page.mouse.click(pt.clientX,pt.clientY);
    }else await page.click('.hud-mirror');
    await page.waitForSelector('.mirror-card',{visible:true,timeout:5000});
    assert.equal(await page.evaluate(()=>V3.models.current().states.floor.value),'ground');
    await page.waitForFunction(()=>V3.actor.behavior?.kind==='mirror' && V3.actor.behavior.phase==='action'
      && V3.mirror.object.getObjectByName('mirror:surface').material.map && document.querySelectorAll('.mirror-outfit img[src]').length>=2,{timeout:42000});
    assert.ok(await page.evaluate(()=>{
      const left=document.querySelector('.mirror-card').getBoundingClientRect().left;
      const pane=V3.mirror.object.getObjectByName('mirror:surface');
      const inside=v=>{v.project(V3.R.camera);return v.x>-1 && (v.x+1)*innerWidth/2<left && Math.abs(v.y)<1;};
      return inside(new THREE.Vector3(...V3.actor.pos)) && inside(V3.actor.head())
        && [-1,1].every(s=>inside(pane.localToWorld(new THREE.Vector3(.41*s,.88*s,0))));
    }),'the desktop wardrobe leaves the mirror and actor in frame');
    await page.waitForSelector('.mirror-preview.scene-photo');
    const before=await page.evaluate(()=>({id:V3.actor.bodyId,src:document.querySelector('.mirror-preview').src,photos:V3.album.photos().length}));
    const next=await page.$eval('.mirror-outfit:not(.on)',e=>e.dataset.outfit);
    assert.ok(next && next!==before.id);
    await page.click('.mirror-outfit:not(.on)');
    await page.waitForFunction(()=>document.querySelector('.mirror-info').textContent.includes('试穿预览'));
    assert.equal(await page.evaluate(()=>V3.ysmUI.choice()),before.id);
    assert.notEqual(await page.$eval('.mirror-preview',e=>e.src),before.src);
    await page.click('.mirror-btn.primary');
    await page.waitForFunction(()=>document.querySelector('.mirror-info').textContent.includes('自拍已保存到阁楼相册'),{timeout:12000});
    assert.equal(await page.evaluate(()=>V3.actor.bodyId),next);
    assert.equal(await page.evaluate(()=>V3.album.photos().length),before.photos+1);
    assert.equal(await page.$eval('.mirror-preview.scene-photo',e=>e.naturalWidth),1200);
    const stats=await page.evaluate(async()=>{
      const {R}=V3, r=R.renderer, post=R.post, house=V3.houseBlocks.live();
      const state=()=>JSON.stringify([R.ctl.g, R.camera.layers.mask, r.getPixelRatio(), r.domElement.width, r.domElement.height,
        r.getViewport(new THREE.Vector4()),r.shadowMap.autoUpdate,house.shown,[...house.cache.values()].filter(v=>v.g?.visible).map(v=>v.g.id)]);
      const before=state();
      let real=false, capture;
      R.post=function(renderer,scene,cam,dt){
        if(cam!==R.camera)real=renderer===r && scene===R.scene && cam.isPerspectiveCamera && cam.aspect===1
          && cam.layers.test(V3.actor.root.layers) && !cam.layers.test(V3.mirror.object.layers)
          && house.cache.get('all|')?.g?.visible;
        return post(renderer,scene,cam,dt);
      };
      try {capture=await V3.cabinTools.call('whale_mirror_view',{});}
      finally {R.post=post;}
      const restored=state()===before;
      const sheet=await V3.cabinTools.call('whale_mirror_view',{preview:true});
      const img=new Image();img.src=capture.image;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=96;canvas.height=144;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,96,144);
      const px=ctx.getImageData(0,0,96,144).data;
      let colored=0;
      for(let i=0;i<px.length;i+=4)if(Math.max(px[i],px[i+1],px[i+2])-Math.min(px[i],px[i+1],px[i+2])>32 && px[i+2]>60)colored++;
      const edges=new Set();
      for(let y=0;y<144;y+=3)for(const x of [1,5,90,94])edges.add(px[(y*96+x)*4]>>3);
      return {real,restored,detail:edges.size, aspect:[img.naturalWidth,img.naturalHeight],
        sized:capture.image.length<2*1024*1024 && capture.image.startsWith('data:image/jpeg;base64,'),colored,
        sheet:sheet.image?.startsWith('data:image/jpeg;base64,'),first:sheet.result.outfits[0].id,
        samples:['去照镜子，拍张自拍给我看看','你自己挑套衣服，拍张自拍给我','换上冬装，拍张自拍给我','不要自拍','自拍怎么触发','昨天的自拍'].map(V3.mirror.invitation)};
    });
    assert.ok(stats.sized && stats.colored>300,'the selfie shows textured clothing, not a silhouette '+JSON.stringify(stats));
    assert.ok(stats.real && stats.restored && stats.detail>8, 'live room, detailed background, renderer restored '+JSON.stringify(stats));
    assert.deepEqual(stats.aspect,[1200,1200]);
    assert.ok(stats.sheet && stats.first===next);
    assert.deepEqual(stats.samples.map(t=>!!t),[true,true,true,false,false,false]);
    assert.ok(stats.samples[1].auto);assert.equal(stats.samples[2].outfit,'冬装');
    const view=()=>page.evaluate(()=>JSON.stringify(V3.R.ctl.g));
    const framed=await view();
    await page.mouse.move(240,360);await page.mouse.down();await page.mouse.move(256,362,{steps:5});await page.mouse.up();
    assert.ok(await page.$('.mirror-card'));
    const turned=await view();assert.notEqual(turned,framed);
    await page.mouse.wheel({deltaY:70});
    await page.waitForFunction(old=>JSON.stringify(V3.R.ctl.g)!==old,{},turned);
    const userView=await view();
    await page.mouse.click(128,340);
    await page.waitForSelector('.mirror-card',{hidden:true});
    await page.evaluate(()=>V3.nextFrames(5));
    assert.equal(await view(),userView);
    assert.equal(await page.evaluate(()=>V3.actor.behavior?.phase),'action');
    await page.click('.hud-mirror');
    await page.waitForSelector('.mirror-card');
    if(entry==='/')await page.click('[aria-label="关闭落地镜"]');
    else await page.keyboard.press('Escape');
    await page.waitForSelector('.mirror-card',{hidden:true});
    assert.equal(await view(),userView);
    await page.click('.hud-floor[data-v=loft]');
    await page.waitForFunction(()=>!V3.mirror.object.visible);
    assert.equal(await page.evaluate(()=>V3.cabinTargets.actionable({what:'mirror',obj:V3.mirror.object})),false);
    await page.reload({waitUntil:'load'});
    await page.waitForFunction(()=>window.__READY,{timeout:90000});
    assert.equal(await page.evaluate(()=>V3.actor.bodyId),next);
    assert.ok(await page.evaluate(()=>V3.album.photos().some(p=>p.name==='镜前自拍')));
    console.log(entry,'passed mirror interaction, framing, approach, preview, outfit, full-colour selfie, album reload and wardrobe.');
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();server.close();}
