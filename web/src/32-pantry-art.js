// Draw at the same scale as the snack counter. A thumbnail and its interactive
// detail view share a mesh, and unopened shelves never allocate geometry.
(function (V3) {
  'use strict';
  const draw = Object.create(null), geometries = new Map();
  const views = {fish:[-.30,.26],shrimp:[.26,.28],meat:[.37,.36],beef:[.36,.89],
    chicken:[.32,.27],egg:[.38,.61],bread:[.55,.47],tofu:[.42,.65],
    tomato:[.38,.68],greens:[.08,.41],fruit:[.38,.54],whale_pillow:[.7,.28],sapphire_clip:[.3,1.05]};
  let material;
  function view(id) {
    const [az,el]=views[id] || [.38,.48];
    return {az,el};
  }
  function build(id){
    if(!draw[id])return null;
    if(!geometries.has(id)){
      const g=V3.shellKit.sculpt(draw[id]);
      g.scale(.001,.001,.001);
      g.computeBoundingBox();g.computeBoundingSphere();g.userData.shared=true;
      geometries.set(id,g);
    }
    if(!material){
      material=V3.vox.material({roughness:.66});
      material.userData.shared=true;
    }
    const model=new THREE.Mesh(geometries.get(id),material);
    model.name='pantry:'+id;
    return model;
  }
  function icon(id,size=176){
    return draw[id]&&V3.shellIcons?.get('pantry:'+id,{size,build:()=>build(id),view:view(id)});
  }
  V3.pantryArt={draw};
  V3.pantryModels={has:id=>!!draw[id],icon,build,view};
})(window.V3);
