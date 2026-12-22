// Label the exported frame only. Projection happens before the capture camera or models move.
(function (V3) {
  'use strict';
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const colors = ['#17685d', '#995022', '#415694', '#8c3f60'];
  function project(model, camera, name) {
    const box = new THREE.Box2(), p = new THREE.Vector3(), m = new THREE.Matrix4();
    model.updateWorldMatrix(true, true);
    model.traverseVisible(child => {
      const pos = child.isMesh && child.geometry?.attributes.position;
      if (!pos || !child.layers.test(camera.layers)) return;
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(child.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (Math.abs(p.z) <= 1) box.expandByPoint(p);
      }
    });
    box.intersect(new THREE.Box2(new THREE.Vector2(-1,-1), new THREE.Vector2(1,1)));
    if (box.isEmpty()) return null;
    return { name, x: .5 + (box.min.x + box.max.x) / 4, y: .5 - (box.min.y + box.max.y) / 4,
      rx: (box.max.x - box.min.x) / 4, ry: (box.max.y - box.min.y) / 4 };
  }

  function compose(source, labels, { fish = false, crop = 1 } = {}) {
    const width = 1600, dense = labels.length > 16;
    const cols = fish ? 6 : 8, rowH = fish ? 42 : 40;
    const top = dense ? 0 : 68, bottom = dense ? 14 + rowH * Math.ceil(labels.length / cols) : 68;
    const height = fish ? 900 : Math.round(width * crop) + top + bottom;
    const out = V3.util.el('canvas', { width, height }), g = out.getContext('2d');
    const h = height - top - bottom, w = fish ? h * 16 / 9 : width, left = (width - w) / 2;
    g.fillStyle = '#faf5e8'; g.fillRect(0,0,width,height);
    g.drawImage(source, 0, source.height * (1-crop)/2, source.width, source.height * crop, left, top, w, h);
    const points = labels.map(o => ({ name: o.name, x: left + w * o.x, y: top + h * (.5 + (o.y-.5)/crop),
      rx: o.rx * w, ry: o.ry * h / crop })).sort((a,b) => a.y-b.y || a.x-b.x);
    g.textBaseline = 'middle'; g.lineCap = 'round';
    const font = px => { g.font = 'bold ' + px + 'px "Microsoft YaHei", "PingFang SC", sans-serif'; };
    function line(x,y,u,v,color) {
      g.beginPath(); g.moveTo(x,y); g.lineTo(u,v);
      g.strokeStyle='#fffcf1'; g.lineWidth=5; g.stroke();
      g.strokeStyle=color; g.lineWidth=2.5; g.stroke();
    }
    function dot(x,y,r,color,number) {
      g.beginPath(); g.arc(x,y,r,0,Math.PI*2);
      g.fillStyle=color; g.fill(); g.strokeStyle='#fffdf8'; g.lineWidth=2; g.stroke();
      if (number) { font(17); g.fillStyle='white'; g.textAlign='center'; g.fillText(number,x,y); }
    }
    if (!dense) {
      // Split by depth, keep horizontal order on each edge and reserve width for every name.
      const split = clamp(points.filter(p => p.y < height/2).length, points.length-8, 8);
      for (const [row, sign] of [[points.slice(0,split),-1], [points.slice(split),1]]) {
        row.sort((a,b) => a.x-b.x);
        const y = sign < 0 ? 34 : height-34;
        font(28);
        let cursor=16;
        for (const p of row) {
          p.half = Math.min(g.measureText(p.name).width/2+24, (width-32)/row.length/2);
          p.tx = Math.max(cursor+p.half, p.x);
          cursor=p.tx+p.half;
        }
        cursor=width-16;
        for (const p of row.slice().reverse()) {
          p.tx=Math.min(p.tx,cursor-p.half); cursor=p.tx-p.half;
        }
        row.forEach((p,i) => {
          const color=colors[i%colors.length];
          const tip=p.y + sign*Math.min(p.ry*.77,Math.abs(p.y-y)*.7);
          line(p.tx,y-sign*22,p.x,tip,color); dot(p.x,tip,6,color);
          g.textAlign='center'; g.fillStyle=color; g.fillText(p.name,p.tx,y,p.half*2-18);
        });
      }
    } else {
      // Many occupants: short local pointers and a numbered key keep long lines off the photo.
      const occupied = [], cell = width / cols;
      points.forEach((p,i) => {
        let best, score=Infinity;
        for (let k=0;k<120;k++) {
          const a=k*2.4, r=16+Math.sqrt(k)*12;
          const x=clamp(p.x+Math.sin(a)*r,17,width-17), y=clamp(p.y-Math.cos(a)*r,17,h-17);
          const cost = Math.hypot(x-p.x,y-p.y)
            + occupied.reduce((n,q)=>n+Math.max(0,34-Math.hypot(x-q.x,y-q.y))*40,0)
            + points.reduce((n,q)=>n+Math.max(0,Math.min(q.rx,q.ry,42)+12-Math.hypot(x-q.x,y-q.y))*3,0);
          if (cost < score) { score=cost; best={x,y}; }
        }
        occupied.push(best);
        const color=colors[i%colors.length], x=25+i%cols*cell, y=h+7+(Math.floor(i/cols)+.5)*rowH;
        line(p.x,p.y,best.x,best.y,color);
        dot(best.x,best.y,15,color,i+1); dot(x,y,15,color,i+1);
        font(23); g.textAlign='left'; g.fillStyle='#203f39'; g.fillText(p.name,x+21,y,cell-53);
      });
    }
    for (const quality of [.94,.86,.74,.62,.50]) {
      const url=out.toDataURL('image/jpeg',quality);
      if (url.startsWith('data:image/jpeg;base64,') && url.length <= 2*1024*1024) return url;
    }
    return null;
  }
  V3.photoLabels = { project, compose };
})(window.V3);
