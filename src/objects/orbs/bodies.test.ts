import { expect,it,vi } from 'vitest';
import * as T from 'three';
vi.mock('./common',()=>({instances:(geometry:T.BufferGeometry,material:T.Material,capacity:number,parent:T.Object3D)=>{const m=new T.InstancedMesh(geometry,material,capacity);m.count=0;parent.add(m);return m;}}));
import {applyMood,daylight,setSceneLook} from '../../render/sceneLook';
import { Bodies } from './bodies';
import {bladeGeometry,GATE_HALF,WALL_WIDTH} from './bladeGeometry';
import {STEP_WALL_HEIGHT,WEAVE_SLOPE,createBodyPose,judgeGuard,squatSpanCount} from '../../game/bodyJudge';
it('renders all four obstacle silhouettes at the instant they enter the flight window',()=>{
  const root=new T.Group(),bodies=new Bodies(root);
  bodies.reset(4);bodies.begin(4,0,1.6,'normal',10,0);
  const beat={t:7,b:14};
  bodies.put(0,{...beat,k:'squat',len:2},4);
  bodies.put(1,{...beat,k:'step',side:'L'},4);
  bodies.put(2,{...beat,k:'weave',dir:'LR'},4);
  bodies.put(3,{...beat,k:'guard',count:4,interval:.2},4);
  bodies.end();
  for(const name of ['duck-bars','blade-step','blade-weave','blade-guard']){
    const mesh=root.getObjectByName(name) as T.InstancedMesh;
    expect(mesh.count).toBe(1);
    expect(mesh.geometry.getAttribute('bladeAlpha').getX(0)).toBe(1);
  }
});
it('renders the opening obstacle at song start and keeps its trailing segments on the normal lead',()=>{
  const stage=new T.Group(),bodies=new Bodies(stage),matrix=new T.Matrix4();
  const notes=[{k:'squat',len:2},{k:'weave',dir:'LR'},{k:'step',side:'L'},{k:'guard',count:4,interval:.2}] as const;
  const names=['duck-bars','blade-weave','blade-step','blade-guard'];
  bodies.reset(notes.length);
  for(const [songTime,previewTime] of [[-.01,-Infinity],[-.01,0],[0,0]]){
    bodies.begin(0,0,1.6,'normal',10,0);
    notes.forEach((note,i)=>bodies.put(i,{...note,t:5,b:10},songTime,0,undefined,undefined,0,previewTime));
    bodies.end();
    names.forEach((name,i)=>{
      const mesh=stage.getObjectByName(name) as T.InstancedMesh;
      expect(mesh.count).toBe(previewTime<0?0:1);
      if(mesh.count){
        mesh.getMatrixAt(0,matrix);
        expect(matrix.elements[14]).toBeCloseTo((songTime-5)*10-(i===3?.22:0));
      }
    });
  }
});
it('reuses body geometry, materials and instance buffers across tunnel frames and pooled impacts',()=>{
  const root=new T.Group(),bodies=new Bodies(root);bodies.reset(4);
  const meshes=root.children as T.InstancedMesh[],resources=meshes.map(m=>[m.geometry,m.material,m.instanceMatrix,m.instanceColor]);
  for(let i=0;i<80;i++){
    const t=9+i*.025;bodies.begin(t,.5,1.7,'normal',1.7,0);
    bodies.put(0,{k:'squat',t:10,b:20,len:2},t);
    bodies.put(1,{k:'guard',t:10,b:20,count:8,interval:.2},t,0);
    bodies.hit({index:1,noteKind:'guard',x:0,y:1.6,z:0,vx:0,vy:0,vz:0,hand:'L',grade:'PERFECT',points:100,score:i*100,power:0,speed:0,streak:0,time:t});bodies.end();
    for(let j=0;j<meshes.length;j++){const m=meshes[j];expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count);expect([m.geometry,m.material,m.instanceMatrix,m.instanceColor]).toEqual(resources[j]);}
  }
  expect(root.children.length).toBe(meshes.length);
});

