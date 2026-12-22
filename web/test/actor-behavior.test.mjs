// Actor integration against the embedded cabin model, production nav, and bundled animation rig.
// No build, browser server, scene renderer, or persistent saves required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadV3 } from '../tools/lib/v3-node.mjs';
import { loadActorTestModel } from '../tools/lib/actor-test-model.mjs';

const image = await readFile(new URL('../assets/house/house-v4.png', import.meta.url));

async function cabin(t, { fallback = false, loadModel = loadActorTestModel } = {}) {
  const h = loadV3(['03-vox', '10-zip', '11-molang', '12-nbt', '13-share', '15-mcmodel', '29-ysm', '40-layout', '42-house-mc', '44-furn-mc'], { three: 'real' });
  const { V3: V, window } = h, T = window.THREE, parts = new Map(), events = [], clips = [], speech = [];
  window.document = new EventTarget();
  V.scene = { part: p => parts.set(p.id, p) };
  h.load(['31-moon-treasures', '54-house-mc', '57-art-desk', '61-nav', '65-girl-actor']);
  const HB = V.houseBlocks;
  window.__V3_ASSETS = { [V.layout.house.asset]: image.toString('base64') };
  HB.store = { get: async () => null };
  await HB.load();
  const model = await loadModel(V);
  if (fallback) model.anims = { main: {} };
  V.ysmUI = { initialBody: () => ({ id: 'test:model', builder: () => V.ysm.build(model, { height: 1.25 }) }) };
  V.bubble = { say(id, text) { speech.push(text); return true; } };
  const part = parts.get('girl-actor'), scene = new T.Group();
  part.build({ rng: () => () => 0.2 }).forEach(o => scene.add(o));
  V.viewTokens.girl('idle');
  const a = V.actor;
  V.on('actor:behavior', e => events.push({ ...e, state: a.state, pos: a.pos, actorPhase: a.behavior?.phase, ...a.inst.actorAnimation }));
  const update = () => { part.update(0.05); clips.push({ phase: a.behavior?.phase, state: a.state, v: a._dbg.v, armX: a.inst.bones.armR.rotation.x, ...a.inst.actorAnimation }); };
  const step = secs => { for (let i = 0; i < Math.ceil(secs / 0.05); i++) update(); };
  function until(fn, limit = 60) {
    for (let i = 0; i < Math.ceil(limit / 0.05); i++) { if (fn()) return; update(); }
    assert.ok(fn(), JSON.stringify({ behavior: a.behavior, pos: a.pos, dbg: a._dbg, events }));
  }
  t.after(() => { part.dispose(); assert.deepEqual(window.__errors, []); });
  return { a, V, T, HB, window, events, clips, speech, step, until };
}

test('meal uses production nav: counter, take once, chair, sit, looping Eat, stand and idle', async t => {
  const { a, V, events, clips, until } = await cabin(t);
  assert.deepEqual(a.behaviorAvailability('eat'), { available: true });
  assert.equal(a.startBehavior('eat', { seconds: 1 }), true, 'host cannot shorten the meal to an animation flash');
  assert.equal(a.startBehavior('draw'), false);
  assert.deepEqual(a.behaviorAvailability('draw'), { available: false, reason: 'busy' });
  until(() => a.behavior === null);
  assert.deepEqual(events.map(e => e.phase), ['started', 'action', 'completed']);
  const order = [...new Set(clips.map(c => c.phase))];
  assert.deepEqual(order, ['to_counter', 'face_counter', 'pickup', 'to_chair', 'sit', 'action', undefined]);
  assert.ok(clips.some(c => c.phase === 'pickup' && c.overlay === 'main:use_mainhand' && c.overlayMode === 'hold'));
  assert.ok(clips.some(c => c.phase === 'sit' && c.base === 'main:sit' && !c.overlay));
  const meal = clips.filter(c => c.overlay === 'arm:use_mainhand:eat');
  assert.ok(meal.length >= 460 && meal.length <= 500, '24 seconds of Eat');
  const armAngles = new Set(meal.map(c => c.armX.toFixed(3)));
  assert.ok(armAngles.size > 20, 'Eat animates the arm, not merely a state key');
  assert.equal(events[1].state, 'furniture');
  // 2026-11-14：她坐在方块模型真正的座面上（餐椅的座面中心比格子中心往椅子正面偏 2.25/16 m，胯再往后 0.05 m），不再是格子正中间
  const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }, fwd = 2.25 / 16 - 0.05;
  assert.ok(V.houseBlocks.furnInstances('dining_chair').some(({ cell, facing }) => {
    const f = FACE[facing];
    return Math.hypot(events[1].pos[0] - (cell[0] + 0.5 + f[0] * fwd), events[1].pos[2] - (cell[2] + 0.5 + f[1] * fwd)) < 0.08;
  }), 'hips on a dining chair seat: ' + events[1].pos.map(v => v.toFixed(2)));
  assert.equal(events[2].state, 'idle');
  assert.equal(events[2].overlay, null);
  assert.ok(V.nav.walkable(a.pos[0], a.pos[2], a.pos[1]), 'stands back at the safe approach');
});

