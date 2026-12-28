import test from 'node:test';
import assert from 'node:assert/strict';
import { loadV3 } from '../tools/lib/v3-node.mjs';

const daisy = 'claude_star_daisy';
async function cabin(remote = {}) {
  const storage = new Map(), document = { addEventListener() {}, querySelector() {}, hidden:false };
  const h = loadV3(['03-vox','30-shells','31-moon-treasures','31-washup-catalog','58-inventory-rules',
    '59-cabin-inventory','60-game','64-shore'], {three:'real', document, globals:{
    localStorage:{ getItem:k=>storage.get(k) ?? null, setItem:(k,v)=>storage.set(k,v) }, ...remote,
  }});
  const { V3:V, window:{THREE:T} } = h;
  let part;
  V.scene = {part:def=>{part=def;}};
  V.R = {camera:new T.PerspectiveCamera(30,1.6,.02,400), ctl:{dist:43}};
  V.hud = {modalOpen:()=>false,pulse(){}};
  h.load(['65-dot-cloud']);
  V.game.live = V.game.hosted = true;
  const I = V.cabinInventory;
  assert.equal(await I.start(),true,I.error);
  const ctx = {state:{floor:'all'}}, root = part.build(ctx);
  const step = dt=>part.update(dt,0,ctx);
  const click = ()=>V.shore.act('dotCloud',root);
  // shore.act 只同步返回是否命中，必须等实际的库存异步操作结束才能检查结果。
  const collect = () => new Promise(resolve=>{
    V.hud.toast=resolve;
    assert.ok(click());
    assert.equal(click(),false);
  });
  return { I, V, ctx, step, root, document, collect, click, dispose:()=>part.dispose(ctx) };
}

test('Dot 云含双眼不超过 1000 面，只在外观前台经过，错过不发奖', async () => {
  const {I,V,ctx,root,step,document,click,dispose} = await cabin();
  step(119); assert.ok(!root.visible);
  document.hidden = true; step(1000); document.hidden = false;
  ctx.state.floor='loft'; step(1000); ctx.state.floor='all';
  V.game.S.dotCloud=false; step(1000); V.game.S.dotCloud=true;
  step(.1); assert.equal(root.visible,false); assert.equal(click(),false);
  assert.equal(root.children.length,0);
  step(182); assert.ok(root.visible);
  let faces=0;
  root.traverse(m=>{if(m.isMesh) faces+=(m.geometry.index?.count ?? m.geometry.attributes.position.count)/3;});
  assert.equal(root.children[0].children.length,2);
  assert.ok(faces>0 && faces<=1000,'整朵云 '+faces+' 面');
  const x = ()=>root.position.clone().project(V.R.camera).x;
  assert.ok(x() < -1); step(27); assert.ok(Math.abs(x())<1e-6);
  document.hidden=true; step(56); assert.equal(click(),false);
  document.hidden=false; step(26); assert.ok(x()>1);
  step(1); assert.ok(!root.visible); assert.equal(click(),false);
  assert.equal(I.data.rev,0);
  step(479); assert.ok(!root.visible);
  step(482); assert.ok(root.visible);
  dispose(); assert.equal(click(),false);
});

test('连续点击和已落盘但回执丢失后的重试只领一份，重试不换奖', async () => {
  const {I,V,step,click,collect} = await cabin();
  V.game.rnd=()=>.04;
  step(301);step(27);
  const requests=[], perform=I.perform;
  I.perform=async op=>{
    requests.push({...op});
    const result=await perform(op);
    return requests.length===1 ? {ok:false,error:'回执丢失'} : result;
  };
  assert.equal(await collect(),'回执丢失');
  V.game.rnd=()=>.89;
  assert.match(await collect(),/已收好/);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(requests.length,2);
  assert.equal(I.data.rev,1);
  assert.equal(I.data.inventory.garden.seeds[daisy],1);
  assert.equal(click(),false);
  step(1);assert.equal(click(),false);
});

test('旧花盆服务不生成或提交星瓣菊，原有种子可用，更新目录后恢复', async () => {
  let listed='', reads=0;
  const sent=[];
  const {V3:{inventoryRules:R}}=loadV3(['58-inventory-rules']);
  const state=R.freshState();
  const fetch=async (_,opts)=>{
    if (opts.body) {
      const op=JSON.parse(opts.body);sent.push(op);
      R.apply(state,R.parseCommand(op)); state.rev++;
    } else reads++;
    return {ok:true,headers:{get:key=>key==='X-Cabin-Seeds'?listed:null},json:async()=>({ok:true,...structuredClone(state)})};
  };
  const {I,V,step,collect}=await cabin({fetch,__CABIN_LOCAL_INVENTORY:true});
  assert.equal(reads,1);
  assert.equal(I.gardenSeeds().length,5);
  const cmd = {op:'collect',id:'new-seed',kind:daisy,category:'seed',at:5};
  const inv=R.freshState();
  R.apply(inv,R.parseCommand(cmd));
  for (const request of [I.perform(cmd),I.perform({op:'garden_plant',id:'sow',kind:daisy}),I.restore(R.exportData(inv.inventory))]){
    const result=await request;
    assert.equal(result.code,'old_server');assert.match(result.error,/升级/);
  }
  assert.equal(sent.length,0);
  V.game.rnd=()=>.02;
  step(301);step(25);await collect();
  assert.equal(sent[0].kind,'beach_morning_glory');
  listed=V.washupCatalog.seeds.map(k=>k.id).join(',');
  await I.refresh();assert.equal(I.gardenSeeds().length,6);
  assert.ok((await I.perform(cmd)).ok);
  assert.equal(I.data.inventory.garden.seeds[daisy],1);
});
