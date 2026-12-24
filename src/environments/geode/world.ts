import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {EnvironmentPart} from '../kit';
import {boxView} from '../kit/boxView';
import {plan} from './light';

const SCALE=.004,PARTS=6,TURN=Math.PI*2;
/** Rock and quartz arrive in twelve sectors each, near triangles first. Every eye tests six boxes per sector. */
export function world(stone:T.Material,quartz:T.Material,pulse:{value:number}):EnvironmentPart{
  const object=new T.Group(),sectors:{mesh:T.Mesh;boxes:T.Box3[]}[]=[];
  for(const [kind,material,order] of [['rock',stone,1],['quartz',quartz,2]] as const)for(let i=0;i<12;i++){
    const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name=kind+'-'+String(i).padStart(2,'0');mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=order;
    object.add(mesh);sectors.push({mesh,boxes:[]});
  }
  const floats=new T.InstancedMesh(new T.BufferGeometry(),quartz,plan.floats.length);floats.name='floating-quartz';floats.visible=false;floats.renderOrder=2;floats.frustumCulled=false;
  floats.instanceMatrix.setUsage(T.DynamicDrawUsage);object.add(floats);
  const ready=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('models/env/geode/scenery.glb',document.baseURI).href).then(asset=>{
    const spare=new Set<T.Material>();
    const fill=(mesh:T.Mesh)=>{
      const source=asset.scene.getObjectByName(mesh.name==='floating-quartz'?'float':mesh.name);if(!(source instanceof T.Mesh))throw Error('geode: missing '+mesh.name);
      // Hand the buffers over instead of copying them. This part then owns and frees them.
      for(const [key,value] of Object.entries(source.geometry.attributes))mesh.geometry.setAttribute(key,value as T.BufferAttribute);
      mesh.geometry.setIndex(source.geometry.index);return source.scale;
    };
    grown.copy(fill(floats));floats.visible=true;
    for(const {mesh,boxes} of sectors){
      mesh.scale.copy(fill(mesh));mesh.updateMatrixWorld();mesh.visible=true;
      const {position}=mesh.geometry.attributes,index=mesh.geometry.index!,point=new T.Vector3();
      for(let k=0;k<PARTS;k++){
        const box=new T.Box3();
        for(let i=Math.floor(index.count/3*k/PARTS)*3;i<Math.floor(index.count/3*(k+1)/PARTS)*3;i++)box.expandByPoint(point.fromBufferAttribute(position,index.getX(i)).multiplyScalar(SCALE));
        if(!box.isEmpty())boxes.push(box.expandByScalar(.1));
      }
    }
    asset.scene.traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())spare.add(m);});for(const m of spare)m.dispose();
  });
  const view=boxView(),pose=new T.Object3D(),grown=new T.Vector3(1,1,1);
  return {object,ready,update(_time,_beat,camera){
    const inside=view.aim(camera);
    for(let s=0;s<sectors.length;s++){
      const {mesh,boxes}=sectors[s];if(!boxes.length)continue;
      let seen=!inside;for(let b=0;b<boxes.length&&!seen;b++)seen=view.sees(boxes[b]);
      mesh.visible=seen;
    }
    for(let i=0;i<plan.floats.length;i++){ // One turn in 128 beats, one breath in 32.
      const [x,y,z,h]=plan.floats[i],t=pulse.value*TURN;
      pose.position.set(x,y+.22*Math.sin(t/32+i*2.4),z);pose.rotation.set(.30+.05*Math.sin(t/64+i),(i&1?-1:1)*t/128+i,.22);pose.scale.copy(grown).multiplyScalar(h);
      pose.updateMatrix();floats.setMatrixAt(i,pose.matrix);
    }
    floats.instanceMatrix.needsUpdate=true;
  }};
}
