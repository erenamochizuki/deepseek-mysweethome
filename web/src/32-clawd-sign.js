// Clawd's little physical joke sign. The texture is made once, on first use.
(function (V3) {
  'use strict';
  const MESSAGE = '您的账户已经被封禁';
  function create() {
    const root = new THREE.Group(); root.name = 'clawd:sign'; root.visible = false;
    root.userData.message = MESSAGE;
    root.userData.layer = 'site';
    const geometries = [], materials = [], textures = [];
    function rounded(width, height, radius, thickness) {
      const x = -width / 2, y = -height / 2, s = new THREE.Shape();
      s.moveTo(x + radius, y); s.lineTo(x + width - radius, y);
      s.quadraticCurveTo(x + width, y, x + width, y + radius);
      s.lineTo(x + width, y + height - radius); s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
      s.lineTo(x + radius, y + height); s.quadraticCurveTo(x, y + height, x, y + height - radius);
      s.lineTo(x, y + radius); s.quadraticCurveTo(x, y, x + radius, y);
      const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false, steps: 1, curveSegments: 4 });
      geo.translate(0, 0, -thickness / 2); return geo;
    }
    function add(geo, material, name, x, y, z) {
      // This prop owns all of its resources, including cached text. The scene's
      // general traversal leaves them to this instance's idempotent dispose().
      geo.userData.shared = true; material.userData.shared = true;
      geometries.push(geo); if (!materials.includes(material)) materials.push(material);
      const mesh = new THREE.Mesh(geo, material); mesh.name = name; mesh.position.set(x, y, z);
      mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh); return mesh;
    }
    const wood = new THREE.MeshStandardMaterial({ color: 0xa86546, roughness: .88 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xce785b, roughness: .78 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: .9 });
    add(rounded(.52, .19, .016, .018), wood, 'clawd:sign:wood', 0, .37, .08);
    add(rounded(.521, .191, .016, .004), rim, 'clawd:sign:rim', 0, .37, .090);
    add(rounded(.493, .163, .010, .002), cream, 'clawd:sign:paper', 0, .37, .0935);
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(.018, .07, .018), wood, 'clawd:sign:handle', side * .18, .272, .08);
    // A real wood reverse gives the prop thickness from the side and behind.
    const grain = new THREE.MeshStandardMaterial({ color: 0x995c40, roughness: .92 });
    for (const y of [.329, .367, .409]) add(new THREE.BoxGeometry(.43, .0015, .001), grain, 'clawd:sign:grain', 0, y, .0705);
    const doc = typeof document === 'undefined' ? null : document;
    if (doc?.createElement) {
      const canvas = doc.createElement('canvas'); canvas.width = 768; canvas.height = 384;
      const ctx = canvas.getContext?.('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#633e31'; ctx.font = '700 79px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.fillText('您的账户', 384, 121);
        ctx.fillStyle = '#ad543b'; ctx.fillText('已经被封禁', 384, 257);
        // Tiny corner tacks read as a handmade sign, never an account dialog.
        ctx.fillStyle = '#ca9875';
        for (const x of [32, 736]) for (const y of [33, 351]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); }
        const texture = new THREE.CanvasTexture(canvas); textures.push(texture);
        texture.userData.shared = true;
        texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        const textMaterial = new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
        const text = add(new THREE.PlaneGeometry(.482, .155), textMaterial, 'clawd:sign:text', 0, .37, .095);
        text.castShadow = false; text.userData.message = MESSAGE;
      }
    }
    let disposed = false;
    function update({ amount = 0, bob = 0 } = {}) {
      const a = Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : 0));
      root.visible = a > .001;
      // The whole rigid prop slides up from behind the shell. Caller controls
      // the easing and drives hands with the same amount; no texture work here.
      root.position.set(0, bob - .14 * (1 - a), -.21 * (1 - a));
      root.userData.amount = a;
    }
    function dispose() {
      if (disposed) return; disposed = true;
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
    }
    return { root, update, dispose };
  }
  V3.clawdSign = { create, message: MESSAGE };
})(window.V3);
