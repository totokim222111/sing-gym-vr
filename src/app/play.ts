import { readFlightLead } from '../game/trajectory';
import { bladeSettingKeys,defaultSettings,defaultSwordHitVolume,gloveAngleKeys,gloveCalibrationRows,glovePositionKeys,gloveSettingKeys,readSettingsVolumes,resetBladeSettings } from '../menu/settings';
import { heightPrompt, handsPrompt, loadErrorPrompt } from '../flow/prompt';
import type { CoachVoice, VoiceCaption } from '../coach/voice/director';
import type { VoiceFiles } from '../coach/voice/audio';
import { readVoiceSettings, voiceDefaults, voiceDuckGain } from '../coach/voice/settings';
import { defaultAudioVolumes, readVolumeSetting, type AudioVolumes } from '../game/audioVolume';
import { initialMissCue,MISS_DOUBLE_SECONDS,stepMissCue } from '../game/missCue';
import { countSituations, DirectionStreak, directionClang, greeting, greetingTime, modeSwitchCue, warningClearance, WorkoutVoiceCues } from '../coach/voice/situations';
import { finishSituation } from '../menu/lines';
import { readEnvironmentMood as readMood } from '../render/mood';
import * as T from 'three';
import { loadUI,uis,uiId } from '../ui/registry';
import type { GameUI } from '../ui/types';
import { buildObjects,loadObjects,objectSets,objectsId } from '../objects/registry';
import { housingOptions,housingChoice,housingId } from '../objects/orbs/housingRegistry';
import {preloadModels,preloadGlove,readGloveShape,readArtMode,type ArtMode} from '../render/models';
import { readHitImpact } from '../game/hitImpact';
import { GameEvents } from '../game/events';
import type { FxLevel,GamePhase } from '../game/events';
import { createUiDemo } from './uiDemo';
import { LayerMetrics } from './layerMetrics';
import { XrPacing,xrReport } from './xrPacing';
import { DesktopBodyInput,GuardHistory } from './bodyInput';
import { createBodyPose,bodyEnd,virtualBodyPose } from '../game/bodyJudge';
import { LayerRenderer } from './renderLayers';
import { environments, environmentId } from '../environments/catalog';
import type { GameEnvironment } from '../environments/types';
import { HandHaptics,punchPulse } from './handHaptics';
import type { HapticPattern } from '../objects/types';
import { PunchPowerDisplay } from '../objects/punchPowerDisplay';
import type { GameEngine } from '../game/engine';
import { readSongChart } from '../game/chart';
import { aimedStrikeDirection, coreFaceDepth, FistHistory, grade, openingAxis, readContactMargin, timedPunchScore, windowStart, withinOpening, sweepContact } from '../game/judge';
import { EYE_ALIGNMENT_SECONDS,EyeSamples,PRE_COUNTDOWN_SECONDS,fallbackEye,readDuckDepth,standingEye } from '../game/playerHeight';
import { DEFAULT_ORB_SCALE, ORB_PROFILE_VERSION, ORB_SCALES, formatOrbScale, migrateOrbProfile, orbRadius, readOrbHeightCm, readOrbScale } from '../game/punchLayout';
import { DEFAULT_FORWARD,gloveDefaults,gloveScale,gloveTuning,fistRadius,migrateGloveCalibration,mirrorGlovePosition,readGloveAngles,readGlovePosition,readGloveSize,solveGloveCalibration } from '../game/gloveCalibration';
import { GlovePose } from '../game/glovePose';
import { ORB_SPEED_MAX,ORB_SPEED_MIN,ORB_SPEED_STEP,orbSpeedAtBpm,readOrbSpeed,readOrbSpeedMode,resolveOrbSpeed } from '../game/punchSpeed';
import { TrackedHand } from '../game/trackedHand';
import { POWER_SPEED_MIN,POWER_SPEED_MAX,POWER_SPEED_STEP,punchPower,readPowerSpeed } from '../game/punchPower';
import { GloveGuide,TriggerAlignGuide,controllerOutline,type AlignmentNotice } from '../ui/gloveGuide';
import { MenuInputs } from './menuInput';
import { createMenu } from '../menu';
import { LobbyHitGuard } from '../menu/lobbyHitGuard';
import type { Difficulty,MenuController,MenuHand,MenuSettings,MenuView,PunchTarget,Selection } from '../menu';
import { createRecordsStore } from '../records';
import type { Grade } from '../game/judge';
import type { LastResult } from '../game/results';
import type { PlayChart as Chart, Profile, Hand, HitSfx, PunchNote,SlashNote } from '../game/types';
import {bladePose,modes,readMode,SWORD_FEEDBACK_SPEED,SWORD_PROFILE_VERSION,swordSettings,type BladePose} from '../game/modes';
import {slashRadius} from '../game/swordLayout';
import {bladeFrame,solveBladeCalibration} from '../objects/swords/grips';
import {BLADE_RADIUS,readBladeStyle} from '../objects/swords/blades';
import {setSwordBlade,swordBladeMeshes,setMenuBlades} from '../objects/swords';
import {PreviewStroke} from '../game/swordPreview';
import {entryRadius,goodRadius} from '../game/swingJudge';
import {TrackedBlade,sweepBlade} from '../game/bladeSweep';
import {readCutSfx} from '../objects/swords/cutSynthesis';
import {readBeadStyle,readShellChoice,readShellStyle} from '../objects/swords/shells';
import {isHandNote,type GameMode} from '../game/types';
import { modeLibrary,modeListing,loadLibrary, type SongEntry } from '../songs/library';
import { createFavorites } from '../songs/favorites';
import { FlowMachine,type FlowState } from '../flow/machine';
import { FlightLoader } from '../flow/flightLoader';
import { TrainingPartner } from '../partner';
import {drawPartner,partnerDefaults,readPartnerSettings,type PartnerPerson,type PartnerSettings} from '../partner/settings';
import { warmScene } from '../flow/warm';
import { preparationFrame,prepareInFrames } from '../flow/modePreparation';
import { warmModeMeshes } from '../render/modeWarm';
import { readMoodChoice, resolveSongConditions, type LobbyChoices,type LobbyChoiceKind, type SongChoices, type SongConditions } from '../flow/songConditions';
import { availableCoaches } from '../flow/coachSelection';
import { selectedCoach } from '../coach/rig/selection';
import { LobbyPrefetch } from '../flow/lobbyPrefetch';
import { timingMark,timingSpan } from '../flow/timingTrace';
import { FlowStage } from '../flow/stage';
import { Director } from '../flow/director';
import { brightStage, countInUnit, timing } from '../flow/tuning';
import { FlowMusic } from '../flow/music';
import { TransitionSound } from '../flow/sound';
import { workout } from '../flow/workout';
import { prepareArtwork } from '../flow/achievements';
import { randomNext,recommendNext,recommendSet,WIND_DOWN_SECONDS,workoutDay,type MilestoneStage } from '../progress';
import { enableLanding,refreshLanding,entryProgress,syncLandingMode,type Entry } from '../flow/landing';
import { labels } from '../menu/boards';
import { nearestLevel } from '../menu/levelChoice';
import { orbSpeedLabel } from '../menu/settings';
import { estimateKcal,runFromResult } from '../records';

const cinematic=document.body.classList.contains('game-page');
const flow=new FlowMachine();
const flowStage=new FlowStage(cinematic);
let accents:TransitionSound|undefined;
const director=new Director(flow,flowStage,()=>accents);
let recentUnlocks:MilestoneStage[]=[];
const loadMetrics:{song:string;cached:boolean;ms:number;stages?:Record<string,number>}[]=[];
const frameMetrics:Partial<Record<FlowState,{worstMs:number;visibleMs:number;blackMs:number;cpuMs:number;frames:number;extraDraws:number;worstCard?:string;worstSong?:string}>>={};
const frameBuckets=new Map<FlowState,Uint32Array>();
function flowMetrics(){
  const frames=Object.fromEntries(Object.entries(frameMetrics).map(([state,stats])=>{
    const bins=frameBuckets.get(state as FlowState);
    const samples=bins?.reduce((a,b)=>a+b,0)??0;
    let sum=0,p95=0;
    if(bins)for(let i=0;i<bins.length;i++){sum+=bins[i];if(sum>=samples*.95){p95=i;break;}}
    return [state,{...stats,p95Ms:p95}];
  }));
  return {loads:loadMetrics,frames,xr:pacing.snapshot()};
}
let preferredEnvironment:string;
let lobbyBackdrop=false,pendingConditions:SongConditions|undefined;
const lastConditions:Partial<Record<GameMode,SongConditions>>={};
let lobbySelected:Selection|undefined;
const lobbyPrefetch=new LobbyPrefetch();
let countUnit=1,countSteps=4,goUntil=0;
let resultAge=0,tailFading=false,consumePress=false,punchAfter=0;
const flights=new FlightLoader();
const sessionSeen=(key:string)=>{try{return localStorage.getItem('vrgym.flow.'+key)==='1';}catch{return false;}};
const remember=(key:string)=>{try{localStorage.setItem('vrgym.flow.'+key,'1');}catch{/* private window */}};


const params=new URLSearchParams(location.search);
const visualQA=import.meta.env.DEV&&cinematic&&params.get('qa')==='1'
  ? (await import('./visualQA')).startVisualQA() : undefined;
const measureLobby=params.has('lobby2Trace'),measureVoice=params.has('voice3Trace');
const emulatedXR=import.meta.env.DEV&&params.get('emulate')==='quest';
if(measureLobby)performance.setResourceTimingBufferSize(1500);
if(emulatedXR){
  const {XRDevice,metaQuest2}=await import('iwer');const device=new XRDevice(metaQuest2);
  // The game clears the shared eye buffer before each draw. Skip IWER's extra synchronous GL state reads.
  device.frameClearEnabled=false;
  device.installRuntime({forceInstall:true});
  if(params.get('devui')!=='0'){const {DevUI}=await import('@iwer/devui');device.installDevUI(DevUI);}device.position.set(0,1.6,0);Object.assign(window,{quest:device});
}
const $=<E extends HTMLElement>(id:string)=>document.getElementById(id) as E;
const input=(id:string)=>$<HTMLInputElement>(id);
const status=$('status'),stage=$('stage'),controls=$('controls'),auto=input('auto'),vr=$<HTMLButtonElement>('vr'),desktop=$<HTMLButtonElement>('desktop');
const testDuration=import.meta.env.DEV?Math.max(0,Math.min(131,Number(params.get('testDuration'))||0)):0;
const legacyDirect=import.meta.env.DEV&&params.get('direct')==='1';
const queryAutoplay=(!cinematic||import.meta.env.DEV)&&params.has('autoplay')&&params.get('autoplay')!=='0';
auto.checked=queryAutoplay;
const profile:Profile & AudioVolumes & PartnerSettings & Pick<MenuSettings,'missCueEnabled'|'swordHitVolume'|'lobbyMusicEnabled'>={...partnerDefaults,profileVersion:ORB_PROFILE_VERSION,orbHeightCm:0,duckDepth:'normal',height:0,weight:0,offsetMs:0,maxSpeed:4.5,reach:0,orbSpeedMode:'auto',orbSpeed:defaultSettings.orbSpeed,powerSpeed:defaultSettings.powerSpeed,orbScale:DEFAULT_ORB_SCALE,hitSfx:'A',hitImpact:'normal',contactMargin:defaultSettings.contactMargin,...migrateGloveCalibration({}),gloveSize:100,gloveShape:'mechanical',missCueEnabled:defaultSettings.missCueEnabled,lobbyMusicEnabled:defaultSettings.lobbyMusicEnabled,...defaultAudioVolumes,swordHitVolume:defaultSwordHitVolume};
let coach=defaultSettings.coach, voiceSettings={...voiceDefaults};
const hitSounds=['A','B','C'] as const;
const gloveKeys=['gloveLeft','gloveRight'] as const;
let savedChoices:SongChoices={venue:cinematic?'lake':'classic',mood:defaultSettings.mood,coach,housing:'core'};
let savedEnvironment='lake',savedUI='screen',savedObjects='orbs',savedFx:FxLevel='high',savedArt:ArtMode='new';
try{const stored=localStorage.getItem('vrgym.profile'),p=JSON.parse(stored||'{}');savedEnvironment=environmentId(p.environment??(cinematic?'lake':'classic'));savedUI=uiId(p.ui);savedObjects=objectsId(p.objects);savedArt=readArtMode(p.art);savedFx=['high','mid','low'].includes(p.fx)?p.fx:'high';for(const key of ['height','weight','offsetMs','maxSpeed','reach'] as const)if(Number.isFinite(p[key]))profile[key]=p[key];Object.assign(profile,migrateOrbProfile(p),swordSettings(p),{mode:readMode(p.mode)});profile.duckDepth=readDuckDepth(p.duckDepth);profile.hitSfx=hitSounds.includes(p.hitSfx)?p.hitSfx:'A';profile.hitImpact=readHitImpact(p.hitImpact);profile.contactMargin=readContactMargin(p.contactMargin);
  savedChoices={housing:housingChoice(p.housing),venue:p.venue==='random'?'random':environmentId(p.venue??savedEnvironment),
    mood:readMoodChoice(p.mood),coach:p.coach==='random'?'random':selectedCoach(p.coach)};
  const obsoleteSettings='jump' in p;
  Object.assign(profile,migrateGloveCalibration(p));
  Object.assign(profile,readSettingsVolumes(p));
  Object.assign(profile,readPartnerSettings(p));
  profile.missCueEnabled=p.missCueEnabled!==false;
  profile.lobbyMusicEnabled=p.lobbyMusicEnabled!==false;
  profile.swordShell=readShellChoice(p.swordShell);profile.swordBead=readBeadStyle(p.swordBead);profile.cutSfx=readCutSfx(p.cutSfx);
  // Blade angles are now measured from the fist's thumb axis, so the old pitch no longer applies.
  const oldSword=p.swordProfileVersion!==SWORD_PROFILE_VERSION;
  if(oldSword)delete p.bladePitch;
  profile.flightLead=readFlightLead(p.flightLead);voiceSettings=readVoiceSettings(p);
  profile.gloveShape=readGloveShape(p.gloveShape);profile.gloveSize=readGloveSize(p.gloveSize);profile.orbSpeed=readOrbSpeed(p.orbSpeed);profile.orbSpeedMode=readOrbSpeedMode(p.orbSpeedMode);
  if(!stored||p.swordBlade!==profile.swordBlade||obsoleteSettings||oldSword||p.cutSpeed!==profile.cutSpeed||p.cutSfx!==profile.cutSfx||p.lobbyMusicEnabled!==profile.lobbyMusicEnabled||p.gloveCalibrationVersion!==profile.gloveCalibrationVersion||p.profileVersion!==profile.profileVersion||p.orbSpeed!==profile.orbSpeed||p.orbSpeedMode!==profile.orbSpeedMode||p.flightLead!==profile.flightLead||p.orbScale!==profile.orbScale||p.powerSpeed!==profile.powerSpeed||p.musicVolume!==profile.musicVolume||p.hitVolume!==profile.hitVolume||p.swordHitVolume!==profile.swordHitVolume){
    if(p.profileVersion!==profile.profileVersion){delete p.gloveTilt;delete p.gloveTiltBase;delete p.approachEasy;delete p.approachNormal;delete p.judgement;}
    delete p.jump;
    try{localStorage.setItem('vrgym.profile',JSON.stringify({...p,...profile,environment:savedEnvironment,ui:savedUI,objects:savedObjects,housing:savedChoices.housing,fx:savedFx,art:savedArt,venue:savedChoices.venue,mood:savedChoices.mood,coach:savedChoices.coach}));}catch{/* storage unavailable */}
  }
}catch{/* fresh profile */}
profile.mode=readMode(__HIIT__&&params.get('mode')==='hiit'?'boxing':params.get('mode')??profile.mode);
profile.swordShell=readShellChoice(params.get('shell')??profile.swordShell);
profile.swordBead=readBeadStyle(params.get('bead')??profile.swordBead);
profile.cutSfx=readCutSfx(profile.cutSfx);
Object.assign(profile,swordSettings(profile));
let bladeSettings=bladePose(profile);
/** The six blade settings, rebuilt only when one of them changes (menus and review shots edit the profile). */
function currentBlade(){
  const [x,y,z]=bladeSettings.angles,[px,py,pz]=bladeSettings.offset;
  if(x!==profile.bladeAngleX||y!==profile.bladeAngleY||z!==profile.bladeAngleZ||px!==profile.bladeOffsetX||py!==profile.bladeOffsetY||pz!==profile.bladeOffsetZ)
    bladeSettings=bladePose(profile);
  return bladeSettings;
}
const bladeRotation=new T.Quaternion(),bladeOffset=new T.Vector3();
const venueParam=params.get('env'),coachParam=params.get('coach');
const choices:LobbyChoices={
  housing:housingChoice(params.get('housing')??savedChoices.housing),
  venue:venueParam===null?savedChoices.venue:venueParam==='random'?'random':environmentId(venueParam),
  mood:readMoodChoice(params.get('mood')??savedChoices.mood),
  coach:coachParam===null?savedChoices.coach:coachParam==='random'?'random':selectedCoach(coachParam),
  gear:profile.gloveShape!,
};
if(choices.coach!=='random')coach=choices.coach;
const swordChoices:LobbyChoices={...choices,mode:'sword'};
function lobbyChoices(mode=profile.mode){
  choices.gear=profile.gloveShape!;
  if(mode!=='sword')return choices;
  swordChoices.venue=choices.venue;swordChoices.mood=choices.mood;swordChoices.coach=choices.coach;
  swordChoices.housing=profile.swordShell!;swordChoices.gear=profile.swordBlade!;
  return swordChoices;
}
profile.orbScale=readOrbScale(params.get('orbScale'),profile.orbScale);
profile.height=profile.height>=100&&profile.height<=230?profile.height:0;profile.reach=profile.reach>.2&&profile.reach<1.3?profile.reach:0;
profile.weight=Math.max(0,Math.min(250,profile.weight));profile.offsetMs=Math.max(-200,Math.min(200,profile.offsetMs));profile.maxSpeed=Math.max(1.5,Math.min(15,profile.maxSpeed));
function saveProfile(){try{localStorage.setItem('vrgym.profile',JSON.stringify({...profile,...voiceSettings,environment:preferredEnvironment,venue:choices.venue,mood:choices.mood,coach:choices.coach,ui:selectedUIId,objects:objects.id,housing:choices.housing,fx,art}));}catch{status.textContent='프로필 저장 공간을 사용할 수 없습니다.';}}
const scene=new T.Scene(),world=new T.Group();scene.add(world);
let mood=readMood(choices.mood);scene.userData.mood=mood;
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local-floor');renderer.xr.setFramebufferScaleFactor(1);renderer.xr.setFoveation(1);
const labelCourse=()=>renderer.domElement.setAttribute('aria-label',profile.mode==='sword'
  ?'양손 검과 베기 타깃이 있는 듀얼 소드 트랙':'빛나는 타격 면과 하우징 타깃이 있는 복싱 트랙');
stage.append(renderer.domElement);labelCourse();renderer.domElement.tabIndex=0;
const camera=new T.PerspectiveCamera(72,1,.03,1000);
const events=new GameEvents(),uiRoot=new T.Group();let objectRoot=new T.Group();world.add(uiRoot);scene.add(objectRoot);
const partner=new TrainingPartner();world.add(partner.root);
// With a random partner the next one is drawn early, so that the lobby can fetch her before the song.
let drawnPartner:PartnerPerson|undefined,partnerDanced=false;
function choosePartner(next=false){
  if(!drawnPartner||next&&partnerDanced){drawnPartner=drawPartner(drawnPartner);partnerDanced=false;}
  partner.choose({who:profile.partnerWho==='random'?drawnPartner:profile.partnerWho,outfit:profile.partnerOutfit});
}
function prefetchPartner(){if(profile.partnerEnabled){choosePartner(true);partner.prefetch();}}
function loadPartner(){
  if(!profile.partnerEnabled)return Promise.resolve();
  choosePartner();return partner.load();
}
const debugRoot=new T.Group();world.add(debugRoot);
const hitDebug=params.get('hitdebug')==='1'?(await import('./hitDebug')).startHitDebug(debugRoot,events):undefined;
let fx:FxLevel=['high','mid','low'].includes(params.get('fx')||'')?params.get('fx') as FxLevel:savedFx;
const pacing=new XrPacing(fx,value=>events.emit('fx',{value}));
const venueContext={scene,quality:()=>pacing.detail,xr:()=>renderer.xr.isPresenting};
let selectedUIId=uiId(params.get('ui')??savedUI);
const createHUD=(id:string)=>loadUI(id,{root:uiRoot,events,fx:pacing.detail,mode:profile.mode,eye:fallbackEye((profile.height||170)/100),coach,legacyCoachArt:!cinematic});
let ui:GameUI|undefined=!cinematic||params.get('demo')==='ui'?createHUD(selectedUIId):undefined;
// All cosmetic shells use the existing pressed-core contact model.
profile.housing='core';
let housing=profile.mode==='sword'?readShellStyle(profile.swordShell):housingId(choices.housing);
let art=readArtMode(params.get('art')??savedArt);
const skinContext=(stage:T.Group)=>({scene,stage,renderer,events,active:()=>objectRoot===stage,deferShaders:cinematic});
let objects=loadObjects(modes[profile.mode].objects,skinContext(objectRoot));
setSwordBlade(objects,profile.swordBlade!);
const residentObjects=new Map([[objects.id,objects]]);
const lobbyHitGuard=new LobbyHitGuard(),modeLifetime=new AbortController();
let modePreparation:Promise<void>|undefined,modePrepared=false,modeChanging=false,modeRevealPending=false,modeNetworkAfter=-Infinity;
let resumeLobbyNetwork=false;
let lobbyVoiceRequests=new AbortController();
const modeFrameWaiters:(()=>void)[]=[];
const nextModeFrame=()=>renderer.xr.isPresenting
  ?new Promise<void>(resolve=>modeFrameWaiters.push(resolve)):preparationFrame();
