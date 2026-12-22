import type { DuckDepth } from './playerHeight';
import { flightZ,type Approach } from './trajectory';
import type { BodyNote,BodyKind,Hand,PunchNote } from './types';
export const clamp01=(v:number)=>Math.max(0,Math.min(1,v));
export interface BodyPose {hx:number;hy:number;hz:number;lx:number;ly:number;lz:number;rx:number;ry:number;rz:number;leftTracked:boolean;rightTracked:boolean;leftSpeed:number;rightSpeed:number}
export function createBodyPose():BodyPose{return {hx:0,hy:1.6,hz:0,lx:-.11,ly:1.58,lz:-.22,rx:.11,ry:1.58,rz:-.22,leftTracked:false,rightTracked:false,leftSpeed:0,rightSpeed:0};}
type Level='easy'|'normal'|'hard';
const duckScale={shallow:.75,normal:1,deep:1.25};
export const squatLine=(eye:number,difficulty:Level,depth:DuckDepth='normal')=>eye-(difficulty==='easy'?.16:.22)*duckScale[depth];
export const weaveLine=(eye:number,difficulty:Level,depth:DuckDepth='normal')=>eye-(difficulty==='easy'?.09:.12)*duckScale[depth];
export const DUCK_BAR_RADIUS=.08,DUCK_BAR_OUTLINE=.007;
export const SQUAT_TUNNEL_SKIRT=.12;
export const squatPoseEye=(eye:number,difficulty:Level,depth:DuckDepth)=>squatLine(eye,difficulty,depth)-.105;
export const HEAD_RADIUS=.10,HEAD_MARGIN=.01,HEAD_CLEARANCE=HEAD_RADIUS+HEAD_MARGIN;
export const BLADE_HALF_DEPTH=.025,WEAVE_SLOPE=.42;
export const DUCK_BAR_HALF_WIDTH=1.22+DUCK_BAR_RADIUS+DUCK_BAR_OUTLINE;
export const STEP_WALL_WIDTH=1.24,STEP_WALL_HEIGHT=2.30;
export const GUARD_STRIKE_Z=-.22;
export const guardBeatTime=(note:Extract<BodyNote,{k:'guard'}>,index:number)=>note.t+index*note.interval;
export const squatSpanCount=(length:number,speed:number)=>Math.ceil(length/Math.min(.24,1.35/speed));
export const bodyZ=(noteTime:number,songTime:number,speed:number,arrivalZ=0,approach?:Approach)=>flightZ(arrivalZ,noteTime,songTime,speed,approach);
export type DodgeNote=Exclude<BodyNote,{k:'guard'}>;
export const dodgeSide=(note:BodyNote):Hand|undefined=>note.k==='step'?note.side:note.k==='weave'?(note.dir==='LR'?'R':'L'):undefined;
export const dodgeSign=(note:BodyNote)=>dodgeSide(note)==='L'?-1:1;
export const weaveEdgeY=(note:Extract<BodyNote,{k:'weave'}>,x:number)=>WEAVE_SLOPE*dodgeSign(note)*x;
export function bodyFlightY(note:BodyNote,eye:number,difficulty:Level,depth:DuckDepth){
  if(note.k==='step')return 0;
  if(note.k==='guard')return eye-.02;
  return note.k==='squat'?squatLine(eye,difficulty,depth)+HEAD_CLEARANCE
    :weaveLine(eye,difficulty,depth)+HEAD_CLEARANCE*Math.hypot(1,WEAVE_SLOPE);
}
export const bodyEnd=(n:BodyNote)=>n.t+(n.k==='squat'?n.len:n.k==='guard'?(n.count-1)*n.interval:n.k==='weave'?.25:0);
export const SQUAT_PUNCH_MIN_HOLD=2, SQUAT_PUNCH_ENTRY=.6, SQUAT_PUNCH_EXIT=.4;
export function inSquatPunchWindow(body:BodyNote|undefined,time:number){
  return body?.k==='squat'&&body.len>=SQUAT_PUNCH_MIN_HOLD&&
    time>=body.t+SQUAT_PUNCH_ENTRY-1e-9&&time<=bodyEnd(body)-SQUAT_PUNCH_EXIT+1e-9;
}
export function isSquatPunch(body:BodyNote|undefined,punch:PunchNote){
  return inSquatPunchWindow(body,punch.t)&&punch.row==='low'&&
    (punch.dir==='F'||punch.dir===(punch.hand==='L'?'R':'L'));
}
export const bodyUnits=(kind:BodyKind,len=0)=>kind==='squat'?2.5+len:kind==='weave'?2:kind==='step'?1.2:.6;
type HeadPose=Pick<BodyPose,'hx'|'hy'|'hz'>;
export function headClears(note:DodgeNote,x:number,y:number,eye:number,difficulty:Level,depth:DuckDepth){
  if(!Number.isFinite(x+y))return false;
  if(note.k==='step')return x*dodgeSign(note)>=HEAD_CLEARANCE-1e-9;
  if(note.k==='weave')return y<=weaveLine(eye,difficulty,depth)+weaveEdgeY(note,x)+1e-9;
  return y<=squatLine(eye,difficulty,depth)+1e-9;
}