test('aquarium leisure needs a reachable stocked tank; emptying or moving it ends the visit',async t=>{
  const {V,a,until,step}=await cabin(t);a.place(-2.4,-7.5,0,1);
  let target=null,feedCalls=0;V.shallows={watchTarget:()=>target,feedIfNeededToday:()=>{feedCalls++;return true;}};
  assert.equal(a.startBehavior('watch_tank'),false);
  target={key:'west',center:[-2,1,-7.5],yaw:0,width:2,depth:1,outdoor:true};
  assert.equal(a.startBehavior('watch_tank',{seconds:30}),true);assert.equal(feedCalls,0,'feeding waits until she reaches the tank');until(()=>a.behavior?.phase==='action');
  assert.equal(a.behavior.leisure,true);assert.notEqual(a.state,'furniture');assert.equal(feedCalls,1,'a leisure tank visit checks the daily feeding rule once on arrival');
  step(3);assert.equal(feedCalls,1,'the same leisure visit does not repeat the feeding check');
  target=null;step(.1);assert.equal(a.behavior,null);
  target={key:'west',center:[-2,1,-7.5],yaw:0,width:2,depth:1,outdoor:true};assert.ok(a.startBehavior('watch_tank'));
  until(()=>a.behavior?.phase==='action');assert.equal(feedCalls,2,'each separate leisure visit checks for the next unfed resident');
  target={...target,key:'east'};step(.1);assert.equal(a.behavior,null);
});

test('manual aquarium invite uses the normal visit and auto-feed behavior',async t=>{
  const {V,a,until}=await cabin(t);a.place(-2.4,-7.5,0,1);
  let feedCalls=0;V.shallows={watchTarget:()=>({key:'west',center:[-2,1,-7.5],yaw:0,width:2,depth:1,outdoor:true}),feedIfNeededToday:()=>{feedCalls++;return true;}};
  assert.equal(a.startBehavior('watch_tank',{interrupt:true,run:true,together:true}),true);
  until(()=>a.behavior?.phase==='action');
  assert.equal(a.behavior.together,true);
  assert.equal(feedCalls,1,'manual visit uses the normal single daily auto-feed check on arrival');
  assert.ok(Math.hypot(a.pos[0]+2,a.pos[2]+7.5)<1.8,'actor reaches the tank approach');
  a.cancelBehavior('test-complete');
});

test('owner tank visit preempts diary work only after its route is verified', async t => {
  const {V,a,until,events}=await cabin(t);a.place(-2.4,-7.5,0,1);
  const target={key:'west',center:[-2,1,-7.5],yaw:0,width:2,depth:1,outdoor:true};
  V.shallows={watchTarget:()=>target};
  assert.ok(a.startBehavior('write_diary',{hold:true}));
  until(()=>a.behavior?.phase==='action');
  assert.equal(a.state,'furniture');
  assert.equal(a.startBehavior('watch_tank',{interrupt:true}),false,'ordinary leisure cannot interrupt desk work');
  const opts={interrupt:true,preempt:true,together:true};
  const path=V.nav.path;V.nav.path=()=>null;
  try {
    assert.equal(a.behaviorAvailability('watch_tank',opts).reason,'unreachable');
    assert.equal(a.startBehavior('watch_tank',opts),false);
    assert.equal(a.behavior.kind,'write_diary','do not cancel the old activity without a reachable route');
  } finally {V.nav.path=path;}
  assert.equal(a.startBehavior('watch_tank',opts),true);
  assert.ok(events.some(e=>e.kind==='write_diary'&&e.phase==='cancelled'&&e.reason==='preempted'));
  until(()=>a.behavior?.phase==='action');
  assert.equal(a.behavior.kind,'watch_tank');
  assert.notEqual(a.state,'furniture');
});