objects.targets.setScale(profile.orbScale);
events.emit('housing',{id:housing});applySwordBead();events.emit('hitImpact',{value:profile.hitImpact!});
const layeredRenderer=new LayerRenderer(renderer,scene,camera);
const metrics=new LayerMetrics(renderer);metrics.track(uiRoot,'ui');metrics.track(objectRoot,'objects');
const housingSelect=$<HTMLSelectElement>('housing');for(const meta of housingOptions){const o=document.createElement('option');o.value=meta.id;o.textContent=meta.title;housingSelect.append(o);}housingSelect.value=choices.housing;
function selectMood(value:string){
  if(cinematic&&flow.phase==='paused'){
    mood=environments.find(item=>item.id===environment.id)?.fixedMood??readMood(value);
    scene.userData.mood=mood;updateFlowDaylight();
    return;
  }
  choices.mood=readMoodChoice(value);
  if(!cinematic){mood=readMood(value);scene.userData.mood=mood;updateFlowDaylight();}
  const url=new URL(location.href);url.searchParams.set('mood',choices.mood);history.replaceState(null,'',url);
  saveProfile();
}
function applyHousing(id:string){
  housing=id;
  events.emit('housing',{id});
}
function selectHousing(id:string){
  choices.housing=housingChoice(id);
  if(profile.mode!=='sword'&&choices.housing!=='random')applyHousing(choices.housing);
  housingSelect.value=choices.housing;
  saveProfile();
  const url=new URL(location.href);url.searchParams.set('housing',choices.housing);history.replaceState(null,'',url);
}
housingSelect.addEventListener('change',()=>selectHousing(housingSelect.value));
const uiSelect=$<HTMLSelectElement>('ui'),objectSelect=$<HTMLSelectElement>('objects'),fxSelect=$<HTMLSelectElement>('fx');
for(const [select,list] of [[uiSelect,uis],[objectSelect,objectSets]] as const)for(const meta of list){const option=document.createElement('option');option.value=meta.id;option.textContent=meta.title;select.append(option);}uiSelect.value=selectedUIId;objectSelect.value=objects.id;fxSelect.value=fx;
function selectFx(value:FxLevel){fx=value;fxSelect.value=fx;pacing.prefer(value);saveProfile();const url=new URL(location.href);url.searchParams.set('fx',fx);history.replaceState(null,'',url);refreshPanel();}
/** The screen HUD shows grades in its own window, so the 3D grade words stay off there. */
function syncGradeLabels(){objects.targets.setLabels?.(selectedUIId!=='screen');}
syncGradeLabels();
let failedUI:GameUI|undefined;
function ensureHUD(){
  if(!ui){
    ui=createHUD(selectedUIId);metrics.track(uiRoot,'ui');
    events.emit('phase',{value:uiPhase(),time:now()});
    const hud=ui;void hud.ready.catch(()=>{if(ui===hud)failedUI=hud;});
  }
  return ui;
}
function selectUI(id:string){
  const next=uiId(id);
  if(ui&&next===selectedUIId&&failedUI!==ui)return;
  failedUI=undefined;ui?.dispose();ui=undefined;selectedUIId=next;ensureHUD();syncGradeLabels();
  uiSelect.value=selectedUIId;saveProfile();
  if(engine){events.emit('reset',{count:engine.states.length,cutJudge:profile.cutJudge});engine.hud();}
  refreshPanel();
}
function selectObjects(id:string){
  if(id===objects.id)return;
  const resident=residentObjects.get(id);
  if(resident){
    for(const root of objects.gloves.roots)root.visible=false;
    objects.root.visible=false;
    resident.root.position.copy(objectRoot.position);
    objects=resident;objectRoot=resident.root;objectRoot.visible=true;
    objects.targets.setScale(menu?.view?1:profile.orbScale!);syncGradeLabels();
  }else{
    objects.dispose();residentObjects.delete(objects.id);
    objects=loadObjects(objectsId(id),skinContext(objectRoot));residentObjects.set(objects.id,objects);
    setSwordBlade(objects,profile.swordBlade!);
    objects.targets.setScale(profile.orbScale!);syncGradeLabels();events.emit('hitImpact',{value:profile.hitImpact!});applyArt();
  }
  objectSelect.value=objects.id;
}
uiSelect.addEventListener('change',()=>{selectUI(uiSelect.value);const url=new URL(location.href);url.searchParams.set('ui',selectedUIId);history.replaceState(null,'',url);});objectSelect.addEventListener('change',()=>{if(flow.active&&flow.state!=='lobby'){objectSelect.value=objects.id;return;}const id=objectSelect.value,mode=id==='swords'?'sword':'boxing';if(mode!==profile.mode){if(renderer.xr.isPresenting)selectMenuMode(mode);else{selectMode(mode);menu?.showSelect();}}const url=new URL(location.href);url.searchParams.set('objects',id);history.replaceState(null,'',url);});fxSelect.addEventListener('change',()=>selectFx(fxSelect.value as FxLevel));
// ---- HIIT with a partner ----
/** Null in builds without that mode. Everything of it is behind these imports. */
const hiitLobby=__HIIT__&&cinematic?new (await import('../hiit/lobby')).HiitLobby():null;
let hiitStock:Promise<import('../hiit/supplies').Supplies>|undefined,hiitRoom:import('../hiit/run').Room|undefined;
/** The room draws itself. Until it stands, the lobby and its cards stay on. */
let hiitShown=false,hiitLeaving=false;
if(hiitLobby){
  if(params.has('mode'))hiitLobby.store.open=params.get('mode')==='hiit';
  hiitLobby.chosen=()=>{if(!flow.active)return;markMode();refreshLobbyCoach();void gatherHiit();};
}
function selectEntry(entry:Entry){
  if(flow.active)return;
  hiitLobby?.open(entry==='hiit');
  if(entry!=='hiit'&&entry!==profile.mode){selectMode(entry);return;}
  // Blocks are touched with gloves on, so the lobby shows gloves too.
  if(entry==='hiit')selectMode('boxing');
  syncLandingMode(entry);markMode();
}
async function stockHiit(){
  const {Supplies}=await import('../hiit/supplies');
  return new Supplies(prepareAudio().ctx,new URL('./',document.baseURI).href,()=>hiitLobby!.store.heard);
}
/** Fetches the partner's model, voice and songs while the player still looks at the page. */
async function gatherHiit(){
  if(!__HIIT__||!hiitLobby?.opened||flow.state!=='lobby'||!audio)return;
  const {partner,outfit,level}=hiitLobby;
  try{await (await (hiitStock??=stockHiit())).gather(partner,outfit,hiitRoom?.lab.looks(),level);}
  catch{if(hiitLobby.partner===partner&&hiitLobby.outfit===outfit&&hiitLobby.level===level)hiitLobby.say('파트너를 부르지 못했어요. 시작하면 다시 불러 볼게요.',true);}
}
async function startHiit(){
  if(!__HIIT__||!hiitLobby||busy||flow.state!=='lobby')return;
  busy=true;menu?.stopAudioPreview();lobbyPrefetch.cancel();voice?.clear();voice?.stopWarm();
  const {partner,outfit,card,level}=hiitLobby;hiitLobby.say('');
  move('hiit');const signal=flow.signal;
  try{
    flowStage.holdLobby();anchorFlow();
    await director.closeMenu(value=>menu?.fold(value));signal.throwIfAborted();menu?.hide();
    flowStage.showSong(flowStage.songCard(card.title,'HIIT',card.detail));flowStage.progress(0);
    await director.timeline.step(.22,p=>flowStage.cardFade(p));
    if(!hiitRoom){
      const [{createRoom},stock]=await Promise.all([import('../hiit/run'),hiitStock??=stockHiit()]);signal.throwIfAborted();
      await stock.gather(partner,outfit,undefined,level);signal.throwIfAborted();
      hiitRoom=await createRoom({renderer,quality:()=>pacing.detail,rumble,nextFrame:nextModeFrame,leave:()=>void leaveHiit(),
        grip(hand){const i=gripIndexFor(hand);return i<0?undefined:{object:grips[i],profiles:(controllers[i].userData.source as XRInputSource).profiles};},
        hit(power,x){audio?.hit(power>.8?'PERFECT':power>.6?'GREAT':'GOOD',power,x);},
        miss(x,level){if(profile.missCueEnabled)audio?.missCue('boxing',x,level);},
        ended(training){return workout.saveTraining(training).catch(error=>{status.textContent=String(error);return [];});},
      },stock,hiitLobby);
      resize();signal.throwIfAborted();
    }
    await hiitRoom.prepare(partner,outfit,value=>flowStage.progress(value),signal);signal.throwIfAborted();
    await director.timeline.step(.2,p=>flowStage.cardFade(1-p));
    flowStage.line(0);flowStage.progress(-1);flowStage.fade(1);
    hiitShown=true;busy=false;pacing.interrupt();hiitRoom.begin();
    accents?.play('rise');await director.fade(0,timing.reveal);flowStage.clear();
  }catch(error){
    if(signal.aborted)return;
    hiitRoom?.stop();hiitShown=busy=false;hiitLobby.say('시작하지 못했어요. 잠시 뒤에 다시 눌러 주세요.',true);
    status.textContent=String(error);await nextModeFrame();void showSelect();
  }finally{if(!signal.aborted)busy=false;controlsState();}
}
async function leaveHiit(){
  if(!hiitRoom||!hiitShown||hiitLeaving)return;
  hiitLeaving=true;const signal=flow.signal;
  try{
    await director.fade(1);signal.throwIfAborted();closeHiit();
    // The headset's own floor space is back. Its poses come with the next frame.
    if(renderer.xr.isPresenting)await nextModeFrame();signal.throwIfAborted();
    await showSelect();
  }catch{/* The player left the game. */}
  finally{hiitLeaving=false;}
}
/** Ends the workout and gives the picture back to the game. */
function closeHiit(){hiitRoom?.stop();hiitShown=false;}
/** Five coaches and their voices are large. A song needs the memory for itself. */
function releaseHiit(){
  closeHiit();hiitRoom?.dispose();hiitRoom=undefined;
  void hiitStock?.then(stock=>stock.dispose(),noop);hiitStock=undefined;
}
function selectMode(mode:GameMode){
  if(profile.mode===mode || (flow.active&&flow.state!=='lobby'))return;
  profile.mode=mode;
  syncLandingMode(mode);
  labelCourse();
  pendingConditions=undefined;
  housing=mode==='sword'?readShellStyle(profile.swordShell):housingId(choices.housing);
  if(mode==='sword'&&!modePrepared)audio?.setCutSfx(profile.cutSfx!);
  events.emit('mode',{value:mode});
  rebuildSongList();
  selectObjects(modes[mode].objects);
  for(let h=0;h<2;h++){
    const i=gripIndexFor(h);if(i<0)continue;
    grips[i].add(objects.gloves.roots[h]);objects.gloves.roots[h].visible=!modeChanging;
  }
  objects.stage.showDeck?.(!lobbyBackdrop);glovePoseChanged();saveProfile();
  markMode();
}
/** Keeps the address in step, so a reload opens the same mode. */
function markMode(){
  const url=new URL(location.href);if(!url.searchParams.has('mode'))return;
  url.searchParams.set('mode',hiitLobby?.opened?'hiit':profile.mode!);history.replaceState(null,'',url);
}
const uploadModePanel=(texture:T.Texture)=>renderer.initTexture(texture);
/** The lobby menu's mode switch; only a change to dual sword is announced. */
function selectMenuMode(mode:GameMode){
  const previous=profile.mode??'boxing';
  if(cinematic&&renderer.xr.isPresenting&&flow.state==='lobby'){
    if(modeChanging||mode===previous)return true;
    lobbyHitGuard.request();
    resetLobbyMotion();
    modeNetworkAfter=Infinity;
    resumeLobbyNetwork=true;
    lobbyPrefetch.cancel();voice?.stopWarm();flowStage.holdLobby();
    lobbyVoiceRequests.abort();lobbyVoiceRequests=new AbortController();
    if(modePrepared&&menu?.prepareModePanels(mode,uploadModePanel,false)){
      selectMode(mode);menu.showMode();
      modeRevealPending=true;
      announceMode(previous,mode);
    }else{
      modeChanging=true;menu?.setModeChanging(true);
      for(const root of objects.gloves.roots)root.visible=false;
      void showMode(mode,previous,flow.signal);
    }
    return true;
  }
  selectMode(mode);
  announceMode(previous,profile.mode??'boxing');
}
async function showMode(mode:GameMode,previous:GameMode,signal:AbortSignal){
  try{
    if(!modePrepared)await prepareModes();
    signal.throwIfAborted();
    while(menu&&!menu.prepareModePanels(mode,uploadModePanel)){
      await nextModeFrame();signal.throwIfAborted();
    }
    selectMode(mode);menu?.showMode();
  }catch{
    if(!signal.aborted){menu?.showMode();status.textContent='모드를 준비하지 못했어요.';}
  }finally{
    modeChanging=false;menu?.setModeChanging(false);
    for(const root of objects.gloves.roots)root.visible=root.parent!==null;
    resetLobbyMotion();modeRevealPending=true;
  }
  if(!signal.aborted)announceMode(previous,profile.mode??previous);
}
function announceMode(previous:GameMode,mode:GameMode){
  const cue=modeSwitchCue(previous,mode);
  if(!cue||!voice)return;
  const valid=()=>flow.state==='lobby'&&menu?.view==='select'&&profile.mode===mode;
  if(cinematic&&renderer.xr.isPresenting)voice.defer(cue,voice.time+.12,{
    show:showMenuVoice,priority:'transition',expires:voice.time+.7,valid,
    requireAudio:voiceSettings.voiceEnabled&&voiceSettings.voiceVolume>0,
  });
  else voice.say(cue,{show:showMenuVoice,priority:'transition',valid});
}
function panel(text:string,visible=true){events.emit('panel',{text,visible});}

preferredEnvironment=choices.venue==='random'?savedEnvironment:choices.venue;
const emptyEnvironment:GameEnvironment={
  id:'',title:'',description:'',root:new T.Group(),ready:Promise.resolve(),
  settings:{lights:{direction:[0,1,0],ambient:'#ffffff'},fog:{color:'#000000',near:100,far:1000}},
  additiveMeshes:[],stats:{calls:0,triangles:0,textureBytes:0,additiveSurfaces:0},update(){},dispose(){},
};
const loadVenueModule=()=>import('../environments/registry');
let venueModule:Awaited<ReturnType<typeof loadVenueModule>>|undefined;
if(!cinematic)venueModule=await loadVenueModule();
let environment=venueModule?.loadEnvironment(preferredEnvironment,venueContext)??emptyEnvironment;
function updateFlowDaylight(){scene.userData.flowDay=!lobbyBackdrop&&brightStage(environment.id,mood);}
updateFlowDaylight();
const background=$<HTMLSelectElement>('environment');
for(const meta of environments){const option=document.createElement('option');option.value=meta.id;option.textContent=meta.title;option.title=meta.description;background.append(option);}background.value=preferredEnvironment;
let failedEnvironment:typeof environment|undefined;
function watchEnvironment(){metrics.track(environment.root,'environment');const pending=environment;void pending.ready.catch(error=>{if(environment===pending){failedEnvironment=pending;status.textContent='배경 읽기 실패 · '+String(error);}});}
if(!cinematic)watchEnvironment();

function installEnvironment(id:string){
  if(id===environment.id&&failedEnvironment!==environment)return;
  failedEnvironment=undefined;
  environment.dispose();
  environment=venueModule!.loadEnvironment(id,venueContext);
  environment.setArt?.(art);
  watchEnvironment();updateFlowDaylight();
}
function selectEnvironment(id:string,preference=true){
  const next=id==='random'?preferredEnvironment:environmentId(id);
  if(preference){
    preferredEnvironment=next;choices.venue=id==='random'?'random':next;
    const url=new URL(location.href);url.searchParams.set('env',choices.venue);history.replaceState(null,'',url);
  }
  if(!cinematic){installEnvironment(next);refreshPanel();}
  else if(preference&&lobbyBackdrop)flowStage.horizon(choices.venue);
  background.value=preferredEnvironment;
  if(preference){saveProfile();refreshPrefetch();}
}
function setLobbyBackdrop(visible:boolean){
  lobbyBackdrop=visible;scene.userData.lobby=visible;
  environment.root.visible=!visible;objects.stage.showDeck?.(!visible);
  scene.userData.mood=visible?'night':mood;updateFlowDaylight();
  if(visible)flowStage.neon(choices.venue);
  else flowStage.arena();
}
function refreshPrefetch(){
  if(!cinematic||!lobbySelected||flow.state!=='lobby'&&flow.state!=='choices'||performance.now()<modeNetworkAfter||params.get('prefetch')==='off'){lobbyPrefetch.cancel();return;}
  lobbyPrefetch.select(songs.find(song=>song.id===lobbySelected?.songId),lobbySelected.difficulty,choices);
}
function refreshLobbyCoach(){
  if(hiitLobby?.opened){
    const id=hiitLobby.face;
    if(id==='qwen')void menu?.setHiitPortrait(hiitLobby.portrait);
    else void menu?.setCoach(id);
    return;
  }
  const id=choices.coach==='random'?undefined:choices.coach;
  void menu?.setCoach(id,choices.coach==='random');
  if(id){coach=id;voice?.configure(coach,voiceSettings);if(renderer.xr.isPresenting)void preloadModeVoice(modeLifetime.signal);}
  else voice?.stopWarm();
}
function changeLobbyChoice(kind:LobbyChoiceKind,id:string){
  if(kind==='venue'){selectEnvironment(id);return;}
  if(kind==='housing'){
    if(profile.mode==='sword')selectSwordShell(id);
    else selectHousing(id);
    return;
  }
  if(kind==='gear'){
    menuSettings(profile.mode==='sword'?{swordBlade:readBladeStyle(id)}:{gloveShape:readGloveShape(id)});
    return;
  }
  if(kind==='mood')selectMood(id);
  else{
    choices.coach=id==='random'?'random':selectedCoach(id);
    const url=new URL(location.href);url.searchParams.set('coach',choices.coach);history.replaceState(null,'',url);
    refreshLobbyCoach();saveProfile();
  }
  refreshPrefetch();
}
// In sword mode the housing event also carries the bead id (bead and cone ids never overlap).
function applySwordBead(){if(profile.mode==='sword')events.emit('housing',{id:profile.swordBead!});}
function selectSwordBead(id:string){profile.swordBead=readBeadStyle(id);applySwordBead();saveProfile();}
function selectSwordShell(id:string){
  profile.swordShell=readShellChoice(id);
  if(profile.swordShell!=='random')applyHousing(profile.swordShell);
  saveProfile();
}
background.addEventListener('change',()=>selectEnvironment(background.value));
function applyArt(){
  for(const skin of residentObjects.values())skin.setArt?.(art,profile.gloveShape);
  environment.setArt?.(art);
  events.emit('housing',{id:housing});applySwordBead();
  metrics.track(objectRoot,'objects');
  for(const root of objects.gloves.roots)metrics.track(root,'objects');
}
function refreshHandArt(){
  for(const skin of residentObjects.values())skin.gloves.setArt?.(art,profile.gloveShape);
  for(const root of objects.gloves.roots)metrics.track(root,'objects');
}
function loadHandArt(){
  refreshHandArt();
  if(art==='new'&&cinematic)void preloadGlove(profile.gloveShape!).then(refreshHandArt);
}
function selectArt(value:ArtMode){
  art=value;
  applyArt();
  if(cinematic&&art==='new')void warmArt();
  saveProfile();
  const url=new URL(location.href);url.searchParams.set('art',art);history.replaceState(null,'',url);
}
let artReady:Promise<void>|undefined;
const warmArt=()=>artReady??=preloadModels(!cinematic,profile.mode==='sword'?'mechanical':profile.gloveShape).then(applyArt);
if(!cinematic)void warmArt();
applyArt();
const grips=[renderer.xr.getControllerGrip(0),renderer.xr.getControllerGrip(1)],controllers=[renderer.xr.getController(0),renderer.xr.getController(1)];
for(let i=0;i<2;i++)scene.add(grips[i],controllers[i]);
const gloveGuide=new GloveGuide(),controllerOutlines=[controllerOutline(0),controllerOutline(1)];
const triggerAlignGuide=new TriggerAlignGuide();
scene.add(gloveGuide.mesh,triggerAlignGuide.mesh);
const menuAnchor=new T.Group(),menuInputs=new MenuInputs(camera,controllers,grips);scene.add(menuAnchor);
const powerDisplay=new PunchPowerDisplay(world,menuAnchor);
events.on('hit',hit=>{if(!hit.pendingSwing)powerDisplay.hit(hit);});
events.on('swingScore',hit=>powerDisplay.hit(hit));
events.on('reset',()=>powerDisplay.reset());
const menuForward=new T.Vector3(),menuOrbPosition=new T.Vector3(),menuWorldPosition=new T.Vector3();
const menuHistories=[new FistHistory(),new FistHistory()],menuRespawn=new Map<PunchTarget['id'],number>();
const pauseButtons=new Float64Array(2).fill(-1);
const chartCache=new Map<string,Promise<Chart>>();
const records=createRecordsStore(),trialRecords=createRecordsStore(null);
let menu:MenuController|undefined,shownMenu:MenuView|null=null,anchorMenu=false,menuPunching=false;
const emptyMenuInputs=[] as const;
let selection:Selection|undefined,preparation:AbortController|undefined,recordWorkout=false;
const blades=[new TrackedBlade(),new TrackedBlade()];
const bladeBase=new T.Vector3(),bladeTip=new T.Vector3(),bladeAxis=new T.Vector3();
const trackedHands=[new TrackedHand(),new TrackedHand()],fists=[new T.Vector3(),new T.Vector3()],head=new T.Vector3(),midpoint=new T.Vector3();
const energyHead=new T.Vector3(),energyGrips=[new T.Vector3(),new T.Vector3()];
let xrHeadPosition:DOMPointReadOnly|undefined;

const glovePoses=[new GlovePose(0),new GlovePose(1)];
const gloveNeutral=glovePoses.map(pose=>pose.base.clone());
const gloveForward=new T.Vector3(),practiceOrb=new T.Vector3(),practiceAnchor=new T.Vector3(),menuHead=new T.Vector3(),practiceFront=new T.Vector3();
const practiceNote:PunchNote={t:0,b:0,k:'punch',hand:'L',dir:'F',row:'mid',col:0};
const practiceSlash:SlashNote={t:0,b:0,k:'slash',hand:'L',dir:'any',row:1,col:0};
const practiceBlades=[new TrackedBlade(),new TrackedBlade()];
const practiceCourse=new T.Vector3(),practiceHit=new T.Vector3(),practicePath=new T.Vector3(),practicePlane=new T.Vector3();
const practiceBladeFrom=new T.Vector3(),practiceBladeTo=new T.Vector3();
const rightMenuNote:PunchNote={...practiceNote,hand:'R'};
const practiceFists=[new FistHistory(),new FistHistory()];
let practiceAt=0,practicePlaced=false;
let gloveGuideFrom:'ready'|'settings'|'pause'|undefined,gloveItem=0,gloveHand=0;
let gloveNextDown=true,gloveBackDown=true,gloveStickDirection=0,gloveRepeatAt=0;
type TriggerHold={hand:number;slot:number;root:T.Group;pressedAt:number;lost:boolean;completed:boolean};
let triggerAlignment:{sword:boolean;hold?:TriggerHold;undo?:()=>void;notice:AlignmentNotice}|undefined;
const alignmentTick={strength:.25,duration:18},frozenKnuckles=new T.Vector3();
let audio:FlowMusic|undefined,chart:Chart|undefined,engine:GameEngine<Chart>|undefined,songs:SongEntry[]=[],lastResult:LastResult|undefined;
type Phase=GamePhase|'loading'|'paused';
let session:XRSession|null=null,recalibrate=false,busy=false,automatic=false;
let pauseAt:number|undefined,pausedTotal=0,pausedFrom:'countdown'|'playing'='playing',resuming=false;
let missCueState=initialMissCue;
let countdownAt=0,originX=0,originZ=0,lastFrame=0,lastCount=-1;
let frameCount=0,peakCalls=0,peakTriangles=0,peakAdditive=0,peakEnvironmentCalls=0,peakEnvironmentTriangles=0,songTime=-5;
const desktopBody=new DesktopBodyInput(),bodyPose=createBodyPose(),guardHistory=[new GuardHistory(),new GuardHistory()];
let workoutCues:WorkoutVoiceCues|undefined, completedSongs=0, dayGreeting=false;
const selectionCue={song:0,difficulty:0};
let lobbyVoiceAt=0, warmedVoiceWindow=-Infinity;
const introVoice=['combo_10','combo_25','perfect_streak'];
const workoutVoice=['warn_squat','warn_step_left','warn_step_right','warn_weave_left','warn_weave_right','warn_guard','warn_fast',
  'combo_50','combo_100','miss_streak','sword_direction','idle_check','praise_guard','praise_power','finish_s','finish_a','finish_b','finish_cd',
  'pause','resume','new_record','full_combo','water_break','milestone','milestone_big','next_song','next_random','session_result','signature'];
