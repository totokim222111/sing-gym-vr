import {expect,it} from 'vitest';
import * as T from 'three';
import {boxView} from './boxView';

const box=(azimuth:number,far=40,size=1)=>{
  const a=azimuth*Math.PI/180;
  return new T.Box3().setFromCenterAndSize(new T.Vector3(Math.sin(a)*far,1.6,-Math.cos(a)*far),new T.Vector3(size,size,size));
};
const eye=(x=0)=>{const c=new T.PerspectiveCamera(90,1,.05,900);c.position.set(x,1.6,0);c.updateMatrixWorld(true);return c;};

it('looks a few degrees past each edge, so a part is drawn before a turning head reaches it',()=>{
  const view=boxView();expect(view.aim(eye())).toBe(true);
  for(const side of [-1,1]){
    expect(view.sees(box(side*30))).toBe(true);expect(view.sees(box(side*48))).toBe(true);expect(view.sees(box(side*60))).toBe(false);
  }
  expect(view.sees(box(180))).toBe(false);
  expect(view.sees(new T.Box3(new T.Vector3(-300,-2,20),new T.Vector3(300,60,40)))).toBe(false);
});
it('keeps what either eye sees',()=>{
  const left=eye(-.032),right=eye(.032);left.rotation.y=.5;right.rotation.y=-.5;for(const c of [left,right])c.updateMatrixWorld(true);
  const view=boxView();expect(view.aim(new T.ArrayCamera([left,right]))).toBe(true);
  for(const side of [-1,1])expect(view.sees(box(side*70))).toBe(true);
  expect(view.sees(box(180))).toBe(false);
});
it('leaves offline cube captures alone',()=>{
  const view=boxView();expect(view.aim(new T.Object3D() as T.Camera)).toBe(false);
});
