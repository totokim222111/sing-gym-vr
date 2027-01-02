import {housingOptions} from '../objects/orbs/housingRegistry';
import { DUCK_DEPTHS,DUCK_LABELS } from '../game/playerHeight';
import { DEFAULT_ORB_SCALE,ORB_SCALES,formatOrbScale,ORB_HEIGHT_MIN_CM,ORB_HEIGHT_MAX_CM,ORB_HEIGHT_STEP_CM } from '../game/punchLayout';
import { HIT_IMPACT_LABELS,HIT_IMPACT_LEVELS } from '../game/hitImpact';
import { GLOVE_ANGLE_LIMIT,GLOVE_POSITION_LIMIT,GLOVE_POSITION_STEP,GLOVE_AXES,gloveDefaults,mirrorGlovePosition } from '../game/gloveCalibration';
import { ORB_SPEED_MAX,ORB_SPEED_MIN,ORB_SPEED_STEP } from '../game/punchSpeed';
import { DEFAULT_POWER_SPEED,POWER_SPEED_MAX,POWER_SPEED_MIN,POWER_SPEED_STEP } from '../game/punchPower';
import { DEFAULT_CONTACT_MARGIN } from '../game/judge';
import { FLIGHT_LEAD,MIN_FLIGHT_LEAD } from '../game/trajectory';
import { availableCoaches as rigs,currentCoach } from '../flow/coachSelection';
import { coachNames } from '../coach/rig/selection';
import type { MenuSettings } from './types';
import { voiceDefaults } from '../coach/voice/settings';
import { defaultAudioVolumes,readAudioVolumes,readVolumeSetting,type AudioVolumes } from '../game/audioVolume';
import {CUT_CHOICES,DEFAULT_CUT_SFX,cutChoiceLabel,stepCutChoice} from '../objects/swords/cutSynthesis';
import {BLADE_ANGLE_LIMIT,BLADE_OFFSET_LIMIT,CUT_SPEED_DEFAULT,CUT_SPEED_MIN,CUT_SPEED_MAX,CUT_SPEED_STEP,SWORD_SPREAD_MAX,SWORD_SPREAD_MIN,SWORD_SPREAD_STEP} from '../game/modes';
import {beadChoices,beadLabels,DEFAULT_BEAD,shellChoices,shellLabels} from '../objects/swords/shells';
import {bladeChoices,bladeLabels,DEFAULT_BLADE_STYLE} from '../objects/swords/blades';
import {gloveLabels,gloveShapes} from '../render/models';
import type {GameMode,Profile} from '../game/types';
import {changesClothes,partnerDefaults,partnerPeople} from '../partner/settings';

declare module './types' {
  interface MenuSettings { powerSpeed:number }
}

