// 共用的门廊沙盘和阁楼窗台。坐标为厘米，+x 朝右、+z 朝向观看者，存档旋转用弧度。
// 场景、编辑、分享和小鲸鱼的摆放工具共用同一份实例和尺寸。
(function (V3) {
  'use strict';
  const U = V3.util, H = V3.hud, I = V3.cabinInventory, R = () => V3.inventoryRules;
  const TRAY0 = (V3.inventoryRules && V3.inventoryRules.TRAY) || { w: 90, d: 60 };
  const W = TRAY0.w / 100, D = TRAY0.d / 100, RIM = 0.04, LEG = 0.3, SAND = LEG + 0.045, TOP = SAND + 0.022;   // 米：内框、木框宽、腿高、沙面高、框顶高
  const SAVE_MS = 500, DROP = 0.35;                                                         // 存档防抖；新贝壳一枚枚落下的间隔（秒）
  const inv = () => (I && I.data ? I.data.inventory : null);
  const spec = surface => surface === 'sill' ? R().SILL : R().TRAY;
  const title = surface => surface === 'sill' ? '阁楼窗台' : '沙盘展示盒';
  const trayItems = (surface = 'tray') => inv()?.[surface]?.items || [];
  const sillSpot = () => V3.shellDecor?.slots().find(s => s.id === 'loft-window');
  const toast = (text, color = '#6fc3f5') => { if (H && H.toast) H.toast(text, { color, ms: 2800 }); };

  // ---- 每一枚：uid → { kind, item }（收藏里找） ----
  function owners() {
    const m = new Map(), x = inv();
    if (x) for (const [kind, f] of Object.entries(x.found)) for (const it of f.items) m.set(it.uid, { kind, item: it });
    return m;
  }

  // ---- 沙盘本体（几何、材质全模块共用一份，标 shared）----
  let MODEL = null;
  function parts() {
    if (MODEL) return MODEL;
    const wood = V3.vox.material({ roughness: 0.78 }), sand = V3.vox.material({ roughness: 0.96 });
    wood.userData.shared = sand.userData.shared = true;
    const K = V3.shellKit, plank = (n, a) => (Math.floor((a[0] + 1) * 31) % 3 ? 0xb98a55 : 0xa87a48);
    const frame = K.sculpt(({ add }) => {
      const w = W + 2 * RIM, d = D + 2 * RIM, h = TOP - LEG + 0.02;
      add(new THREE.BoxGeometry(w, h, RIM).translate(0, LEG + h / 2 - 0.02, d / 2 - RIM / 2), plank);
      add(new THREE.BoxGeometry(w, h, RIM).translate(0, LEG + h / 2 - 0.02, -d / 2 + RIM / 2), plank);
      add(new THREE.BoxGeometry(RIM, h, D).translate(w / 2 - RIM / 2, LEG + h / 2 - 0.02, 0), plank);
      add(new THREE.BoxGeometry(RIM, h, D).translate(-w / 2 + RIM / 2, LEG + h / 2 - 0.02, 0), plank);
      add(new THREE.BoxGeometry(W, 0.02, D).translate(0, LEG, 0), 0x8a6238);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.BoxGeometry(0.045, LEG, 0.045).translate(x * (w / 2 - 0.04), LEG / 2, z * (d / 2 - 0.04)), 0x8a6238);
      add(new THREE.BoxGeometry(w - 0.08, 0.02, 0.03).translate(0, 0.08, d / 2 - 0.04), 0x9a6f42);       // 腿间横撑
      add(new THREE.BoxGeometry(w - 0.08, 0.02, 0.03).translate(0, 0.08, -d / 2 + 0.04), 0x9a6f42);
    });
    // 沙面：轻微起伏 + 颜色深浅（确定性噪声），比框顶低一点
    const sg = new THREE.PlaneGeometry(W, D, 36, 24).rotateX(-Math.PI / 2), p = sg.getAttribute('position'), col = [];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = U.hash3(Math.round(x * 60), 7, Math.round(z * 60)), r = U.hash3(Math.round(x * 300), 3, Math.round(z * 300));
      const edge = Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(z));
      p.setY(i, SAND + (h - 0.5) * 0.004 + (edge < 0.02 ? 0.004 : 0));
      c.setHex(0xe9d4a7).lerp(c.clone().setHex(r > 0.5 ? 0xf3e2bd : 0xd8bf8d), Math.abs(r - 0.5) * 1.2);
      col.push(c.r, c.g, c.b);
    }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sg.computeVertexNormals();
    frame.userData.shared = sg.userData.shared = true;
    MODEL = { frame, sand: sg, wood, sandMat: sand };
    return MODEL;
  }
  function trayModel() {
    const P = parts(), g = new THREE.Group(); g.name = 'sand-tray';
    const f = new THREE.Mesh(P.frame, [P.wood]), s = new THREE.Mesh(P.sand, P.sandMat);
    f.name = 'sand-tray:frame'; s.name = 'sand-tray:sand';
    f.castShadow = f.receiveShadow = true; s.receiveShadow = true;
    g.add(f, s);
    return g;
  }
  let ledge = null;
  function sillModel() {
    if (!ledge) {
      const w = R().SILL.w / 100, d = R().SILL.d / 100;
      const wood = V3.vox.material({ roughness: .8 });
      // 浅木板上的细嵌条与朝向屋内的金色小扣，标出可摆放的范围。
      const geo = V3.shellKit.sculpt(({ add }) => {
        const box = (x,y,z,a,b,c,col) => add(new THREE.BoxGeometry(a,b,c).translate(x,y,z),col);
        box(0,-.011,0,w,.022,d,0xe9c498);
        for (const sign of [-1,1]) {
          box(sign*(w/2+.008),-.008,0,.016,.026,d+.024,0x9b623c);
          box(0,-.008,sign*(d/2+.006),w,.026,.012,0xb17b4c);
          box(0,.0003,sign*(d/2-.011),w-.02,.0006,.003,0xd2a26f);
        }
        box(0,-.003,d/2+.012,.046,.014,.004,0xf2c26c);
      });
      geo.userData.shared = wood.userData.shared = true;
      ledge = new THREE.Mesh(geo, [wood]); ledge.receiveShadow = true;
    }
    const g = new THREE.Group(); g.name = 'sill-board'; g.add(ledge.clone()); return g;
  }
  const board = surface => surface === 'sill' ? sillModel() : trayModel();
  const baseY = surface => surface === 'sill' ? 0 : SAND;
  // 一枚贝壳按真实尺寸摆在沙面上（厘米 → 米）。flip：翻过来，底朝上
  function shellObj(t, own, surface) {
    if (!own) return null;
    const k = V3.game.kind(own.kind); if (!k) return null;
    const o = V3.shells.build(own.kind, { tag: false, pat: own.item.pat, anchor: 'tray:' + t.uid });
    const s = (own.item.size / 1000) / k.size;
    const box = new THREE.Box3().setFromObject(o, true), h = (box.max.y - box.min.y) * s;
    o.scale.setScalar(s);
    if (t.flip) { o.rotation.x = Math.PI; o.position.y = h; }
    const holder = new THREE.Group(); holder.name = 'tray-shell:' + t.uid; holder.add(o);
    holder.position.set(t.x / 100, surface === 'sill' ? .001 : SAND - .003, t.z / 100); holder.rotation.y = t.ry;
    holder.userData.uid = t.uid; holder.userData.h = h;
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    return holder;
  }
  function contents(items, own = owners(), surface) {
    const g = new THREE.Group(); g.name = 'sand-tray:shells';
    for (const t of items) { const o = own.get(t.uid) && shellObj(t, own.get(t.uid), surface); if (o) g.add(o); }
    return g;
  }

  // ---- 门廊上的位置：靠墙、右边窗户下面；摆不下就试下一个（房子挪了 / 改过也按真方块判断）----
  const BASES = [[3.6, 1, -5.62], [-4.6, 1, -5.62], [3.6, 1, -4.2], [-4.6, 1, -4.2]];
  let spotCache = null;
  const rot = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
  function spot() {
    const HB = V3.houseBlocks, nav = V3.nav;
    if (!HB || !HB.grid) return null;
    if (spotCache && spotCache.v === HB.version && spotCache.grid === HB.grid) return spotCache.spot;
    let found = null;
    const yaw = HB.placeYaw && HB.place ? HB.placeYaw(0, HB.place) : 0;
    for (const b of BASES) {
      const p = HB.placePoint && HB.place ? HB.placePoint(b, HB.place) : b;
      const ok = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([sx, sz]) => {
        const [dx, dz] = rot(sx * (W / 2 + RIM - 0.02), sz * (D / 2 + RIM - 0.02), yaw);
        const x = Math.floor(p[0] + dx), z = Math.floor(p[2] + dz), floor = HB.grid.at(x, Math.floor(p[1] - 0.01), z);
        return floor && /_planks$/.test(floor.id) && !HB.grid.at(x, Math.floor(p[1] + 0.01), z);
      });
      if (!ok) continue;
      const [ax, az] = rot(0, D / 2 + 0.55, yaw), a = [p[0] + ax, p[1], p[2] + az];
      if (nav && nav.walkable && !nav.walkable(a[0], a[2], a[1])) continue;
      found = { position: p.slice(), yaw, approach: a };
      break;
    }
    spotCache = { v: HB.version, grid: HB.grid, spot: found };
    return found;
  }

  // ---- 场景部件 ----
  let live = null;
  const sig = (items) => items.map((t) => t.uid + ':' + t.x + ':' + t.z + ':' + t.ry + ':' + (t.flip ? 1 : 0)).join('|');
  function syncContents(S) {
    const items = trayItems(), k = sig(items);
    if (k !== S.sig) {
      const before = new Set(S.shells ? S.shells.children.map((c) => c.userData.uid) : []), first = S.sig == null;
      S.sig = k;
      if (S.shells) S.shells.removeFromParent();
      S.shells = contents(items); S.tray.add(S.shells);
      // 新摆上去的：从上面一枚接一枚落下来（读档时那一批不演）
      S.falling = [];
      // 按真实时间算（截图时场景时间可能是冻住的）
      const now = performance.now();
      if (!first) for (const c of S.shells.children) if (!before.has(c.userData.uid)) {
        c.userData.fall = { at: now + DROP * 1000 * S.falling.length, y: c.position.y };
        c.visible = false; S.falling.push(c);
      }
    }
  }
  function syncScene(S) {
    const sp = spot();
    S.root.visible = !!sp;
    if (!sp) return;
    if (S.sp !== sp) { S.sp = sp; S.root.position.set(...sp.position); S.root.rotation.y = sp.yaw; S.root.updateMatrixWorld(true); }
    const inventory = inv();
    if (S.inventory !== inventory) { syncContents(S); S.inventory = inventory; }
    if (animate('tray',S.shells)) { S.falling=[]; return; }
    if (!S.falling.length) return;
    const now = performance.now();
    for (let i = S.falling.length - 1; i >= 0; i--) {
      const c = S.falling[i], f = c.userData.fall;
      if (now < f.at) continue;
      c.visible = true;
      const u = Math.min(1, (now - f.at) / 450);
      c.position.y = f.y + 0.25 * (1 - u * u);
      if (u >= 1) { c.position.y = f.y; c.userData.fall = null; S.falling.splice(i, 1); }
    }
  }
  V3.scene.part({
    id: 'sand-tray', label: '沙盘展示盒', order: 56,
    build(ctx) {
      if (!V3.game || !V3.game.hosted) return null;
      const root = new THREE.Group(); root.name = 'sand-tray-root'; root.visible = false;
      Object.assign(root.userData, { clickable: 'sandTray', layer: 'site' });
      const tray = trayModel(); root.add(tray);
      const S = ctx.sandTray = live = { ctx, root, tray, shells: null, sig: null, sp: null, falling: [] };
      syncScene(S);
      return root;
    },
    update(dt, t, ctx) { if (ctx.sandTray) syncScene(ctx.sandTray); },
    dispose(ctx) { const S = ctx.sandTray; if (!S) return; S.root.removeFromParent(); if (live === S) live = null; ctx.sandTray = null; },
  });

  // ---- 截图：俯视（或斜看），沙盘 + 贝壳 ----
  function snapshot(o = {}) {
    const S = V3.shellIcons; if (!S || !S.shot || !V3.R || !V3.R.renderer) return null;
    const { surface = 'tray', labeled = false } = o;
    const items = o.items || trayItems(surface), own = owners(), labels = [];
    const shells = contents(items, own, surface);
    const g = board(surface); g.add(shells);
    return S.shot(() => g, {
      size: o.size || (labeled ? 1024 : 512), view: { az: 0, el: o.view === 'angle' ? .75 : 1.45 },
      type: o.type || 'image/jpeg', bg: o.bg || '#e3eee9',
      project: labeled && (cam => {
        for (const shell of shells.children) {
          const k = own.get(shell.userData.uid).kind;
          const anchor = V3.photoLabels.project(shell, cam, V3.game.kind(k)?.name || k);
          if (anchor) labels.push(anchor);
        }
      }),
      compose: labeled && (canvas => V3.photoLabels.compose(canvas, labels, { crop: surface === 'sill' ? .48 : .78 })),
    });
  }

  // 传入编辑开始时的版本，防止旧草稿覆盖另一方已保存的摆放。
  async function commit(items, by = 'player', via, surface = 'tray', base = inv()?.[surface]?.rev) {
    if (!inv()?.[surface]) return { ok: false, error: I.error || '请升级小屋服务并重新加载存档' };
    const op = { op: surface + '_set', id: I.id(surface), base, items: items.map((t) => ({ uid: t.uid, x: t.x, z: t.z, ry: t.ry, ...(t.flip ? { flip: true } : {}) })), by };
    if (via) op.via = String(via).slice(0, 128);
    const result = await I.perform(op);
    if (result.ok) V3.shellControls?.hold?.(surface);
    return result;
  }

  // ---- 编辑器 ----
  let E = null;
  const round1 = (v) => Math.round(v * 10) / 10, round3 = (v) => Math.round(v * 1000) / 1000;
  function bound(surface, x, z, item) {
    const margin = surface === 'sill' ? Math.max(1, Math.ceil(item.size / 2) / 10) : 1;
    return R().clampDisplay(spec(surface), x, z, margin);
  }
  // 轻点一枚，优先选不压住其它贝壳且远离边框的位置。拖动仍允许自由叠放。
  function vacant(surface, items, item, own = owners()) {
    const { w, d } = spec(surface);
    let best, score = -Infinity;
    for (let x = -w/2; x <= w/2; x += 2) for (let z = -d/2; z <= d/2; z += 2) {
      let gap = Math.min(w/2-Math.abs(x), d/2-Math.abs(z));
      for (const t of items) gap = Math.min(gap, Math.hypot(x-t.x,z-t.z) - (own.get(t.uid)?.item.size || 0)/20);
      const rank = gap - .04*Math.hypot(x,z);
      if (rank > score) { score = rank; best = { x, z }; }
    }
    return bound(surface, best.x, best.z, item);
  }
  function buildEditor(surface) {
    const name = title(surface), y = baseY(surface);
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    const M = V3.R && V3.R.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = M ? M.toneMapping : THREE.ACESFilmicToneMapping; r.toneMappingExposure = M ? M.toneMappingExposure : 1;
    r.shadowMap.enabled = true;
    r.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0x7f95b5, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(0.5, 1.6, 0.9); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 0.1, far: 4 });
    scene.add(key);
    const tray = board(surface); scene.add(tray);
    const cam = new THREE.PerspectiveCamera(30, 1.5, 0.05, 10);
    const cv = r.domElement; cv.tabIndex = 0; cv.className = 'tray-cv';
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf6c443, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.visible = false; ring.renderOrder = 3; scene.add(ring);
    const count = U.el('span', { class: 'tray-count' }), sel = U.el('div', { class: 'tray-sel' }), strip = U.el('div', { class: 'tray-strip chime-drawer' });
    const status = U.el('span', { class: 'tray-status', role: 'status' });
    const btn = (text, fn, title) => U.el('button', { type: 'button', class: 'tray-btn', title: title || text, onclick: fn }, text);
    const share = btn(V3.characterText('让小鲸鱼也看一眼'), sharePhoto, '把标好名字的摆放图给她看，并分享到 QQ 私聊');
    share.classList.add('tray-share','on');
    const reply = U.el('div', { class: 'tray-reply', role:'status' });
    const card = U.el('div', { class: 'hud-card tray' + (surface === 'sill' ? ' tray-sill' : ''), role: 'dialog', 'aria-label': name },
      U.el('div', { class: 'hud-card-head' },
        U.el('span', { class: 'hud-card-title' }, name), count, status,
        U.el('span', { class: 'tray-head-btns' }, share, btn('拍照', photo, '保存不带标注的照片'), btn('清空', clearAll, '把这里的贝壳收回柜子')),
        U.el('button', { class: 'hud-x', type: 'button', title: '关闭', 'aria-label': '关闭', onclick: () => T.close() }, '✕')),
      U.el('div', { class: 'tray-main' }, U.el('div', { class: 'tray-stage' }, cv), sel, reply, strip));
    E = { surface, share, reply, r, scene, tray, cam, cv, ring, card, count, sel, strip, status, drawDue: U.framePacer(), items: [], rev: -1, dirty: false, saveT: 0, shells: null, own: new Map(),
      selUid: null, drag: null, ghost: null, raf: 0, ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y) };
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('wheel', (e) => { if (!E.selUid) return; e.preventDefault(); turn(e.deltaY > 0 ? 15 : -15); }, { passive: false });
    card.addEventListener('keydown', (e) => {
      if (!E.selUid) return;
      if (e.key === 'q' || e.key === 'Q') turn(-15); else if (e.key === 'e' || e.key === 'E') turn(15);
      else if (e.key === 'Delete' || e.key === 'Backspace') remove(E.selUid);
    });
  }
  function load() {   // 从存档读进编辑器（没有没存的改动时才读，免得冲掉）
    const data = inv()?.[E.surface]; if (!data || E.dirty || E.drag || E.ghost) return;
    if (data.rev === E.rev && E.items.length === data.items.length) return;
    E.rev = data.rev; E.items = data.items.map((t) => ({ ...t }));
    if (E.selUid && !E.items.some((t) => t.uid === E.selUid)) E.selUid = null;
    redraw();
  }
  function redraw() {
    if (!E) return;
    E.own = owners();
    if (E.shells) E.shells.removeFromParent();
    E.shells = contents(E.items, E.own, E.surface); E.tray.add(E.shells);
    E.count.textContent = `${E.items.length} / ${spec(E.surface).max}`;
    fillSel(); fillStrip();
  }
  function fillSel() {
    const t = E.items.find((x) => x.uid === E.selUid), own = t && E.own.get(t.uid);
    E.sel.textContent = ''; if (!t) E.sel.textContent = '轻点下方贝壳放上来，拖动调整位置，选中后可旋转或翻面。';
    const holder = t && E.shells.children.find((c) => c.userData.uid === t.uid);
    E.ring.visible = !!holder;
    if (!t || !own || !holder) return;
    const k = V3.game.kind(own.kind), b = new THREE.Box3().setFromObject(holder), r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + 0.008;
    E.ring.scale.setScalar(r); E.ring.position.set(holder.position.x, baseY(E.surface) + 0.002, holder.position.z);
    const b2 = (text, fn, title) => U.el('button', { type: 'button', class: 'tray-btn sm', title, onclick: fn }, text);
    E.sel.append(U.el('span', { class: 'tray-sel-name' }, (k ? k.name : own.kind) + ' · ' + own.item.size.toFixed(1) + ' mm'),
      b2('⟲', () => turn(-15), '向左转 15°（Q）'), b2('⟳', () => turn(15), '向右转 15°（E / 滚轮）'),
      b2(t.flip ? '翻回来' : '翻面', () => { t.flip = !t.flip; changed(); }, '底朝上 / 正面朝上'), b2('拿走', () => remove(t.uid), '收回柜子（Delete）'));
  }
  function fillStrip() {
    const available = freeItems(E.items, E.surface), groups = [];
    for (const k of V3.game.kinds()) {
      const items = available.get(k.id);
      if (items) groups.push({ k, items: items.sort((a, b) => b.size - a.size) });
    }
    V3.shellPicker(E.strip, groups, {
      noun: '贝壳', pickClass: 'tray-pick',
      empty: E.items.length ? '暂时没有别的空闲贝壳了。' : '还没有能摆的贝壳，去沙滩捡一些，或者把摆在外面的收回柜子。',
      onDrag: (ev, k, it) => fromStrip(ev, ev.currentTarget, k.id, it),
      onPick: it => {
        if (!canAdd()) return;
        put(newShell(it), vacant(E.surface, E.items, it, E.own));
        E.cv.focus({ preventScroll: true });
      },
    });
  }
  function changed() {
    E.dirty = true; redraw();
    clearTimeout(E.saveT); E.saveT = setTimeout(() => save(E), SAVE_MS);
    E.status.textContent = '待保存';
  }
  // Even if this card closes, finish the last edit after the previous write.
  async function save(e) {
    if (!e || !e.dirty) return true;
    if (e.saving) return e.saving;
    clearTimeout(e.saveT);
    e.saving = (async () => {
      while (e.dirty) {
        const items = e.items.map(t => ({ ...t }));
        const r = await commit(items, 'player', undefined, e.surface, e.rev);
        if (!r.ok) {
          e.status.textContent = '';
          toast(r.code === e.surface + '_changed' ? '摆放刚有变化，请查看最新布置后再试。' : r.error, '#f5aa73');
          e.dirty = false; e.rev = -1;
          if (E === e) load();
          return false;
        }
        e.rev = r.inventory[e.surface].rev;
        e.dirty = sig(items) !== sig(e.items);
      }
      e.status.textContent = '已保存';
      return true;
    })().finally(() => { e.saving = null; });
    return e.saving;
  }
  async function sharePhoto() {
    const e = E, bridge = window.__cabinBridge?.api;
    e.share.disabled = true; e.share.textContent = '她正在看…'; e.reply.textContent = '';
    try {
      if (!bridge?.shareShellPhoto) throw Error('请在连接小鲸鱼助手的本机小屋里分享。');
      if (!await save(e) || e !== E) return;
      const image = snapshot({ surface:e.surface, items:e.items, labeled:true });
      if (!image) throw Error('这次没能拍清楚，请再试一次。');
      const result = await bridge.shareShellPhoto(image, e.surface);
      if (!result?.ok || !result.reply) throw Error('还没有收到她的回复。');
      e.reply.textContent = result.reply;
      if (result.qqSent) toast('摆放图和她的回复已发到 QQ 私聊。');
    } catch (err) {
      e.reply.textContent = [err.reply, err.message].filter(Boolean).join('\n');
      if (e !== E) toast(err.message, '#f5aa73');
    } finally {
      e.share.disabled = false; e.share.textContent = '再给她看一眼';
    }
  }
  // 独立离线页没有助手。连接本机服务的页面只有明确获准才可自动布置。
  async function autoAllowed() {
    const api = window.__cabinBridge?.api;
    if (!api?.shellAutoAllowed) return !I.remote;
    try { return await api.shellAutoAllowed() === true; } catch { return false; }
  }

  // 按实例配对，同种贝壳也不会混淆。图片展示最终状态，文字只描述净变化。
  function compareShells(before, after, own = owners()) {
    const previous = new Map(before.map(t => [t.uid, t]));
    const added = [], adjusted = [], removed = [];
    const position = t => [t.x, t.z, deg(t.ry) % 360, !!t.flip];
    const name = t => V3.game.kind(own.get(t.uid)?.kind)?.name || '贝壳';
    for (const t of after) {
      const old = previous.get(t.uid);
      if (!old) added.push([name(t), position(t)]);
      else if (sig([old]) !== sig([t])) adjusted.push([name(t), position(old), position(t)]);
      previous.delete(t.uid);
    }
    for (const t of previous.values()) removed.push([name(t), position(t)]);
    return { before: before.length, after: after.length, unchanged: after.length - added.length - adjusted.length, added, adjusted, removed };
  }

  // Give the model short, visit-local numbers. Only this page can translate them back to owned UIDs.
  const locationOf = surface => surface==='sill'?sillSpot():T.spot();
  function canVisit(surface) {
    const g=V3.game;
    return !!(g?.hosted && g.auto && g.S?.[surface+'Chance']!==0 && I.ready && !I.serverV1 &&
      (surface==='tray' || I.canSill()) && window.__cabinBridge?.api?.planShells && !V3.backgroundPaused() &&
      !V3.arrange?.on && !V3.cabinLife?.paused && !T.isOpen() && V3.env?.state.wx.kind!=='storm');
  }
  function leisureSpot(surface) {
    if (!canVisit(surface) || !V3.shellControls.readyFor(surface)) return null;
    const sp=locationOf(surface), items=trayItems(surface);
    if (!sp?.approach || (!items.length && !freeItems(items,surface).size)) return null;
    return sp;
  }
  function choices(surface,items) {
    const area=spec(surface), own=owners(), ids=[], lines=[
      title(surface)+'，坐标单位厘米，中心为(0,0)，x向右 ±'+area.w/2+'，z向前 ±'+area.d/2+'。最多还能添加 '+(area.max-items.length)+' 枚。',
      '已有编号、名称、花纹、最长边厘米、x、z、角度、翻面'
    ];
    function add(uid,t) {
      const {kind,item}=own.get(uid), n=ids.push(uid);
      lines.push([n,V3.game.kind(kind)?.name||kind,R().pattern(item.pat).name,(item.size/10).toFixed(1),
        ...(t?[t.x,t.z,deg(t.ry),!!t.flip]:[])].join(' '));
    }
    for (const t of items) add(t.uid,t);
    lines.push('可新增编号、名称、花纹、最长边厘米');
    if(items.length<area.max) for(const list of freeItems(items,surface).values()){
      for(const it of list.slice(0,4))add(it.uid);
    }
    return {ids,board:lines.join('\n')};
  }
  let motion=null;
  const stepMs=750;
  function reach(surface) {
    if(motion?.surface!==surface)return 0;
    const progress=(performance.now()-motion.start)/stepMs;
    return progress>=0 && progress<motion.ids.length ? Math.sin(Math.PI*(progress%1)) : 0;
  }
  // Synchronize reach, lift and landing on both boards. The inventory is still committed exactly once.
  function animate(surface,group) {
    const m=motion;
    if(m?.surface!==surface || !group || inv()?.[surface]?.rev!==m.rev)return false;
    const elapsed=performance.now()-m.start;
    for (const o of group.children) {
      const index=m.ids.indexOf(o.userData.uid);
      if(index<0)continue;
      const t=m.after.find(row=>row.uid===o.userData.uid), old=m.before.find(row=>row.uid===t.uid);
      const u=Math.max(0,Math.min(1,(elapsed/stepMs-index-.15)/.7));
      o.visible=!!old || u>0;
      o.position.set(((old?.x??t.x)*(1-u)+t.x*u)/100,(surface==='sill'?.001:SAND-.003)+.12*Math.sin(Math.PI*u),
        ((old?.z??t.z)*(1-u)+t.z*u)/100);
      o.rotation.y=(old?.ry??t.ry)*(1-u)+t.ry*u;
    }
    if(elapsed>=m.ids.length*stepMs)motion=null;
    return true;
  }
  async function design(surface,current) {
    const valid=()=>current() && canVisit(surface);
    if (!valid() || !leisureSpot(surface) || !await autoAllowed() || !valid() || !leisureSpot(surface)) return null;
    const before=T.items(surface), rev=inv()[surface].rev, {ids,board}=choices(surface,before);
    const image=T.snapshot({surface,labeled:true});
    if (!image || !ids.length) return null;
    V3.shellControls.hold(surface,3600000);
    const plan=await window.__cabinBridge.api.planShells(surface,image,board);
    if (!valid() || !Array.isArray(plan?.steps) || plan.steps.length>12 || rev!==inv()[surface].rev) return null;
    if (!plan.steps.length) return {duration:0};
    if (!await autoAllowed() || !valid() || rev!==inv()[surface].rev) return null;
    const used=new Set(), ops=[], area=spec(surface);
    for (const row of plan.steps) {
      if (!Array.isArray(row) || row.length!==5) return null;
      const [n,x,z,ry,flip]=row;
      if (!Number.isSafeInteger(n) || n<1 || n>ids.length || used.has(n) || ![x,z,ry].every(Number.isFinite) ||
          Math.abs(x)>area.w/2 || Math.abs(z)>area.d/2 || Math.abs(ry)>360 || typeof flip!=='boolean') return null;
      used.add(n);
      ops.push({op:n<=before.length?'move':'place',uid:ids[n-1],x,z,ry,flip});
    }
    const out=applyOps(before,ops,surface);
    if (out.results.some(r=>!r.ok) || sig(before)===sig(out.items)) return null;
    const result=await commit(out.items,'girl',undefined,surface,rev);
    if (!result.ok || result.applied===false) return null;
    const after=T.items(surface), count=after.length-before.length;
    V3.shellControls.hold(surface,3600000);
    V3.emit('game:cabin-event',{type:surface==='sill'?'window_display':'tray_arrange',id:I.id(surface+'-event'),at:Date.now(),
      text:'她在'+(surface==='sill'?'阁楼窗台':'门廊沙盘')+'重新布置了贝壳',detail:{by:'girl',placed:count,total:after.length}});
    if (!valid() || inv()[surface].rev!==rev+1) return null;
    motion={surface,rev:rev+1,ids:ops.map(o=>o.uid),before,after,start:performance.now()};
    T.offerPhoto(surface,before);
    return {duration:ops.length*stepMs/1000+1,idea:typeof plan.idea==='string'?plan.idea.slice(0,48):''};
  }

  // 8 秒内连续摆放用第一次保存前的布局作基线。玩家改过、版本跳变或撤回时丢弃旧分享。
  const shareTimers = new Map();
  function offerPhoto(surface, before) {
    const api = window.__cabinBridge?.api;
    if (!api?.shareShellPhoto) return;
    const prior = shareTimers.get(surface);
    clearTimeout(prior?.timer);
    shareTimers.delete(surface);
    const rev = inv()[surface].rev, items = trayItems(surface);
    const baseline = prior && prior.rev + 1 === rev && prior.signature === sig(before) ? prior.baseline : before;
    const comparison = compareShells(baseline, items);
    if (!items.length || comparison.unchanged === items.length && baseline.length === items.length) return;
    const pending = { rev, baseline, signature: sig(items) };
    shareTimers.set(surface, pending);
    pending.timer = setTimeout(async () => {
      try {
        if (!await autoAllowed() || shareTimers.get(surface) !== pending || inv()?.[surface]?.rev !== rev ||
            sig(trayItems(surface)) !== pending.signature || (E?.surface === surface && (E.dirty || E.drag || E.ghost))) return;
        shareTimers.delete(surface);
        const image = snapshot({ surface, labeled:true });
        if (image) await api.shareShellPhoto(image, surface, 'girl', comparison);
      } catch (error) { toast(error.message || '她的摆放图暂时没能送到。', '#f5aa73'); }
      finally { if (shareTimers.get(surface) === pending) shareTimers.delete(surface); }
    }, Math.max(8000, motion?.surface===surface ? motion.ids.length*stepMs+500 : 0));
  }
  function turn(deg) { const t = E.items.find((x) => x.uid === E.selUid); if (!t) return; t.ry = round3(t.ry - deg * Math.PI / 180); changed(); }
  function remove(uid) { E.items = E.items.filter((t) => t.uid !== uid); if (E.selUid === uid) E.selUid = null; changed(); }
  function clearAll() {
    if (!E.items.length) return;
    if (!(E.clearT > performance.now())) { E.clearT = performance.now() + 3000; toast('再点一次「清空」，把这里的贝壳都收回柜子。'); return; }
    E.items = []; E.selUid = null; changed();
  }
  function photo() {
    const url = snapshot({ size: 1024, surface: E.surface, items: E.items, type: 'image/png' });
    if (!url) return;
    const a = U.el('a', { href: url, download: title(E.surface) + '-' + new Date().toISOString().slice(0, 10) + '.png' });
    a.click();
    toast('拍好了，图片已经保存。');
  }
  // 屏幕坐标 → 沙面上的厘米坐标（不在沙盘里 → null）
  function sandAt(cx, cy) {
    const rc = E.cv.getBoundingClientRect();
    E.ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
    E.ray.setFromCamera(E.ndc, E.cam);
    const p = E.ray.ray.intersectPlane(E.plane, new THREE.Vector3());
    if (!p) return null;
    const x = p.x * 100, z = p.z * 100, T2 = spec(E.surface);
    return Math.abs(x) <= T2.w / 2 && Math.abs(z) <= T2.d / 2 ? { x, z } : null;
  }
  function shellAt(cx, cy) {
    const rc = E.cv.getBoundingClientRect();
    E.ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
    E.ray.setFromCamera(E.ndc, E.cam);
    const hit = E.ray.intersectObject(E.shells, true)[0];
    for (let o = hit && hit.object; o; o = o.parent) if (o.userData.uid) return o.userData.uid;
    return null;
  }
  function onDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    E.cv.focus({preventScroll:true});
    const uid = shellAt(e.clientX, e.clientY);
    E.selUid = uid; fillSel();
    if (!uid) return;
    const t = E.items.find((x) => x.uid === uid), p = sandAt(e.clientX, e.clientY);
    if (!t || !p) return;
    try { E.cv.setPointerCapture(e.pointerId); } catch (_) { /* 没关系 */ }
    E.drag = { id: e.pointerId, t, dx: t.x - p.x, dz: t.z - p.z, moved: false };
    const move = (ev) => {
      const d = E && E.drag; if (!d || ev.pointerId !== d.id) return;
      const q = sandAt(ev.clientX, ev.clientY); if (!q) return;
      Object.assign(d.t, bound(E.surface, q.x+d.dx, q.z+d.dz, E.own.get(d.t.uid).item)); d.moved = true;
      const h = E.shells.children.find((c) => c.userData.uid === d.t.uid);
      if (h) { h.position.x = d.t.x / 100; h.position.z = d.t.z / 100; E.ring.position.x = h.position.x; E.ring.position.z = h.position.z; }
    };
    const up = (ev) => {
      const d = E && E.drag; if (!d || ev.pointerId !== d.id) return;
      E.cv.removeEventListener('pointermove', move); E.cv.removeEventListener('pointerup', up); E.cv.removeEventListener('pointercancel', up);
      E.drag = null;
      if (d.moved) changed(); else load();
    };
    E.cv.addEventListener('pointermove', move); E.cv.addEventListener('pointerup', up); E.cv.addEventListener('pointercancel', up);
  }
  function canAdd() {
    if (E.ghost || E.drag) return false;
    if (E.items.length < spec(E.surface).max) return true;
    toast(`${title(E.surface)}最多摆 ${spec(E.surface).max} 枚。`);
    return false;
  }
  const newShell = it => ({ uid: it.uid, x: 0, z: 0, ry: round3((Math.random() - 0.5) * 1.2) });
  function put(t, point) {
    E.items.push({ ...t, ...point });
    E.selUid = t.uid;
    changed();
  }
  // 从下面一排拖一枚出来，指针在展示面上时预览跟着走，松手放下。
  function fromStrip(e, el, kind, it) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); E.cv.focus({preventScroll:true});
    if (!canAdd()) return;
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* 没关系 */ }
    const t = newShell(it);
    const editor = E, ghost = E.ghost = shellObj(t, { kind, item: it }, E.surface); ghost.visible = false; E.tray.add(ghost);
    const d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, at: null };
    const move = (ev) => {
      if (ev.pointerId !== d.id) return;
      if (editor !== E) return;
      const p = sandAt(ev.clientX, ev.clientY);
      d.at = p && bound(E.surface, p.x, p.z, it);
      ghost.visible = !!d.at;
      if (d.at) { ghost.position.x = d.at.x / 100; ghost.position.z = d.at.z / 100; }
    };
    const up = (ev) => {
      if (ev.pointerId !== d.id) return;
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      ghost.removeFromParent(); if (editor !== E) return;
      E.ghost = null;
      if (ev.type === 'pointerup' && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6) {
        d.at = vacant(E.surface, E.items, it, E.own);
      }
      if (ev.type !== 'pointerup' || !d.at) { load(); return; }
      put(t, d.at);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  function frame(now) {
    if (!E) return;
    E.raf = requestAnimationFrame(frame);
    if (!E.drawDue(now)) return;
    const box = E.cv.parentElement.getBoundingClientRect(), w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    if (E.cv.width !== Math.round(w * E.r.getPixelRatio()) || E.cv.height !== Math.round(h * E.r.getPixelRatio())) {
      E.r.setSize(w, h, false); E.cam.aspect = w / h;
      const area = spec(E.surface), y = baseY(E.surface);
      const s = Math.max((area.d/100+.14)*1.8, (area.w/100+.18)*1.95/E.cam.aspect);
      E.cam.position.set(0, y + .94*s, .36*s); E.cam.lookAt(0, y, .018); E.cam.updateProjectionMatrix();
    }
    E.r.render(E.scene, E.cam);
  }
  function closeEditor() {
    if (!E) return;
    clearTimeout(E.saveT); void save(E);
    cancelAnimationFrame(E.raf);
    E.ring.geometry.dispose(); E.ring.material.dispose();
    E.r.dispose(); E.r.forceContextLoss();
    E = null;
  }

  // ---- 小鲸鱼的工具 sand_tray（58-cabin-tools；桥接见 docs/CABIN-TOOLS-BRIDGE.md）----
  // look：看看沙盘现在摆了什么、还有哪些贝壳能用；apply：按顺序执行 ops（place / move / remove / clear），整盘存档（by 'girl'，via = 对话 id），
  // 然后她走到沙盘前看一眼（场景里贝壳一枚接一枚落下）。两种都回：文字说明 + 俯视草图（字符格子）+ 可选的俯视截图。
  const deg = (r) => Math.round(((r * 180 / Math.PI) % 360 + 360) % 360), rad = (d) => round3(d * Math.PI / 180);
  const SYM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function kindOf(q) {
    if (typeof q !== 'string' || !q.trim()) return null;
    q = q.trim();
    return V3.game.kinds().find((k) => k.id === q || k.name === q) || V3.game.kinds().find((k) => k.name.includes(q) || q.includes(k.name)) || null;
  }
  function freeItems(items, surface = 'tray') {
    const x = inv(), inTray = new Set(items.map((t) => t.uid)), placed = x ? R().usedUids(x, surface) : new Set(), out = new Map();
    for (const [kind, f] of Object.entries(x ? x.found : {})) {
      if (surface === 'sill' && !R().decoratable(V3.game.kind(kind))) continue;
      const list = f.items.filter((it) => !inTray.has(it.uid) && !placed.has(it.uid));
      if (list.length) out.set(kind, list);
    }
    return out;
  }
  function choose(list, prefer) {
    const rare = (it) => (R().pattern(it.pat).rare ? 1 : 0);
    const by = prefer === 'small' ? (a, b) => a.size - b.size : prefer === 'rare' ? (a, b) => rare(b) - rare(a) || b.size - a.size : (a, b) => b.size - a.size;
    return list.slice().sort(by)[0] || null;
  }
  function applyOps(start, ops, surface = 'tray') {
    let items = start.map((t) => ({ ...t }));
    const results = [], own = owners(), T2 = spec(surface), num = (v) => typeof v === 'number' && Number.isFinite(v);
    const place = (t, o) => {
      const x = num(o.x) ? o.x : t.x, z = num(o.z) ? o.z : t.z;
      Object.assign(t, bound(surface, x, z, own.get(t.uid).item));
      const clamped = t.x !== round1(x) || t.z !== round1(z);
      if (num(o.ry)) t.ry = rad(o.ry);
      if (typeof o.flip === 'boolean') { if (o.flip) t.flip = true; else delete t.flip; }
      return clamped;
    };
    (Array.isArray(ops) ? ops : []).slice(0, 200).forEach((o, i) => {
      const r = { i, op: o && o.op };
      results.push(r);
      if (!o || typeof o !== 'object') { r.error = 'bad_op'; return; }
      if (o.op === 'clear') { items = []; r.ok = true; return; }
      if (o.op === 'remove' || o.op === 'move') {
        const t = items.find((x) => x.uid === o.uid);
        if (!t) { r.error = 'not_in_tray'; return; }
        if (o.op === 'remove') items = items.filter((x) => x !== t); else r.clamped = place(t, o) || undefined;
        r.ok = true; r.uid = t.uid; return;
      }
      if (o.op !== 'place') { r.error = 'bad_op'; return; }
      if (!num(o.x) || !num(o.z)) { r.error = 'need_x_z'; return; }
      if (items.length >= T2.max) { r.error = 'tray_full'; return; }
      const free = freeItems(items, surface);
      let it = null, kind = null;
      if (o.uid) {
        for (const [k, list] of free) { const f = list.find((x) => x.uid === o.uid); if (f) { it = f; kind = k; } }
        if (!it) { r.error = items.some((x) => x.uid === o.uid) ? 'already_in_tray' : 'not_available'; return; }
      } else {
        const k = kindOf(o.kind);
        if (!k) { r.error = 'unknown_kind'; return; }
        kind = k.id; it = choose(free.get(k.id) || [], o.prefer);
        if (!it) { r.error = 'none_free'; r.kind = k.id; return; }
      }
      const t = { uid: it.uid, x: 0, z: 0, ry: 0 };
      r.clamped = place(t, o) || undefined;
      items.push(t);
      Object.assign(r, { ok: true, uid: it.uid, kind });
    });
    return { items, results };
  }
  // 俯视草图：每格 3 × 3 cm（90 × 60 的沙盘 = 30 × 20 格），每种贝壳一个字母，按尺寸占格子；上 = 靠墙（后）、下 = 朝外（前）
  function sketch(items, own, surface = 'tray') {
    const T2 = spec(surface), C = 3, cols = Math.round(T2.w / C), rows = Math.round(T2.d / C), g = Array.from({ length: rows }, () => Array(cols).fill('.'));
    const sym = new Map();
    for (const t of items) {
      const o = own.get(t.uid); if (!o) continue;
      if (!sym.has(o.kind)) sym.set(o.kind, SYM[sym.size % SYM.length]);
      const s = sym.get(o.kind), r = o.item.size / 10 / 2;   // 半径（厘米）≈ 最长边的一半
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const cx = -T2.w / 2 + (x + 0.5) * C, cz = -T2.d / 2 + (y + 0.5) * C;
        if (Math.hypot(cx - t.x, cz - t.z) <= Math.max(r * 0.8, C * 0.6)) g[y][x] = s;
      }
    }
    const legend = [...sym].map(([k, s]) => s + '=' + ((V3.game.kind(k) || {}).name || k)).join(' ');
    return ['+' + '-'.repeat(cols) + '+  ← 后（靠墙）', ...g.map((r) => '|' + r.join('') + '|'), '+' + '-'.repeat(cols) + '+  ← 前（朝外）', '图例：' + (legend || '（空）')].join('\n');
  }
  const ERR = { bad_op: '看不懂这一步', not_in_tray: '这里没有这一枚', need_x_z: '放的时候要给 x 和 z', tray_full: '这里已经摆满了',
    already_in_tray: '这一枚已经摆在这里了，用 move', not_available: '这一枚现在不能用（不在收藏里或摆在别处）', unknown_kind: '不认识这种贝壳', none_free: '这一种没有空闲的了' };
  function report(items, results, own, surface) {
    const T2 = spec(surface), lines = [`${title(surface)}：内框 ${T2.w} × ${T2.d} 厘米。坐标单位厘米，原点在正中间；x 从 -${T2.w / 2}（左）到 ${T2.w / 2}（右），z 从 -${T2.d / 2}（后，靠墙）到 ${T2.d / 2}（前，朝外）；朝向 ry 用角度。贝壳都是真实大小（尺寸是最长边，毫米）。`];
    if (results) {
      lines.push('', '这次的操作：');
      for (const r of results) {
        const o = r.uid && own.get(r.uid), name = o ? (V3.game.kind(o.kind) || {}).name : r.kind ? (V3.game.kind(r.kind) || {}).name : '';
        lines.push(`  ${r.i + 1}. ${r.op || '?'} ${r.ok ? '成功' : '失败：' + (ERR[r.error] || r.error)}${name ? ' ' + name : ''}${r.uid ? '（' + r.uid + '）' : ''}${r.clamped ? '（超出边界，已挪回范围内）' : ''}`);
      }
    }
    lines.push('', `现在摆着 ${items.length} / ${T2.max} 枚：`);
    for (const t of items) {
      const o = own.get(t.uid); if (!o) continue;
      const k = V3.game.kind(o.kind), pat = R().pattern(o.item.pat), c = R().crown(k, o.item.size);
      lines.push(`  - ${t.uid}：${k ? k.name : o.kind} ${o.item.size.toFixed(1)}mm ${pat.name}${c ? (c === 'big' ? ' 大金冠' : ' 小金冠') : ''} 在 (${t.x}, ${t.z}) 朝向 ${deg(t.ry)}°${t.flip ? ' 翻面' : ''}`);
    }
    lines.push('', '俯视草图（每格 3 厘米）：', sketch(items, own, surface));
    const free = freeItems(items, surface);
    lines.push('', '还能用的贝壳（place 时给 kind 就行，会挑一枚；prefer: big / small / rare）：');
    if (!free.size) lines.push('  （没有了）');
    for (const [kind, list] of free) {
      const k = V3.game.kind(kind), sizes = list.map((it) => it.size), rare = list.filter((it) => R().pattern(it.pat).rare).length;
      lines.push(`  - ${kind}（${k ? k.name : kind}）× ${list.length}，${Math.min(...sizes).toFixed(0)}–${Math.max(...sizes).toFixed(0)} mm${rare ? `，其中稀有花纹 ${rare} 枚` : ''}`);
    }
    return lines.join('\n');
  }
  function lookAt(surface) {   // 她走到沙盘前，面朝沙盘待一会儿（不说话：对话里她自己会说）
    const a = V3.actor, sp = surface === 'sill' ? sillSpot() : spot();
    if (!a || !sp || a.resting || a.held || !a.goto) return;
    if (a.behavior?.kind !== 'reply_private' && (a.behavior || !['idle', 'wander'].includes(a.state))) return;
    void Promise.resolve(a.goto(sp.approach[0], sp.approach[2], sp.approach[1])).then((ok) => {
      if (ok && a.respond && !a.behavior) a.respond('', { seconds: 3, facePoint: sp.position });
    }).catch(() => {});
  }
  async function runTool(args, ctx, surface) {
    if (!I || !I.ready) return { ok: false, error: 'inventory_unavailable', text: '小屋存档还没读好，等一会儿再试。' };
    if (I.serverV1 || surface === 'sill' && !I.canSill()) return { ok: false, error: 'old_server', text: '请升级小屋服务。' };
    if (surface === 'sill' && V3.shellDecor && !sillSpot() && args.action === 'apply') return { ok:false, error:'no_sill', text:'阁楼窗台现在不能摆放。' };
    if (E?.surface === surface && (E.dirty || E.drag || E.ghost)) return { ok:false, error:'editing', text:'玩家还在摆放，请稍后再看。' };
    const wantImage = args.image !== false;
    if (args.action !== 'apply') {
      const items = trayItems(surface), own = owners();
      return { ok: true, text: report(items, null, own, surface), result: { items }, ...(wantImage ? { image: snapshot({ items, surface, labeled:true }) || undefined } : {}) };
    }
    let out = null;
    for (let tries = 0; tries < 2; tries++) {   // 别处（玩家的编辑器）刚改过：按最新的再做一遍
      if (!await autoAllowed()) return { ok: false, error: 'shell_paused', text: '静默或拉闸期间暂停助手摆贝壳。' };
      if (E?.surface === surface && (E.dirty || E.drag || E.ghost)) return { ok:false, error:'editing', text:'玩家还在摆放，请稍后再看。' };
      const before = trayItems(surface);
      out = applyOps(before, args.ops, surface);
      if (!out.results.some((r) => r.ok)) break;
      const r = await commit(out.items, 'girl', ctx.via, surface);
      if (r.ok) {
        out.saved = true;
        const saved = trayItems(surface);
        out.comparison = compareShells(before, saved);
        if (args.share !== false && out.results.every(step => step.ok) && sig(before) !== sig(saved)) offerPhoto(surface, before);
        break;
      }
      if (r.code !== surface + '_changed' || tries === 1 || args.ops?.some?.(op => op?.op !== 'place')) return { ok: false, error: r.code || 'save_failed', text: '存档失败：' + r.error };
      await I.refresh();
    }
    const items = trayItems(surface), own = owners();
    if (out.saved) {
      const n = out.comparison.added.length;
      V3.emit('game:cabin-event', { type: surface === 'sill' ? 'window_display' : 'tray_arrange', id: I.id(surface+'-event'), at: Date.now(), text: `她在${surface === 'sill' ? '阁楼窗台上' : '门廊的沙盘里'}${n ? '摆了' + n + '枚贝壳' : '重新摆了贝壳'}`,
        detail: { by: 'girl', via: ctx.via, placed: n, total: items.length } });
      lookAt(surface);
    }
    const c = out.comparison;
    const delta = c ? '摆放前 ' + c.before + ' 枚，现在 ' + c.after + ' 枚。新增 ' + c.added.length + ' 枚，调整 ' + c.adjusted.length + ' 枚，收回 ' + c.removed.length + ' 枚，原样保留 ' + c.unchanged + ' 枚。\n' : '';
    return { ok: out.results.every((r) => r.ok), text: delta + report(items, out.results, own, surface), result: { items, results: out.results, saved: !!out.saved },
      ...(wantImage ? { image: snapshot({ items, surface, labeled:true }) || undefined } : {}) };
  }
  if (V3.cabinTools) for (const surface of ['tray','sill']) {
    const area = spec(surface);
    V3.cabinTools.register({
      name: surface === 'sill' ? 'window_sill' : 'sand_tray',
      description: `${title(surface)}（${area.w} × ${area.d} 厘米，最多 ${area.max} 枚，贝壳按真实大小摆放）。你可以用它把收集到的贝壳摆成图案给玩家看。` +
        'action=look 先看看现在摆了什么、还有哪些贝壳能用；action=apply 按顺序执行 ops 并保存，返回摆好后的文字说明、俯视草图和俯视图。' +
        `坐标单位厘米，原点在展示面正中：x 向右（-${area.w / 2}…${area.w / 2}），z 向前（-${area.d / 2} 靠墙…${area.d / 2} 朝外）；ry 是朝向角度。贝壳最长边 3–20 厘米，摆的时候留够间距。`,
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['look', 'apply'], description: 'look = 只看；apply = 执行 ops 并保存' },
          ops: {
            type: 'array', maxItems: 200, description: 'apply 时按顺序执行的操作',
            items: {
              type: 'object',
              properties: {
                op: { type: 'string', enum: ['place', 'move', 'remove', 'clear'], description: 'place 放一枚；move 挪 / 转 / 翻已有的一枚；remove 拿走一枚；clear 全部拿走' },
                kind: { type: 'string', description: 'place：贝壳种类 id 或中文名（会从这一种里挑一枚空闲的）' },
                uid: { type: 'string', description: '指定某一枚（look 的结果里有）；move / remove 必须给' },
                prefer: { type: 'string', enum: ['big', 'small', 'rare'], description: 'place 只给 kind 时挑哪一枚：最大（默认）/ 最小 / 稀有花纹优先' },
                x: { type: 'number', description: `厘米，-${area.w / 2}（左）到 ${area.w / 2}（右）` },
                z: { type: 'number', description: `厘米，-${area.d / 2}（后，靠墙）到 ${area.d / 2}（前，朝外）` },
                ry: { type: 'number', description: '朝向，角度' },
                flip: { type: 'boolean', description: 'true = 翻过来底朝上' },
              },
              required: ['op'],
            },
          },
          share: { type: 'boolean', description: '摆好后主动把成品图分享到主人 QQ 私聊（默认开启，中间步骤请设 false）。' },
          image: { type: 'boolean', description: '要不要附俯视图（默认要；看不了图的模型可以传 false）' },
        },
        required: ['action'],
      },
      run: (args, ctx) => runTool(args, ctx, surface),
    });
  }

  const T = V3.sandTray = {
    open(surface = 'tray') {
      if (!I || !I.ready) { toast(I && I.error || '小屋存档还在加载'); return null; }
      if (I.serverV1) { toast('小屋服务还是旧版存档，展示盒要等它升级（见 docs/INVENTORY-V2.md）。', '#f5aa73'); return null; }
      if (surface === 'sill' && !I.canSill()) { toast('请升级小屋服务后再摆窗台。'); return null; }
      if (E?.surface === surface) return E.card;
      if (E) T.close();
      buildEditor(surface);
      H.modal(E.card, { name: 'tray', cls:'tray-modal', onClose: closeEditor,
        onBackdrop: surface === 'sill' ? () => {
          V3.shoreView?.keepView(E.card);
          T.close();
        } : null });
      E.rev = -1; E.dirty = false; load();
      cancelAnimationFrame(E.raf); E.raf = requestAnimationFrame(frame);
      return E.card;
    },
    close: () => H.closeModal('tray'),
    isOpen: () => !!(H && H.modalOpen && H.modalOpen('tray')),
    items: surface => trayItems(surface).map((t) => ({ ...t })),
    makeShell: t => shellObj(t, owners().get(t.uid), 'sill'),
    canVisit, leisureSpot, design, animate, reach,
    sillModel, vacant, autoAllowed, compareShells, offerPhoto, owners, spot, snapshot, commit, contents, trayModel, applyOps, sketch,
    objects: () => (live && live.root.visible ? [live.root] : []),
    SAND, W, D,
  };
  V3.on('inventory:change', () => {
    if (!E) return;
    if (E.ghost || E.drag) return;
    if (E.dirty || E.rev === inv()?.[E.surface]?.rev) fillStrip(); else load();
  });
  V3.on('game:open', (what) => { if (what === 'tray' && H.mounted) T.open(); });

  // ---- token ----
  V3.viewTokens.tray = (v) => { if (v !== '0') T.open(); else T.close(); };
  // traytool=heart|look：按小鲸鱼的工具调一次（heart = 用能用的贝壳摆个爱心），把回给模型的图和文字铺在屏幕上（核对用）
  V3.viewTokens.traytool = async (v) => {
    const ops = [];
    if (v === 'heart') {
      ops.push({ op: 'clear' });
      const kinds = [...freeItems([]).keys()];
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2, x = 16 * Math.sin(t) ** 3, z = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        ops.push({ op: 'place', kind: kinds[i % kinds.length], prefer: 'small', x: round1(x * 2.2), z: round1(z * 1.6 + 2), ry: Math.round(t * 57) });
      }
    }
    const r = await V3.cabinTools.call('sand_tray', v === 'heart' ? { action: 'apply', ops, share:false } : { action: 'look' }, { via: 'token' });
    const old = document.getElementById('v3-traytool'); if (old) old.remove();
    document.body.append(U.el('div', { id: 'v3-traytool', style: { position: 'fixed', inset: '0', zIndex: '70', display: 'flex', gap: '12px', padding: '12px', background: '#1e2a56' } },
      r.image ? U.el('img', { src: r.image, style: { width: '512px', height: '512px', flex: 'none' } }) : null,
      U.el('pre', { style: { margin: '0', color: '#fff', font: '11px/1.25 monospace', whiteSpace: 'pre-wrap', overflow: 'hidden' } }, r.text)));
  };
  V3.viewTokens.traydemo = async (v) => {   // 本地存档：把能用的贝壳随便摆 n 枚（截图用）
    if (!I.ready || I.remote) return;
    const n = Math.max(1, Math.min(R().TRAY.max, Number(v) || 12)), x = inv(), placed = R().usedUids(x, 'tray'), items = [];
    for (const f of Object.values(x.found)) for (const it of f.items) if (!placed.has(it.uid) && items.length < n) {
      const i = items.length;
      items.push({ uid: it.uid, x: round1(-38 + (i % 8) * 11), z: round1(-22 + Math.floor(i / 8) * 13), ry: round3(i * 0.7) });
    }
    await commit(items, 'player');
  };
})(window.V3);
