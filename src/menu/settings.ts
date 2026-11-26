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
import { defaultAudioVolumes } from '../game/audioVolume';

declare module './types' {
  interface MenuSettings { powerSpeed:number }
}

type Setting = { key: keyof MenuSettings; label: string; format(settings: MenuSettings): string; step(settings: MenuSettings, dir: number): Partial<MenuSettings> };
type Action = {key:'recalibrate'|'resetGlove'|'editGloveHand'|'environments';label:string};
type Row=Setting|Action;
export const settingPages=['play','hands','voice','other'] as const;
export type SettingPage=typeof settingPages[number];
export const settingPageLabels={play:'플레이',hands:'주먹',voice:'소리',other:'기타'};
const {angles:defaultAngles,position:defaultPosition}=gloveDefaults();
const rightDefaultPosition=mirrorGlovePosition(defaultPosition);
export const defaultSettings: MenuSettings = {
  coach:currentCoach(),flightLead:FLIGHT_LEAD,mood:'day', housing:'core', contactMargin:DEFAULT_CONTACT_MARGIN, environment: 'lake', fx: 'high', art:'new', gloveShape:'mechanical', hitSound: 'A', hitImpact: 'normal', objectScale: DEFAULT_ORB_SCALE, orbHeightCm:0, duckDepth:'normal',
  gloveX:defaultAngles[0],gloveY:defaultAngles[1],gloveZ:defaultAngles[2],
  rightGloveX:defaultAngles[0],rightGloveY:defaultAngles[1],rightGloveZ:defaultAngles[2],
  glovePositionX:defaultPosition[0],glovePositionY:defaultPosition[1],glovePositionZ:defaultPosition[2],
  rightGlovePositionX:rightDefaultPosition[0],rightGlovePositionY:rightDefaultPosition[1],rightGlovePositionZ:rightDefaultPosition[2],
  separateHands:false,gloveSize:100,
  offsetMs: 0, orbSpeedMode:'auto',orbSpeed:ORB_SPEED_MIN,powerSpeed:DEFAULT_POWER_SPEED, weight: 0, ...voiceDefaults, ...defaultAudioVolumes,
};