it('keeps the beam edge on its judge plane and the framed field inside the lane',()=>{
  for(const kind of ['squat','weave','step'] as const){
    const g=bladeGeometry(kind);g.computeBoundingBox();const bounds=g.boundingBox!;
    if(kind==='step'){
      expect(bounds.min.x).toBeCloseTo(0);expect(bounds.max.x).toBeCloseTo(WALL_WIDTH);
      expect(bounds.max.y).toBeCloseTo(STEP_WALL_HEIGHT);
    }else{
      expect(bounds.max.x).toBeCloseTo(GATE_HALF);
      const p=g.getAttribute('position');
      for(let i=1;i<p.count;i+=4)
        expect(p.getY(i)).toBeCloseTo(kind==='weave'?WEAVE_SLOPE*p.getX(i):0);
      expect(bounds.max.z-bounds.min.z).toBeGreaterThan(.06);
    }
    g.dispose();
  }
});

it('shares daylight backing across the blade and cue batches and fades it out on dark stages',()=>{
  const scene=new T.Scene(),stage=new T.Group();scene.add(stage);
  const bodies=new Bodies(stage);
  const backing=['blade-step','blade-weave','duck-bars','blade-crossing-preview'].map(name=>{
    const mesh=stage.getObjectByName(name) as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
    return mesh.material.uniforms.contrast;
  });
  expect(backing.every(uniform=>uniform===backing[0])).toBe(true);
  const begin=()=>bodies.begin(1,0,1.65,'normal',5,0);
  const bright=setSceneLook(scene,daylight,'high');
  applyMood(bright.look,'isles',false,true);begin();
  expect(backing[0].value).toBe(1);
  applyMood(bright.look,'isles',true);begin();
  expect(backing[0].value).toBe(0);
  bright.release();
  const dark=setSceneLook(scene,{...daylight,ground:'#2c3549',fog:'#0b1321'},'high');
  applyMood(dark.look,'horizon',false,true);begin();
  expect(backing[0].value).toBe(0);
  dark.release();
});

it('draws every visible tunnel bar at night and keeps the hold cue at the sides',()=>{
 const stage=new T.Group(),scene=new T.Scene();scene.add(stage);
 const look=setSceneLook(scene,daylight,'high');applyMood(look.look,'lake',true);
 const bodies=new Bodies(stage),note={k:'squat' as const,t:5,b:10,len:1.5};
 const bars=stage.getObjectByName('duck-bars') as T.InstancedMesh;
 const marks=stage.getObjectByName('blade-crossing-preview') as T.InstancedMesh;
 bodies.reset(1);
 for(const [time,speed] of [[4.4,5],[5.5,15]]){
   bodies.begin(time,.15,1.65,'normal',speed,0);
   const spans=squatSpanCount(note.len,speed);
   const count=Array.from({length:spans+1},(_,i)=>note.t+note.len*i/spans)
     .filter(at=>at-time<=3&&(time-at)*speed<=.15).length;
   bodies.put(0,note,time);bodies.end();
   const metal=stage.getObjectByName('gate-emitters') as T.InstancedMesh;
   expect(bars.count).toBeLessThanOrEqual(2);
   expect(metal.count).toBe(count-bars.count+bars.count*6);
   expect((stage.getObjectByName('hold-ceiling') as T.InstancedMesh).count).toBe(1);
 }
 expect(marks.count).toBe(2);
 const m=new T.Matrix4();
 for(let i=0;i<2;i++){marks.getMatrixAt(i,m);expect(Math.abs(m.elements[12])).toBeGreaterThan(1);}
 look.release();
});