let perfectCueAt=-Infinity,powerCueAt=-Infinity;
const directionStreak=new DirectionStreak();
const motionHead=new T.Vector3();let motionChecked=-Infinity,movedAt=0,idleChecked=false;
const voiceTrace:{id:string; situation:string; phase:string; at:number; songTime:number; planned?:number}[]=[];
let voice:CoachVoice|undefined;
let voiceReady:Promise<CoachVoice>|undefined;
let voiceFiles:VoiceFiles|undefined;
let modeVoice:{key:string;ready:Promise<void>}|undefined;
function preloadModeVoice(signal:AbortSignal){
  if(!audio||!voiceSettings.voiceEnabled||!voiceSettings.voiceVolume)return Promise.resolve();
  if(!voiceFiles)return Promise.resolve();
  const key=coach+'/'+voiceSettings.voiceLanguage;
  if(modeVoice?.key!==key)modeVoice={key,ready:voiceFiles.preload(audio.ctx,coach,voiceSettings.voiceLanguage,['mode_sword'],signal)};
  return modeVoice.ready;
}
function ensureVoice(){
  return voiceReady??=Promise.all([import('../coach/voice/director'),import('../coach/voice/audio')]).then(([{CoachVoice},{VoiceFiles}])=>{
    voiceFiles=new VoiceFiles(new URL('voice/',document.baseURI),(file,options)=>{
      if(renderer.xr.isPresenting&&flow.state==='lobby'&&options?.priority==='low'){
        const signals=options.signal?[options.signal,lobbyVoiceRequests.signal]:[lobbyVoiceRequests.signal];
        return fetch(file,{...options,signal:AbortSignal.any(signals)});
      }
      return fetch(file,options);
    });
    voice=new CoachVoice(voiceFiles,coach,voiceSettings,undefined,
      import.meta.env.DEV||measureVoice?({line,...event})=>{
        const row={id:line.id,situation:line.situation,phase:flow.state,songTime,...event};
        if(measureVoice)performance.mark('voice3/'+event.event,{detail:row});
        if(import.meta.env.DEV&&event.event==='caption'){
          if(voiceTrace.length>=500)voiceTrace.shift();
          voiceTrace.push(row);
        }
      }:undefined,()=>profile.mode??'boxing');
    if(audio)voice.attach(audio.ctx,audio.voiceDuck);
    return voice;
  }).catch(error=>{voiceReady=undefined;throw error;});
}
if(!cinematic)await ensureVoice();
if(import.meta.hot)import.meta.hot.on('voice:changed',()=>voice?.refreshFiles());
const swingReady=[true,true],lastSwing=[-100,-100],swingIndex=[-1,-1],tracking=[false,false];
const noop=()=>{};
function now(){return visualQA?.time??((pauseAt??audio?.ctx.currentTime??0)-pausedTotal);}
function flightPreviewTime(){
  // Start with the audible song. A positive sync offset still shifts movement and hits.
  return songTime+profile.offsetMs/1000>=0?Math.max(0,songTime):-Infinity;
}
function uiPhase():GamePhase{return flow.phase==='paused'?pausedFrom:flow.phase==='loading'?'select':flow.phase;}
function readHead(){
  if(renderer.xr.isPresenting){const eyes=renderer.xr.getCamera().cameras;if(eyes.length>=2){head.copy(eyes[0].position).add(eyes[1].position).multiplyScalar(.5);return;}const frame=renderer.xr.getFrame(),reference=renderer.xr.getReferenceSpace();const pose=frame&&reference?frame.getViewerPose(reference):null;if(pose){const p=pose.transform.position;head.set(p.x,p.y,p.z);return;}}
  camera.getWorldPosition(head);
}
function difficulty(){return document.querySelector<HTMLInputElement>('input[name=difficulty]:checked')!.value as Difficulty;}
const readyText=()=>renderer.xr.isPresenting?'':'연습 · 엔터로 시작';
const scaleSelect=$<HTMLSelectElement>('orbScale'),soundSelect=$<HTMLSelectElement>('hitSfx'),speedModeSelect=$<HTMLSelectElement>('orbSpeedMode'),speedInput=input('orbSpeed');
const musicVolumeInput=input('musicVolume'),hitVolumeInput=input('hitVolume');
musicVolumeInput.value=String(profile.musicVolume);hitVolumeInput.value=String(profile.hitVolume);
musicVolumeInput.addEventListener('change',()=>menuSettings({musicVolume:musicVolumeInput.valueAsNumber}));
hitVolumeInput.addEventListener('change',()=>{
  const transport=prepareAudio();
  void transport.ctx.resume().catch(noop);
  menuSettings({hitVolume:hitVolumeInput.valueAsNumber});
});
scaleSelect.replaceChildren(...ORB_SCALES.map(scale=>new Option(formatOrbScale(scale),String(scale))));
speedInput.min=String(ORB_SPEED_MIN);speedInput.max=String(ORB_SPEED_MAX);speedInput.step=String(ORB_SPEED_STEP);
const speedLabel=speedModeSelect.labels?.[0]?.firstChild;
if(speedLabel?.nodeType===Node.TEXT_NODE)speedLabel.textContent=orbSpeedLabel;
scaleSelect.value=String(profile.orbScale);soundSelect.value=profile.hitSfx!;speedModeSelect.value=profile.orbSpeedMode!;speedInput.value=String(profile.orbSpeed);speedInput.disabled=profile.orbSpeedMode==='auto';
function chooseScale(scale:number){profile.orbScale=scale;scaleSelect.value=String(scale);if(!menu?.view)objects.targets.setScale(scale);const url=new URL(location.href);url.searchParams.set('orbScale',String(scale));history.replaceState(null,'',url);saveProfile();refreshPanel();}
function chooseSound(sound:HitSfx){profile.hitSfx=sound;soundSelect.value=sound;audio?.setHitSfx(sound);saveProfile();refreshPanel();}
scaleSelect.addEventListener('change',()=>chooseScale(readOrbScale(scaleSelect.value)));
soundSelect.addEventListener('change',()=>chooseSound(soundSelect.value as HitSfx));
const eyeSamples=new EyeSamples(),standingSamples=new EyeSamples(),alignmentOrigin=new T.Vector3();
let eyeSampleTime=0,liveEye=0,alignedEye=0;
let alignmentRequested=false,alignmentFrom=-1,alignmentNotice=false,rightAlignAt=-1;
let resetReference:XRReferenceSpace|null=null;
const profileEye=()=>fallbackEye((profile.height||170)/100);
// Outside a song the eye height is the one measured at the last recentre; a song measures its own at the start.
const currentEye=()=>alignedEye||(engine?.eye??profileEye());
const inSong=()=>flow.phase==='playing'||flow.phase==='paused'||flow.phase==='countdown';
function place(){
  const eye=currentEye();
  if(!renderer.xr.isPresenting){camera.position.set(originX,eye,originZ);camera.quaternion.identity();}
  events.emit('layout',{eye});
}
function placeOrigin(x:number,z:number){
  originX=x;originZ=z;
  world.position.set(x,0,z);objectRoot.position.set(x,0,z);
}
function finishHeightAlignment(eye:number,x:number,z:number,notice:boolean){
  if(!engine||!inSong()){
    // Lobby and menus: a recentre re-measures the player too. The eye height is saved as the player's height and
    // the menu goes back to the aligned front at that height.
    if(eye<.9||eye>2.2)return;
    alignedEye=eye;profile.height=Math.round(eye/.936*1000)/10;input('height').value=String(profile.height);saveProfile();
    place();anchorMenu=true;
    if(notice){status.textContent='높이를 맞췄어요.';if(menu?.view)cueMenu('setup_done');}
    return;
  }
  alignedEye=0;
  engine.setEyeHeight(eye,flow.phase==='countdown'&&!notice?-Infinity:flightPreviewTime());
  engine.motionCalories?.interrupt(audio?.time(0)??0,eye);
  placeOrigin(x,z);place();engine.contacts.fill(0);
  for(let hand=0;hand<2;hand++){blades[hand].reset();trackedHands[hand].reset();guardHistory[hand].reset();swingReady[hand]=true;swingIndex[hand]=-1;}
  syncBodyAfterPause=true;
  if(notice){
    status.textContent='높이를 맞췄어요.';
    if(flow.phase==='paused'){menu?.announceAlignment();anchorMenu=true;cueMenu('setup_done');}
    else cuePlay('setup_done','transition');
  }
}
function requestHeightAlignment(notice=true){
  if(!renderer.xr.isPresenting){
    if(!engine)return;
    readHead();finishHeightAlignment(profileEye(),head.x,head.z,notice);return;
  }
  eyeSamples.clear();alignmentOrigin.set(originX,profileEye(),originZ);
  alignmentRequested=true;alignmentFrom=-1;alignmentNotice=notice;
}
function sampleHeightAlignment(ms:number){
  const seconds=ms/1000,ref=renderer.xr.getReferenceSpace();
  const p=ref&&renderer.xr.getFrame()?.getViewerPose(ref)?.transform.position;
  xrHeadPosition=p??undefined;
  eyeSampleTime=seconds;
  if(p&&isVisible()){
    standingSamples.add(p.y,seconds);
    // Startup can use this even when no calibrated physical height is available.
    if(p.y>=.5&&p.y<=2.3)liveEye=p.y;
  }
  if(!alignmentRequested||!isVisible())return;
  if(alignmentFrom<0)alignmentFrom=seconds;
  if(p){
    eyeSamples.add(p.y);
    if(Number.isFinite(p.x+p.z))alignmentOrigin.set(p.x,0,p.z);
  }
  if(seconds-alignmentFrom<EYE_ALIGNMENT_SECONDS)return;
  alignmentRequested=false;
  finishHeightAlignment(eyeSamples.median(profileEye()),alignmentOrigin.x,alignmentOrigin.z,alignmentNotice);
}
function handleReferenceReset(){
  if(hiitShown){hiitRoom?.recentre();return;}
  cancelTriggerHold();
  standingSamples.clear();
  engine?.motionCalories?.interrupt(audio?.time(0)??0);
  // Recentring the headset re-measures eye height in every phase, not only during a song.
  requestHeightAlignment();
}
place();panel('곡을 고르고 시작하세요.');
for(const key of ['height','weight','offsetMs'] as const){input(key).value=profile[key]||key==='offsetMs'?String(profile[key]):'';input(key).addEventListener('change',()=>{if(!input(key).checkValidity())return;profile[key]=Number(input(key).value);if(key==='height')profile.reach=0;saveProfile();place();refreshPanel();});}
const powerInput=input('maxSpeed');
const powerLabel=powerInput.labels?.[0]?.firstChild;
if(powerLabel?.nodeType===Node.TEXT_NODE)powerLabel.textContent='강타 기준 속도 (m/s)';
powerInput.min=String(POWER_SPEED_MIN);powerInput.max=String(POWER_SPEED_MAX);powerInput.step=String(POWER_SPEED_STEP);
powerInput.value=String(profile.powerSpeed);
powerInput.addEventListener('change',()=>{profile.powerSpeed=readPowerSpeed(powerInput.valueAsNumber);powerInput.value=String(profile.powerSpeed);saveProfile();});
function updateSpeedMode(){
  speedModeSelect.value=profile.orbSpeedMode!;speedInput.value=String(profile.orbSpeed);
  speedInput.disabled=profile.orbSpeedMode==='auto'||flow.active;
}
speedModeSelect.addEventListener('change',()=>{profile.orbSpeedMode=readOrbSpeedMode(speedModeSelect.value);updateSpeedMode();saveProfile();});
speedInput.addEventListener('change',()=>{profile.orbSpeed=readOrbSpeed(Number(speedInput.value));updateSpeedMode();saveProfile();});
function controlsState(){const running=flow.active||flow.phase!=='select';document.body.classList.toggle('running',running);vr.disabled=desktop.disabled=busy||running;auto.disabled=running;
  background.disabled=uiSelect.disabled=objectSelect.disabled=fxSelect.disabled=scaleSelect.disabled=soundSelect.disabled=speedModeSelect.disabled=running;
  for(const node of controls.querySelectorAll<HTMLInputElement>('#songs input,#profile input,input[name=difficulty]'))node.disabled=running;
  speedInput.disabled=running||profile.orbSpeedMode==='auto';
  $('exit').hidden=!running;$('exit').textContent=menu?.view==='select'||menu?.view==='hiit'?'나가기':flow.state==='hiit'?'그만하기':'곡 선택';
}
function move(next:FlowState){
  flow.move(next);
  if(next!=='lobby'||!cinematic)audio?.lobbyMusic.setPhase(next);
  document.body.dataset.flow=next;controlsState();
}
function setPhase(next:Phase,text=''){
  if(next==='height'||next==='reach'||next==='ready'){flow.setup=next;move('setup');}
  else if(next==='select'){if(flow.active)move('lobby');}
  else move(next==='loading'?'songIntro':next);
  status.textContent=text;
  if(next!=='paused')events.emit('phase',{value:uiPhase(),time:now()});
  panel(text,!!text&&next!=='playing');
}
// In VR the front is the aligned one: the reference space's -Z, where the notes fly in from. The gaze at the
// moment a menu or stage card opens is usually off to a side or down, so it never decides the front.
function frontDirection(target:T.Vector3,view:T.Camera=camera){
  return renderer.xr.isPresenting?target.set(0,0,-1):view.getWorldDirection(target);
}
function anchorFlow(){
  readHead();
  frontDirection(menuForward);
  flowStage.alignRing(originX,originZ);
  flowStage.place(head.x,head.y||profileEye(),head.z,Math.atan2(-menuForward.x,-menuForward.z),environment.id,mood,environment.settings.lighting);
}
function gripIndexFor(hand:number){
  const side=hand===0?'left':'right';
  for(let i=0;i<2;i++)if((controllers[i].userData.source as XRInputSource|undefined)?.handedness===side)return i;
  return -1;
}
function gripSource(hand:number){
  return controllers[gripIndexFor(hand)]?.userData.source as XRInputSource|undefined;
}
function handTuning(hand:number){
  const left=gripSource(0)?.profiles,right=gripSource(1)?.profiles;
  return gloveTuning(profile,hand,gloveDefaults(hand===0?left:right),gloveDefaults(left??right));
}
const gloveHeight=()=>profile.height?profile.height/100:(engine?.eye??(liveEye||profileEye()))/.936;
function updateGloves(){
  const scale=gloveScale(gloveHeight(),profile.gloveSize);
  for(let h=0;h<2;h++){
    const outline=controllerOutlines[h];
    outline.root.visible=!!gloveGuideFrom;
    outline.dot.visible=!triggerAlignment;
    if(triggerAlignment?.hold?.hand===h)continue;
    const {angles,position}=handTuning(h),pose=glovePoses[h];
    pose.update(gloveForward.fromArray(profile[gloveKeys[h]]??DEFAULT_FORWARD),angles,scale,position,profile.gloveLegacyAxes);
    const root=objects.gloves.roots[h];
    root.position.copy(pose.position);root.quaternion.copy(pose.rotation);root.scale.setScalar(scale);
    objects.blades?.fit(h,currentBlade(),profile.bladeLength!);
    if(gloveGuideFrom&&!triggerAlignment)outline.dot.position.copy(pose.knuckles);
  }
}
function gripFist(index:number,hand:number,destination:T.Vector3){
  return triggerAlignment?.hold?.hand===hand?destination.copy(frozenKnuckles):grips[index].localToWorld(destination.copy(glovePoses[hand].knuckles));
}
const previewGrips=[new T.Group(),new T.Group()];
const previewStrokes=[new PreviewStroke(),new PreviewStroke()];
const previewOffset=new T.Vector3();
function animatePreviewBlades(time:number){
  if(!objects.blades||renderer.xr.isPresenting||!automatic||!engine||!chart||flow.phase!=='playing'){
    for(const grip of previewGrips)grip.visible=false;
    return;
  }
  for(let h=0;h<2;h++){
    const hand=h===0?'L':'R',root=objects.gloves.roots[h],grip=previewGrips[h],stroke=previewStrokes[h];
    if(!grip.parent)scene.add(grip);
    if(root.parent!==grip)grip.add(root);
    grip.visible=root.visible=true;
    let closest=-1,best=.5;
    // Include recently finished notes so the blade follows through after scoring.
    for(let i=Math.max(0,engine.first-12);i<chart.notes.length;i++){
      const n=chart.notes[i],dt=n.t-songTime;if(dt>.5)break;
      if(n.k==='slash'&&n.hand===hand&&Math.abs(dt)<best){closest=i;best=Math.abs(dt);}
    }
    const n=chart.notes[closest];
    if(n?.k==='slash'&&profile.cutJudge!=='fitness'){
      const radius=entryRadius(engine.radiusAt(closest),BLADE_RADIUS);
      const lever=Math.sqrt(Math.max(.01,(.74*profile.bladeLength!)**2-radius**2));
      stroke.swing(n,engine.x(closest),engine.y(closest),engine.beatAt(closest),profile.bladeLength!,radius,
        Math.max(-1.25,Math.min(1.45,(songTime-n.t)*SWORD_FEEDBACK_SPEED/lever)));
    }else if(n?.k==='slash')stroke.place(n,hand,engine.x(closest),engine.y(closest),engine.beatAt(closest),engine.eye,
      profile.bladeLength!,engine.radiusAt(closest)+.03,SWORD_FEEDBACK_SPEED,songTime-n.t);
    else {stroke.grip.set(h ? .25 : -.25,engine.eye-.46,-.27);stroke.axis.set(h ? .18 : -.18,.38,-1).normalize();}
    const pose=glovePoses[h];
    // The blade axis and grip offset in controller space, from the same frame the sabers use.
    bladeFrame(h,currentBlade(),bladeRotation,bladeOffset);
    bladeAxis.set(0,1,0).applyQuaternion(bladeRotation).applyQuaternion(pose.rotation);
    grip.quaternion.setFromUnitVectors(bladeAxis,stroke.axis);
    previewOffset.copy(bladeOffset).applyQuaternion(pose.rotation).add(pose.position).applyQuaternion(grip.quaternion);
    grip.position.copy(stroke.grip).sub(previewOffset).add(objectRoot.position);
  }
}
function beginReady(){
  for(const history of practiceFists)history.reset();
  for(const blade of practiceBlades)blade.reset();
  staticContacts.clear();practiceAt=now();practicePlaced=false;
  setPhase('ready',readyText());
  if(renderer.xr.isPresenting)openGloveGuide('ready');
}
const showHudVoice=(caption:VoiceCaption)=>ui?.showVoice?.(caption,demo?demo.time:now());
const showMenuVoice=(caption:VoiceCaption)=>menu?.showVoice(caption);
const voiceInPlay=()=>flow.phase==='playing'||flow.phase==='countdown'||!!demo;
function cuePlay(situation:string,priority:'transition'|'combo'|'normal'='normal'){
  return voice?.say(situation,{show:showHudVoice,priority,valid:voiceInPlay})??false;
}
function cueMenu(situation:string){
  const view=menu?.view;
  if(!view||!voice)return false;
  const valid=()=>menu?.view===view;
  if(situation==='song_pick'||situation.startsWith('diff_')){
    const kind=situation==='song_pick'?'song':'difficulty';
    const token=++selectionCue[kind], at=voice.time+(kind==='song'?.45:.2);
    voice.defer(situation,at,{show:showMenuVoice,priority:'transition',valid:()=>valid()&&token===selectionCue[kind],expires:at+.55});
    return true;
  }
  return voice.say(situation,{show:showMenuVoice,valid,priority:situation.startsWith('setup_')?'transition':'normal'});
}
function queueMenuVoice(situation:string,after:number,window:number,valid:()=>boolean,show=showMenuVoice){
  if(!voice)return;
  const at=voice.time+after;
  voice.defer(situation,at,{show,valid,expires:at+window});
}
function announceDay(date=new Date()){
  if(!dayGreeting)return;
  dayGreeting=false;
  const day=String(workoutDay(date));
  try{if(localStorage.getItem('vrgym.flow.voiceDay')===day)return;}catch{/* storage unavailable */}
  queueMenuVoice(greetingTime(date),.3,22,()=>flow.state==='lobby'&&menu?.view==='select',caption=>{
    // Persist a single local day slot even if the player reopens the game.
    try{localStorage.setItem('vrgym.flow.voiceDay',day);}catch{/* storage unavailable */}
    showMenuVoice(caption);
  });
}
function scheduleCount(){
  if(!audio)return;
  const beat=countUnit,go=audio.songStart;
  const beats=[
    {situation:'count_ready',at:go-countSteps*beat,duration:(countSteps-3)*beat},
    ...[3,2,1,0].map(n=>({situation:n?'count_'+n:'count_go',at:go-n*beat,duration:n?beat:.82})),
  ];
  voice?.scheduleBeats(beats,showHudVoice);
}
function chartVoice(){
  workoutCues?.advance(songTime,cue=>{
    if(cue.arrival===undefined){
      if(voice&&!cuePlay(cue.situation)){
        const at=voice.time, window=cue.situation==='chorus'?1.4:3;
        voice.defer(cue.situation,at,{show:showHudVoice,valid:voiceInPlay,expires:at+window});
      }
      return;
    }
    if(!voice)return;
    const at=voice.time, remaining=cue.arrival-songTime;
    const deadline=at+remaining-warningClearance-(audio?.ctx.outputLatency||0);
    const warning={show:showHudVoice,priority:'warning' as const,side:cue.side,valid:voiceInPlay,
      expires:deadline-voice.length(cue.situation,false),deadline};
    if(!voice.say(cue.situation,warning)&&warning.expires>at)voice.defer(cue.situation,at,warning);
  });
}
function checkInactivity(){
  if(automatic||songTime<3||(!bodyPose.leftTracked&&!bodyPose.rightTracked&&renderer.xr.isPresenting)||songTime-motionChecked<.25)return;
  const moved=motionHead.distanceTo(head)>.035||bodyPose.leftSpeed>.45||bodyPose.rightSpeed>.45;
  motionHead.copy(head);motionChecked=songTime;
  if(moved){movedAt=songTime;idleChecked=false;}
  if(!idleChecked&&songTime-movedAt>=9)idleChecked=cuePlay('idle_check');
}
function standingStartEye(){
  const eye=renderer.xr.isPresenting?standingSamples.percentile(profileEye(),.9,eyeSampleTime-PRE_COUNTDOWN_SECONDS):profileEye();
  return standingEye(eye,profile.height/100);
}
function startCount(cached=false){if(!chart||!audio||!engine)return;alignedEye=0;readHead();placeOrigin(head.x,head.z);
  menu?.stopAudioPreview(true);
  missCueState=initialMissCue;
  desktopBody.reset();guardHistory[0].reset();guardHistory[1].reset();voice?.clear();
  warmedVoiceWindow=-Infinity;
  workoutCues??=new WorkoutVoiceCues(chart);
  workoutCues.planWarnings(situation=>voice?.length(situation)??1);motionHead.copy(head);motionChecked=perfectCueAt=powerCueAt=-Infinity;directionStreak.reset();movedAt=0;idleChecked=false;
  if(cinematic){engine.hud();}
  else engine.reset();
  hitDebug?.reset();
  lastResult=undefined;tailFading=false;lastSwing[0]=lastSwing[1]=-100;swingReady[0]=swingReady[1]=true;swingIndex[0]=swingIndex[1]=-1;for(const hand of [...trackedHands,...blades])hand.reset();haptics.clear(false);
  syncBodyAfterPause=false;peakCalls=peakTriangles=peakAdditive=peakEnvironmentCalls=peakEnvironmentTriangles=0;lastCount=-1;setPhase('countdown');
  // A cinematic run already has its standing layout. Keep the legacy ready-room measurement at trigger time.
  finishHeightAlignment(cinematic?engine.eye:standingStartEye(),head.x,head.z,false);
  if(renderer.xr.isPresenting&&!automatic&&!demo)engine.beginMotionCalories(Math.min(chart.duration,testDuration||chart.duration));
  countUnit=countInUnit(chart.bpm);
  const spokenBeat=Math.max(...countSituations.slice(1,4).map(situation=>voice?.length(situation)??0))+.03;
  if(cinematic&&cached)while(countUnit>.73&&countUnit/2>=spokenBeat)countUnit/=2;
  countUnit=Math.max(countUnit,spokenBeat);
  const readySteps=Math.ceil(((voice?.length('count_ready')??0)+.03)/countUnit);
  countSteps=cinematic?Math.max(3+readySteps,4,Math.ceil(2/countUnit)):Math.ceil(5/countUnit);
  const lead=countSteps*countUnit;
  if(cinematic){flowStage.clear();flowStage.alignRing(head.x,head.z);}
  const leadIn=(audio.ctx.outputLatency||0)+.036;
  audio.start(lead+leadIn);countdownAt=audio.songStart-lead-pausedTotal;songTime=-lead-leadIn;scheduleCount();
  if(measureVoice)performance.mark('voice3/count-start',{detail:{songStart:audio.songStart,beat:countUnit,steps:countSteps,coach,
    song:chart.songId,difficulty:chart.difficulty.id}});
  visibilityChanged();
}
function trigger(){if(triggerAlignment)return;if(gloveGuideFrom){finishGloveGuide();return;}if(skipScene()||busy||menu?.view)return;if(flow.phase==='height'){readHead();if(head.y<.9||head.y>2.2){panel('바닥 높이를 확인하고\n똑바로 서서 트리거');return;}profile.height=Math.round(head.y/.936*1000)/10;input('height').value=String(profile.height);place();setPhase('reach','양팔을 앞으로 쭉 뻗고 트리거');}
  else if(flow.phase==='reach'){const l=gripIndexFor(0),r=gripIndexFor(1);if(l<0||r<0||!grips[l].visible||!grips[r].visible){panel('두 컨트롤러를 켜고\n양팔을 앞으로 쭉 뻗고 트리거');return;}readHead();gripFist(l,0,fists[0]);gripFist(r,1,fists[1]);midpoint.copy(fists[0]).add(fists[1]).multiplyScalar(.5);const reach=Math.hypot(midpoint.x-head.x,midpoint.z-head.z);if(reach<.2||reach>1.3){panel('팔을 앞으로 뻗어 주세요.\n트리거로 다시 측정');return;}profile.reach=reach;saveProfile();place();recalibrate=false;beginReady();voice?.say('setup_done',{show:showHudVoice,priority:'transition'});}
  else if(flow.phase==='ready')startCount();
}
for(let i=0;i<2;i++){
  controllers[i].addEventListener('selectstart',()=>{if(triggerAlignment||skipScene())return;menuInputs.select(i,true);if(menu?.view)menu.unlockAudio();else trigger();});
  controllers[i].addEventListener('selectend',()=>menuInputs.select(i,false));
}

