// 80-mirror.js — 一楼落地镜。试穿使用独立模型，拍照只取已到镜前的场景角色。
(function (V3) {
  'use strict';
  if (!['home','cabin'].includes(V3.PAGE)) return;
  const M = V3.mirror = {}, UI = V3.ysmUI, el = V3.util.el;
  const W = 480, H = 720, LAYER = 29, wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // Stand a little to one side, so her back doesn't cover her reflection.
  const spots = [[.36,1.2],[.31,1.08],[.25,1.25],[.14,1.05],[0,.94],[0,1.08],[0,1.25],[-.14,1.05]];
  const fail = (error, text) => ({ok:false, error, text});
  let mirror, target, camera, panel, lastPhoto, pending = false, reflection;
  const inPlace = actor => actor && actor === V3.actor && actor.behavior?.kind === 'mirror' && actor.behavior.phase === 'action';

  // The pane is the near plane of an off-axis camera. Its eye is the viewer
  // reflected across local z=0. Looking out along +Z reverses the horizontal axis.
  function makeReflection(root, width, height) {
    const buffer = new THREE.WebGLRenderTarget(256, 576, {stencilBuffer:false});
    const view = new THREE.PerspectiveCamera();
    const eye = new THREE.Vector3(), previous = new THREE.Vector3(Infinity,0,0);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI);
    const glass = new THREE.MeshBasicMaterial({map:buffer.texture, color:0xe2edf2, fog:false});
    const geometry = new THREE.PlaneGeometry(width,height);
    const uv = geometry.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setX(i,1-uv.getX(i));
    const pane = new THREE.Mesh(geometry,glass);
    pane.name='mirror:surface'; pane.position.set(0,.99,.075);
    pane.userData.noShadow=true; root.add(pane);
    let last = -Infinity;
    pane.onBeforeRender = (renderer,scene,viewer,geo,material) => {
      // Skip mask passes, portrait cameras and the outside/upper storey.
      if(material!==glass || viewer!==V3.R.camera || V3.models.current()?.states.floor.value!=='ground') return;
      pane.worldToLocal(eye.setFromMatrixPosition(viewer.matrixWorld));
      const {x,y,z}=eye;
      if(z<.015)return;
      const now=performance.now();
      if(eye.distanceToSquared(previous)<1e-8 && now-last<65)return;
      previous.copy(eye); last=now;
      view.position.set(x,y,-z).applyMatrix4(pane.matrixWorld);
      pane.getWorldQuaternion(view.quaternion).multiply(turn);
      view.near=z; view.far=z+360;
      view.projectionMatrix.makePerspective(x-width/2,x+width/2,height/2-y,-height/2-y,z,view.far);
      view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
      const rt=renderer.getRenderTarget(), face=renderer.getActiveCubeFace(), mip=renderer.getActiveMipmapLevel();
      const shadows=renderer.shadowMap.autoUpdate, reset=renderer.info.autoReset, update=scene.matrixWorldAutoUpdate;
      try {
        root.visible=false;
        renderer.shadowMap.autoUpdate=false;
        renderer.info.autoReset=false;
        scene.matrixWorldAutoUpdate=false;
        renderer.setRenderTarget(buffer);
        renderer.render(scene,view);
      } finally {
        renderer.setRenderTarget(rt,face,mip);
        scene.matrixWorldAutoUpdate=update;
        renderer.info.autoReset=reset;
        renderer.shadowMap.autoUpdate=shadows;
        root.visible=true;
      }
    };
    return buffer;
  }

  function makeMirror() {
    const hb = V3.houseBlocks, house = V3.layout.house;
    const local = [house.x0 + 1.19, house.floorY, -12.49];
    const [x,y,z] = hb?.place ? hb.placePoint(local, hb.place) : local;
    const front = hb?.place ? hb.placeYaw(Math.PI/2, hb.place) : Math.PI/2;
    const root = new THREE.Group();
    root.name = 'cabin:full-length-mirror';
    root.position.set(x,y,z); root.rotation.y = front; root.userData.clickable = 'mirror';
    M.object = root;
    M.spot = () => mirror ? {center:[x,y,z], yaw:front, spots} : null;
    M.layout = () => {
      const [side,depth]=spots[0], p=root.localToWorld(new THREE.Vector3(side,0,depth));
      return {x,y,z, floor:y, yaw:Math.atan2(x-p.x,z-p.z), faceX:p.x, faceZ:p.z};
    };
    const wood = new THREE.MeshStandardMaterial({color:0x935e3c,roughness:.73});
    const brass = new THREE.MeshStandardMaterial({color:0xffd08a,metalness:.12,roughness:.45});
    const trim = new THREE.MeshStandardMaterial({color:0x367c73,roughness:.68});
    function box(w,h,d,material,x,y,z) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
      m.position.set(x,y,z); root.add(m); return m;
    }
    box(.83,1.78,.085,wood,0,.99,0);
    for (const s of [-1,1]) {
      box(.053,1.78,.062,trim,s*.39, .99,.054);
      box(.024,1.69,.035,brass,s*.35,.99,.07);
      box(.15,.095,.37,wood,s*.326,.05,.026);
      box(.106,.055,.12,brass,s*.326,.119,.03);
      box(.78,.054,.057,brass,0,.99+s*.845,.055);
      box(.118,.07,.07,trim,s*.09,1.91,.015).rotation.z=s*.35;
    }
    box(.086,.086,.082,brass,0,1.89,.045).rotation.z=Math.PI/4;
    reflection=makeReflection(root,.68,1.65);
    for (const [sx,sy,len] of [[-.18,1.48,.33],[-.12,1.51,.18],[.22,.43,.14]]) {
      const glint = box(.014,len,.005,new THREE.MeshBasicMaterial({color:0xe6fff8,transparent:true,opacity:.16,depthWrite:false}),sx,sy,.08);
      glint.rotation.z=-.57; glint.userData.noShadow=true;
    }
    target = new THREE.WebGLRenderTarget(W,H,{stencilBuffer:false});
    target.texture.colorSpace = THREE.SRGBColorSpace;
    camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,40);
    camera.layers.set(LAYER);
    return root;
  }

  // Only wardrobe thumbnails and unconfirmed outfits use the portrait stage.
  const stage = new THREE.Scene();
  const fill = new THREE.HemisphereLight(0xfff8ee,0xd4e2fb,.66), key = new THREE.DirectionalLight(0xfff5e6,.79);
  for (const lamp of [fill,key]) { lamp.layers.set(LAYER); stage.add(lamp); }
  const texReady = inst => {
    const m = inst.mesh.material, tex = (Array.isArray(m) ? m[0] : m).map;
    return !tex || tex.image?.width > 0;
  };
  async function waitTexture(inst) {
    const end=performance.now()+4000;
    while (!texReady(inst)) {
      if(performance.now()>end) throw Error('这套衣服的贴图还没加载好。');
      await wait(35);
    }
  }
  function portrait(root) {
    const renderer = V3.R.renderer, prior = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    const mask = [], origin = root.getWorldPosition(new THREE.Vector3());
    const height=1.26, h=height*1.20;
    const forward = new THREE.Vector3(0,0,1);
    origin.y += height*.505;
    camera.position.copy(origin).addScaledVector(forward,5);
    camera.lookAt(origin);
    camera.top=h/2; camera.bottom=-h/2; camera.left=-h*W/H/2; camera.right=-camera.left;
    camera.updateProjectionMatrix();
    key.position.copy(forward).multiplyScalar(3).add(new THREE.Vector3(-forward.z*1.6,3,forward.x*1.6));
    // This model is only used to preview a garment.
    const visible = root.visible;
    try {
      root.visible=true; root.updateWorldMatrix(true,true);
      root.traverse(o=>{mask.push([o,o.layers.mask]);o.layers.enable(LAYER);});
      stage.children.push(root);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xdcece6,1);
      renderer.render(stage,camera);
      const pixels = new Uint8Array(W*H*4);
      renderer.readRenderTargetPixels(target,0,0,W,H,pixels);
      const cv = document.createElement('canvas'); cv.width=W;cv.height=H;
      const c=cv.getContext('2d'), data=c.createImageData(W,H);
      for(let row=0;row<H;row++) data.data.set(pixels.subarray((H-row-1)*W*4,(H-row)*W*4),row*W*4);
      c.putImageData(data,0,0);
      return cv;
    } finally {
      if(stage.children.at(-1)===root) stage.children.pop();
      root.visible=visible;
      for(const [o,old] of mask) o.layers.mask=old;
      renderer.setRenderTarget(prior);renderer.setClearColor(color,alpha);
    }
  }
  async function selfie(actor,owner) {
    const interior=await V3.houseBlocks.live()?.interiorForPhoto();
    if(!inPlace(actor) || !mirror || (owner && panel!==owner) || V3.backgroundPaused())return null;
    // Shoot towards her from the mirror. Clip the wall immediately behind
    // the glass, leave room for headwear and shoes, and keep the album square.
    const feet=new THREE.Vector3(...actor.pos), h=Math.max(.7,actor.head().y-feet.y-.15);
    const d=h*1.72, yaw=actor.yaw;
    const cam=new THREE.PerspectiveCamera(44,1,d-.85,400);
    cam.position.copy(feet).add(new THREE.Vector3(d*Math.sin(yaw),h*.88,d*Math.cos(yaw)));
    feet.y+=h*.50;
    cam.lookAt(feet);cam.updateMatrixWorld(true);
    return V3.captureScene(cam,mirror,1200,1200,interior);
  }
  V3.scene.part({id:'mirror',label:'落地镜',order:80,
    build(){return mirror=makeMirror();},
    setState(k,v){if(k==='floor')mirror.visible=v!=='loft';},
    dispose(){V3.hud?.closeModal('mirror'); reflection.dispose();target.dispose(); mirror=M.object=target=camera=reflection=null;}
  });

  const normalize = s=>String(s||'').trim().toLowerCase().replace(/[\s()（）·]/g,'');
  function label(name) {
    const title=name.replace(/^可爱小鲸鱼\s*·\s*/,'').replace(/^蓝色大肥鱼[（(](.+?)[)）].*$/,'$1');
    return title==='蓝色大肥鱼'?'日常装':title;
  }
  async function choices() {
    return [...UI.BUILTIN,...await UI.list()].map(({id,name})=>({id,name,label:label(name)}));
  }
  M.outfits=choices;
  function match(rows,name) {
    const exact=rows.find(r=>r.id===name || r.name===name);
    if(exact)return exact;
    const hits=rows.filter(r=>normalize(r.label)===normalize(name));
    return hits.length===1?hits[0]:null;
  }
  const previews = new Map();
  function preview(row) {
    const sig=JSON.stringify([row.id, UI.vars(row.id)]);
    if(previews.has(sig))return previews.get(sig);
    const job=(async()=>{
      const model=await UI.model(row.id);
      const vars=UI.vars(row.id), inst=V3.ysm.build(model,{height:1.26,vars,tune:UI.tuneOf(row.id,model),eyeGlow:vars['@eyeGlow']===true});
      V3.parts.untag(inst.root);
      try {
        await waitTexture(inst);
        inst.update(.016,.016);
        if(!target)throw Error('房间已变动。');
        const cv=portrait(inst.root);
        return cv.toDataURL('image/jpeg',.91);
      } finally {inst.dispose();}
    })();
    if(previews.size>=24)previews.delete(previews.keys().next().value);
    previews.set(sig,job);job.catch(()=>previews.delete(sig));return job;
  }
  async function wardrobe() {
    const rows=await choices(),cur=UI.choice();
    const list=rows.slice().sort((a,b)=>Number(b.id===cur)-Number(a.id===cur)).slice(0,12);
    const cols=Math.min(4,list.length), cv=document.createElement('canvas');
    cv.width=cols*234;cv.height=Math.ceil(list.length/cols)*355;
    const c=cv.getContext('2d'); c.fillStyle='#f6f0df';c.fillRect(0,0,cv.width,cv.height);
    const names=[];
    for(const [i,row] of list.entries()){
      const x=i%cols*234,y=Math.floor(i/cols)*355;
      try {
        const img=new Image();img.src=await preview(row);await img.decode();
        c.drawImage(img,x+13,y+7,208,312);
      } catch {continue;}
      c.fillStyle='#24493f';c.font='bold 18px Microsoft YaHei, sans-serif';c.textAlign='center';
      c.fillText((i+1)+'  '+row.label.slice(0,11)+(row.id===cur?' · 当前':''),x+117,y+343,220);
      names.push({id:row.id,name:row.name,index:i+1});
    }
    if(!names.length || names[0].index!==1)throw Error('这次没能加载穿搭预览。');
    return {ok:true,image:cv.toDataURL('image/jpeg',.89),text:'落地镜前的你和可选穿搭，第一格是现在的样子。按图中序号选择。'+names.map(n=>n.index+' = '+n.name).join('，'),result:{outfits:names,selected:cur}};
  }
  async function visit(owner) {
    const actor=V3.actor;
    if(!actor || !mirror || V3.backgroundPaused())return fail('unavailable','请先把小屋切回前台。');
    // After the wardrobe folds away she can finish walking and linger in view.
    if(actor.behavior?.kind!=='mirror' && !actor.startBehavior('mirror',{run:true,interrupt:true,preempt:!owner || owner.busy,hold:!!owner,while:owner?stayAtMirror:null}))
      return fail('girl_busy','她现在走不开，或镜子前没有落脚的地方。');
    const end=performance.now()+36000;
    while(!inPlace(actor)) {
      if(owner && owner!==panel || actor!==V3.actor || actor.behavior?.kind!=='mirror' || V3.backgroundPaused())
        return fail('interrupted','这次照镜子被打断了。');
      if(performance.now()>end) {
        actor.cancelBehavior('timeout');
        return fail('timeout','她还没走到镜前，等会儿再试试。');
      }
      await wait(80);
    }
    return {ok:true};
  }
  let linger=false, leaveAt=0;
  function stayAtMirror() {
    if(panel)return true;
    if(!linger || V3.models.current()?.states.floor.value!=='ground')return false;
    if(!inPlace(V3.actor))return true;
    if(!leaveAt)leaveAt=performance.now()+12000;
    return performance.now()<leaveAt;
  }
  async function savePhoto(url) {
    const bytes=Uint8Array.from(atob(url.split(',')[1]),ch=>ch.charCodeAt(0));
    const image=new Blob([bytes],{type:'image/jpeg'});
    const {photo}=await V3.album.fromFile(image,'镜前自拍');
    return V3.album.storeDrawing(photo);
  }
  async function perform(args={},owner) {
    if(pending) return fail('girl_busy','正在镜前拍照，请稍等。');
    pending=true;
    try {
      const rows=await choices(), actor=V3.actor;
      const row=match(rows,args.outfit || actor?.bodyId);
      if(!row)return fail('outfit_unavailable','没找到这套衣服，请从衣柜里挑一套。');
      const moved=await visit(owner);
      if(!moved.ok)return moved;
      await preview(row);
      if(!inPlace(actor) || owner && owner!==panel || V3.backgroundPaused())return fail('interrupted','试穿已取消。');
      if(actor.bodyId!==row.id) {
        UI.choose(row.id);
        const end=performance.now()+4000;
        while(actor.bodyId!==row.id && UI.choice()===row.id && performance.now()<end)await wait(40);
        if(actor.bodyId!==row.id)return fail('outfit_failed','没能换上这套衣服。');
      }
      await waitTexture(actor.inst);
      await V3.nextFrames(2);
      if(!inPlace(actor) || actor.bodyId!==row.id || V3.backgroundPaused() || owner && owner!==panel)
        return fail('interrupted','她离开了镜子，这次没有拍照。');
      const image=await selfie(actor,owner);
      if(!image)return fail('capture_failed','这次没有拍到清楚的照片。');
      lastPhoto=image;
      if(panel)panel.download.hidden=false;
      const saved=await savePhoto(image).catch(()=>({ok:false}));
      const note=saved.ok?'自拍已保存到阁楼相册。':saved.why==='album-full'?'相册满了，这张照片没有存入。':'这张照片未能存入相册。';
      return {ok:true,image,text:'这是你在小屋镜子前的全身自拍，穿着「'+row.name+'」。'+note,result:{outfit:row.name,note}};
    } catch(error) {return fail('capture_failed',error.message || '这次拍摄没有完成。');}
    finally {
      pending=false;
      if(owner && panel!==owner && V3.actor?.behavior?.kind==='mirror')V3.actor.cancelBehavior('dismissed');
    }
  }
  M.capture=args=>perform(args);
  async function choose() {
    const sheet=await wardrobe();
    const response=await window.__cabinBridge?.api.chooseMirror?.(sheet.image,sheet.result.outfits.map(r=>r.index));
    const item=sheet.result.outfits.find(row=>row.index===response?.choice);
    if(!item)throw Error('她这次没选好，先保留当前穿搭。');
    return item.id;
  }
  async function finish(args,owner) {
    const result=await perform(args,owner);
    if(!result.ok)throw Error(result.text);
    if(owner) {showSelfie(owner,result.image);owner.info.textContent=result.result.note+(window.__cabinBridge?.api.shareMirror?' 正在分享…':'');sync(owner);}
    if(!window.__cabinBridge?.api.shareMirror)return result.result.note;
    try {
      await window.__cabinBridge.api.shareMirror(result.image);
      return result.result.note+' 她看到了，照片和回复已发到你的 QQ 私聊。';
    } catch(error) {return result.result.note+' '+error.message;}
  }

  // Only direct requests typed in the cabin input initiate a visit. Never act on replies or history.
  M.invitation = text => {
    const t=text.replace(/[\s，,！!。~～？?]/gu,'').replace(/^(?:小鲸鱼|海音)?(?:请你|麻烦你|请|你)?/u,'');
    if(/^(?:打开衣柜|看看衣柜|去?照照?镜子|打开落地镜)[呀吧嘛吗]?$/u.test(t))return {open:true};
    if(/^(?:自己(?:挑|选|换)(?:一套|套|件)(?:衣服|穿搭)|换(?:一套|套|身)衣服)[吧呀嘛]?$/u.test(t))return {auto:true};
    const change=/^(?:换上|穿上|换成)(圣诞装|冬装|日常装|散发|低双马尾)[吧呀嘛]?$/u.exec(t);
    if(change)return {outfit:change[1]};
    const hit=/^(?:去|帮我|给我|来)?(?:照照?镜子|对着镜子|到镜前)?(?:(自己(?:挑|选|换)(?:一套|套|件)(?:衣服|穿搭)?|换(?:一套|套|身)衣服)|(?:换上|穿上|换成)(圣诞装|冬装|日常装|散发|低双马尾))?(?:再|然后)?(?:给我)?(?:拍一?张自拍|来一?张自拍|自拍一?张|自拍)(?:发给我|给我)?(?:看一看|看看|看)?[呀吧嘛吗]?$/u.exec(t);
    return hit ? {auto:!!hit[1],outfit:hit[2]} : null;
  };
  M.invite = async request => {
    if(request.open){open();return '';}
    const outfit=request.auto ? await choose() : request.outfit;
    return finish({outfit});
  };
  function sync(s) {
    for(const button of s.list.children) {
      const selected=button.dataset.outfit===s.selected, wearing=button.dataset.outfit===UI.choice();
      button.classList.toggle('on',selected);
      button.setAttribute('aria-pressed',String(selected));
      button.querySelector('small').textContent=wearing?'已穿着':selected?'试穿中':'';
      button.disabled=s.busy;
    }
    s.shoot.disabled=!!s.busy || !s.ready;
    s.shoot.textContent=s.busy?'请稍等…':s.selected===UI.choice()?'拍一张自拍':'换上并自拍';
    s.pick.disabled=s.importBtn.disabled=!!s.busy;
  }
  function showSelfie(s,url) {
    s.preview.classList.add('scene-photo');
    s.preview.src=url;
  }
  async function select(s,row) {
    s.selected=row.id; s.ready=false;sync(s);
    try {
      const url=await preview(row);
      if(panel!==s || s.selected!==row.id)return;
      s.preview.classList.remove('scene-photo');
      s.preview.src=url;s.title.textContent=row.name;s.ready=true;
      s.info.textContent=s.selected===UI.choice()?'现在穿着这套。':'试穿预览，确认后才换上。';
      sync(s);
      if(row.id===V3.actor?.bodyId && inPlace(V3.actor))void showCurrent(s);
    }catch{if(s.selected===row.id)s.info.textContent='这套衣服暂时无法预览。';}
  }
  async function showCurrent(s) {
    const actor=V3.actor;
    const current=()=>panel===s && !s.busy && s.ready && inPlace(actor) && s.selected===actor.bodyId;
    if(!current())return;
    try {
      await waitTexture(actor.inst);
      if(!current())return;
      const photo=await selfie(actor,s);
      if(photo && current())showSelfie(s,photo);
    } catch(e) {V3.err('镜前预览：'+e.message);}
  }
  async function draw(s) {
    const seq=++s.seq, rows=await choices();
    if(panel!==s || seq!==s.seq)return;
    const selected=match(rows,s.selected) || match(rows,UI.choice()) || rows[0];
    s.list.replaceChildren(...rows.map(row=>el('button',{type:'button',class:'mirror-outfit','data-outfit':row.id,
      title:row.name, onclick:()=>select(s,row)},el('img',{alt:''}),el('span',{},row.label),el('small',{}))));
    await select(s,selected);
    for(const [i,row] of rows.entries()) {
      if(panel!==s || seq!==s.seq)return;
      const img=s.list.children[i].querySelector('img');
      try{img.src=await preview(row);}catch{img.alt='暂不可用';}
    }
  }
  async function action(s,auto) {
    if(s.busy)return;
    s.busy=true;sync(s);
    try {
      if(auto) {
        s.info.textContent='她正在看衣柜里的穿搭…';
        const id=await choose();
        if(panel!==s)return;
        await select(s,match(await choices(),id));
      }
      if(panel!==s)return;
      s.info.textContent='正在准备镜前自拍…';
      s.info.textContent=await finish({outfit:s.selected},s);
    } catch(e){s.info.textContent=e.message;}
    finally{s.busy=false;sync(s);}
  }
  function frameMirror(card) {
    // Keep the eye opposite her standing spot. Pan the composition into the
    // space beside the wardrobe without changing the reflection angle.
    const {camera,ctl}=V3.R;
    const sidePanel=getComputedStyle(card.parentElement).justifyItems==='end';
    const free=sidePanel ? card.offsetLeft/innerWidth : 1;
    const shift=Math.atan((1-free)*camera.aspect*Math.tan(camera.fov*Math.PI/360));
    const depth=sidePanel ? Math.max(6.25,4.56/(free*camera.aspect)) : 6.25;
    const eye=mirror.localToWorld(new THREE.Vector3(-.30*depth,1.92,depth+.075));
    const focus=mirror.localToWorld(new THREE.Vector3(.44,.84,.20));
    const delta=eye.clone().sub(focus), dist=delta.length();
    const az=Math.atan2(delta.x,delta.z)-shift, el=Math.asin(delta.y/dist);
    const target=eye.sub(delta.applyAxisAngle(new THREE.Vector3(0,1,0),-shift));
    ctl.set({target,dist,az,el},true);
  }
  function open() {
    if(panel)return true;
    if(!mirror || !V3.hud?.modal || V3.arrange?.on)return false;
    V3.shore?.close();
    const ctl=V3.R.ctl,before={...ctl.g,target:ctl.g.target.clone()},floor=V3.models.current().states.floor.value,follow=V3.follow?.on();
    if(follow)V3.follow.set(false);
    V3.setState('floor','ground');
    linger=false;leaveAt=0;
    const s=panel={seq:0,selected:UI.choice(),ready:false,busy:false};
    s.info=el('p',{class:'mirror-info','aria-live':'polite'},'正在打开衣柜…');
    s.preview=el('img',{class:'mirror-preview',alt:'小鲸鱼的全身穿搭'});
    s.title=el('b',{class:'mirror-caption'},'镜前试穿');
    s.list=el('div',{class:'mirror-outfits'});
    s.download=el('button',{class:'mirror-import',type:'button',hidden:!lastPhoto,onclick:()=>{
      if(lastPhoto)el('a',{href:lastPhoto,download:'镜前自拍.jpg'}).click();
    }},'保存最近自拍原图');
    s.importBtn=el('button',{class:'mirror-import',type:'button',onclick:()=>UI.pick(false,{use:false})},'＋ 导入穿搭');
    s.shoot=el('button',{class:'mirror-btn primary',type:'button',disabled:true,onclick:()=>action(s,false)},'拍一张自拍');
    s.pick=el('button',{class:'mirror-btn',type:'button',onclick:()=>action(s,true)},'让她挑一套');
    const online=!!window.__cabinBridge?.api.shareMirror;
    const close=el('button',{class:'hud-x',type:'button','aria-label':'关闭落地镜',onclick:()=>V3.hud.closeModal('mirror')},'✕');
    const card=el('div',{class:'hud-card mirror-card',role:'dialog','aria-modal':'true','aria-label':'落地镜'},
      el('div',{class:'hud-card-head'},el('div',{class:'hud-card-title'},'落地镜'),close),
      el('div',{class:'hud-card-body mirror-body'},
        el('div',{class:'mirror-portrait'},s.preview,s.title),
        el('div',{class:'mirror-options'},
          el('div',{class:'mirror-row'},el('b',{},'我的衣柜'),s.download,s.importBtn),s.list,s.info,
          el('div',{class:'mirror-actions'},online?s.pick:null,s.shoot),
          el('small',{class:'mirror-note'},online?'换装或自拍后，原图会发给她和你的 QQ 私聊。':'自拍会保存在阁楼相册。'))));
    const reframe=()=>frameMirror(card);
    V3.hud.modal(card,{name:'mirror',cls:'mirror-dialog',onBackdrop:()=>{
      if(s.busy)return;
      linger=true;
      V3.hud.closeModal('mirror');
    },onClose:()=>{
      window.removeEventListener('resize',reframe);
      panel=null;
      if(linger)return;
      if(V3.actor?.behavior?.kind==='mirror' && !pending)V3.actor.cancelBehavior('dismissed');
      if(mirror && !V3.arrange?.on){V3.setState('floor',floor);ctl.set(before,true);if(follow)V3.follow?.set(true);}
    }});
    reframe();
    window.addEventListener('resize',reframe);
    close.focus({preventScroll:true});
    void draw(s);
    void visit(s).then(async r=>{
      if(panel!==s||s.busy||s.selected!==V3.actor?.bodyId)return;
      if(!r.ok){s.info.textContent='可先预览，拍照时再叫她过来。';return;}
      await showCurrent(s);
    }).catch(()=>{});
    return true;
  }
  M.open=open;
  V3.on('ysm:list',()=>{if(panel)void draw(panel);});
  V3.on('ysm:body',()=>{if(panel)sync(panel);});
  function shortcut() {
    const floors=document.querySelector('.hud-floors');
    if(floors && !floors.querySelector('.hud-mirror'))floors.append(el('button',{type:'button',class:'hud-floor hud-mirror',onclick:open},'落地镜'));
  }
  V3.on('hud:mount',shortcut); V3.on('model',shortcut);
  V3.cabinTools?.register({name:'mirror_wardrobe',description:'列出衣柜中可试穿的造型与当前穿搭。',parameters:{type:'object',properties:{}},
    async run(){const rows=await choices();return {ok:true,text:'可试穿：'+rows.map(r=>r.name+(r.id===UI.choice()?'（当前）':'')).join('、'),result:{outfits:rows,selected:UI.choice()}};}
  });
  V3.cabinTools?.register({name:'whale_mirror_view',description:'小鲸鱼的衣柜预览或镜前全身自拍。仅主人私聊。',
    parameters:{type:'object',properties:{outfit:{type:'string'},preview:{type:'boolean'}}},
    run:args=>args.preview?wardrobe():perform(args)
  });
})(window.V3);
