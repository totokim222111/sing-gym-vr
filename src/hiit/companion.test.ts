import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import * as T from 'three';
import {Companion,companionFile} from './companion';
import {Coach} from './coach';
import {reach,REACH,blockFor,handFor,guard,prepareStep,PUSH} from './choreography';
import {HemResponse} from './cloth/hem';
import {createPose} from './rig';
import {Momentum} from './motion';
import {Leader,stepTime} from './pace';
import {exercise} from './routine';
import {routes} from './intensity';
import {coaches,outfits,lookOf} from './names';
import {placeCompanion,TrainingPartner} from '../partner/index';
import {PartnerTrack} from '../partner/track';
import {partnerDefaults} from '../partner/settings';
import type {PlayChart,PlayNote} from '../game/types';

const looks=coaches.flatMap(({id})=>outfits.map(o=>({id,outfit:o.id,file:companionFile(id,o.id)}))).filter((l,i,all)=>all.findIndex(o=>o.file===l.file)===i);
/** The released file without its picture, which Node cannot decode. */
function model(file:string){
  const data=readFileSync('public/'+file),len=data.readUInt32LE(12),json=JSON.parse(data.toString('utf8',20,20+len));
  for(const m of json.materials??[])delete m.pbrMetallicRoughness?.baseColorTexture;
  for(const key of ['images','textures','samplers'])delete json[key];
  for(const key of ['extensionsUsed','extensionsRequired'])if(json[key])json[key]=json[key].filter((e:string)=>e!=='EXT_texture_webp');
  const text=Buffer.from(JSON.stringify(json));data.fill(32,20,20+len);text.copy(data,20);return {file:Uint8Array.from(data).buffer,json};
}
const song=(mode:'boxing'|'sword',notes:PlayNote[])=>({mode,notes,format:2,duration:30,bpm:120,offset:0} as unknown as PlayChart);
const punch=(t:number,hand:'L'|'R',dir='F',row='mid')=>({k:'punch',t,b:t*2,hand,dir,row,col:0} as PlayNote),cut=(t:number,hand:'L'|'R',dir:string,row=1)=>({k:'slash',t,b:t*2,hand,dir,row,col:hand==='L'?-1:1} as PlayNote);
const boxing=song('boxing',[punch(2,'L'),punch(3,'R'),punch(4,'L','R'),punch(5,'R','L','high'),punch(6,'L','U'),punch(7,'R','U'),{k:'squat',t:8.5,b:17,len:.6},{k:'weave',t:10,b:20,dir:'LR'},{k:'step',t:11.5,b:23,side:'L'}]);
const sword=song('sword',[cut(2,'L','D',2),cut(3,'R','U',0),cut(4,'L','R'),cut(5,'R','L'),cut(6,'L','DR',2)]);
beforeEach(()=>{vi.stubGlobal('document',{baseURI:'https://example.org/game/'});vi.stubGlobal('self',globalThis);});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it('keeps the Wave hair and outfit drivers on both Deepseek rigs after packing',()=>{
  for(const folder of ['','song/'])for(const sport of [false,true]){
    const file=`models/hiit/${folder}deepseek${sport?'-gym':''}.glb`;
    const {json}=model(file);
    const extras=(bone:string)=>json.nodes.find((n:{name:string})=>n.name===`J_Bip_C_${bone}`)?.extras;
    const hips=extras('Hips');
    expect(hips,file).toMatchObject({TideDrape:9,TideWave:1});
    expect(hips.TideSport??0,file).toBe(sport?1:0);
    if(sport)expect(hips.cut,file).toBe('bloomers');
    expect(extras('UpperChest')?.armFit,file).toBeTruthy();
  }
});