function chartURL(id:string,level:Difficulty){
  const path=songs.find(item=>item.id===id)?.chartUrl[level];
  if(!path)throw new Error('선택한 난이도의 채보가 없습니다.');
  return new URL(path,document.baseURI);
}
async function loadChart(id:string,level:Difficulty){
  const url=chartURL(id,level).href;let pending=chartCache.get(url);
  if(!pending){
    pending=fetch(url,{cache:lobbyPrefetch.chartCache(url)}).then(response=>{if(!response.ok)throw new Error('채보를 읽지 못했습니다.');return response.json();}).then(readSongChart);
    chartCache.set(url,pending);
    void pending.catch(()=>{if(chartCache.get(url)===pending)chartCache.delete(url);});
  }
  const chart=await pending;
  if((chart.mode??'boxing')!==profile.mode||chart.songId!==id||chart.difficulty.id!==level)throw Error('선택한 곡과 채보가 일치하지 않습니다.');
  return chart;
}
function songCard(song:SongEntry,chart:Chart){
  const seconds=Math.round(song.duration);
  const subtitle=labels[chart.difficulty.id]+'   /   '+Math.round(chart.bpm)+' BPM';
  const detail=Math.floor(seconds/60)+'분 '+seconds%60+'초     ·     예상 '+estimateKcal(chart,profile.weight).toFixed(1)+' kcal';
  return flowStage.songCard(song.title,subtitle,detail);
}
async function loadMenuChart(id:string,level:Difficulty){
  const chart=await loadChart(id,level);
  const song=songs.find(entry=>entry.id===id);
  if(cinematic&&song)renderer.initTexture(songCard(song,chart).map);
  return chart;
}
function mirrorSelection(selected:Selection){
  for(const radio of controls.querySelectorAll<HTMLInputElement>('input[name=song]'))radio.checked=radio.value===selected.songId;
  for(const radio of controls.querySelectorAll<HTMLInputElement>('input[name=difficulty]'))radio.checked=radio.value===selected.difficulty;
}
function menuProfile():MenuSettings{
  const left=handTuning(0),right=handTuning(1);
  const [gloveX,gloveY,gloveZ]=left.angles,[rightGloveX,rightGloveY,rightGloveZ]=right.angles;
  const [glovePositionX,glovePositionY,glovePositionZ]=left.position,[rightGlovePositionX,rightGlovePositionY,rightGlovePositionZ]=right.position;
  return {...readPartnerSettings(profile),mode:profile.mode!,...swordSettings(profile),swordShell:profile.swordShell!,swordBead:profile.swordBead!,cutSfx:profile.cutSfx!,coach,...voiceSettings,musicVolume:profile.musicVolume,lobbyMusicEnabled:profile.lobbyMusicEnabled,hitVolume:profile.hitVolume,swordHitVolume:profile.swordHitVolume,flightLead:readFlightLead(profile.flightLead),mood,housing:choices.housing,contactMargin:profile.contactMargin!,environment:choices.venue,fx,art,gloveShape:profile.gloveShape!,hitSound:profile.hitSfx!,hitImpact:profile.hitImpact!,duckDepth:profile.duckDepth!,objectScale:profile.orbScale!,orbHeightCm:profile.orbHeightCm!,
    gloveX,gloveY,gloveZ,rightGloveX,rightGloveY,rightGloveZ,glovePositionX,glovePositionY,glovePositionZ,rightGlovePositionX,rightGlovePositionY,rightGlovePositionZ,
    separateHands:!!profile.separateHands,gloveSize:profile.gloveSize!,missCueEnabled:profile.missCueEnabled,
    offsetMs:profile.offsetMs,orbSpeed:profile.orbSpeed!,orbSpeedMode:profile.orbSpeedMode!,powerSpeed:readPowerSpeed(profile.powerSpeed),weight:profile.weight};
}
function gloveSettings(patch:Partial<MenuSettings>){
  for(const hand of [0,1]){
    const tuning=handTuning(hand),start=hand*3;
    const edits=(keys:typeof gloveAngleKeys|typeof glovePositionKeys,values:readonly number[])=>{
      const changes=keys.slice(start,start+3).map(key=>patch[key]);
      return changes.some(value=>value!==undefined)?changes.map((value,i)=>value??values[i]):undefined;
    };
    const angles=edits(gloveAngleKeys,tuning.angles),position=edits(glovePositionKeys,tuning.position);
    if(angles)profile[hand===0?'gloveAngles':'gloveRightAngles']=readGloveAngles(angles);
    if(position)profile[hand===0?'glovePosition':'gloveRightPosition']=readGlovePosition(position);
  }
  if(patch.separateHands!==undefined){
    if(patch.separateHands&&!profile.separateHands){
      const right=handTuning(1);
      profile.gloveRightAngles??=right.angles;profile.gloveRightPosition??=right.position;
    }
    profile.separateHands=patch.separateHands;
  }
  if(patch.gloveSize!==undefined)profile.gloveSize=readGloveSize(patch.gloveSize);
  glovePoseChanged();
}
function glovePoseChanged(){
  updateGloves();
  for(const history of [...blades,...trackedHands,...menuHistories,...practiceFists,...guardHistory,...skipFists])history.reset();
  staticContacts.clear();objects.gloves.reset();
}
function resetGlove(){
  Object.assign(profile,migrateGloveCalibration({}));
  gloveHand=0;
  glovePoseChanged();saveProfile();
}
function menuSettings(patch:Partial<MenuSettings>){
  if((Object.keys(partnerDefaults) as (keyof PartnerSettings)[]).some(key=>patch[key]!==undefined)){
    Object.assign(profile,readPartnerSettings({...profile,...patch}));
  }
  if(patch.partnerEnabled!==undefined||patch.partnerWho!==undefined||patch.partnerOutfit!==undefined){
    warmedArena=undefined;
    if(!profile.partnerEnabled)partner.stop();
    else if(flow.phase==='paused'||menu?.partnerPreview)void loadPartner();
    else prefetchPartner();
  }
  if(patch.voiceEnabled!==undefined||patch.voiceLanguage!==undefined||patch.voiceVolume!==undefined||patch.voiceDuck!==undefined){
    voiceSettings=readVoiceSettings({...voiceSettings,...patch});
    voice?.configure(coach,voiceSettings);
    if(renderer.xr.isPresenting)void preloadModeVoice(modeLifetime.signal);
  }
  if(patch.coach){
    coach=patch.coach;choices.coach=coach;voice?.configure(coach,voiceSettings);void ui?.setCoach?.(coach);void menu?.setCoach(coach);metrics.track(uiRoot,'ui');warmedArena=undefined;
    if(renderer.xr.isPresenting)void preloadModeVoice(modeLifetime.signal);
    const url=new URL(location.href);if(url.searchParams.has('coach')){url.searchParams.set('coach',coach);history.replaceState(null,'',url);}
  }
  if(bladeSettingKeys.some(key=>patch[key]!==undefined)){
    Object.assign(profile,swordSettings({...profile,...patch}));updateGloves();
    for(const blade of [...blades,...practiceBlades])blade.reset();
  }
  if(patch.swordSpread!==undefined)profile.swordSpread=swordSettings({...profile,...patch}).swordSpread;
  if(patch.flightLead!==undefined)profile.flightLead=readFlightLead(patch.flightLead);
  if(patch.environment!==undefined)selectEnvironment(patch.environment);
  if(patch.fx!==undefined)selectFx(patch.fx);
  if(patch.gloveShape){profile.gloveShape=patch.gloveShape;loadHandArt();}
  if(patch.art!==undefined)selectArt(patch.art);
  if(patch.mood)selectMood(patch.mood);
  if(patch.housing!==undefined)selectHousing(patch.housing);
  if(patch.swordShell!==undefined)selectSwordShell(patch.swordShell);
  if(patch.swordBlade!==undefined){
    profile.swordBlade=readBladeStyle(patch.swordBlade);
    const sword=residentObjects.get(modes.sword.objects);
    if(sword)setSwordBlade(sword,profile.swordBlade);
  }
  if(patch.swordBead!==undefined)selectSwordBead(patch.swordBead);
  if(patch.contactMargin!==undefined)profile.contactMargin=patch.contactMargin;
  if(patch.duckDepth!==undefined){engine?.setDuckDepth(patch.duckDepth,flightPreviewTime());profile.duckDepth=patch.duckDepth;}
  if(patch.hitImpact!==undefined){profile.hitImpact=patch.hitImpact;events.emit('hitImpact',{value:patch.hitImpact});}
  if(patch.hitSound!==undefined)chooseSound(patch.hitSound);
  if(patch.cutSfx!==undefined){
    profile.cutSfx=readCutSfx(patch.cutSfx);audio?.setCutSfx(profile.cutSfx);
  }
  if(patch.musicVolume!==undefined){
    profile.musicVolume=readVolumeSetting(patch.musicVolume);
    musicVolumeInput.value=String(profile.musicVolume);
    audio?.setMusicVolume(profile.musicVolume);
  }
  if(patch.lobbyMusicEnabled!==undefined)profile.lobbyMusicEnabled=patch.lobbyMusicEnabled;
  if(patch.lobbyMusicEnabled!==undefined||patch.musicVolume!==undefined)
    audio?.lobbyMusic.configure(profile.lobbyMusicEnabled,profile.musicVolume);
  const previousHitVolume=profile.hitVolume,previousSwordHitVolume=profile.swordHitVolume;
  if(patch.hitVolume!==undefined){
    profile.hitVolume=readVolumeSetting(patch.hitVolume);
    hitVolumeInput.value=String(profile.hitVolume);
    audio?.setHitVolume(profile.hitVolume);
  }
  if(patch.swordHitVolume!==undefined){
    profile.swordHitVolume=readVolumeSetting(patch.swordHitVolume);
    audio?.setSwordHitVolume(profile.swordHitVolume);
  }
  if(profile.hitVolume>0&&(patch.hitSound!==undefined||previousHitVolume!==profile.hitVolume))audio?.previewHit();
  if(profile.swordHitVolume>0&&(patch.cutSfx!==undefined||previousSwordHitVolume!==profile.swordHitVolume))audio?.previewCut();
  if(patch.missCueEnabled!==undefined&&patch.missCueEnabled!==profile.missCueEnabled){
    profile.missCueEnabled=patch.missCueEnabled;
    if(profile.missCueEnabled)void prepareAudio().previewMiss(profile.mode!).catch(()=>{});
    else audio?.stopMiss();
  }
  if(patch.objectScale!==undefined)chooseScale(patch.objectScale);
  if(patch.orbHeightCm!==undefined){
    const height=readOrbHeightCm(patch.orbHeightCm);
    engine?.setOrbHeight(height,flightPreviewTime());profile.orbHeightCm=height;
  }
  if(gloveSettingKeys.some(key=>patch[key]!==undefined))gloveSettings(patch);
  if(patch.offsetMs!==undefined){profile.offsetMs=patch.offsetMs;input('offsetMs').value=String(profile.offsetMs);}
  if(patch.orbSpeed!==undefined)profile.orbSpeed=readOrbSpeed(patch.orbSpeed);
  if(patch.powerSpeed!==undefined){profile.powerSpeed=readPowerSpeed(patch.powerSpeed);powerInput.value=String(profile.powerSpeed);}
  if(patch.orbSpeedMode!==undefined)profile.orbSpeedMode=readOrbSpeedMode(patch.orbSpeedMode);
  if(patch.orbSpeed!==undefined||patch.orbSpeedMode!==undefined)updateSpeedMode();
  if(patch.weight!==undefined){profile.weight=patch.weight;input('weight').value=patch.weight?String(patch.weight):'';}
  saveProfile();
}
let songPreviewEngaged=false,revealingLobby=false;
function ensureMenu(){
  if(menu)return menu;
  const favorites=cinematic?createFavorites():undefined;
  const instance=createMenu({scene:menuAnchor,eyeHeight:currentEye,get songs(){return menuSongs;},selectMode:selectMenuMode,loadChart:loadMenuChart,...(hiitLobby?{hiit:hiitLobby}:{}),
    lobbyHitsBlocked:()=>renderer.xr.isPresenting&&flow.state==='lobby'&&lobbyHitGuard.blocked,
    lobbyFrameGap:()=>renderer.xr.isPresenting&&flow.state==='lobby'&&lobbyHitGuard.gap,
    previewAvailable:()=>(flow.state==='lobby'||flow.state==='choices')&&isVisible()&&(!session||renderer.xr.isPresenting)
      &&(!revealingLobby||!profile.lobbyMusicEnabled||profile.musicVolume===0),
    previewPausedMusic:()=>{if(flow.state==='paused'&&isVisible()&&!resuming)audio?.previewPaused();},
    stopPausedMusicPreview:immediate=>audio?.stopPausedPreview(immediate),
    get audioContext(){return audio?.ctx;},get coachId(){return coach;},cue:cueMenu,musicScale:()=>{
      songPreviewEngaged=true;
      return voice?.diagnostics().playing?voiceDuckGain(voiceSettings.voiceDuck):1;
    },profile:menuProfile,inputs:()=>{
      if(triggerAlignment)return emptyMenuInputs;
      const inputs=menuInputs.read(renderer.xr.isPresenting);
      if(consumePress){
        if(!inputs.some(input=>input.trigger||input.buttonB))consumePress=false;
        return [];
      }
      return inputs;
    },
    haptic(hand,intensity,ms){menuHaptic.strength=intensity;menuHaptic.duration=ms;pulse(hand==='left'?'L':'R',menuHaptic);},
    ...(cinematic?{workout,favorites,lobbyChoices,changeLobbyChoice,
      modeSongs:(mode:GameMode)=>prepareSongList(mode).menuSongs,
      modeCaptions:(language:MenuSettings['voiceLanguage'])=>voice?.modeCaptions(language)??[],
      warmMenuTexture:uploadModePanel,
      warmCoach: async(root:T.Object3D,signal:AbortSignal)=>{
        if(flow.state!=='lobby')return;
        const lobbySignal=flow.signal;
        try{await warmScene(renderer,root,camera,scene,AbortSignal.any([signal,lobbySignal]),undefined,'lobby/coach-gpu');}
        catch(error){if(!lobbySignal.aborted||signal.aborted)throw error;}
      },
      lobbySelection:(selected:Selection|undefined)=>{lobbySelected=selected;refreshPrefetch();},
      unlocks:()=>recentUnlocks,
      recommend:(selected:Selection,allowed?:ReadonlySet<string>)=>
        recommendNext(songs,workout.progress,selected.songId,{...selected,allowed}),
      recommendSet:(selected:Selection,options:{allowed?:ReadonlySet<string>;skip?:ReadonlySet<string>})=>
        recommendSet(songs,workout.progress,selected.songId,{...selected,...options,favorites:favorites?.ids,
          windDown:workout.session.totals.seconds>=WIND_DOWN_SECONDS}),
      random:(selected:Selection,allowed?:ReadonlySet<string>)=>
        randomNext(songs,workout.progress,selected.songId,{...selected,favorites,allowed}),
    }:{}),
    records:{...records,best:(id,difficulty)=>cinematic?workout.best(id,difficulty,profile.mode):records.best(id,difficulty,profile.mode),addRun:run=>(recordWorkout?records:trialRecords).addRun(run)},
  });
  menu=instance;metrics.track(menu.root,'menu');
  menu.on('start',selected=>void startSelection(selected));
  menu.on('hiit',()=>void startHiit());
  menu.on('retry',selected=>void startSelection(selected,false,'loading_tip',true));
  menu.on('next',selected=>void startSelection(selected));
  menu.on('random',selected=>void startSelection(selected,false,'next_random'));
  menu.on('exit',()=>void exit());
  menu.on('postgame',view=>{
    move(view);
    if(view==='choices'){
      queueMenuVoice('next_song',.15,18,()=>menu?.view==='choices');
    }else if(view==='summary'){
      queueMenuVoice('session_result',0,8,()=>menu?.view==='summary');
    }
  });
  let announcedAward=0;
  menu.on('awardShown',award=>{
    if(!voice)return;
    const promoted=award.grade>1&&(award.level-1)%4===0;
    const token=++announcedAward,at=voice.time;
    voice.defer(promoted?'milestone_big':'milestone',at,{show:showMenuVoice,priority:'transition',expires:at+5,
      valid:()=>menu?.view==='unlock'&&announcedAward===token});
  });
  menu.on('rankStamp',()=>accents?.play('kick'));
  menu.on('reward',()=>accents?.play('reward'));
  menu.on('prompt',action=>{
    if(flow.state==='loadError'){if(action==='retry'&&selection)void startSelection(selection,false,'loading_tip',false,pendingConditions);else showSelect();return;}
    if(flow.state!=='setup')return;
    if(action==='measure'){
      readHead();const eye=standingSamples.percentile(head.y,.9,eyeSampleTime-1);
      if(eye<.9||eye>2.2){instance.showPrompt({title:'바닥 높이 확인',message:'똑바로 선 다음 눈높이를 다시 재세요.',actions:[['measure','눈높이 측정']]});return;}
      profile.height=Math.round(eye/.936*1000)/10;
      input('height').value=String(profile.height);
      const l=gripIndexFor(0),r=gripIndexFor(1);
      if((!profile.reach||recalibrate)&&l>=0&&r>=0&&grips[l].visible&&grips[r].visible){
        gripFist(l,0,fists[0]);gripFist(r,1,fists[1]);midpoint.copy(fists[0]).lerp(fists[1],.5);
        const reach=Math.hypot(midpoint.x-head.x,midpoint.z-head.z);
        if(reach>=.35&&reach<=1.3)profile.reach=reach;
      }
      placeOrigin(head.x,head.z);saveProfile();place();
      flow.setup='choice';voice?.clear();
      instance.showPrompt(handsPrompt);
    }else{
      remember('setup');recalibrate=false;
      void showSelect().then(()=>{
        if(action!=='hands'||instance.view!=='select')return;
        if(renderer.xr.isPresenting){instance.hide();openGloveGuide('settings');}
        else instance.showSettings('hands');
      });
    }
  });
  menu.on('restart',()=>{if(selection)void startSelection(selection,false,'loading_tip',true);});
  menu.on('align',()=>{if(flow.phase==='paused')requestHeightAlignment();});
  menu.on('resume',()=>void resumeGame());
  menu.on('toSelect',selected=>{
    void showSelect(flow.phase==='paused'&&selection?selection:selected);
  });
  menu.on('settingsChanged',menuSettings);
  menu.on('resetGlove',resetGlove);
  menu.on('triggerAlign',()=>{
    if(!renderer.xr.isPresenting){status.textContent='VR에서 컨트롤러를 움직여 맞출 수 있어요.';return;}
    const from=instance.view==='pause'?'pause':'settings';
    instance.hide();openGloveGuide(from,true);
  });
  menu.on('practice',()=>{if(!menuPunching){if(profile.mode==='sword')audio?.previewCut();else audio?.hit('PERFECT');}});
  menu.on('recalibrateGlove',()=>{
    if(!renderer.xr.isPresenting){status.textContent=profile.mode==='sword'?'검 탭에서 위치와 각도를 조정하세요.':'주먹 탭에서 위치와 각도를 조정하세요.';return;}
    const from=instance.view==='pause'?'pause':'settings';
    instance.hide();openGloveGuide(from);
  });
  return menu;
}
async function showSelect(selected=selection,primed=false){
  const quit=stopRun();
  if(cinematic){
    if(!lobbyBackdrop){
      menu?.hide();flowStage.clear();anchorFlow();
      const signal=flow.signal;
      try{await director.fade(1);signal.throwIfAborted();}catch(error){if(signal.aborted)return;throw error;}
    }
    setLobbyBackdrop(true);flowStage.clear();anchorFlow();flowStage.holdBackdrop();
  }else selectEnvironment(preferredEnvironment,false);
  selection=selected;
  if(selected)mirrorSelection(selected);
  setPhase('select');
  // Let the lobby music take the first turn. Song selection still previews on demand.
  revealingLobby=true;
  try{
    if(primed){menu?.revealLobby();refreshPrefetch();}
    else if(hiitLobby?.opened)menu?.showHiit();
    else menu?.showSelect(selected);
  }finally{revealingLobby=false;}
  anchorMenu=true;
  lobbyVoiceAt=(voice?.time??0)+1.2;
  if(cinematic)refreshLobbyCoach();
  if(quit)cueMenu('quit_early');
  announceDay();
}
function unfreeze(){if(pauseAt!==undefined){pausedTotal+=(audio?.ctx.currentTime??pauseAt)-pauseAt;pauseAt=undefined;}}
function stopRun(){
  hitDebug?.finish();
  goUntil=0;voice?.clear();
  const quit=!!engine&&!!chart&&!lastResult&&songTime>0;
  if(cinematic&&engine&&chart&&quit){
    const partial=engine.result(Math.min(songTime,chart.duration));
    partial.partial=true;
    void workout.save(partial,coach).catch(error=>{status.textContent=String(error);});
  }
  preparation?.abort();preparation=undefined;busy=false;audio?.stop();unfreeze();hideGloveGuide();alignmentRequested=false;rightAlignAt=-1;
  partner.stop();chart=undefined;engine=undefined;workoutCues=undefined;lastResult=undefined;songTime=-5;desktopBody.reset();
  haptics.clear();pauseButtons.fill(-2);
  return quit;
}
async function startSelection(selected:Selection,skipReady=false,introCue='loading_tip',retry=false,resolved?:SongConditions){
  if(busy||flow.state==='exit')return;
  const song=songs.find(s=>s.id===selected.songId);
  if(!song?.chartUrl[selected.difficulty])return;
  timingMark('song/start',{song:song.id});releaseHiit();
  menu?.stopAudioPreview();
  const quit=stopRun();
  busy=true;selection=selected;mirrorSelection(selected);setPhase('loading');
  lobbyPrefetch.cancel();
  const request=new AbortController();preparation=request;
  const signal=request.signal,check=()=>signal.throwIfAborted();
  if(!retry&&!resolved)choosePartner(true);
  const selectedChoices=lobbyChoices();
  const developerChoices=cinematic?selectedChoices:{...selectedChoices,venue:choices.venue==='random'?choices.venue:song.environment??preferredEnvironment};
  const conditions=resolved??resolveSongConditions(developerChoices,environments,availableCoaches,lastConditions[profile.mode!],retry);
  pendingConditions=conditions;
  const venue=environments.find(item=>item.id===conditions.venue)!;
  const warmLoadingCoach=cinematic&&!flowStage.loadingCoachIsWarm(conditions.coach);
  const cached=!!audio?.cached(song.audioUrl);
  const steps={chart:0,audio:0,venue:0,models:0,coach:0,voice:0,flight:0,picture:0,gpu:0};
  // Readiness weights keep the card moving while the independent requests overlap.
  const weights={chart:40,audio:140,venue:230,models:80,coach:90,voice:45,flight:50,picture:25,gpu:300};
  const completed:Partial<Record<keyof typeof steps,number>>={};
  let loadingSpokenUntil=0, loadingVoiceOpen=true;
  const loadingReadiness=()=>Object.keys(steps).reduce((sum,key)=>{
    const stage=key as keyof typeof steps;
    return sum+steps[stage]*weights[stage];
  },0)/1000;
  let started=0,revealLoading=noop;
  const progress=(key:keyof typeof steps,value=1)=>{
    if(signal.aborted)return;
    steps[key]=Math.max(steps[key],value);
    if(value===1&&completed[key]===undefined)completed[key]=Math.round(performance.now()-started);
    if(cinematic){
      flowStage.loading(loadingReadiness());
    }
  };

  try{
    if(cinematic){
      flowStage.holdLobby();
      anchorFlow();
      const fold=performance.now();
      await director.closeMenu(value=>menu?.fold(value));check();timingSpan('song/fold',fold);
    }
    menu?.hide();
    if(cinematic&&!lobbyBackdrop){await director.fade(1,retry?timing.retryFade:timing.fade);check();}
    setLobbyBackdrop(false);
    if(cinematic)flowStage.fade(1);
    mood=conditions.mood;scene.userData.mood=mood;
    coach=conditions.coach;
    applyHousing(conditions.housing);
    if(cinematic){
      anchorFlow();
      const random=(['venue','mood','coach'] as const).filter(key=>developerChoices[key]==='random'&&(key!=='mood'||!venue.fixedMood));
      flowStage.showLoading(song.title,labels[selected.difficulty]+'  ·  '+Math.round(song.bpm)+' BPM',{venue,mood,coach,random,mode:profile.mode});
      const card=()=>timingMark('song/card',{venue:venue.id,mood,coach,random});
      if(warmLoadingCoach){
        const reveal=flowStage.coverLoading();
        revealLoading=()=>{reveal();card();};
      }else card();
      await director.timeline.step(0,noop,false);check();
    }
    started=performance.now();

    const equipment=(async()=>{
      if(cinematic&&art==='new')await warmArt();
      check();
    })();
    const loadModels=equipment.then(loadPartner).then(()=>{
      check();timingSpan('song/models',started);progress('models');
    });
    const loadVenue=async()=>{
      const transfer=performance.now();
      venueModule??=await loadVenueModule();check();
      timingSpan('song/venue-module',transfer);
      const prepare=performance.now(),reused=venue.id===environment.id&&failedEnvironment!==environment;
      installEnvironment(venue.id);environment.setArt?.(art);environment.update(0,0,camera);updateFlowDaylight();progress('venue',.35);
      await environment.ready;check();timingSpan('song/venue-assets',prepare,{venue:venue.id,reused});progress('venue');
    };
    const prepareHud=async()=>{
      const hudStart=performance.now();
      if(failedUI&&ui===failedUI)selectUI(selectedUIId);
      const active=ensureHUD();
      await Promise.all([
        active.ready.catch(error=>{failedUI=active;throw error;}),
        active.setCoach?.(coach),
      ]);
      check();metrics.track(uiRoot,'ui');timingSpan('song/hud-ready',hudStart);
    };
    const loadCoach=(async()=>{
      await equipment;check();
      const stage=async()=>{
        await flowStage.setCoach(coach);check();
        if(warmLoadingCoach){
          await flowStage.warmLoadingCoach(renderer,camera,signal);
          check();revealLoading();
        }
      };
      await Promise.all([
        cinematic?stage():prepareHud(),
        menu?.setCoach(coach,cinematic&&choices.coach==='random',false),
      ]);
      check();timingSpan('song/coach',started);progress('coach');
    })();
    const arenaReady=Promise.all([loadModels,loadCoach]).then(()=>{check();return loadVenue();});
    const audioReady=audio!.load(song.audioUrl,signal,value=>progress('audio',value));
    const chartReady=loadChart(selected.songId,selected.difficulty).then(value=>{
      check();timingSpan('song/chart',started);progress('chart');
      return value;
    });
    const speakerReady=ensureVoice().then(speaker=>{check();speaker.configure(coach,voiceSettings);return speaker;});
    const loadVoice=(async()=>{
      const [speaker,loaded]=await Promise.all([speakerReady,chartReady]);check();
      workoutCues=new WorkoutVoiceCues(loaded);
      const earlyHits=loaded.notes.filter(note=>note.t<=11)
        .reduce((hits,note)=>hits+(note.k==='guard'?Math.min(note.count,1+Math.floor((11-note.t)/note.interval)):1),0);
      const earlyPraise=introVoice.filter((_,index)=>earlyHits>=[10,25,8][index]);
      await speaker.preload([...countSituations,...workoutCues.upcoming(0,7).filter(cue=>cue.startsWith('warn_')),
        ...earlyPraise],signal);check();
      timingSpan('song/voice',started);progress('voice');
    })();
    const sayOnLoadingCard=async()=>{
      if(!cinematic)return;
      const speaker=await speakerReady;
      const random=introCue==='next_random';
      if(!random)await new Promise<void>(resolve=>{
        const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
        const timer=setTimeout(done,1250);
        signal.addEventListener('abort',done,{once:true});
      });
      const available=()=>loadingVoiceOpen&&!signal.aborted&&(random||loadingReadiness()<.68);
      if(!available())return;
      const budget=random?3.5:4;
      await speaker.preload([introCue],signal,random?'auto':'low',budget);
      await loadCoach;
      if(!available()||!flowStage.loadingCard.root.visible)return;
      const valid=()=>!signal.aborted&&flow.state==='songIntro';
      if(speaker.say(introCue,{priority:random?'transition':'normal',requireAudio:true,valid,deadline:speaker.time+budget,
        show:caption=>{
          flowStage.showVoice(caption,'loading');
          loadingSpokenUntil=speaker.time+caption.duration;
        }})){
        if(measureVoice)performance.mark('voice3/loading-tip',{detail:{progress:flowStage.loadingCard.displayed,until:loadingSpokenUntil}});
      }
    };
    const loadingLine=sayOnLoadingCard().catch(noop);
    if(quit)void speakerReady.then(speaker=>speaker.say('quit_early',{show:showHudVoice})).catch(noop);
    const layoutReady=chartReady.then(async value=>{
      const flight=performance.now();
      const layout=cinematic?await flights.prepare(value,profile,standingStartEye(),signal):undefined;
      check();timingSpan('song/flight',flight);progress('flight');return layout;
    });
    // Picture delivery is independent of audio and flight preparation.
    void (cinematic?flowStage.loadingCard.preparePicture(coach,signal,profile.mode):Promise.resolve()).then(()=>progress('picture'));
    const [{GameEngine},loaded,layout]=await Promise.all([
      import('../game/engine'),chartReady,layoutReady,arenaReady,loadVoice,audioReady,
      audio!.prepareCutSamples(),
    ]);
    check();
    if(profile.partnerEnabled&&!partner.ready){await partner.loadBuffered();check();}
    partnerDanced=true;
    chart=loaded;engine=new GameEngine(loaded,profile,events,layout);
    if(profile.partnerEnabled)partner.bind(loaded);
    if(hitDebug)engine.trace=hitDebug.trace;
    if(introCue==='next_random')await loadingLine;
    loadingVoiceOpen=false;
    if(cinematic){
      if(loadingSpokenUntil>(voice?.time??0)&&!flow.skipRequested){
        // A slow load already started speaking with a reserved window. Finish the line on its card.
        await director.timeline.step(loadingSpokenUntil-(voice?.time??0),noop);check();
      }
      const needsWarm=needsArenaWarm();
      if(needsWarm){
        const fade=performance.now();
        await director.timeline.step(.14,p=>{
          flowStage.loadingCard.fade(1-p);flowStage.line(1-p);flowStage.progress(1,1-p,true);
        });check();
        flowStage.line(0);flowStage.progress(-1);
        await director.timeline.step(0,noop,false);check();
        timingMark('song/black');
        timingSpan('song/fade',fade);
        await prepareHud();
      }
      events.emit('reset',{count:loaded.notes.length,cutJudge:profile.cutJudge});panel('',false);
      objects.stage.update(0,0);
      if(needsWarm){
        const resources=await warmArena(signal,value=>progress('gpu',.88*value));
        const firstDraw=performance.now();
        await drawBehindFade(signal);check();
        // The rehearsal updates only visual pools. Start with pristine LOD,
        // rebound and particle histories, even after a retry with another chart.
        if(!objects.blades)objects.targets.reset(loaded.notes.length);
        warmedArena=resources;
        timingSpan('song/arena-draw',firstDraw);
      }
      check();progress('gpu');
      loadMetrics.push({song:song.id,cached,ms:Math.round(performance.now()-started),stages:completed});
      const card=songCard(song,loaded);
      if(!flowStage.loadingCard.root.visible){renderer.initTexture(card.map);flowStage.warmCount(renderer);}
      flowStage.showSong(card);
      const reveal=performance.now();
      await director.reveal(retry);check();timingSpan('song/reveal',reveal);
      lastConditions[profile.mode!]=conditions;pendingConditions=undefined;startCount(cached);timingMark('song/countdown');
    }else{
      lastConditions[profile.mode!]=conditions;pendingConditions=undefined;
      if(renderer.xr.isPresenting&&(!profile.height||recalibrate)){setPhase('height','똑바로 서서 트리거');voice?.say('setup_height',{show:showHudVoice,priority:'transition'});}
      else if(renderer.xr.isPresenting&&!profile.reach)setPhase('reach','양팔을 앞으로 쭉 뻗고 트리거');
      else if(skipReady&&!renderer.xr.isPresenting)startCount();
      else beginReady();
    }
  }catch(error){
    if(!signal.aborted){
      request.abort();
      if(cinematic){
        status.textContent=String(error);
        move('loadError');setLobbyBackdrop(true);flowStage.clear();anchorFlow();flowStage.holdBackdrop();
        menu?.showPrompt(loadErrorPrompt);anchorMenu=true;
      }else{void showSelect(selected);status.textContent=String(error);}
    }
  }finally{if(preparation===request){preparation=undefined;busy=false;}controlsState();}
}
function prepareAudio(){
  if(!audio){
    const skin=objects.createAudio();
    audio=new FlowMusic(skin,cinematic);voice?.attach(audio.ctx,audio.voiceDuck);
    void audio.prepareCutSamples()?.catch(()=>{});
    void audio.prepareMiss()?.catch(()=>{});
    audio.setHitSfx(profile.hitSfx!);
    if(profile.mode==='sword')audio.setCutSfx(profile.cutSfx!);
    audio.setMusicVolume(profile.musicVolume);audio.setHitVolume(profile.hitVolume);audio.setSwordHitVolume(profile.swordHitVolume);
    audio.lobbyMusic.configure(profile.lobbyMusicEnabled,profile.musicVolume);
    accents=new TransitionSound(audio.ctx);
  }
  return audio;
}
async function begin(useVR:boolean){
  if(busy||flow.active||(!cinematic&&!songs.length))return;
  const song=songs.find(s=>s.id===document.querySelector<HTMLInputElement>('input[name=song]:checked')?.value)??songs[0];
  const initial:Selection=song
    ? {songId:song.id,difficulty:nearestLevel({charts:song.chartUrl},difficulty())??song.difficulties[0]}
    : {songId:'',difficulty:'normal'};
  automatic=auto.checked||(cinematic&&!useVR);recordWorkout=useVR&&!automatic&&!legacyDirect;
  timingMark('entry/start',{xr:useVR});
  recentUnlocks=[];completedSongs=0;dayGreeting=true;busy=true;move('entering');
  const entrySignal=flow.signal;
  try{
    const xr=useVR?navigator.xr:undefined;
    if(useVR&&!xr)throw Error('HTTPS와 WebXR 지원 브라우저가 필요합니다.');
    // Request in the activation handler, before any asynchronous work.
    const xrStart=performance.now();
    const request=xr?.requestSession('immersive-vr',{requiredFeatures:['local-floor']});
    if(cinematic)flowStage.fade(1);
    const transport=prepareAudio();transport.setHitSfx(profile.hitSfx!);
    const resume=transport.ctx.resume(),instance=ensureMenu();instance.unlockAudio();
    transport.lobbyMusic.setPhase('entering');
    transport.lobbyMusic.setVisible(isVisible());
    transport.lobbyMusic.activate(cinematic);
    const lobbyTrack=useVR&&cinematic?transport.lobbyMusic.warmLobby():undefined;
    if(request){
      const opened=await request;timingSpan('entry/session-request',xrStart);if(entrySignal.aborted){await opened.end();return;}
      session=opened;session.addEventListener('visibilitychange',visibilityChanged);
      transport.lobbyMusic.setVisible(isVisible());
    }
    await Promise.all([resume,instance.ready,workout.begin(useVR)]);entrySignal.throwIfAborted();
    timingSpan('entry/session-audio-profile',xrStart);
    const returning=sessionSeen('opening');
    const historyGreeting=greeting(workout.progress);
    const welcome=returning&&historyGreeting==='greet_first'?'greet_return':historyGreeting;
    const openingVoice=ensureVoice().then(async speaker=>{
      if(entrySignal.aborted)return;
      speaker.configure(coach,voiceSettings);
      await Promise.all([speaker.preload([welcome],entrySignal),useVR&&cinematic?preloadModeVoice(modeLifetime.signal):undefined,
        useVR&&cinematic&&returning?speaker.preload([greetingTime(new Date())],entrySignal):undefined]);
    });
    void openingVoice.catch(noop);
    let lobbyAmbient:Promise<void>|undefined;
    if(cinematic){
      setLobbyBackdrop(true);
      if(useVR)lobbyAmbient=flowStage.prepareLobbyAmbient(choices.venue,renderer,entrySignal);
      await prepareEntry(entrySignal);
    }
    entrySignal.throwIfAborted();
    if(session&&useVR){
      const bind=performance.now();
      standingSamples.clear();liveEye=0;alignedEye=0;camera.position.set(0,0,0);camera.quaternion.identity();await renderer.xr.setSession(session);renderer.xr.setFoveation(1);
      pacing.bind(session);
      session.addEventListener('selectstart',triggerAlignmentInput);
      session.addEventListener('select',triggerAlignmentInput);
      session.addEventListener('selectend',triggerAlignmentInput);
      timingSpan('entry/session-bind',bind);anchorMenu=true;
      resetReference=renderer.xr.getReferenceSpace();resetReference?.addEventListener('reset',handleReferenceReset);
    }
    selection=initial;
    if(cinematic){
      const needsSetup=useVR&&(!sessionSeen('setup')||!profile.height||recalibrate);
      if(!needsSetup){
        instance.primeLobby(initial,hiitLobby?.opened);
        if(!entryLobbyWarmed){
          const firstDraw=performance.now();
          await drawBehindFade(entrySignal,true);
          timingSpan('entry/lobby-gpu',firstDraw);entryLobbyWarmed=true;
        }
      }
      if(useVR)void prepareModes().catch(noop);
      if(useVR){await director.timeline.step(timing.inputRelease,()=>{},false);entrySignal.throwIfAborted();}
      move('opening');const openingSignal=flow.signal;anchorFlow();
      const opening=performance.now();
      await director.opening(returning,()=>{
        if(flow.skipRequested)return 0;
        let seconds=0;
        voice?.say(welcome,{priority:'transition',valid:()=>flow.state==='opening'&&!flow.skipRequested,show:caption=>{
          flowStage.showVoice(caption,'call',profile.mode);seconds=caption.duration;
        }});
        return seconds;
      });openingSignal.throwIfAborted();remember('opening');
      timingSpan('entry/opening',opening,{fixedSeconds:(returning?timing.returning:timing.opening)*timing.greeting});
      if(needsSetup){
        flow.setup='height';move('setup');anchorMenu=true;
        instance.showPrompt(heightPrompt);
      }else{
        await Promise.all([lobbyAmbient,lobbyTrack]);
        openingSignal.throwIfAborted();
        if(useVR){modeNetworkAfter=performance.now()+3500;resumeLobbyNetwork=true;}
        showSelect(initial,true);
      }
    }else{
      move('lobby');busy=false;
      if(automatic||legacyDirect)await startSelection(initial,true);
      else {
        await showSelect(initial);
        voice?.say(welcome,{show:showMenuVoice,priority:'transition',valid:()=>menu?.view==='select'});
        remember('opening');
      }
    }
  }catch(error){
    if(!(error instanceof DOMException && error.name==='AbortError')){
      await exit();status.textContent=String(error);
      const note=document.querySelector('#landing-status');if(note)note.textContent=String(error);
    }
  }finally{busy=false;controlsState();}
}
function resetEntry(){
  if(!flow.active)return;
  if(flow.state!=='exit')move('exit');
  closeHiit();syncLandingMode(hiitLobby?.opened?'hiit':profile.mode!);
  stopRun();busy=false;menu?.hide();flowStage.clear();
  world.position.set(0,0,0);objectRoot.position.set(0,0,0);originX=originZ=0;
  if(cinematic)setLobbyBackdrop(true);else selectEnvironment(preferredEnvironment,false);move('landing');place();setPhase('select','곡을 고르고 시작하세요.');
  if(cinematic)void workout.end().then(summary=>refreshLanding(summary,workout.progress));
}
async function exit(){
  if(!flow.active||flow.state==='exit')return;
  menu?.stopAudioPreview();
  preparation?.abort();move('exit');closeHiit();voice?.clear();
  if(isVisible()){
    let duration=0;
    voice?.say('goodbye',{priority:'transition',show:caption=>{
      duration=caption.duration;
      if(cinematic){anchorFlow();flowStage.showVoice(caption,'call',profile.mode);}else showMenuVoice(caption);
    }});
    try{
      await director.fade(1,Math.max(timing.exit,duration));
      if(cinematic&&session){
        // Present black before the XR runtime tears down its framebuffer and the web recap is laid out.
        flowStage.clear();flowStage.fade(1);
        await director.timeline.step(.05,()=>{},false);
      }
    }catch{return;}
  }
  if(session){try{await session.end();}finally{resetEntry();}}else resetEntry();
}
vr.addEventListener('click',()=>void begin(true));desktop.addEventListener('click',()=>void begin(false));
$('recalibrate').addEventListener('click',()=>{recalibrate=true;status.textContent='다음 VR 시작에서 키와 리치를 다시 잽니다.';});
$('exit').addEventListener('click',()=>{if(flow.state==='hiit'){if(hiitShown)void leaveHiit();}else if(menu?.view==='select'||menu?.view==='hiit'||!menu||['exit','entering','opening','setup'].includes(flow.state))void exit();else showSelect();});
renderer.xr.addEventListener('sessionend',()=>{
  resetReference?.removeEventListener('reset',handleReferenceReset);resetReference=null;
  session?.removeEventListener('visibilitychange',visibilityChanged);
  session?.removeEventListener('selectstart',triggerAlignmentInput);
  session?.removeEventListener('select',triggerAlignmentInput);
  session?.removeEventListener('selectend',triggerAlignmentInput);
  session=null;pacing.end();resetEntry();resize();
  if(params.get('xrperf')==='1'){
    const container=document.querySelector('#landing .launch-actions');
    if(container){
      const report=container.querySelector('output.xr-report')??document.createElement('output');
      report.className='xr-report';report.textContent=xrReport(pacing.snapshot());
      report.toggleAttribute('hidden',!report.textContent);container.append(report);
    }
  }
});
type VibrationGamepad=Gamepad & {vibrationActuator?:{playEffect(type:string,options:{duration:number;strongMagnitude:number;weakMagnitude:number}):Promise<unknown>}};
const menuHaptic={strength:0,duration:0};
function rumble(hand:number,strength:number,duration:number){if(!strength)return;const sources=renderer.xr.getSession()?.inputSources;if(!sources?.length)return;for(let i=0;i<sources.length;i++)if(sources[i].handedness===(hand===0?'left':'right')){const pad=sources[i].gamepad as VibrationGamepad|undefined;try{if(typeof pad?.hapticActuators?.[0]?.pulse==='function')void pad.hapticActuators[0].pulse(strength,duration).catch(noop);else void pad?.vibrationActuator?.playEffect('dual-rumble',{duration,strongMagnitude:strength,weakMagnitude:strength}).catch(noop);}catch{/* unsupported actuator */}}}
const haptics=new HandHaptics(rumble);
function pulse(hand:Hand,pattern:HapticPattern){
  const h=hand==='L'?0:1;
  if(pattern.punch)haptics.hit(h,pattern,now());
  else if(pattern.repeat===2)haptics.wrong(h,pattern,now());
  else rumble(h,pattern.strength,pattern.duration);
}
function feedback(i:number,g:Grade,speed:number,recordSwing:boolean,hand?:Hand){
  if(!engine||!chart||g==='MISS')return;
  const n=chart.notes[i];if(!isHandNote(n))return;
  const x=engine.x(i)-engine.head.x;
  if(n.k==='slash')audio?.cut(g,punchPower(speed,profile.cutSpeed!)/100,x,hand??n.hand,false);
  else audio?.hit(g,speed/(2*readPowerSpeed(profile.powerSpeed)),x);
  if(n.k==='slash')pulse(hand??n.hand,objects.haptics[g]);
  else haptics.hit((hand??n.hand)==='L'?0:1,punchPulse(punchPower(speed,readPowerSpeed(profile.powerSpeed))/100,g),now());
  if(recordSwing)engine.swing(Math.max(0,songTime),speed);
}
const strikeAxis=new T.Vector3();
function aimedStrike(i:number,hand:Hand,vx:number,vy:number,vz:number,sampleTime=engine!.time,peakSpeed=Math.hypot(vx,vy,vz)){
  const e=engine!,n=e.chart.notes[i];
  if(n.k!=='punch')return null;
  const cx=e.x(i,sampleTime),cy=e.y(i,sampleTime),z=e.z(i,sampleTime);
  const radius=e.radiusAt(i);
  // A simulated fist still has to reach the same playable area shown by the orb.
  if(z<windowStart(e.reach,radius,e.beatAt(i))-1e-9)return null;
  const r=coreFaceDepth(radius);strikeAxis.set(-vx,-vy,-vz).normalize().multiplyScalar(r);
  const result=e.strike(i,hand,r+e.fistRadius,vx,vy,vz,now(),z,strikeAxis.x,strikeAxis.y,strikeAxis.z,cx,cy,e.head,undefined,sampleTime,peakSpeed);
  if(result===-1)pulse(hand,objects.haptics.deflect);
  else if(result!==null)feedback(i,grade(timedPunchScore(sampleTime-n.t)),peakSpeed,true,hand);
  return result;
}
const automaticHit=(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>{if(automatic&&!miss){const n=chart!.notes[i];if(n.k==='slash'){const hit=engine!.syntheticCut(i,n.hand,now());if(hit&&hit!==-1)feedback(i,hit.grade,hit.speed,true,n.hand);}else if(n.k==='punch')aimedStrike(i,n.hand,vx,vy,vz,n.t,readPowerSpeed(profile.powerSpeed));}else engine!.break(i,score,vx,vy,vz,now(),miss);};
function keyboard(hand:Hand,wrong=false,speed=Number(input('testSpeed').value),angle=Number(input('testAngle').value)){
  if(flow.phase!=='playing'||!engine||!chart||automatic||renderer.xr.isPresenting&&!legacyDirect)return;let nearest=-1,dist=Infinity;for(let i=engine.first;i<chart.notes.length;i++){if(songTime<engine.appearAt(i))break;const n=chart.notes[i];if(!isHandNote(n))continue;const z=engine.z(i),distance=Math.abs(z-engine.beatAt(i));if(!engine.states[i]&&n.hand===hand&&distance<dist){nearest=i;dist=distance;}}
  if(nearest<0)return null;const note=chart.notes[nearest];if(note.k==='slash'){const hit=engine.syntheticCut(nearest,wrong?(hand==='R'?'L':'R'):hand,now(),speed,engine.time);if(hit&&hit!==-1)feedback(nearest,hit.grade,hit.speed,true,hand);return hit;}if(note.k!=='punch')return null;
  // Each key press represents a fresh swing after withdrawing the virtual hand.
  engine.contacts[nearest*2+Number(hand==='R')]=0;
  const [vx,vy,vz]=aimedStrikeDirection(wrong?'F':note.dir,wrong?0:angle);
  return aimedStrike(nearest,hand,vx*speed,vy*speed,vz*speed,engine.time);
}
const canvas=renderer.domElement;
let pointerDown=false;
canvas.addEventListener('pointermove',e=>menuInputs.aim(e,canvas));
function releaseDesktopPointer(){pointerDown=false;menuInputs.desktop.pointerHeld=false;}
canvas.addEventListener('pointerleave',()=>{releaseDesktopPointer();menuInputs.leave();});
canvas.addEventListener('pointercancel',releaseDesktopPointer);
canvas.addEventListener('lostpointercapture',releaseDesktopPointer);
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  pointerDown=true;menuInputs.aim(e,canvas);menu?.unlockAudio();
  if(menu?.view){menuInputs.desktop.pointerHeld=true;canvas.setPointerCapture(e.pointerId);}
});
canvas.addEventListener('pointerup',e=>{
  if(e.button!==0||!pointerDown)return;
  releaseDesktopPointer();menuInputs.aim(e,canvas);
  if(skipScene())return;
  if(menu?.view)menuInputs.desktop.trigger=true;
  else if(!renderer.xr.isPresenting)trigger();
});
canvas.addEventListener('wheel',e=>{if(menu?.view&&!renderer.xr.isPresenting){e.preventDefault();menuInputs.wheel(e);}}, {passive:false});
window.addEventListener('keydown',e=>{
  if(/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)||renderer.xr.isPresenting)return;
  if(!e.repeat&&flow.active&&['Space','Enter','KeyF','KeyJ'].includes(e.code)&&skipScene()){e.preventDefault();return;}
  if(!e.repeat&&e.code==='Escape'){
    e.preventDefault();menu?.unlockAudio();
    if(menu?.view==='pause')void resumeGame();
    else if(menu?.view==='settings')showSelect(menu.selected);
    else if(menu?.view==='select'){if(!menu.backToSongs())void exit();}
    else if(menu?.view==='hiit')void exit();
    else if(flow.state==='hiit')void leaveHiit();
    else if(menu?.view==='results')showSelect();
    else if(flow.phase==='playing'||flow.phase==='countdown')pauseGame();
    else if(flow.state==='opening'){skipScene();}
    else if(flow.state==='setup'&&cinematic)void exit();
    else if(flow.active&&flow.state!=='exit'&&flow.state!=='entering')showSelect();
    return;
  }
  if(menu?.view){
    if(!e.altKey&&!e.metaKey&&!e.ctrlKey&&menu.lobbyKey(e.code,e.repeat)){e.preventDefault();return;}
    if(!e.repeat&&(e.code==='Digit1'||e.code==='Digit2')){
      e.preventDefault();menu.unlockAudio();
      const hand=e.code==='Digit1'?'left':'right';
      for(const target of menu.punchTargets())if(!target.hand||target.hand===hand){hitMenuTarget(target,hand,now(),0,0,-4.5);break;}
    }
    return;
  }
  if(!e.repeat&&e.code==='Enter'&&flow.phase==='ready'){e.preventDefault();trigger();return;}
  if(flow.phase!=='playing')return;
  if(desktopBody.key(e.code,true,songTime)){e.preventDefault();return;}
  if(!e.repeat&&(e.code==='KeyF'||e.code==='KeyJ')){e.preventDefault();keyboard(e.code==='KeyF'?'L':'R',e.shiftKey);}
});
window.addEventListener('keyup',e=>{desktopBody.key(e.code,false,songTime);});window.addEventListener('blur',()=>desktopBody.reset());

