import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import names from './chunks.json';

/** The carved set arrives as world-space chunks. Every mesh exists from the start, so the
 * venue owns its resources before the file does, and whole directions are culled at once. */
export function carvedSet(stone:T.Material,sand:T.Material){
  const object=new T.Group();
  const meshes=names.map(name=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),name.startsWith('sand')?sand:stone);
    mesh.name=name;mesh.visible=false;object.add(mesh);return mesh;
  });
  const ready=new GLTFLoader().loadAsync(new URL('models/env/ruins/scenery.glb',document.baseURI).href).then(asset=>{
    const spare=new Set<T.Material>();
    asset.scene.traverse(node=>{if(node instanceof T.Mesh)for(const m of Array.isArray(node.material)?node.material:[node.material])spare.add(m);});
    for(const m of spare)m.dispose();
    for(const mesh of meshes){
      const source=asset.scene.getObjectByName(mesh.name);
      if(!(source instanceof T.Mesh))throw Error('ruins: missing chunk '+mesh.name);
      const {attributes,index}=source.geometry as T.BufferGeometry;
      for(const [key,value] of Object.entries(attributes))mesh.geometry.setAttribute(key,value);
      mesh.geometry.setIndex(index);mesh.geometry.computeBoundingSphere();
      mesh.position.copy(source.position);mesh.scale.copy(source.scale);mesh.updateMatrixWorld(true);mesh.visible=true;
    }
  });
  return {object,ready};
}
