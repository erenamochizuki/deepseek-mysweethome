(function (V3) {
  'use strict';
  const views = {
    hermit:   { az: -.48, el: .30, dist: 1.38, width: .72, height: .50 },
    crab:     { az: Math.PI - .18, el: .26, dist: 1.85, width: .94, height: .52 },
    swimPost: { az: -2.38, el: .31, dist: 2.85, width: .90, height: 1.48 },
    homeTank: { az:.20, el:.13, dist:.85, width:.56, height:.31 },
    returnFish: {az:-1.03,el:.57,dist:2.1,width:1.15,height:.76},
    artDesk: { az: 1.3, el: .85, dist: 2.9, width: 2.35, height: 1.7, center: [0, .12, .56] },
    recipeDesk: { az: -.16, el: .24, dist: 2.6, width: 1.35, height: 1.7, center: [0, .9, .12] },
    windowGarden: { az: Math.PI + .10, el: .27, dist: 1.45, width: .60, height: .66, center: [0, .22, 0] },
    shellSill: { az: 0, el: .78, dist: 1.55, width: 1.36, height: .77, center: [0, .064, 0] },
    sandTray: { az: 0, el: 1.02, dist: 1.95, width: 1.40, height: 1.03, center: [0, .365, 0] },
  };
  const aim = new THREE.Vector3();
  let tracking = null, editor = null;
  const animate = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const busy = () => !V3.R?.ctl?.enabled || V3.arrange?.on || V3.fb?.enabled;
  const canWatchCrab = () => {
    const pose = V3.sealife?.crab?.now?.();
    return !busy() && !!pose && pose.k !== 'hide';
  };
  function anchor(kind, object) {
    if (views[kind].center) return object.localToWorld(aim.fromArray(views[kind].center));
    if(kind==='returnFish')return object.visible?object.getWorldPosition(aim):null;
    if (kind === 'homeTank') return object.localToWorld(aim.set(0,.12*object.userData.tankHeight,0));
    if (kind !== 'crab') return object.localToWorld(aim.set(0, kind === 'hermit' ? 4.8 : .63, kind === 'hermit' ? 0 : .08));
    const crab = V3.sealife?.crab, pose = crab?.now();
    if (!pose) return null;
    const [mouthX, mouthZ] = crab.plan.M;
    if (pose.k === 'hide' || (pose.z > mouthZ && Math.abs(pose.x - mouthX) < .12)) {
      return aim.set(mouthX, V3.terrain.crabFloorY(mouthX, mouthZ) + .15, mouthZ);
    }
    return aim.set(pose.x, pose.y + .15, pose.z);
  }
  function focus(kind, object, panel = V3.shore?.panel) {
    const view = views[kind];
    if (!view || busy() || !object?.isObject3D || (kind === 'crab' && !canWatchCrab())) return false;
    if (!anchor(kind, object)) return false;
    const { ctl, camera, canvas } = V3.R;
    let freeWidth = 1, freeHeight = 1;
    if (kind === 'crab') {
      if (panel?.classList.contains('shore-closeup')) V3.shore.close();
    } else if (panel) {
      if (panel === V3.shore?.panel) panel.classList.add('shore-closeup');
      const screen = canvas.getBoundingClientRect(), box = panel.getBoundingClientRect();
      const left = (box.left - screen.left) / screen.width, above = (box.top - screen.top) / screen.height;
      // A phone in landscape leaves 35% of the width next to the editor.
      const sideMin = kind === 'shellSill' || kind === 'sandTray' ? .30 : .40;
      if (left >= sideMin) freeWidth = V3.util.clamp(left, sideMin, 1);
      else freeHeight = V3.util.clamp(above, .25, 1);
    }
    const slope = Math.tan(camera.fov * Math.PI / 360), aspect = camera.aspect;
    const size = kind === 'homeTank' ? object.userData.tankWidth : 1;
    const dist = size * Math.max(view.dist, view.width / (2 * slope * aspect * freeWidth), view.height / (2 * slope * freeHeight));
    const across = dist * slope * aspect * (1 - freeWidth), down = dist * slope * (1 - freeHeight);
    const front = view.center && object.getWorldDirection(new THREE.Vector3());
    const yaw = front ? Math.atan2(front.x, front.z) : kind === 'homeTank' ? object.rotation.y : 0;
    const direction = view.az + yaw;
    const sin = Math.sin(direction), cos = Math.cos(direction), tilt = down * Math.sin(view.el);
    const offset = new THREE.Vector3(across * cos + tilt * sin, -down * Math.cos(view.el), -across * sin + tilt * cos);
    const delta = direction - ctl.az, az = ctl.az + Math.atan2(Math.sin(delta), Math.cos(delta));
    if (panel && (kind === 'shellSill' || kind === 'sandTray')) {
      const before = editor?.before || { ...ctl.g, target: ctl.g.target.clone(), follow: V3.follow?.on() };
      editor = { kind, object, panel, before, width: canvas.width, height: canvas.height };
    } else editor = null;
    V3.follow?.set(false);
    ctl.set({ target: aim.add(offset), az, el: view.el, dist }, animate());
    tracking = kind === 'hermit' || kind === 'crab' || kind === 'returnFish' ? { kind, object, panel, offset, last: aim.clone() } : null;
    return true;
  }
  V3.on('frame', () => {
    if (editor) {
      const { kind, object, panel, before, width, height } = editor;
      const { canvas, ctl } = V3.R;
      // The modal can close via Escape, a backdrop click, or a different HUD tool.
      if (!panel.isConnected) {
        editor = null;
        ctl.set(before, animate());
        if (before.follow) V3.follow?.set(true);
      } else if (canvas.width !== width || canvas.height !== height) {
        focus(kind, object, panel);
      }
      return;
    }
    if (!tracking) return;
    const { kind, object, panel, offset, last } = tracking, ctl = V3.R?.ctl;
    if (busy() || !object.parent || V3.follow?.on() || !ctl.g.target.equals(last) ||
        (kind !== 'crab' && !panel?.isConnected) || !anchor(kind, object)) { tracking = null; return; }
    ctl.g.target.copy(last.copy(aim).add(offset));
    if (kind === 'crab' && V3.sealife.crab.now().k === 'hide') tracking = null;
  });
  V3.on('model', () => { tracking = editor = null; });
  function keepView(panel) {
    if (editor?.panel === panel) editor = null;
  }
  V3.shoreView = { focus, canWatchCrab, keepView };
})(window.V3);