function refreshPanel(){if(flow.phase==='ready'){const text=readyText();status.textContent=text;panel(text);}}
function skipScene(){
  if(!cinematic||triggerAlignment)return false;
  if(flow.state==='results'){
    if(resultAge>=timing.results)return false;
    resultAge=timing.results;consumePress=true;punchAfter=performance.now()+timing.inputRelease*1000;menu?.finishTally();return true;
  }
  const skipped=flow.skip();
  if(skipped&&flow.state==='opening')audio?.lobbyMusic.skipOpening();
  return skipped;
}
async function finish(){
  if(!chart||!engine||!menu||flow.state!=='playing')return;
  const duration=Math.min(chart.duration,testDuration||chart.duration,songTime);
  move('finish');const signal=flow.signal;voice?.clear();
  audio?.stopMiss();
  if(cinematic){if(!tailFading)audio?.fade(timing.finish*.7);}else audio?.stop();
  engine.hud(duration);lastResult=engine.result(duration);
  if(hitDebug){hitDebug.finish();lastResult.hitSummary=hitDebug.summary;}
  const saved=cinematic?await workout.save(lastResult,coach):undefined;
  if(signal.aborted)return;
  recentUnlocks=saved?.unlocked??[];
  const receipt=saved?.receipt??(recordWorkout?records:trialRecords).addRun(runFromResult(lastResult));
  let finishCaption:VoiceCaption|undefined;
  if(!lastResult.partial)completedSongs++;
  const completion=lastResult.partial?'quit_early':finishSituation(lastResult.rank);
  if(cinematic){
    void prepareArtwork(recentUnlocks);
    anchorFlow();voice?.say(completion,{priority:'transition',show:caption=>{finishCaption=caption;flowStage.showVoice(caption,'finish');}});
    const nextFrame=()=>new Promise<void>((resolve,reject)=>{
      signal.throwIfAborted();
      const abort=()=>reject(signal.reason);
      const ready=()=>{signal.removeEventListener('abort',abort);resolve();};
      signal.addEventListener('abort',abort,{once:true});
      if(session)session.requestAnimationFrame(ready);else requestAnimationFrame(ready);
    });
    const upload=async(texture:T.Texture)=>{
      await nextFrame();signal.throwIfAborted();renderer.initTexture(texture);
      await nextFrame();signal.throwIfAborted();
    };
    const panels=menu,result=lastResult;
    try{
      await director.finish();
      // Keep the finished frame black while the reward and results textures are uploaded.
      await nextFrame();signal.throwIfAborted();
      await panels.prepareResults(result,receipt,upload,signal);
    }catch(error){if(signal.aborted)return;throw error;}
  }
  if(signal.aborted)return;
  audio?.stop();resultAge=0;
  menu.showResults(lastResult,chart.songId,chart.difficulty.id,receipt);anchorMenu=true;setPhase('results');
  if(cinematic)flowStage.clear();
  events.emit('results',{result:lastResult,time:now(),menu:true});
  if(finishCaption?.playing())showMenuVoice(finishCaption);
  else if(!cinematic)voice?.say(completion,{show:showMenuVoice,priority:'transition',valid:()=>menu?.view==='results'});
  if(!lastResult.partial){
    const postgame=()=>['results','unlock','choices'].includes(menu?.view??'');
    const water=completedSongs%3===0;
    if(water)queueMenuVoice('water_break',.4,12,postgame);
    if(receipt.isNewBest)queueMenuVoice('new_record',water?6.5:.6,9,postgame);
    const full=lastResult.counts.MISS===0&&lastResult.maxCombo>0;
    if(full)queueMenuVoice('full_combo',water?12.6:receipt.isNewBest?6.7:.8,8,postgame);
    if(completedSongs%4===0)queueMenuVoice('signature',full?13:receipt.isNewBest?7:2,8,postgame);
  }
}

