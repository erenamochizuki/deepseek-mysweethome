// 小鲸鱼的工具（58-cabin-tools + 69-sand-tray 的 sand_tray）：看、摆、挪、拿走、清空；结果给文字（草图）+ 存档 by 'girl'；桥接用 connect 接进来。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadV3 } from '../tools/lib/v3-node.mjs';

const KINDS = [
  { id: 'scallop', name: '扇贝', rarity: 'common', size: 0.13 },
  { id: 'pearl', name: '珍珠贝', rarity: 'rare', size: 0.12 },
];
async function page() {
  const mem = new Map();
  const localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const h = loadV3(['58-inventory-rules', '58-cabin-tools'], { three: 'real', globals: { localStorage, document: { addEventListener() {}, querySelector: () => null, hidden: false } } });
  const V3 = h.V3, events = [];
  V3.shells = { KINDS };
  V3.scene = { part() {} };
  V3.hud = { toast() {}, iconPx: (n) => n };
  V3.game = { kinds: () => KINDS, kind: (id) => KINDS.find((k) => k.id === id) || null, hosted: true };
  V3.on('game:cabin-event', (e) => events.push(e));
  h.load(['59-cabin-inventory', '69-sand-tray']);
  const I = V3.cabinInventory;
  await I.start({});
  for (const [id, kind, size, pat] of [['s1', 'scallop', 160, 'plain'], ['s2', 'scallop', 100, 'iris'], ['p1', 'pearl', 130, 'plain']]) {
    await I.perform({ op: 'collect', id, kind, at: 1, category: 'collectible', size, pat });
  }
  return { V3, I, events, h };
}

test('the registry lists sand_tray with a JSON schema', async () => {
  const { V3 } = await page();
  const t = V3.cabinTools.list().find((x) => x.name === 'sand_tray');
  assert.ok(t);
  assert.deepEqual(t.parameters.required, ['action']);
  assert.deepEqual(t.parameters.properties.action.enum, ['look', 'apply']);
  assert.ok(JSON.parse(JSON.stringify(t.parameters)), 'schema is plain JSON');
});

test('look, then apply: she places, moves and removes; saved as hers with the conversation id', async () => {
  const { V3, I, events } = await page();
  const look = await V3.cabinTools.call('sand_tray', { action: 'look', image: false });
  assert.equal(look.ok, true);
  assert.match(look.text, /现在摆着 0 \/ 80 枚/);
  assert.match(look.text, /scallop（扇贝）× 2，100–160 mm，其中稀有花纹 1 枚/);
  const r = await V3.cabinTools.call('sand_tray', { action: 'apply', image: false, ops: [
    { op: 'place', kind: '扇贝', x: -10, z: 0, ry: 90 },
    { op: 'place', kind: 'scallop', prefer: 'rare', x: 10, z: 0 },
    { op: 'place', kind: 'pearl', x: 99, z: 5 },
    { op: 'place', kind: 'pearl', x: 0, z: 0 },
    { op: 'move', uid: 's1', z: -12, flip: true },
    { op: 'remove', uid: 's2' },
    { op: 'place', kind: 'octopus', x: 0, z: 0 },
  ] }, { via: 'chat-42' });
  assert.equal(r.result.saved, true);
  assert.equal(r.ok, false, 'some steps failed');
  assert.deepEqual(r.result.results.map((x) => x.ok ? 'ok' : x.error), ['ok', 'ok', 'ok', 'none_free', 'ok', 'ok', 'unknown_kind']);
  assert.equal(r.result.results[0].uid, 's1', 'biggest scallop by default');
  assert.equal(r.result.results[1].uid, 's2', 'rare pattern when asked');
  assert.equal(r.result.results[2].clamped, true);
  const tray = I.data.inventory.tray.items;
  assert.deepEqual(tray.map((t) => t.uid).sort(), ['p1', 's1']);
  const s1 = tray.find((t) => t.uid === 's1');
  assert.deepEqual([s1.x, s1.z, s1.flip], [-10, -12, true]);
  assert.ok(Math.abs(s1.ry - Math.PI / 2) < 1e-3);
  assert.equal(tray.find((t) => t.uid === 'p1').x, 44, 'clamped inside the tray');
  assert.match(r.text, /4\. place 失败：这一种没有空闲的了/);
  assert.match(r.text, /俯视草图/);
  assert.match(r.text, /A=扇贝/);
  const ev = events.find((e) => e.type === 'tray_arrange');
  assert.equal(ev.detail.via, 'chat-42'); assert.equal(ev.detail.by, 'girl');
  // 摆在沙盘里的不能卖
  const sell = await I.perform({ op: 'sell', id: 'sell-x', uids: ['s1'] });
  assert.equal(sell.ok, false);
});

