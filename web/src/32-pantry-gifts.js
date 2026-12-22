// Keepsakes in the shared bag. Edible gifts reuse their snack counterparts.
(function(V3){
  'use strict';
  function light_novel(g){
    const {place,slab,oval}=V3.snackArt;
    [0x366574,0xd66956,0x427d9c].forEach((cover,i)=>{
      const b=place(g,0,i*16,0,1,[.18,-.04,.06][i]);
      slab(b,76,99,2,0,3,cover);
      slab(b,73,96,12,2,2,0xffedc7);
      slab(b,76,99,2,14,3,cover);
      slab(place(b,-36,0,0),5,99,16,0,2,cover);
      if(i===2){
        oval(b,10,16,-13,16,1,16,0xffda87);
        for(let k=0;k<3;k++)slab(place(b,0,0,10+7*k),60-k*7,3,1,16,1,0xfdf1c9);
      }
      slab(place(b,15,0,45),8,24,1,7,1,0xe49946);
    });
  }
  function sapphire_clip(g){
    const {oval,place,slab,ring}=V3.snackArt;
    slab(g,95,17,6,0,8,0xb88635);
    slab(g,93,15,2,6,7,0xffdb82);
    for(let i=1;i<5;i++)for(const d of [-1,1])oval(g,d*(10+i*7),8,0,3,3,3,0xfff4e1);
    for(let i=0;i<6;i++){
      oval(place(g,0,0,0,1,i*Math.PI/3),0,9,16,6,4,10,0xffdb82);
    }
    g.loft([[9,15],[13,15],[22,9]].map(([y,r])=>ring(8,a=>[r*Math.cos(a),y,r*Math.sin(a)])),(j,i)=>[0x144f9a,0x2481b7,0x7adbee,0x3963be][(i+j+4)%4]);
  }
  function whale_pillow(g){
    const {oval,place,line}=V3.snackArt, blue=0x51a1b9;
    oval(g,0,36,0,56,36,44,blue);
    oval(g,0,23,2,50,23,42,0xfff7e2);
    for(const d of [-1,1]){
      const b=place(g,d*44,23,0,1,d*1.49);
      oval(b,0,0,8,13,7,21,0x4487aa);
      oval(g,d*22,38,40,3.5,4.5,3,0x173249);
      oval(g,d*22+1,40,42,1,1,1,0xfffbea);
      oval(g,d*27,31,38,6,3,2,0xfaaca0,0,d*.44);
      oval(g,d*11,48,-44,19,7,12,blue,d*.56);
    }
    line(g,[[-7,34,44],[0,31,45],[7,34,44]],1.2,0x163f50);
  }
  Object.assign(V3.pantryArt.draw,{light_novel,sapphire_clip,whale_pillow});
})(window.V3);
