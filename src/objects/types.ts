import type * as T from 'three';
import type { Hand,PunchNote,BodyNote,Note,HitSfx,Chart } from '../game/types';
import type {CutSfx} from './swords/cutSynthesis';
import type { Grade,Point3 } from '../game/judge';
import type { GameEvents } from '../game/events';
import type { DuckDepth } from '../game/playerHeight';
import type { ArtMode,GloveShape } from '../render/models';
export interface ObjectMeta {id:string;title:string;description:string}
export interface SkinContext {scene:T.Scene;stage:T.Group;renderer:T.WebGLRenderer;events:GameEvents;active?:()=>boolean;deferShaders?:boolean}
export interface SkinStage {showDeck?(visible:boolean):void;update(time:number,beatPhase:number):void;spawn(time:number,note?:Note):void}
export interface SkinTargets {
  slash?(note:import('../game/types').SlashNote,x:number,y:number,z:number,scale:number,index?:number,previous?:number):void;
  cutPractice?(at:Point3,contact:Point3,plane:Point3,path:Point3,scale:number,hand:Hand,time:number):void;
  recoil?(index:number,time:number,out:Point3):void;setHousing?(id:string):void;setScale(scale:number):void;setLabels?(visible:boolean):void;begin(time:number,beatPhase:number,headX:number,headY:number,headZ:number,anchorX?:number,anchorY?:number,anchorZ?:number):void;put(index:number,note:PunchNote,x:number,y:number,z:number,spawnAge:number,dx?:number,dy?:number,dz?:number,practice?:boolean,sizeScale?:number,arrivalZ?:number,speed?:number,aimEye?:number):void;end():void;hit(x:number,y:number,z:number,vx:number,vy:number,vz:number,hand:Hand,grade:Grade,time:number,streak?:number,labelOnly?:boolean,tint?:string):void;deflect(index:number,vx:number,vy:number,vz:number,time:number,x?:number,y?:number,z?:number,metal?:boolean,normal?:Point3):void;update(time:number,camera:T.Camera):void;reset(count:number):void}
export interface SkinGloves {setArt?(mode:ArtMode,shape?:GloveShape):void;readonly roots:readonly T.Group[];align(hand:number,forward:T.Vector3):void;hit(hand:Hand,time:number):void;sample(hand:Hand,x:number,y:number,z:number,speed:number,time:number,tracked:boolean):void;update(time:number,camera:T.Camera):void;reset():void}
export interface SkinBodies {/** The rush-in of the current run (dual sword), set before `begin`. */approach?:import('../game/trajectory').Approach;begin(time:number,beat:number,eye:number,difficulty:Chart['difficulty']['id'],speed:number,headZ:number,reach?:number,duckDepth?:DuckDepth,flightLead?:number):void;put(index:number,note:BodyNote,songTime:number,guardStep?:number,eye?:number,duckDepth?:DuckDepth,appearAt?:number,previewTime?:number):void;end():void}
export interface SkinAudio {readonly ctx:AudioContext;load(url:string,signal?:AbortSignal):Promise<void>;start(delay:number):void;time(offsetMs:number):number;pause():void;resume():void;stop():void;setMusicVolume(value:number):void;setHitVolume(value:number):void;setHitSfx(value:HitSfx):void;previewHit():void;hit(grade:Grade,power?:number,x?:number):void;body(kind:string,success:boolean):void;deflect(metal?:boolean):void;setCutSfx?(value:CutSfx):void;previewCut?():void;cut?(grade:Grade,power:number,x:number,hand:Hand,arc:boolean):void;clang?(x:number):void;dispose():void}
export interface HapticPattern {strength:number;duration:number;repeat?:number;gap?:number;punch?:boolean}
export interface GameObjects {blades?:{fit(hand:number,pose:import('./swords/grips').BladePose,length:number):void;segment(hand:number,length:number,base:T.Vector3,tip:T.Vector3):void;rotation(hand:number,out:T.Quaternion):void};id:string;root:T.Group;stage:SkinStage;targets:SkinTargets;bodies:SkinBodies;gloves:SkinGloves;lobbyMeshes:readonly T.Object3D[];setArt?(mode:ArtMode,shape?:GloveShape):void;createAudio():SkinAudio;haptics:Record<Grade|'deflect',HapticPattern>;additiveMeshes:readonly T.Object3D[];dispose():void}
export interface ObjectModule {meta:ObjectMeta;createObjects(context:SkinContext):GameObjects}