test('a plan with no successful step saves nothing; clear empties the tray', async () => {
  const { V3, I } = await page();
  const rev = I.data.rev;
  const bad = await V3.cabinTools.call('sand_tray', { action: 'apply', image: false, ops: [{ op: 'move', uid: 'nope' }] });
  assert.equal(bad.result.saved, false);
  assert.equal(I.data.rev, rev);
  await V3.cabinTools.call('sand_tray', { action: 'apply', image: false, ops: [{ op: 'place', kind: 'pearl', x: 0, z: 0 }] });
  assert.equal(I.data.inventory.tray.items.length, 1);
  await V3.cabinTools.call('sand_tray', { action: 'apply', image: false, ops: [{ op: 'clear' }] });
  assert.equal(I.data.inventory.tray.items.length, 0);
  const unknown = await V3.cabinTools.call('nope', {});
  assert.equal(unknown.ok, false); assert.equal(unknown.error, 'unknown_tool');
});

test('a bridge can plug in a transport; each call is answered on the same call id', async () => {
  const { V3 } = await page();
  const replies = [];
  let served = false;
  const done = new Promise((resolve) => {
    V3.cabinTools.connect({
      next: async () => { if (served) return new Promise(() => {}); served = true; return { callId: 'c-1', name: 'sand_tray', args: { action: 'look', image: false }, via: 'chat-7' }; },
      reply: async (id, result) => { replies.push([id, result]); resolve(); },
    });
  });
  await done;
  V3.cabinTools.disconnect();
  assert.equal(replies[0][0], 'c-1');
  assert.equal(replies[0][1].ok, true);
  assert.match(replies[0][1].text, /沙盘展示盒/);
});

test('window_sill preserves other shells, enforces exclusive ownership, and supports selective return', async () => {
  const {V3,I}=await page();
  const run=(name,ops)=>V3.cabinTools.call(name,{action:'apply',ops,share:false,image:false});
  const result=await run('window_sill',[{op:'place',uid:'s1',x:-15,z:-8},{op:'place',uid:'s2',x:40,z:14}]);
  assert.equal(result.ok,true);
  assert.equal(I.data.inventory.placements['loft-window'].by,'girl');
  assert.equal((await run('sand_tray',[{op:'place',uid:'s1',x:1,z:2}])).ok,false);
  await run('window_sill',[{op:'move',uid:'s2',x:25,z:-3,ry:90,flip:true},{op:'remove',uid:'s1'}]);
  assert.deepEqual(V3.sandTray.items('sill'),[{uid:'s2',x:25,z:-3,ry:1.571,flip:true}]);
  assert.equal((await run('sand_tray',[{op:'place',uid:'s1',x:1,z:2}])).ok,true);
});

