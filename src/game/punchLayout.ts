import { shoulderHeight,type DuckDepth } from './playerHeight';
import { HEAD_CLEARANCE,SQUAT_TUNNEL_SKIRT,isSquatPunch,squatLine,squatPoseEye } from './bodyJudge';
import { DEFAULT_POWER_SPEED,readPowerSpeed } from './punchPower';
import type { Chart,Direction,PlayNote as Note,PunchNote,PunchRow,SquatNote } from './types';

export const ORB_SCALES = [1, 1.125, 1.25, 1.375, 1.5, 1.75, 2] as const;
export const DEFAULT_ORB_SCALE = 1.25;
export const formatOrbScale=(scale:number)=>Math.round(100*scale/DEFAULT_ORB_SCALE)+' %';
export const PAD_RADIUS = .16;
export const orbRadius = (scale = DEFAULT_ORB_SCALE) => PAD_RADIUS * scale;
export function readOrbScale(value: unknown, fallback: number = DEFAULT_ORB_SCALE) {
  const scale=typeof value==='string'&&value.trim()!==''?Number(value):value;
  if(typeof scale!=='number'||!Number.isFinite(scale)||scale<=0)return fallback;
  return ORB_SCALES.reduce((best,step)=>Math.abs(step-scale)<Math.abs(best-scale)?step:best);
}

export const ORB_HEIGHT_MIN_CM=-10,ORB_HEIGHT_MAX_CM=10,ORB_HEIGHT_STEP_CM=2;
export const ORB_PROFILE_VERSION=4;
export function readOrbHeightCm(value:unknown){
  if(typeof value!=='number'||!Number.isFinite(value))return 0;
  return Math.min(ORB_HEIGHT_MAX_CM,Math.max(ORB_HEIGHT_MIN_CM,Math.round(value/ORB_HEIGHT_STEP_CM)*ORB_HEIGHT_STEP_CM))||0;
}
export function migrateOrbProfile(stored:{orbScale?:unknown;profileVersion?:unknown;orbHeightCm?:unknown;powerSpeed?:unknown}){
  const previous=Number.isInteger(stored.profileVersion)?Number(stored.profileVersion):0;
  return {profileVersion:Math.max(previous,ORB_PROFILE_VERSION),
    orbScale:readOrbScale(stored.orbScale),orbHeightCm:readOrbHeightCm(stored.orbHeightCm),
    powerSpeed:previous<4?DEFAULT_POWER_SPEED:readPowerSpeed(stored.powerSpeed)};
}

/** Authored low, mid and high rows define the height bands independently of calibration. */
export function directionAtHeight(row: PunchRow, direction: Direction):Direction {
  if((row==='high'&&direction.startsWith('D'))||(row==='low'&&direction.startsWith('U')))return 'F';
  return direction;
}

export const MAX_PUNCH_X=.30,PAIR_WINDOW=.120,PAIR_CLEARANCE=.04;
// The plate shell plus ink extends farther than its .16 m collision sphere.
export const SHELL_RADIUS=.19;
export interface PunchPoint {x:number;y:number;z:number;scale:number;squatEye?:number}
// Uppercut orbs stay in the top band but never shrink to get there: the floor is low
// enough for the largest orb (scale 2, radius .32) to sit under the ceiling.
export const punchHeightFloor=(dir:Direction,eye:number)=>dir.startsWith('U')
  ?Math.min(shoulderHeight(eye)-.12,eye-.03-PAD_RADIUS*2):.55*eye;
/** A down strike's centre stays at least this far below shoulder height, but never under its 0.55 × eye floor. */
export const DOWN_CEILING=.33;
export const punchHeightCeiling=(dir:Direction,eye:number,radius:number)=>Math.min(eye-.03-radius,
  dir.startsWith('D')?Math.max(shoulderHeight(eye)-DOWN_CEILING,.55*eye):Infinity);

const placement = {
  straight: {x:[.09,.15], y:{low:-.02,mid:.01,high:.04}, depth:.80},
  hook: {x:[.12,.20], y:{low:-.04,mid:-.01,high:.02}, depth:.72},
  upper: {x:[.08,.14], y:{low:.02,mid:.035,high:.055}, depth:.72},
  // Down strikes sit low: the lit face is on top, so the fist comes down onto it from above.
  down: {x:[.10,.17], y:{low:-.46,mid:-.42,high:-.38}, depth:.72},
} as const;

