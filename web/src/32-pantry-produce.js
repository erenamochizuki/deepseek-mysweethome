// Fresh produce. The snack workshop is available once all art modules have loaded.
(function(V3){
  'use strict';
  // Bake a local tilt into the vertices, keeping each assembled item a single mesh.
  function tilt(g,angle,draw){
    const c=Math.cos(angle),s=Math.sin(angle);
    const rotate=([x,y,z])=>[x*c-y*s,x*s+y*c,z];
    draw({
      loft:(rows,col,o)=>g.loft(rows.map(row=>row.map(rotate)),col,o),
      beam:(a,b,...rest)=>g.beam(rotate(a),rotate(b),...rest),
      quad:(a,b,d,e,col,n)=>g.quad(rotate(a),rotate(b),rotate(d),rotate(e),col,n&&rotate(n))
    });
  }
  // Fold each leaf along its vein, with a separate underside for the orbit view.
  function blade(g,rows,green,tip){
    const {mix}=V3.snackArt;
    const strips=rows.map(([y,z,w,curl,x=0])=>[[x-w,y,z],[x,y,z+curl],[x+w,y,z]]);
    for(let j=1;j<rows.length;j++){
      const low=strips[j-1],high=strips[j];
      for(let i=0;i<2;i++){
        const tint=mix(green,tip,(j-.8+i*.7)/rows.length);
        const [a,b,c,d]=[low[i],low[i+1],high[i+1],high[i]];
        g.quad(a,b,c,d,tint);
        g.quad(d,c,b,a,mix(tint,0x558238,.22));
      }
    }
  }
  function tomato(g){
    const {place,profile,mix,oval,ring}=V3.snackArt;
    profile(g,[[0,12],[3,22],[10,31],[20,36],[30,37],[41,34],[49,27],[54,18],[54.5,9],[55,3]],30,
      (j,i)=>mix(0xb92226,0xff5b31,.16+.055*j+.14*Math.cos(i*1.05)),
      ([x,y,z],a,i,j)=>{
        const lobe=Math.cos(a*5+.5),k=1+.036*lobe;
        return [x*k,y+(j>5&&j<8?1.3*lobe:0)+(j>7?1.25:0),z*k];
      });
    ring(6,(a,i)=>{
      const h=place(g,0,55,0,i%2?.84:1,a+.18);
      blade(h,[[0,0,3,0],[4.4,8,6,.8],[3,16,3,.7],[i%2?6:-2,26,0,.1,3]],0x296243,0x9db634);
    });
    g.beam([0,54,0],[-5,67,-1],3.6,2.2,0x52823d);
    oval(g,-9,42,31.2,3.5,2.4,1.3,0xffc09c,.48,-.25);
    oval(g,-13,37,32,1.5,1.6,1.1,0xff9160);
  }
  function apple(g){
    const {place,profile,mix,oval,hash}=V3.snackArt;
    profile(g,[[0,14],[4,22],[13,28],[26,34],[41,36],[53,33],[62,26],[66,14],[66.6,5]],25,
      (j,i)=>mix(0x991533,0xff5457,.08+.43*hash(i,0)+.11*Math.sin(i*.6)+.03*j),
      ([x,y,z],a,i,j)=>[x,y+(j===7?1.4*Math.cos(a*5):j===8?1:0),z]);
    g.beam([0,65,0],[4,82,-3],2.5,1.65,0x6e3b24);
    const leaf=place(g,2,73,-2,1,-1.43);
    blade(leaf,[[0,0,0,0],[7,8,8,1],[11,18,12,2],[12,26,8,1],[14,35,0,0]],0x23542b,0x78ad23);
    leaf.beam([0,0,0],[0,10,21],1,.3,0xbed850);
    oval(g,-10,48,32.65,3,6,1.6,0xffbcaa,-.4,-.3);
    oval(g,-7,55,30.7,1.7,2,1,0xffddbd);
  }
  function greens(g){
    const {profile,place,ring,line}=V3.snackArt;
    profile(g,[[0,9],[5,14],[16,12],[35,8]],12,0xd3e38a);
    for(const layer of [0,1])ring(5,(a,i)=>{
      const outer=layer===1;
      const h=place(g,0,0,0,.93+.10*Math.sin(i*1.53+layer),a+layer*.59);
      const [u,v,w]=outer?[27,34,38]:[12,15,16];
      const top=outer?75:94;
      profile(h,[[1,6,5,0,7],[9,11,8,0,12],[20,10,6,0,13],[34,7,4,0,u*.62],[44,3.8,1.8,0,u*.87]],10,
        j=>j<2?0xe9f1ac:j===2?0xb7da78:0x8abc4b);
      blade(h,[[29,u*.56,4,1],[40,u*.79,12,2],[49,u,16,3],[top-12,v,18,3],[top-4,w,13,2],[top,w,5,1,2]],
        outer?0x266338:0x41842a,outer?0x65af37:0x8dbb32);
      line(h,[[0,30,u*.65],[0,49,u+3],[0,top-12,v+3]],1.1,0xafd55f);
      for(const x of [-1,1])h.beam([0,49,u+3],[x*12,top-13,v+1],1.1,.3,0x91cb55);
    });
  }
  function carrot(g){
    const {place,profile,ring,line,mix}=V3.snackArt;
    tilt(place(g,-50,.56,0),-.77,h=>{
      profile(h,[[0,.8],[8,3],[24,7],[43,11],[68,16],[86,17],[94,14],[98,7]],16,
        (j,i)=>mix(0xe75513,0xff9722,.13+.33*Math.sin(i*.39)+.035*j));
      for(const [y,z,x] of [[23,6.6,0],[39,10.2,3],[56,13.6,-2],[74,16.4,1],[84,16.9,6]]){
        const path=[-4,0,4].map(dx=>[x+dx,y+.1*dx,Math.sqrt(z*z-(x+dx)**2)+.22]);
        line(h,path,.72,0xd65019);
        line(h,path.map(([x,y,z])=>[x,y+1.1,z+.26]),.48,0xffc969);
      }
      ring(5,(a,i)=>{
        const sprout=place(h,0,96,0,1,a);
        const peak=32+8*Math.cos(i*2.5), z=10+5*Math.sin(i*3.8);
        sprout.beam([0,0,0],[0,peak,z],2.2,.8,0x83ae30);
        blade(sprout,[[9,z*.33,2,0],[18,z*.66,9,2],[22,z*.74,5,1],[peak-4,z,8,2],[peak+4,z+4,0,0]],
          0x267339,0xafc82e);
      });
    });
  }
  function potato(g){
    const {place,profile,mix,hash,oval}=V3.snackArt;
    function tuber(h){
      profile(h,[[0,16,9],[4,28,16],[12,35,20],[23,36,23],[34,33,21],[41,24,16],[44,10,8]],18,
      (j,i)=>mix(0x9b5528,0xe8ac57,.2+.32*hash(j,i)+j*.07),
        ([x,y,z],a,i,j)=>[x*(1+.045*Math.cos(3*a)),y+(j?1.8*Math.sin(3*a+j*.45):0),z]);
      for(const [x,y,z] of [[0,29,22],[19,22,19],[-23,25,17],[10,43,7],[-12,40,12],[30,30,10],[-7,28,-22]]){
        oval(h,x,y,z,1.9,1.1,1.2,0x9b5826,0,0,6);
        oval(h,x+2.9,y+2,z-.6,.95,.75,.8,0xbc7739,0,0,5);
      }
    }
    tuber(place(g,-13,0,-16,1,.25));
    tuber(place(g,17,0,19,.78,-.27));
  }
  function fruit(g){
    const {place,profile,ring,oval,leaf}=V3.snackArt;
    // A shallow woven harvest bowl with a staggered weave and rolled lip.
    profile(g,[[0,36],[3,42],[8,43],[14,46],[20,49],[26,51],[29,54],[34,54],[35,51]],32,
      (j,i)=>j===6?0xedbc68:j===8?0x915534:j<2||j===5?0x9c562d:(i+j)%2?0xd89548:0xba7236);
    apple(place(g,-22,25,-9,.78,-.3));
    const pear=place(g,16,27,-18,1.06);
    profile(pear,[[0,10],[8,19],[22,18],[34,10],[45,8],[48,5]],16,j=>j<3?0xb0bb36:0xcdd148);
    pear.beam([0,47,0],[4,54,-2],1.5,1.3,0x6d4726);
    leaf(pear,3,50,-1,19,6,1.8);
    oval(g,27,44,12,20,19,20,0xff8012);
    leaf(g,27,63,12,16,6,.91);
    ring(6,(a,i)=>oval(g,15*Math.cos(a)-3,42+3*Math.sin(a),26+13*Math.sin(a),9,9.4,9,i%2?0x672878:0x4e2767));
    for(const [x,y,z] of [[-10,53,25],[6,55,26],[0,48,36]])oval(g,x,y,z,8,8.5,8,0x86588e);
    leaf(g,0,58,22,21,8,-1.44);
  }
  function onion(g){
    const {place,profile,ring}=V3.snackArt;
    tilt(place(g,-45,12.301,0),-.7,h=>{
      for(const [x,z,splay,top] of [[-10,-4,-15,122],[2,-6,3,137],[10,4,17,125],[-3,6,-3,118]]){
        const stem=place(h,x,0,z);
        profile(stem,[[0,4],[6,6],[20,5],[40,4.5],[60,4],[79,4,4,splay*.19],[top,3.7,3.7,splay]],10,
          j=>[0xefeac3,0xfff5cb,0xe0edaa,0xa8d869,0x7bba47,0x32804a,0x1b573d][Math.max(0,j)]);
        stem.beam([0,54,0],[splay*.7,top-18,z*2.3],3.6,2.1,0x509743);
        ring(4,a=>stem.beam([0,1,0],[3*Math.cos(a),-5,3*Math.sin(a)],.72,.5,0xc59351));
      }
      profile(h,[[39,17],[41,18],[47,18],[48,17]],16,j=>j===1?0xc84432:0xf7ad69,null,{cap0:false,cap1:false});
      for(const x of [-1,1])h.beam([0,44,17],[13*x,39+3*x,21],3,2,0xd05334);
    });
  }
  function mushroom(g){
    const {place,profile,ring,mix,hash}=V3.snackArt;
    function shiitake(h){
      profile(h,[[0,8],[3,11],[19,8],[25,13]],14,(j,i)=>i%2?0xf2d9a9:0xe3be88);
      profile(h,[[20,10],[21,23],[24,29],[28,31],[37,26],[44,17],[47,7],[47.4,3]],30,
        (j,i)=>j<2?(i%2?0xf2d9ac:0xd6ad78):j===2?0xac6839:mix(0x613320,0xa15629,.3+hash(i,j)*.45));
      // Six cream-coloured cuts follow the rounded surface of the cap.
      ring(6,a=>{
        const wedge=place(h,0,0,0,1,a+.1);
        for(const side of [-1,1]){
          const p=[0,48,0],q=[side*3.5,47.7,6],r=[side*1.8,44.9,16],s=[0,40.5,22],t=[0,45.1,16];
          const col=side>0?0xffe2a6:0xe6b878;
          const m=[0,47.8,6];
          wedge.tri(p,q,m,col,[0,1,0]);
          wedge.quad(m,q,r,t,col,[0,1,0]);
          wedge.tri(t,r,s,col,[0,1,0]);
        }
      });
    }
    shiitake(place(g,-16,0,-14));
    shiitake(place(g,22,0,19,.7,.6));
  }
  Object.assign(V3.pantryArt.draw,{tomato,greens,carrot,potato,apple,fruit,onion,mushroom});
})(window.V3);
