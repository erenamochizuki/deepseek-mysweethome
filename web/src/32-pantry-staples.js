// The market's dry goods and condiments. All seals and motifs are geometry,
// so the same mesh works in the thumbnail and when inspected up close.
(function (V3) {
  'use strict';
  const cream=0xfff4d6, paper=0xfffbed, red=0xc83c37, navy=0x234568, gold=0xeeb649;
  const each=(n,fn)=>{for(let i=0;i<n;i++)fn(i*2*Math.PI/n,i);};
  function boxRows(g,rows,paint) {
    g.loft(rows.map(([y,w,d,r])=>V3.snackArt.roundedRing(w,d,r,y)),paint);
  }
  // Shallow enamel medallions, read from the positive Z side.
  function stamp(g,x,y,z,w,h,colour,angle=0,depth=.45) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const loop=zz=>Array.from({length:20},(_,i)=>{
      const t=i*Math.PI/10,dx=w*Math.cos(t),dy=h*Math.sin(t);
      return [x+dx*c-dy*s,y+dx*s+dy*c,zz];
    });
    g.loft([loop(z-depth),loop(z)],()=>colour);
  }
  function rice(g) {
    const {profile,oval,line}=V3.snackArt;
    const teal=0x207461, string=0xb86535;
    // Gathered cotton sack, rolled lip, and knotted binding.
    boxRows(g,[[0,86,63,17],[7,98,72,18],[16,102,74,18],[19,103,75,18],
      [65,103,75,18],[79,96,72,19],[99,43,34,16],[102,38,31,14]],
      (j,i)=>j<1?teal:j===2?gold:i%4===3?cream:0xeac995);
    const folds=[[100,18,15],[112,29,21],[122,35,23],[122,31,19],[112,24,14],[105,14,10]]
      .map(([y,w,d],j)=>V3.snackArt.ring(30,a=>{
        const fold=1+Math.cos(a*10)*.083;
        return [w*Math.cos(a)*fold,y+Math.sin(a*3)*Math.min(j,2),d*Math.sin(a)*fold];
      }));
    const inside=folds[5];
    for(let j=0;j<5;j++)for(let k=0;k<30;k++){
      const a=folds[j],b=folds[j+1],next=(k+1)%30;
      g.quad(a[k],b[k],b[next],a[next],[0xf0d398,0xe0ae6b,teal,0xbf8347,0x8f522e][j]);
      if(j===4)g.tri([0,102,0],inside[next],inside[k],0x884725);
    }
    profile(g,[[97,23,19],[100,24,20],[102,21,18],[105,24,20],[107,21,18]],24,string);
    for(const s of [-1,1]){
      const pts=[];
      each(14,a=>pts.push([s*(1-Math.cos(a))*10,102+6*Math.sin(a)+4*(1-Math.cos(a)),20+Math.sin(a)]));
      line(g,[...pts,pts[0]],1.9,red);
      line(g,[[0,102,21],[s*9,96,24],[s*12,85,33]],2,red);
    }
    oval(g,0,102,22,5,5,4,red);
    stamp(g,0,44,38.5,27,27,teal,0,1.4);
    stamp(g,0,44,39,24,24,cream);
    stamp(g,0,50,39.5,18,16,0xeb7351);
    stamp(g,0,46,40,17,11,paper);
    stamp(g,0,31,40,9,2,navy);
    for(let i=0;i<10;i++){
      const pt=a=>[19*Math.cos(a),45-14*Math.sin(a),40.6];
      g.tri([0,45,40.6],pt(i*Math.PI/10),pt((i+1)*Math.PI/10),navy,[0,0,1]);
    }
    line(g,[[-19,44,41],[19,44,41]],1.3,gold);
  }
  function noodle(g) {
    const {place,profile,slab}=V3.snackArt;
    // Two uneven bundles of hand cut noodles held in patterned paper sleeves.
    for(const s of [-1,1]){
      const q=place(g,s*21,0,-s*6,1,-s*.09);
      const h=s>0?125:136, wrap=s>0?red:navy;
      const cols=[0xf9d589,0xf9e2a6,0xe4b065,cream];
      for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)if(i*i+j*j<=10){
        const x=i*5.5,z=j*5.5;
        profile(q,[[0,2.72,2.72,x,z],[h+Math.sin(i*48+j*12)*3,2.72,2.72,x,z]],6,cols[(i+2*j+12)%4]);
      }
      profile(q,[[24,21],[28,21],[31,21],[81,21],[84,21],[88,21]],24,
        j=>j===0||j===4?gold:j===2?wrap:cream);
      stamp(q,0,57,22,12,17,cream,0,5);
      // Circular crest: rising sun over the ocean.
      stamp(q,0,60,22.5,7,7,red);
      for(let i=0;i<3;i++)slab(place(q,0,0,22.6),15-i*3,1.2,1.8,55-3*i,.55,navy);
    }
  }
  function milk(g) {
    const blue=0x409ace, ink=0x303745;
    boxRows(g,[[0,65,55,2],[4,69,59,2],[15,69,59,2],[19,69,59,2],[81,69,59,2],
      [89,69,59,2],[112,69,4,1],[120,69,4,1]],
      (j,i)=>j===3?paper:j===5?(i===3?0x8ad6f5:blue):j===2?0x86d9e8:blue);
    for(const s of [-1,1]){
      g.tri([s*34.65,89,-27],[s*34.65,89,27],[s*34.65,111,0],paper,[s,0,0]);
      g.tri([s*34.8,89,-16],[s*34.8,89,16],[s*34.8,101,0],blue,[s,0,0]);
    }
    stamp(g,0,50,30,27,27,blue);
    // Dairy's cow insignia.
    for(const s of [-1,1]){
      stamp(g,s*13,66,30.5,3,7,gold,-s*.44);
      stamp(g,s*19,58,30.5,9,5,ink,s*.41);
    }
    stamp(g,0,49,31,17,18,paper);
    stamp(g,9,55,31.5,8,10,ink,.35);
    for(const s of [-1,1])stamp(g,s*8,52,32,2.4,3,s<0?ink:paper,0,.9);
    stamp(g,8,52,32.5,1.6,2,ink);
    stamp(g,0,40,32,16,9,0xf29588);
    for(const s of [-1,1])stamp(g,s*6,41,32.5,1.8,2.2,ink);
  }
  function flour(g) {
    const {slab,line}=V3.snackArt;
    const kraft=0xd09b61, dark=0x9c6139, green=0x246e65;
    boxRows(g,[[0,71,50,4],[9,82,56,6],[19,82,56,6],[82,82,56,6],
      [94,80,32,4],[103,81,8,2]],(j,i)=>j===1?green:i%4===3?kraft:0xc48a55);
    for(let i=0;i<2;i++)slab(g,83,16,7,100+7*i,3,i?0xe0b77d:dark,1.5);
    slab(g,14,18,16,99,3,green);
    slab(g,15,19,3,108,3,gold);
    stamp(g,0,52,28.5,31,31,cream);
    stamp(g,0,52,29,27,27,green);
    line(g,[[0,30,30],[0,65,30]],1.3,cream);
    for(const s of [-1,1])for(let i=0;i<4;i++)
      stamp(g,s*7,41+7*i,30,7,3.5,i===3?cream:gold,s*.63);
    stamp(g,0,68,30,3.5,7,cream);
  }
  function sugar(g) {
    const {profile,oval}=V3.snackArt;
    const pink=0xe47e8d, blush=0xffb8b4;
    // Scalloped porcelain sugar pot with a strawberry finial.
    profile(g,[[0,32],[5,34],[12,43],[22,49],[39,50],[53,44],[56,43]],36,
      (j,i)=>j===0||j===5?gold:j===1?pink:i%4<2?blush:0xffd6c7);
    profile(g,[[56,42],[58,47],[61,47],[64,45],[69,34],[73,16],[75,10]],32,
      j=>j===1?gold:j===2?cream:pink);
    oval(g,0,82,0,11,11,11,red);
    each(5,a=>oval(g,5*Math.sin(a),92,5*Math.cos(a),3,2,7,0x3c8563,0,a,8));
    stamp(g,0,34,51,20,19,cream,0,6);
    for(const s of [-1,1])stamp(g,s*5,37,51.5,7,10,red,-s*.63);
    g.tri([-10,36,51.7],[10,36,51.7],[0,23,51.7],red,[0,0,1]);
  }
  function salt(g) {
    const {profile,line,place}=V3.snackArt;
    profile(g,[[0,29],[4,34],[9,34],[13,33],[57,29],[62,27],[67,23],[69,22]],
      16,j=>j===1||j===4?navy:j===2?0x77c9da:paper);
    profile(g,[[68,23],[71,27],[76,27],[83,23],[87,18]],24,
      (j,i)=>j===1?(i%2?navy:0x32648a):j===2?0x518ab1:0x91bccc);
    const hole=q=>profile(q,[[87.1,2.6],[87.5,2.5]],10,navy);
    hole(g);
    each(6,a=>hole(place(g,10*Math.cos(a),0,10*Math.sin(a))));
    stamp(g,0,35,33,18,19,navy,0,9);
    each(6,a=>{
      const pt=(l,w)=>[l*Math.cos(a)-w*Math.sin(a),35+l*Math.sin(a)+w*Math.cos(a),33.8];
      line(g,[pt(0,0),pt(15,0)],1.35,paper);
      line(g,[pt(11,4),pt(7,0),pt(11,-4)],1.1,0x8fdfef);
    });
  }
  function oil(g) {
    const {profile,line}=V3.snackArt;
    const olive=0x356138, amber=0xe39423;
    profile(g,[[0,22],[5,27],[11,27],[14,26],[60,26],[64,27],[69,26],[79,18],
      [87,12],[110,12],[114,14]],20,(j,i)=>j===1||j===4?0xc77f27:i===6?0xffdf6a:amber);
    profile(g,[[16,26.6],[19,26.6],[55,26.6],[58,26.6]],24,j=>j===1?olive:cream);
    const handle=[[10,104,0],[24,104,0],[33,97,0],[33,83,0],[21,70,0]];
    line(g,handle,4.5,amber,8);
    for(const p of handle.slice(1,-1))V3.snackArt.oval(g,...p,4.5,4.5,4.5,amber,0,0,8);
    profile(g,[[108,14],[111,15],[114,15],[126,15],[128,13]],32,
      (j,i)=>j===1?gold:j===2&&i%2?0x4a8543:olive);
    stamp(g,0,37,27.3,16,16,olive,0,8);
    each(10,a=>stamp(g,11*Math.cos(a),37+11*Math.sin(a),27.8,6.5,3.5,0xffd344,a));
    stamp(g,0,37,28.4,7,7,0xa05322);
  }
  function sauce(g) {
    const {profile}=V3.snackArt;
    const soy=0x422122;
    profile(g,[[0,32],[4,37],[10,38],[53,32],[67,28],[79,19],[87,16]],
      20,(j,i)=>j===1?0x291a22:i===6?0x733f32:soy);
    profile(g,[[13,38.5],[16,38],[52,33],[55,32.8]],24,j=>j===1?cream:gold);
    profile(g,[[81,19],[86,19],[88,20],[92,23],[100,23],[105,19],[106,10]],
      24,j=>j===1?gold:j===3?0xe9412c:red);
    // Two opposed lips on a vermilion pourer.
    for(const s of [-1,1]){
      const a=[s*17,94,0], b=[s*36,101,0];
      g.beam(a,b,8,5,red,10);
      g.beam(b,[s*36.4,101.15,0],3,3,soy,10);
    }
    stamp(g,0,34,38.6,17,19,red,0,9);
    for(const s of [-1,1])stamp(g,s*6,29,39.1,6,4,gold,-s*.48);
    stamp(g,0,40,39.1,6,7,cream);
  }
  Object.assign(V3.pantryArt.draw,{rice,noodle,milk,flour,sugar,salt,oil,sauce});
})(window.V3);
