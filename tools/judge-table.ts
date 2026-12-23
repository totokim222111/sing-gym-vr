// Run from the repository root with npx tsx tools/judge-table.ts [baseline-src-game].
// The baseline directory must contain a copy of the pre-change src/game and
// resolve its sibling imports (e.g. through links to the other src directories).
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Vector3} from 'three';
import type {ContactReason,GameEngine} from '../src/game/engine';
import {capsuleNormalZ,sweepContact} from '../src/game/judge';
import type {Chart,Direction,Hand,SlashNote,SwordChart} from '../src/game/types';

const review=resolve('.local/review/judge-loose');
const baseline=resolve(process.argv[2]??join(review,'before-loose-3','src','game'));
if(!existsSync(join(baseline,'engine.ts')))throw Error('Missing pre-change src/game snapshot: '+baseline);
const load=async (dir:string)=>{
  const file=(name:string)=>pathToFileURL(join(dir,name+'.ts')).href;
  const [engine,events,hand,blade,judge,sword]=await Promise.all([
    import(file('engine')) as Promise<typeof import('../src/game/engine')>,
    import(file('events')) as Promise<typeof import('../src/game/events')>,
    import(file('trackedHand')) as Promise<typeof import('../src/game/trackedHand')>,
    import(file('bladeSweep')) as Promise<typeof import('../src/game/bladeSweep')>,
    import(file('judge')) as Promise<typeof import('../src/game/judge')>,
    import(file('swordLayout')) as Promise<typeof import('../src/game/swordLayout')>,
  ]);
  return {...engine,...events,...hand,...blade,...judge,...sword};
};
type Game=Awaited<ReturnType<typeof load>>;
const profile={height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0};
const housings=['core','pad','gem','plate','turbine','gyro','forge','optic','drum','speaker'];
const directions:Direction[]=['F','L','R','U','UL','UR','D','DL','DR'];
const cuts=['R','UR','U','UL','L','DL','D','DR'] as const;
const speeds=[.3,.6,1,2,4];
const approaches:{name:string;axis:Vector3}[]=[];
for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])
  if(x||y||z)approaches.push({name:[x,y,z].join(','),axis:new Vector3(x,y,z).normalize()});
type Row={key:string;label:string;front?:boolean;sweptFront?:boolean;vz?:number;speed:number;result:ContactReason;control?:boolean};
const reverse=(h:Hand):Hand=>h==='L'?'R':'L';

function observe(e:GameEngine<Chart|SwordChart>){
  let result:ContactReason='outside';
  e.trace=(_i,_hand,reason)=>{
    if(reason==='face'||(result==='outside'&&reason!=='outside'))result=reason;
  };
  return ()=>e.states[0]===1?'hit':result;
}

function boxing(game:Game){
  const rows:Row[]=[];
  for(const housing of housings)for(const dir of directions){
    const hand:Hand=game.allowedDirection('L',dir)?'L':'R';
    const chart={duration:9,bpm:120,difficulty:{id:'normal'},notes:[{t:5,b:10,k:'punch',hand,dir,row:'mid',col:0}]} as Chart;
    const e=new game.GameEngine(chart,{...profile,housing,contactMargin:'wide'},new game.GameEvents());
    const centre=new Vector3(e.x(0),e.y(0),e.z(0,5)),face=new Vector3();
    // All ten production housings orient the lit face with the course's core axis.
    game.strikeFaceAxis('core',dir,-centre.x,e.punchEyeAt(0)-centre.y,-centre.z,face);
    const tangent=new Vector3(1,0,0).cross(face).normalize(),bitangent=face.clone().cross(tangent);
    const offsets=[...approaches,{name:'axis',axis:face},{name:'rear axis',axis:face.clone().negate()}];
    for(const degrees of [88,90,92])for(const [i,side] of [tangent,bitangent,tangent.clone().negate(),bitangent.clone().negate()].entries()){
      const angle=degrees*Math.PI/180;
      offsets.push({name:degrees+'°/'+i,axis:face.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side,Math.sin(angle))});
    }
    const depth=dir==='F'?0:game.SWEEP_DEPTH_TOLERANCE,reach=e.radiusAt(0)+e.fistRadius;
    const fist=new game.TrackedHand(),point=new Vector3();
    const entryAt=(normal:Vector3)=>new Vector3(normal.x*reach,normal.y*reach,normal.z*reach+(Math.abs(normal.z)<1e-9?0:Math.sign(normal.z)*depth));
    function trial(entry:Vector3,v:Vector3,calledHand:Hand,control?:string){
      e.states[0]=0;e.contacts.fill(0);e.time=5;fist.reset();
      const outcome=observe(e);
      for(let frame=-8;frame<=(control?4:Infinity);frame++){
        if(control==='tracking'&&frame!==0)continue;
        point.copy(entry).addScaledVector(v,frame*.02).add(centre);
        if(control==='outside')point.y+=1;
        if(control==='resting'||control==='tracking')point.addScaledVector(face,-.02);
        fist.sample(point.x,point.y,point.z,5+frame*.02,5,e.head.z);
        if(control==='resting'&&frame<0)continue;
        const result=e.strikeTracked(0,calledHand,fist,5+frame*.02);
        if(result!==null)break;
        if(!control&&frame>0&&Math.hypot(point.x-centre.x,point.y-centre.y,capsuleNormalZ(point.z-centre.z,depth))>reach+1e-9)break;
      }
      return outcome();
    }
    for(const approach of approaches)for(const offset of offsets){
      if(approach.axis.dot(offset.axis)>=-1e-9)continue; // Cannot enter here along this line.
      const entry=entryAt(offset.axis),travel=2*(reach+depth)+.01;
      const front=face.dot(offset.axis)>=-1e-9;
      const sweptFront=front||sweepContact(entry.x,entry.y,entry.z,approach.axis.x*travel,approach.axis.y*travel,approach.axis.z*travel,
        centre.z,centre.z,e.reach,e.radiusAt(0),e.beatAt(0),face,e.fistRadius,true,depth,0,1,true)!==null;
      for(const speed of speeds){
        const velocity=approach.axis.clone().multiplyScalar(speed);
        const label=[housing,dir,approach.name,offset.name,front?'front':sweptFront?'rear to front':'rear only',speed].join(' / ');
        rows.push({key:dir,label,front,sweptFront,vz:velocity.z,speed,result:trial(entry,velocity,hand)});
      }
    }
    if(housing==='core'&&dir==='F')for(const check of ['wrong_hand','resting','tracking','outside']){
      const speed=check==='resting'||check==='tracking'?0:2;
      rows.push({key:dir,label:'control / '+check,control:true,speed,
        result:trial(entryAt(face),face.clone().multiplyScalar(-speed),check==='wrong_hand'?reverse(hand):hand,check)});
    }
  }
  return rows;
}