test('owner tank visit can leave a bed and still honors hold mode', async t => {
  const {V,a,until}=await cabin(t);a.place(-2.4,-7.5,0,1);
  V.shallows={watchTarget:()=>({key:'west',center:[-2,1,-7.5],yaw:0,width:2,depth:1,outdoor:true})};
  const opts={interrupt:true,preempt:true,together:true};
  a.hold(true);
  assert.equal(a.startBehavior('watch_tank',opts),false);
  a.hold(false);
  assert.ok(a.startBehavior('sleep'));
  until(()=>a.behavior?.phase==='action'&&a.lying);
  assert.ok(a.startBehavior('watch_tank',opts));
  assert.equal(a.lying,null);
  until(()=>a.behavior?.phase==='action');
  assert.equal(a.behavior.kind,'watch_tank');
});

// An imported rig with its own lying pose and closed eyes, with no idle or extra clips.
// Build it from geometry and animation bytes so this test runs even without a bundled character.
function externalSleepModel(V, parallelBlink) {
  const bones = [];
  function bone(name, parent, pivot, origin, size) {
    bones.push({ name, parent, pivot, cubes: [{ origin, size, uv: [0, 0] }] });
  }
  bone('AllBody', undefined, [0, 9, 0], [-3, 9, -2], [6, 7, 4]);
  bone('Head', 'AllBody', [0, 16, 0], [-3, 16, -3], [6, 6, 6]);
  bone('HairTip', 'Head', [0, 17, 3], [-1, 15, 3], [2, 2, 1]);
  const sleepBones = { AllBody: { rotation: [-80, 0, 0] } };
  const blinkBones = { HairTip: { rotation: { 0: [0, 0, -8], 1: [0, 0, 8], 2: [0, 0, -8] } } };
  for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    bone(side + 'Arm', 'AllBody', [4 * sign, 16, 0], [4 * sign - 1, 9, -1], [2, 7, 2]);
    bone(side + 'Leg', 'AllBody', [1.5 * sign, 9, 0], [1.5 * sign - 1, 0, -1], [2, 9, 2]);
    const eye = 'Eye' + side, lash = eye + 'Lash';
    bone(eye, 'Head', [sign, 19, -3], [sign - 0.5, 18, -3.2], [1, 2, 0.2]);
    bone(lash, 'Head', [sign, 19, -3], [sign - 0.5, 18.9, -2.8], [1, 0.2, 0.1]);
    sleepBones[eye] = { scale: [1, 0.02, 1] };
    sleepBones[lash] = { position: [0, 0, -0.6] };
    blinkBones[eye] = { scale: { 0: [1, 1, 1], 0.85: [1, 1, 1], 0.95: [1, 0.02, 1], 1.05: [1, 0.02, 1], 1.15: [1, 1, 1], 2: [1, 1, 1] } };
    blinkBones[lash] = { position: { 0: [0, 0, 0], 0.85: [0, 0, 0], 0.95: [0, 0, -0.6], 1.05: [0, 0, -0.6], 1.15: [0, 0, 0], 2: [0, 0, 0] } };
  }
  const animations = { sleep: { loop: true, animation_length: 2, bones: sleepBones } };
  if (parallelBlink) animations.parallel0 = { loop: true, animation_length: 2, bones: blinkBones };
  return V.ysm.load(new Map([
    ['main.json', Buffer.from(JSON.stringify({ 'minecraft:geometry': [{ bones }] }))],
    ['main.animation.json', Buffer.from(JSON.stringify({ animations }))],
  ]));
}

