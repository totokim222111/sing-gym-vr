import * as T from 'three';
import { GameEvents,energyLevel,multiplierProgress } from '../game/events';
import type { HitEvent } from '../game/events';
import type { GameUI } from '../ui/types';
import type { GameObjects } from '../objects/types';
import { bodyEnd } from '../game/bodyJudge';
import { flightZ,FLIGHT_LEAD,SPAWN_Z } from '../game/trajectory';
import { DEFAULT_ORB_SCALE,layoutPunches,punchPoint } from '../game/punchLayout';
import { fallbackEye } from '../game/playerHeight';
import { DEFAULT_POWER_SPEED,punchPower } from '../game/punchPower';
import { CONTACT_MIN_SPEED,DIRECTIONS } from '../game/judge';
import { orbSpeedAtBpm } from '../game/punchSpeed';
import { RunStats } from '../game/results';
import type { Chart,PunchNote,BodyNote } from '../game/types';
/** Public deterministic UI review timeline. seek() is also used by captures. */
export function createUiDemo(events:GameEvents,ui:()=>GameUI,objects:()=>GameObjects,camera:T.PerspectiveCamera,orbScale=()=>DEFAULT_ORB_SCALE){
  let start=-1,last=-1,clock=0,frozen=false,stress=false,lastDemoSpawn=-100,lastBodySpawn=-1;const length=88;
  const state={score:0,combo:0,multiplier:1,progress:.3,nextMultiplier:0,energy:0};
  const hits=[{at:2,combo:8,power:.7},{at:4,combo:10,power:.82},{at:6,combo:25,power:.85},{at:8,combo:50,power:.91},{at:10,combo:100,power:1},{at:12,combo:101,power:1},{at:14,combo:125,power:.99}];
  const hit={index:0,noteKind:'punch',x:.28,y:1.35,z:-1.3,vx:0,vy:0,vz:-5,hand:'L' as const,grade:'PERFECT' as const,points:100,score:0,power:1,speed:7.2,streak:10,time:0};
  const bodies:BodyNote[]=[{t:32,b:64,k:'squat',len:0},{t:37,b:74,k:'squat',len:2},{t:42,b:84,k:'weave',dir:'LR'},{t:46,b:92,k:'step',side:'R'},{t:50,b:100,k:'guard',count:4,interval:.24},{t:54,b:108,k:'step',side:'L'},{t:67,b:134,k:'squat',len:0},{t:71,b:142,k:'weave',dir:'RL'},{t:75,b:150,k:'step',side:'R'},{t:79,b:158,k:'guard',count:4,interval:.24}];
  const squatStrikes:PunchNote[]=[
    {k:'punch',t:37.75,b:75.5,hand:'L',col:0,row:'low',dir:'F'},
    {k:'punch',t:38.5,b:77,hand:'R',col:0,row:'low',dir:'L'},
  ];
  const squatNotes=[bodies[1],...squatStrikes];
  const squatSpeed=orbSpeedAtBpm(130);
  const squatLayout=()=>layoutPunches(squatNotes,fallbackEye(1.7),.68,orbScale());
  const bodyHit:HitEvent={...hit,noteKind:'squat',power:0,speed:0,streak:0};
  function demoResult(at:number){const stats=new RunStats();stats.score=48650;stats.maxCombo=125;stats.raw=12500;stats.counts.PERFECT=125;for(let i=0;i<118;i++)stats.swing(i*120/118,7.2);stats.body('squat',30,4.5,100,2);stats.body('weave',42,2,100);stats.body('step',46,1.2,100);for(let i=0;i<4;i++)stats.body('guard',50+i*.24,.6,100);const result=stats.result({songId:'demo',title:'ARENA SHOWCASE',duration:120,difficulty:{id:'normal'}} as Chart,{height:170,weight:65,offsetMs:0,maxSpeed:4.5,reach:.68},120);events.emit('phase',{value:'results',time:at});events.emit('results',{result,time:at});}
  function dispatch(t:number){
    if(last<0){lastDemoSpawn=-100;lastBodySpawn=-1;state.score=state.combo=state.energy=state.nextMultiplier=0;state.multiplier=1;events.emit('reset',{count:32});events.emit('phase',{value:'playing',time:0});events.emit('panel',{text:'',visible:false});}
    for(const h of hits)if(last<h.at&&t>=h.at){const prev=energyLevel(state.combo);state.combo=h.combo;state.energy=energyLevel(h.combo);state.multiplier=[1,1.5,2,3,4][state.energy];state.score+=h.combo*100;state.nextMultiplier=multiplierProgress(h.combo);hit.time=h.at;hit.score=state.score;hit.speed=CONTACT_MIN_SPEED+(DEFAULT_POWER_SPEED-CONTACT_MIN_SPEED)*h.power;hit.power=punchPower(hit.speed)/100;events.emit('hit',hit);if(prev!==state.energy)events.emit('energy',{level:state.energy,previous:prev,time:h.at});events.emit('state',state);events.emit('coach',{cue:h.combo>=100?'combo50':'perfects',time:h.at});}
    if(last<16&&t>=16){events.emit('comboBreak',{combo:125,time:16});events.emit('energy',{level:0,previous:4,time:16});state.combo=0;state.energy=0;state.multiplier=1;events.emit('state',state);}
    for(let i=0;i<4;i++){const at=18+i*.8;if(last<at&&t>=at){events.emit('phase',{value:'countdown',time:at});events.emit('countdown',{value:3-i,time:at});}}
    if(last<22&&t>=22)demoResult(22);
    if(last<29&&t>=29){events.emit('reset',{count:64});events.emit('phase',{value:'playing',time:29});events.emit('panel',{text:'',visible:false});state.combo=100;state.multiplier=4;state.energy=4;state.nextMultiplier=1;events.emit('energy',{level:4,previous:0,time:29});events.emit('state',state);}
    for(let i=0;i<bodies.length;i++){if(i===6){if(last<57&&t>=57)demoResult(57);if(last<64&&t>=64){events.emit('reset',{count:64});events.emit('phase',{value:'playing',time:64});events.emit('panel',{text:'',visible:false});state.combo=25;state.multiplier=2;state.energy=2;events.emit('energy',{level:2,previous:0,time:64});events.emit('state',state);}}const n=bodies[i];if(last<n.t-1.6&&t>=n.t-1.6)events.emit('bodyWarning',{kind:n.k,time:n.t-1.6});const count=n.k==='guard'?n.count:1;
      if(i===1&&last<bodyEnd(n)&&t>=squatStrikes[0].t){
        const points=squatLayout();
        for(const [j,note] of squatStrikes.entries()){
          if(last>=note.t||t<note.t)continue;
          const {x,y,z}=points[j+1]!;
          const [vx,vy,vz]=DIRECTIONS[note.dir].map(v=>v*DEFAULT_POWER_SPEED);
          state.combo++;state.score+=400;
          events.emit('hit',{...hit,index:bodies.length+j,x,y,z,vx,vy,vz,hand:note.hand,time:note.t,
            score:state.score,points:400,power:1,speed:DEFAULT_POWER_SPEED});
          events.emit('state',state);
        }
      }
      for(let j=0;j<count;j++){const at=n.k==='guard'?n.t+j*n.interval:bodyEnd(n);if(last<at&&t>=at){const miss=i>=5;state.score+=miss?0:400;bodyHit.index=i;bodyHit.noteKind=n.k;bodyHit.time=at;bodyHit.score=state.score;bodyHit.x=0;bodyHit.y=1.22;bodyHit.z=-.7;bodyHit.grade=miss?'MISS':'PERFECT';events.emit('hit',bodyHit);if(miss){if(state.combo)events.emit('comboBreak',{combo:state.combo,time:at});events.emit('energy',{level:0,previous:state.energy,time:at});state.combo=state.energy=state.nextMultiplier=0;state.multiplier=1;}else{state.combo++;if(n.k==='guard'&&j===count-1)events.emit('guardComplete',{index:i,time:at});}events.emit('state',state);}}
    }
    if(last<84&&t>=84)demoResult(84);
    last=t;
  }
  const notes:PunchNote[]=[['L','F','high'],['R','F','high'],['L','UR','mid'],['R','UL','mid'],['L','R','low'],['R','L','low'],['L','U','high'],['R','F','high'],['L','DR','low'],['R','DL','mid'],['L','F','mid'],['R','F','mid']].map((n,i)=>({t:i,b:i,k:'punch',hand:n[0],dir:n[1],row:n[2],col:0}) as PunchNote);
  function populate(){
    if(clock>=29){
      for(let i=0;i<bodies.length;i++){const n=bodies[i];if(clock>=n.t-FLIGHT_LEAD&&clock<=bodyEnd(n)+.3){objects().bodies.put(i,n,clock,n.k==='guard'?Math.max(0,Math.floor((clock-n.t)/n.interval)+1):0);if(i>lastBodySpawn){lastBodySpawn=i;objects().stage.spawn(clock,n);}}}
      if(clock>=squatStrikes[0].t-FLIGHT_LEAD&&clock<squatStrikes.at(-1)!.t){
        const points=squatLayout();
        for(const [i,note] of squatStrikes.entries()){
          const delta=note.t-clock;
          if(delta<=0||delta>FLIGHT_LEAD)continue;
          const {x,y,z,scale,squatEye}=points[i+1]!;
          objects().targets.put(bodies.length+i,note,x,y,flightZ(z,note.t,clock,squatSpeed),FLIGHT_LEAD-delta,
            0,0,1,false,scale,z,squatSpeed,squatEye);
        }
      }
      if(stress)for(let i=0;i<2;i++)objects().targets.put(i,notes[i],notes[i].col*.22,1.4,-5-i*4,1);
      return;
    }
    if(clock>=18)return;
    const cycle=Math.floor(clock/.26),remainder=clock-cycle*.26,approach=1.7;
    const scale=orbScale();
    for(let j=0;j<7;j++){
      const age=remainder+j*.26;if(age>approach)continue;
      const id=((cycle-j)%notes.length+notes.length)%notes.length,n=notes[id];
      const point=punchPoint(n,fallbackEye(1.7),.68,scale);
      objects().targets.put(id,n,point.x,point.y,flightZ(point.z,approach,age,3.35),age,0,0,point.z-SPAWN_Z,false,point.scale);
    }
    if(cycle!==lastDemoSpawn){lastDemoSpawn=cycle;objects().stage.spawn(clock,notes[cycle%notes.length]);}
  }
  const api={populate,stress(value=true){stress=value;},get time(){return clock;},update(time:number){if(start<0)start=time;if(frozen)return;clock=(time-start)%length;if(clock<last){last=-1;}dispatch(clock);},seek(time:number){stress=false;frozen=true;clock=time;last=-1;ui().update(time,.1);dispatch(time);ui().update(time,0.1);},resume(){frozen=false;start=-1;last=-1;},closeup(side:'score'|'power'){camera.position.set(side==='score'?-2.5:3,1.9,-1.8);camera.lookAt(side==='score'?-2.7:3,1.9,-5.5);},wide(){camera.position.set(0,1.6,0);camera.quaternion.identity();}};
  void ui().ready.then(()=>{if(!frozen)dispatch(0);});return api;
}