it.each([72,90,120])('keeps the returning hook and the guard outside the ribs at %i Hz',async hz=>{
  const c=await Coach.parse('deepseek',model('models/hiit/deepseek.glb').file,'');
  const r=c.rig,g=c.goal,next=createPose(),dt=1/hz;
  const at=(key:Parameters<typeof r.joint>[0])=>r.joint(key).at;
  const mid=new T.Vector3(),across=new T.Vector3(),up=new T.Vector3(),front=new T.Vector3(),q=new T.Vector3();
  for(const key of ['pivot-1','rise-5','side-first','fixed-8','trail-slalom-10-r']){
    const route=routes.find(v=>v.key===key)!,l=new Leader(route),motion=new Momentum();
    let closest=Infinity,air=0,miss=0,belt=0,transfer=0;
    guard(g,r,0);motion.update(g,dt);
    for(let i=0;!l.sets;i++){
      const met=l.advance(dt,stepTime(route.id,l.step),REACH);
      if(l.sets)break;
      const s=l.step,hand=handFor(s,l.hit);
      if(met)motion.kick(hand,PUSH[s.move??route.id]);
      reach(g,r,s,route.id,l.t,i*dt,l.hit);
      if(l.left===1)prepareStep(g,next,r,s,l.upcoming,route.id,l.t,i*dt);
      const p=motion.update(g,dt);
      r.apply(p);
      mid.lerpVectors(at('L_UpperArm'),at('R_UpperArm'),.5);
      across.subVectors(at('L_UpperArm'),at('R_UpperArm')).normalize();
      up.subVectors(mid,at('C_Hips')).normalize();
      front.crossVectors(across,up).normalize();up.crossVectors(front,across);
      for(const side of ['R','L'] as const){
        const elbow=at(`${side}_LowerArm`),wrist=at(`${side}_Hand`);
        for(let j=0;j<=5;j++){
          q.lerpVectors(elbow,wrist,j/5).sub(mid);
          if(q.dot(up)<.04&&q.dot(up)>-.27)closest=Math.min(closest,Math.hypot(q.dot(across),q.dot(front)-.018));
        }
        if(met&&side===(hand?'L':'R')){
          q.subVectors(wrist,elbow).normalize().multiplyScalar(.12).add(wrist);
          miss=Math.max(miss,q.distanceTo(blockFor(s,r)));
        }
      }
      if(met){
        air=Math.max(air,p.feet[0].y,p.feet[1].y);
        if(s.z===0){
          belt=Math.max(belt,Math.abs(.3*p.twist+p.hipTurn));
          transfer=Math.max(transfer,Math.sign(s.x)*p.shift);
        }
      }
    }
    expect(closest,key).toBeGreaterThan(.08);
    expect(air,key).toBeLessThan(.014);
    expect(miss,key).toBeLessThan(.17);
    if(key==='pivot-1'){
      expect(belt).toBeGreaterThan(.55);expect(transfer).toBeGreaterThan(.12);
    }
  }
});

it.each(looks)('$id $outfit preserves both knee contours in squats and lunges in both modes',async({id,outfit})=>{
  const squat=exercise('squat');
  const checks=[{step:squat.steps[0],action:squat.id}];
  for(const need of ['sink','lungeL','lungeR'] as const){
    const pattern=routes.find(p=>p.steps.some(s=>s.need===need))!;
    checks.push({step:pattern.steps.find(s=>s.need===need)!,action:pattern.id});
  }
  for(const folder of ['','song/']){
    const path=`models/hiit/${folder}${lookOf(id,outfit)}.glb`;
    const coach=await Coach.parse(id,model(path).file,'',!folder);
    const look=lookOf(id,outfit);
    const hem=HemResponse.forModel(coach.rig.model,look);
    expect(!!hem,path).toBe(['deepseek','claude','gemhwang','gemhwang-gym','grok'].includes(look));
    expect(coach.meshes.some(m=>m.geometry.hasAttribute('_coat')),path).toBe(look==='grok');
    if(hem){
      const hip=coach.rig.joint('C_Hips').at,base=hip.clone(),tracked: T.Object3D[]=[];
      coach.rig.model.traverse(o=>{if(/^(J_Sec_Skirt_|J_Sec_Jacket_|skirt\d)/.test(o.name))tracked.push(o);});
      const start=tracked.map(o=>o.position.clone());
      let peak=0;
      for(let i=0;i<90;i++){
        hip.y=base.y-Math.min(i,14)*.012;
        hem.update(coach.rig,0,1/90,base.y-hip.y);
        for(let j=0;j<tracked.length;j++)peak=Math.max(peak,tracked[j].position.distanceTo(start[j]));
      }
      expect(peak,path).toBeGreaterThan(.0005);
      expect(peak,path).toBeLessThan(.03);
      expect(tracked.map(o=>o.position)).toEqual(start);
      hip.copy(base);hem.reset();
    }
    for(const {step,action} of checks){
      coach.snap();
      reach(coach.goal,coach.rig,step,action,REACH,1,0);
      checkKnees(coach,`${path} ${step.need}`);
    }
  }
});