function isVisible(){return !document.hidden&&(!session||session.visibilityState==='visible');}
function visibilityChanged(){
  pacing.interrupt();
  const visible=isVisible();
  audio?.lobbyMusic.setVisible(visible);
  if(hiitShown)hiitRoom?.visible(visible);
  if(visible)return;
  cancelTriggerHold();
  menu?.stopAudioPreview(true);
  audio?.lobbyMusic.setPreview(false);
  if(flow.state==='exit'){if(session)void session.end().catch(noop);else resetEntry();return;}
  if(flow.state==='paused'&&resuming){
    director.timeline.cancel();flowStage.cardFade(0);menu?.showPause();anchorMenu=true;return;
  }
  pauseGame();
}
document.addEventListener('visibilitychange',visibilityChanged);
function pauseGame(){
  if((flow.phase!=='playing'&&flow.phase!=='countdown')||!audio||!menu)return;
  pausedFrom=flow.phase;pauseAt=audio.ctx.currentTime;audio.pause();haptics.clear(false);songTime=audio.time(profile.offsetMs);
  engine?.motionCalories?.interrupt(audio.time(0));
  desktopBody.reset();voice?.clear();anchorMenu=true;menu.showPause();setPhase('paused');
  if(isVisible())voice?.say('pause',{show:showMenuVoice,priority:'transition',valid:()=>flow.phase==='paused'});
  if(cinematic){flowStage.clear();void director.fade(.42,timing.pause).catch(noop);}
}
let syncBodyAfterPause=false;
async function resumeGame(){
  if(flow.phase!=='paused'||!audio||!isVisible()||resuming)return;
  resuming=true;
  menu?.stopAudioPreview();
  try{
    await audio.ctx.resume();
    if(flow.phase!=='paused'||!isVisible())return;
    if(cinematic){await director.closeMenu(k=>menu?.fold(k));if(flow.state!=='paused'||!isVisible()){menu?.fold(1);return;}}
    menu?.hide();
    if(cinematic){
      const signal=flow.signal,beat=60/(chart?.bpm??120);anchorFlow();
      for(let count=timing.resumeBeats;count>0;count--){
        accents?.play('kick');flowStage.title(String(count));
        await director.timeline.step(beat,p=>flowStage.cardFade(1-p*.45));signal.throwIfAborted();
        if(!isVisible()){flowStage.cardFade(0);menu?.showPause();return;}
      }
      flowStage.clear();
    }
    audio.resume();unfreeze();warmedVoiceWindow=-Infinity;
    for(let hand=0;hand<2;hand++){blades[hand].reset();trackedHands[hand].reset();guardHistory[hand].reset();swingReady[hand]=true;swingIndex[hand]=-1;}
    syncBodyAfterPause=true;pauseButtons.fill(-2);
    setPhase(pausedFrom,pausedFrom==='countdown'?String(Math.max(0,lastCount)):automatic?'자동 플레이':'');
    if(pausedFrom==='countdown')scheduleCount();
    else {movedAt=songTime;idleChecked=false;cuePlay('resume','transition');}
  }catch(error){if(flow.state==='paused'&&!(error instanceof DOMException&&error.name==='AbortError'))status.textContent=String(error);}
  finally{resuming=false;}
}
function pauseControls(time:number){
  if(!session||menu?.view||(flow.phase!=='playing'&&flow.phase!=='countdown'))return;
  for(let hand=0;hand<2;hand++){
    const index=gripIndexFor(hand),source=index<0?undefined:controllers[index].userData.source as XRInputSource;
    if(!source?.gamepad?.buttons[5]?.pressed){pauseButtons[hand]=-1;continue;}
    if(pauseButtons[hand]===-1)pauseButtons[hand]=time;
    else if(pauseButtons[hand]>=0&&time-pauseButtons[hand]>=.6){pauseGame();return;}
  }
}

function alignControls(time:number){
  if(!session||flow.phase!=='playing'||menu?.view){rightAlignAt=-1;return;}
  const slot=gripIndexFor(1),source=slot<0?undefined:controllers[slot].userData.source as XRInputSource;
  if(!source?.gamepad?.buttons[3]?.pressed){rightAlignAt=-1;return;}
  if(rightAlignAt===-1)rightAlignAt=time;
  else if(rightAlignAt>=0&&time-rightAlignAt>=.5){rightAlignAt=-2;requestHeightAlignment();}
}

function openGloveGuide(from:NonNullable<typeof gloveGuideFrom>,align=false){
  gloveGuideFrom=from;gloveItem=align?2:0;gloveHand=0;
  gloveNextDown=gloveBackDown=true;gloveStickDirection=0;gloveRepeatAt=0;
  readHead();frontDirection(menuForward,renderer.xr.getCamera());
  gloveGuide.place(head,menuForward);
  if(align){
    triggerAlignment={sword:profile.mode==='sword',notice:''};
    triggerAlignGuide.mesh.position.copy(gloveGuide.mesh.position);
    triggerAlignGuide.mesh.rotation.copy(gloveGuide.mesh.rotation);
    triggerAlignGuide.mesh.visible=true;
    triggerAlignGuide.draw(triggerAlignment.sword,gloveItem,-1,false,'');
  }else{
    gloveGuide.mesh.visible=true;
    gloveGuide.draw(menuProfile(),gloveItem,gloveHand,from==='ready');
  }
}
function hideGloveGuide(){
  cancelTriggerHold();triggerAlignment=undefined;triggerAlignGuide.mesh.visible=false;
  gloveGuideFrom=undefined;gloveGuide.mesh.visible=false;
  for(const outline of controllerOutlines)outline.root.visible=false;
}
function finishGloveGuide(){
  const from=gloveGuideFrom;
  hideGloveGuide();
  if(from==='ready'){startCount();return;}
  consumePress=true;anchorMenu=true;
  if(from==='pause')menu?.showPause('hands');
  else menu?.showSettings('hands');
}
function horizontalStick(pad:Gamepad|null|undefined,deadzone:number){
  const x=pad?.axes[2]??pad?.axes[0]??0,y=pad?.axes[3]??pad?.axes[1]??0;
  return Math.abs(x)>=deadzone&&Math.abs(x)>Math.abs(y)?Math.sign(x):0;
}
function cancelTriggerHold(){
  const hold=triggerAlignment?.hold;
  if(!hold||!triggerAlignment)return;
  triggerAlignment.hold=undefined;
  grips[hold.slot].add(hold.root);updateGloves();
}
function bladeAlignmentPatch({angles:[bladeAngleX,bladeAngleY,bladeAngleZ],offset:[bladeOffsetX,bladeOffsetY,bladeOffsetZ]}:BladePose){
  return {bladeAngleX,bladeAngleY,bladeAngleZ,bladeOffsetX,bladeOffsetY,bladeOffsetZ};
}
function triggerAlignmentInput(event:XRInputSourceEvent){
  const alignment=triggerAlignment;
  if(!alignment)return;
  const source=event.inputSource;
  if(source.handedness!=='left'&&source.handedness!=='right')return;
  const hand=source.handedness==='left'?0:1,slot=gripIndexFor(hand);
  if(slot<0||gripSource(hand)!==source)return;
  const hold=alignment.hold;
  // An interrupted action fires selectend without select.
  if(event.type==='select'){if(hold?.slot===slot)hold.completed=true;return;}
  const grip=grips[slot],space=renderer.xr.getReferenceSpace();
  const eventPose=grip.visible&&isVisible()&&space&&source.gripSpace&&event.frame.getPose(source.gripSpace,space);
  const tracked=eventPose&&(emulatedXR||!eventPose.emulatedPosition);
  if(event.type==='selectstart'){
    const root=objects.gloves.roots[hand];
    if(hold||!tracked||root.parent!==grip)return;
    gripFist(slot,hand,frozenKnuckles);
    scene.attach(root);
    alignment.hold={hand,slot,root,pressedAt:event.timeStamp,lost:false,completed:false};
    pulse(hand===0?'L':'R',alignmentTick);
    return;
  }
  if(hold?.slot!==slot)return;
  pulse(hand===0?'L':'R',alignmentTick);
  if(!hold.completed||hold.lost||!tracked||event.timeStamp-hold.pressedAt<150){cancelTriggerHold();return;}

  const inverse=grip.getWorldQuaternion(new T.Quaternion()).invert();
  const rotation=hold.root.getWorldQuaternion(new T.Quaternion()).premultiply(inverse);
  const position=grip.worldToLocal(hold.root.getWorldPosition(new T.Vector3()));
  alignment.hold=undefined;grip.add(hold.root);
  if(alignment.sword){
    const previous=currentBlade(),pose=glovePoses[hand];
    // Express the frozen blade in the glove frame at release. Blade offsets are in unscaled metres.
    bladeFrame(hand,previous,bladeRotation,bladeOffset);
    bladeOffset.applyQuaternion(rotation).add(position).sub(pose.position);
    inverse.copy(pose.rotation).invert();
    const result=solveBladeCalibration(hand,bladeRotation.premultiply(rotation).premultiply(inverse),bladeOffset.applyQuaternion(inverse),previous);
    alignment.undo=()=>menuSettings(bladeAlignmentPatch(previous));
    alignment.notice=result.clamped?'limit':'saved';
    menuSettings(bladeAlignmentPatch(result));
  }else{
    const {gloveAngles,gloveRightAngles,glovePosition,gloveRightPosition,gloveLeft,gloveRight,separateHands,gloveLegacyAxes}=profile;
    const result=solveGloveCalibration(hand,rotation.multiply(gloveNeutral[hand]),position,glovePoses[hand].base,
      !!gloveLegacyAxes,handTuning(hand).angles);
    alignment.undo=()=>{
      Object.assign(profile,{gloveAngles,gloveRightAngles,glovePosition,gloveRightPosition,gloveLeft,gloveRight,separateHands,gloveLegacyAxes});
      glovePoseChanged();saveProfile();
    };
    alignment.notice=result.clamped?'limit':'saved';
    profile.gloveAngles=result.angles;
    profile.glovePosition=hand===0?result.position:mirrorGlovePosition(result.position);
    if(separateHands){
      profile.gloveRightAngles=result.angles;
      profile.gloveRightPosition=mirrorGlovePosition(profile.glovePosition);
    }
    glovePoseChanged();saveProfile();
  }
}
function gloveGuideControls(time:number){
  if(!gloveGuideFrom)return;
  const left=gripSource(0)?.gamepad,right=gripSource(1)?.gamepad;
  const next=!!(left?.buttons[4]?.pressed||right?.buttons[4]?.pressed);
  const back=!!(left?.buttons[5]?.pressed||right?.buttons[5]?.pressed);
  if(back&&!gloveBackDown&&gloveGuideFrom!=='ready'){finishGloveGuide();return;}
  gloveBackDown=back;
  const alignment=triggerAlignment;
  if(alignment){
    const hold=alignment.hold;
    if(hold&&!grips[hold.slot].visible)hold.lost=true;
    const deadzone=gloveStickDirection ? .35 : .55;
    const direction=horizontalStick(right,deadzone)||horizontalStick(left,deadzone);
    if(direction&&direction!==gloveStickDirection)gloveItem=Math.max(0,Math.min(2,gloveItem+direction));
    gloveStickDirection=direction;
    if(next&&!gloveNextDown){
      if(gloveItem===2){finishGloveGuide();return;}
      if(!hold){
        if(gloveItem===1){
          if(alignment.sword)menuSettings(resetBladeSettings());else resetGlove();
        }else{alignment.undo?.();alignment.undo=undefined;}
        alignment.notice='';
      }
    }
    gloveNextDown=next;
    triggerAlignGuide.draw(alignment.sword,gloveItem,hold?.hand??-1,!!alignment.undo,alignment.notice);
    return;
  }
  const settings=menuProfile();
  const handDirection=horizontalStick(left,.55);
  if(profile.separateHands&&handDirection)gloveHand=handDirection>0?1:0;
  const rows=gloveCalibrationRows(settings,gloveHand);
  if(next&&!gloveNextDown){gloveItem=(gloveItem+1)%rows.length;gloveRepeatAt=Infinity;}
  gloveNextDown=next;
  const direction=horizontalStick(right,gloveStickDirection ? .35 : .55);
  if(!direction)gloveStickDirection=0;
  else if(direction!==gloveStickDirection||time>=gloveRepeatAt){
    const row=rows[gloveItem];
    const first=direction!==gloveStickDirection;
    gloveStickDirection=direction;
    gloveRepeatAt=gloveItem<6?time+(first?300:85):Infinity;
    if('step' in row){
      const patch=row.step(settings,direction);
      if(Object.keys(patch).length)menuSettings(patch);
    }else resetGlove();
  }
  gloveGuide.draw(menuProfile(),gloveItem,gloveHand,gloveGuideFrom==='ready');
}
function updatePractice(time:number){
  const view=renderer.xr.isPresenting?renderer.xr.getCamera():camera;view.getWorldDirection(practiceFront);
  if(!practicePlaced){
    frontDirection(menuForward,view);
    const depth=Math.max(.70,(profile.reach||.68)+.16),yawX=menuForward.x,yawZ=menuForward.z,yawLength=Math.hypot(yawX,yawZ)||1;
    practiceAnchor.copy(head);practiceOrb.set(head.x+yawX/yawLength*depth,head.y-.50,head.z+yawZ/yawLength*depth);practicePlaced=true;
  }
  const radius=orbRadius(profile.orbScale);
  for(let h=0;h<2;h++){
    const index=gripIndexFor(h),v=practiceFists[h],hand=h===0?'L':'R';
    if(objects.blades){
      if(samplePracticeBlade(h,index,time)&&time>=practiceAt&&slicePractice(h,practiceOrb,profile.orbScale!,time))practiceAt=time+.6;
      continue;
    }
    if(index<0||!grips[index].visible){v.reset();objects.gloves.sample(hand,0,0,0,0,time,false);continue;}
    const f=gripFist(index,h,fists[h]);
    v.sample(f.x,f.y,f.z,time);
    const speed=Math.hypot(v.vx,v.vy,v.vz);
    objects.gloves.sample(hand,f.x-originX,f.y,f.z-originZ,speed,time,true);
    if(time>=practiceAt&&stationaryStrike(v,practiceOrb,radius,hand,0,time)&&
      speed>=1.2&&v.vx*practiceFront.x+v.vy*practiceFront.y+v.vz*practiceFront.z>=speed*.57){
      practiceAt=time+.6;
      objects.targets.hit(practiceOrb.x-originX,practiceOrb.y,practiceOrb.z-originZ,v.vx,v.vy,v.vz,hand,'PERFECT',time,0,false,'#ffd66b');
      objects.gloves.hit(hand,time);audio?.hit('PERFECT',speed/(2*profile.maxSpeed));pulse(hand,objects.haptics.GREAT);
    }
  }
}