function sword(game:Game){
  const rows:Row[]=[];
  const axis=new Vector3(),base=new Vector3(),tip=new Vector3(),point=new Vector3();
  for(const [i,dir] of cuts.entries())for(const arc of [false,true]){
    const n:SlashNote={t:5,b:10,k:'slash',hand:'L',col:0,row:1,dir,arc};
    const chart={duration:9,bpm:120,difficulty:{id:'normal'},mode:'sword',notes:[n]} as SwordChart;
    const e=new game.GameEngine(chart,profile,new game.GameEvents());
    const centre=new Vector3(e.x(0),e.y(0),e.z(0,5)),input=new game.TrackedBlade();
    function trial(swing:Vector3,u:number,angle:number,speed:number,calledHand:Hand,control?:string){
      e.states[0]=0;e.contacts.fill(0);e.time=5;input.reset();
      const outcome=observe(e);
      axis.set(0,swing.z===0?0:1,-1).normalize();
      const surface=swing.clone().negate().addScaledVector(axis,swing.dot(axis)).normalize().applyAxisAngle(axis,angle);
      const contact=centre.clone().addScaledVector(surface,e.radiusAt(0)+.03);
      for(let frame=-8;frame<=4;frame++){
        if(control==='tracking'&&frame!==0)continue;
        point.copy(contact).addScaledVector(swing,frame*.02*speed);
        if(control==='outside')point.addScaledVector(surface,1);
        if(control==='resting'||control==='tracking')point.addScaledVector(surface,-.02);
        base.copy(point).addScaledVector(axis,-.88*u);
        tip.copy(base).addScaledVector(axis,.88);
        input.sample(base,tip,5+frame*.02,5,0);
        if(control==='resting'&&frame<0)continue;
        if(e.strikeBlade(0,calledHand,input,5+frame*.02)!==null)break;
      }
      return outcome();
    }
    for(const [j,swingDir] of [...cuts,'thrust' as const].entries()){
      const swing=swingDir==='thrust'?new Vector3(0,0,-1):new Vector3(...game.cutAxes[swingDir],0);
      const key=swingDir==='thrust'?'thrust':String(Math.min(Math.abs(i-j),8-Math.abs(i-j))*45)+'°';
      for(const u of [0,.25,.75,1])for(const entry of [-60,0,60])for(const speed of speeds){
        const label=[dir,arc?'arc':'single',swingDir,u,entry+'°',speed].join(' / ');
        rows.push({key,label,speed,result:trial(swing,u,entry*Math.PI/180,speed,'L')});
      }
    }
    if(i===0&&!arc)for(const check of ['wrong_hand','resting','slow','tracking','outside']){
      const speed=check==='resting'||check==='tracking'?0:check==='slow'?.25:2;
      rows.push({key:'0°',label:'control / '+check,control:true,speed,
        result:trial(new Vector3(1,0,0),.25,0,speed,check==='wrong_hand'?'R':'L',check)});
    }
  }
  return rows;
}

