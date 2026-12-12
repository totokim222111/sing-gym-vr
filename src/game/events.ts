import type { HitImpact } from './hitImpact';
import type { Grade,Point3 } from './judge';
import type { GameMode,Hand,BodyKind,SlashNote } from './types';
import type { CoachCue } from './coachLines';
import type { LastResult } from './results';

export type FxLevel='high'|'mid'|'low';
export type GamePhase='select'|'height'|'reach'|'ready'|'countdown'|'playing'|'results';
export interface StateEvent {score:number;combo:number;multiplier:number;progress:number;nextMultiplier:number;energy:number;/** 지금까지의 추정 소모 kcal(기획서 7). 채우기 전에는 없을 수 있다. */calories?:number;/** 곡 끝까지 남은 초. 채우기 전에는 없을 수 있다. */remaining?:number}
export interface BladeContact {note:SlashNote;scale:number;point:Point3;normal:Point3;path:Point3}
export interface HitEvent {badCut?:'hand'|'direction';pendingSwing?:boolean;cutPoints?:number;index:number;noteKind:string;x:number;y:number;z:number;vx:number;vy:number;vz:number;hand:Hand;grade:Grade;points:number;score:number;power:number;speed:number;streak:number;time:number;cut?:BladeContact}
export interface GameEventMap {
  reset:{count:number;cutJudge?:import('./swingJudge').CutJudge}; state:StateEvent; hit:HitEvent; swingScore:HitEvent;
  deflect:{kind?:'clang';normal?:Point3;metal?:boolean;index:number;vx:number;vy:number;vz:number;hand:Hand;time:number;x:number;y:number;z:number;cut?:BladeContact};
  housing:{id:string}; hitImpact:{value:HitImpact};
  mode:{value:GameMode};
  miss:{index:number;noteKind:string;time:number}; comboBreak:{combo:number;time:number};
  energy:{level:number;previous:number;time:number}; countdown:{value:number;time:number;external?:boolean};
  coach:{cue:CoachCue;time:number}; phase:{value:GamePhase;time:number};
  panel:{text:string;visible:boolean}; results:{result:LastResult;time:number;menu?:boolean};
  frame:{time:number;beatPhase:number;headX:number;headY:number;headZ:number}; fx:{value:FxLevel};
  layout:{eye:number};
  bodyWarning:{kind:BodyKind;side?:Hand;time:number};guardComplete:{index:number;time:number};
}
/** Synchronous reusable payloads: listeners must consume, not retain, a payload. */
export class GameEvents {
  private listeners=new Map<keyof GameEventMap,Set<(value:never)=>void>>();
  on<K extends keyof GameEventMap>(type:K,listener:(value:GameEventMap[K])=>void){
    let set=this.listeners.get(type);if(!set){set=new Set();this.listeners.set(type,set);}set.add(listener as (value:never)=>void);
    return ()=>set!.delete(listener as (value:never)=>void);
  }
  emit<K extends keyof GameEventMap>(type:K,value:GameEventMap[K]){const set=this.listeners.get(type);if(set)for(const listener of set)listener(value as never);}
}
export const energyLevel=(combo:number)=>combo>=100?4:combo>=50?3:combo>=25?2:combo>=10?1:0;
const thresholds=[0,10,25,50,100];
export function multiplierProgress(combo:number){const level=energyLevel(combo);return level===4?1:(combo-thresholds[level])/(thresholds[level+1]-thresholds[level]);}
