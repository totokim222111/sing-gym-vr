import * as T from 'three';

// Opt in only batches with immutable placement, or fully rewritten matrices every tick.
// Three culls an InstancedMesh as one sphere. A 150 m rail or a grove surrounding
// the user would otherwise send even the scenery directly behind both eyes.
const padding=new WeakMap<T.InstancedMesh,number>();
export function viewBatch(mesh:T.InstancedMesh,motionMargin=0){
  padding.set(mesh,motionMargin);
}

function prepare(mesh:T.InstancedMesh,margin:number,holdStereo:boolean){
  const count=mesh.count;
  const matrix=new T.Matrix4(),world=new T.Matrix4(),viewPoint=new T.Vector3(),padded=new T.Box3();
  const moving=mesh.instanceMatrix.usage===T.DynamicDrawUsage;
  const g=mesh.geometry;
  if(!g.boundingBox)g.computeBoundingBox();
  if(!mesh.boundingSphere)mesh.computeBoundingSphere();
  const local=g.boundingBox!;
  const boxes=Array.from({length:count},()=>new T.Box3());
  const active=new Int32Array(count).fill(-1);
  const lastSeen=holdStereo?new Uint8Array(count):undefined;
  const coords=mesh.instanceMatrix.array;
  const original=moving?coords:coords.slice();
  const colors=mesh.instanceColor?.array;
  const baseColors=colors?.slice();
  if(!moving){
    mesh.updateWorldMatrix(true,false);
    for(let i=0;i<count;i++){
      matrix.fromArray(original,i*16);
      world.multiplyMatrices(mesh.matrixWorld,matrix);
      boxes[i].copy(local).applyMatrix4(world).expandByScalar(margin);
    }
  }
  return (frusta:T.Frustum[],eyeCount:number,eye:T.Vector3)=>{
    let n=0,dirty=false;
    for(let i=0;i<count;i++){
      const box=boxes[i];
      if(moving){
        matrix.fromArray(original,i*16);
        world.multiplyMatrices(mesh.matrixWorld,matrix);
        box.copy(local).applyMatrix4(world).expandByScalar(margin);
      }
      // Extra space for the time between sample and presentation, including head turns.
      box.getCenter(viewPoint);
      const slack=.22+.085*viewPoint.distanceTo(eye);
      padded.copy(box).expandByScalar(slack);
      let visible=eyeCount===0;
      for(let j=0;j<eyeCount;j++)if(frusta[j].intersectsBox(padded)){visible=true;break;}
      const retain=eyeCount===2&&lastSeen?.[i]===1;
      if(lastSeen)lastSeen[i]=Number(eyeCount===2&&visible);
      if(!visible&&!retain)continue;
      if(moving||active[n]!==i){
        if(!moving||i!==n)for(let k=0;k<16;k++)coords[n*16+k]=original[i*16+k];
        if(colors&&baseColors)for(let k=0;k<3;k++)colors[n*3+k]=baseColors[i*3+k];
        active[n]=i;dirty=true;
      }
      n++;
    }
    if(dirty){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
    mesh.count=n;
  };
}

export function viewBatches(meshes:ReadonlySet<T.InstancedMesh>,holdStereo=false){
  const cullers:Array<ReturnType<typeof prepare>>=[];
  for(const mesh of meshes){
    const margin=padding.get(mesh);
    if(margin===undefined||mesh.count<2||!mesh.geometry.getAttribute('position'))continue;
    if(Object.values(mesh.geometry.attributes).some(a=>a instanceof T.InstancedBufferAttribute))continue;
    cullers.push(prepare(mesh,margin,holdStereo));
  }
  if(!cullers.length)return;
  const frusta=[new T.Frustum(),new T.Frustum()],projection=new T.Matrix4(),eye=new T.Vector3();
  return (camera:T.Camera)=>{
    const stereo=(camera as T.ArrayCamera).isArrayCamera?(camera as T.ArrayCamera).cameras:undefined;
    if(!stereo)camera.updateWorldMatrix(true,false);
    // Offline cube capture covers the whole sphere in one update. Restore all
    // instances instead of trying to cull against a nonexistent projection.
    const count=!camera.projectionMatrix?0:stereo?.length===2?2:1;
    for(let i=0;i<count;i++){
      const view=count===2?stereo![i]:camera;
      projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
      frusta[i].setFromProjectionMatrix(projection);
    }
    eye.setFromMatrixPosition(camera.matrixWorld);
    for(let i=0;i<cullers.length;i++)cullers[i](frusta,count,eye);
  };
}
