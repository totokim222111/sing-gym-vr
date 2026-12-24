import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import names from './chunks.json';

/** The carved set arrives as world-space chunks: stones, and what the water shows of them. Every mesh
 * exists from the start, so the venue owns its resources before the file does. */
export function carvedSet(stone:T.Material,image:T.Material){
  const object=new T.Group();
  const meshes=names.map(name=>{
    const mirrored=name.startsWith('image'),mesh=new T.Mesh(new T.BufferGeometry(),mirrored?image:stone);
    // Images lie below the water in truth; their bounds are flipped when the file arrives.
    mesh.name=name;mesh.visible=false;mesh.renderOrder=mirrored?1:0;object.add(mesh);return mesh;
  });
  const ready=new GLTFLoader().loadAsync(new URL('models/env/mirror/scenery.glb',document.baseURI).href).then(asset=>{
    const spare=new Set<T.Material>();
    asset.scene.traverse(node=>{if(node instanceof T.Mesh)for(const m of Array.isArray(node.material)?node.material:[node.material])spare.add(m);});
    for(const m of spare)m.dispose();
    for(const mesh of meshes){
      const source=asset.scene.getObjectByName(mesh.name);
      if(!(source instanceof T.Mesh))throw Error('mirror: missing chunk '+mesh.name);
      const {attributes,index}=source.geometry as T.BufferGeometry;
      for(const [key,value] of Object.entries(attributes))mesh.geometry.setAttribute(key,value);
      mesh.geometry.setIndex(index);mesh.geometry.computeBoundingSphere();
      mesh.position.copy(source.position);mesh.scale.copy(source.scale);mesh.updateMatrixWorld(true);
      const bounds=mesh.geometry.boundingSphere!;
      if(mesh.name.startsWith('image')){
        bounds.center.y-=2*(source.position.y+bounds.center.y*source.scale.y+.30)/source.scale.y;bounds.radius*=1.06;
      }else bounds.radius+=1.5/source.scale.x; // Birds walk a little outside their first place.
      mesh.visible=true;
    }
  });
  return {object,ready};
}