for (const parallelBlink of [false, true]) {
  const clips = parallelBlink ? 'main:sleep and a parallel blink' : 'only main:sleep';
  test('an imported model with ' + clips + ' keeps its eyes shut on the pillow and releases the pose on waking', async t => {
    const { a, T, HB, until, step } = await cabin(t, { loadModel: V => externalSleepModel(V, parallelBlink) });
    const eyes = ['EyeLeft', 'EyeRight'].map(name => a.root.getObjectByName(name));
    const lashes = eyes.map(eye => a.root.getObjectByName(eye.name + 'Lash'));
    const hair = a.root.getObjectByName('HairTip');
    const torso = a.root.getObjectByName('AllBody');
    const { cell: [x, y, z], facing } = HB.furnInstances('bed')[0];
    assert.equal(facing, 'north');
    const pillow = new T.Vector3(x + 0.5, y + 0.7, z + 0.234);
    const head = a.inst.bones.head;
    const headCenter = a.inst.headTop.clone().multiplyScalar(0.5);
    const worldCenter = new T.Vector3();

    assert.ok(eyes.every(eye => eye.isBone && eye.scale.y === 1), 'both eyes start open');
    assert.ok(a.startBehavior('sleep'));
    until(() => a.behavior?.phase === 'action');
    const breeze = new Set();
    for (let frame = 0; frame < 240; frame++) {
      step(0.05);
      assert.equal(a.inst.actorAnimation.base, 'main:sleep');
      for (const eye of eyes) assert.ok(eye.scale.y < 0.03, `${eye.name} open at frame ${frame}: ${eye.scale.y}`);
      for (const lash of lashes) assert.ok(lash.position.z < lash.userData.rest.z - 0.03, `${lash.name} hidden at frame ${frame}`);
      breeze.add(hair.rotation.z.toFixed(3));
      head.localToWorld(worldCenter.copy(headCenter));
      assert.ok(worldCenter.distanceTo(pillow) < 0.12, `head off the pillow at frame ${frame}: ${worldCenter.toArray()}`);
    }
    if (parallelBlink) assert.ok(breeze.size > 10, 'unrelated hair motion in the same parallel clip keeps playing');

    assert.ok(a.endBehavior());
    until(() => a.behavior === null);
    step(0.3);
    assert.equal(a.lying, null);
    assert.equal(a.inst.actorAnimation.base, null);
    assert.equal(a.inst.actorAnimation.posed, false);
    const awakeEyes = [];
    for (let frame = 0; frame < 45; frame++) {
      step(0.05);
      awakeEyes.push(eyes.map(eye => eye.scale.y));
    }
    assert.ok(awakeEyes.some(scales => scales.every(s => s > 0.99)), 'both eyes reopen after the rise');
    if (parallelBlink) assert.ok(awakeEyes.some(scales => scales.every(s => s < 0.03)), 'both eyes blink normally again');
    assert.ok(Math.abs(torso.rotation.x) < 1e-5 && Math.abs(a.root.rotation.x) < 1e-5, 'unroll the body and stand upright');
    assert.ok(Math.abs(a.root.position.y - a.pos[1]) < 0.05, 'standing on the floor beside the bed');
  });
}

test('an invitation selects its own telescope, reaches it and sits before action', async t => {
  const { a, V, HB, until } = await cabin(t);
  V.env = { state: { stars: 1 } };
  assert.deepEqual(a.behaviorAvailability('stargaze'), { available: true });
  V.starView = {reason: () => ''};
  const scope = HB.furnInstances('telescope')[0], key = 'telescope:' + scope.cell.join(',');
  const [x, y, z] = scope.cell;
  a.place(x + .5, z + 1.6, 0, y);
  assert.equal(a.join('stargaze', {telescopeKey:'telescope:missing'}), false);
  assert.ok(a.join('stargaze', {telescopeKey:key}));
  assert.equal(a.behavior.telescopeKey, key);
  assert.equal(a.behavior.seated, false);
  until(() => a.behavior?.phase === 'action');
  assert.equal(a.behavior.seated, true);
  assert.equal(a.behavior.together, true);
  assert.deepEqual(a.behaviorAvailability('stargaze'), { available: false, reason: 'busy' });
  assert.equal(a.join('stargaze', {telescopeKey:'telescope:missing'}), false);
  assert.equal(a.behavior.telescopeKey, key);
  a.cancelBehavior('player');
  assert.equal(a._dbg.seated, false);
});

async function evening(t, hour) {
  let now = Date.parse('2026-12-17T' + hour + '+08:00');
  t.mock.method(Date, 'now', () => now);
  const c = await cabin(t), { V, T, window } = c;
  V.PAGE = 'cabin';
  V.game = { live: true, auto: true, S: {} };
  V.env = { state: { stars: 1 } };
  V.starView = { reason: () => '', isOpen: false };
  loadV3(['88-cabin-night', '89-cabin-routine'], { core: false, three: T, document: window.document,
    globals: { V3: V, __READY: true, localStorage: { length: 0, getItem: () => null, setItem() {} } } });
  return { ...c, tick(ms = 1500) { now += ms; V.cabinRoutine.tick(); } };
}

test('a telescope invitation survives bedtime and releases the night routine when the chart closes', async t => {
  const { a, V, tick, until, step } = await evening(t, '23:44:59');
  assert.ok(a.join('stargaze', { while: () => a.behavior.phase !== 'action' || V.starView.isOpen }));
  step(1.5); tick();
  assert.equal(V.cabinNight.state().due, true);
  assert.equal(a.behavior.hold, true, 'still on her way to the telescope');
  until(() => a.behavior?.phase === 'action');
  V.starView.isOpen = true;
  step(3); tick();
  assert.equal(a.behavior?.kind, 'stargaze');
  V.starView.isOpen = false;
  step(.1); tick();
  assert.equal(a.behavior?.kind, 'sleep');
  assert.equal(a.join('stargaze'), false, 'the ordinary invitation still respects sleep');
});