type Setting = { key: keyof MenuSettings; label: string; toggle?: boolean; choices?:readonly string[]; format(settings: MenuSettings): string; step(settings: MenuSettings, dir: number): Partial<MenuSettings> };
type Action = {key:'triggerAlign'|'recalibrate'|'resetGlove'|'editGloveHand'|'resetBlade'|'environments'|'partnerPresets';label:string};
type Row=(Setting|Action)&{
  mode?:GameMode;
  hide?:'paused'|'lobby'|'pausedOrLobby';
  manualOnly?:boolean;
  partnerOnly?:boolean;
  /** Only for a partner with a second outfit. */
  partnerDressed?:boolean;
  nextSong?:boolean;
};
export const settingPages=['play','hands','voice','coach','other'] as const;
export type SettingsTab=typeof settingPages[number];
// Existing review scenarios can still request the former sword page.
export type SettingPage=SettingsTab|'sword';
export const settingsTab=(page:SettingPage):SettingsTab=>page==='sword'?'hands':page;
export const settingPageLabels={play:'플레이',hands:'주먹',voice:'소리',coach:'코치',other:'화면'};
export const defaultSwordHitVolume=defaultAudioVolumes.hitVolume;
export function readSettingsVolumes(saved:Partial<AudioVolumes & Pick<Profile,'swordHitVolume'>>){
  const volumes=readAudioVolumes(saved);
  return {...volumes,swordHitVolume:saved.swordHitVolume===undefined?volumes.hitVolume:readVolumeSetting(saved.swordHitVolume)};
}
const {angles:defaultAngles,position:defaultPosition}=gloveDefaults();
const rightDefaultPosition=mirrorGlovePosition(defaultPosition);
export const defaultSettings: MenuSettings = {
  mode:'boxing',bladeLength:1,cutSpeed:CUT_SPEED_DEFAULT,cutJudge:'swing',swordSpread:100,swordShell:'steel',swordBlade:DEFAULT_BLADE_STYLE,swordBead:DEFAULT_BEAD,cutSfx:DEFAULT_CUT_SFX,missCueEnabled:true,lobbyMusicEnabled:true,
  bladeAngleX:0,bladeAngleY:0,bladeAngleZ:0,bladeOffsetX:0,bladeOffsetY:0,bladeOffsetZ:0,
  ...partnerDefaults,coach:currentCoach(),flightLead:FLIGHT_LEAD,mood:'day', housing:'core', contactMargin:DEFAULT_CONTACT_MARGIN, environment: 'lake', fx: 'high', art:'new', gloveShape:'mechanical', hitSound: 'A', hitImpact: 'normal', objectScale: DEFAULT_ORB_SCALE, orbHeightCm:0, duckDepth:'normal',
  gloveX:defaultAngles[0],gloveY:defaultAngles[1],gloveZ:defaultAngles[2],
  rightGloveX:defaultAngles[0],rightGloveY:defaultAngles[1],rightGloveZ:defaultAngles[2],
  glovePositionX:defaultPosition[0],glovePositionY:defaultPosition[1],glovePositionZ:defaultPosition[2],
  rightGlovePositionX:rightDefaultPosition[0],rightGlovePositionY:rightDefaultPosition[1],rightGlovePositionZ:rightDefaultPosition[2],
  separateHands:false,gloveSize:100,
  offsetMs: 0, orbSpeedMode:'auto',orbSpeed:ORB_SPEED_MIN,powerSpeed:DEFAULT_POWER_SPEED, weight: 0, ...voiceDefaults, ...defaultAudioVolumes, swordHitVolume:defaultSwordHitVolume,
};

function cycle<K extends keyof MenuSettings>(key: K, label: string, values: readonly MenuSettings[K][], labels: readonly string[]): Setting {
  const at = (p: MenuSettings) => Math.max(0, values.indexOf(p[key]));
  return {
    key, label, choices:labels, toggle: typeof values[0] === 'boolean', format: p => labels[at(p)],
    step: (p, d) => ({ [key]: values[(at(p) + d + values.length) % values.length] }),
  };
}

type NumericKey={ [K in keyof MenuSettings]: MenuSettings[K] extends number?K:never }[keyof MenuSettings];
function range(key: NumericKey, label: string,
  min: number, max: number, step: number, format: (n: number) => string): Setting {
  return {
    key, label, format: p => format(p[key]),
    step: (p, d) => {
      // Weight 0 represents an unset profile. Jump to the estimator's default on first adjustment.
      const next = key === 'weight' && p.weight === 0 && d > 0 ? 65 : (Math.round(p[key] / step) + d) * step;
      const value = Number(Math.max(min, Math.min(max, next)).toFixed(2));
      return value === p[key] ? {} : { [key]: value };
    },
  };
}

const signed = (n: number) => n > 0 ? '+' + n : String(n);

export const orbSpeedLabel='타깃 속도';

