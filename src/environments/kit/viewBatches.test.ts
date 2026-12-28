import {expect,it} from 'vitest';
import * as T from 'three';
import {viewBatch,viewBatches} from './viewBatches';
import {boxView} from './boxView';

function camera(yaw=0){
  const c=new T.PerspectiveCamera(64,1,.05,150);
  c.rotation.y=yaw;c.updateMatrixWorld();
  return c;
}
function batch(moving=false,holdStereo=false){
  const m=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),3);
  if(moving)m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const write=(t=0)=>{
    for(let i=0;i<3;i++){
      const [x,z]=[[0,6],[0,-7],[-7,0]][i];
      m.setMatrixAt(i,new T.Matrix4().makeTranslation(x,t,z));
      if(!moving)m.setColorAt(i,new T.Color().setRGB(i/3,1,0));
    }
  };
  write();viewBatch(m);
  const update=viewBatches(new Set([m]),holdStereo)!;
  const xyz=(i=0)=>{const transform=new T.Matrix4();m.getMatrixAt(i,transform);return new T.Vector3().setFromMatrixPosition(transform).toArray();};
  return {m,update,write,xyz};
}
it('resubmits props and their original colors on a turn, without rewriting unchanged visible matrices',()=>{
  const {m,update,xyz}=batch();
  update(camera());
  expect(m.count).toBe(1);expect(xyz()).toEqual([0,0,-7]);
  const version=m.instanceMatrix.version;
  update(camera(.01));expect(m.instanceMatrix.version).toBe(version);
  for(const [yaw,r,z] of [[Math.PI,0,6],[0,1/3,-7],[Math.PI,0,6]]){
    update(camera(yaw));expect(m.count).toBe(1);
    expect(xyz()[2]).toBe(z);
    const col=new T.Color();m.getColorAt(0,col);expect(col.r).toBeCloseTo(r);
  }
});
it('keeps the union of the left and right eye views, with no duplicate instances',()=>{
  const {m,update,xyz}=batch();
  update(new T.ArrayCamera([camera(),camera(Math.PI/2)]));
  expect(m.count).toBe(2);expect(xyz(0)).toEqual([0,0,-7]);expect(xyz(1)).toEqual([-7,0,0]);
  update(new T.ArrayCamera([camera(.015),camera(-.015)]));
  expect(m.count).toBe(1);expect(xyz()).toEqual([0,0,-7]);
});
it('uses the current placement of every moving instance even after a frame with none visible',()=>{
  const {m,update,write,xyz}=batch(true);
  update(camera(-Math.PI/2));expect(m.count).toBe(0);
  write(.1);update(camera());expect(m.count).toBe(1);expect(xyz()[1]).toBeCloseTo(.1);
  write(.2);update(camera(Math.PI));expect(m.count).toBe(1);expect(xyz()[1]).toBeCloseTo(.2);
});
it('leaves non-participants and batches with custom instanced attributes untouched',()=>{
  const m=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial(),3);
  expect(viewBatches(new Set([m]))).toBeUndefined();
  m.geometry.setAttribute('wind',new T.InstancedBufferAttribute(new Float32Array(3),1));
  viewBatch(m);expect(viewBatches(new Set([m]))).toBeUndefined();expect(m.count).toBe(3);
});
it('keeps one stereo sample on exit and admits new boxes and props immediately',()=>{
  const {m,update}=batch(false,true),view=boxView(true);
  const box=new T.Box3(new T.Vector3(-.2,-.2,-7),new T.Vector3(.2,.2,-6));
  function see(yaw:number){
    const pair=new T.ArrayCamera([camera(yaw-.015),camera(yaw+.015)]);
    view.aim(pair);update(pair);
    return [view.sees(box),m.count];
  }
  expect(see(0)).toEqual([true,1]);
  expect(see(Math.PI)).toEqual([true,2]);
  expect(see(Math.PI)).toEqual([false,1]);
  expect(see(0)).toEqual([true,2]);
  expect(see(0)).toEqual([true,1]);
});
it('restores all six directions together for an offline cube capture',()=>{
  const {m,update,xyz}=batch();
  update(camera());expect(m.count).toBe(1);
  const cube=new T.CubeCamera(.03,700,new T.WebGLCubeRenderTarget(8));
  update(cube as unknown as T.Camera);
  expect(m.count).toBe(3);expect(xyz(0)).toEqual([0,0,6]);expect(xyz(1)).toEqual([0,0,-7]);
  update(camera());expect(m.count).toBe(1);expect(xyz()).toEqual([0,0,-7]);
  cube.renderTarget.dispose();
});
