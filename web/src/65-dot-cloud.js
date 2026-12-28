// 偶尔飘过海边的白云。只在玩家点到时抽一次，走和拾贝相同的存档命令。
(function (V3) {
  'use strict';
  const shore = V3.shore, inventory = V3.cabinInventory;
  if (!shore || !V3.scene) return;
  const DURATION = 54, DAISY = 'claude_star_daisy';
  let active;

  // 用一张连续曲面做出蓬松的云边，靠近镜头时也没有球体之间的接缝。
  function puff() {
    const geometry = new THREE.SphereGeometry(1,40,11).rotateX(Math.PI/2);
    const p = geometry.attributes.position, colors = [], shade = new THREE.Color(0xacc7ef);
    const tint = new THREE.Color(), white = new THREE.Color(0xfffefa);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y,x);
      const wave = Math.cos(7*a + Math.PI/2 + .46*Math.sin(3*a));
      const edge = (x*x+y*y)**2;
      const r = 1 + edge*(.076*wave - .027*wave*wave + .032*Math.sin(3*a));
      p.setXYZ(i, 1.14*x*r, .96*y*r, .88*z);
      tint.copy(shade).lerp(white, Math.min(1, .67+.31*y+.19*z+.07*wave*edge));
      colors.push(tint.r,tint.g,tint.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    const body = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
      vertexColors:true, roughness:1, emissive:0xb7cbe9, emissiveIntensity:.34, fog:false,
    }));
    const black = new THREE.MeshBasicMaterial({color:0x131824, toneMapped:false, fog:false});
    const dot = new THREE.SphereGeometry(1,8,5);
    for (const side of [-1,1]) {
      const eye = new THREE.Mesh(dot,black);
      eye.position.set(.29*side,-.025,.854);
      eye.scale.set(.078,.155,.045);
      body.add(eye);
    }
    return body;
  }

  function gift() {
    const { game, inventoryRules: rules } = V3, roll = game.rnd();
    const seeds = inventory.canGarden() ? inventory.gardenSeeds() : [];
    const shells = inventory.serverV1 ? V3.shells.KINDS : game.kinds();
    const choose = list => list[Math.floor(game.rnd()*list.length)];
    let kind;
    if (roll < .125) kind = seeds.find(k => k.id === DAISY);
    if (!kind && roll < .25 && seeds.length) kind = choose(seeds);
    if (!kind) kind = choose(shells.filter(k => k.rarity === 'common' || k.rarity === 'uncommon'));
    const op = {op:'collect', id:inventory.id('dot-cloud'), at:Date.now(), kind:kind.id, category:kind.category || 'collectible'};
    if (op.category === 'collectible') {
      op.size = rules.rollSize(kind,game.rnd);
      op.pat = rules.rollPattern(game.rnd);
    }
    return {op, name:kind.name};
  }

  const enabled = () => V3.game.live && V3.game.auto && V3.game.S.dotCloud !== false &&
    inventory.ready && !document.hidden && !V3.arrange?.on && !V3.fb?.enabled && !V3.hud?.modalOpen() &&
    active?.ctx.state.floor === 'all' && V3.R.ctl.dist >= 10;
  shore.register('dotCloud','Dot 云 · 点一下收礼物', async target => {
    const s = active;
    if (target !== s.root) return;
    // 回执丢失时，下一次点击仍提交同一份礼物和同一个 id。
    s.gift ||= gift();
    s.pending = true;
    let result;
    try { result = await inventory.perform(s.gift.op); }
    catch (error) { V3.err('Dot 云：' + error.message); }
    finally { s.pending = false; }
    if (s !== active) return;
    if (!result?.ok) {
      V3.hud.toast(result?.error || '没接稳，再点一下试试。');
      return;
    }
    s.opened = true;
    const {op,name} = s.gift;
    const text = result.applied === false ? '礼物已收好 · ' + name : 'Dot 云送来了' + name + ' × 1';
    V3.hud.toast(text, {kind:op.kind, color:'#bde9ff', ms:3500});
    V3.hud.pulse('box');
  }, () => active?.root.visible && !active.pending && !active.opened && enabled());

  function start(s) {
    const {camera,ctl} = V3.R;
    if (!s.body) {
      s.body = puff();
      s.root.add(s.body);
    }
    // 根据当前视野确定世界空间航线。玩家转动镜头后，云继续沿原来的方向飘。
    const depth = ctl.dist*.56, halfHeight = depth / camera.projectionMatrix.elements[5];
    const scale = halfHeight*.112;
    s.root.scale.setScalar(scale);
    s.root.quaternion.copy(camera.quaternion);
    s.mid = new THREE.Vector3(0,halfHeight*.70,-depth).applyMatrix4(camera.matrixWorld);
    s.travel = new THREE.Vector3(halfHeight*camera.aspect+scale*1.4,0,0).applyQuaternion(camera.quaternion);
    s.up = new THREE.Vector3(0,scale,0).applyQuaternion(camera.quaternion);
    s.age = 0;
    s.opened = false;
    s.gift = null;
  }
  function update(dt,t,ctx) {
    const s = ctx.dotCloud;
    if (!s || s !== active) return;
    if (!enabled()) { s.root.visible = false; return; }
    if (s.wait > 0) {
      s.wait -= dt;
      if (s.wait > 0) return;
      start(s);
    } else if (!s.pending) s.age += dt;
    if (s.opened) s.pop += dt;
    if (s.age >= DURATION || s.pop >= .58) {
      s.root.visible = false;
      s.wait = 480 + Math.random()*480;
      s.pop = 0;
      return;
    }
    s.root.visible = true;
    const phase = s.age/DURATION, lift = .2*Math.sin(s.age*.77) + 1.7*s.pop;
    s.root.position.copy(s.mid).addScaledVector(s.travel,2*phase-1).addScaledVector(s.up,lift);
    s.body.rotation.z = .075*Math.sin(s.age*1.23);
    s.body.rotation.y = .2*Math.cos(phase*Math.PI);
    const blink = Math.max(0,1-Math.abs(s.age%4.7-2.1)/.13);
    for (const eye of s.body.children) eye.scale.y = .155-.14*blink;
    s.body.scale.setScalar(1+.15*Math.sin(Math.PI*s.pop/.58)-(s.pop/.58)**2);
  }

  V3.scene.part({
    id:'dot-cloud', order:73,
    build(ctx) {
      if (!V3.game?.live) return;
      const root = shore.tag(new THREE.Group(),'dotCloud');
      root.name = 'dot-cloud';
      root.visible = false;
      active = ctx.dotCloud = {ctx,root,wait:120+Math.random()*180,pop:0};
      return root;
    },
    update,
    dispose(ctx) {
      if (active === ctx.dotCloud) active = null;
      ctx.dotCloud = null;
    },
  });
})(window.V3);
