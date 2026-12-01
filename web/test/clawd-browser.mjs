// Isolated UI/renderer verification. No live cabin APIs or existing browser profile.
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { WEB_DIR, launchBrowser, serveFiles } from '../tools/mc-lib.mjs';

const output = path.resolve(process.env.CLAWD_PHOTOS || path.join(WEB_DIR, '../docs/clawd'));
const build = process.env.CABIN_BUILD_DIR || path.join(WEB_DIR, 'dist');
const captureOnly = process.env.CLAWD_CAPTURE_ONLY === '1';
const server = await serveFiles({ '/cabin.html': path.join(build, 'cabin.html') });
await mkdir(output, { recursive: true });
let browser;
try {
  browser = await launchBrowser({ width: 1200, height: 840, gpu: 'swiftshader' });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ready = () => page.waitForFunction(() => window.__READY && V3.sealife?.crab && V3.hud?.mounted,
    { timeout: 120000 });
  const openSettings = async () => {
    await page.click('.hud-settings');
    await page.click('button.set-tab[data-tab="海边"]');
    await page.waitForSelector('#set-crabAppearance', { visible: true });
  };
  await page.goto(server.url + '/cabin.html?auto=0&wx=clear&time=morning', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await ready();
  let switching;
  if (captureOnly) await page.evaluate(() => V3.game.set('crabAppearance', 'clawd'));
  else {
    assert.equal(await page.evaluate(() => V3.sealife.crab.appearance), 'classic');
    await openSettings();
    assert.deepEqual(await page.$eval('#set-crabAppearance', e => [...e.options].map(o => o.value)), ['classic', 'clawd']);
    await page.select('#set-crabAppearance', 'clawd');
    assert.equal(await page.evaluate(() => V3.sealife.crab.appearance), 'clawd');
    await page.screenshot({ path: path.join(output, 'clawd-settings.png') });
    await page.evaluate(() => { V3.game.flushPending(); V3.settingsPanel.close(); });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await ready();
    assert.deepEqual(await page.evaluate(() => [V3.game.get('crabAppearance'), V3.sealife.crab.appearance]), ['clawd', 'clawd']);

    // Switching a costume while retreating must not teleport or replace the courier.
    switching = await page.evaluate(() => {
      V3.R.freeze(0);
      const crab = V3.sealife.crab;
      crab.pose(0);
      if (crab.state().startled) crab.pose(crab.state().t + crab.state().left + .01);
      const time = crab.state().t;
      const started = crab.startle({ hide: 1 });
      crab.pose(time + .12); V3.R.freeze(time + .12);
      const mesh = V3.models.current().root.getObjectByName('sealife:crab');
      const plan = crab.plan, grip = crab.rightClawGrip, pose = JSON.stringify(crab.now()), state = JSON.stringify(crab.state());
      for (const skin of ['classic', 'clawd', 'classic', 'clawd']) V3.game.set('crabAppearance', skin);
      return { started, sameMesh: mesh === V3.models.current().root.getObjectByName('sealife:crab'),
        samePlan: crab.plan === plan, sameGrip: crab.rightClawGrip === grip,
        samePose: JSON.stringify(crab.now()) === pose, sameState: JSON.stringify(crab.state()) === state,
        skin: crab.appearance };
    });
    assert.deepEqual(switching, { started: true, sameMesh: true, samePlan: true, sameGrip: true, samePose: true, sameState: true, skin: 'clawd' });
  }

  // Face child raycasts must still resolve through the same clickable crab root.
  const picked = await page.evaluate(() => {
    const crab = V3.sealife.crab;
    crab.setExpression('neutral'); crab.pose(0); V3.R.freeze(0);
    const mesh = V3.models.current().root.getObjectByName('sealife:crab'), pose = crab.now();
    V3.R.setView({ pos: [pose.x + .18, pose.y + .45, pose.z - 1.52], target: [pose.x, pose.y + .145, pose.z] });
    V3.R.scene.updateMatrixWorld(true);
    const face = mesh.children.find(o => o.name !== 'sealife:crab:pick');
    let eye; face?.traverse(o => { if (o.isMesh) eye = o; });
    return { eyeTarget: eye && V3.cabinTargets.find(eye)?.obj === mesh,
      centerTarget: V3.cabinTargets.pick({ clientX: innerWidth / 2, clientY: innerHeight / 2 })?.what };
  });
  assert.equal(picked.eyeTarget, true, 'eye surfaces resolve to the crab');
  assert.equal(picked.centerTarget, 'crab', 'close-up model remains clickable');
  await page.mouse.move(3, 3);
  await page.evaluate(() => V3.R.render());
  await page.screenshot({ path: path.join(output, 'clawd-in-cabin.png') });

  // Use the actual gift and delivery update, including its real dimensions.
  const gift = await page.evaluate(() => {
    const crab = V3.sealife.crab, neighbors = V3.scene.parts.find(part => part.id === 'shore-neighbors');
    const coin = V3.shore.state.coin, start = crab.state().t;
    let time = start, carried = false;
    for (let step = 1; step <= 1600; step++) {
      time = start + step * .025;
      crab.pose(time); neighbors.update(.025, time);
      if (V3.shore.state.delivery === 'carrying' && coin.visible && crab.now().z < crab.plan.MZ + .22) { carried = true; break; }
      if (V3.shore.state.delivery === 'dropped') break;
    }
    V3.R.freeze(time);
    const mesh = V3.models.current().root.getObjectByName('sealife:crab');
    mesh.updateWorldMatrix(true, true); coin.updateWorldMatrix(true, true);
    const localCoin = mesh.worldToLocal(coin.getWorldPosition(new THREE.Vector3()));
    const rig = V3.clawdModel.create(), body = rig.ranges.find(range => range.bone === 0);
    const positions = mesh.geometry.attributes.position;
    let bodyFront = -Infinity;
    for (let i = body.v; i < body.v + body.nv; i++) bodyFront = Math.max(bodyFront, positions.getZ(i));
    rig.geo.dispose(); rig.dispose();
    const pose = crab.now();
    V3.R.setView({ pos: [pose.x - .55, pose.y + .60, pose.z - 1.40], target: [pose.x, pose.y + .145, pose.z] });
    return { carried, phase: V3.shore.state.delivery, gripError: coin.position.distanceTo(crab.rightClawGrip),
      bodyClearance: localCoin.z - .016 - bodyFront, localCoin: localCoin.toArray() };
  });
  assert.ok(gift.carried && gift.phase === 'carrying', 'real courier brought the gift out of the hole');
  assert.ok(gift.gripError < .00001, 'real gift follows the right claw');
  assert.ok(gift.bodyClearance > 0, 'the back of the coin clears the body: ' + JSON.stringify(gift));
  await page.evaluate(() => V3.R.render());
  await page.screenshot({ path: path.join(output, 'clawd-gift-in-claw.png') });

  const motion = await page.evaluate(() => {
    const crab = V3.sealife.crab, mesh = V3.models.current().root.getObjectByName('sealife:crab');
    const neighbors = V3.scene.parts.find(part => part.id === 'shore-neighbors');
    for (let step=0; step<2000 && (crab.state().startled || V3.shore.state.delivery !== 'dropped'); step++) {
      const time=crab.state().t+.05; crab.pose(time); neighbors.update(.05,time);
    }
    crab.setExpression(null);
    const start = crab.state().offset + Math.ceil((crab.state().t - crab.state().offset) / crab.plan.T) * crab.plan.T;
    const away = s => Math.hypot(s.p0[0]-crab.plan.HX,s.p0[1]-crab.plan.MZ)>.6;
    const walk = crab.plan.seg.find(s => s.k === 'walk' && s.p0[1] <= crab.plan.MZ && s.p1[1] <= crab.plan.MZ && s.d > .8 && away(s));
    const snap = crab.plan.seg.find(s => s.k === 'snap' && s.d > 1 && away(s));
    const capture = (segment, offset) => {
      const time = start + segment.t0 + offset;
      crab.pose(time); V3.R.freeze(time);
      const pose = crab.now(), direction = new THREE.Vector3(.30, .39, 1.38).applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.yaw);
      V3.R.setView({pos:[pose.x+direction.x,pose.y+direction.y,pose.z+direction.z],target:[pose.x,pose.y+.145,pose.z]});
      return {vertices:Float32Array.from(mesh.geometry.attributes.position.array), png:V3.R.snapshot().split(',')[1], expression:crab.expression};
    };
    const walkA = capture(walk, .3), walkB = capture(walk, .55), waveA = capture(snap, .65), waveB = capture(snap, 1.1);
    const diff = (a,b) => a.reduce((maximum,value,i)=>Math.max(maximum,Math.abs(value-b[i])),0);
    return { walkDelta:diff(walkA.vertices,walkB.vertices), waveDelta:diff(waveA.vertices,waveB.vertices),
      waveExpression:waveB.expression, pictures:{'clawd-walking':walkB.png,'clawd-wave':waveB.png} };
  });
  assert.ok(motion.walkDelta > .0001 && motion.waveDelta > .0001, 'short feet step and block hands deform during a greeting');
  for (const [name,png] of Object.entries(motion.pictures)) await writeFile(path.join(output,name+'.png'),Buffer.from(png,'base64'));
  delete motion.pictures;

  const plate = await page.evaluate(() => {
    const expressions = [
      ['neutral', '平静', '| |'], ['happy', '开心', '^ ^'], ['squeezed', '害羞 / 受惊', '> <'],
      ['sleepy', '困倦', '− −'], ['sparkle', '期待', '+ +'], ['wink', '眨眼', '> |'],
    ];
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(640, 480); renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .96;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff7eb, 0x8d7562, .65));
    const key = new THREE.DirectionalLight(0xfff3df, 1.2); key.position.set(-2, 4, 5); scene.add(key);
    const fill = new THREE.DirectionalLight(0xd6eaff, .35); fill.position.set(3, 2, -2); scene.add(fill);
    const camera = new THREE.PerspectiveCamera(29, 640 / 480, .01, 20);
    camera.position.set(.20, .38, 1.24); camera.lookAt(0, .13, .02);
    const rig = V3.clawdModel.create();
    const mesh = new THREE.Mesh(rig.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 }));
    const positions = rig.geo.attributes.position;
    for (const range of rig.ranges) {
      const pivot = rig.bones[range.bone].pivot;
      for (let i = range.v; i < range.v + range.nv; i++) positions.setXYZ(i,
        positions.getX(i) + pivot[0] / 32, positions.getY(i) + pivot[1] / 32, positions.getZ(i) + pivot[2] / 32);
    }
    positions.needsUpdate = true; rig.geo.computeBoundingSphere();
    mesh.add(rig.face); scene.add(mesh);
    const sheet = document.createElement('canvas'); sheet.width = 1680; sheet.height = 1090;
    const ctx = sheet.getContext('2d'); ctx.fillStyle = '#f7f1e7'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = '#a85437'; ctx.fillRect(0, 0, sheet.width, 9);
    ctx.fillStyle = '#4e392e'; ctx.font = 'bold 54px "Microsoft YaHei",sans-serif'; ctx.fillText('Clawd · 小屋的新邻居', 54, 94);
    ctx.fillStyle = '#897569'; ctx.font = '23px "Microsoft YaHei",sans-serif';
    ctx.fillText('暖陶橙的小螃蟹   /   没有嘴巴，用眼睛讲心情', 58, 137);
    const seen = [];
    const capture = (expression, index, angle = .20) => {
      rig.setExpression(expression[0]); rig.poseFace({ t: 0, bob: 0, moving: false, startled: false, phase: 'routine', k: 'idle' });
      seen.push(rig.expression);
      camera.position.set(angle, .38, 1.24); camera.lookAt(0, .13, .02);
      renderer.render(scene, camera);
      const x = 40 + index % 4 * 410, y = 177 + Math.floor(index / 4) * 420;
      ctx.fillStyle = index % 2 ? '#eee4d7' : '#f0e8de'; ctx.fillRect(x, y, 392, 402);
      ctx.drawImage(renderer.domElement, x - 8, y + 17, 410, 308);
      ctx.fillStyle = '#573d2f'; ctx.font = 'bold 27px "Microsoft YaHei",sans-serif'; ctx.fillText(expression[1], x + 23, y + 349);
      ctx.fillStyle = '#a06044'; ctx.font = '25px Consolas,monospace'; ctx.fillText(expression[2], x + 24, y + 383);
    };
    expressions.forEach((expression, i) => capture(expression, i));
    capture(['neutral', '侧面的小短手', 'CLAWD'], expressions.length, -.75);
    ctx.fillStyle = '#8b796a'; ctx.font = '19px "Microsoft YaHei",sans-serif';
    ctx.fillText('海边小屋  ·  可选外观  ·  实际三维模型', 54, 1055);
    const png = sheet.toDataURL('image/png').split(',')[1];
    mesh.material.dispose(); rig.geo.dispose(); rig.dispose(); renderer.dispose();
    return { png, seen };
  });
  assert.deepEqual(plate.seen, ['neutral', 'happy', 'squeezed', 'sleepy', 'sparkle', 'wink', 'neutral']);
  await writeFile(path.join(output, 'clawd-expressions.png'), Buffer.from(plate.png, 'base64'));

  if (!captureOnly) {
    await openSettings();
    await page.select('#set-crabAppearance', 'classic');
    await page.evaluate(() => V3.game.flushPending());
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); await ready();
    assert.equal(await page.evaluate(() => V3.sealife.crab.appearance), 'classic');
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => window.__errors || []), []);
  await writeFile(path.join(output, captureOnly ? 'capture-check.json' : 'browser-check.json'), JSON.stringify({ ok: true, captureOnly, switching, picked, gift, motion, expressions: plate.seen, errors }, null, 2));
  console.log(captureOnly ? 'PASS Clawd close-up and expression renders' : 'PASS Clawd settings UI, persistence, mid-retreat swaps, picking and expression renders');
  console.log(output);
} finally {
  await browser?.close();
  await server.close();
}