function cycle<K extends keyof MenuSettings>(key: K, label: string, values: readonly MenuSettings[K][], labels: readonly string[]): Setting {
  const at = (p: MenuSettings) => Math.max(0, values.indexOf(p[key]));
  return {
    key, label, format: p => labels[at(p)],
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
  cycle('orbSpeedMode',orbSpeedLabel,['auto','manual'],['BPM 자동','직접']),
  range('orbSpeed','직접 속도',ORB_SPEED_MIN,ORB_SPEED_MAX,ORB_SPEED_STEP,n=>n+' m/s'),
  range('powerSpeed','강타 기준 속도',POWER_SPEED_MIN,POWER_SPEED_MAX,POWER_SPEED_STEP,n=>n+' m/s'),
  range('flightLead','미리 보이는 시간',MIN_FLIGHT_LEAD,5,.2,n=>n.toFixed(1)+'초'),
  cycle('contactMargin', '타격 부위 여유', ['wide','normal','narrow'], ['넓게','보통','좁게']),
  range('orbHeightCm','타깃 높이',ORB_HEIGHT_MIN_CM,ORB_HEIGHT_MAX_CM,ORB_HEIGHT_STEP_CM,n=>signed(n)+' cm'),
  cycle('duckDepth','숙이기 깊이',DUCK_DEPTHS,DUCK_DEPTHS.map(depth=>DUCK_LABELS[depth])),
  {key:'objectScale',label:'타깃 크기',format:p=>formatOrbScale(p.objectScale),step:(p,d)=>{
    const i=ORB_SCALES.findIndex(scale=>scale===p.objectScale);
    const next=ORB_SCALES[Math.max(0,Math.min(ORB_SCALES.length-1,i+d))];
    return next===p.objectScale?{}:{objectScale:next};
  }},
];

const angleLabels=['숙임','돌림','비틀림'];
const positionLabels=['좌우','상하','앞뒤'];
const gloveValue=(n:number)=>n<0?`−${-n}`:n>0?`+${n}`:'0';
export const gloveAngleKeys=['gloveX','gloveY','gloveZ','rightGloveX','rightGloveY','rightGloveZ'] as const;
export const glovePositionKeys=['glovePositionX','glovePositionY','glovePositionZ','rightGlovePositionX','rightGlovePositionY','rightGlovePositionZ'] as const;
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
const recalibrate:Action={key:'recalibrate',label:'글러브 맞추기'};
const moodSetting=cycle('mood','낮밤',['day','night'],['원래 모습','밤']);
const voice:readonly Row[]=[
  range('musicVolume','음악 음량',0,100,10,n=>n+'%'),
  range('hitVolume','타격음 음량',0,100,10,n=>n+'%'),
  cycle('hitSound', '타격음 종류', ['A', 'B', 'C'], ['A 점프스타일', 'B 짧고 단단하게', 'C 깊고 크게']),
  cycle('hitImpact', '타격 효과', HIT_IMPACT_LEVELS,HIT_IMPACT_LEVELS.map(level=>HIT_IMPACT_LABELS[level])),
  ...(rigs.length?[cycle('coach','코치',rigs,rigs.map(id=>coachNames[id]))]:[]),
  cycle('voiceEnabled','음성',[true,false],['켬','끔']),
  range('voiceVolume','코치 음량',0,100,10,n=>n+'%'),
  cycle('voiceDuck','말할 때 음악',['light','normal','deep'],['조금 줄임','보통','많이 줄임']),
  cycle('voiceLanguage','대사 언어',['ko','en'],['한국어','English']),
];
const other:readonly Row[]=[
  {key:'environments',label:'배경'},
  moodSetting,
  cycle('fx', '연출', ['high', 'mid', 'low'], ['높음', '보통', '낮음']),
  cycle('art', '그래픽 모델', ['new','legacy'], ['새', '이전']),
  cycle('gloveShape', '주먹 모양', ['mechanical','sport'], ['기계팔','스포츠 장갑']),
  cycle('housing','타깃 모양',housingOptions.map(h=>h.id),housingOptions.map(h=>h.title)),
  range('offsetMs', '싱크', -200, 200, 10, n => signed(n) + ' ms'),
  range('weight', '몸무게', 0, 250, 1, n => n ? n + ' kg' : '미입력'),
];

export function settingRows(page:SettingPage,profile:MenuSettings,paused=false,lobby=false,hand=0):readonly Row[]{
  if(page==='other')return lobby?other.filter(row=>row.key!=='environments'&&row.key!=='mood'):other;
  if(page==='voice')return lobby||paused?voice.filter(row=>row.key!=='coach'):voice;
  if(page==='play'){
    const rows=play.filter(row=>(row.key!=='orbSpeed'||profile.orbSpeedMode==='manual')&&(!paused||row.key!=='objectScale'));
    return paused?[...rows.map(row=>row.key==='orbSpeedMode'||row.key==='flightLead'?{...row,label:row.label+' (다음 곡)'}:row),moodSetting]:rows;
  }
  return [recalibrate,handShare,...(profile.separateHands?[{key:'editGloveHand',label:hand===0?'왼손 조정 중 · 오른손으로':'오른손 조정 중 · 왼손으로'} as const]:[]),
    ...gloveAxes[profile.separateHands?hand:0],handSize,resetGlove];
}

export function stepSetting(profile: MenuSettings, key: string, direction: number) {
  const setting = [...play,...voice,...other,handSize,handShare,...gloveAxes[0],...(profile.separateHands?gloveAxes[1]:[])].find(item => item.key === key);
  return setting && 'step' in setting ? setting.step(profile, Math.sign(direction)) : {};
}
