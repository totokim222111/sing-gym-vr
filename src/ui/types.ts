import type * as T from 'three';
import type { GameEvents, FxLevel, StateEvent } from '../game/events';
import type { VoiceCaption } from '../coach/voice/director';
export interface UiMeta {id:string;title:string;description:string}
export interface UiContext {root:T.Group;events:GameEvents;fx:FxLevel;eye:number;mode?:import('../game/types').GameMode;legacyCoachArt?:boolean;coach?:import('../coach/rig/selection').RigCoachId}
export interface GameUI {
  setEyeViews?(views:readonly T.Camera[]|undefined):void;
  setPartnerVisible?(visible:boolean):void;setCoach?(id:import('../coach/rig/selection').RigCoachId):void|Promise<void>;showVoice?(caption:VoiceCaption,time:number):void;id:string;root:T.Group;ready:Promise<void>;update(time:number,beatPhase:number):void;dispose():void;displayedScore?:number}
export interface UiModule {meta:UiMeta;createUI(context:UiContext):GameUI}
/** Preserved lightweight HUD adapter. The app communicates only through events. */
export type HudState=StateEvent;
export interface SkinHud {ready:Promise<void>;place(eye:number):void;state(value:HudState):void;playing(value:boolean):void;panel(text:string,visible?:boolean):void;coach(caption:VoiceCaption,time:number):void;power(value:number,time:number):void;update(time:number):void;reset():void}