const play:readonly Row[]=[
  {...cycle('orbSpeedMode',orbSpeedLabel,['auto','manual'],['BPM 자동','직접']),nextSong:true},
  {...range('orbSpeed','직접 속도',ORB_SPEED_MIN,ORB_SPEED_MAX,ORB_SPEED_STEP,n=>n+' m/s'),manualOnly:true},
  {...range('flightLead','미리 보이는 시간',MIN_FLIGHT_LEAD,5,.2,n=>n.toFixed(1)+'초'),nextSong:true},
  {key:'objectScale',label:'타깃 크기',hide:'paused',format:p=>formatOrbScale(p.objectScale),step:(p,d)=>{
    const i=ORB_SCALES.findIndex(scale=>scale===p.objectScale);
    const next=ORB_SCALES[Math.max(0,Math.min(ORB_SCALES.length-1,i+d))];
    return next===p.objectScale?{}:{objectScale:next};
  }},
  {...range('orbHeightCm','타깃 높이',ORB_HEIGHT_MIN_CM,ORB_HEIGHT_MAX_CM,ORB_HEIGHT_STEP_CM,n=>signed(n)+' cm'),mode:'boxing'},
  {...range('swordSpread','타깃 간격',SWORD_SPREAD_MIN,SWORD_SPREAD_MAX,SWORD_SPREAD_STEP,n=>n+' %'),mode:'sword',hide:'paused'},
  cycle('duckDepth','숙이기 깊이',DUCK_DEPTHS,DUCK_DEPTHS.map(depth=>DUCK_LABELS[depth])),
  {...range('powerSpeed','강타 기준 속도',POWER_SPEED_MIN,POWER_SPEED_MAX,POWER_SPEED_STEP,n=>n+' m/s'),mode:'boxing'},
  {...cycle('cutJudge','베기 판정',['swing','fitness'],['스윙','피트니스']),mode:'sword',hide:'paused'},
  {...range('cutSpeed','파워 기준 속도',CUT_SPEED_MIN,CUT_SPEED_MAX,CUT_SPEED_STEP,n=>n+' m/s'),mode:'sword'},
  {...cycle('contactMargin','메뉴·연습 타격 여유',['wide','normal','narrow'],['넓게','보통','좁게']),mode:'boxing'},
  {...range('offsetMs','싱크',-200,200,10,n=>signed(n)+' ms'),hide:'paused'},
  {...range('weight','몸무게',0,250,1,n=>n?n+' kg':'미입력'),hide:'paused'},
];

