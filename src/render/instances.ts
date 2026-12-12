import * as T from 'three';

export const PALETTE={navy:'#2b2f4a',mint:'#3fd6b0',coral:'#ff7a59',yellow:'#ffd66b',cream:'#fff7e8',horizon:'#dff3ff'};
export const HAND_COLORS=[PALETTE.mint,PALETTE.coral];
export function instances(geometry:T.BufferGeometry,material:T.Material,capacity:number,parent:T.Object3D) {
  const mesh=new T.InstancedMesh(geometry,material,capacity);mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(mesh);return mesh;
}