function syncMenuView(view:T.Camera){
  const active=menu?.view??null;
  if(active!==shownMenu){
    shownMenu=active;menuRespawn.clear();staticContacts.clear();for(const history of menuHistories)history.reset();
    for(const blade of practiceBlades)blade.reset();
    if(flow.state==='lobby')lobbyHitGuard.resetContacts();
    objects.targets.setScale(active?1:profile.orbScale!);
    if(!renderer.xr.isPresenting)camera.rotation.x=active?cinematic?-.174:-.15:0;
  }
  if(active&&anchorMenu&&isVisible()){
    anchorMenu=false;readHead();menuHead.copy(head);menuAnchor.position.set(head.x,0,head.z);
    frontDirection(menuForward,view);
    menuAnchor.rotation.y=Math.atan2(-menuForward.x,-menuForward.z);menuAnchor.updateMatrixWorld(true);
  }
  uiRoot.visible=!active&&!gloveGuideFrom&&flow.state!=='songIntro'&&flow.phase!=='loading'&&flow.phase!=='paused'&&flow.phase!=='results';
  powerDisplay.update(now(),engine?.eye??profileEye(),selectedUIId,
    !active&&flow.phase==='playing'&&selectedUIId!=='screen',false);

}
function hitMenuTarget(target:PunchTarget,hand:MenuHand,time:number,vx:number,vy:number,vz:number){
  if(!menu?.view||(menuRespawn.get(target.id)??-1)>time||(target.hand&&target.hand!==hand))return;
  menuRespawn.set(target.id,time+.6);
  menuOrbPosition.copy(target.position);menuAnchor.localToWorld(menuOrbPosition).sub(objectRoot.position);
  const fist=hand==='left'?'L':'R';
  objects.targets.hit(menuOrbPosition.x,menuOrbPosition.y,menuOrbPosition.z,vx,vy,vz,fist,'PERFECT',time,0,false,'#ffd66b');
  objects.gloves.hit(fist,time);pulse(fist,objects.haptics.GREAT);audio?.hit('PERFECT',Math.hypot(vx,vy,vz)/(2*profile.maxSpeed));
  menuPunching=true;try{menu.punch(target.id,hand);}finally{menuPunching=false;}
}
const staticNormal=new T.Vector3(),staticAxis=new T.Vector3();
const recoilNow=new T.Vector3(),recoilThen=new T.Vector3();
function sampleRecoil(index:number,time:number,previousTime:number){
  recoilNow.set(0,0,0);recoilThen.set(0,0,0);
  if(profile.housing!=='core')return;
  objects.targets.recoil?.(index,time,recoilNow);
  objects.targets.recoil?.(index,previousTime,recoilThen);
}
const staticContacts=new Map<number,boolean>();
function stationaryStrike(v:FistHistory,center:T.Vector3,radius:number,hand:Hand,index:number,time:number){
  sampleRecoil(index,time,v.previousTime);
  const x=(v.hasPrevious?v.px:v.x)-center.x-recoilThen.x;
  const y=(v.hasPrevious?v.py:v.y)-center.y-recoilThen.y;
  const z=(v.hasPrevious?v.pz:v.z)-center.z-recoilThen.z;
  const dx=v.x-center.x-recoilNow.x-x,dy=v.y-center.y-recoilNow.y-y,dz=v.z-center.z-recoilNow.z-z;
  // A stationary menu target has no approach window. Zero sits inside this synthetic one.
  const reference=index>=32?menuHead:practiceAnchor;
  openingAxis('F',reference.x-center.x-recoilNow.x,reference.y-center.y-recoilNow.y,reference.z-center.z-recoilNow.z,staticAxis);
  const fist=fistRadius(gloveHeight(),profile.gloveSize);
  const t=sweepContact(x,y,z,dx,dy,dz,0,0,0,radius,0,staticAxis,fist);
  const key=index*2+Number(hand==='R');
  if(t===null){staticContacts.delete(key);return false;}
  const previous=staticContacts.get(key);
  if(previous!==undefined&&v.hasPrevious&&Math.hypot(x,y,z)<=radius+fist+.00001)return previous;
  staticNormal.set(x+t*dx,y+t*dy,z+t*dz);
  recoilThen.lerp(recoilNow,t);
  openingAxis('F',reference.x-center.x-recoilThen.x,reference.y-center.y-recoilThen.y,reference.z-center.z-recoilThen.z,staticAxis);
  const open=withinOpening(staticAxis,staticNormal.x,staticNormal.y,staticNormal.z,profile.contactMargin);
  staticContacts.set(key,open);
  if(open)return true;
  staticAxis.copy(staticNormal).normalize();
  staticNormal.setLength(radius).add(center).add(recoilThen).sub(objectRoot.position);
  objects.targets.deflect(index,v.vx,v.vy,v.vz,time,staticNormal.x,staticNormal.y,staticNormal.z,true,staticAxis);
  audio?.deflect(true);pulse(hand,objects.haptics.deflect);
  return false;
}
function resetLobbyMotion(){
  for(const history of menuHistories)history.reset();
  for(const blade of practiceBlades)blade.reset();
  staticContacts.clear();
}
const lobbyBladeLine=new T.Line3(),lobbyBladeClosest=new T.Vector3();
const lobbyTracked=[false,false];
function sampleLobbyTracking(hand:number){
  const slot=gripIndexFor(hand);
  if(slot<0||!grips[slot].visible)return false;
  if(emulatedXR)return true;
  const space=gripSource(hand)?.gripSpace,frame=renderer.xr.getFrame(),reference=renderer.xr.getReferenceSpace();
  const pose=space&&frame&&reference&&frame.getPose(space,reference);
  return !!pose&&!pose.emulatedPosition;
}
function sampleMenuPunches(time:number){
  if(triggerAlignment||!renderer.xr.isPresenting||!menu?.view||!isVisible()||performance.now()<punchAfter)return;
  const guarded=flow.state==='lobby';
  if(guarded&&lobbyHitGuard.blocked)return;
  readHead();
  for(let hand=0;hand<2;hand++){
    const index=gripIndexFor(hand),history=menuHistories[hand],side=hand===0?'left':'right';
    if(guarded&&!lobbyTracked[hand]){history.reset();practiceBlades[hand].reset();continue;}
    if(objects.blades){
      const moving=samplePracticeBlade(hand,index,time);
      if(index<0||!grips[index].visible)continue;
      const pose=practiceBlades[hand].current;
      lobbyBladeLine.set(pose.base,pose.tip);
      for(const target of menu.punchTargets()){
        if(target.id!=='start')continue;
        menuWorldPosition.copy(target.position);menuAnchor.localToWorld(menuWorldPosition);
        if(guarded){
          practiceCourse.copy(menuWorldPosition).sub(objectRoot.position);
          lobbyBladeLine.closestPointToPoint(practiceCourse,true,lobbyBladeClosest);
          const inside=lobbyBladeClosest.distanceToSquared(practiceCourse)<=(goodRadius(slashRadius(target.scale??1),BLADE_RADIUS)+.0001)**2;
          if(!lobbyHitGuard.contact(hand,target.id,inside))continue;
        }
        if(!moving||(menuRespawn.get(target.id)??-1)>time)continue;
        if(!slicePractice(hand,menuWorldPosition,target.scale??1,time))continue;
        menuRespawn.set(target.id,time+.6);
        menuPunching=true;try{menu.punch(target.id,side);}finally{menuPunching=false;}
        return;
      }
      continue;
    }
    if(index<0||!grips[index].visible){history.reset();continue;}
    const fist=gripFist(index,hand,fists[hand]);history.sample(fist.x,fist.y,fist.z,time);
    const moving=Math.hypot(history.vx,history.vy,history.vz)>=1.2;
    for(const [slot,target] of menu.punchTargets().entries()){
      if(target.hand&&target.hand!==side)continue;
      menuWorldPosition.copy(target.position);menuAnchor.localToWorld(menuWorldPosition);
      const radius=orbRadius(target.scale??1);
      if(guarded){
        sampleRecoil(32+slot,time,time);
        const inside=staticNormal.copy(fist).sub(menuWorldPosition).sub(recoilNow).lengthSq()<=(radius+fistRadius(gloveHeight(),profile.gloveSize)+.00001)**2;
        if(!lobbyHitGuard.contact(hand,target.id,inside))continue;
      }
      if((menuRespawn.get(target.id)??-1)>time)continue;
      if(stationaryStrike(history,menuWorldPosition,radius,side==='left'?'L':'R',32+slot,time)&&moving){
        hitMenuTarget(target,side,time,history.vx,history.vy,history.vz);break;
      }
    }
  }
}
function samplePracticeBlade(hand:number,index:number,time:number){
  const blade=practiceBlades[hand];
  if(index<0||!grips[index].visible){blade.missing(time);return false;}
  objects.blades!.segment(hand,profile.bladeLength!,bladeBase,bladeTip);
  bladeBase.sub(objectRoot.position);bladeTip.sub(objectRoot.position);
  blade.sample(bladeBase,bladeTip,time,0,0);
  return blade.count>1&&!blade.pending;
}
function slicePractice(h:number,center:T.Vector3,scale:number,time:number){
  const blade=practiceBlades[h],p=blade.previous,q=blade.current;
  practiceCourse.copy(center).sub(objectRoot.position);
  const {x,y,z}=practiceCourse,radius=slashRadius(scale),contact=sweepBlade(p,q,x,y,z,z,goodRadius(radius,BLADE_RADIUS));
  if(!contact)return false;
  const {t,u}=contact;
  practicePath.lerpVectors(q.base,q.tip,u).sub(practiceHit.lerpVectors(p.base,p.tip,u));
  const speed=practicePath.length()/(q.time-p.time);
  if(speed<1.2)return false;
  practiceBladeFrom.lerpVectors(p.base,q.base,t);practiceBladeTo.lerpVectors(p.tip,q.tip,t);
  practiceHit.lerpVectors(practiceBladeFrom,practiceBladeTo,u);
  if(practiceHit.distanceToSquared(practiceCourse)>(.8*radius)**2)
    practiceHit.sub(practiceCourse).setLength(.8*radius).add(practiceCourse);
  practicePlane.subVectors(practiceBladeTo,practiceBladeFrom).cross(practicePath).normalize();
  const hand=h===0?'L':'R';
  objects.targets.cutPractice?.(practiceCourse,practiceHit,practicePlane,practicePath,scale,hand,time);
  audio?.cut('PERFECT',punchPower(speed,profile.cutSpeed!)/100,x,hand,false);
  pulse(hand,objects.haptics.GREAT);
  return true;
}
function drawMenuTargets(time:number){
  if(!menu?.view||modeChanging)return;
  for(const [index,target] of menu.punchTargets().entries()){
    const readyAt=menuRespawn.get(target.id)??time-.18;
    if(time<readyAt)continue;
    menuOrbPosition.copy(target.position);menuAnchor.localToWorld(menuOrbPosition).sub(objectRoot.position);
    if(objects.blades&&target.id==='start')objects.targets.slash?.(practiceSlash,menuOrbPosition.x,menuOrbPosition.y,menuOrbPosition.z,target.scale??1);
    else objects.targets.put(32+index,target.hand==='right'?rightMenuNote:practiceNote,menuOrbPosition.x,menuOrbPosition.y,menuOrbPosition.z,time-readyAt,0,0,1,true,target.scale??1);
  }
}
let comboChain=0,comboCue=0;
function updateMissCue(event:Parameters<typeof stepMissCue>[1]){
  const next=stepMissCue(missCueState,event);
  missCueState=next.state;
  if(next.cue&&profile.missCueEnabled&&engine)audio?.missCue(profile.mode!,next.cue.x-engine.head.x,next.cue.levelDb);
}
function flushMissCue(){
  const pending=missCueState.pending;
  if(!pending||!engine||!chart||songTime>=Math.min(chart.duration,testDuration||chart.duration))return;
  if(pending.count===1&&songTime<pending.deadline){
    for(let i=engine.first;i<chart.notes.length;i++){
      const note=chart.notes[i];
      if(note.t>pending.beat+MISS_DOUBLE_SECONDS+1e-9)break;
      if(!engine.states[i]&&isHandNote(note)&&note.t>=pending.beat-MISS_DOUBLE_SECONDS-1e-9)return;
    }
  }
  updateMissCue({kind:'flush',time:songTime});
}
events.on('hit',hit=>{
  if(flow.phase!=='playing'||!engine||!chart||songTime>=Math.min(chart.duration,testDuration||chart.duration))return;
  const note=chart.notes[hit.index];
  if(hit.noteKind!=='punch'&&hit.noteKind!=='slash'||!note)return;
  if(hit.grade==='MISS'&&hit.noteKind==='slash'&&hit.speed>0)return;
  if(hit.grade==='MISS')updateMissCue({kind:'miss',time:songTime,beat:note.t,x:hit.x});
  else updateMissCue({kind:'hit',time:songTime});
});
events.on('deflect',v=>{
  if(v.kind==='clang'){
    audio?.clang(v.cut?.point.x??v.x);
    if(renderer.xr.isPresenting&&flow.phase==='playing'&&!automatic)pulse(v.hand,objects.haptics.deflect);
  }else audio?.deflect(v.metal);
});
events.on('deflect',v=>{
  // Wrong-direction cuts (right hand, wrong side) raise sword_direction like miss_streak: normal priority, play only.
  if(v.kind!=='clang'||flow.phase!=='playing'||!engine||!chart||automatic||!directionClang(profile.mode??'boxing',chart.notes[v.index],v.hand))return;
  if(directionStreak.clang(songTime)&&cuePlay('sword_direction'))directionStreak.spoken(songTime);
});
events.on('guardComplete',()=>cuePlay('praise_guard'));
events.on('hit',hit=>{
  if(flow.phase!=='playing'||!engine)return;
  workoutCues?.hit(hit);
  const combo=engine.stats.combo;
  if(profile.partnerEnabled&&hit.grade!=='MISS'&&(combo===10||combo===25||combo===50||combo>0&&combo%100===0)){
    partner.celebrate(songTime);
  }
  if(combo===10||combo===25||combo===50||combo===100){
    const chain=comboChain,cueId=++comboCue,at=voice?.time??0,situation='combo_'+combo;
    const cue={show:showHudVoice,priority:'combo' as const,expires:at+2.2,
      valid:()=>flow.phase==='playing'&&comboChain===chain&&comboCue===cueId};
    if(!voice?.say(situation,cue))voice?.defer(situation,at,cue);
  }
  else if(engine.consecutiveMiss===3)cuePlay('miss_streak');
  else if(hit.streak>0&&hit.streak%8===0&&songTime-perfectCueAt>=24){
    if(cuePlay('perfect_streak'))perfectCueAt=songTime;
  }else if(!automatic&&(hit.noteKind==='punch'||hit.noteKind==='slash')&&hit.grade!=='MISS'&&hit.power===1&&songTime-powerCueAt>=24){
    if(cuePlay('praise_power'))powerCueAt=songTime;
  }
  if(hit.grade!=='MISS'){movedAt=songTime;idleChecked=false;}
});
events.on('hit',v=>{if(v.noteKind==='punch'||v.noteKind==='slash')return;const success=v.grade!=='MISS';audio?.body(v.noteKind,success,profile.mode);if(!success||v.noteKind==='guard')for(let hand=0;hand<2;hand++)haptics.queue(hand,success?.8:.45,success?60:45,v.time);});
events.on('energy',v=>{if(v.level>v.previous)for(let hand=0;hand<2;hand++)for(let j=0;j<3;j++)haptics.queue(hand,.18+j*.09,40,v.time+.120+j*.085);});
events.on('comboBreak',v=>{comboChain++;for(let hand=0;hand<2;hand++)for(let j=0;j<2;j++)haptics.queue(hand,.22,35,v.time+j*.10);});
const frameValue={time:0,beatPhase:0,headX:0,headY:1.6,headZ:0};
const demo=params.get('demo')==='ui'?createUiDemo(events,ensureHUD,()=>objects,camera,()=>profile.orbScale!):undefined;
if(demo){
  status.textContent='아레나 UI·몸 동작 시연 · 클릭하면 소리';
  document.addEventListener('pointerdown',()=>{const transport=prepareAudio();transport.setHitSfx(profile.hitSfx!);void transport.ctx.resume();},{once:true});
  events.on('coach',v=>v.cue==='combo50'?cuePlay('combo_50','combo'):cuePlay('perfect_streak'));
  events.on('bodyWarning',v=>{
    const situation=v.kind==='step'||v.kind==='weave'?'warn_'+v.kind+(v.side==='R'?'_right':'_left'):'warn_'+v.kind;
    voice?.say(situation,{show:showHudVoice,priority:'warning',side:v.side,deadline:(voice?.time??0)+1.5});
  });
  events.on('results',v=>voice?.say(finishSituation(v.result.rank),{show:showHudVoice,priority:'transition'}));
}
let warmedArena:{world:typeof environment;skin:typeof objects;hud:typeof ui;variant:string}|undefined;
let pendingWarmDraw:{lobby:boolean;complete:()=>void}|undefined;
function drawBehindFade(signal:AbortSignal,lobby=false){
  signal.throwIfAborted();
  return new Promise<void>((resolve,reject)=>{
    const abort=()=>{pendingWarmDraw=undefined;reject(signal.reason);};
    signal.addEventListener('abort',abort,{once:true});
    pendingWarmDraw={lobby,complete:()=>{
      pendingWarmDraw=undefined;signal.removeEventListener('abort',abort);resolve();
    }};
  });
}
/** Some XR runtimes don't link the instanced impact variants until their
 * first real render. Populate both LODs and the impact batch for the hidden
 * arena submission. No game events, audio, controller feedback or scoring. */
