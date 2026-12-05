import { bodyFlightY,dodgeSign,guardBeatTime,GUARD_STRIKE_Z,STEP_WALL_HEIGHT,STEP_WALL_WIDTH,weaveEdgeY } from './bodyJudge';
import type { DuckDepth } from './playerHeight';
import { MAX_PUNCH_X,PAIR_WINDOW,SHELL_RADIUS,orbRadius,punchHeightCeiling,punchHeightFloor,type PunchPoint } from './punchLayout';
import { flightZ,FLIGHT_LEAD,noteFlightLead } from './trajectory';
import type { BodyNote,Chart,PlayNote as Note } from './types';

export const CLOSE_LANE_TIME = .85;
export const CLOSE_LANE_GAP = .08;
const viewOffsets = [-.30,-.13,0];
const disc: [number,number,number][] = [];
for(let i=0;i<31;i++){
  const radiusSq=(i+.5)/31,angle=i*Math.PI*(3-Math.sqrt(5)),r=Math.sqrt(radiusSq);
  disc.push([r*Math.cos(angle),r*Math.sin(angle),radiusSq]);
}

function punchView(point:PunchPoint,t:number,at:number,eye:number,speed:number){
  const x=point.x,y=point.y-eye,z=-flightZ(point.z,t,at,speed);
  const xy=Math.hypot(x,z),distance=Math.hypot(xy,y);
  const sine=Math.min(.999,SHELL_RADIUS*point.scale/distance);
  return {x:x/distance,y:y/distance,z:z/distance,cosSq:1-sine*sine,spread:sine/Math.sqrt(1-sine*sine),
    rightX:z/xy,rightZ:-x/xy,flat:xy/distance,distance};
}

type View=ReturnType<typeof punchView>;
function coveredRays(front:View,back:View){
  if(front.distance>=back.distance)return 0;
  const spread=back.spread,spreadSq=spread*spread;
  const center=front.x*back.x+front.y*back.y+front.z*back.z;
  const right=front.x*back.rightX+front.z*back.rightZ;
  const up=front.y*back.flat-back.y*(front.z*back.rightX-front.x*back.rightZ);
  let covered=0;
  for(let i=0;i<disc.length;i++){
    const [x,y,radiusSq]=disc[i],dot=center+spread*(x*right+y*up);
    if(dot>0&&dot*dot>=front.cosSq*(1+radiusSq*spreadSq))covered|=1<<i;
  }
  return covered;
}

function fractionCovered(mask:number){
  let count=0;
  while(mask){mask&=mask-1;count++;}
  return count/disc.length;
}

function bladeMask(note:BodyNote,at:number,beat:number,eye:number,speed:number,level:Chart['difficulty']['id'],depth:DuckDepth){
  const arrival=note.k==='guard'?GUARD_STRIKE_Z:0;
  const z=-flightZ(arrival,beat,at,speed);
  const y=bodyFlightY(note,eye,level,depth)-eye;
  // The feathered faces are transparent. Check the cutting edge and guard strokes.
  return (u:number,v:number)=>{
    if(z<=.14)return false;
    const px=u*z,py=v*z-y,ax=Math.abs(px);
    if(note.k==='step'){
      const wallX=-dodgeSign(note)*px;
      return py>=0&&py<=STEP_WALL_HEIGHT&&(Math.abs(px)<.024||Math.abs(wallX-STEP_WALL_WIDTH)<.024);
    }
    if(note.k==='guard'){
      const rings=((ax-.11)/.065)**2+(py/.085)**2;
      return (rings>.72&&rings<1.3)||(ax<.49&&Math.abs(Math.abs(py)-ax*.65)<.013);
    }
    return ax<1.22&&Math.abs(py-(note.k==='weave'?weaveEdgeY(note,px):0))<.025;
  };
}

function bladeCoveredRays(target:View,blocks:Mask['blocks']){
  let covered=0;
  for(let i=0;i<disc.length;i++){
    const [u,v]=disc[i];
    const x=target.x+target.spread*(u*target.rightX+v*target.y*target.rightZ);
    const y=target.y+target.spread*v*target.flat;
    const z=target.z+target.spread*(u*target.rightZ-v*target.y*target.rightX);
    if(z>0&&blocks(x/z,y/z))covered|=1<<i;
  }
  return covered;
}

