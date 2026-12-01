// Clawd's short feet and solid block hands have their own motion vocabulary.
// Shared by the beach actor and model preview; input time alone determines a pose.
(function (V3) {
  'use strict';
  const UNIT = 1 / 32, TAU = Math.PI * 2;
  const clamp = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  function create(bones) {
    // R transforms positions; N is inverse-transpose(R), for the squashed hands.
    // Both are row-major. Offsets are metres, added after the bone pivot and bob.
    const transforms = Array.from({ length: 9 }, () => ({
      R: new Float64Array(9), N: new Float64Array(9), offset: [0, 0, 0],
    }));
    const result = { bob: 0, transforms };
    const feet = [1, 2, 4, 5];
    const bottomDistance = feet.map(bone => ((bones[bone]?.pivot[1] ?? 2.35) - .01) * UNIT);
    function transform(bone, angle = 0, sx = 1, sy = 1, sz = 1) {
      const { R, N } = transforms[bone], c = Math.cos(angle), s = Math.sin(angle);
      // Rotation about Z follows scale, so hands wave from their side sockets.
      R[0] = c * sx; R[1] = -s * sy; R[2] = 0;
      R[3] = s * sx; R[4] = c * sy; R[5] = 0;
      R[6] = 0; R[7] = 0; R[8] = sz;
      N[0] = c / sx; N[1] = -s / sy; N[2] = 0;
      N[3] = s / sx; N[4] = c / sy; N[5] = 0;
      N[6] = 0; N[7] = 0; N[8] = 1 / sz;
    }
    function update(input = {}) {
      const t = Number.isFinite(input.t) ? input.t : 0;
      const gait = Number.isFinite(input.gait) ? input.gait : 0;
      const hidden = input.k === 'hide' || input.phase === 'hidden';
      const env = hidden ? 0 : clamp(input.env), wave = hidden ? 0 : clamp(input.u);
      const tuck = clamp(input.hd), scared = input.phase === 'flee';
      const carrying = clamp(input.carrying === true ? 1 : input.carrying);
      const sign = hidden ? 0 : clamp(input.sign);
      const phase = gait / .18 * TAU;
      // Body remains rigid, including the eye face. Walking adds a soft bounce.
      result.bob = hidden ? 0 : env * Math.abs(Math.sin(phase)) * .0035 +
        (1 - env) * (1 + Math.sin(t * 2.1)) * .0011;
      for (let bone = 0; bone < transforms.length; bone++) {
        transform(bone);
        const offset = transforms[bone].offset;
        offset[0] = offset[1] = offset[2] = 0;
      }
      // Four vertical posts, stepping as diagonal pairs. There is no wide crab
      // swing: each foot travels 12 mm across, with a 12 mm clearance at midstep.
      for (let index = 0; index < feet.length; index++) {
        const bone = feet[index], offset = transforms[bone].offset;
        const q = phase + (index === 1 || index === 3 ? Math.PI : 0);
        const lift = Math.max(0, Math.sin(q));
        const sy = 1 + env * (.04 * lift - .025 * (1 - lift));
        transform(bone, 0, 1, sy, 1);
        offset[0] = env * Math.cos(q) * .006;
        // Cancel body bob and scale about the foot socket. A planted sole stays
        // at its authored .01-unit height; the other pair lifts above that plane.
        offset[1] = -result.bob + bottomDistance[index] * (sy - 1) + env * lift * .012;
      }
      const waveTime = Number.isFinite(input.tw) ? input.tw : t;
      for (let bone = 7; bone <= 8; bone++) {
        const side = bone === 7 ? -1 : 1;
        const offset = transforms[bone].offset;
        const idle = Math.sin(t * 2.0 + side * .8);
        const greeting = Math.sin(waveTime * 5.6 + (side < 0 ? 0 : Math.PI));
        let angle = hidden ? 0 : side * ((1 - env) * idle * .045 + wave * (.36 + .32 * greeting));
        let sy = hidden ? 1 : 1 + (1 - env) * idle * .045 + wave * greeting * .09 - tuck * .08;
        if (scared && !hidden) {
          // A tiny shiver and a clear soft squish, never extra fingers or pincers.
          angle = side * (.07 + Math.sin(t * 23 + side) * .055);
          sy = .82 + Math.sin(t * 18 + side) * .035;
        }
        let sx = 1 / Math.sqrt(sy), sz = sx;
        if (bone === 8 && carrying > 0) {
          // Stretch the solid block forward while its rear face stays attached
          // to the shell. The 0..1 weight retracts it smoothly after delivery;
          // the caller applies this same transform to the grip point.
          angle *= 1 - carrying;
          sx += (1 / 1.04 - sx) * carrying;
          sy += (1.04 - sy) * carrying;
          sz += (1 + 3.2 / 2.8 - sz) * carrying;
          offset[2] = .05 * carrying;
        }
        if (sign > 0) {
          // Lift the same solid blocks from their shoulder pivots and stretch
          // them up to the sign poles. At full raise the poles touch each hand
          // at [±.18, .265 + bob, .08] metres; there are no detached connectors.
          angle += (side * 1.39 - angle) * sign;
          sx += (2.6 - sx) * sign;
          sy += (.82 - sy) * sign;
          sz += (1 + .76 / 2.8 - sz) * sign;
          offset[2] += (.38 * UNIT - offset[2]) * sign;
        }
        transform(bone, angle, sx, sy, sz);
      }
      return result;
    }
    return { update, transforms, get bob() { return result.bob; } };
  }
  V3.clawdMotion = { create };
})(window.V3);
