import {writeFileSync} from 'node:fs';
import {fixtureCharts} from '../chartgen/testCharts';
import {afterAll,expect,it} from 'vitest';
import {Vector3} from 'three';
import {dodgeSign,guardBeatTime,weaveEdgeY,STEP_WALL_WIDTH} from './bodyJudge';
import {readChart} from './chart';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import {CLOSE_LANE_GAP,CLOSE_LANE_TIME} from './flightVisibility';
import {SHELL_RADIUS} from './punchLayout';
import type {Chart,Note} from './types';

const eye=1.63,reach=.68,head=new Vector3(0,eye,0),up=new Vector3(0,1,0);
const disk:[number,number][]=[];
for(let u=-14;u<=14;u++)for(let v=-14;v<=14;v++)if(u*u+v*v<=196)disk.push([u/14,v/14]);

function project(center:Vector3,radius:number){
  const axis=center.clone().sub(head),distance=axis.length();
  axis.divideScalar(distance);
  const sine=radius/distance,cosine=Math.sqrt(1-sine*sine);
  return {axis,distance,cosine,tangent:sine/cosine};
}
type Projection=ReturnType<typeof project>;
type Mark={index:number;time:number;note:Note};

function center(engine:GameEngine,mark:Mark,time:number){
  return new Vector3(engine.x(mark.index,time),engine.y(mark.index,time),engine.z(mark.index,time,mark.time-mark.note.t));
}

function bladeBlocks(ray:Vector3,blade:Vector3,note:Note){
  if(blade.z>=-.14)return false;
  const depth=blade.z/ray.z,x=ray.x*depth-blade.x,y=eye+ray.y*depth-blade.y;
  if(note.k==='step')return Math.min(Math.abs(x),Math.abs(-dodgeSign(note)*x-STEP_WALL_WIDTH))<.025&&y>.2&&y<2.1;
  if(note.k==='guard'){
    const a=Math.abs(x),ring=((a-.11)/.065)**2+(y/.085)**2;
    return (ring>.70&&ring<1.3)||(a<.49&&Math.abs(Math.abs(y)-a*.65)<.014);
  }
  return Math.abs(x)<1.22&&Math.abs(y-(note.k==='weave'?weaveEdgeY(note,x):0))<.025;
}

function visiblePad(target:Projection,blockers:Projection[],blades:{point:Vector3;note:Note}[]){
  const tangent=new Vector3().crossVectors(target.axis,up).normalize();
  const vertical=new Vector3().crossVectors(tangent,target.axis);
  const direction=new Vector3();
  let visible=0;
  for(const [u,v] of disk){
    direction.copy(target.axis).addScaledVector(tangent,u*target.tangent).addScaledVector(vertical,v*target.tangent).normalize();
    if(blockers.every(b=>b.distance>=target.distance||b.axis.dot(direction)<b.cosine)&&
      blades.every(b=>!bladeBlocks(direction,b.point,b.note)))visible++;
  }
  return visible/disk.length;
}

function seenBlade(blade:Vector3,note:Note,blockers:Projection[]){
  const marks=note.k==='step'
    ? [.40,.65,.9,1.15,1.4,1.65,1.9].map(y=>[0,y])
    : note.k==='guard'?[[-.29,.18],[-.11,0],[0,-.06],[.11,0],[.29,.18]]
    : [-1.05,-.70,-.35,0,.35,.70,1.05].map(x=>[x,note.k==='weave'?weaveEdgeY(note,x):0]);
  return marks.filter(([x,y])=>{
    const ray=new Vector3(blade.x+x,blade.y+y-eye,blade.z);
    const distance=ray.length();
    ray.divideScalar(distance);
    return blockers.every(b=>b.distance>=distance||b.axis.dot(ray)<b.cosine);
  }).length/marks.length;
}