const angleLabels=['숙임','돌림','비틀림'];
const positionLabels=['좌우','상하','앞뒤'];
const gloveValue=(n:number)=>n<0?`−${-n}`:n>0?`+${n}`:'0';
export const gloveAngleKeys=['gloveX','gloveY','gloveZ','rightGloveX','rightGloveY','rightGloveZ'] as const;
export const glovePositionKeys=['glovePositionX','glovePositionY','glovePositionZ','rightGlovePositionX','rightGlovePositionY','rightGlovePositionZ'] as const;
const bladePoseKeys=['bladeLength','bladeAngleX','bladeAngleY','bladeAngleZ','bladeOffsetX','bladeOffsetY','bladeOffsetZ'] as const;
export const bladeSettingKeys=[...bladePoseKeys,'cutSpeed','cutJudge'] as const;
export const resetBladeSettings=():Partial<MenuSettings>=>Object.fromEntries(bladePoseKeys.map(key=>[key,defaultSettings[key]]));
export const gloveSettingKeys=[...gloveAngleKeys,...glovePositionKeys,'separateHands','gloveSize'] as const;
const gloveAxes=[0,1].map(hand=>[
  ...GLOVE_AXES.map((axis,i)=>range(glovePositionKeys[hand*3+i],`위치 ${positionLabels[i]}(${axis})`,
    -GLOVE_POSITION_LIMIT,GLOVE_POSITION_LIMIT,GLOVE_POSITION_STEP,n=>gloveValue(n)+' cm')),
  ...GLOVE_AXES.map((axis,i)=>range(gloveAngleKeys[hand*3+i],`각도 ${angleLabels[i]}(${axis})`,
    -GLOVE_ANGLE_LIMIT,GLOVE_ANGLE_LIMIT,1,n=>gloveValue(n)+'°')),
]);
const handShare=cycle('separateHands','양손 따로',[false,true],['끔','켬']);
const resetGlove={key:'resetGlove',label:'기본값으로'} as const;
const calibrationRows=gloveAxes.map(rows=>[...rows,handShare,resetGlove]);
export const gloveCalibrationRows=(profile:MenuSettings,hand:number)=>calibrationRows[profile.separateHands?hand:0];
const handSize=range('gloveSize','주먹 크기',80,140,10,n=>n+'%');
const triggerAlign:Action={key:'triggerAlign',label:'트리거로 맞추기'};
const recalibrate:Action={key:'recalibrate',label:'글러브 맞추기'};
const boxingHands=(profile:MenuSettings,hand:number):readonly Row[]=>[
  triggerAlign,
  recalibrate,
  {...cycle('gloveShape','주먹 모양',gloveShapes,gloveShapes.map(shape=>gloveLabels[shape])),hide:'paused'},
  handSize,
  handShare,
  ...(profile.separateHands?[{key:'editGloveHand',label:hand===0?'왼손 조정 중 · 오른손으로':'오른손 조정 중 · 왼손으로'} as const]:[]),
  ...gloveAxes[profile.separateHands?hand:0],
  resetGlove,
];
const swordHands:readonly Row[]=[
  triggerAlign,
  range('bladeLength','칼 길이',.8,1.2,.05,n=>Math.round(n*100)+' cm'),
  range('bladeAngleX','칼 각도 X',-BLADE_ANGLE_LIMIT,BLADE_ANGLE_LIMIT,1,n=>gloveValue(n)+'°'),
  range('bladeAngleY','칼 각도 Y',-BLADE_ANGLE_LIMIT,BLADE_ANGLE_LIMIT,1,n=>gloveValue(n)+'°'),
  range('bladeAngleZ','칼 각도 Z',-BLADE_ANGLE_LIMIT,BLADE_ANGLE_LIMIT,1,n=>gloveValue(n)+'°'),
  range('bladeOffsetX','칼 위치 X',-BLADE_OFFSET_LIMIT,BLADE_OFFSET_LIMIT,1,n=>gloveValue(n)+' cm'),
  range('bladeOffsetY','칼 위치 Y',-BLADE_OFFSET_LIMIT,BLADE_OFFSET_LIMIT,1,n=>gloveValue(n)+' cm'),
  range('bladeOffsetZ','칼 위치 Z',-BLADE_OFFSET_LIMIT,BLADE_OFFSET_LIMIT,1,n=>gloveValue(n)+' cm'),
  {key:'resetBlade',label:'기본값으로'},
  {...recalibrate,label:'주먹 맞추기'},
];
export const cutChoiceCount=CUT_CHOICES.length;
const voice:readonly Row[]=[
  range('musicVolume','음악 음량',0,100,10,n=>n+'%'),
  cycle('lobbyMusicEnabled','로비 음악',[true,false],['켬','끔']),
  {...range('hitVolume','타격음 음량',0,100,10,n=>n+'%'),mode:'boxing'},
  {...range('swordHitVolume','타격음 음량',0,100,10,n=>n+'%'),mode:'sword'},
  {...cycle('hitSound','타격음 종류',['A','B','C'],['A 점프스타일','B 짧고 단단하게','C 깊고 크게']),mode:'boxing'},
  {key:'cutSfx',label:'타격음 종류',mode:'sword',format:p=>cutChoiceLabel(p.cutSfx),step:(p,d)=>stepCutChoice(p.cutSfx,d)},
  cycle('missCueEnabled','놓침 알림음',[true,false],['켬','끔']),
];
const coach:readonly Row[]=[
  ...(rigs.length?[{...cycle('coach','코치',rigs,rigs.map(id=>coachNames[id])),hide:'pausedOrLobby' as const}]:[]),
  cycle('partnerEnabled','운동 파트너',[true,false],['켬','끔']),
  // The coaches at full height come with the HIIT. Without it the chibi is the only partner.
  ...(__HIIT__?[
    {...cycle('partnerWho','파트너',[...partnerPeople,'random'],[...partnerPeople.map(id=>id==='chibi'?'치비 지피짱':id==='qwen'?'큐웬짱':coachNames[id]),'무작위']),partnerOnly:true},
    {...cycle('partnerOutfit','파트너 옷',['gym','casual'],['운동복','평상복']),partnerOnly:true,partnerDressed:true},
  ]:[]),
  {key:'partnerPresets',label:'방향 선택',partnerOnly:true},
  {...range('partnerAngle','파트너 각도',0,140,5,n=>n+'°'),partnerOnly:true},
  {...cycle('partnerSide','파트너 위치',['left','right'],['왼쪽','오른쪽']),partnerOnly:true},
  {...range('partnerSize','파트너 크기',80,130,5,n=>n+'%'),partnerOnly:true},
  cycle('voiceEnabled','음성',[true,false],['켬','끔']),
  range('voiceVolume','코치 음량',0,100,10,n=>n+'%'),
  cycle('voiceDuck','말할 때 음악',['light','normal','deep'],['조금 줄임','보통','많이 줄임']),
  cycle('voiceLanguage','대사 언어',['ko','en'],['한국어','English']),
];
const other:readonly Row[]=[
  {key:'environments',label:'배경',hide:'pausedOrLobby'},
  {...cycle('mood','낮밤',['day','night'],['원래 모습','밤']),hide:'lobby'},
  {...cycle('fx','연출',['high','mid','low'],['높음','보통','낮음']),hide:'paused'},
  {...cycle('art','그래픽 모델',['new','legacy'],['새','이전']),hide:'paused'},
  {...cycle('housing','타깃 모양',housingOptions.map(h=>h.id),housingOptions.map(h=>h.title)),mode:'boxing',hide:'paused'},
  {...cycle('swordBlade','검 종류',bladeChoices,bladeChoices.map(choice=>bladeLabels[choice])),mode:'sword'},
  {...cycle('swordBead','구슬 종류',beadChoices,beadChoices.map(choice=>beadLabels[choice])),mode:'sword'},
  {...cycle('swordShell','원뿔 종류',shellChoices,shellChoices.map(choice=>shellLabels[choice])),mode:'sword'},
  {...cycle('hitImpact','타격 효과',HIT_IMPACT_LEVELS,HIT_IMPACT_LEVELS.map(level=>HIT_IMPACT_LABELS[level])),mode:'boxing'},
];
const tabs={play,voice,coach,other};

