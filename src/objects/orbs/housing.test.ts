import {expect,it,vi} from 'vitest';
import * as T from 'three';
vi.mock('./common',()=>({temp:new T.Object3D(),PALETTE:{yellow:'#ffd66b'},HAND_COLORS:['#3fd6b0','#ff7a59'],additive:(color:string,opacity=1)=>new T.MeshBasicMaterial({color,opacity,transparent:true,blending:T.AdditiveBlending}),instances:(g:T.BufferGeometry,m:T.Material,n:number,p:T.Object3D)=>{const mesh=new T.InstancedMesh(g,m,n);mesh.count=0;mesh.frustumCulled=false;p.add(mesh);return mesh;}}));
import {housings,housingChoice,housingId,createHousing} from './housingRegistry';
import {Gloves} from './gloves';
import {Targets} from './targets';
import {showStartOrb} from './startOrb';
import {CORE_GLOW_DIAMETER,coreFaceDepth,DIRECTIONS,hittable,strikeFaceAxis,windowEnd,windowStart} from '../../game/judge';
import {setSceneLook,daylight,applyMood} from '../../render/sceneLook';
import {orbRadius} from '../../game/punchLayout';
import {HAND_COLORS} from './common';
import type {Direction,PunchNote} from '../../game/types';
const ids=['core','gem','pad','plate','turbine','gyro','forge','optic','drum','speaker'];
it('uses the active start control accent and restores the guide for the next menu target',()=>{
  const scene=new T.Scene(),stage=new T.Group(),menu=new T.Group();scene.add(stage,menu);
  const targets=new Targets(stage),guide=stage.getObjectByName('orb-face-light') as T.InstancedMesh;
  const shell=stage.getObjectByName('orb-housing') as T.InstancedMesh,color=new T.Color();
  const note:PunchNote={dir:'F',k:'punch',hand:'L',t:0,b:0,col:0,row:'mid'};
  for(const accent of ['#ffd45a',undefined]){
    showStartOrb(menu,accent);targets.begin(1,0,0,1.6,0);
    targets.put(32,note,.02,1.1,-.81,1,0,0,1,true);targets.end();
    expect(guide.count).toBe(accent?0:1);shell.getColorAt(0,color);
    expect(color.getHex()).toBe(new T.Color(accent??'#ffd66b').getHex());
  }
});
it.each([8,10,15])('renders shell color, full size and guide at age zero at %d m/s',speed=>{
 const scene=new T.Scene(),stage=new T.Group();scene.add(stage);
 const look=setSceneLook(scene,daylight,'high');applyMood(look.look,'lake',true);
 const targets=new Targets(stage),shell=stage.getObjectByName('orb-housing') as T.InstancedMesh;
 const far=stage.getObjectByName('orb-housing-far') as T.InstancedMesh;
 const guide=stage.getObjectByName('orb-face-light') as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
 const farGuide=stage.getObjectByName('orb-face-light-far') as typeof guide;
 const matrix=new T.Matrix4(),color=new T.Color(),scale=1.25,strikeZ=-.55;
 const note:PunchNote={dir:'F',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'};
 targets.begin(0,.25,0,1.6,0);
 for(const [i,age] of [0,.5].entries())targets.put(i,note,0,1.35,strikeZ-(1.6-age)*speed,age,0,0,1,false,scale,strikeZ,speed);
 targets.end();
 expect([shell.count,far.count,guide.count,farGuide.count]).toEqual(speed===8?[1,1,1,1]:[0,2,0,2]);
 for(const mesh of [shell,far])for(let i=0;i<mesh.count;i++){
   mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,color);
   expect(new T.Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(scale);
   expect(color.getHex()).toBe(new T.Color(HAND_COLORS[0]).getHex());
   expect(mesh.geometry.getAttribute('orbState').getX(i)).toBe(1);
 }
 for(const mesh of [guide,farGuide])for(let i=0;i<mesh.count;i++){
   expect(mesh.geometry.getAttribute('orbState').getZ(i)).toBe(1);
   expect(new T.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('guidePath'),i).length()).toBeGreaterThan(.2);
 }
 expect(guide.material.fragmentShader).not.toContain('smoothstep(3.,11.,distanceToEye)');
 look.release();
});
it.each(ids)('%s aligns its lip to the calibrated origin and its guide to each incoming glove path',id=>{
 const root=new T.Group(),targets=new Targets(root),matrix=new T.Matrix4();
 targets.setHousing(id);
 const pos=new T.Vector3(.24,1.29,-1.14),head=new T.Vector3(-.19,1.65,.06);
 const player=head.clone().sub(pos).normalize();
 const body=root.getObjectByName('orb-housing') as T.InstancedMesh;
 const guide=root.getObjectByName('orb-face-light') as T.InstancedMesh;
 targets.begin(1,.25,head.x+.30,head.y-.25,head.z,head.x,head.y,head.z);
 for(const [i,dir] of (Object.keys(DIRECTIONS) as Direction[]).entries()){
   targets.put(i,{dir,k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'},pos.x,pos.y,pos.z,1,0,0,21.5,false,1.75);
   body.getMatrixAt(i,matrix);
   const path=dir==='F'?player.clone():new T.Vector3(...DIRECTIONS[dir]).negate();
   const expected=dir==='F'?player:path.clone().addScaledVector(player,.75).normalize();
   expect(new T.Vector3(0,0,1).transformDirection(matrix).distanceTo(expected)).toBeLessThan(1e-6);
   const ray=new T.Vector3().fromBufferAttribute(guide.geometry.getAttribute('guidePath'),i);
   expect(ray.length()).toBeCloseTo(path.dot(player)>.82?.225:.45);
   expect(ray.transformDirection(matrix).distanceTo(path)).toBeLessThan(1e-6);
 }
 targets.end();expect(guide.count).toBe(9);
});
it('lights the aperture at the judgement window for a per-note strike plane and scale',()=>{
 const root=new T.Group(),targets=new Targets(root);
 const shell=root.getObjectByName('orb-housing') as T.InstancedMesh;
 const motion=shell.geometry.getAttribute('orbMotion');
 const note:PunchNote={dir:'F',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'};
 for(const [scale,center] of [[1.25,-.51],[1.75,-.85],[2,-1.25]]){
  const reach=.68,radius=orbRadius(scale),enter=windowStart(reach,radius,center),leave=windowEnd();
  targets.begin(1,.2,0,1.6,0);
  for(const [i,z] of [enter-.001,enter,enter+.001,leave,leave+.001].entries()){
   targets.put(i,note,0,1.25,z,1,0,0,1,false,scale,center);
   expect(motion.getX(i)).toBe(Number(hittable(z,reach,radius,center)));
  }
  expect(motion.getY(1)).toBeCloseTo(1);
 }
});
it('keeps the rendered course face and scale through the head plane and tilts the uppercut and hammer guides',()=>{
 const root=new T.Group(),targets=new Targets(root),matrix=new T.Matrix4();
 const body=root.getObjectByName('orb-housing') as T.InstancedMesh;
 const guides=(root.getObjectByName('orb-face-light') as T.InstancedMesh).geometry.getAttribute('guidePath');
 for(const [dir,y] of [['F',1.45],['U',1.45],['D',1.18]] as const){
   const strikeZ=-.50,expected=strikeFaceAxis('core',dir,0,1.6-y,-strikeZ,new T.Vector3());
   for(const z of [strikeZ,0,.20,.40]){
     targets.begin(1,.2,0,y,0,0,1.6,0);
     targets.put(0,{dir,k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'},0,y,z,1,0,0,1,false,1.2,strikeZ);
     body.getMatrixAt(0,matrix);
     expect(new T.Vector3(0,0,1).transformDirection(matrix).distanceTo(expected)).toBeLessThan(1e-6);
     expect(new T.Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(1.2);
     if(dir!=='F'){
       const ray=new T.Vector3(guides.getX(0),guides.getY(0),guides.getZ(0)).transformDirection(matrix);
       const sign=dir==='U'?-1:1;
       expect(ray.distanceTo(new T.Vector3(...DIRECTIONS[dir]).negate())).toBeLessThan(1e-6);
       expect(sign*expected.y).toBeGreaterThan(0);
     }
   }
 }
});
it('renders the core at the same recoiling centre used by the next glove sweep',()=>{
 const root=new T.Group(),targets=new Targets(root),matrix=new T.Matrix4(),offset=new T.Vector3();
 targets.reset(1);targets.setScale(1.75);targets.deflect(0,4.5,0,0,1,0,1.35,-1,true);
 for(const time of [1.04,1.12,1.31]){
   targets.recoil(0,time,offset);
   targets.begin(time,.2,0,1.6,0);
   targets.put(0,{dir:'R',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'},0,1.35,-1,1);
   (root.getObjectByName('orb-housing') as T.InstancedMesh).getMatrixAt(0,matrix);
   expect(new T.Vector3().setFromMatrixPosition(matrix).distanceTo(offset.clone().add(new T.Vector3(0,1.35,-1)))).toBeLessThan(1e-6);
   if(time===1.04)expect(offset.x).toBeLessThan(-.03);
   if(time===1.31)expect(offset.length()).toBe(0);
 }
});
it('separates the brief visible rebound from the fixed judging line and clears the head',()=>{
 const root=new T.Group(),targets=new Targets(root),matrix=new T.Matrix4(),offset=new T.Vector3();
 const note:PunchNote={dir:'R',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'};
 const shell=root.getObjectByName('orb-housing') as T.InstancedMesh;
 targets.begin(1,.2,0,1.6,0);
 targets.put(0,note,-.22,1.35,-1.1,1,0,0,1,false,1.2,-.54);
 targets.deflect(0,3,4,2,1,-.22,1.35,-1.1,true);
 for(const elapsed of [.02,.04,.10,.20]){
   const z=-1.1+elapsed*4;
   targets.begin(1+elapsed,.2,0,1.6,0);
   targets.put(0,note,-.22,1.35,z,1+elapsed,0,0,1,false,1.2,-.54);
   targets.recoil(0,1+elapsed,offset);
   expect(offset.lengthSq()).toBe(0);
   targets.end();expect(shell.count).toBe(1);shell.getMatrixAt(0,matrix);
   const centre=new T.Vector3().setFromMatrixPosition(matrix),scale=new T.Vector3().setFromMatrixScale(matrix).x;
   expect(centre.distanceTo(new T.Vector3(0,1.6,0))-.19*scale).toBeGreaterThanOrEqual(1);
   expect(centre.z).toBeLessThan(-1.1);
 }
 targets.begin(1.36,.2,0,1.6,0);targets.end();expect(shell.count).toBe(0);
});
it('preserves concrete and random preferences, and falls back on unknown ids',()=>{
  expect(housings.map(h=>h.id).sort()).toEqual([...ids].sort());
  for(const id of [...ids,'random'])expect(housingChoice(id)).toBe(id);
  expect(housingChoice('absent')).toBe('core');
  expect(housingId('random')).toBe('core');
});
it.each(ids)('%s shares the reference crown with finite unit normals and valid triangles',id=>{
  const core=createHousing('core'),h=createHousing(id);
  expect(h.round).toBe(true);
  expect(h.opening).toEqual(core.opening);
  const p=h.geometry.getAttribute('position'),n=h.geometry.getAttribute('normal');
  const reference=core.geometry.getAttribute('position');
  expect(p.count/3).toBeLessThanOrEqual(2*reference.count/3);
  expect(h.farGeometry.getAttribute('position').count/3).toBeLessThanOrEqual(320);
  expect(h.geometry.getAttribute('surface').count).toBe(p.count);
  // Compare every attribute of the original lens, lip and tangent shoulder.
  const rim=core.geometry.getAttribute('surface').array.indexOf(0);
  for(const key of ['position','normal','surface']){
    const a=h.geometry.getAttribute(key),b=core.geometry.getAttribute(key);
    expect(a.array.slice(0,rim*a.itemSize)).toEqual(b.array.slice(0,rim*b.itemSize));
  }
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let minArea=Infinity,maxError=0,maxRadius=0;
  for(let i=0;i<p.count;i++){
    maxError=Math.max(maxError,Math.abs(a.fromBufferAttribute(n,i).length()-1));
    maxRadius=Math.max(maxRadius,a.fromBufferAttribute(p,i).length());
    if(i%3===0)minArea=Math.min(minArea,b.fromBufferAttribute(p,i+1).sub(a)
      .cross(c.fromBufferAttribute(p,i+2).sub(a)).length());
  }
  expect(minArea).toBeGreaterThan(1e-10);
  expect(maxError).toBeLessThan(1e-6);
  expect(maxRadius).toBeLessThan(.18);
  h.geometry.dispose();h.farGeometry.dispose();core.geometry.dispose();core.farGeometry.dispose();
});
it('turns the speed tail along the orb trajectory and the gem face against the uppercut',()=>{
 const root=new T.Group(),targets=new Targets(root);targets.setHousing('gem');targets.reset(1);targets.begin(1,.2,0,1.6,0);targets.put(0,{dir:'U',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'},-1.5,1.37,-18.832,.255,18.75,-2.25,21.12);targets.end();const m=new T.Matrix4(),v=new T.Vector3();(root.getObjectByName('orb-speed-tail') as T.InstancedMesh).getMatrixAt(0,m);expect(v.set(0,1,0).transformDirection(m).dot(new T.Vector3(18.75,-2.25,21.12).normalize())).toBeCloseTo(1);expect(new T.Vector3(0,.45,0).applyMatrix4(m).sub(new T.Vector3(-1.5,1.37,-18.832)).dot(new T.Vector3(18.75,-2.25,21.12).normalize())).toBeLessThan(0);(root.getObjectByName('orb-housing-far') as T.InstancedMesh).getMatrixAt(0,m);expect(v.set(0,0,1).transformDirection(m).distanceTo(strikeFaceAxis('core','U',1.5,.23,18.832,new T.Vector3()))).toBeLessThan(1e-6);
});
it('keeps all nine emitting axes aligned with core contact, and reuses live instance buffers',()=>{
 const root=new T.Group(),targets=new Targets(root);targets.setHousing('gem');targets.reset(9);const body=root.getObjectByName('orb-housing') as T.InstancedMesh,light=root.getObjectByName('orb-face-light') as T.InstancedMesh,buffer=body.instanceMatrix,color=body.instanceColor,geometry=body.geometry,dirKeys=Object.keys(DIRECTIONS) as Direction[],matrix=new T.Matrix4(),axis=new T.Vector3();
 for(const time of [1,4,12]){targets.begin(time,.25,0,1.6,0);dirKeys.forEach((dir,i)=>targets.put(i,{dir,k:'punch',hand:'L',t:20,b:40,col:0,row:'mid'} as PunchNote,0,1.6,-8,1));targets.end();
  for(let i=0;i<9;i++){body.getMatrixAt(i,matrix);axis.set(0,0,1).transformDirection(matrix);const expected=strikeFaceAxis('core',dirKeys[i],0,0,8,new T.Vector3());expect(axis.dot(expected)).toBeCloseTo(1);expect(light.instanceMatrix.array.slice(i*16,i*16+16)).toEqual(body.instanceMatrix.array.slice(i*16,i*16+16));}
  expect(body.instanceMatrix).toBe(buffer);expect(body.instanceColor).toBe(color);expect(body.geometry).toBe(geometry);
 }
 const state=geometry.getAttribute('orbState'),guide=light.geometry,guideState=guide.getAttribute('orbState');
 targets.setHousing('plate');
 expect(body.geometry).not.toBe(geometry);
 expect(body.instanceMatrix).toBe(buffer);
 expect(body.geometry.getAttribute('orbState')).toBe(state);
 expect(light.geometry).toBe(guide);
 expect(guide.getAttribute('orbState')).toBe(guideState);
});

it('uses per-note hysteresis and keeps one guide per note through the blend',()=>{
 const root=new T.Group(),targets=new Targets(root);
 const near=root.getObjectByName('orb-housing') as T.InstancedMesh;
 const far=root.getObjectByName('orb-housing-far') as T.InstancedMesh;
 const guide=root.getObjectByName('orb-face-light') as T.InstancedMesh;
 const farGuide=root.getObjectByName('orb-face-light-far') as T.InstancedMesh;
 const note:PunchNote={dir:'UL',k:'punch',hand:'L',t:2,b:4,col:0,row:'mid'};
 const left=new T.Matrix4(),right=new T.Matrix4();
 const frames=[
   [1,12,0,1],[1.1,9.5,0,1],[1.2,8.51,0,1],[1.3,8.5,0,1],[1.335,8.45,1,1],[1.4,8.4,1,0],
   [1.5,9.5,1,0],[1.6,10.5,1,0],[1.7,10.51,1,0],[1.735,10.6,1,1],[1.8,10.7,0,1],
 ];
 for(const [time,distance,nearCount,farCount] of frames){
   targets.begin(time,.2,1,1.6,2);
   targets.put(12,note,1,1.6,2-distance,1);
   targets.put(8,note,1,1.6,1,1);
   targets.end();
   expect([near.count,far.count,guide.count+farGuide.count]).toEqual([1+nearCount,farCount,2]);
   (farGuide.count?farGuide:guide).getMatrixAt(0,right);
   if(nearCount){near.getMatrixAt(0,left);expect(left.elements).toEqual(right.elements);}
   if(farCount){far.getMatrixAt(0,left);expect(left.elements).toEqual(right.elements);}
   if(nearCount&&farCount){
     const a=near.geometry.getAttribute('orbMotion').getZ(0),b=far.geometry.getAttribute('orbMotion').getZ(0);
     expect(a).toBeCloseTo(.5);expect(a).toBe(-b);
   }
   near.getMatrixAt(nearCount,left);
   guide.getMatrixAt(guide.count-1,right);
   expect(left.elements).toEqual(right.elements);
 }
});

it('shares the compressed crown and lens dimensions with contact judgement',()=>{
  const h=createHousing('core'),r=orbRadius(1),pos=h.geometry.getAttribute('position'),role=h.geometry.getAttribute('surface');
  let extent=0,crown=-Infinity;
  for(let i=0;i<pos.count;i++)if(role.getX(i)===5){
    extent=Math.max(extent,Math.hypot(pos.getX(i),pos.getY(i)));
    crown=Math.max(crown,pos.getZ(i));
  }
  expect(extent/r).toBeCloseTo(CORE_GLOW_DIAMETER,5);
  expect(crown).toBeCloseTo(coreFaceDepth(r),6);
  const scene=new T.Group();new Targets(scene);
  const guide=scene.getObjectByName('orb-face-light') as T.Mesh;
  expect(pos.count/3+guide.geometry.getAttribute('position').count/3+4+2).toBeLessThanOrEqual(1800);
});
it('keeps the knuckles on the grip strike point through wrist rotation, alignment and hit scale',()=>{
  const stage=new T.Group(),gloves=new Gloves(stage),camera=new T.PerspectiveCamera();
  for(const h of [0,1]){
    const grip=gloves.roots[h];stage.add(grip);grip.position.set(.2,1.1,-.4);grip.rotation.set(.41,-.87,.60);
    for(const forward of [new T.Vector3(0,-1,0),new T.Vector3(.71,-.65,.21).normalize(),new T.Vector3(1,0,0)]){
      gloves.align(h,forward);gloves.hit(h===0?'L':'R',1);
      for(const t of [1,1.04,1.16]){
        gloves.update(t,camera);stage.updateMatrixWorld(true);
        const expected=grip.localToWorld(forward.clone().multiplyScalar(.05));
        const visual=grip.children[0].localToWorld(new T.Vector3(0,0,-.05));
        expect(visual.distanceTo(expected)).toBeLessThan(1e-7);
      }
    }
  }
});

it('rolls both dorsal surfaces outward and upward in guard without turning the punch vector',()=>{
  const gloves=new Gloves(new T.Group());
  for(const hand of [0,1]){
    const sign=hand===0?-1:1,forward=new T.Vector3(0,-1,0);
    gloves.align(hand,forward);
    const fit=gloves.roots[hand].children[0].quaternion;
    const dorsal=new T.Vector3(0,1,0).applyQuaternion(fit);
    expect(dorsal.x*sign).toBeGreaterThan(.8);
    expect(-dorsal.z).toBeGreaterThan(.50);
    expect(dorsal.dot(forward)).toBeCloseTo(0);
    expect(new T.Vector3(0,0,-1).applyQuaternion(fit).distanceTo(forward)).toBeLessThan(1e-7);
  }
});

it('centres the night shock ring on the scaled lens at contact, independently of swing direction',()=>{
 const scene=new T.Scene(),stage=new T.Group();scene.add(stage);
 const lighting=setSceneLook(scene,daylight,'high');applyMood(lighting.look,'lake',true);
 const targets=new Targets(stage),camera=new T.PerspectiveCamera();
 const centre=new T.Vector3(.4,1.08,-1.39),scale=1.35;
 targets.begin(4,.25,0,1.6,0);
 targets.put(12,{dir:'UL',k:'punch',hand:'R',t:4,b:8,col:0,row:'mid'},centre.x,centre.y,centre.z,1,0,0,1,false,scale);
 const body=stage.getObjectByName('orb-housing') as T.InstancedMesh,frame=new T.Matrix4();
 body.getMatrixAt(0,frame);
 const axis=new T.Vector3(0,0,1).transformDirection(frame);
 targets.hit(centre.x,centre.y,centre.z,2,-1,-3,'R','PERFECT',4,0,false,undefined,12);
 targets.update(4.028,camera);
 const rings=stage.getObjectByName('impact-rings') as T.InstancedMesh;
 const expected=centre.addScaledVector(axis,coreFaceDepth(orbRadius(scale)));
 expect(rings.count).toBe(2);
 for(let i=0;i<rings.count;i++){
   rings.getMatrixAt(i,frame);
   expect(new T.Vector3().setFromMatrixPosition(frame).distanceTo(expected)).toBeLessThan(1e-6);
   expect(new T.Vector3(0,0,1).transformDirection(frame).distanceTo(axis)).toBeLessThan(1e-6);
 }
 lighting.release();
});
