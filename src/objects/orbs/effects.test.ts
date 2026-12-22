import * as T from 'three';
import {expect,it,vi} from 'vitest';
vi.mock('./common',()=>({
  HAND_COLORS:['#3fd6b0','#ff7a59'],
  temp:new T.Object3D(),
  instances:(geometry:T.BufferGeometry,material:T.Material,capacity:number,parent:T.Group)=>{
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.count=0;
    parent.add(mesh);
    return mesh;
  },
}));
import {HitEffects,setImpactStrength} from './effects';

function fixture(){
  const stage=new T.Group();
  const camera=new T.PerspectiveCamera();
  camera.position.y=1.6;
  const effects=new HitEffects(stage);
  const batch=(name:string)=>stage.getObjectByName('impact-'+name) as T.InstancedMesh;
  return {stage,camera,effects,batch};
}

it('keeps the two rings, contact flash and radial streaks inside the existing batches',()=>{
  const {effects,camera,batch}=fixture();
  effects.hit(0,1.6,-.85,0,0,-1,'R','PERFECT',1);
  effects.update(1.04,camera);
  const rings=batch('rings'),data=rings.geometry.getAttribute('impactData');
  const inner=new T.Matrix4(),outer=new T.Matrix4();
  rings.getMatrixAt(0,inner);rings.getMatrixAt(1,outer);
  expect(rings.count).toBe(2);
  expect(outer.elements[0]).toBeGreaterThan(inner.elements[0]);
  expect(data.getX(1)).toBeLessThan(data.getX(0));
  expect(data.getY(1)*outer.elements[0]).toBeGreaterThan(data.getY(0)*inner.elements[0]);
  expect(batch('core').count).toBe(1);
  expect(batch('sparks').count).toBe(7);
  effects.update(1.07,camera);
  expect(batch('core').visible).toBe(false);
  expect(rings.count).toBe(2);
  effects.update(1.19,camera);
  expect(rings.visible).toBe(false);
});

it('scales hit strength and FX tiers without overflowing pooled geometry',()=>{
  const {stage,effects,camera,batch}=fixture();
  const counts=(level:'low'|'mid'|'high',strength:'soft'|'normal'|'strong')=>{
    effects.reset();effects.setFx(level);setImpactStrength(stage,strength);
    for(let i=0;i<16;i++)effects.hit(0,1.6,-1,0,0,-1,'L','PERFECT',1);
    for(let i=0;i<8;i++)effects.deflect(0,1.6,-1,1,true);
    effects.update(1.04,camera);
    return ['shards','rings','sparks'].map(name=>{
      const mesh=batch(name);
      expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
      return mesh.count;
    });
  };
  expect(counts('low','normal')).toEqual([96,24,56]);
  expect(counts('mid','normal')).toEqual([128,40,136]);
  expect(counts('high','soft')).toEqual([112,40,168]);
  expect(counts('high','strong')).toEqual([160,40,184]);
});

it('shows how hard a punch landed, on the frame of the contact',()=>{
  const look=(speed:number)=>{
    const {effects,camera,batch}=fixture();
    effects.hit(0,1.6,-1,0,0,-speed,'R','PERFECT',1);effects.update(1,camera);
    const ring=new T.Matrix4(),flash=new T.Matrix4(),shard=new T.Matrix4();
    batch('rings').getMatrixAt(0,ring);batch('core').getMatrixAt(0,flash);
    const light=batch('rings').geometry.getAttribute('impactData').getX(0);
    effects.update(1.08,camera);batch('shards').getMatrixAt(0,shard);
    const at=new T.Vector3().setFromMatrixPosition(shard).distanceTo(new T.Vector3(0,1.6,-1));
    return {ring:ring.elements[0],flash:flash.elements[0],light,at};
  };
  const tap=look(2.5),punch=look(5.5),blow=look(10);
  for(const key of ['ring','flash','light','at'] as const){
    expect(punch[key],key).toBeGreaterThan(1.1*tap[key]);
    expect(blow[key],key).toBeGreaterThan(key==='light'?punch[key]:1.1*punch[key]);
  }
});