function bladeRays(note:BodyNote,time:number,at:number,eye:number,speed:number,level:Chart['difficulty']['id'],depth:DuckDepth){
  const z=-flightZ(note.k==='guard'?GUARD_STRIKE_Z:0,time,at,speed);
  const y=bodyFlightY(note,eye,level,depth)-eye;
  const edges=note.k==='step'?[.40,.65,.9,1.15,1.4,1.65,1.9].map(y=>[0,y])
    :note.k==='guard'?[[-.29,.18],[-.11,0],[0,-.06],[.11,0],[.29,.18]]
    :[-1.05,-.70,-.35,0,.35,.70,1.05].map(x=>[x,note.k==='weave'?weaveEdgeY(note,x):0]);
  return edges.map(([dx,dy])=>{
    const length=Math.hypot(dx,y+dy,z);
    return {x:dx/length,y:(y+dy)/length,z:z/length,distance:length};
  });
}
type BladeView={at:number;rays:ReturnType<typeof bladeRays>};

type Link={index:number;at:number;before:boolean};
type Mask={at:number;blocks:(x:number,y:number)=>boolean};
type Trio={at:number;front:number[];last:number;blocks?:Mask['blocks']};
type Lane={index:number;options:PunchPoint[];links:Link[];nearby:number[];masks:Mask[];blades:BladeView[];trios:Trio[]};

function adjacentPunches(notes:readonly Note[],points:(PunchPoint|undefined)[],appearances:readonly number[],i:number,step:number){
  const result:number[]=[];
  for(let j=i+step;j>=0&&j<notes.length;j+=step){
    if(step<0?notes[j].t<=appearances[i]:notes[i].t<=appearances[j])break;
    if(points[j])result.push(j);
    if(result.length===3)break;
  }
  return result;
}