/** Clip a tracked head segment to the passing blade or continuous squat tunnel.
 * Each open region is a half-plane, so checking both clipped endpoints covers the frame. */
export function sweepDodge(note:DodgeNote,aTime:number,bTime:number,a:HeadPose,b:HeadPose,speed:number,eye:number,difficulty:Level,depth:DuckDepth){
  const padding=HEAD_CLEARANCE+BLADE_HALF_DEPTH;
  const tail=(note.k==='squat'?note.len*speed:0)+padding;
  const z0=bodyZ(note.t,aTime,speed)-a.hz,z1=bodyZ(note.t,bTime,speed)-b.hz;
  const dz=z1-z0;
  if(!Number.isFinite(z0+z1)){
    const nominal0=bodyZ(note.t,aTime,speed),nominal1=bodyZ(note.t,bTime,speed);
    return {blocked:nominal1>=-padding&&nominal0<=tail,passed:nominal1>tail};
  }
  if(Math.max(z0,z1)<-padding||Math.min(z0,z1)>tail)return {blocked:false,passed:z1>tail};
  let first=0,last=1;
  if(Math.abs(dz)>1e-9){
    const enter=(-padding-z0)/dz,leave=(tail-z0)/dz;
    first=Math.max(0,Math.min(enter,leave));last=Math.min(1,Math.max(enter,leave));
  }
  const clear=(f:number)=>headClears(note,a.hx+(b.hx-a.hx)*f,a.hy+(b.hy-a.hy)*f,eye,difficulty,depth);
  return {blocked:!clear(first)||!clear(last),passed:z1>tail};
}
export function judgeGuard(p:BodyPose){
  if(!Number.isFinite(p.hx+p.hy+p.hz+p.lx+p.ly+p.lz+p.rx+p.ry+p.rz+p.leftSpeed+p.rightSpeed))return -1;
  const l=p.hz-p.lz,r=p.hz-p.rz;
  if(!p.leftTracked||!p.rightTracked||Math.abs(p.ly-p.hy)>.15+1e-9||Math.abs(p.ry-p.hy)>.15+1e-9||l<.10-1e-9||l>.35+1e-9||r<.10-1e-9||r>.35+1e-9||Math.hypot(p.lx-p.rx,p.ly-p.ry,p.lz-p.rz)>.30+1e-9)return -1;
  return 100*clamp01(1-Math.max(p.leftSpeed,p.rightSpeed)/1.2);
}
export function virtualBodyPose(n:BodyNote,time:number,eye:number,out:BodyPose,difficulty:Level='normal',depth:DuckDepth='normal'){
  out.hx=out.hz=0;out.hy=eye;
  if(n.k==='squat')out.hy=squatPoseEye(eye,difficulty,depth);
  if(n.k==='step')out.hx=n.side==='L'?-.45:.45;
  if(n.k==='weave'){const p=clamp01((time-(n.t-.35))/.60);out.hx=(n.dir==='LR'?1:-1)*(-.24+.48*p);out.hy=weaveLine(eye,difficulty,depth)-.105;}
  out.lx=out.hx-.11;out.rx=out.hx+.11;out.ly=out.ry=out.hy-.02;out.lz=out.rz=out.hz-.22;out.leftTracked=out.rightTracked=true;out.leftSpeed=out.rightSpeed=0;
}