// Historical showcase lane measurements used by capture scripts.
const previewPitch=(scale:number)=>.38*scale+.06;
export const laneX=(note:Pick<PunchNote,'hand'|'col'>,scale:number)=>(note.hand==='L'?-1:1)*(note.col===0?.5:1)*previewPitch(scale);
export const laneY=(row:PunchRow,height:number,scale:number)=>Math.max(.19*scale+.03,.936*height-(row==='high'?0:row==='mid'?.6:1.15)*previewPitch(scale));

export function punchPoint(note:PunchNote,eye:number,reach:number,scale:number,offsetCm=0):PunchPoint {
  const family=note.dir==='F'?'straight':note.dir.startsWith('U')?'upper':note.dir.startsWith('D')?'down':'hook';
  const {x,y,depth}=placement[family],offset=offsetCm/100,ceiling=eye-.03;
  const desired=shoulderHeight(eye)+offset+y[note.row];
  let actualScale=scale,center=desired;
  if(family==='upper'||family==='down'){
    const floor=punchHeightFloor(note.dir,eye);
    // Keep the chosen size. A high orb slides down to the ceiling like every other pad;
    // only a down strike on a very short player shrinks to keep its floor.
    if(family==='down')actualScale=Math.min(scale,(ceiling-floor)/PAD_RADIUS);
    center=Math.max(floor,desired);
  }
  center=Math.min(center,punchHeightCeiling(note.dir,eye,orbRadius(actualScale)));
  return {x:(note.hand==='L'?-1:1)*x[note.col===0?0:1],y:center,z:-depth*reach,scale:actualScale};
}

export function squatPunchIndices(notes:readonly Note[]){
  const indices=new Map<number,number>();
  let active:{note:SquatNote;index:number}[]=[];
  for(const [i,note] of notes.entries()){
    if(note.k==='squat'){
      active=active.filter(entry=>entry.note.t+entry.note.len>=note.t);
      active.unshift({note,index:i});
    }else if(note.k==='punch'){
      const owner=active.find(entry=>isSquatPunch(entry.note,note));
      if(owner)indices.set(i,owner.index);
    }
  }
  return indices;
}

export function layoutPunches(notes:readonly Note[],eye:number,reach:number,scale:number,offsetCm=0,
  difficulty:Chart['difficulty']['id']='normal',depth:DuckDepth='normal',squatEyes?:ReadonlyMap<number,{eye:number;depth:DuckDepth}>){
  const owners=squatPunchIndices(notes);
  const pointAt=(note:PunchNote,i:number,size:number)=>{
    const point=punchPoint(note,eye,reach,size,offsetCm);
    const owner=owners.get(i);
    if(owner===undefined)return point;
    const reference=squatEyes?.get(owner)??{eye,depth};
    const line=squatLine(reference.eye,difficulty,reference.depth);
    point.squatEye=squatPoseEye(reference.eye,difficulty,reference.depth);
    const chest=shoulderHeight(point.squatEye)-.06+offsetCm/100;
    const ceiling=line+HEAD_CLEARANCE-SQUAT_TUNNEL_SKIRT-SHELL_RADIUS*size-.025;
    point.y=Math.min(chest,ceiling);
    return point;
  };
  const points=notes.map((note,i)=>note.k==='punch'?pointAt(note,i,scale):undefined);
  for(let i=0;i<notes.length;i++){
    const a=points[i];if(!a)continue;
    for(let j=i+1;j<notes.length&&notes[j].t-notes[i].t<=PAIR_WINDOW+1e-9;j++){
      const b=points[j];if(!b||a.x*b.x>0)continue;
      // Lateral clearance also covers the instant both pads share the same depth.
      const needed=(a.scale+b.scale)*SHELL_RADIUS+PAIR_CLEARANCE;
      const gap=Math.abs(a.x-b.x);if(gap>=needed)continue;
      const left=a.x<0?a:b,right=a.x<0?b:a,wanted=Math.min(2*MAX_PUNCH_X,needed);
      const l=Math.min(MAX_PUNCH_X,Math.max(-left.x+(wanted-gap)/2,wanted-MAX_PUNCH_X));
      left.x=-l;right.x=Math.min(MAX_PUNCH_X,Math.max(right.x,wanted-l));
      if(needed>wanted){const factor=(wanted-PAIR_CLEARANCE)/(needed-PAIR_CLEARANCE);a.scale*=factor;b.scale*=factor;}
    }
  }
  // Paired notes can regain height up to the cap for their actual reduced radius.
  for(let i=0;i<notes.length;i++){
    const n=notes[i],point=points[i];
    if(n.k==='punch'&&point&&point.scale!==scale)point.y=pointAt(n,i,point.scale).y;
  }
  return points;
}