async function leisurePage() {
  const p=await page(), {V3,h,I}=p;
  p.now=Date.now(); p.allowed=true; p.photos=[]; p.calls=[];
  h.window.Date={now:()=>p.now};
  h.load(['68-shell-controls']);
  V3.store={get:()=>0,set(){}};
  V3.game.auto=true;V3.game.S={};V3.game.st={};
  V3.shellDecor={slots:()=>[{id:'loft-window',position:[5,6,6],approach:[5,6,7]}]};
  V3.sandTray.spot=()=>({position:[1,2,2],approach:[1,2,3]});
  V3.sandTray.offerPhoto=key=>p.photos.push([key,I.data.inventory[key].items.length]);
  V3.sandTray.snapshot=({surface})=>'fixture-'+surface;
  V3.backgroundPaused=()=>false;
  h.window.__cabinBridge={api:{shellAutoAllowed:async()=>p.allowed,planShells:async(...args)=>{
    p.calls.push(args);return p.plan;
  }}};
  return p;
}
test('only a leisure visit can arrange, one plan moves or adds multiple shells and offers a single photo per board',async()=>{
  const p=await leisurePage(), {V3,I}=p, tray=V3.sandTray;
  V3.actor={state:'idle'};
  V3.emit('ready'); p.now+=3601000;
  assert.equal(V3.shellControls.consider(),false);
  assert.equal(p.calls.length,0);
  assert.deepEqual(tray.leisureSpot('sill').approach,[5,6,7]);
  assert.deepEqual(tray.leisureSpot('tray').approach,[1,2,3]);
  p.plan={idea:'一对翅膀',steps:[[1,-15,0,10,false],[2,15,0,350,true]]};
  const first=await tray.design('sill',()=>true);
  assert.equal(first.idea,p.plan.idea);assert.equal(I.data.inventory.sill.items.length,2);
  assert.equal(p.calls[0][1],'fixture-sill');assert.match(p.calls[0][2],/扇贝/);
  assert.equal(tray.leisureSpot('sill'),null);
  assert.ok(tray.leisureSpot('tray'));
  const start=p.now; p.now+=90000;
  p.plan={steps:[[1,6,5,30,false]]};
  assert.ok(await tray.design('tray',()=>true));
  assert.equal(V3.game.st.decorUntil.sill,start+3600000);
  assert.equal(V3.game.st.decorUntil.tray,p.now+3600000);
  p.now=start+3600000;
  assert.equal(tray.leisureSpot('tray'),null);
  assert.ok(tray.leisureSpot('sill'));
  const before=tray.items('sill');
  p.plan={steps:[[1,-22,0,45,true]]};
  await tray.design('sill',()=>true);
  assert.equal(tray.items('sill')[0].uid,before[0].uid);
  assert.equal(tray.items('sill')[0].x,-22);
  assert.deepEqual(tray.items('sill')[1],before[1]);
  assert.deepEqual(p.photos,[['sill',2],['tray',1],['sill',2]]);
});
test('stale plans, interruptions, repeated ids and out-of-stock plans never partially apply',async()=>{
  const p=await leisurePage(), {V3,h}=p, tray=V3.sandTray;
  for(const steps of [null,[[1,0,0,0,false],[1,3,0,0,true]],[[1,0,0,0,false],[10,0,0,0,false]],[[1,100,0,0,true]]]){
    p.plan={steps};p.now+=3601000;
    assert.equal(await tray.design('sill',()=>true),null);
    assert.deepEqual(tray.items('sill'),[]);
  }
  p.now+=3601000;
  let active=true;
  h.window.__cabinBridge.api.planShells=async()=>{active=false;return {steps:[[1,0,0,0,false]]};};
  assert.equal(await tray.design('sill',()=>active),null);
  assert.deepEqual(tray.items('sill'),[]);
  V3.game.S.sillChance=0;
  assert.equal(tray.leisureSpot('sill'),null);
  p.now+=3601000; V3.game.S.sillChance=1;
  h.window.__cabinBridge.api.planShells=async()=>{
    assert.ok((await V3.shellControls.place('scallop','loft-window','player','s2')).ok);
    return {steps:[[1,0,0,0,false]]};
  };
  assert.equal(await tray.design('sill',()=>true),null);
  assert.deepEqual(tray.items('sill').map(t=>t.uid),['s2']);
  assert.equal(p.photos.length,0);
  V3.game.S.trayChance=0;
  assert.ok((await V3.shellControls.place('scallop','tray','player','s1')).ok);
  assert.equal(V3.game.st.decorUntil.tray,p.now+900000);
});

test('同种贝壳按实例比较，区分换位置、翻面、收回、原样保留和新增',async()=>{
  const {V3}=await page(), at=(uid,x)=>({uid,x,z:0,ry:0});
  const old=[at('s1',-10),at('p1',10)];
  const diff = V3.sandTray.compareShells(old,[at('s1',-10),at('s2',20)]);
  assert.deepEqual([diff.before,diff.after,diff.unchanged],[2,2,1]);
  assert.equal(diff.added[0][0],'扇贝');
  assert.equal(diff.added[0][1][0],20);
  assert.equal(diff.removed[0][0],'珍珠贝');
  const moved = V3.sandTray.compareShells(old,[{...old[0],flip:true},at('p1',15)]);
  assert.equal(moved.added.length,0);
  assert.equal(moved.adjusted.length,2);
  assert.equal(moved.adjusted[0][2][3],true);
  assert.equal(moved.adjusted[1][1][0],10);
  assert.equal(moved.adjusted[1][2][0],15);
});

test('拉闸时不出发，走到一半拉闸不落盘，不排队晒图，桥接失联也暂停',async()=>{
  const p=await leisurePage(), {V3,I,h}=p;
  p.allowed=false;
  assert.equal(await V3.sandTray.autoAllowed(),false);
  assert.equal(await V3.sandTray.design('sill',()=>true),null);
  assert.equal(p.calls.length,0);
  p.allowed=true;
  assert.equal(await V3.sandTray.autoAllowed(),true);
  h.window.__cabinBridge.api.planShells=async()=>{
    p.allowed=false;return {steps:[[1,0,0,0,false]]};
  };
  assert.equal(await V3.sandTray.design('sill',()=>true),null);
  assert.equal(p.photos.length,0);
  assert.equal(I.data.inventory.sill.items.length,0);
  for(const name of ['window_sill','sand_tray']){
    const result=await V3.cabinTools.call(name,{action:'apply',ops:[{op:'place',uid:'s1',x:0,z:0}],image:false});
    assert.equal(result.error,'shell_paused');
  }
  I.remote=true;
  h.window.__cabinBridge.api={};
  assert.equal(await V3.sandTray.autoAllowed(),false);
  h.window.__cabinBridge.api.shellAutoAllowed=async()=>{throw Error('offline');};
  assert.equal(await V3.sandTray.autoAllowed(),false);
  assert.equal(I.data.inventory.tray.items.length,0);
});
