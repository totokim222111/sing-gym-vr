import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {EnvironmentPart} from '../kit';

/** art/env/aurora/bake.py ships every surface in place, already lit, cut into wedges around the player
 * (ice 0-5 near, 6-11 beyond 30 m) so only what is faced gets drawn. */
const wedges=(kind:string,count:number)=>Array.from({length:count},(_,i)=>`${kind}_${i}`);
const sides={snow:wedges('snow',6),ice:wedges('ice',12),station:['station','yard','camp','ship']};

export function scenery(materials:Record<keyof typeof sides,T.Material>,shipMoves=1.2):EnvironmentPart{
  const object=new T.Group(),batches:T.Mesh[]=[];
  // Near things first: they hide what follows.
  for(const [order,kind] of (['station','ice','snow'] as const).entries())for(const name of sides[kind]){
    const mesh=new T.Mesh(new T.BufferGeometry(),materials[kind]);mesh.name=name;mesh.visible=false;mesh.renderOrder=order;
    batches.push(mesh);object.add(mesh);
  }
  const ready=new GLTFLoader().loadAsync(new URL('models/env/aurora/scenery.glb',document.baseURI).href).then(asset=>{
    const spent=new Set<T.Material>();
    try{
      for(const mesh of batches){
        const source=asset.scene.getObjectByName(mesh.name);
        if(!(source instanceof T.Mesh))throw Error('aurora: missing scenery '+mesh.name);
        mesh.geometry.copy(source.geometry);mesh.position.copy(source.position);mesh.scale.copy(source.scale);
        mesh.geometry.computeBoundingSphere();mesh.updateMatrixWorld(true);mesh.visible=true;
        if(mesh.name==='ship'||mesh.name==='yard')mesh.geometry.boundingSphere!.radius+=shipMoves/mesh.scale.x; // Flags and the scanner.
      }
    }finally{
      asset.scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();
        for(const m of Array.isArray(node.material)?node.material:[node.material])spent.add(m);}});
      for(const m of spent)m.dispose();
    }
  });
  return {object,ready};
}
