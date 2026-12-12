import {readFileSync} from 'node:fs';
import {describe,expect,it,vi,afterEach} from 'vitest';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PartnerRig} from './rig';
import {PartnerKit} from './kit';
import {placePartner,TrainingPartner} from './index';
import {PartnerTrack} from './track';
import {partnerDefaults} from './settings';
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
  const gltf=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
  const {scene,animations}=gltf;
  const model=scene.getObjectByName('Chatjip') as T.SkinnedMesh;
  expect(model.geometry.index!.count/3).toBeLessThan(12_500);
  expect(model.skeleton.bones).toHaveLength(65);
  return {scene,model,rig:new PartnerRig(model,animations[0]),gltf};
}
describe('partner model transfer',()=>{
  afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
  async function setup(){
    const {model,gltf}=await fixture();
    (model.material as T.MeshStandardMaterial).map=new T.Texture();
    const parse=vi.spyOn(GLTFLoader.prototype,'parseAsync').mockResolvedValue(gltf);
    vi.stubGlobal('document',{baseURI:'https://example.org/game/'});
    const fetch=vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch',fetch);
    vi.useFakeTimers();
    return {fetch,parse,partner:new TrainingPartner()};
  }
  it('prefetches once in the lobby, decoding only when the song asks for it',async()=>{
    const {fetch,parse,partner}=await setup();
    fetch.mockResolvedValue(new Response('model'));
    partner.prefetch();partner.prefetch();
    await vi.advanceTimersByTimeAsync(1);
    expect(parse).not.toHaveBeenCalled();
    await Promise.all([partner.load(),partner.load()]);
    expect(partner.ready).toBe(true);
    partner.stop();partner.prefetch();await partner.load();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(parse).toHaveBeenCalledTimes(1);
  });
  it('resumes the exact song pose after the silent preview using the same model',async()=>{
    const {fetch,parse,partner}=await setup();
    fetch.mockResolvedValue(new Response('model'));
    await partner.load();
    const chart=song([{k:'punch',t:2,b:4,hand:'R',row:'mid',col:1,dir:'F'}]);
    const pose=()=>{
      partner.update(chart,1.59,2,4);
      partner.root.updateMatrixWorld(true);
      const model=partner.root.getObjectByName('Chatjip') as T.SkinnedMesh;
      return model.skeleton.bones.flatMap(b=>b.matrixWorld.elements);
    };
    const first=pose();
    partner.preview('sword',1.59,1.8,{...partnerDefaults,partnerAngle:140,partnerSide:'left'});
    expect(partner.root.position.x).toBeLessThan(0);
    expect(pose()).toEqual(first);
    expect(parse).toHaveBeenCalledTimes(1);
  });
  it('keeps a late download without decoding mid-song or extending the optional wait',async()=>{
    const {fetch,parse,partner}=await setup();
    fetch.mockImplementation(()=>new Promise(resolve=>setTimeout(()=>resolve(new Response('late')),13_000)));
    partner.prefetch();
    const start=partner.load();
    await vi.advanceTimersByTimeAsync(8500);
    await start;
    expect(partner.ready).toBe(false);
    expect(partner.loadBuffered()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(5000);
    expect(parse).not.toHaveBeenCalled();
    await partner.loadBuffered();
    expect(partner.ready).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('leaves the workout available on failure and retries at the next load',async()=>{
    const {fetch,partner}=await setup();
    vi.spyOn(console,'warn').mockImplementation(()=>{});
    fetch.mockResolvedValueOnce(new Response(null,{status:503})).mockResolvedValueOnce(new Response('ok'));
    await partner.load();
    expect(partner.ready).toBe(false);
    expect(partner.loadBuffered()).toBeUndefined();
    await partner.load();
    expect(partner.ready).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
const song=(notes:PlayNote[])=>({notes,format:2,duration:120,bpm:120,offset:0} as PlayChart);
it('turns the stage inward on either side without reflecting chart hands or following the headset',()=>{
  const stage=new T.Group();
  for(const side of [-1,1])for(const angle of [0,75,105,140])for(const size of [80,100,130]){
    const look=placePartner(stage,1.59,undefined,{...partnerDefaults,partnerSide:side>0?'right':'left',partnerSize:size,partnerAngle:angle});
    stage.updateMatrixWorld(true);
    const f=new T.Vector3(0,0,1).transformDirection(stage.matrixWorld);
    expect(Math.sign(stage.position.x)).toBe(side);
    expect(stage.matrixWorld.determinant()).toBeGreaterThan(0);
    expect(f.x).toBeCloseTo(-side*Math.sin(T.MathUtils.degToRad(angle)));
    expect(f.z).toBeCloseTo(-Math.cos(T.MathUtils.degToRad(angle)));
    const player=stage.position.clone().negate().setY(0).normalize();
    expect(f.applyAxisAngle(new T.Vector3(0,1,0),look).dot(player)).toBeCloseTo(1);
    for(const x of [-.15,.15]){
      const lip=stage.localToWorld(new T.Vector3(x,-.06,.76));
      expect((1.59-lip.y)/-lip.z).toBeLessThan(.727);
    }
  }
});
it('celebrates without interrupting rapid punches, held notes or the next cue',()=>{
  const hit=(t:number):PlayNote=>({k:'punch',t,b:2*t,hand:'R',row:'mid',col:1,dir:'F'});
  const chart=song([hit(1),hit(1.16),hit(4)]);
  const active=new PartnerTrack(chart),control=new PartnerTrack(chart);
  active.celebrate(1);
  active.sample(1.16,2.32);control.sample(1.16,2.32);
  expect(active.happy).toBeGreaterThan(.7);
  expect(active.right.wrist).toEqual(control.right.wrist);
  expect(active.left.wrist).toEqual(control.left.wrist);
  active.sample(2,4);
  expect(active.glance).toBe(1);
  expect(active.left.wrist.y).toBeGreaterThan(.59);
  expect(active.right.wrist.y).toBeGreaterThan(.59);
  active.sample(3.45,6.9);expect(active.glance).toBe(0);
  const held=new PartnerTrack(song([{k:'squat',t:1,b:2,len:2},hit(4)]));
  held.sample(2,4);expect(held.duck).toBe(1);expect(held.glance).toBe(0);
});
it('keeps miniatures in the parallel right-side lane and brings them to their chart points on time',async()=>{
  const {rig}=await fixture(),stage=new T.Group(),kit=new PartnerKit(stage);
  placePartner(stage,1.59,undefined,{...partnerDefaults,partnerAngle:0});stage.updateMatrixWorld(true);
  const forward=new T.Vector3(0,0,1).transformDirection(stage.matrixWorld);
  expect(forward.distanceTo(new T.Vector3(0,0,-1))).toBeLessThan(1e-7);
  const tokens=stage.getObjectByName('partner-notes') as T.InstancedMesh;
  const key=new T.Matrix4(),pos=new T.Vector3();
  for(const note of [
    {k:'punch',t:2,b:4,hand:'R',row:'mid',col:1,dir:'F'},
    {k:'slash',t:2,b:4,hand:'L',row:2,col:-2,dir:'UR'},
    {k:'slash',t:2,b:4,hand:'R',row:0,col:2,dir:'D'},
  ] as PlayNote[]){
    const tr=new PartnerTrack(song([note]));
    let previous:T.Vector3|undefined;
    for(const t of [1.25,1.35,1.7,1.99,2,2.02]){
      tr.sample(t,0);rig.update(t,0,tr);kit.update(tr,rig,t);
      if(t>2){expect(tokens.count).toBe(0);continue;}
      expect(tokens.count).toBe(1);tokens.getMatrixAt(0,key);pos.setFromMatrixPosition(key);
      if(t===2)expect(pos.distanceTo(tr.cues[0].point.clone().add(new T.Vector3(0,rig.heightOffset,0)))).toBeLessThan(1e-6);
      pos.applyMatrix4(stage.matrixWorld);
      if(previous){
        expect(pos.x).toBeCloseTo(previous.x,6);
        expect(pos.z).toBeGreaterThan(previous.z);
      }
      previous=pos.clone();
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
it('renders a spark at every token in a dense burst without losing the last notes',async()=>{
  const {rig}=await fixture(),stage=new T.Group(),kit=new PartnerKit(stage);
  const notes:PlayNote[]=Array.from({length:12},(_,i)=>({
    t:2+.012*i,b:4+.024*i,k:'slash',hand:i%2?'R':'L',row:1,col:i%2?1:-1,dir:'any',
  }));
  const tr=new PartnerTrack({...song(notes),mode:'sword'});
  const count=(name:string)=>(stage.getObjectByName('partner-'+name) as T.InstancedMesh).count;
  const sample=(t:number)=>{tr.sample(t,0);rig.update(t,0,tr);kit.update(tr,rig,t);};
  sample(1.97);
  expect(count('notes')).toBe(12);
  sample(2.14);
  expect(count('notes')).toBe(0);expect(count('sparks')).toBe(72);
  sample(2.5);
  expect(count('sparks')).toBe(0);
});

it('waves only during the countdown and recovers to guard before the opening note',async()=>{
  const {rig}=await fixture();
  const tr=new PartnerTrack(song([]));
  tr.sample(-2.15,0);rig.update(-2.15,0,tr);
  expect(tr.greeting).toBe(1);expect(rig.wrist(1).y).toBeGreaterThan(.49);
  tr.sample(-.5,0);rig.update(-.5,0,tr);
  expect(tr.greeting).toBe(0);expect(rig.wrist(1).y).toBeLessThan(.46);
});

it('finishes a smile sooner in a flurry and stays inside the expression range on impact',async()=>{
  const {rig,model}=await fixture();
  const run=(gap:number)=>new PartnerTrack(song(Array.from({length:18},(_,i)=>({
    k:'punch',t:3.86+(i-7)*gap,b:i,hand:i%2?'L':'R',row:'mid',col:0,dir:'F',
  }))));
  const fast=run(.085),slow=run(.43);
  for(const tr of [fast,slow]){
    for(let i=-40;i<=75;i++){
      const t=3.86+i/120;
      tr.sample(t,t*2);rig.update(t,t*2,tr);
      const face=model.morphTargetInfluences!;
      expect(face.every(n=>Number.isFinite(n)&&n>=0)).toBe(true);
      expect(face.reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(1+1e-8);
      if(i===0)expect(face[model.morphTargetDictionary!.blink]).toBeCloseTo(1,6);
    }
  }
  fast.sample(4.20,8.4);slow.sample(4.20,8.4);
  expect(fast.happy).toBe(0);
  expect(slow.happy).toBeGreaterThan(.90);
});

it('fits the full animated body in narrow and asymmetric XR views without following the head',async()=>{
  const {scene,model,rig}=await fixture(),stage=new T.Group();
  stage.add(scene);
  const eyes=[-.038,.038].map(x=>{
    const camera=new T.PerspectiveCamera(90,.8,.03,1000);
    camera.position.set(x,1.63,0);camera.updateMatrixWorld();
    return camera;
  });
  const tr=new PartnerTrack(song([
    {k:'punch',t:2,b:4,hand:'L',row:'high',col:-1,dir:'F'},
    {k:'slash',t:3,b:6,hand:'R',row:1,col:2,dir:'R'},
    {k:'squat',t:4,b:8,len:.65},{k:'step',t:5,b:10,side:'R'},
    {k:'weave',t:6,b:12,dir:'RL'},{k:'guard',t:7,b:14,interval:.21,count:3},
  ]));
  const p=new T.Vector3();
  for(const offset of [0,-.06]){
    eyes[0].projectionMatrix.elements[8]=offset;
    eyes[1].projectionMatrix.elements[8]=-offset;
    placePartner(stage,1.63,eyes);
    const center=stage.position.clone();
    let farEdge=0;
    for(const time of [-1.5,0,2,3,3.08,4.23,5,6.1,7.2]){
      tr.sample(time,0);rig.update(time,0,tr);stage.updateMatrixWorld(true);
      for(const camera of eyes){
        for(let i=0;i<model.geometry.attributes.position.count;i++){
          model.getVertexPosition(i,p).applyMatrix4(model.matrixWorld).project(camera);
          farEdge=Math.max(farEdge,Math.abs(p.x),Math.abs(p.y));
        }
      }
    }
    expect(farEdge).toBeLessThan(.975);
    for(const camera of eyes){camera.rotateY(.35);camera.updateMatrixWorld();}
    placePartner(stage,1.63,eyes);expect(stage.position.equals(center)).toBe(true);
    for(const camera of eyes){camera.rotation.set(0,0,0);camera.updateMatrixWorld();}
  }
  placePartner(stage,1.63);
  expect(stage.position.x).toBeCloseTo(1.45);expect(stage.position.z).toBeCloseTo(-1.95);
});

it('drives a cross from the hips through the chest to the shoulder and pivots over planted toes',async()=>{
  const {scene,rig}=await fixture();
  const tr=new PartnerTrack(song([{k:'punch',t:2,b:4,dir:'F',row:'mid',hand:'R',col:1}]));
  const joint=(name:string)=>scene.getObjectByName('J_Bip_'+name)!;
  const pos=(name:string)=>joint(name).getWorldPosition(new T.Vector3());
  const yaw=(name:string)=>new T.Euler().setFromQuaternion(joint(name).getWorldQuaternion(new T.Quaternion()),'YXZ').y;
  const peaks=[-Infinity,-Infinity,-Infinity,-Infinity],when=[0,0,0,0];
  let heel=0,toeSlip=0,rest:T.Vector3|undefined;
  for(let tick=-84;tick<=84;tick++){
    const t=2+tick/240;
    tr.sample(t,2*t);rig.update(t,2*t,tr);scene.updateMatrixWorld(true);
    const toe=pos('R_ToeBase');
    rest??=toe;toeSlip=Math.max(toeSlip,toe.distanceTo(rest));
    heel=Math.max(heel,pos('R_Foot').y);
    const values=[yaw('C_Hips'),yaw('C_Spine'),yaw('C_UpperChest'),pos('R_UpperArm').z];
    values.forEach((v,i)=>{if(v>peaks[i]){peaks[i]=v;when[i]=tick;}});
    if(tick===0){
      expect(Math.abs(yaw('C_Head'))).toBeLessThan(.30);
      expect(rig.wrist(-1).z).toBeGreaterThan(.19);
      expect(rig.wrist(1).y).toBeGreaterThan(.445);
    }
  }
  expect(peaks[0]).toBeGreaterThan(.20);
  expect(peaks[2]).toBeGreaterThan(.54);
  expect(peaks[3]).toBeGreaterThan(.055);
  expect(when[0]).toBeLessThan(when[1]);
  expect(when[1]).toBeLessThan(when[2]);
  expect(when[2]).toBeLessThanOrEqual(when[3]);
  expect(when[3]).toBeLessThan(0);
  expect(heel).toBeGreaterThan(.055);
  expect(toeSlip).toBeLessThan(.004);
  expect(rig.wrist(-1).z).toBeLessThan(.070);
});

it('keeps shoulder and sleeve seams attached through full turns and folded elbows',async()=>{
  const {scene,model,rig}=await fixture();
  const {geometry}=model,ix=geometry.index!,v=geometry.attributes;
  const armBones=new Set(model.skeleton.bones.flatMap((bone,i)=>
    /_(Shoulder|UpperArm|LowerArm)$/.test(bone.name)?[i]:[]));
  const seam=new Map<string,number>(),pairs:[number,number][]=[];
  const rest:T.Vector3[]=[],active=new Set<number>();
  for(let i=0;i<v.position.count;i++){
    const point=rest[i]=new T.Vector3().fromBufferAttribute(v.position,i);
    const key=point.toArray().join(','),same=seam.get(key);
    if(same!==undefined)pairs.push([same,i]);
    else seam.set(key,i);
    for(let k=0;k<4;k++){
      if(v.skinWeight.getComponent(i,k)>0&&armBones.has(v.skinIndex.getComponent(i,k)))active.add(i);
    }
  }
  const edges:[number,number,number][]=[];
  for(let i=0;i<ix.count;i++){
    const a=ix.getX(i),b=ix.getX(i%3===2?i-2:i+1);
    const length=rest[a].distanceTo(rest[b]);
    if(length>.005&&(active.has(a)||active.has(b)))edges.push([a,b,length]);
  }
  expect(edges.length).toBeGreaterThan(500);
  const posed=rest.map(()=>new T.Vector3());
  let gap=0,stretch=0;
  const tr=new PartnerTrack(song([
    {k:'punch',t:2,b:4,hand:'R',dir:'F',row:'high',col:1},
    {k:'punch',t:3,b:6,hand:'L',dir:'L',row:'low',col:-1},
    {k:'punch',t:4,b:8,hand:'R',dir:'U',row:'mid',col:1},
    {k:'punch',t:4.10,b:8.2,hand:'L',dir:'F',row:'low',col:-1},
  ]));
  for(const t of [-2.4,1.95,2,2.12,2.94,3,3.06,3.95,4,4.06,4.10,4.19]){
    tr.sample(t,t*2);rig.update(t,t*2,tr);scene.updateMatrixWorld(true);
    for(let i=0;i<posed.length;i++)model.getVertexPosition(i,posed[i]);
    for(const [a,b] of pairs)gap=Math.max(gap,posed[a].distanceTo(posed[b]));
    for(const [a,b,length] of edges)stretch=Math.max(stretch,posed[a].distanceTo(posed[b])/length);
  }
  // UV duplicates must agree in every pose. The previous shoulder weights
  // stretched a short edge more than fourfold in this sequence.
  expect(gap).toBeLessThan(.0001);
  expect(stretch).toBeLessThan(2.2);
});

it('keeps the real glove at each strike through slips, low hooks and rapid alternating notes',async()=>{
  const {rig}=await fixture(),root=new T.Group(),kit=new PartnerKit(root);
  const notes:PlayNote[]=[
    {k:'weave',t:1,b:2,dir:'LR'},
    {k:'punch',t:1.258621,b:2.5,hand:'L',dir:'R',row:'low',col:-1},
    {k:'punch',t:1.517242,b:3,hand:'R',dir:'F',row:'high',col:1},
    {k:'step',t:2,b:4,side:'R'},
    {k:'punch',t:2.20,b:4.4,hand:'L',dir:'U',row:'high',col:-1},
    {k:'punch',t:3,b:6,hand:'R',dir:'D',row:'low',col:1},
  ];
  for(let i=0;i<60;i++)notes.push({k:'punch',t:4+i*.081,b:8+i/4,hand:i%2?'L':'R',
    dir:i%9<2?'U':i%11<2?i%2?'R':'L':'F',row:'mid',col:i%2?-1:1});
  const tr=new PartnerTrack({...song(notes),bpm:185});
  const gloves=root.getObjectByName('partner-gloves') as T.InstancedMesh;
  const matrix=new T.Matrix4(),glove=new T.Vector3(),target=new T.Vector3();
  const sample=(t:number)=>{
    tr.sample(t,t*185/60);rig.update(t,t*185/60,tr);kit.update(tr,rig,t);
  };
  for(const c of tr.cues){
    const n=c.note;if(n.k!=='punch')continue;
    sample(c.t);gloves.getMatrixAt(n.hand==='L'?0:1,matrix);
    glove.set(0,.003,.050).applyMatrix4(matrix);
    target.copy(c.point);target.y+=rig.heightOffset;
    expect(glove.distanceTo(target)).toBeLessThan(.025);
  }
  const prev=[new T.Vector3(),new T.Vector3()];
  for(let i=0;i<390;i++){
    sample(3.7+i/72);
    for(const side of [1,-1]){
      const p=rig.wrist(side),last=prev[side===1?0:1];
      if(i)expect(p.distanceTo(last)).toBeLessThan(.095);
      last.copy(p);
    }
  }
});