function checkKnees(coach:Coach,path:string){
  coach.hold(coach.goal,1/72);
  coach.root.updateMatrixWorld(true);
  const knees=[coach.rig.joint('R_LowerLeg').at,coach.rig.joint('L_LowerLeg').at];
  const lengths:number[][]=[[],[]];
  for(const mesh of coach.meshes){
    const {index,attributes}=mesh.geometry;
    const vertices=Array.from({length:attributes.position.count},(_,i)=>
      mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld));
    for(let i=0;i<index!.count;i+=3){
      const a=vertices[index!.getX(i)],b=vertices[index!.getX(i+1)],c=vertices[index!.getX(i+2)];
      for(let side=0;side<2;side++){
        const joint=knees[side];
        if(Math.min(joint.distanceToSquared(a),joint.distanceToSquared(b),joint.distanceToSquared(c))<.095**2)
          lengths[side].push(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a)));
      }
    }
  }
  // Test the deformed mesh. A dense shoe or a high overall poly count
  // cannot compensate for a few long triangles spanning the kneecap.
  for(const edges of lengths){
    edges.sort((a,b)=>a-b);
    expect(edges.length,path).toBeGreaterThan(800);
    expect(edges[Math.floor(.9*edges.length)],path).toBeLessThan(.065);
  }
}

