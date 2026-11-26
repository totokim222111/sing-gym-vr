import type { MilestoneStage } from '../progress';
import type { Object3D, Quaternion, Vector3 } from 'three';
import type { DuckDepth } from '../game/playerHeight';
import type { HitImpact } from '../game/hitImpact';
import type { LastResult } from '../game/results';
import type { FxLevel } from '../game/events';
import type { ArtMode, GloveShape } from '../render/models';
import type { Difficulty, MenuChart, RecordsStore } from '../records';
import type { VoiceCaption, VoiceSettings } from '../coach/voice/director';
import type { FavoritesStore } from '../songs/favorites';
import type { AudioVolumes } from '../game/audioVolume';

export type MenuHand = 'left' | 'right';
export type MenuView = 'select' | 'settings' | 'results' | 'pause' | 'prompt' | 'unlock' | 'choices' | 'summary' | 'records' | 'milestones' | 'medal';
export type Selection = { songId: string; difficulty: Difficulty };

export interface SongEntry {
  id: string;
  title: string;
  artist?: string;
  source?: 'bundled' | 'local';
  bpm: number;
  duration: number;
  charts: Partial<Record<Difficulty, string>>;
  /** Optional paths relative to the song index URL. */
  audio?: string;
  analysis?: string;
  stats?: import('../songs/library').SongEntry['stats'];
}

export interface MenuSettings extends VoiceSettings, AudioVolumes {
  mood: 'night'|'day';
  housing: string;
  contactMargin: import('../game/judge').ContactMargin;
  environment: string;
  fx: FxLevel;
  art: ArtMode;
  gloveShape: GloveShape;
  hitSound: 'A' | 'B' | 'C';
  hitImpact: HitImpact;
  duckDepth: DuckDepth;
  objectScale: number;
  orbHeightCm: number;
  orbSpeedMode: import('../game/punchSpeed').OrbSpeedMode;
  orbSpeed: number;
  flightLead:number;
  coach:import('../coach/rig/selection').RigCoachId;
  gloveX: number;
  gloveY: number;
  gloveZ: number;
  rightGloveX: number;
  rightGloveY: number;
  rightGloveZ: number;
  glovePositionX: number;
  glovePositionY: number;
  glovePositionZ: number;
  rightGlovePositionX: number;
  rightGlovePositionY: number;
  rightGlovePositionZ: number;
  separateHands: boolean;
  gloveSize: number;
  offsetMs: number;
  weight: number;
}

export interface MenuInput {
  hand: MenuHand;
  rayOrigin: Vector3;
  rayDir: Vector3;
  trigger: boolean;
  pointerHeld?: boolean;
  stickY: number;
  stickX?: number;
  wheelY?: number;
  buttonB: boolean;
  gripPose?: { position: Vector3; quaternion: Quaternion };
  showBeam?: boolean;
}

export interface MenuHost {
  scene: Object3D;
  eyeHeight(): number;
  songs: readonly SongEntry[];
  loadChart(id: string, difficulty: Difficulty): MenuChart | Promise<MenuChart>;
  profile(difficulty: Difficulty): MenuSettings;
  lobbyChoices?(): import('../flow/songConditions').LobbyChoices;
  favorites?: FavoritesStore;
  lobbySelection?(selection: Selection | undefined): void;
  warmCoach?(root:Object3D,signal:AbortSignal):Promise<void>;
  changeLobbyChoice?(kind: keyof import('../flow/songConditions').LobbyChoices, id: string): void;
  inputs(): readonly MenuInput[];
  haptic(hand: MenuHand, intensity: number, ms: number): void;
  audioContext?: AudioContext;
  records?: RecordsStore;
  workout?:typeof import('../flow/workout').workout;
  unlocks?():readonly import('../progress').MilestoneStage[];
  recommend?(s:Selection):import('../progress').Recommendation|undefined;
  random?(s:Selection):{id:string}|undefined;
  songIndexURL?: string | URL;
  coachId?: string;
  cue?(situation:string):boolean;
  musicScale?():number;
  previewAvailable?(): boolean;
  previewPausedMusic?(): void;
  stopPausedMusicPreview?(immediate: boolean): void;
  /** Draw names above punch targets. Defaults to true. */
  showPunchLabels?: boolean;
}

export interface MenuEvents {
  exit: undefined;
  prompt:string;
  rankStamp:undefined;
  reward:undefined;
  postgame:'unlock'|'choices'|'summary';
  awardShown:MilestoneStage;
  start: Selection;
  retry: Selection;
  next: Selection;
  random: Selection;
  toSelect: Selection;
  resume: undefined;
  restart: undefined;
  settingsChanged: Partial<MenuSettings>;
  recalibrateGlove: undefined;
  resetGlove: undefined;
  align: undefined;
  practice: { hand?: MenuHand };
}

export interface PunchTarget {
  id: 'start' | 'practice' | 'retry' | 'next';
  scale?:number;
  label: string;
  color: string;
  position: Vector3;
  hand?: MenuHand;
}

export interface MenuController {
  readonly root: Object3D;
  readonly ready: Promise<void>;
  readonly view: MenuView | null;
  readonly selected: Readonly<Selection>;
  showSelect(initial?: Partial<Selection>): void;
  primeLobby(initial: Selection):void;
  revealLobby():void;
  backToSongs():boolean;
  showSettings(page?:import('./settings').SettingPage): void;
  showVoice(caption?:VoiceCaption):void;
  readonly isUnfolded:boolean;
  setCoach(id?: import('../coach/rig/selection').RigCoachId, random?: boolean, warm?:boolean): Promise<void>;
  showPrompt(prompt:import('../flow/prompt').FlowPrompt):void;
  fold(value:number):void;
  finishTally():void;
  prepareResults(result:LastResult,receipt:import('../records').RunReceipt,upload:(texture:import('three').Texture)=>Promise<void>,signal:AbortSignal):Promise<void>;
  showResults(result: LastResult, songId?: string, difficulty?: Difficulty,receipt?:import('../records').RunReceipt): void;
  showPause(page?:import('./settings').SettingPage): void;
  announceAlignment(): void;
  hide(): void;
  unlockAudio(): void;
  stopAudioPreview(immediate?: boolean): void;
  /** Upper bound for menu RGBA texture bytes, including all poses and mip levels. */
  textureBytes(): number;
  /** Positions are in host.scene coordinates. */
  punchTargets(): readonly PunchTarget[];
  punch(id: string, hand?: MenuHand): void;
  update(time: number, dt: number): void;
  on<K extends keyof MenuEvents>(event: K, handler: (value: MenuEvents[K]) => void): () => void;
  dispose(): void;
}