it('spawns each guard beat on the fixed lane and emphasizes the next beat at night',()=>{
 const stage=new T.Group(),scene=new T.Scene();scene.add(stage);
 const look=setSceneLook(scene,daylight,'high');applyMood(look.look,'lake',true);
 const bodies=new Bodies(stage);bodies.reset(1);
 const note={k:'guard' as const,t:5,b:10,count:3,interval:.25};
 const blade=stage.getObjectByName('blade-guard') as T.InstancedMesh;
 const m=new T.Matrix4();
 for(const [time,beat] of [[1.9999,0],[2.0001,0],[4,0],[5.05,1]]){
   bodies.begin(time,.2,1.65,'normal',4.5,0);
   if(beat)bodies.hit({index:0,noteKind:'guard',x:0,y:1.65,z:0,vx:0,vy:0,vz:0,hand:'L',grade:'PERFECT',points:100,score:100,power:0,speed:0,streak:1,time:5});
   bodies.put(0,note,time,beat);bodies.end();
   expect(blade.count).toBe(time<2?0:time<4?1:note.count-beat);
   for(let j=0;j<blade.count;j++){
     blade.getMatrixAt(j,m);
     expect(m.elements[12]).toBe(0);
     expect(m.elements[13]).toBeCloseTo(1.63);
     expect(m.elements[14]).toBeCloseTo(-.22+(time-note.t-(beat+j)*note.interval)*4.5);
     if(time<3){
       expect(m.elements[0]).toBeCloseTo(1.2);
       expect(m.elements[5]).toBeCloseTo(1.2);
     }
   }
   if(blade.count>1){
     const alpha=blade.geometry.getAttribute('bladeAlpha');
     expect(alpha.getX(0)).toBeGreaterThan(alpha.getX(1));
   }
 }
 look.release();
});

it('places both guard seats in a perfect guard pose at the beat, including after realignment',()=>{
  const stage=new T.Group(),scene=new T.Scene();scene.add(stage);stage.position.set(.38,0,-.27);
  const look=setSceneLook(scene,daylight,'high');applyMood(look.look,'lake',true);
  const bodies=new Bodies(stage),blade=stage.getObjectByName('blade-guard') as T.InstancedMesh;
  const eye=1.74;bodies.reset(1);bodies.begin(5,0,eye,'normal',4,0);
  bodies.put(0,{k:'guard',t:5,b:4,count:1,interval:.25},5);bodies.end();stage.updateMatrixWorld(true);
  const frame=new T.Matrix4();blade.getMatrixAt(0,frame);frame.premultiply(blade.matrixWorld);
  const left=new T.Vector3(-.11,0,0).applyMatrix4(frame),right=new T.Vector3(.11,0,0).applyMatrix4(frame);
  const pose={...createBodyPose(),hx:stage.position.x,hy:eye,hz:stage.position.z,lx:left.x,ly:left.y,lz:left.z,
    rx:right.x,ry:right.y,rz:right.z,leftTracked:true,rightTracked:true};
  expect(judgeGuard(pose)).toBe(100);look.release();
});

it('previews every action during the final second with the correct mirrored exit',()=>{
  const scene=new T.Scene(),stage=new T.Group();scene.add(stage);
  const look=setSceneLook(scene,daylight,'high');applyMood(look.look,'lake',true);
  const bodies=new Bodies(stage),marks=stage.getObjectByName('blade-crossing-preview') as T.InstancedMesh;
  const attr=marks.geometry.getAttribute('floorCue');
  const notes=[{k:'squat',len:1},{k:'weave',dir:'LR'},{k:'weave',dir:'RL'},
    {k:'step',side:'L'},{k:'step',side:'R'},{k:'guard',count:1,interval:.25}] as const;
  bodies.reset(notes.length);
  for(const time of [2.999,3,3.75,4]){
    bodies.begin(time,0,1.65,'normal',4.5,0);
    notes.forEach((note,i)=>bodies.put(i,{...note,b:4,t:4},time));bodies.end();
    expect(marks.count).toBe(time<3?0:6);
    if(marks.count){
      expect(notes.map((_,i)=>attr.getX(i))).toEqual([1,2,2,3,3,4]);
      expect(notes.map((_,i)=>attr.getY(i))).toEqual([1,1,-1,-1,1,1]);
    }
  }
  look.release();
});