test('private replies wait for a shared chart, then run at the desk once even after a long visit', async t => {
  const { a, V, tick, until, events, step } = await evening(t, '22:30:00');
  assert.ok(a.join('stargaze', { while: () => a.behavior.phase !== 'action' || V.starView.isOpen }));
  const reply = { action: 'reply_private', id: 'reply', at: Date.now() };
  V.cabinRoutine.acceptEvents([reply]);
  assert.equal(a.behavior?.kind, 'stargaze');
  until(() => a.behavior?.phase === 'action');
  V.starView.isOpen = true;
  step(3); tick(180000);
  assert.equal(a.behavior?.kind, 'stargaze');
  V.starView.isOpen = false;
  step(.1); tick();
  assert.equal(a.behavior?.kind, 'reply_private');
  until(() => !a.behavior);
  tick();
  assert.equal(events.filter(e => e.kind === 'reply_private' && e.phase === 'action').length, 1);
});

test('autonomous stargazing yields to sleep, private replies leave her asleep', async t => {
  const { a, V, tick, until, events } = await evening(t, '23:44:59');
  assert.ok(a.startBehavior('stargaze'));
  tick();
  assert.equal(a.behavior?.kind, 'sleep');
  until(() => a.behavior?.phase === 'action');
  V.cabinRoutine.acceptEvents([{ action: 'reply_private', id: 'sleep-reply', at: Date.now() }]);
  tick();
  assert.equal(a.behavior?.phase, 'action');
  assert.equal(a.behavior?.kind, 'sleep');
  assert.equal(events.some(e => e.kind === 'reply_private'), false);
});

test('a private reply cannot interrupt an album, and is interruptible en route and at the desk', async t => {
  const { a, V, tick, until, events } = await evening(t, '21:00:00');
  assert.ok(a.join('album'));
  V.cabinRoutine.acceptEvents([{ action: 'reply_private', id: 'album-reply', at: Date.now() }]);
  assert.equal(a.behavior?.kind, 'album');
  assert.equal(a.startBehavior('reply_private', { interrupt: true }), false);
  until(() => a.behavior?.phase === 'action');
  tick();
  assert.equal(a.behavior?.kind, 'album');
  a.endBehavior(); tick();
  assert.equal(a.behavior?.kind, 'reply_private');
  assert.ok(a.join('stargaze'));
  assert.equal(a.behavior.kind, 'stargaze');
  a.cancelBehavior('player'); tick();
  assert.equal(a.behavior, null, 'no replay of a cancelled trip');
  V.cabinRoutine.acceptEvents([{ action: 'reply_private', id: 'desk-reply', at: Date.now() }]);
  until(() => a.behavior?.phase === 'action');
  assert.equal(a.behavior.kind, 'reply_private');
  assert.equal(a.state, 'furniture');
  assert.equal(a.startBehavior('stargaze', { telescopeKey: 'missing' }), false);
  assert.equal(a.behavior.kind, 'reply_private');
  assert.ok(a.startBehavior('read'));
  assert.equal(a.behavior.kind, 'read');
  assert.equal(a._dbg.seated, false);
  assert.deepEqual(events.filter(e => e.kind === 'reply_private').map(e => e.phase),
    ['started', 'cancelled', 'started', 'action', 'cancelled']);
});

test('bedtime interrupts typing and new replies cannot keep her at the desk', async t => {
  const { a, V, tick, until } = await evening(t, '23:29:59');
  V.cabinRoutine.acceptEvents([{ action: 'reply_private', id: 'before-bed', at: Date.now() }]);
  until(() => a.behavior?.phase === 'action');
  assert.equal(a.behavior.kind, 'reply_private');
  tick(16 * 60000); // Move the wall clock past the diary deadline while she is typing.
  assert.equal(a.behavior?.kind, 'sleep');
});