it.each(looks)('$file hits on time, keeps her feet on the stage and stays below the score boards',async({id,file})=>{
  const {file:bytes,json}=model(file),triangles=json.meshes.flatMap((m:{primitives:{indices:number}[]})=>m.primitives).reduce((n:number,p:{indices:number})=>n+json.accessors[p.indices].count/3,0);
  expect(triangles).toBeLessThan(33_000);
  const her=await Companion.parse(id,bytes,''),{coach,unit}=her,point=new T.Vector3();
  expect(coach.gloves).toBeUndefined();
  for(const chart of [boxing,sword]){
    const track=new PartnerTrack(chart);
    for(let frame=0;frame<=12*36;frame++){
      const t=frame/36;track.sample(t,t*2);her.update(t,t*2,track,.4);
      const head=coach.rig.joint('C_Head').at.y/unit;expect(head).toBeLessThan(1);expect(head).toBeGreaterThan(.55);
      for(const side of ['L','R'] as const){
        const foot=coach.rig.joint(`${side}_Foot`).at;expect(foot.y/unit).toBeGreaterThan(.01);expect(Math.hypot(foot.x,foot.z)/unit).toBeLessThan(.34);
        const wrist=her.wrist(side==='L'?1:-1);expect(Number.isFinite(wrist.lengthSq())).toBe(true);
      }
      if(chart===boxing)for(const cue of track.cues)if(cue.note.k==='punch'&&Math.abs(cue.t-t)<1e-6){
        her.fit(point.copy(cue.point),false);point.y+=her.heightOffset;
        // The marker is as wide as a mitt, about a tenth of the stage.
        expect(her.wrist(cue.note.hand==='L'?1:-1).distanceTo(point),`${cue.note.hand} ${cue.note.dir} ${t}`).toBeLessThan(.13);
      }
    }
  }
});
it('moves the same in a turned and shrunken stage as on the floor',async()=>{
  const ends=await Promise.all([1,.5].map(async size=>{
    const her=await Companion.parse('claude',model(companionFile('claude','gym')).file,''),stage=new T.Group(),track=new PartnerTrack(boxing);stage.scale.setScalar(size);stage.rotation.y=size*2;stage.add(her.root);
    for(let t=1;t<4;t+=1/72){track.sample(t,t*2);her.update(t,t*2,track);stage.updateMatrixWorld(true);}
    return her.coach.meshes[0].skeleton.bones.flatMap(b=>b.quaternion.toArray());
  }));
  ends[0].forEach((q,i)=>expect(q).toBeCloseTo(ends[1][i],4));
});
it('fetches only the chosen partner and clears the one before her',async()=>{
  const fetch=vi.fn(async(url:URL|string)=>new Response(model(String(url).replace('https://example.org/game/','')).file as ArrayBuffer));vi.stubGlobal('fetch',fetch);
  const partner=new TrainingPartner(),names=()=>partner.root.children.map(o=>o.name),asked=()=>fetch.mock.calls.map(([url])=>String(url).split('/').pop());
  partner.choose({who:'claude',outfit:'gym'});partner.prefetch();await partner.load();
  expect(partner.ready).toBe(true);expect(asked()).toEqual(['claude-gym.glb']);expect(names()).toContain('partner-coach');
  const before=partner.root.children.length;partner.choose({who:'claude',outfit:'casual'});
  expect(partner.ready).toBe(false);expect(names()).toContain('partner-coach');
  // A change of mind while the file is on its way.
  const loading=partner.load();partner.choose({who:'grok',outfit:'gym'});await loading;
  expect(partner.key).toBe('grok/gym');expect(partner.ready).toBe(true);expect(asked().at(-1)).toBe('grok-gym.glb');
  expect(partner.root.children).toHaveLength(before);expect(names().filter(n=>n==='partner-coach')).toHaveLength(1);
  partner.update(boxing,1.6,2,4);expect(partner.root.visible).toBe(true);
});
it('stands beside the lane on either side, never taller than the player sees',()=>{
  const stage=new T.Group();
  for(const eye of [1.2,1.6,1.8])for(const side of ['left','right'] as const)for(const size of [80,100,130]){
    placeCompanion(stage,1.89,eye,undefined,{...partnerDefaults,partnerSide:side,partnerSize:size});
    expect(Math.sign(stage.position.x)).toBe(side==='left'?-1:1);expect(Math.abs(stage.position.x)).toBeGreaterThanOrEqual(1.5);
    expect(stage.position.z).toBeLessThan(-2.4);
    if(size<=100)expect(stage.position.y+stage.scale.x*.98).toBeLessThan(eye+.02);
  }
});

it('HIIT 강철 글러브 한 쌍은 손목 위치와 팔뚝 방향을 따라간다',async()=>{
  const {file}=model('models/hiit/chatjip-gym.glb');
  const c=await Coach.parse('chatjip',file,''),mesh=c.gloves!.mesh;
  expect(mesh.count).toBe(2);
  expect(mesh.geometry.index!.count/3*mesh.count).toBeLessThan(4000);
  for(const key of ['punch','side','squat','twist'] as const)for(const step of exercise(key).steps){
    reach(c.goal,c.rig,step,key,REACH,1,0);
    c.hold(c.goal,1/72);
    for(const i of [0,1]){
      const m=new T.Matrix4(),axis=new T.Vector3();
      mesh.getMatrixAt(i,m);
      expect(m.determinant()).toBeCloseTo((c.rig.eye/1.6)**3);
      const wrist=c.rig.joint(i===0?'R_Hand':'L_Hand').at;
      expect(new T.Vector3().setFromMatrixPosition(m).distanceTo(wrist)).toBeLessThan(1e-5);
      c.rig.fist(i,axis,new T.Vector3());
      expect(new T.Vector3(0,0,1).transformDirection(m).dot(axis)).toBeCloseTo(1);
      if(i===handFor(step,0)){
        const target=blockFor(step,c.rig);
        expect(new T.Vector3(0,0,.12).applyMatrix4(m).distanceTo(target)).toBeLessThan(.055);
      }
    }
  }
});
