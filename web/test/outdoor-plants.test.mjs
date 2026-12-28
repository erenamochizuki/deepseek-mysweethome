import assert from 'node:assert/strict';
import test from 'node:test';
import { loadV3 } from '../tools/lib/v3-node.mjs';

function garden() {
  const { V3:V, window:{THREE:T, __errors} } = loadV3(
    ['03-vox','40-layout','44-furn-mc','50-scene','52-terrain','58-plants'], {three:'real'});
  const part = V.scene.parts.find(p=>p.id==='plants');
  const ctx = V.scene.ctx(new T.Group(),{});
  return { V, T, part, ctx, errors:__errors };
}
const names = ['vineSW','vineSE','vineE','creepW','creepE','palmW','palmE'];
const material = m=>Array.isArray(m.material) ? m.material[0] : m.material;

function measure(group) {
  const rows = {};
  for (const o of group.children) {
    let faces=0, calls=0;
    o.traverse(m=>{
      if (!m.isMesh) return;
      const {geometry:g, userData:d}=m;
      const n=(g.index?.count ?? g.attributes.position.count)/3;
      faces+=n;calls++;
      assert.equal(d.triTag.length,n,m.name);
      assert.equal(d.faceTags[0],o.userData.part);
      assert.equal(g.groups.reduce((sum,g)=>sum+g.count,0),n*3);
      assert.ok(d.anchor.startsWith('house2:plants:'));
      const map=material(m).map;
      if (map) {
        assert.ok(g.attributes.uv.array.every(v=>v>=0 && v<=1),m.name+' UV');
        assert.ok(map.image.data.some((a,i)=>i%4===3 && a===255),m.name+' 贴图为空');
      }
      for (const a of Object.values(g.attributes)) {
        assert.ok(a.array.every(Number.isFinite),m.name);
        assert.equal(a.count,g.attributes.position.count);
      }
    });
    rows[o.name]={faces,calls};
  }
  return rows;
}

test('小屋七组室外绿植逐组低于或等于 1000 面，保持路径、叶片动画和绘制次数',()=>{
  const {V,T,part,ctx,errors}=garden();
  const root=part.build(ctx), rows=measure(root);
  assert.deepEqual(errors,[]);
  assert.deepEqual(Object.keys(rows).sort(),[...names].sort());
  for (const [key,{faces,calls}] of Object.entries(rows)) {
    assert.ok(faces>0 && faces<=1000,key+' '+faces+' 面');
    assert.ok(calls<=(key.startsWith('palm')?5:1));
  }
  const palm=root.getObjectByName('palmW'), branches=['frond0','frond1','frond2'].map(k=>palm.getObjectByName(k));
  const trunk=palm.getObjectByName('palmW:trunk');
  assert.ok(trunk);
  const base=trunk.getWorldPosition(new T.Vector3());
  V.env={state:{wind:{speed:.9,gust:.7,dir:[1,0]}}};
  part.update(.08,1,ctx);
  assert.ok(branches.every(b=>b.rotation.z!==0));
  assert.equal(new Set(branches.map(b=>b.rotation.z)).size,3);
  assert.deepEqual(trunk.getWorldPosition(new T.Vector3()),base);
  for (const id of ['vineSW','vineSE','vineE']) {
    const vine=root.getObjectByName(id);
    assert.equal(vine.userData.onWall,id==='vineE'?'e':'s');
    const box=new T.Box3().setFromObject(vine,true);
    assert.ok(box.max.y-box.min.y>2 && (id==='vineE' ? box.max.z-box.min.z : box.max.x-box.min.x)>1,id);
  }
  const maps=new Set(), disposed=new Set();
  root.traverse(m=>{if(m.isMesh && material(m).map) maps.add(material(m).map);});
  assert.ok([...maps].reduce((n,t)=>n+t.image.data.byteLength,0)<1024*1024);
  for(const t of maps)t.addEventListener('dispose',()=>disposed.add(t));
  part.dispose(ctx);
  assert.equal(disposed.size,maps.size);
});

test('光线可穿过藤蔓空隙，叶片仍能点选，西侧爬藤贴合两级沙地',()=>{
  const {V,T,part,ctx}=garden();
  const root=part.build(ctx);
  root.updateMatrixWorld(true);
  V.parts.soloAll(root);
  const cast=(key,x,y)=>{
    const o=root.getObjectByName(key), wall=key.startsWith('vine');
    const origin=wall?new T.Vector3(x/32,(y+.5)/32,.3):new T.Vector3(x/16,1,y/16);
    const direction=wall?new T.Vector3(0,0,-1):new T.Vector3(0,-1,0);
    const ray=new T.Raycaster(o.localToWorld(origin),direction.transformDirection(o.matrixWorld),0,2);
    const hit=ray.intersectObject(o,true)[0];
    if (hit) assert.equal(V.parts.resolve(hit).path,o.userData.part);
    return hit;
  };
  // 在原布局的格子中心取点，分别验证实体叶片与空隙。
  for (const [id,leaf,hole] of [['vineSW',-17,-8],['vineSE',-13,1],['vineE',-21,-23]]) {
    assert.ok(cast(id,leaf,40),id);
    assert.equal(cast(id,hole,40),undefined,id);
  }
  assert.equal(cast('creepE',0,-39),undefined);
  const low=cast('creepW',-24,-39).point, high=cast('creepW',-20,-16).point;
  assert.ok(Math.abs(high.y-low.y-.25)<1e-6);
  for (const p of [low,high]) assert.ok(Math.abs(p.y-V.terrain.heightAt(p.x,p.z)-.075)<1e-6);
  part.dispose(ctx);
});

test('工作台绿植一览也按单件计数，模型重建后保持一致',()=>{
  const {V,errors}=garden();
  const catalog=V.models.get('plants');
  function read(){
    const model=catalog.build();
    const rows=measure(model.root.getObjectByName('plants'));
    assert.equal(model.tris,Object.values(rows).reduce((n,row)=>n+row.faces,0));
    model.dispose();
    assert.equal(V.parts.objects('绿植').length,0);
    return rows;
  }
  const rows=read();
  assert.deepEqual(errors,[]);
  assert.equal(Object.keys(rows).length,16);
  for (const [key,{faces}] of Object.entries(rows)) assert.ok(faces>0 && faces<=1000,key+' '+faces+' 面');
  assert.deepEqual(read(),rows);
});
