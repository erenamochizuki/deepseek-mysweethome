// The bakery, butcher and fish counter. Dimensions follow the snack workshop (mm).
(function (V3) {
  'use strict';
  function bread(g) {
    const {oval} = V3.snackArt;
    // Pull-apart milk bread. Each raised section has a cinched waist at the seam.
    const outline = [[-18,0],[18,0],[20,2],[20,27],[23,31],[23,36],[20,41],[13,45],
      [5,47],[-5,47],[-13,45],[-20,41],[-23,36],[-23,31],[-20,27],[-20,2]];
    const row = (z,k) => outline.map(([x,y])=>[x*k,y*k,z]);
    for (let i=0; i<3; i++) {
      const z=i*19-28.5;
      const rows = [[0,.91],[3,.975],[9,1],[16,.976],[19,i===2?.965:.91]];
      g.loft(rows.map(([s,k])=>row(z+s,k)), (j,n) =>
        j===-1 || j===4 ? 0xb96325 : n>=5 && n<=11 ?
          [0x9b4418,0xcb6826,0xe48937,0xb45119][j] : j===0?0xb46223:0xe9963e,
        {cap0:i===0,cap1:i===2});
    }
    const cut=outline.map(([x,y])=>[x*.86,y*.85+2.8,28.7]);
    cut.forEach((p,i)=>g.tri(p,cut[(i+1)%cut.length],[0,23,28.7],0xffe4a9,[0,0,1]));
    for (const [x,y,r] of [[-10,32,1.6],[3,31,.65],[8,23,1.25],[-6,25,.75],
      [11,35,.9],[-11,10,.85],[6,8,.7],[0,15,1.45],[-12,17,.7],[-1,38,1]]) {
      oval(g,x,y,28.72,r,.79*r,.13,0xe1af65,x,0,7);
    }
  }

  function egg(g) {
    const {profile,place,slab,oval} = V3.snackArt;
    // Mint paper carton with four differently coloured eggs.
    slab(g,49,49,4,9,5,0x83c3b0);
    for (const [i,c] of [0xf0bd81,0xcb8052,0xdc8d55,0xffd79d].entries()) {
      const cup=place(g,i%2?11.5:-11.5,0,i<2?-11.5:11.5);
      profile(cup,[[0,8],[1,9],[10,12]],12,0x66a596);
      profile(cup,[[12,8.8],[16,10],[21,9.4],[26,7.5],[30,4.5],[31,2.5],[31.5,.4]],14,c);
      for (const [x,y,z] of [[2,24,8.13],[-1,23,8.6],[6,20,7.25],[5,24,6.75]]) {
        oval(cup,x,y,z,.49,.6,.5,i===1?0xa15f3f:0xc9895f,0,0,6);
      }
    }
    slab(g,6,6,6,12,2,0x83c3b0);
    // Little orange sun stamped on the folded front tab.
    g.add(new THREE.BoxGeometry(16,8,1).translate(0,9,24.7),0xfff1ce);
    oval(g,0,9,25.25,3,3,.25,0xf89a34);
  }

  function meat(g) {
    const {roundedRing,place} = V3.snackArt;
    // Thick-cut pork belly with gently undulating ribbons of fat.
    const bands=[[0,0xa83c3d],[1,0xdb6664],[4,0xffdbb3],[6,0xd64c4a],
      [10,0xffe4c8],[13,0xdc6e61],[15,0xe79569],[16,0xf2a068]];
    for (let i=0;i<2;i++) {
      const piece=place(g,i?2:-2,i*16,0,1,i?.11:-.10);
      piece.loft(bands.map(([y],j)=>roundedRing(j===0||j===7?50:52,j===0||j===7?29:31,5,y)
        .map(([x,h,z])=>[x,h+(j===0||j===7?0:.85*Math.cos(.15*x+.11*z+j*.6)),z])),
        j=>bands[Math.max(0,j)][1]);
    }
  }

  function chicken(g) {
    const {oval} = V3.snackArt;
    const skew=([x,y,z])=>[.76*x-.65*y-4,.65*x+.76*y+21.69,z];
    const shape=[[-24,3],[-22,9],[-17,14],[-10,17],[-3,17],[5,14],[11,9],[18,7],[20,4]];
    const tint=[0xc05b23,0xe38637,0xed9e42,0xf5a751,0xf59c42,0xec8636,0xd36a32,0xb34c17,0xd68042];
    g.loft(shape.map(([x,r])=>V3.snackArt.ring(16,a=>skew([x,r*Math.cos(a),r*Math.sin(a)]))),
      j=>tint[Math.max(0,j)]);
    g.beam(skew([18,0,0]),skew([32,0,0]),3.8,3.5,0xffedc8,12);
    for(const y of [-3.3,3.3])oval(g,...skew([32,y,0]),4.3,4.7,4,0xfff0d1,.7);
    for(const [x,y,z,r] of [[-6,5,16,1.1],[-4,1,16.9,.75],[-12,1,16.1,.7],
      [-6,11,12.8,.7],[3,2,14.5,.82],[-2,-9,14,.75],[-2,6,-15.4,1]]) {
      oval(g,...skew([x,y,z]),r,r,r,0xad4b1d,0,0,7);
    }
  }

  function beef(g) {
    const {oval,place,leaf,line} = V3.snackArt;
    const contour = [[-30,-2],[-28,-10],[-23,-16],[-16,-19],[-6,-18],[3,-13],
      [15,-11],[25,-8],[30,-2],[29,5],[23,10],[14,14],[5,15],[-6,19],[-16,19],
      [-24,15],[-29,8]];
    const rind=[0x992d39,0xc54647,0xf59c86,0xffdeb5,0xf8c0a0,0xad282e];
    g.loft([[0,.93],[2,1],[11,1],[13,.96],[13.1,.86],[13.2,.83]]
      .map(([y,k])=>contour.map(([x,z])=>[x*k,y,z*k])),j=>rind[Math.max(0,j)]);
    const marble=points=>line(g,points.map(([x,z])=>[x,13.2,z]),.68,0xffad97);
    marble([[-12,-15],[-5,-7],[-6,-3],[0,3],[-1,7],[5,13]]);
    marble([[-6,-3],[-11,-1],[-14,-3],[-22,-1]]);
    marble([[-23,5],[-16,6],[-13,5],[-9,12]]);
    marble([[0,3],[7,0],[10,-5],[19,-5]]);
    marble([[12,11],[13,7],[18,6],[20,3]]);
    oval(g,-14,13.18,-8,3.5,.35,1.4,0xffbd9d,0,-.24);
    const herb=place(g,-12,13.4,8,.72,1.75);
    herb.beam([0,0,0],[0,1,22],.9,.45,0x467347,6);
    for(const z of [1,5,9,13])for(const s of [-1,1])leaf(herb,0,.04*z,z,10,1.6,s*.64,0x43874d);
  }

  function fish(g) {
    const {ring,oval,line} = V3.snackArt;
    const scales=[0xabcfd2,0x64bac1,0x358b9d,0x225984,0x225984,0x358b9d,0x64bac1,0xabcfd2,
      0xffd168,0xf2efcf,0xf0f3d9,0xb2d5d5,0xb2d5d5,0xf0f3d9,0xf2efcf,0xffd168];
    const body=[[-38,3],[-34,8],[-28,13],[-19,16],[-9,17],[3,15],[15,10],[24,5],[27,4]];
    g.loft(body.map(([x,r])=>ring(16,a=>[x,17+r*Math.sin(a),.66*r*Math.cos(a)])),
      (j,i)=>scales[i]);
    const fin=(a,b,c,d)=>{
      const p=[(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4];
      for(const s of [-1,1])[a,b,c,d].forEach((u,i)=>{
        g.tri([...u,0],[...[a,b,c,d][(i+1)%4],0],[...p,s*2],i%2?0xe38e36:0xffbe43,[0,0,s]);
      });
    };
    fin([21,17],[38,3],[36,12],[30,19]);
    fin([21,17],[38,32],[36,23],[30,15]);
    fin([-17,31],[-6,42],[6,37],[9,27]);
    for (const side of [-1,1]) {
      oval(g,-28,20,side*8.2,4.6,4.6,1.95,0xffefd5);
      oval(g,-28.7,20.2,side*9.6,3.4,3.4,1.3,0x182f49);
      oval(g,-29.7,21.7,side*10.8,.98,.98,.4,0xffffff);
      line(g,[[-20,23,9.7],[-18,17,10.7],[-19,12,10.1]].map(([x,y,z])=>[x,y,z*side]),.67,0x367285);
      oval(g,-8,14,side*11,8,2.9,1.34,0xf5a83c,-.34);
      for (const [x,y,z] of [[-10,22,10.6],[-3,25,9],[4,22,9],[9,25,6.3]]) {
        oval(g,x,y,side*z,1.8,1,1,0xb9ebde,0,0,7);
      }
    }
  }

  function shrimp(g) {
    const {ring,oval} = V3.snackArt;
    // A coral curl, narrowing from the peeled end to the three-leaf tail.
    const row=(a,r)=>ring(14,b=>{
      const d=18+r*Math.cos(b);
      return [d*Math.cos(a),26+d*Math.sin(a),r*Math.sin(b)];
    });
    const knots=[[-.6,2],[-.42,9],[-.19,11],[.24,11],[.32,10.7],[.73,10.5],[.81,10],
      [1.25,10],[1.36,9.4],[1.82,9.2],[1.93,8.3],[2.38,8.2],[2.49,7.8],[2.89,7.7],
      [3,7.3],[3.4,7.2],[3.51,6.4],[3.88,6.3],[4,5],[4.36,3.8]];
    g.loft(knots.map(([a,r])=>row(a,r)),(j,i)=> j<1?0xffdfba:j%2?
      0xffddb8:i>=5&&i<=8?0xffc694:i>=3&&i<=10?0xff986d:0xee5944);
    for(const [x,y,z,t] of [[4,4.461,0,-.26],[5,8,0,.12],[3,11,0,.48]]) {
      oval(g,x,y,z,12,3.4,2.5,0xe74c32,t);
    }
  }

  function tofu(g) {
    const {profile,place,slab,oval} = V3.snackArt;
    // Small celadon saucer with a double cobalt rim.
    profile(g,[[0,21],[2,25],[3,33],[4,34],[5,33],[5.1,32],[5.2,30],[5.3,29]],32,
      j=>j===3||j===5?0x1b5193:0x45a9b5);
    slab(g,37,34,24,4,2,0xffe6ab);
    for(const [x,y,z] of [[-12,19,17],[9,12,17],[10,23,17],[-5,15,17],[18.5,15,8],[18.5,24,5]]) {
      oval(g,x,y,z,.7,.6,.7,0xe6cfa6,0,0,6);
    }
    for(const [x,z,a] of [[-6,-2,.1],[0,5,.5],[4,0,-.5],[-1,-5,1]]) {
      const scallion=place(g,x,28,z,1,a);
      profile(scallion,[[0,3.3,2.4],[2,3.3,2.4],[2,2.1,1.3],[0,2.1,1.3]],12,
        j=>j===1?0x96ca56:0x368a52,null,{cap0:false,cap1:false});
    }
  }

  function dumpling_meal(g) {
    const {place,profile} = V3.snackArt;
    const pleat = 0xe3d0b0;
    for (const [x,z,scale,yaw] of [[-9,-6,.72,-.22],[9,-6,.72,.22],[-9,6,.72,.22],[9,6,.72,-.22]]) {
      const d=place(g,x,0,z,scale,yaw);
      profile(d,[[0,6.5,4.5],[1,8.5,5.8],[4,9.2,6.3],[7,7.5,5.4],[9,4.6,3.5],[10,1,1]],14,
        (j)=>[0xf0e2c4,0xf8edda,0xfff5e3,0xf1dfbd,0xe6d0ac,0xe0c9a3][Math.min(5,Math.max(0,j))]);
      d.beam([-7,6.1,0],[0,9.2,0],.8,.5,pleat);
      d.beam([0,9.2,0],[7,6.1,0],.5,.8,pleat);
      for (const px of [-4,-2,0,2,4]) d.beam([px,6.5,-2],[px*.82,8.2,0],.32,.18,pleat);
    }
  }

  function bowlMeal(g,kind){
    const {place,slab,oval,profile,line,leaf}=V3.snackArt;
    if(kind==='morning'){
      for(let i=0;i<2;i++){
        const toast=place(g,0,4*i,0,1,i?.25:-.22);
        slab(toast,22,19,4,0,3,0xb9672c);
        slab(toast,19,16,.8,3.8,2,0xffd797);
      }
      slab(place(g,1,8.5,-1,1,.55),7,6,1.5,0,1,0xffef95);
      return;
    }
    if(kind==='soup'){
      profile(g,[[0,12],[3,15],[4,15]],24,0xd79845);
      for(let z=-8;z<=8;z+=3)
        line(g,Array.from({length:14},(_,i)=>[i*1.55-10,4.5+.45*Math.cos(i),z+1.6*Math.sin(i+z)]),.65,0xffe5a0);
      for(const a of [-.7,.2,1.2])leaf(g,-6,5,-5,11,3,a,0x68ac42);
      return;
    }
    oval(g,0,1,0,15,4,15,0xfff6df);
    for(let i=0;i<11;i++){
      const a=i*2.4,r=Math.sqrt(i)*3.6;
      const topping=i%2?0xffc435:kind==='tomato'?0xe44529:kind==='oyako'?0xae5b29:0x6f9f41;
      oval(g,r*Math.cos(a),5.5-r*.16,r*Math.sin(a),3.9,2.8,3,topping,.2,a,8);
    }
    for(const x of [-6,0,6])leaf(g,x,7,-2,5,1.3,x,0x499537);
  }
  Object.assign(V3.pantryArt.draw,{bread,egg,meat,chicken,beef,fish,shrimp,tofu,dumpling_meal});
  for(const kind of ['morning','soup','tomato','oyako','other'])V3.pantryArt.draw[kind+'_meal']=g=>bowlMeal(g,kind);
})(window.V3);
