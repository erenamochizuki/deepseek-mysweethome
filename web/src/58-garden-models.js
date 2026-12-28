// 朝海窗的陶盆雕塑。尺寸用厘米，合并顶点色和三角面后一次换算成世界坐标。
(function (V3) {
  'use strict';
  const { mix, hash, TAU } = V3.shellKit;
  const { sin, cos, PI } = Math, SOIL = 12, cache = new Map();
  const stemGreen = 0x658246, leafGreen = 0x448454, pale = 0x9dbb72;
  let material;

  // 六种花共用一张明暗图。土粒、叶脉和陶盆刻线在近看时仍有细节，远处沿用同一张网格。
  function details() {
    const data = new Uint8Array(128*64*4).fill(255);
    for (let y=0;y<64;y++) for (let x=0;x<120;x++) {
      let value;
      if (x<64) {
        const grain = hash(x,y);
        value = grain>.985 ? 1 : .54+.34*grain;
      } else if (x<112) {
        const u = Math.abs(x-87.5);
        const branch = Math.min(Math.abs(y-16-.7*u), Math.abs(y-32-.8*u));
        value = u<1 ? 1 : u<18 && branch<.7 ? .88 : .7;
      } else {
        value = y===45 || y===13 ? .53 : y===46 || y===14 ? 1 : .9;
      }
      const i = (128*y+x)*4;
      data[i]=data[i+1]=data[i+2]=Math.round(value*255);
    }
    const map = new THREE.DataTexture(data,128,64);
    map.magFilter=map.minFilter=THREE.LinearFilter;
    map.userData.shared=true; map.needsUpdate=true;
    return map;
  }

  // 与拾物一样把各部分缝成一件。相邻截面共用顶点，弯曲的轮廓有连续的法线。
  function sculpt(draw) {
    const positions = [], colors = [], indices = [], uv = [], color = new THREE.Color();
    function vertex(p, tint) {
      const i = positions.length / 3;
      positions.push(...p); color.setHex(tint); colors.push(color.r, color.g, color.b);
      return i;
    }
    // 环形截面用于盆壁和茎，开放截面沿叶缘和花瓣两侧收口。端点只放一个顶点。
    function rings(rows, sides, point, tint, poles = [], {open=false, texture} = {}) {
      let prev;
      for (let j = 0; j <= rows; j++) {
        const count = poles.includes(j) ? 1 : sides + (open ? 1 : 0);
        const row = Array.from({ length: count }, (_, i) => {
          const u = open ? (count === 1 ? 0 : 2*i/sides-1) : TAU*i/sides;
          const p=point(j/rows,u,j,i);
          const [x,y] = texture ? texture(p,j/rows,u) : [124,32];
          uv.push(x/128,y/64);
          return vertex(p,tint(j/rows,u,j,i));
        });
        if (prev) for (let i = 0; i < sides; i++) {
          const k = open ? i+1 : (i+1)%sides;
          const a = prev[i%prev.length], b = row[i%count], c = row[k%count], d = prev[k%prev.length];
          if (b !== c) indices.push(a,b,c);
          if (a !== d) indices.push(a,c,d);
        }
        prev = row;
      }
    }
    draw(rings);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices); g.scale(.01,.01,.01); g.computeVertexNormals(); g.userData.shared = true;
    return g;
  }

  // 盆底、托盘、盆壁和卷边共用一条轮廓。土面边缘压进盆沿，土粒只做露出土面的部分。
  function clay(g) {
    const rim = [[0,0,0x8b4a35],[9.12,0,0xab6046],[10.3,1.54,0xd99569],[10.2,2,0xf0b78b],
      [9.2,1.25,0xad6046],[6.46,1.25,0x813f34],[6.6,2.4,0xa95839],[9.1,10.36,0xc17a51],
      [10.12,10.79,0xd99e6b],[10.24,12.25,0xe2a676],[9.6,12.96,0xf0ba88],[8.99,11.6,0x975736]];
    g(rim.length-1,16,(t,a,j) => [rim[j][0]*cos(a),rim[j][1],rim[j][0]*sin(a)],
      (t,a,j,i) => mix(rim[j][2],0xf3b884,.07*hash(j,i)),[0],{texture:p=>[116,p[1]*4.8]});
    g(1,16,(t,a) => [9.08*(1-t)*cos(a),SOIL-.22*(1-t),9.08*(1-t)*sin(a)],
      (t,a,j,i) => mix(0x473327,0x9b7857,t ? .78 : .17+.51*hash(i,7)),[1],
      {texture:p=>[32+p[0]*3.4,32+p[2]*3.4]});
    for (let i=0;i<8;i++) {
      const a=i*2.4, r=2.1+5.6*Math.sqrt(hash(i,1)), d=.22+.21*hash(i,2);
      const x=r*cos(a), z=r*sin(a), y=SOIL-.22*r/9.08;
      g(1,4,(t,b) => [x+(1-t)*d*cos(b),y-.055+t*d*.6,z+(1-t)*d*.8*sin(b)],
        t=>mix(0x624132,0xbf9974,.56*hash(i,3)+t*.25),[1]);
    }
  }

  function oval(rings,p,size,col,sides=6,rows=3) {
    rings(rows,sides,(t,a) => [p[0]+size[0]*sin(PI*t)*cos(a),p[1]-size[1]*cos(PI*t),p[2]+size[2]*sin(PI*t)*sin(a)],
      (t,a) => mix(col,0xffe7a9,.07*t*(1+.4*cos(a))), [0,rows]);
  }
  function stalk(rings, points, r0, r1, col = stemGreen) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const sides = r0 < .45 ? 3 : 5;
    const steps = points.length === 2 || r0 < .15 ? 1 : points.length-1 + (r0 > .5 ? 2 : 0);
    const frames = curve.computeFrenetFrames(steps,false), centers = curve.getSpacedPoints(steps);
    rings(steps,sides,(t,a,j) => centers[j].clone().addScaledVector(frames.normals[j],cos(a)*(r0+(r1-r0)*t))
      .addScaledVector(frames.binormals[j],-sin(a)*(r0+(r1-r0)*t)).toArray(), (t,a) => mix(col,pale,.12*t+.07*(1+cos(a))));
  }

  // 叶片沿主脉折成两翼。马蹄形叶尖的两肩要向前探出，心形叶则在叶柄处向后收。
  function leaf(g, p, a, length, width, rise, arch, col=leafGreen, shape='oval') {
    const cleft = shape === 'cleft', heart = shape === 'heart';
    const rows = cleft ? 8 : heart ? 7 : width < 1.6 ? 5 : 6;
    g(rows,2,(t,u) => {
      const wave = sin(PI*t), w = width*wave**(cleft ? .47 : .72)*(heart ? 1.45-.95*t : .77+.47*t);
      let forward = length*t;
      if (cleft) forward += length*t*t*(.77*u*u*wave**.55-.31*t);
      if (heart) forward -= Math.abs(u)*2.15*wave*(1-t)**2;
      const rib = .61*(1-Math.abs(u));
      const y = p[1]+rise*t+arch*wave+wave*(rib-width*.26*u*u)+.33*cos(a)*w*u;
      return [p[0]+cos(a)*forward-sin(a)*w*u, y, p[2]+sin(a)*forward+cos(a)*w*u];
    }, (t,u) => mix(col,pale,(u===0 ? .29 : .02)+.08*t+.05*(1+cos(PI*(t*7-u*1.7)))),[0,rows],
      {open:true,texture:(p,t,u)=>[88+23*u,1+62*t]});
  }

  // 花面朝屋内并仰起。u 横向，v 指向上瓣，d 从萼片指向花口。
  function face(p,u,v,d,turn=0) {
    const z = .73*v-.68*d;
    return [p[0]+u*cos(turn)+z*sin(turn),p[1]+.68*v+.73*d,p[2]-u*sin(turn)+z*cos(turn)];
  }
  // 花瓣沿长度弯折，双面材质让背面也保留同一条弧线。宽瓣多分两列以保留卷边。
  function petal(g,p,a,len,w,options={}) {
    const {base=0xf7e9c4, tip=0xfff9e8, cup=1.2, reflex=0, twist=0, turn=0, fan=.5} = options;
    const rows = w < 1 ? 5 : 7;
    g(rows,w < 1 ? 2 : 4,(t,u) => {
      t=(1-cos(PI*t))/2;
      const s=sin(PI*t), angle=a+twist*t, lateral=w*s**fan*(.68+.60*t)*u;
      const along=len*t, d=cup*t*t + reflex*s + w*.28*u*u*s + .12*(1-u*u)*s;
      return face(p,along*cos(angle)-lateral*sin(angle),along*sin(angle)+lateral*cos(angle),d,turn);
    }, (t,u) => mix(base,tip,Math.min(1,.85*(1-cos(PI*t))+.08*(1+u)*sin(PI*t))),[0,rows],{open:true});
  }

  function bud(rings,p,size,col) {
    const [x,y,z]=p;
    rings(5,8,(t,a) => {
      const w=size*sin(PI*t)**.78*(1+.07*cos(5*a-3*t));
      return [x+w*cos(a)+.45*size*t*t,y+size*2.9*t,z+w*sin(a)-.55*size*t];
    }, (t,a) => t < .27+.11*cos(5*a) ? 0x719050 : mix(col,0xffebca,.12+.19*cos(5*a-3*t)**4),[0,5]);
  }

  function seedling(g, stage, lily) {
    if (lily) {
      leaf(g,[0,0,0],.5,stage === 1 ? 2.3 : 4.1,1.0,stage === 1 ? 4.1 : 7.8,1.8,0x83a959);
      if (stage === 2) leaf(g,[0,.1,0],3.2,4.3,1.2,5.6,2.7);
      return;
    }
    const h = stage === 1 ? 2.35 : 5.1, crown = [.6,h,.1];
    stalk(g,[[0,-.1,0],[-.28,h*.48,.15],crown],.37,.23);
    for (const a of [.45,3.6]) leaf(g,crown,a,h+.7,stage === 1 ? 1.25 : 1.85,1.3,1.0,0x82af60);
    if (stage === 2) leaf(g,crown,1.85,4.6,2.1,3.7,1.6);
  }

  function morningGlory(g, stage) {
    const adult=stage>=4, top=adult ? [-6,20,-1.2] : [-5,12.5,-1];
    stalk(g,[[1,0,1],[3,3,1.8],[-.5,6,1],[-5,8,0],[-7,11,-.5],top],.55,.28,0x886b58);
    for (const [p,a,l] of [[[2.8,3,1.8],.24,8.8],[[-.5,6,1],2.65,8.1],[[-5,8,0],4.0,6.7],
      [[-6.6,11,-.5],.56,8.0],...(adult ? [[[-6.5,16,-.9],2.8,6.9]] : [])]) {
      const q=[p[0]+2.7*cos(a),p[1]+1.4,p[2]+2.7*sin(a)];
      stalk(g,[p,q],.27,.18); leaf(g,q,a,l,3.2,1.0,1.7,0x518657,'cleft');
    }
    if (!adult) return;
    if (stage === 4) return bud(g,top,1.45,0xb778a3);
    // 让每道浅色条纹跟着褶线旋转，喇叭口从细喉逐渐展开。
    const profile = [[.45,-.65],[.8,1.2],[1.12,2.4],[1.55,3.85],[2.5,5.14],[4.2,6.04],[6.5,6.48],[7.22,6.31]];
    g(profile.length-1,25,(t,a,j) => {
      const [r,d]=profile[j], f=(r/7.22)**1.7, fold=cos(5*a);
      const edge=r*(1+.063*fold*f);
      a-=.08*r;
      return face(top,edge*cos(a),edge*sin(a),d+(.55*fold+.16*sin(10*a))*f);
    },(t,a,j) => {
      const [r]=profile[j], stripe=Math.max(0,cos(5*a))**8;
      return mix(mix(0x81367b,0xd36bad,Math.min(1,r*.16)),0xffcce6,.07+.68*stripe+.13*(r/7));
    });
    oval(g,face(top,0,0,2.85),[.55,.48,.5],0xf6d8aa,4,2);
  }

  function beachBean(g, stage) {
    const adult=stage>=4, top = adult ? [3,stage === 5 ? 21.5 : 20,-.8] : [2,12,0];
    stalk(g,[[0,0,0],[-1.4,5,.5],[.6,10,-.7],top],.64,.33);
    for (const [p,a] of [[[-1.4,5,.5],2.9],[[.6,10,-.7],.25],...(adult ? [[[2.1,15,-.7],1.9]] : [])]) {
      const q=[p[0]+4*cos(a),p[1]+1.3,p[2]+4*sin(a)]; stalk(g,[p,q],.29,.19);
      for (const shift of [-.94,0,.94]) leaf(g,q,a+shift,shift ? 5.8 : 7.9,shift ? 2.0 : 2.45,shift ? -.9 : 1.2,1.7,0x548a57);
    }
    if (!adult) return;
    const side=[-4,16.3,-1.3]; stalk(g,[[-.6,7.8,0],[-4.6,12.5,-.1],side],.4,.24);
    bud(g,side,1.0,0xe8bf70);
    if (stage === 4) return bud(g,top,1.65,0xe6bc64);
    // 宽旗瓣直立，左右翼瓣包住向前突出的龙骨瓣。豆荚下垂，纵缝沿荚弯下去。
    petal(g,top,1.65,7.5,5.05,{base:0xbb762b,tip:0xffdf73,cup:-1.0,reflex:.75,fan:.46});
    for (const a of [-.38,PI+.38]) petal(g,top,a,4.95,2.18,{base:0xd69331,tip:0xffcf57,cup:2.65,reflex:1.3});
    petal(g,top,-1.44,3.3,1.6,{base:0xe5a236,tip:0xffe59a,cup:4.0});
    const pod=[-5,14,.1]; stalk(g,[side,pod],.26,.22);
    g(5,4,(t,a) => {const w=.77*sin(PI*t)**.64;return [pod[0]-2.4*sin(PI*t*.8)+w*cos(a),pod[1]-8.5*t,pod[2]+1.15*t+w*.62*sin(a)];},
      (t,a) => mix(0x83974e,0xc5ba74,.14+.45*Math.max(0,cos(a))**6),[0,5]);
  }

  function naupaka(g, stage) {
    const adult=stage>=4, h=adult ? 15 : 9;
    stalk(g,[[0,0,0],[.2,5,.5],[-2.8,h-3,.3],[-4,h,-.5]],.92,.41,0x897553);
    stalk(g,[[.2,5,.5],[3.3,7.8,1.5],[5,h-1.8,2]],.57,.31,0x947b59);
    for (const [p,a] of [[[-4,h,-.5],2.9],[[5,h-1.8,2],.25]]) {
      for (let i=0;i<5;i++) leaf(g,p,a+2.4*i,7.5-i*.45,2.8-i*.12,1.1+i*.58,1.65, i%2 ? 0x548959 : 0x608f62);
    }
    if (!adult) return;
    const top=[-3,18.5,-2.8]; stalk(g,[[-4,h,-.5],[-4.2,17,-1.4],top],.35,.23);
    if (stage===4) return bud(g,top,1.25,0xeee4cd);
    const mouth=face(top,0,0,2.0); stalk(g,[top,face(top,0,0,.9),mouth],.48,.72,0xe8d6aa);
    for (let i=0;i<5;i++) petal(g,mouth,.05+i*.73,6.5+.55*sin(i*.85),1.35,{base:0xe1bd79,tip:0xfff9eb,cup:.65,reflex:.85,fan:.59});
    const style=face(mouth,.25,-1.25,1.6); stalk(g,[mouth,style],.27,.19,0xe6bd77); oval(g,style,[.48,.43,.4],0xf7dc9d);
  }

  function crinum(g, stage) {
    const adult=stage>=4;
    for (let i=0;i<8;i++) {
      const a=i*2.4, base=[.7*cos(a),0,.7*sin(a)], l=(adult ? 12.8 : 9.6)-i*.45;
      leaf(g,base,a,l,1.55,3+i*.95,5.0+i*.32, i%2 ? 0x548f5a : 0x65985d);
    }
    if (!adult) return;
    const crown=[.2,26.4,.3]; stalk(g,[[0,0,0],[1.3,10,.8],[1.05,19,.65],crown],.85,.47,0x719356);
    if (stage===4) {
      bud(g,crown,1.5,0xe5e2c9); bud(g,[1.1,26.7,.55],1.12,0xdbe0be); return;
    }
    // 三朵组成顶端花序，每朵六条狭长花被片。先向前拱出，再把细尖向后卷。
    for (const [dx,dy,dz,turn,phase] of [[-5.3,2.7,-1,.74,.2],[4.7,4.0,.9,-1.12,.78],[.1,7.1,1.2,.06,.4]]) {
      const p=[crown[0]+dx,crown[1]+dy,crown[2]+dz];
      stalk(g,[crown,[dx*.53,27.7+dy*.22,dz*.54],p],.34,.26,0xa4b281);
      for (let i=0;i<6;i++) {
        const a=phase+i*TAU/6;
        petal(g,p,a,7.35,.77,{base:0xd7d9ac,tip:0xfffcf1,cup:-2.7,reflex:3.65,twist:.32,turn,fan:.72});
        if (i%2===0) {
          const tip=face(p,2.65*cos(a),2.65*sin(a),3.8,turn);
          stalk(g,[p,face(p,1.1*cos(a),1.1*sin(a),2.2,turn),tip],.10,.07,0xeddfa4);
          oval(g,tip,[.32,.18,.23],0xd9a348,3,2);
        }
      }
    }
  }

  function hibiscus(g, stage) {
    const adult=stage>=4, top=adult ? [2,23,-.6] : [1,13,0];
    stalk(g,[[0,0,0],[-.8,6.3,.4],[.7,12.5,.1],top],.92,.36,0x917356);
    for (const [p,a,len] of [[[-.7,5,.5],2.9,8.2],[[0,9,.3],.4,8.7],[[.7,12,.1],4.55,7.2],
      ...(adult ? [[[1.2,16,-.2],2.45,7.9],[[1.6,19,-.4],.8,6.3]] : [])]) {
      const q=[p[0]+3.5*cos(a),p[1]+2,p[2]+3.5*sin(a)]; stalk(g,[p,q],.38,.22,0x8b8054);
      leaf(g,q,a,len,len*.46,.2,1.65,0x5d8e54,'heart');
    }
    if (!adult) return;
    if (stage===4) return bud(g,top,1.85,0xe2b567);
    for (let i=0;i<5;i++) petal(g,top,.14+i*TAU/5,9.15+.32*cos(2*i),4.65,{base:0x882b37,tip:i%2 ? 0xffcf4f : 0xffd95e,cup:2.85+.32*sin(i),reflex:-.5,twist:.35,fan:.46});
    oval(g,top,[1.5,1.22,1.5],0x8c3340);
    const column=face(top,.7,.5,5.25); stalk(g,[top,face(top,.15,.1,2.6),column],.39,.24,0xdc9549);
    for (let i=0;i<9;i++) {
      const a=i*2.4,p=face(top,.60+.51*cos(a),.5+.51*sin(a),4.1+i*.16); oval(g,p,[.3,.28,.31],i<6 ? 0xf4b443 : 0xba5947,3,2);
    }
  }

  function claudeStarDaisy(g, stage) {
    const h = [0,2.7,6,13,21,25][stage], top = [.8,h,-.6];
    const joints = [[0,0,0],[-.76,4,.32],[-.2,8,.1],[.85,11,-.25],[1.45,15,-.45]]
      .filter(p => p[1] < h);
    const path = [...joints,top];
    const tube = (points,r) => g(points.length-1,4,(t,a,j) => {
      const [x,y,z] = points[j], w = r*(1-.38*t);
      return [x+w*cos(a), y, z+w*sin(a)];
    }, (t,a) => mix(0x447444,0x98b760,.4*t+.22*(1+sin(a))));
    tube(path,stage<3 ? .34 : .55);
    // 叶缘和叶脉用同一截面的四个点，沿主脉起伏。
    const nodes = stage<3 ? [top,top,...(stage===2 ? [joints[1]] : [])] : joints.slice(1);
    nodes.forEach((p,i) => {
      const a = [3.5,.14,2.69,-.83][i], len = stage<3 ? h*.63+1.5 : 9.4-.63*i;
      const w = stage<3 ? 1+.34*stage : 2.64-.12*i;
      g(4,4,(t,b) => {
        const arch = sin(PI*t), lateral = w*arch*cos(b);
        return [p[0]+len*t*cos(a)-lateral*sin(a),p[1]+t*(1.8+.3*i)+arch*(.19*len+.3*sin(b)-.28*Math.abs(lateral)),
          p[2]+len*t*sin(a)+lateral*cos(a)];
      },(t,b) => mix(i%2 ? 0x427c42 : 0x326d4a,0xa0c871,.22*t+.36*Math.max(0,sin(b))),[0,4]);
    });
    if (stage < 4) return;
    if (stage === 4) return bud(g,top,1.65,0xd9683e);

    // 十二枚舌状瓣朝窗内仰起，四棱截面同时保留瓣背厚度和正面的折光。
    const surface = (u,v,d) => [top[0]+u,h+.91*v+.414*d,top[2]+.414*v-.91*d];
    oval(g,top,[1.68,1.58,1.38],0x709146,6,3);
    const rays = [[-8,8.2,1.05],[20,7.8,.9],[55,8.8,1.14],[84,8.4,.9],[113,7.3,1.06],[146,8.8,.98],
      [176,8.4,.89],[208,7.5,1.06],[235,8.8,1.03],[269,8,.9],[298,7.95,1.04],[326,7.65,.88]];
    rays.forEach(([deg,len,width],i) => {
      const a = deg*PI/180, lean = .45*sin(5*i+1);
      g(4,4,(t,b,j) => {
        const f = [0,.24,.62,.955,1][j], w = width*[0,.85,1,.88,0][j];
        const reach = f*len + lean*w*cos(b)*f, side = w*cos(b) + lean*f*f;
        const depth = .62+.68*sin(PI*f)+.52*f*cos(i*3)+.26*w*sin(b);
        return surface(reach*cos(a)-side*sin(a),reach*sin(a)+side*cos(a),depth);
      },(t,b) => mix(i%2 ? 0xc44d28 : 0xc95631,0xff9357,.14+.45*t+.1*sin(b)),[0,4]);
    });
    oval(g,surface(0,0,1),[2.16,2.05,1.08],0xd65c32,10,5);
    for (let i=0;i<7;i++) {
      const a=i*2.4, r=.36*Math.sqrt(i);
      oval(g,surface(r*cos(a),r*sin(a),2.12-.19*r*r),[.23,.26,.23],i%2 ? 0xffac53 : 0xff8c3b,4,2);
    }
  }
  const kinds = new Map([['beach_morning_glory',morningGlory],['beach_bean',beachBean],['naupaka',naupaka],['crinum',crinum],['sea_hibiscus',hibiscus],['claude_star_daisy',claudeStarDaisy]]);
  function mesh(key, draw) {
    if (!cache.has(key)) cache.set(key,sculpt(draw));
    if (!material) {
      material = new THREE.MeshStandardMaterial({vertexColors:true, map:details(), side:THREE.DoubleSide, roughness:.84});
      material.userData.shared = true;
    }
    const m = new THREE.Mesh(cache.get(key),material); m.receiveShadow = true; m.userData.noShadow = true; return m;
  }
  function build(kind, stage) {
    const root = new THREE.Group(); root.name = 'window-garden-model';
    root.add(mesh('pot',clay));
    stage = Math.max(0,Math.min(5,Math.trunc(stage) || 0));
    if (kinds.has(kind) && stage) {
      const lily = kind === 'crinum', young = stage < 3 && kind !== 'claude_star_daisy';
      const key = young ? (lily ? 'blade' : 'sprout') : kind;
      const leaves = mesh(key+':'+stage, g => young ? seedling(g,stage,lily) : kinds.get(kind)(g,stage));
      leaves.name = 'garden-foliage'; leaves.position.y = SOIL/100; root.add(leaves);
    }
    return root;
  }
  V3.gardenModels = { build };
})(window.V3);