function share(hits:number,count:number){
  return count?((100*hits/count).toFixed(1)+'% ('+hits+'/'+count+')'):'—';
}
function reasons(rows:Row[]){
  const counts=new Map<string,number>();
  for(const {result} of rows)if(result!=='hit')counts.set(result,(counts.get(result)??0)+1);
  return [...counts].map(([reason,count])=>reason+' '+count).join(', ')||'—';
}
function write(name:'boxing'|'sword',before:Row[],after:Row[],keys:readonly string[]){
  if(before.length!==after.length||before.some((r,i)=>r.label!==after[i].label))throw Error('Mismatched '+name+' sweep inputs');
  const regular=after.filter(r=>!r.control);
  const lines=[
    '# '+name+' judging sweep','',
    'Identical deterministic pose streams run through the pre-change and current engines. The song clock is held at the beat to isolate world-space approach and contact geometry. A failed trial is listed by its first contact rejection. Controls are extra checks outside the acceptance denominator.',
    name==='boxing'
      ?'Ten housings, 26 approach vectors, 40 surface normals (26 axes/edges/corners, two face poles and 88°/90°/92° boundaries), and five speeds (0.3, 0.6, 1, 2, 4 m/s). Each pass runs through exit or a terminal judgement. “Front” includes the equator.'
      :'Eight target directions and nine swings, with and without arcs. Contacts span the endpoints and both halves (segment fractions 0, 0.25, 0.75, 1), three entry angles, and five speeds (0.3, 0.6, 1, 2, 4 m/s).', '',
    '| Direction | Before | After | After rejection counts |','| --- | ---: | ---: | --- |',
  ];
  function summarize(key:string,include:(r:Row)=>boolean){
    const prior=before.filter(r=>!r.control&&include(r)),current=regular.filter(include);
    lines.push('| '+key+' | '+share(prior.filter(r=>r.result==='hit').length,prior.length)+' | '+
      share(current.filter(r=>r.result==='hit').length,current.length)+' | '+reasons(current)+' |');
  }
  for(const key of keys)summarize(key,r=>r.key===key);
  summarize('All',()=>true);
  if(name==='boxing'){
    const noBackward=(r:Row)=>r.vz!==undefined&&r.vz<=0;
    const candidates=regular.filter(r=>r.sweptFront===true&&noBackward(r)&&r.speed>=.6);
    const rejected=candidates.filter(r=>r.result!=='hit');
    lines.push('','## Rejected front contacts at ≥0.6 m/s with no backward (+Z) velocity','',
      `${rejected.length} of ${candidates.length} rejected (${reasons(rejected)}). Includes passes that enter on the back and cross into the front.`);
    lines.push('','## Front-entry acceptance at 2 m/s','',
      'The second row for each direction includes only velocities with no backward (+Z) component.','',
      '| Direction | Before | After | After rejection counts |','| --- | ---: | ---: | --- |');
    for(const key of [...keys,'All']){
      const include=(r:Row)=>(key==='All'||r.key===key)&&r.front===true&&r.speed===2;
      summarize(key,include);
      summarize(key+' without +Z',r=>include(r)&&noBackward(r));
    }
    lines.push('','## Front-entry or crossing acceptance at 2 m/s','',
      '| Direction | Before | After | After rejection counts |','| --- | ---: | ---: | --- |');
    for(const key of [...keys,'All']){
      const include=(r:Row)=>(key==='All'||r.key===key)&&r.sweptFront===true&&r.speed===2;
      summarize(key,include);
      summarize(key+' without +Z',r=>include(r)&&noBackward(r));
    }
    if(rejected.length){
      lines.push('','## Rejected front inputs without +Z','','| Input | Reason |','| --- | --- |');
      for(const r of rejected)lines.push('| '+r.label+' | '+r.result+' |');
    }
  }
  lines.push('','## Controls','',reasons(after.filter(r=>r.control)),'','## Every remaining rejection','',
    '| Input | Before | After |','| --- | --- | --- |');
  for(const [i,r] of after.entries())if(r.result!=='hit')
    lines.push('| '+r.label+' | '+before[i].result+' | '+r.result+' |');
  const path=join(review,name+'-table-loose-3.md');
  writeFileSync(path,lines.join('\n')+'\n');
  console.log(path,reasons(regular));
}

const [older,current]=await Promise.all([load(baseline),load(resolve('src/game'))]);
mkdirSync(review,{recursive:true});
write('boxing',boxing(older),boxing(current),directions);
write('sword',sword(older),sword(current),['0°','45°','90°','135°','180°','thrust']);
