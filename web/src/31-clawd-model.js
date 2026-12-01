// Original, editable Clawd-inspired shore companion. Model units = 1/32 metre.
// One skinned body draw + one eye draw; the face has no mouth or other features.
(function (V3) {
  'use strict';
  const UNIT = 1 / 32;
  const expressions = Object.freeze(['neutral', 'happy', 'squeezed', 'sleepy', 'sparkle', 'wink']);
  const idleExpressions = ['neutral', 'happy', 'wink', 'happy', 'sparkle', 'sleepy'];
  const palette = { shell: 0xd47b58, crown: 0xe4936a, edge: 0xeaa27c, belly: 0xc96d4e, leg: 0xb96447, toe: 0xe7a17b, claw: 0xdd855e, tip: 0xf1b38a, ink: 0x292326 };
  function create() {
    // Four little posts sit under the body. Slots 3 and 6 stay reserved for the
    // classic crab's six-legged rig, so changing appearances preserves its API.
    const bones = [{ pivot: [0, 0, 0] },
      { pivot: [-3.9, 2.35, .9] }, { pivot: [-2.35, 2.35, -.9] }, { pivot: [-3.1, 2.35, 0] },
      { pivot: [2.35, 2.35, -.9] }, { pivot: [3.9, 2.35, .9] }, { pivot: [3.1, 2.35, 0] },
      { pivot: [-5.1, 4.05, .4] }, { pivot: [5.1, 4.05, .4] }];
    const pieces = [], eyePieces = {};
    function polygon(points, depth, bevel) {
      const shape = new THREE.Shape(); shape.moveTo(...points[0]);
      for (const point of points.slice(1)) shape.lineTo(...point);
      shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSegments: 1, steps: 1, bevelSize: bevel, bevelThickness: bevel, curveSegments: 1 });
      geometry.translate(0, 0, -depth / 2 + bevel);
      return geometry;
    }
    function box(w, h, d, bevel = .12, corner = bevel) {
      const x = w / 2 - bevel, y = h / 2 - bevel, c = Math.min(corner, x, y);
      return polygon([[-x+c,-y],[x-c,-y],[x,-y+c],[x,y-c],[x-c,y],[-x+c,y],[-x,y-c],[-x,-y+c]], d, bevel);
    }
    function add(name, geometry, color, bone = 0, collection = pieces) {
      collection.push({ name, geometry, color, bone }); return geometry;
    }
    function block(name, center, size, color, bone = 0, bevel = .12, corner = bevel, rot = null, collection = pieces) {
      const geometry = box(...size, bevel, corner);
      if (rot) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
      geometry.translate(...center); return add(name, geometry, color, bone, collection);
    }
    // Wide, uninterrupted face and softened square silhouette keep Clawd readable.
    block('terracotta shell', [0, 5.3, 0], [10.6, 5.9, 6.4], palette.shell, 0, .22, .48);
    block('lower shell rim', [0, 2.6, -.12], [9.5, .72, 5.7], palette.belly, 0, .12, .24);
    block('soft crown', [0, 8.12, -.18], [8.8, .38, 4.9], palette.crown, 0, .09, .28);
    // A few quiet shell facets on the back, deliberately absent from the face.
    block('back facet left', [-2.8, 5.85, -3.19], [1.25, .42, .10], palette.crown, 0, .03, .08);
    block('back facet right', [2.6, 5.25, -3.19], [.72, .32, .10], palette.crown, 0, .03, .06);
    for (const b of [1, 2, 4, 5]) {
      const [x, , z] = bones[b].pivot;
      block('leg ' + b + ' short post', [x, 1.25, z], [.88, 2.48, 1.0], palette.shell, b, .065, .07);
    }
    for (const side of [-1, 1]) {
      const b = side < 0 ? 7 : 8;
      // One solid hand on each side: no fingers, pincers, notch or separate arm.
      // Its root overlaps the shell slightly so squash/stretch stays connected.
      block('hand ' + b + ' soft block', [side * 6.05, 4.05, .4], [2.05, 1.75, 2.8], palette.shell, b, .10, .12);
    }
    function merge(collection, relative = false) {
      const positions = [], normals = [], colors = [], ranges = [];
      for (let bone = 0; bone < (relative ? bones.length : 1); bone++) {
        const start = positions.length / 3, pivot = relative ? bones[bone].pivot : [0, 0, 0];
        for (const piece of collection) {
          if (relative && piece.bone !== bone) continue;
          const p = piece.geometry.attributes.position, n = piece.geometry.attributes.normal, color = new THREE.Color(piece.color);
          for (let v = 0; v < p.count; v++) {
            positions.push((p.getX(v) - pivot[0]) * UNIT, (p.getY(v) - pivot[1]) * UNIT, (p.getZ(v) - pivot[2]) * UNIT);
            normals.push(n.getX(v), n.getY(v), n.getZ(v)); colors.push(color.r, color.g, color.b);
          }
        }
        if (positions.length / 3 > start) ranges.push({ bone, v: start, nv: positions.length / 3 - start });
      }
      const geometry = new THREE.BufferGeometry();
      for (const [name, data] of [['position', positions], ['normal', normals], ['color', colors]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
      geometry.computeBoundingSphere(); geometry.computeBoundingBox();
      return { geometry, ranges };
    }
    // Glyphs are small solid strokes, so the expression stays crisp without fonts.
    function stroke(collection, name, x, y, dx, dy, width = .42) {
      const length = Math.hypot(dx, dy);
      block(name, [x + dx / 2, y + dy / 2, 3.255], [width, length + width * .4, .12], palette.ink, 0, .035, .10, [0, 0, -Math.atan2(dx, dy)], collection);
    }
    function glyph(collection, kind, x, y, scale = 1, side = 1) {
      const line = (ax, ay, bx, by, width = .42) => stroke(collection, 'eye ' + kind, x + ax * scale, y + ay * scale, (bx - ax) * scale, (by - ay) * scale, width * scale);
      if (kind === 'bar') line(0, -.72, 0, .72, .57);
      if (kind === 'happy') { line(-.63, -.23, 0, .47); line(0, .47, .63, -.23); }
      if (kind === 'squeeze') { line(-side * .55, .64, side * .37, 0); line(side * .37, 0, -side * .55, -.64); }
      if (kind === 'sleep') line(-.69, 0, .69, 0, .4);
      if (kind === 'sparkle') { line(-.7, 0, .7, 0, .38); line(0, -.75, 0, .75, .38); }
    }
    const designs = {
      neutral: [['bar', 1], ['bar', 1]], happy: [['happy', 1], ['happy', 1]],
      squeezed: [['squeeze', 1, 1], ['squeeze', 1, -1]],
      sleepy: [['sleep', 1], ['sleep', 1]], sparkle: [['sparkle', 1], ['sparkle', 1]],
      wink: [['squeeze', 1, 1], ['bar', 1]],
    };
    const eyes = {};
    for (const name of expressions) {
      const list = eyePieces[name] = [];
      designs[name].forEach(([kind, scale, side], index) => glyph(list, kind, index ? 2.35 : -2.35, 5.6, scale, side));
      eyes[name] = merge(list).geometry;
    }
    const { geometry: geo, ranges } = merge(pieces, true);
    const face = new THREE.Mesh(eyes.neutral, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }));
    face.name = 'clawd:eyes'; face.castShadow = false; face.receiveShadow = true;
    face.userData.noShadow = true;
    // The face owns its prebuilt variants; general scene disposal sees only the active one.
    for (const geometry of Object.values(eyes)) geometry.userData.shared = true;
    let expression = 'neutral', override = null, disposed = false;
    function show(name) {
      if (expression === name) return;
      expression = name; face.geometry = eyes[name]; face.userData.expression = name;
    }
    function setExpression(name) {
      if (name !== null && !expressions.includes(name)) return false;
      override = name; if (name) show(name); return true;
    }
    function poseFace({ t = 0, bob = 0, moving = false, startled = false, phase = 'routine', k = 'idle' } = {}) {
      face.position.y = bob;
      if (override) { show(override); return; }
      let next = 'neutral';
      if (startled && phase === 'flee') next = 'squeezed';
      else if (phase === 'sign') next = 'wink';
      else if (phase === 'hidden' || k === 'hide') next = 'sleepy';
      else if (phase === 'return') next = Math.floor(t / 3) % 2 === 0 ? 'happy' : 'wink';
      else if (k === 'snap') next = Math.floor(t / 2.5) % 3 === 2 ? 'sparkle' : 'happy';
      else if (!moving) next = idleExpressions[((Math.floor(t / 4.7) % idleExpressions.length) + idleExpressions.length) % idleExpressions.length];
      const blink = ((t % 5.3) + 5.3) % 5.3;
      if (!startled && blink > 4.96 && blink < 5.10) next = 'sleepy';
      show(next);
    }
    face.userData.expression = expression;
    const exported = () => ({ bones: bones.map(b => ({ pivot: b.pivot.slice() })), pieces, eyePieces });
    return { geo, ranges, bones, face, setExpression, poseFace, expressions,
      grip: [6.05, 4.65, 1.82], carryOffset: [0, 0, 2.8],
      get expression() { return expression; },
      // This view is used only by the editable-model exporter; the game does not call it.
      exportParts: exported,
      dispose() {
        if (disposed) return; disposed = true;
        for (const geometry of Object.values(eyes)) geometry.dispose();
        face.material.dispose();
        for (const part of pieces) part.geometry.dispose();
        for (const list of Object.values(eyePieces)) for (const part of list) part.geometry.dispose();
      },
    };
  }
  V3.clawdModel = { create, expressions, palette };
})(window.V3);