function warmBoxingTargets(time:number){
  const targets=objects.targets;
  targets.put(0,practiceNote,-.23,1.35,-1.6,1,0,0,1,false,1,-.52);
  targets.put(1,rightMenuNote,.24,1.37,-14,.4,0,0,1,false,1,-.52);
  targets.hit(-.23,1.35,-1.6,0,0,-4.5,'L','PERFECT',time-.032);
}
function drawLobbyBehindFade(warmImpact=true){
  const time=now(),pitch=camera.rotation.x;
  if(!renderer.xr.isPresenting)camera.rotation.x=-.174;
  readHead();
  objects.targets.begin(time,0,head.x,head.y,head.z,head.x,head.y,head.z);
  drawMenuTargets(time);
  objects.targets.end();
  const target=menu?.punchTargets()[0];
  if(target&&warmImpact){
    menuOrbPosition.copy(target.position);menuAnchor.localToWorld(menuOrbPosition).sub(objectRoot.position);
    objects.targets.hit(menuOrbPosition.x,menuOrbPosition.y,menuOrbPosition.z,0,0,-4.5,'L','PERFECT',time,0,false,target.color);
  }
  objects.targets.update(time+.016,camera);
  layeredRenderer.render();
  objects.targets.reset(0);
  camera.rotation.x=pitch;
  pendingWarmDraw?.complete();
}
let modeStereoWarmed=false;
function warmOtherModeStereo(){
  if(modeStereoWarmed||!modePrepared||!renderer.xr.isPresenting||menu?.view!=='select')return;
  const alternate=residentObjects.get(modes[profile.mode==='sword'?'boxing':'sword'].objects);
  if(!alternate||alternate===objects)return;
  const original=objects,rootVisible=objectRoot.visible;
  const alternateVisible=alternate.root.visible;
  const hands=original.gloves.roots.map(root=>root.visible);
  const alternateHands=alternate.gloves.roots.map(root=>({parent:root.parent,visible:root.visible}));
  original.root.visible=false;
  for(const hand of original.gloves.roots)hand.visible=false;
  objects=alternate;objectRoot=alternate.root;
  objectRoot.position.copy(original.root.position);objectRoot.visible=true;
  try{
    for(const [hand,root] of alternate.gloves.roots.entries()){
      const index=gripIndexFor(hand);
      if(index>=0)grips[index].add(root);
      root.visible=index>=0&&grips[index].visible;
    }
    updateGloves();scene.updateMatrixWorld(true);
    drawLobbyBehindFade(false);
    modeStereoWarmed=true;
  }finally{
    alternate.root.visible=alternateVisible;
    for(const [hand,root] of alternate.gloves.roots.entries()){
      const {parent,visible}=alternateHands[hand];
      if(parent)parent.add(root);else root.removeFromParent();
      root.visible=visible;
    }
    objects=original;objectRoot=original.root;objectRoot.visible=rootVisible;
    for(const [hand,root] of original.gloves.roots.entries())root.visible=hands[hand];
    updateGloves();
  }
}
function arenaVariant(){return [art,housing,pacing.detail,coach,mood,profile.partnerEnabled&&partner.ready&&partner.key].join('/');}
function needsArenaWarm(){
  return !ui||ui===failedUI||warmedArena?.world!==environment||warmedArena.skin!==objects||warmedArena.hud!==ui||warmedArena.variant!==arenaVariant();
}
async function warmArena(signal:AbortSignal,progress:(value:number)=>void){
  const resources={world:environment,skin:objects,hud:ui,variant:arenaVariant()};
  const frame=renderer.xr.isPresenting?nextModeFrame:undefined;
  await warmScene(renderer,objectRoot,camera,scene,signal,value=>progress(value*.30),'song/objects-gpu',frame);
  if(profile.partnerEnabled&&partner.ready)await warmScene(renderer,partner.root,camera,scene,signal,undefined,'song/partner-gpu',frame);
  await warmScene(renderer,uiRoot,camera,scene,signal,value=>progress(.30+value*.08),'song/hud-gpu',frame);
  await warmScene(renderer,environment.root,camera,scene,signal,value=>progress(.38+value*.62),'song/venue-gpu',frame);
  signal.throwIfAborted();return resources;
}
let entryWarmed=false,entryLobbyWarmed=false;
function prepareModes(){
  if(modePreparation)return modePreparation;
  const signal=modeLifetime.signal;
  const veil=menu?.prepareModeVeil();
  const handsReady=art==='new'?Promise.all([preloadGlove(profile.gloveShape!),preloadGlove('mechanical')]):undefined;
  const sampleReady=audio?.prepareCutSamples();
  function* steps(){
    if(veil)yield* warmModeMeshes(renderer,scene,[veil]);
    if(handsReady){
      yield handsReady;
      refreshHandArt();
    }
    prepareSongList(profile.mode==='boxing'?'sword':'boxing');
    yield;
    audio?.setCutSfx(profile.cutSfx!);
    if(sampleReady)yield sampleReady;
    const id=modes[profile.mode==='boxing'?'sword':'boxing'].objects;
    if(!residentObjects.has(id)){
      const root=new T.Group();root.visible=false;scene.add(root);
      const skin=yield* buildObjects(id,skinContext(root));
      residentObjects.set(id,skin);
      setSwordBlade(skin,profile.swordBlade!);
      skin.targets.setHousing?.(id==='swords'?readShellStyle(profile.swordShell):housingId(choices.housing));
      if(id==='swords')skin.targets.setHousing?.(profile.swordBead!);
      skin.stage.showDeck?.(!lobbyBackdrop);
      skin.setArt?.(art,profile.gloveShape);
      metrics.track(root,'objects');
      for(const hand of skin.gloves.roots)metrics.track(hand,'objects');
      events.emit('fx',{value:pacing.detail});events.emit('hitImpact',{value:profile.hitImpact!});
    }
    for(const skin of residentObjects.values()){
      yield* warmModeMeshes(renderer,scene,[...skin.lobbyMeshes,...skin.gloves.roots]);
    }
    if(modeVoice)yield modeVoice.ready;
  }
  modePreparation=prepareInFrames(steps(),signal,nextModeFrame).then(()=>{modePrepared=true;}).catch(error=>{
    modePreparation=undefined;
    throw error;
  });
  return modePreparation;
}
async function prepareEntry(signal:AbortSignal){
  if(entryWarmed)return;
  await flowStage.warmOpening(renderer,camera,signal);
  if(objects.blades)await prepareInFrames(warmModeMeshes(renderer,scene,swordBladeMeshes(objects)),signal,nextModeFrame);
  signal.throwIfAborted();
  entryWarmed=true;
}
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;if(!renderer.xr.isPresenting)renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();hiitRoom?.resize(w,h);}const observer=new ResizeObserver(resize);observer.observe(stage);resize();
const skipFists=[new FistHistory(),new FistHistory()];
let lastFlow:FlowState='landing',buttonDown=false,previousMs=0,gestureReadyMs=0,previousBlack=false,lobbyReady=false;
function renderFrame(drawFlow:()=>void){
  const pausePanel=menu?.view==='pause'||gloveGuideFrom==='pause';
  if(cinematic&&lobbyBackdrop)layeredRenderer.render(undefined,drawFlow);
  else if(cinematic&&flowStage.opacity>=.999){
    // Shader linking and texture uploads can finish on the first real stereo draw.
    if(pendingWarmDraw&&!pendingWarmDraw.lobby){layeredRenderer.render();pendingWarmDraw.complete();}
    renderer.info.reset();renderer.clear();
  }
  else if(cinematic&&pausePanel)layeredRenderer.render(drawFlow);
  else if(cinematic&&menu?.view==='unlock')layeredRenderer.render(noop);
  else layeredRenderer.render();
  if(cinematic&&!lobbyBackdrop&&!pausePanel&&!flowStage.blackOnly)drawFlow();
}
function animate(ms:number){
  if(modeFrameWaiters.length)for(const ready of modeFrameWaiters.splice(0))ready();
  if(cinematic&&!flow.active){previousMs=0;lastFrame=0;return;}
  const cpuStart=performance.now(),measured=flow.state;
  if(session)pacing.observe(ms,(measured==='playing'||hiitShown)&&renderer.xr.isPresenting&&isVisible());
  const stat=frameMetrics[measured]??={worstMs:0,visibleMs:0,blackMs:0,cpuMs:0,frames:0,extraDraws:0};
  if(previousMs&&isVisible()){
    const delta=ms-previousMs;
    if(delta>stat.worstMs){stat.worstMs=delta;stat.worstCard=flowStage.currentTitle;stat.worstSong=selection?.songId;}
    if(previousBlack&&flowStage.blackOnly)stat.blackMs=Math.max(stat.blackMs,delta);else stat.visibleMs=Math.max(stat.visibleMs,delta);
    let bins=frameBuckets.get(measured);
    if(!bins){bins=new Uint32Array(1001);frameBuckets.set(measured,bins);}
    bins[Math.min(1000,Math.max(0,Math.ceil(delta)))]++;
  }
  if(measureLobby)timingMark('frame',{state:measured,black:flowStage.blackOnly,visible:isVisible()});
  stat.frames++;previousMs=ms;previousBlack=flowStage.blackOnly;
  updateGloves();
  const changed=lastFlow!==measured;
  if(measured==='lobby'&&renderer.xr.isPresenting){
    if(changed)lobbyHitGuard.resetContacts();
    lobbyTracked[0]=sampleLobbyTracking(0);lobbyTracked[1]=sampleLobbyTracking(1);
    if(!lobbyHitGuard.frame(ms,lobbyTracked[0],lobbyTracked[1]))resetLobbyMotion();
  }
  if(changed){for(const h of skipFists)h.reset();lastFlow=measured;gestureReadyMs=ms+timing.inputRelease*1000;lobbyReady=false;}
  if(!triggerAlignment&&cinematic && (measured==='opening'||measured==='songIntro'||measured==='finish'||measured==='results'&&resultAge<timing.results)){
    let pressed=false;
    for(let h=0;h<2;h++){
      const index=gripIndexFor(h);if(index<0||!grips[index].visible)continue;
      const source=controllers[index].userData.source as XRInputSource;
      pressed ||= !!source.gamepad?.buttons.some(b=>b.pressed);
      const f=gripFist(index,h,fists[h]),history=skipFists[h];history.sample(f.x,f.y,f.z,ms/1000);
      if(ms>=gestureReadyMs&&history.hasPrevious&&Math.hypot(history.vx,history.vy,history.vz)>1.65)skipScene();
    }
    if(!changed&&pressed&&!buttonDown)skipScene();
    buttonDown=pressed;
  }else buttonDown=false;
  director.timeline.update();
  if(cinematic&&(measured==='entering'||measured==='opening')){
    if(pendingWarmDraw?.lobby)drawLobbyBehindFade();
    // The clear below keeps the alternate mode's first stereo submission behind the opening.
    if(measured==='opening')warmOtherModeStereo();
    renderer.info.reset();renderer.clear();
    if(measured==='opening'){readHead();flowStage.render(renderer,camera,head);}
    lastFrame=ms;stat.cpuMs=Math.max(stat.cpuMs,performance.now()-cpuStart);
    return;
  }
  if(hiitRoom&&measured==='hiit'){
    if(hiitShown){
      hiitRoom.frame(ms);
      if(session&&hiitRoom.lab.arena&&!hiitRoom.lab.paused())reportDraws(hiitRoom.lab.arena);
      readHead();if(flowStage.opacity>0)flowStage.render(renderer,camera,head);
      lastFrame=ms;stat.cpuMs=Math.max(stat.cpuMs,performance.now()-cpuStart);return;
    }
    hiitRoom.warm(ms);
  }
  const lastElapsed=lastFrame?Math.max(0,(ms-lastFrame)/1000):0;
  const time=demo?demo.time:now(),dt=lastFrame?Math.max(0,Math.min(.05,(ms-lastFrame)/1000)):0;lastFrame=ms;
  const view=renderer.xr.isPresenting?renderer.xr.getCamera():camera;
  demo?.update(ms/1000);pauseControls(time);alignControls(time);sampleHeightAlignment(ms);gloveGuideControls(ms);syncMenuView(view);
  if(flow.state==='results')resultAge+=lastElapsed;
  if(menu?.view&&isVisible()){
    menu.update(ms/1000,cinematic?lastElapsed:dt);menuInputs.clearDesktop();syncMenuView(view);
    sampleMenuPunches(time);syncMenuView(view);if(menu.view)metrics.track(menu.root,'menu');
  }else if(isVisible())menu?.update(ms/1000,0);
  audio?.lobbyMusic.setPreview(songPreviewEngaged);
  if(cinematic&&flow.state==='lobby'&&menu?.isUnfolded)audio?.lobbyMusic.setPhase('lobby');
  songPreviewEngaged=false;
  if(flow.phase!=='paused')haptics.update(time);
  if(flow.phase==='countdown'){songTime=visualQA?.songTime??audio?.time(profile.offsetMs)??songTime;chartVoice();
    const steps=countSteps,left=steps-(time-countdownAt)/countUnit,count=Math.min(4,Math.ceil(left));
    if(time>=countdownAt&&count!==lastCount){lastCount=count;
      if(measureVoice)performance.mark('voice3/count-display',{detail:{count,at:audio?.ctx.currentTime,
        latency:audio?.ctx.outputLatency??0}});
      events.emit('countdown',{value:Math.max(0,count),time,external:cinematic});if(cinematic){flowStage.title(count===4?'READY':count>0?String(count):'GO');accents?.play('kick');if(count<=0)goUntil=time+.33;}else panel(count===4?'READY':count>0?String(count):'GO!');}
    if(cinematic)flowStage.progress(Math.max(0,(steps-left)/steps));
    if(left<=0)setPhase('playing',automatic?'자동 플레이':chart?.mode==='sword'?'F/J 베기 · S 앉기 · A/D 스텝 · Q/E 위빙':'F/J 펀치 · S 앉기 · A/D 스텝 · Q/E 위빙 · G 가드');}
  if(flow.phase==='playing'&&goUntil){flowStage.cardFade(Math.min(1,Math.max(0,(goUntil-time)/.23)));if(time>=goUntil)goUntil=0;}
  if(flow.phase==='playing'&&engine&&chart&&(audio||visualQA?.songTime!==undefined)){readHead();
    engine.head.x=head.x-originX;engine.head.y=head.y;engine.head.z=head.z-originZ;songTime=visualQA?.songTime??audio!.time(profile.offsetMs);chartVoice();engine.advance(songTime,time,automatic,automaticHit,renderer.xr.isPresenting&&!automatic);
    for(let h=0;h<2;h++){
      const gripIndex=gripIndexFor(h);
      if(renderer.xr.isPresenting&&gripIndex>=0&&grips[gripIndex].visible){tracking[h]=true;gripFist(gripIndex,h,fists[h]);fists[h].x-=originX;fists[h].z-=originZ;
        if(engine.motionCalories){
          const p=grips[gripIndex].position;
          energyGrips[h].set(p.x-originX,p.y,p.z-originZ);
        }
        const input=trackedHands[h],v=input.pose;
        input.sample(fists[h].x,fists[h].y,fists[h].z,ms/1000,songTime,engine.head.z);
        if(objects.blades){
          objects.blades.segment(h,profile.bladeLength!,bladeBase,bladeTip);
          bladeBase.x-=originX;bladeBase.z-=originZ;bladeTip.x-=originX;bladeTip.z-=originZ;
          blades[h].sample(bladeBase,bladeTip,ms/1000,songTime,engine.head.z);
          continue;
        }
        const speed=Math.hypot(v.vx,v.vy,v.vz);objects.gloves.sample(h===0?'L':'R',fists[h].x,fists[h].y,fists[h].z,speed,time,true);
        const peak=input.power.peakAt(ms/1000);
        if(speed<.8)swingReady[h]=true;
        if(speed>=1.2&&peak>=1.2&&swingReady[h]&&songTime-lastSwing[h]>.25){swingIndex[h]=engine.swing(Math.max(0,songTime),peak);swingReady[h]=false;lastSwing[h]=songTime;}
        if(!swingReady[h]&&swingIndex[h]>=0)engine.updateSwing(swingIndex[h],peak);
      }else{tracking[h]=false;blades[h].missing(ms/1000);trackedHands[h].missing(ms/1000);if(!automatic||!objects.blades)objects.gloves.sample(h===0?'L':'R',0,0,0,0,time,false);}
    }
    if(objects.blades&&renderer.xr.isPresenting&&!automatic)engine.updateSwings(ms/1000,time);
    if(engine.motionCalories){
      const p=alignmentRequested?undefined:xrHeadPosition;
      engine.motionCalories.sample(audio!.time(0),p?energyHead.set(p.x-originX,p.y,p.z-originZ):null,
        tracking[0]?energyGrips[0]:null,tracking[1]?energyGrips[1]:null,ms/1000);
    }
    readHead();bodyPose.hx=head.x-originX;bodyPose.hy=head.y;bodyPose.hz=head.z-originZ;
    bodyPose.leftTracked=tracking[0];bodyPose.rightTracked=tracking[1];bodyPose.lx=fists[0].x;bodyPose.ly=fists[0].y;bodyPose.lz=fists[0].z;bodyPose.rx=fists[1].x;bodyPose.ry=fists[1].y;bodyPose.rz=fists[1].z;
    if(!renderer.xr.isPresenting)desktopBody.apply(bodyPose,songTime);
    if(automatic)for(let i=engine.first;i<chart.notes.length;i++){const n=chart.notes[i];if(n.t-songTime>1)break;if(!isHandNote(n)&&!engine.states[i]&&songTime>=n.t-.8&&songTime<=bodyEnd(n)+.3){virtualBodyPose(n,songTime,engine.bodyEyeAt(i,songTime),bodyPose,chart.difficulty.id,engine.duckDepthAt(i));break;}}
    bodyPose.leftSpeed=bodyPose.leftTracked?guardHistory[0].sample(bodyPose.lx,bodyPose.ly,bodyPose.lz,time):0;bodyPose.rightSpeed=bodyPose.rightTracked?guardHistory[1].sample(bodyPose.rx,bodyPose.ry,bodyPose.rz,time):0;
    if(!bodyPose.leftTracked)guardHistory[0].reset();if(!bodyPose.rightTracked)guardHistory[1].reset();
    if(syncBodyAfterPause){engine.syncPose(bodyPose);syncBodyAfterPause=false;}
    engine.advanceBodies(songTime,time,bodyPose,automatic);
    if(renderer.xr.isPresenting&&!automatic)for(let i=engine.first;i<chart.notes.length;i++){const note=chart.notes[i];if(songTime<engine.appearAt(i))break;if(engine.states[i]||!isHandNote(note))continue;for(let pass=0;pass<2;pass++){
      // Resolve same-frame hand ties in favour of the intended hand.
      const h=note.k==='slash'&&note.hand==='R'?1-pass:pass;
      if(!tracking[h])continue;const hand=h===0?'L':'R';
      const result=note.k==='slash'?engine[modes.sword.judge](i,hand,blades[h],time):engine[modes.boxing.judge](i,hand,trackedHands[h],time);
      if(result===-1){if(note.k!=='slash')pulse(hand,objects.haptics.deflect);}
      else if(result!==null)feedback(i,result.grade,result.speed,note.k==='slash',hand);
      if(engine.states[i])break;}}
    if(renderer.xr.isPresenting&&!automatic)engine.resolveMisses(automaticHit,chart.mode==='sword'?blades:trackedHands);
    flushMissCue();
    checkInactivity();engine.hud();if(cinematic){
      flowStage.progress(Math.min(1,Math.max(0,songTime/chart.duration)));
      const remaining=chart.duration-songTime;
      if(!tailFading&&engine.first===chart.notes.length&&remaining>0&&remaining<=timing.finish*.7&&audio instanceof FlowMusic){
        audio.fade(remaining);tailFading=true;
      }
    }
    if(songTime>=Math.min(chart.duration,testDuration||chart.duration)&&(testDuration||engine.first===chart.notes.length))void finish();
  }
  if(resumeLobbyNetwork&&measured==='lobby'&&!modeChanging&&performance.now()>=modeNetworkAfter){
    resumeLobbyNetwork=false;refreshPrefetch();flowStage.showLobby(choices.venue);
  }
  if(voice&&isVisible()){
    if(flow.state==='lobby'&&menu?.view==='select'&&voice.time>=lobbyVoiceAt&&performance.now()>=modeNetworkAfter){
      voice.warm([greetingTime(),'goodbye','song_pick','diff_easy','diff_normal','diff_hard','lobby_idle','signature',
        'setup_height','setup_done'],'lobby');
    }else if(flow.state==='playing'){
      const window=Math.floor(songTime/10)*10;
      if(window!==warmedVoiceWindow){
        warmedVoiceWindow=window;
        voice.warm([...(workoutCues?.upcoming(window,window+23)??[]),...introVoice,...workoutVoice],'play/'+window);
      }
    }else if(flow.state==='results'||flow.state==='unlock'||flow.state==='choices'){
      voice.warm(workoutVoice,'results');
    }
  }
  voice?.update();
  const beat=chart?((Math.max(0,songTime-chart.offset)*chart.bpm/60)%1):((ms/1000*2)%1);
  if(!lobbyBackdrop&&(flow.state!=='songIntro'||flowStage.opacity<.999||pendingWarmDraw)){
    environment.update(ms/1000,beat,view);objects.stage.update(demo?demo.time:time,beat);
  }
  readHead();if(flow.phase==='ready')updatePractice(time);syncMenuView(view);head.x-=originX;head.z-=originZ;
  const targetBeat=profile.housing==='core'&&(flow.phase==='ready'||menu?.view)?(time*(chart?.bpm??120)/60)%1:beat;
  const pinnedHead=menu?.view?menuHead:flow.phase==='ready'?practiceAnchor:null;
  if(objects.blades)setMenuBlades(objects,!!menu?.view&&!triggerAlignment&&!gloveGuideFrom);
  objects.targets.begin(time,targetBeat,head.x,head.y,head.z,pinnedHead?pinnedHead.x-originX:0,pinnedHead?.y??engine?.eye??profileEye(),pinnedHead?pinnedHead.z-originZ:0);objects.bodies.approach=engine?.flight;objects.bodies.begin(time,beat,engine?.eye??profileEye(),chart?.difficulty.id??'normal',engine?.speed??orbSpeedAtBpm(130),head.z,engine?.reach||.68,profile.duckDepth,engine?.approach);
  if(flow.phase==='ready'&&time>=practiceAt){
    if(objects.blades)objects.targets.slash?.(practiceSlash,practiceOrb.x-originX,practiceOrb.y,practiceOrb.z-originZ,profile.orbScale!);
    else objects.targets.put(0,practiceNote,practiceOrb.x-originX,practiceOrb.y,practiceOrb.z-originZ,time-practiceAt,undefined,undefined,undefined,true);
  }
  drawMenuTargets(time);
  const hiddenArena=pendingWarmDraw&&!pendingWarmDraw.lobby&&!lobbyBackdrop&&flowStage.opacity>=.999;
  if(hiddenArena&&!objects.blades)warmBoxingTargets(time);
  const performing=flow.phase==='playing'||flow.phase==='countdown'||hiddenArena;
  const views=renderer.xr.isPresenting?renderer.xr.getCamera().cameras:undefined;
  if(!performing&&profile.partnerEnabled&&menu?.partnerPreview){
    // The menu and stage have separate recenter origins. Reuse one rig in
    // either space, leaving the real track and song clock untouched on pause.
    if(partner.root.parent!==menuAnchor){
      menuAnchor.add(partner.root);
      void loadPartner();
    }
    partner.preview(profile.mode!,currentEye(),ms*.001,profile);
  }else{
    if(partner.root.parent!==world)world.add(partner.root);
    partner.update(profile.partnerEnabled&&performing?chart:undefined,engine?.eye??profileEye(),songTime,beat,views,profile);
  }
  ui?.setEyeViews?.(views);
  if(flow.phase==='playing'&&engine&&chart){
    const previewTime=flightPreviewTime();
    for(let i=engine.first;i<chart.notes.length;i++){
      const n=chart.notes[i],appearAt=engine.appearAt(i);
      if(previewTime<appearAt)break;
      if(n.k==='slash'){
        if(!engine.states[i])objects.targets.slash?.(n,engine.x(i),engine.y(i),engine.z(i),engine.scaleAt(i),i);
        continue;
      }
      if(engine.states[i])continue;
      if(n.k==='punch')objects.targets.put(i,n,engine.x(i),engine.y(i),engine.z(i),previewTime-appearAt,0,0,1,false,engine.scaleAt(i),engine.beatAt(i),engine.speed,engine.squatEyeAt(i));
      else objects.bodies.put(i,n,songTime,engine.guardStep[i],engine.bodyEyeAt(i,songTime),engine.duckDepthAt(i),appearAt,previewTime);
    }
  }
  animatePreviewBlades(time);demo?.populate();objects.bodies.end();objects.targets.end();objects.targets.update(time,view);objects.gloves.update(time,view);for(const mesh of objects.additiveMeshes)if(mesh instanceof T.Mesh&&mesh.geometry.type==='BufferGeometry')mesh.visible=mesh.geometry.drawRange.count>0;frameValue.time=time;frameValue.beatPhase=beat;frameValue.headX=head.x;frameValue.headY=head.y;frameValue.headZ=head.z;events.emit('frame',frameValue);if(uiRoot.visible)ui?.update(time,beat);metrics.begin();
  renderFrame(()=>{readHead();stat.extraDraws=Math.max(stat.extraDraws,flowStage.render(renderer,camera,head));});
  metrics.end();
  if(modeRevealPending){
    modeRevealPending=false;lobbyHitGuard.shown(performance.now());
    modeNetworkAfter=performance.now()+3000;
  }
  if(lobbyReady&&measured==='lobby'&&renderer.xr.isPresenting&&modePrepared&&!modeChanging&&!modeRevealPending){
    menu?.prepareModePanels(profile.mode==='sword'?'boxing':'sword',uploadModePanel);
  }
  if(cinematic&&measured==='lobby'&&!lobbyReady&&menu?.punchTargets().length&&menu.isUnfolded){
    lobbyReady=true;timingMark('entry/interactive');flowStage.showLobby(choices.venue);
    prefetchPartner();
    const signal=flow.signal;
    window.setTimeout(()=>{if(!signal.aborted)refreshLobbyCoach();},180);
    void gatherHiit();
  }
  if(flow.phase==='playing'){peakEnvironmentCalls=Math.max(peakEnvironmentCalls,environment.stats.calls);peakEnvironmentTriangles=Math.max(peakEnvironmentTriangles,environment.stats.triangles);peakCalls=Math.max(peakCalls,renderer.info.render.calls);peakTriangles=Math.max(peakTriangles,renderer.info.render.triangles);let additiveCount=0;for(let group=0;group<2;group++)for(const mesh of group===0?objects.additiveMeshes:environment.additiveMeshes){if(!mesh.visible||(mesh instanceof T.InstancedMesh&&mesh.count===0))continue;if(mesh instanceof T.Mesh&&(mesh.geometry.drawRange.count===0||(!Array.isArray(mesh.material)&&mesh.material.opacity<=0)))continue;additiveCount++;}peakAdditive=Math.max(peakAdditive,additiveCount);}
  stat.cpuMs=Math.max(stat.cpuMs,performance.now()-cpuStart);
  if(session&&measured==='playing')reportDraws(environment);
  if(++frameCount%60===0)$('perf').textContent=`${renderer.info.render.calls} calls · ${renderer.info.render.triangles} triangles`;
}
function reportDraws(venue:GameEnvironment){
  const {calls,triangles}=renderer.info.render;
  pacing.rendered(calls,triangles,venue.stats.calls,venue.title,renderer.xr.getCamera().cameras.length);
}
renderer.setAnimationLoop(ms=>{if(!visualQA?.frozen)animate(ms);});
for(let i=0;i<2;i++){
  controllers[i].addEventListener('connected',e=>{
    controllers[i].userData.source=e.data;
    if(e.data.handedness==='none'||!e.data.gripSpace)return;
    const h=e.data.handedness==='left'?0:1,outline=controllerOutlines[h],root=objects.gloves.roots[h];
    outline.ring.visible=gloveDefaults(e.data.profiles).outline==='ring';
    grips[i].add(root,outline.root);root.visible=!modeChanging;metrics.track(root,'objects');
    if(cinematic&&art==='new')void preloadGlove(profile.gloveShape!).then(refreshHandArt);
    glovePoseChanged();
  });
  controllers[i].addEventListener('disconnected',()=>{
    controllers[i].userData.source=undefined;
    if(triggerAlignment?.hold?.slot===i)cancelTriggerHold();
    menuInputs.select(i,false);glovePoseChanged();
  });
}
let catalog:SongEntry[]=[],menuSongs:import('../menu/types').SongEntry[]=[];
const songsByMode=new Map<GameMode,{songs:SongEntry[];menuSongs:typeof menuSongs;rows:HTMLLabelElement[]}>();
function rebuildSongList(){
  const mode=profile.mode!;
  const list=prepareSongList(mode);
  songs=list.songs;menuSongs=list.menuSongs;
  $('songs').replaceChildren(...list.rows);
  if(list.rows[0]) (list.rows[0].firstElementChild as HTMLInputElement).checked=true;
  if(songs[0])updateSongDifficulties(songs[0]);
}
function updateSongDifficulties(song:SongEntry){
  const radios=Array.from(controls.querySelectorAll<HTMLInputElement>('input[name=difficulty]'));
  for(const radio of radios)radio.disabled=!song.chartUrl[radio.value as Difficulty];
  if(!radios.some(r=>r.checked&&!r.disabled)){const near=nearestLevel({charts:song.chartUrl},difficulty());const first=radios.find(r=>r.value===near);if(first)first.checked=true;}
}
function prepareSongList(mode:GameMode){
  if(!songsByMode.has(mode)){
    const songs=modeLibrary(catalog,mode);
    // Songs without a chart in this mode remain visible but cannot be started.
    const menuSongs=modeListing(catalog,mode).map(s=>({...s,charts:s.chartUrl,audio:s.audioUrl}));
    const rows=songs.map(song=>{
      const label=document.createElement('label'),radio=document.createElement('input');
      radio.type='radio';radio.name='song';radio.value=song.id;radio.onchange=()=>updateSongDifficulties(song);
      label.append(radio,document.createTextNode(song.title));return label;
    });
    songsByMode.set(mode,{songs,menuSongs,rows});
  }
  return songsByMode.get(mode)!;
}
const libraryReady=loadLibrary().then(async library=>{
  entryProgress(24);catalog=library;songsByMode.clear();rebuildSongList();
  if(!demo)setPhase('select','곡을 고르고 시작하세요.');
  if(songs[0]){
    if(cinematic){
      const instance=ensureMenu();
      entryProgress(42);
      await Promise.all([instance.ready,flowStage.ready]);
    }
  }
  await enableLanding(catalog.length,useVR=>void begin(useVR),hiitLobby?.opened?'hiit':profile.mode!,selectEntry);
});
void libraryReady.catch(error=>{
  status.textContent=String(error);const hint=document.querySelector('#landing-status');if(hint)hint.textContent=String(error);
  vr.disabled=desktop.disabled=true;
});
if(visualQA)void import('./visualQAShots').then(({installVisualQAShots})=>{
  installVisualQAShots(visualQA,{
    libraryReady,flow,flowStage,renderer,camera,scene,objectRoot,uiRoot,events,get objects(){return objects;},
    profile,choices,ensureMenu,ensureHUD,loadChart,async warmArt(){await Promise.all([warmArt(),loadPartner()]);},anchorFlow,setLobbyBackdrop,move,setPhase,
    get songs(){return songs;},get coach(){return coach;},get environment(){return environment;},
    async venue(id,value){venueModule??=await loadVenueModule();mood=value;scene.userData.mood=value;
      installEnvironment(id);updateFlowDaylight();await environment.ready;environment.update(0,0,camera);},
    grips,controllers,glovePoseChanged,applyHousing,
    model(loaded,active){chart=loaded;engine=active;selection={songId:loaded.songId,difficulty:loaded.difficulty.id};
      events.emit('reset',{count:loaded.notes.length,cutJudge:profile.cutJudge});place();},
    count(at,unit){countdownAt=at;countSteps=4;countUnit=unit;lastCount=-1;setPhase('countdown');},
    paused(){pausedFrom='playing';ensureMenu().showPause();anchorMenu=true;setPhase('paused');},
    unlocks(value){recentUnlocks=value;},
    strike:aimedStrike,
    frame(ms){resize();animate(ms);},
    draw(){renderFrame(()=>{readHead();flowStage.render(renderer,camera,head);});},
  });
});
if(import.meta.env.DEV)Object.assign(window,{vrgym:{hiit:()=>({lobby:hiitLobby,room:hiitRoom?.lab,start:startHiit,leave:leaveHiit,flow:flow.state,shown:hiitShown,menu}),lobbyLab:{stage:flowStage},flowMetrics,voice:()=>({...voice?.diagnostics(),trace:[...voiceTrace]}),loadingProgress:()=>flowStage.loadingCard.root.visible?flowStage.loadingCard.displayed:null,card:()=>flowStage.currentTitle,snapshot:()=>({menuView:menu?.view??null,selected:menu?.view?menu.selected:selection,pausedAt:pauseAt,bodyPose:{...bodyPose},bodySuccess:{...engine?.stats.bodySuccess},phase:flow.phase,flow:flow.state,songTime,first:engine?.first,counts:{...engine?.stats.counts},score:engine?.stats.score,combo:engine?.stats.combo,deflects:engine?.deflects,result:lastResult,peakCalls,peakTriangles,peakAdditive,ui:selectedUIId,objects:objects.id,housing:housing,art,fx,mood,displayedScore:ui?.displayedScore,layerMetrics:metrics.snapshot(),environment:environment.id,environmentStats:{...environment.stats},peakEnvironmentCalls,peakEnvironmentTriangles,additiveMeshes:objects.additiveMeshes.length+environment.additiveMeshes.length,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,next:chart?.notes.filter((_,i)=>!engine?.states[i]).slice(0,6),origin:[originX,originZ],approach:engine?.approach,speed:engine?.speed,offsetMs:profile.offsetMs,fists:fists.map((f,i)=>({position:f.toArray(),velocity:[trackedHands[i].pose.vx,trackedHands[i].pose.vy,trackedHands[i].pose.vz],tracked:tracking[i]}))}),selectMood,selectHousing,selectArt,get artReady(){return warmArt();},selectEnvironment,environment:()=>environment,keyboard,trigger,scene,camera,renderer,engine:()=>engine,get objects(){return objects;},ui:ensureHUD,events,selectFx,metrics,menu:()=>menu,menuAnchor,records,demo:()=>demo,audio:()=>audio}});
function cleanup(){
  closeHiit();
  modeLifetime.abort();
  for(const ready of modeFrameWaiters.splice(0))ready();
  for(const skin of residentObjects.values())if(skin!==objects)skin.dispose();
  hitDebug?.finish();
  if(cinematic){
    if(!lastResult&&chart&&engine&&songTime>0){
      lastResult={...engine.result(Math.min(chart.duration,songTime)),partial:true};
    }
    workout.preserveOnClose(lastResult,coach);
  }
  lobbyPrefetch.cancel();flights.dispose();if(flow.active&&flow.state!=='exit')flow.move('exit');flowStage.dispose();renderer.setAnimationLoop(null);observer.disconnect();document.removeEventListener('visibilitychange',visibilityChanged);session?.removeEventListener('visibilitychange',visibilityChanged);preparation?.abort();menu?.dispose();voice?.clear();audio?.dispose();environment.dispose();objects.dispose();ui?.dispose();const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();scene.traverse(object=>{if(!(object instanceof T.Mesh))return;geometries.add(object.geometry);const list=Array.isArray(object.material)?object.material:[object.material];for(const material of list){materials.add(material);if('map'in material&&material.map instanceof T.Texture)textures.add(material.map);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();renderer.dispose();}
window.addEventListener('pagehide',cleanup,{once:true});if(import.meta.hot)import.meta.hot.dispose(cleanup);