test('a deferred retry in a cabin without a bed keeps ordinary activities enabled until a bed is available', async t => {
  const { a, HB, tick } = await evening(t, '23:50:00');
  const furniture = HB.furnInstances;
  HB.furnInstances = id => id === 'bed' ? [] : furniture(id);
  tick();
  assert.equal(a.resting, false);
  assert.ok(a.startBehavior('read'));
  tick(60000);
  assert.equal(a.resting, false);
  assert.equal(a.behavior?.kind, 'read');
  HB.furnInstances = furniture;
  a.cancelBehavior('player');
  tick(6000);
  assert.equal(a.behavior?.kind, 'sleep');
  assert.equal(a.resting, true);
});

test('reply uses Run; diary/draw walk; reading uses the real bookshelf without UI', async t => {
  const { a, events, clips, until } = await cabin(t);
  for (const kind of ['reply_private', 'write_diary', 'draw', 'read']) {
    a.place(-2.4, -7.5, 0, 1);
    events.length = clips.length = 0;
    assert.equal(a.startBehavior(kind, { seconds: 1 }), true, `${kind} from indoor floor`);
    until(() => a.behavior === null);
    assert.deepEqual(events.map(e => e.phase), ['started', 'action', 'completed'], kind);
    assert.equal(clips.some(c => c.base === 'main:run'), kind === 'reply_private', kind);
    if (kind === 'reply_private') assert.ok(clips.some(c => c.v > 1.3));
    else assert.ok(clips.every(c => c.v <= 1.00001));
    if (kind === 'draw') {
      assert.ok(clips.some(c => c.phase === 'to_art_desk'));
      assert.ok(Math.abs(events[1].pos[1] - 5) < .15, 'draws on the loft floor');
      assert.notEqual(events[1].base, 'tlm:keyboard');
    } else {
      assert.equal(events[1].base, kind === 'read' ? 'tlm:bookshelf' : 'tlm:keyboard');
      assert.equal(events[1].state, kind === 'read' ? 'idle' : 'furniture');
    }
  }
});

test('blocked or snapped route, missing furniture, and interrupted meals do not report completion', async t => {
  const { a, V, HB, window, events, step, until } = await cabin(t);
  const path = V.nav.path, furn = HB.furnInstances;
  V.nav.path = (_from, to) => [[to[0] + 2, to[1], to[2]]];
  assert.deepEqual(a.behaviorAvailability('eat'), { available: false, reason: 'unreachable' });
  assert.equal(a.startBehavior('eat'), false);
  V.nav.path = path;
  HB.furnInstances = id => ['dining_chair', 'bookshelf'].includes(id) ? [] : furn(id);
  assert.deepEqual(a.behaviorAvailability('eat'), { available: false, reason: 'missing-furniture' });
  assert.deepEqual(a.behaviorAvailability('read'), { available: false, reason: 'missing-furniture' });
  HB.furnInstances = furn;
  assert.deepEqual(events, []);
  assert.ok(a.startBehavior('eat'));
  until(() => a.behavior?.phase === 'pickup');
  assert.ok(a.poke());
  assert.deepEqual(events.map(e => e.phase), ['started'], 'poking no longer interrupts the meal');
  assert.equal(a.behavior && a.behavior.kind, 'eat', 'the meal behavior is untouched');
  until(() => a.behavior?.phase === 'action');
  window.document.hidden = true;
  window.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(a.behavior, null);
  assert.equal(a.state, 'idle');
  assert.equal(events.at(-1).reason, 'hidden');
  assert.equal(a.startBehavior('eat'), false);
  assert.equal(events.filter(e => e.phase === 'completed').length, 0);
});

test('background activity follows power saving even when toggled after the tab was hidden', async t => {
  const { V, a, window, events, until } = await cabin(t);
  V.game = { S: { powerSaving: false } };
  assert.ok(a.startBehavior('eat'));
  window.document.hidden = true;
  window.document.dispatchEvent(new Event('visibilitychange'));
  until(() => a.behavior?.phase === 'action');
  V.game.S.powerSaving = true;
  V.emit('game:settings', { key: 'powerSaving', value: true });
  assert.equal(a.behavior, null);
  assert.equal(events.at(-1).reason, 'hidden');
  assert.equal(a.startBehavior('eat'), false);
  V.game.S.powerSaving = false;
  V.emit('game:settings', { key: 'powerSaving', value: false });
  assert.ok(a.startBehavior('eat'));
});

test('missing animation clips retain navigation, mechanical seating and cleanup', async t => {
  const { a, events, until } = await cabin(t, { fallback: true });
  assert.ok(a.startBehavior('eat'));
  until(() => a.behavior?.phase === 'action');
  assert.equal(a.state, 'furniture');
  assert.equal(a.inst.actorAnimation.overlay, null);
  assert.equal(Math.abs(a.inst.bones.legL.rotation.x), Math.PI / 2);
  until(() => a.behavior === null);
  assert.deepEqual(events.map(e => e.phase), ['started', 'action', 'completed']);
});