export function settingRows(page:SettingsTab,profile:MenuSettings,paused=false,lobby=false,hand=0):readonly Row[]{
  const rows=page==='hands'?(profile.mode==='sword'?swordHands:boxingHands(profile,hand)):tabs[page];
  return rows.filter(row=>
    (!row.mode||row.mode===profile.mode)&&
    (!row.manualOnly||profile.orbSpeedMode==='manual')&&
    (!row.partnerOnly||profile.partnerEnabled)&&
    (!row.partnerDressed||changesClothes(profile.partnerWho))&&
    (!paused||row.hide!=='paused'&&row.hide!=='pausedOrLobby')&&
    (!lobby||row.hide!=='lobby'&&row.hide!=='pausedOrLobby')
  ).map(row=>paused&&row.nextSong?{...row,label:row.label+' (다음 곡)'}:row);
}

const settingsRowsPerPage=9;
export function settingRowsPage(rows:readonly Row[],page:number){
  // The second page should be useful on its own, with all three axes together.
  // Keep the hand selector beside the offsets it affects when hands are unlinked.
  if(rows.length>settingsRowsPerPage){
    for(const [key,first,second] of [
      ['editGloveHand','주먹 기본','위치와 각도'],
      ['glovePositionX','주먹 기본','위치와 각도'],
      ['bladeOffsetX','길이와 각도','위치 조정'],
      ['powerSpeed','속도와 크기','판정과 싱크'],
      ['cutJudge','속도와 크기','판정과 싱크'],
      ['voiceEnabled','운동 파트너','코치 음성'],
    ] as const){
      const split=rows.findIndex(row=>row.key===key);
      if(split<=0||Math.max(split,rows.length-split)>settingsRowsPerPage)continue;
      const index=page>0?1:0;
      return {count:2,index,rows:index?rows.slice(split):rows.slice(0,split),other:index?first:second};
    }
  }
  const count=Math.max(1,Math.ceil(rows.length/settingsRowsPerPage));
  const index=Math.max(0,Math.min(count-1,page));
  return {count,index,rows:rows.slice(index*settingsRowsPerPage,(index+1)*settingsRowsPerPage)};
}

export function stepSetting(profile:MenuSettings,key:string,direction:number){
  const rows=[
    ...Object.values(tabs).flat(),...swordHands,...boxingHands(profile,0),
    ...(profile.separateHands?gloveAxes[1]:[]),
  ];
  const setting=rows.find(row=>row.key===key);
  return setting&&'step' in setting?setting.step(profile,Math.sign(direction)):{};
}