/** Plan from both sides of a short sequence so a clear pad leaves its followers readable. */
export function separateFlightLanes(notes:readonly Note[],points:(PunchPoint|undefined)[],eye:number,speed:number,
  level:Chart['difficulty']['id'],depth:DuckDepth,start=0,lead=FLIGHT_LEAD){
  const lanes:Lane[]=[];
  let longestLead=lead;
  const appearances=notes.map((note,index)=>{
    const flightLead=noteFlightLead(notes,index,lead);
    longestLead=Math.max(longestLead,flightLead);
    return note.t-flightLead;
  });
  const beats=notes.flatMap((note,index)=>Array.from({length:note.k==='guard'?note.count:1},
    (_,j)=>{
      const time=note.k==='guard'?guardBeatTime(note,j):note.t;
      return {note,index,time,appearAt:j===0?appearances[index]:time-lead};
    })).sort((a,b)=>a.time-b.time);
  const bodyBeats=beats.filter((beat):beat is typeof beat & {note:BodyNote}=>beat.note.k!=='punch');
  const trios:Trio[][]=notes.map(()=>[]);
  for(let i=0;i+2<beats.length;i++){
    const [first,second,last]=[beats[i],beats[i+1],beats[i+2]];
    if(last.note.k!=='punch')continue;
    const front=[first,second].filter(beat=>beat.note.k==='punch').map(beat=>beat.index);
    if(!front.length)continue;
    for(const offset of [-.30,0]){
      const at=first.time+offset;
      if(at<Math.max(first.appearAt,second.appearAt,last.appearAt))continue;
      const obstacle=[first,second].find(beat=>beat.note.k!=='punch');
      const blocks=obstacle&&obstacle.note.k!=='punch'&&obstacle.note.k!=='slash'&&offset<0
        ?bladeMask(obstacle.note,at,obstacle.time,eye,speed,level,depth):undefined;
      const trio:Trio={at,front,last:last.index,blocks};
      for(const index of [...front,last.index])trios[index].push(trio);
    }
  }
  let bodyStart=0;
  for(let i=start;i<notes.length;i++){
    const note=notes[i],authored=points[i];
    if(note.k!=='punch'||!authored)continue;
    const neighbors=[...adjacentPunches(notes,points,appearances,i,-1),...adjacentPunches(notes,points,appearances,i,1)];
    const nearby=neighbors.filter(j=>Math.abs(note.t-notes[j].t)<=CLOSE_LANE_TIME&&note.hand===(notes[j] as typeof note).hand);
    const links:Link[]=[];
    for(const j of neighbors){
      const other=notes[j],first=Math.min(note.t,other.t);
      if(Math.abs(note.t-other.t)<=PAIR_WINDOW)continue;
      for(const offset of viewOffsets){
        const at=first+offset;
        if(at>=Math.max(appearances[i],appearances[j]))links.push({index:j,at,before:i<j});
      }
    }
    const masks:Mask[]=[],blades:BladeView[]=[];
    // Extended opening blades arrive by longestLead. Other blades use the normal look-ahead.
    const lastBodyBeat=Math.max(note.t+lead,longestLead);
    while(bodyStart<bodyBeats.length&&bodyBeats[bodyStart].time<appearances[i])bodyStart++;
    for(let j=bodyStart;j<bodyBeats.length&&bodyBeats[j].time<=lastBodyBeat;j++){
      const {note:body,time:beat,appearAt}=bodyBeats[j];
      if(beat<note.t){
        for(const offset of [-.55,-.30]){
          const at=beat+offset;
          if(at>=Math.max(appearances[i],appearAt))masks.push({at,blocks:bladeMask(body,at,beat,eye,speed,level,depth)});
        }
      }else{
        for(const offset of viewOffsets){
          const at=note.t+offset;
          if(at>=Math.max(appearances[i],appearAt))blades.push({at,rays:bladeRays(body,beat,at,eye,speed,level,depth)});
        }
      }
    }
    if(!links.length&&!nearby.length&&!masks.length&&!blades.length)continue;
    const closePair=neighbors.some(j=>Math.abs(note.t-notes[j].t)<=PAIR_WINDOW+1e-9);
    const widths=closePair?[Math.abs(authored.x),MAX_PUNCH_X]:[Math.abs(authored.x),.06,.14,.22,MAX_PUNCH_X];
    const floor=punchHeightFloor(note.dir,eye);
    const cap=punchHeightCeiling(note.dir,eye,orbRadius(authored.scale));
    const offsets=authored.squatEye===undefined?[-.04,-.08,-.13,-.18,-.24,.03,.075,.12]:[-.04,-.08];
    const heights=new Set([authored.y,...offsets.map(shift=>
      Math.min(cap,Math.max(authored.squatEye===undefined?Math.min(floor,authored.y):authored.y-.08,authored.y+shift)))]);
    const options: PunchPoint[]=[];
    for(const x of new Set(widths)){
      for(const y of heights){
        options.push({...authored,x:Math.sign(authored.x)*x,y});
      }
    }
    lanes.push({index:i,options,links,nearby,masks,blades,trios:trios[i]});
  }

  for(let pass=0;pass<4;pass++){
    for(let row=0;row<lanes.length;row++){
      const {index,options,links,nearby,masks,blades,trios}=lanes[pass%2?lanes.length-row-1:row];
      const note=notes[index],authored=options[0];
      let best=points[index]!,bestCost=Infinity;
      for(const candidate of options){
        let cost=Math.abs(candidate.x-authored.x)*.31+Math.abs(candidate.y-authored.y)*.60;
        for(const j of nearby){
          const p=points[j]!;
          const gap=Math.hypot(candidate.x-p.x,candidate.y-p.y);
          cost+=Math.max(0,CLOSE_LANE_GAP-gap)*1200;
        }
        for(const {index:j,at,before} of links){
          const a=punchView(candidate,note.t,at,eye,speed),b=punchView(points[j]!,notes[j].t,at,eye,speed);
          const hidden=fractionCovered(before?coveredRays(a,b):coveredRays(b,a));
          cost+=2.5*hidden**3+.1*hidden;
        }
        let worstOverlap=0;
        for(const {at,front,last,blocks} of trios){
          const back=punchView(last===index?candidate:points[last]!,notes[last].t,at,eye,speed);
          let covered=blocks?bladeCoveredRays(back,blocks):0;
          for(const j of front){
            covered|=coveredRays(punchView(j===index?candidate:points[j]!,notes[j].t,at,eye,speed),back);
          }
          const hidden=fractionCovered(covered);
          cost+=4*hidden**4;
          worstOverlap=Math.max(worstOverlap,hidden);
        }
        // A single buried follower is hard to read even when neighbouring targets are clear.
        cost+=100*Math.max(0,worstOverlap-.63)**2;
        for(const {at,blocks} of masks){
          const p=punchView(candidate,note.t,at,eye,speed);
          const hidden=fractionCovered(bladeCoveredRays(p,blocks));
          cost+=hidden**2+50*Math.max(0,hidden-.60)**2;
        }
        for(const {at,rays} of blades){
          const p=punchView(candidate,note.t,at,eye,speed);
          const hidden=rays.filter(ray=>ray.distance>p.distance&&p.x*ray.x+p.y*ray.y+p.z*ray.z>=Math.sqrt(p.cosSq)).length/rays.length;
          cost+=1.25*hidden**3;
        }
        if(cost<bestCost){best=candidate;bestCost=cost;}
      }
      points[index]=best;
    }
  }
}
