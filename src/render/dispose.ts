import * as T from 'three';
/** Release owned geometry/materials. Shared toon ramps and glow maps stay cached. */
export function releaseMeshes(root:T.Object3D,ownedMaps=false){
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),maps=new Set<T.Texture>();
  root.traverse(object=>{if(!(object instanceof T.Mesh))return;geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material]){materials.add(material);if(ownedMaps&&'map' in material&&material.map instanceof T.Texture)maps.add(material.map);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of maps)t.dispose();
}
