import * as T from 'three';
import {boxView} from '../kit/boxView';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

/** The set is one file (art/env/abyss/build.mjs). Every part asks for its blocks by name. */
export function setFile(){
  const wanted=new Map<string,(source:T.Mesh)=>void>();
  const ready=()=>new GLTFLoader().loadAsync(new URL('models/env/abyss/scenery.glb',document.baseURI).href).then(asset=>{
    for(const [name,fill] of wanted){
      const source=asset.scene.getObjectByName(name);
      if(!(source instanceof T.Mesh))throw Error('abyss: missing block '+name);
      fill(source);source.geometry.dispose();(source.material as T.Material).dispose();
    }
  });
  return {ready,
    block(name:string,material:T.Material){
      const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name=name;mesh.visible=false;
      wanted.set(name,source=>{mesh.geometry.copy(source.geometry);mesh.scale.copy(source.scale);mesh.geometry.computeBoundingSphere();mesh.userData.cells=cells(mesh);mesh.visible=true;});
      return mesh;
    },
    /** Copies the shape into an instanced geometry and returns the metres per step through `unit`. */
    shape(name:string,target:T.BufferGeometry,unit:{value:number}){
      wanted.set(name,source=>{
        for(const [key,data] of Object.entries(source.geometry.attributes))target.setAttribute(key,data as T.BufferAttribute);
        target.setIndex(source.geometry.index);unit.value=source.scale.x;
      });
    },
  };
}
/** Boxes round what a block really fills. One box round a slice of the reef would cover half the view. */
function cells(mesh:T.Mesh){
  const found=new Map<number,T.Box3>(),p=mesh.geometry.getAttribute('position'),v=new T.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).multiply(mesh.scale);const key=Math.floor(v.x/9)*4096+Math.floor(v.z/9);
    let box=found.get(key);if(!box)found.set(key,box=new T.Box3());box.expandByPoint(v);
  }
  return [...found.values()].map(b=>b.expandByScalar(.8));
}
/** Draws only the blocks that have something in front of either eye. */
export function inView(group:T.Group){
  const view=boxView();
  return (_time:number,_beat:number,camera:T.Camera)=>{
    const looking=view.aim(camera);
    for(const mesh of group.children){
      const boxes=mesh.userData.cells as T.Box3[]|undefined;if(!boxes)continue;
      let seen=!looking;for(let i=0;i<boxes.length&&!seen;i++)seen=view.sees(boxes[i]);
      mesh.visible=seen;
    }
  };
}
export type SetFile=ReturnType<typeof setFile>;
