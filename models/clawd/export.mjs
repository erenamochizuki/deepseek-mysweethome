// Rebuild the editable Blockbench document from the exact runtime geometry.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { loadV3 } from '../../web/tools/lib/v3-node.mjs';
import { encodePNG } from '../../web/tools/girl/glb.mjs';
const { V3 } = loadV3(['31-clawd-model'], { three: 'real' });
const rig = V3.clawdModel.create(), source = rig.exportParts();
const colors = [...new Set([...source.pieces, ...Object.values(source.eyePieces).flat()].map(p => p.color))];
const pixels = new Uint8Array(colors.length * 4);
colors.forEach((c, i) => pixels.set([c >>> 16, c >>> 8 & 255, c & 255, 255], i * 4));
const texture = encodePNG(colors.length, 1, pixels), elements = [], groups = [], outliner = [];
function group(name, parts, pivot, visible = true) {
  const uuid = randomUUID(); groups.push({ name, uuid, origin: pivot, rotation: [0,0,0], export: true, isOpen: false, visibility: visible });
  const children = [];
  for (const part of parts) {
    const id = randomUUID(), vertices = {}, faces = {}, p = part.geometry.attributes.position, keyFor = new Map(), indices = [];
    for (let i = 0; i < p.count; i++) {
      const xyz = [p.getX(i), p.getY(i), p.getZ(i)].map(v => +v.toFixed(6)), key = xyz.join(',');
      if (!keyFor.has(key)) { const name = 'v' + keyFor.size; keyFor.set(key, name); vertices[name] = xyz; }
      indices.push(keyFor.get(key));
    }
    const u = colors.indexOf(part.color) + .5;
    for (let i = 0; i < indices.length; i += 3) {
      const vs = indices.slice(i, i + 3); if (new Set(vs).size !== 3) continue;
      faces['f' + i / 3] = { vertices: vs, uv: Object.fromEntries(vs.map(v => [v,[u,.5]])), texture: 0 };
    }
    elements.push({ name: part.name, type: 'mesh', uuid: id, origin: [0,0,0], rotation: [0,0,0], vertices, faces, visibility: true, color: colors.indexOf(part.color) % 8 }); children.push(id);
  }
  outliner.push({ uuid, children, isOpen: false });
}
source.bones.forEach((bone, i) => {
  const parts = source.pieces.filter(p => p.bone === i);
  if (parts.length) group(['body','leg_left_outer','leg_left_inner','reserved_left','leg_right_inner','leg_right_outer','reserved_right','hand_left','hand_right'][i], parts, bone.pivot);
});
for (const [name, parts] of Object.entries(source.eyePieces)) group('eyes_' + name, parts, [0,0,0], name === 'neutral');
const document = { meta: { format_version: '5.0', model_format: 'free', box_uv: false }, name: 'Clawd · 海边小屋', model_identifier: 'clawd_shore', resolution: {width:colors.length,height:1}, elements, groups, outliner,
  textures: [{ path:'clawd-palette.png', name:'clawd-palette.png', uuid:randomUUID(), id:'0', source:'data:image/png;base64,'+texture.toString('base64'), width:colors.length,height:1,uv_width:colors.length,uv_height:1, mode:'bitmap', saved:true }] };
fs.writeFileSync(new URL('clawd.bbmodel', import.meta.url), JSON.stringify(document, null, 2));
fs.writeFileSync(new URL('clawd-palette.png', import.meta.url), texture);
console.log(JSON.stringify({ elements:elements.length,groups:groups.length,triangles:rig.geo.attributes.position.count / 3,expressions:rig.expressions }));
rig.dispose(); rig.geo.dispose();