function audit(engine:GameEngine){
  const marks:Mark[]=engine.chart.notes.flatMap((note,index)=>
    Array.from({length:note.k==='guard'?note.count:1},(_,beat)=>({
      index,note,time:note.k==='guard'?guardBeatTime(note,beat):note.t,
    }))).sort((a,b)=>a.time-b.time);
  let mean=0,minimum=1,ordinaryMinimum=1,padSamples=0,bladeMinimum=1,bladeSamples=0,shortLaneGap=Infinity,leadMinimum=1;
  let worst:Mark[]=[];
  for(let i=0;i<marks.length;i++){
    const first=marks[i];
    let adjacentPunches=0;
    for(let j=i+1;j<marks.length&&marks[j].time-first.time<=CLOSE_LANE_TIME&&adjacentPunches<3;j++){
      const next=marks[j];
      if(next.note.k==='punch')adjacentPunches++;
      if(first.note.k==='punch'&&next.note.k==='punch'&&first.note.hand===next.note.hand){
        shortLaneGap=Math.min(shortLaneGap,Math.hypot(engine.x(first.index)-engine.x(next.index),engine.y(first.index)-engine.y(next.index)));
      }
    }
    if(first.note.k==='punch'){
      const visibleAt=[-.30,-.24,-.18].map(offset=>{
        const at=first.time+offset;
        const targets=marks.slice(0,i).filter(mark=>mark.time>=at);
        const pads=targets.filter(mark=>mark.note.k==='punch')
          .map(mark=>project(center(engine,mark,at),SHELL_RADIUS*engine.scaleAt(mark.index)));
        const blades=targets.filter(mark=>mark.note.k!=='punch')
          .map(mark=>({note:mark.note,point:center(engine,mark,at)}));
        return visiblePad(project(center(engine,first,at),SHELL_RADIUS*engine.scaleAt(first.index)),pads,blades);
      });
      leadMinimum=Math.min(leadMinimum,Math.max(...visibleAt));
    }
    for(const offset of [-.30,0]){
      const at=first.time+offset,blockers:Projection[]=[],blades:{point:Vector3;note:Note}[]=[];
      for(let j=i;j<Math.min(i+3,marks.length)&&marks[j].time-at<=engine.approach;j++){
        const mark=marks[j],point=center(engine,mark,at);
        if(mark.note.k==='punch'){
          const pad=project(point,SHELL_RADIUS*engine.scaleAt(mark.index));
          if(j>i){
            const visible=visiblePad(pad,blockers,blades);
            mean+=visible;padSamples++;
            if(visible<minimum){minimum=visible;worst=marks.slice(i,j+1);}
            if(mark.time-first.time>=.30)ordinaryMinimum=Math.min(ordinaryMinimum,visible);
          }
          blockers.push(pad);
        }else{
          if(j>i&&blockers.length){
            bladeMinimum=Math.min(bladeMinimum,seenBlade(point,mark.note,blockers));
            bladeSamples++;
          }
          if(offset<0)blades.push({point,note:mark.note});
        }
      }
    }
  }
  return {mean:mean/padSamples,minimum,ordinaryMinimum,leadMinimum,padSamples,bladeMinimum,bladeSamples,shortLaneGap,worst};
}

const songs=fixtureCharts();
const rows:({id:string;difficulty:string;speed:number}&ReturnType<typeof audit>)[]=[];
it.each([1/6,1/8])('gives every orb in a six-second alternating stream a readable lead at %s s spacing',(gap)=>{
  const notes=Array.from({length:Math.round(6/gap)},(_,i)=>{
    const t=5+i*gap;
    return {k:'punch',t,b:t*2,hand:i%2?'R':'L',dir:'F',row:'mid',col:0};
  });
  const chart=readChart({format:2,duration:12,bpm:120,offset:0,difficulty:{id:'hard'},notes});
  for(const speed of [5,10,15]){
    const engine=new GameEngine(chart,{height:eye/.936*100,reach,weight:0,maxSpeed:4.5,offsetMs:0,
      orbSpeedMode:'manual',orbSpeed:speed},new GameEvents());
    expect(audit(engine).leadMinimum,`${speed} m/s`).toBeGreaterThanOrEqual(.25);
  }
});
for(const {id,charts} of songs)for(const difficulty of ['easy','normal','hard'] as const){
  it(`${id}/${difficulty}: keeps the next two punch and obstacle silhouettes readable at 5, 10 and 15 m/s`,()=>{
    const chart=readChart(charts[difficulty]);
    for(const speed of [5,10,15]){
      const engine=new GameEngine(chart,{height:eye/.936*100,reach,weight:0,maxSpeed:4.5,offsetMs:0,
        orbSpeedMode:'manual',orbSpeed:speed},new GameEvents());
      const stats=audit(engine);
      rows.push({id,difficulty,speed,...stats});
      const name=`${speed} m/s`;
      expect(stats.mean,name).toBeGreaterThanOrEqual(.90);
      expect(stats.ordinaryMinimum,name).toBeGreaterThanOrEqual(.25);
      expect(stats.leadMinimum,name).toBeGreaterThanOrEqual(.25);
      expect(stats.bladeMinimum,name).toBeGreaterThanOrEqual(2/7);
      expect(stats.shortLaneGap,name).toBeGreaterThanOrEqual(CLOSE_LANE_GAP-.001);
    }
  },20000);
}
afterAll(()=>{
  if(process.env.PLAY6_VISIBILITY_REPORT)writeFileSync(process.env.PLAY6_VISIBILITY_REPORT,JSON.stringify(rows,null,2)+'\n');
});