// 2026-11-14：捡完以后先举手欢呼（pose 'cheer'）再回到空闲；collect() 进入「收拾沙滩」状态，沙滩空了才退出。
// 以前的假游戏 free() 一直返回这一颗（捡走以后也是），收拾状态下会一直去捡它，所以改成按沙滩上还剩什么返回
test('shell pickup stays one-shot, holds the last frame, cheers with both hands, then returns to idle', async t => {
  const { a, V, clips, speech, until } = await cabin(t);
  let claim = null, calls = 0;
  const shell = { id: 's', x: a.pos[0] + 0.65, z: a.pos[2] + 0.25, at: 0 };
  V.game = { S: { girlAuto: false }, st: { beach: [shell] }, free() { return this.st.beach.filter(b => claim !== 'girl' || b.id !== 's'); },
    claim: () => !!(claim = 'girl'), claimedBy: () => claim,
    unclaim: () => { claim = null; }, collect() { calls++; this.st.beach = []; claim = null; return { kind: { name: '测试贝壳' } }; } };
  assert.ok(a.collect('s'));
  assert.equal(a.sweeping, true, 'collect() starts the sweep state');
  until(() => a._dbg.sub === 'hold');
  assert.equal(a.inst.actorAnimation.overlayMode, 'hold');
  until(() => a._dbg.sub === 'cheer' && a._dbg.pose === 'cheer');
  assert.equal(a.state, 'collect', 'still collecting while she cheers');
  until(() => a.state === 'idle');
  assert.equal(a.sweeping, false, 'the beach is empty: the sweep is over');
  assert.equal(a._dbg.pose, 'stand');
  assert.equal(a.inst.actorAnimation.overlay, null);
  assert.equal(calls, 1);
  assert.ok(speech.some(text => text.includes('测试贝壳')));
  assert.ok(clips.some(c => c.overlay === 'main:use_mainhand'));
});

test('the actor recognizes player shell finds without interrupting desk work', async t => {
  const { a, V, speech, until } = await cabin(t);
  const collect = (by, name, category = 'collectible') => V.emit('game:collect', { by, kind: { name, category } });
  collect('girl', '自己捡的壳');
  collect('player', '旧瓶盖', 'trash');
  assert.deepEqual(speech, []);
  collect('player', '青贝壳');
  assert.match(speech.at(-1), /你.*青贝壳/);
  assert.ok(a.startBehavior('draw', { seconds: 1 }));
  collect('player', '白贝壳');
  assert.ok(a.behavior);
  assert.ok(!speech.some(text => text.includes('白贝壳')));
  until(() => a.behavior === null);
  until(() => speech.some(text => /你.*白贝壳/.test(text)), 20);
});

test('four remembered weather finds unlock one aside, regardless of collector, sale, or reload', async t => {
  const { V, speech, step } = await cabin(t);
  const st = { found: {} }; let saves = 0;
  V.game = { st, S:{girlAuto:false}, save:()=>{saves++} };
  const count = () => speech.filter(s => s === '可惜没有火鼠裘。').length;
  function discover(kind, by) {
    st.found[kind] ||= {first:10, n:0, items:[]};
    V.emit('game:collect', {by, kind:{id:kind,name:kind,category:'collectible'}, item:{id:kind}});
  }
  for (const id of ['treasure_shell','stone_bowl','jade_branch','dragon_pearl']) discover(id, 'girl');
  step(1); assert.equal(count(),0);
  discover('swallow_cowrie','girl'); step(2); assert.equal(count(),1); assert.ok(saves);
  discover('swallow_cowrie','player'); V.emit('game:start',V.game); step(18); assert.equal(count(),1);
  // An existing collection with no prior dialogue record is recognized without a new drop.
  const old = {found:{...st.found}}; delete old.found.treasure_shell; V.game.st = old;
  V.emit('game:inventory',{found:old.found}); step(15); assert.equal(count(),2);
  V.game.st = JSON.parse(JSON.stringify(old)); V.emit('game:start',V.game); step(18); assert.equal(count(),2);
});

