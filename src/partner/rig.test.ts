import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PartnerRig} from './rig';
import {PartnerKit} from './kit';
import {placePartner} from './index';
import {PartnerTrack} from './track';
import type {CutDirection,Hand,PlayChart,PlayNote} from '../game/types';

// Load the released binary in Node, omitting image decode only. Retain the real
// animation samplers, skin weights, joint hierarchy, inverse binds and morphs.
async function fixture(){
  const data=readFileSync(new URL('../../public/models/chatjip-chibi-vr.glb',import.meta.url));
  const len=data.readUInt32LE(12);
  const json=JSON.parse(data.toString('utf8',20,20+len));
  expect(json.meshes).toHaveLength(1);expect(json.meshes[0].primitives).toHaveLength(1);
  expect(json.images).toHaveLength(1);expect(data.byteLength).toBeLessThan(1_200_000);
  delete json.materials[0].pbrMetallicRoughness.baseColorTexture;
  delete json.images;delete json.textures;delete json.extensionsUsed;delete json.extensionsRequired;
  const str=Buffer.from(JSON.stringify(json));
  data.fill(32,20,20+len);str.copy(data,20);
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  const model=scene.getObjectByName('Chatjip') as T.SkinnedMesh;
  expect(model.geometry.index!.count/3).toBeLessThan(14_000);
  expect(model.skeleton.bones).toHaveLength(65);
  return {scene,model,rig:new PartnerRig(model,animations[0])};
}
const song=(notes:PlayNote[])=>({notes,format:2,duration:120,bpm:120,offset:0} as PlayChart);
it('keeps miniatures in the right-side lane and brings them to their chart points on time',async()=>{
  const {rig}=await fixture(),stage=new T.Group(),kit=new PartnerKit(stage);
  placePartner(stage,1.59);stage.updateMatrixWorld(true);
  const tokens=stage.getObjectByName('partner-notes') as T.InstancedMesh;
  const key=new T.Matrix4(),pos=new T.Vector3();
  for(const note of [
    {k:'punch',t:2,b:4,hand:'R',row:'mid',col:1,dir:'F'},
    {k:'slash',t:2,b:4,hand:'L',row:2,col:-2,dir:'UR'},
    {k:'slash',t:2,b:4,hand:'R',row:0,col:2,dir:'D'},
  ] as PlayNote[]){
    const tr=new PartnerTrack(song([note]));
    for(const t of [1.25,1.35,1.7,1.99,2,2.02]){
      tr.sample(t,0);rig.update(t,0,tr);kit.update(tr,rig,t);
      if(t>2){expect(tokens.count).toBe(0);continue;}
      expect(tokens.count).toBe(1);tokens.getMatrixAt(0,key);pos.setFromMatrixPosition(key);
      if(t===2)expect(pos.distanceTo(tr.cues[0].point.clone().add(new T.Vector3(0,rig.heightOffset,0)))).toBeLessThan(1e-6);
      pos.applyMatrix4(stage.matrixWorld);
      for(const ipd of [-.035,.035]){
        const angle=T.MathUtils.radToDeg(Math.atan2(pos.x-ipd,-pos.z));
        expect(angle).toBeGreaterThan(21);expect(angle).toBeLessThan(40);
      }
    }
  }
});
it('keeps the authored skeleton at the exact same pose on replay and at rest after a seek',async()=>{
  const {scene,model,rig}=await fixture();
  const tr=new PartnerTrack(song([
    {k:'punch',t:2,b:4,hand:'L',row:'mid',col:-1,dir:'F'},
    {k:'step',t:3,b:6,side:'L'},
    {k:'squat',t:4,b:8,len:.8},
    {k:'weave',t:5,b:10,dir:'RL'},
    {k:'guard',t:6,b:12,interval:.3,count:4},
  ]));
  const sample=(time:number)=>{
    tr.sample(time,time*2%1);rig.update(time,time*2%1,tr);scene.updateMatrixWorld(true);
    return model.skeleton.bones.flatMap(b=>b.matrixWorld.elements);
  };
  const rest=sample(0),punch=sample(2);
  const get=(name:string)=>scene.getObjectByName('J_Bip_'+name)!.getWorldPosition(new T.Vector3());
  expect(get('L_Hand').distanceTo(rig.wrist(1))).toBeLessThan(.00001);
  const hips=get('C_Hips').y;
  for(const t of [2,3,4,5,6,6.6,7]){
    const frame=sample(t);
    expect(frame.every(Number.isFinite)).toBe(true);
    for(const side of ['L','R']){
      expect(get(side+'_Foot').y).toBeCloseTo(.044,3);
      expect(get(side+'_UpperArm').distanceTo(get(side+'_LowerArm'))).toBeCloseTo(.092,3);
      expect(get(side+'_LowerArm').distanceTo(get(side+'_Hand'))).toBeCloseTo(.090,3);
    }
    if(t===4)expect(get('C_Hips').y).toBeLessThan(hips-.07);
  }
  expect(sample(2)).toEqual(punch);
  expect(sample(2)).toEqual(punch);
  expect(sample(0)).toEqual(rest);
});
it('connects mitts to all chart punch heights and keeps the matching wrist in reach',async()=>{
  const {rig}=await fixture();
  const notes:PlayNote[]=[];
  for(const hand of ['L','R'] as Hand[])for(const row of ['high','mid','low'] as const)for(const col of [0,1]){
    const t=(notes.length+1)*.21;
    notes.push({k:'punch',t,b:t*2,hand,row,col,dir:'F'});
  }
  const tr=new PartnerTrack(song(notes));
  for(const c of tr.cues){
    tr.sample(c.t,c.t*2%1);rig.update(c.t,c.t*2%1,tr);
    if(c.note.k!=='punch')throw Error('invalid punch');
    const center=c.point.clone();center.y+=rig.heightOffset;
    const wrist=rig.wrist(c.note.hand==='L'?1:-1);
    const glove=wrist.clone().add(new T.Vector3(0,0,.05));
    expect(glove.distanceTo(center)).toBeLessThan(.05);
  }
});
it('covers all 270 hand, lane, row and direction combinations with the miniature blades',async()=>{
  const {rig}=await fixture();
  const notes:PlayNote[]=[];
  for(const hand of ['L','R'] as Hand[])for(const row of [0,1,2] as const)for(const col of [-2,-1,0,1,2] as const){
    for(const dir of ['U','UR','R','DR','D','DL','L','UL','any'] as CutDirection[]){
      const t=(notes.length+1)*.125;
      notes.push({k:'slash',t,b:t*2,hand,row,col,dir});
    }
  }
  const tr=new PartnerTrack({...song(notes),mode:'sword'});
  expect(tr.cues).toHaveLength(270);
  for(const c of tr.cues){
    if(c.note.k!=='slash')throw Error('invalid slash');
    const s=c.note.hand==='L'?1:-1;
    const arm=s===1?tr.left:tr.right;
    const sample=(t:number)=>{
      tr.sample(t,t*2%1);rig.update(t,t*2%1,tr);
      return arm.tip.clone();
    };
    const before=sample(c.t-.002),after=sample(c.t+.002),hit=sample(c.t);
    expect(after.sub(before).normalize().dot(c.axis)).toBeGreaterThan(.98);
    expect(hit.distanceTo(c.point)).toBeLessThan(1e-6);
    const grip=rig.wrist(s).clone().add(new T.Vector3(s*.007,0,.045));
    hit.y+=rig.heightOffset;
    const distance=grip.distanceTo(hit);
    expect(distance).toBeGreaterThan(.06);
    expect(distance).toBeLessThan(.381);
  }
});
it('waves only during the countdown and recovers to guard before the opening note',async()=>{
  const {rig}=await fixture();
  const tr=new PartnerTrack(song([]));
  tr.sample(-2.15,0);rig.update(-2.15,0,tr);
  expect(tr.greeting).toBe(1);expect(rig.wrist(1).y).toBeGreaterThan(.49);
  tr.sample(-.5,0);rig.update(-.5,0,tr);
  expect(tr.greeting).toBe(0);expect(rig.wrist(1).y).toBeLessThan(.46);
});
