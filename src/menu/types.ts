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
import type { PartnerSettings } from '../partner/settings';

export type MenuHand = 'left' | 'right';
export type MenuView = 'select' | 'settings' | 'results' | 'pause' | 'prompt' | 'unlock' | 'choices' | 'summary' | 'records' | 'milestones' | 'medal' | 'hiit';
export type Selection = { songId: string; difficulty: Difficulty };

export interface SongEntry {
  id: string;
  title: string;
  artist?: string;
  source?: 'bundled' | 'local';
  imported?: import('../songs/format').SongSource;
  bpm: number;
  duration: number;
  charts: Partial<Record<Difficulty, string>>;
  /** Optional paths relative to the song index URL. */
  audio?: string;
  analysis?: string;
  stats?: import('../songs/library').SongEntry['stats'];
}

export interface MenuSettings extends VoiceSettings, AudioVolumes, PartnerSettings {
  mode:import('../game/types').GameMode;
  bladeLength:number;cutSpeed:number;cutJudge:import('../game/swingJudge').CutJudge;swordSpread:number;
  bladeAngleX:number;bladeAngleY:number;bladeAngleZ:number;bladeOffsetX:number;bladeOffsetY:number;bladeOffsetZ:number;
  swordShell:import('../objects/swords/shells').ShellChoice;
  swordBlade:import('../objects/swords/blades').BladeStyle;
  swordBead:import('../objects/swords/shells').BeadStyle;
  lobbyMusicEnabled:boolean;
  cutSfx:import('../objects/swords/cutSynthesis').CutSfx;
  mood: 'night'|'day';
  housing: string;
  contactMargin: import('../game/judge').ContactMargin;
  environment: string;
  fx: FxLevel;
  art: ArtMode;
  gloveShape: GloveShape;
  hitSound: 'A' | 'B' | 'C';
  swordHitVolume: number;
  missCueEnabled: boolean;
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

/** The page of the mode with a partner. Its own module draws it, so a build without that mode carries nothing of it. */
export interface PartnerPage {
  readonly title:string;
  readonly size:{w:number;h:number;bounds:import('./graphics').Rect};
  /** False while there is nothing to start. */
  readonly startable:boolean;
  /** The player chose this mode; it is where the lobby begins. */
  readonly opened:boolean;
  draw(board:import('./boards').Board):void;
  choose(id:string):void;
  /** Called when the player comes to the page or leaves it for a song mode. */
  open(shown:boolean):void;
  /** Calls back when the page has to be drawn again. */
  changed?:()=>void;
}

export interface MenuHost {
  hiit?:PartnerPage;
  scene: Object3D;
  eyeHeight(): number;
  songs: readonly SongEntry[];
  loadChart(id: string, difficulty: Difficulty): import('../game/types').PlayChart | Promise<import('../game/types').PlayChart>;
  profile(difficulty: Difficulty): MenuSettings;
  selectMode?(mode:import('../game/types').GameMode):boolean|void;
  lobbyHitsBlocked?():boolean;
  lobbyFrameGap?():boolean;
  lobbyChoices?(mode?:import('../game/types').GameMode): import('../flow/songConditions').LobbyChoices;
  modeSongs?(mode:import('../game/types').GameMode):readonly SongEntry[];
  modeCaptions?(language:import('../coach/voice/script').VoiceLanguage):readonly string[];
  favorites?: FavoritesStore;
  lobbySelection?(selection: Selection | undefined): void;
  warmCoach?(root:Object3D,signal:AbortSignal):Promise<void>;
  warmMenuTexture?(texture:import('three').Texture):void;
  changeLobbyChoice?(kind: import('../flow/songConditions').LobbyChoiceKind, id: string): void;
  inputs(): readonly MenuInput[];
  haptic(hand: MenuHand, intensity: number, ms: number): void;
  audioContext?: AudioContext;
  records?: RecordsStore;
  workout?:typeof import('../flow/workout').workout;
  unlocks?():readonly import('../progress').MilestoneStage[];
  recommend?(s:Selection,allowed?:ReadonlySet<string>):import('../progress').Recommendation|undefined;
  /** Several songs to choose from after a workout, without the ones in `skip` while others are left. */
  recommendSet?(s:Selection,options:{allowed?:ReadonlySet<string>;skip?:ReadonlySet<string>}):readonly import('../progress').Recommendation[];
  random?(s:Selection,allowed?:ReadonlySet<string>):{id:string}|undefined;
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
  hiit: undefined;
  retry: Selection;
  next: Selection;
  random: Selection;
  toSelect: Selection;
  resume: undefined;
  restart: undefined;
  settingsChanged: Partial<MenuSettings>;
  recalibrateGlove: undefined;
  triggerAlign: undefined;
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
  /** Returns true only when a visible lobby or post-workout action consumed this key. */
  lobbyKey(code:string,repeat?:boolean):boolean;
  prepareModeVeil():import('three').Mesh;
  setModeChanging(changing:boolean):void;
  showMode():void;
  prepareModePanels(mode:import('../game/types').GameMode,upload:(texture:import('three').Texture)=>void,tick?:boolean):boolean;
  readonly root: Object3D;
  readonly ready: Promise<void>;
  readonly view: MenuView | null;
  readonly selected: Readonly<Selection>;
  showSelect(initial?: Partial<Selection>): void;
  showHiit(): void;
  primeLobby(initial: Selection,hiit?:boolean):void;
  revealLobby():void;
  backToSongs():boolean;
  showSettings(page?:import('./settings').SettingPage): void;
  showVoice(caption?:VoiceCaption):void;
  readonly isUnfolded:boolean;
  readonly partnerPreview:boolean;
  setHiitPortrait(url:string):Promise<void>;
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