test('a player taking the targeted shell cancels her claim and gets the first-pick response', async t => {
  const { a, V, speech } = await cabin(t);
  const item = { id: 'first', x: a.pos[0] + .65, z: a.pos[2] + .25 };
  V.game = { S: { girlAuto: false }, st: { beach: [item] }, free: () => [], claim: () => true,
    claimedBy: () => 'girl', unclaim: () => {}, collect: () => assert.fail('she must not collect the removed shell') };
  assert.ok(a.collect(item.id));
  V.game.st.beach = [];
  V.emit('game:collect', { by: 'player', item, kind: { name: '扇贝', category: 'collectible' } });
  assert.equal(a._dbg.task, null);
  assert.match(speech.at(-1), /你.*先捡/);
});
test('feeding while seated keeps the current behavior and overlays the eating arm (no interrupt)', async t => {
  const { a, clips, until, step } = await cabin(t);
  assert.equal(a.startBehavior('sea', { seconds: 8 }), true);
  until(() => a.behavior && a.behavior.phase === 'action');
  const pos = a.pos.slice();
  assert.equal(a.state, 'furniture');
  assert.equal(a.snack({ kind: 'eat', text: '好吃' }), true);
  assert.equal(a.behavior && a.behavior.kind, 'sea', 'seated snack must not cancel the behavior');
  assert.equal(a.behavior && a.behavior.phase, 'action');
  assert.ok(a.snacking, 'snacking is active');
  assert.deepEqual(a.pos, pos, 'she stays seated where she was');
  step(0.2);
  const last = clips.at(-1);
  assert.equal(last.state, 'furniture');
  assert.equal(last.overlay, 'arm:use_mainhand:eat');
});

test('drinks use a separate standing and seated pose, including rigs without a drink clip', async t => {
  for (const fallback of [false, true]) {
    const {a, clips, step, until} = await cabin(t, {fallback});
    for (const seated of [false, true]) {
      if (seated) {
        assert.ok(a.startBehavior('sea', {seconds:15}));
        until(() => a.behavior?.phase === 'action');
      }
      const rest = a.inst.bones.armR.rotation.x;
      assert.ok(a.snack({kind:'drink', seconds:3}));
      step(.8);
      const frame = clips.at(-1);
      if (a.inst.hasAnimation('arm:use_mainhand:drink')) assert.equal(frame.overlay,'arm:use_mainhand:drink');
      else { assert.ok(!frame.overlay); assert.ok(Math.abs(frame.armX-rest) > .5); }
      if (seated) assert.equal(a.behavior.kind,'sea');
      step(2.4);
      assert.equal(a.snacking,null);
    }
  }
});

test('feeding redirects a trip to the computer and poking stops typing', async t => {
  const { a, until } = await cabin(t);
  assert.ok(a.startBehavior('reply_private'));
  assert.ok(a.snack({ kind: 'eat' }));
  assert.equal(a.behavior, null);
  assert.ok(a.snacking);
  assert.equal(a.startBehavior('reply_private'), false);
  until(() => a.state === 'idle');
  assert.ok(a.startBehavior('reply_private'));
  until(() => a.behavior?.phase === 'action');
  assert.ok(a.poke());
  assert.equal(a.behavior, null);
  assert.equal(a.state, 'respond');
});

test('feeding while she is walking to read is refused without cancelling it', async t => {
  const { a } = await cabin(t);
  assert.equal(a.startBehavior('read', { seconds: 8 }), true);
  const b0 = a.behavior;
  assert.ok(b0, 'behavior started');
  assert.notEqual(b0.phase, 'action');
  assert.equal(a.snack({ kind: 'eat' }), false, 'refused while she is on her way');
  assert.deepEqual(a.behavior, b0, 'the behavior is untouched');
});
test('poking her while seated keeps the current behavior (no interrupt)', async t => {
  const { a, speech, until } = await cabin(t);
  assert.equal(a.startBehavior('sea', { seconds: 8 }), true);
  until(() => a.behavior && a.behavior.phase === 'action');
  const pos = a.pos.slice(), b = a.behavior;
  assert.ok(a.poke());
  assert.deepEqual(a.behavior, b, 'seated poke must not cancel the behavior');
  assert.deepEqual(a.pos, pos, 'she stays seated where she was');
  assert.equal(a.state, 'furniture');
  assert.ok(speech.length > 0, 'she still says something');
});

test('poking her while walking to a behavior does not cancel it', async t => {
  const { a } = await cabin(t);
  assert.equal(a.startBehavior('read', { seconds: 8 }), true);
  const b = a.behavior;
  assert.ok(b && b.phase !== 'action');
  assert.ok(a.poke());
  assert.deepEqual(a.behavior, b, 'the behavior is untouched');
});
