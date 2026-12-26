import { expect, it } from 'vitest';
import { resolveSelection } from './controller';
import { previewStart } from './preview';
import { speechLines } from './speech';
import { defaultSettings, readSettingsVolumes, resetBladeSettings, settingPages, settingRows, settingRowsPage, stepSetting } from './settings';
import {bladeChoices,bladeLabels} from '../objects/swords/blades';
import {drawPartner,partnerDefaults,partnerPeople,partnerPresets,readPartnerSettings,type PartnerPerson} from '../partner/settings';

it('restores old partner profiles, including a disabled or parallel companion',()=>{
  expect(readPartnerSettings({})).toEqual(partnerDefaults);
  expect(readPartnerSettings({partnerSide:'left',partnerEnabled:false,partnerAngle:0,partnerSize:127}))
    .toEqual({...partnerDefaults,partnerSide:'left',partnerEnabled:false,partnerAngle:0,partnerSize:125});
  expect(readPartnerSettings({partnerWho:'nobody',partnerOutfit:'swim'} as never)).toEqual(partnerDefaults);
  expect(readPartnerSettings({partnerWho:'random',partnerOutfit:'casual'})).toMatchObject({partnerWho:'random',partnerOutfit:'casual'});
  expect(readPartnerSettings({partnerSize:NaN,partnerAngle:Infinity})).toEqual(partnerDefaults);
  expect(readPartnerSettings({partnerSize:14,partnerAngle:200})).toMatchObject({partnerSize:80,partnerAngle:140});
});
it('supports both presets and bounded fine adjustment on either coach panel',()=>{
  expect(partnerPresets.map(p=>p.angle)).toEqual([0,75,105,140]);
  expect(defaultSettings).toMatchObject({partnerSide:'right',partnerAngle:105,partnerSize:100});
  for(const paused of [false,true]){
    const off=settingRows('coach',{...defaultSettings,partnerEnabled:false},paused,!paused);
    expect(off.filter(r=>r.partnerOnly)).toHaveLength(0);
    expect(off.some(r=>r.key==='voiceEnabled')).toBe(true);
  }
  expect(stepSetting(defaultSettings,'partnerAngle',-1)).toEqual({partnerAngle:100});
  expect(stepSetting(defaultSettings,'partnerSize',1)).toEqual({partnerSize:105});
  expect(stepSetting(defaultSettings,'partnerSide',-1)).toEqual({partnerSide:'left'});
  expect(stepSetting({...defaultSettings,partnerSize:130},'partnerSize',1)).toEqual({});
  expect(stepSetting({...defaultSettings,partnerAngle:0},'partnerAngle',-1)).toEqual({});
});

it('lets the player pick the partner and her clothes, or leave it to chance',()=>{
  const keys=(partnerWho:typeof defaultSettings.partnerWho)=>settingRows('coach',{...defaultSettings,partnerWho},false,true).map(r=>r.key);
  let profile=defaultSettings;const met=[profile.partnerWho];
  while(met.length<=partnerPeople.length){profile={...profile,...stepSetting(profile,'partnerWho',1)};met.push(profile.partnerWho);}
  expect(met).toEqual([...partnerPeople,'random']);
  expect(stepSetting(profile,'partnerWho',1)).toEqual({partnerWho:'chibi'});
  expect(keys('chibi')).not.toContain('partnerOutfit');
  for(const who of ['chatjip','claude','random'] as const){
    expect(keys(who).slice(0,3)).toEqual(['partnerEnabled','partnerWho','partnerOutfit']);
    for(const lobby of [true,false])expect(settingRowsPage(settingRows('coach',{...defaultSettings,partnerWho:who},!lobby,lobby),0)).toMatchObject({count:2,other:'코치 음성'});
  }
});
it('draws every coach by chance, never the same one twice in a row',()=>{
  let last:PartnerPerson|undefined;const met=new Set<string>();
  for(let i=0;i<200;i++){const next=drawPartner(last);expect(next).not.toBe(last);met.add(last=next);}
  expect([...met].sort()).toEqual(partnerPeople.filter(id=>id!=='chibi').sort());
  expect(drawPartner(undefined,()=>1)).toBe('grok');
});

it('keeps axis groups and the active hand together in both settings panels',()=>{
  for(const paused of [true,false]){
    for(const hand of [0,1]){
      const rows=settingRows('hands',{...defaultSettings,separateHands:true},paused,!paused,hand);
      const first=settingRowsPage(rows,0),second=settingRowsPage(rows,1);
      expect(first.other).toBe('위치와 각도');
      expect(second.rows.map(r=>r.key)).toEqual(['editGloveHand',...(hand?
        ['rightGlovePositionX','rightGlovePositionY','rightGlovePositionZ','rightGloveX','rightGloveY','rightGloveZ']:
        ['glovePositionX','glovePositionY','glovePositionZ','gloveX','gloveY','gloveZ']),'resetGlove']);
      expect([...first.rows,...second.rows]).toEqual(rows);
    }
    const sword=settingRows('hands',{...defaultSettings,mode:'sword'},paused,!paused);
    const first=settingRowsPage(sword,0),second=settingRowsPage(sword,1);
    expect(first.rows.slice(-3).map(r=>r.key)).toEqual(['bladeAngleX','bladeAngleY','bladeAngleZ']);
    expect(second.rows.slice(0,3).map(r=>r.key)).toEqual(['bladeOffsetX','bladeOffsetY','bladeOffsetZ']);
    expect([...first.rows,...second.rows]).toEqual(sword);
  }
});

it('avoids isolating weight on a page when manual speed is enabled',()=>{
  for(const mode of ['boxing','sword'] as const){
    const rows=settingRows('play',{...defaultSettings,mode,orbSpeedMode:'manual'});
    const first=settingRowsPage(rows,-1),second=settingRowsPage(rows,7);
    expect(first.other).toBe('판정과 싱크');
    expect(second.rows.length).toBeGreaterThanOrEqual(4);
    expect([...first.rows,...second.rows]).toEqual(rows);
  }
});

it('cycles every sword blade label immediately before the bead row',()=>{
  const sword={...defaultSettings,mode:'sword' as const};
  const rows=settingRows('other',sword);
  const index=rows.findIndex(row=>row.key==='swordBlade');
  const row=rows[index];
  expect(row.label).toBe('검 종류');
  expect(rows[index+1].key).toBe('swordBead');
  expect(settingRows('other',defaultSettings).some(option=>option.key==='swordBlade')).toBe(false);
  if(!('format' in row))throw Error('검 종류 값이 없습니다.');
  let current:MenuSettings=sword;
  for(const blade of [...bladeChoices,bladeChoices[0]]){
    expect(current.swordBlade).toBe(blade);
    expect(row.format(current)).toBe(bladeLabels[blade]);
    current={...current,...stepSetting(current,row.key,1)};
  }
});
import type { MenuSettings } from './types';

it('honors web selection and falls back to a chart that exists', () => {
  const songs = [
    { id: 'one', title: 'One', duration: 120, bpm: 128, charts: { easy: '1.json' } },
    { id: 'two', title: 'Two', duration: 90, bpm: 150, charts: { normal: '2.json', hard: '3.json' } },
  ];
  expect(resolveSelection(songs, { songId: 'two', difficulty: 'hard' })).toEqual({ songId: 'two', difficulty: 'hard' });
  expect(resolveSelection(songs, { songId: 'one', difficulty: 'normal' })).toEqual({ songId: 'one', difficulty: 'easy' });
  expect(resolveSelection(songs, { songId: 'missing' })).toEqual({ songId: 'one', difficulty: 'easy' });
  expect(resolveSelection([])).toEqual({ songId: '', difficulty: 'normal' });
});

it('emits a single adjusted setting, with precise steps and capped ranges', () => {
  expect(stepSetting(defaultSettings, 'objectScale', 1)).toEqual({ objectScale: 1.375 });
  expect(stepSetting(defaultSettings,'objectScale',-1)).toEqual({objectScale:1.125});
  expect(stepSetting({...defaultSettings,objectScale:2},'objectScale',1)).toEqual({});
  expect(stepSetting(defaultSettings,'duckDepth',-1)).toEqual({duckDepth:'shallow'});
  expect(stepSetting(defaultSettings,'duckDepth',1)).toEqual({duckDepth:'deep'});
  expect(stepSetting(defaultSettings,'orbHeightCm',1)).toEqual({orbHeightCm:2});
  expect(stepSetting({...defaultSettings,orbHeightCm:10},'orbHeightCm',1)).toEqual({});
  expect(stepSetting(defaultSettings, 'art', 1)).toEqual({ art: 'legacy' });
  expect(stepSetting(defaultSettings,'hitImpact',-1)).toEqual({hitImpact:'soft'});
  expect(stepSetting(defaultSettings,'hitImpact',1)).toEqual({hitImpact:'strong'});
  expect(stepSetting({...defaultSettings,hitImpact:'strong'},'hitImpact',1)).toEqual({hitImpact:'soft'});
  expect(stepSetting(defaultSettings,'gloveX',-1)).toEqual({gloveX:44});
  expect(stepSetting(defaultSettings,'glovePositionX',1)).toEqual({glovePositionX:-1});
  expect(stepSetting({...defaultSettings,glovePositionX:12},'glovePositionX',1)).toEqual({});
  expect(stepSetting({...defaultSettings,separateHands:true},'rightGlovePositionX',1)).toEqual({rightGlovePositionX:2});
  expect(stepSetting(defaultSettings,'orbSpeedMode',1)).toEqual({orbSpeedMode:'manual'});
  expect(stepSetting(defaultSettings,'orbSpeed',1)).toEqual({orbSpeed:9});
  expect(stepSetting({...defaultSettings,orbSpeed:14},'orbSpeed',1)).toEqual({orbSpeed:15});
  expect(stepSetting({...defaultSettings,orbSpeed:15},'orbSpeed',1)).toEqual({});
  expect(stepSetting({...defaultSettings,orbSpeed:8},'orbSpeed',-1)).toEqual({});
  expect(defaultSettings.contactMargin).toBe('wide');
  expect(stepSetting(defaultSettings,'powerSpeed',1)).toEqual({});
  expect(stepSetting(defaultSettings,'powerSpeed',-1)).toEqual({powerSpeed:14});
  expect(stepSetting({...defaultSettings,powerSpeed:10},'powerSpeed',-1)).toEqual({});
  expect(stepSetting(defaultSettings, 'offsetMs', 1)).toEqual({ offsetMs: 10 });
  expect(stepSetting(defaultSettings, 'weight', 1)).toEqual({ weight: 65 });
  expect(stepSetting({ ...defaultSettings, weight: 77 }, 'weight', 1)).toEqual({ weight: 78 });
  expect(stepSetting({ ...defaultSettings, offsetMs: -200 }, 'offsetMs', -1)).toEqual({});
});

it('opens the venue cards from settings and defaults brightness to the original look', () => {
  const rows = settingRows('other', defaultSettings);
  expect(rows.find(row => row.key === 'environments')).toMatchObject({ key: 'environments', label: '배경' });
  expect(defaultSettings.mood).toBe('day');
  const mood = rows.find(row => row.key === 'mood');
  expect(mood?.label).toBe('낮밤');
  expect(mood && 'format' in mood && mood.format(defaultSettings)).toBe('원래 모습');
  expect(stepSetting(defaultSettings, 'mood', 1)).toEqual({ mood: 'night' });
  expect(stepSetting({ ...defaultSettings, mood: 'night' }, 'mood', 1)).toEqual({ mood: 'day' });
});

it('uses the same two hit sound labels while displaying and stepping the selected mode’s values',()=>{
  const settings={...defaultSettings,hitVolume:80,swordHitVolume:30,hitSound:'B' as const,cutSfx:'sliceAir' as const};
  for(const [mode,volume,choice,percent,value] of [
    ['boxing','hitVolume','hitSound','80%','B 짧고 단단하게'],
    ['sword','swordHitVolume','cutSfx','30%','날 선 바람'],
  ] as const){
    const profile={...settings,mode};
    const rows=settingRows('voice',profile,true).filter(row=>'format' in row);
    expect(rows.slice(0,4).map(row=>[row.key,row.label,row.format(profile)])).toEqual([
      ['musicVolume','음악 음량','100%'],['lobbyMusicEnabled','로비 음악','켬'],[volume,'타격음 음량',percent],[choice,'타격음 종류',value],
    ]);
  }
  expect(stepSetting(settings,'hitSound',1)).toEqual({hitSound:'C'});
  expect(stepSetting({...settings,mode:'sword'},'cutSfx',1)).toEqual({cutSfx:'sliceQuick'});
  for(const key of ['musicVolume','hitVolume','swordHitVolume'] as const){
    expect(stepSetting(defaultSettings,key,1)).toEqual({});
    expect(stepSetting(defaultSettings,key,-1)).toEqual({[key]:90});
    expect(stepSetting({...defaultSettings,[key]:10},key,-1)).toEqual({[key]:0});
    expect(stepSetting({...defaultSettings,[key]:0},key,-1)).toEqual({});
  }
});

it('migrates an older hit volume once, including silence, and persists independent values',()=>{
  expect(readSettingsVolumes({})).toEqual({musicVolume:100,hitVolume:100,swordHitVolume:100});
  expect(readSettingsVolumes({hitVolume:0}).swordHitVolume).toBe(0);
  const saved=JSON.parse(JSON.stringify(readSettingsVolumes({musicVolume:80,hitVolume:63})));
  expect(saved).toEqual({musicVolume:80,hitVolume:60,swordHitVolume:60});
  expect(readSettingsVolumes({...saved,hitVolume:90})).toEqual({musicVolume:80,hitVolume:90,swordHitVolume:60});
  expect(readSettingsVolumes({...saved,hitVolume:90,swordHitVolume:0}).swordHitVolume).toBe(0);
});

it('prefers analyzable chorus or high energy, keeping the full excerpt in the song', () => {
  expect(previewStart(100)).toBe(35);
  expect(previewStart(10)).toBe(0);
  expect(previewStart(100, [{ t: 60, type: 'chorus', energy: .8 }, { t: 92, type: 'chorus', energy: 1 }])).toBe(60);
  expect(previewStart(100, [{ t: 80, type: 'chorus', energy: 1 }])).toBe(35);
  expect(previewStart(100, [{ t: 31, type: 'mid', energy: .55 }, { t: 49, type: 'high', energy: .8 }])).toBe(49);
  expect(previewStart(100, [{ t: 30, type: 'mid', energy: .68 }, { t: 49, type: 'high', energy: .73 }])).toBe(35);
});

it('balances coach lines at word boundaries and avoids orphaned punctuation or words', () => {
  const measure = (text: string) => text.length;
  expect(speechLines('확인했어 . 오늘은 뭐 칠래?', 11, measure)).toEqual(['확인했어.', '오늘은 뭐 칠래?']);
  expect(speechLines('천천히 골라. 아직 안 시작했어.', 12, measure)).toEqual(['천천히 골라.', '아직 안 시작했어.']);
  expect(speechLines('잘 쳤어.', 12, measure)).toEqual(['잘 쳤어.']);
});
it('keeps sword shell and cut sound choices separate from boxing settings',()=>{
  const sword={...defaultSettings,mode:'sword' as const};
  expect(settingRows('hands',sword).map(row=>row.label)).toEqual([
    '트리거로 맞추기','칼 길이','칼 각도 X','칼 각도 Y','칼 각도 Z','칼 위치 X','칼 위치 Y','칼 위치 Z','기본값으로','주먹 맞추기',
  ]);
  expect(defaultSettings.cutSfx).toBe('sliceAir');expect(defaultSettings.hitSound).toBe('A');
  for(const mode of ['boxing','sword'] as const)
    expect(settingRows('voice',{...defaultSettings,mode}).map(row=>row.label)).not.toContain('검 휘두르는 소리');
  const labels:string[]=[];
  let current:MenuSettings={...sword,hitSound:'C'};
  for(let n=0;n<3;n++){
    labels.push((settingRows('voice',current).find(row=>row.key==='cutSfx') as {format(p:typeof current):string}).format(current));
    current={...current,...stepSetting(current,'cutSfx',1)};
    expect(current.hitSound).toBe('C');
  }
  expect(labels).toEqual(['날 선 바람','짧은 연타 바람','얇은 금속 잔향']);
  expect(stepSetting(sword,'cutSfx',1)).toEqual({cutSfx:'sliceQuick'});
  expect(stepSetting({...sword,cutSfx:'sliceQuick'},'cutSfx',1)).toEqual({cutSfx:'sliceMetal'});
  expect(stepSetting({...sword,cutSfx:'sliceMetal'},'cutSfx',1)).toEqual({cutSfx:'sliceAir'});
  expect(stepSetting(sword,'cutSfx',-1)).toEqual({cutSfx:'sliceMetal'});
  expect(current.cutSfx).toBe('sliceAir');
  expect(stepSetting(sword,'lobbyMusicEnabled',1)).toEqual({lobbyMusicEnabled:false});
});

const boxingAxes=[
  'glovePositionX','glovePositionY','glovePositionZ','gloveX','gloveY','gloveZ',
];
const swordAxes=[
  'bladeLength','bladeAngleX','bladeAngleY','bladeAngleZ','bladeOffsetX','bladeOffsetY','bladeOffsetZ',
];
const coachControls=['partnerEnabled','partnerWho','partnerPresets','partnerAngle','partnerSide','partnerSize','voiceEnabled','voiceVolume','voiceDuck','voiceLanguage'];
const boxingSound=['musicVolume','lobbyMusicEnabled','hitVolume','hitSound','missCueEnabled'];
const swordSound=['musicVolume','lobbyMusicEnabled','swordHitVolume','cutSfx','missCueEnabled'];
const boxingHands=['triggerAlign','recalibrate','gloveShape','gloveSize','separateHands','editGloveHand',...boxingAxes,'resetGlove'];
const swordHands=['triggerAlign',...swordAxes,'resetBlade','recalibrate'];
const boxingPlay=[
  'orbSpeedMode','orbSpeed','flightLead','objectScale','orbHeightCm','duckDepth','powerSpeed','contactMargin','offsetMs','weight',
];
const swordPlay=[
  'orbSpeedMode','orbSpeed','flightLead','objectScale','swordSpread','duckDepth','cutJudge','cutSpeed','offsetMs','weight',
];

it.each([
  ['boxing','lobby',[boxingPlay,boxingHands,boxingSound,coachControls,['fx','art','housing','hitImpact']]],
  ['boxing','paused',[
    ['orbSpeedMode','orbSpeed','flightLead','orbHeightCm','duckDepth','powerSpeed','contactMargin'],
    ['triggerAlign','recalibrate','gloveSize','separateHands','editGloveHand',...boxingAxes,'resetGlove'],
    boxingSound,coachControls,['mood','hitImpact'],
  ]],
  ['boxing','normal',[boxingPlay,boxingHands,boxingSound,['coach',...coachControls],['environments','mood','fx','art','housing','hitImpact']]],
  ['sword','lobby',[swordPlay,swordHands,swordSound,coachControls,['fx','art','swordBlade','swordBead','swordShell']]],
  ['sword','paused',[
    ['orbSpeedMode','orbSpeed','flightLead','duckDepth','cutSpeed'],swordHands,swordSound,coachControls,['mood','swordBlade','swordBead','swordShell'],
  ]],
  ['sword','normal',[swordPlay,swordHands,swordSound,['coach',...coachControls],['environments','mood','fx','art','swordBlade','swordBead','swordShell']]],
] as const)('orders every row and keeps its individual binding in %s / %s',(mode,context,expected)=>{
  const profile={...defaultSettings,mode,orbSpeedMode:'manual' as const,separateHands:true};
  const paused=context==='paused',lobby=context==='lobby';
  expect(settingPages).toEqual(['play','hands','voice','coach','other']);
  const tabs=settingPages.map(tab=>settingRows(tab,profile,paused,lobby));
  expect(tabs.map(rows=>rows.map(row=>row.key))).toEqual(expected);
  const keys=tabs.flat().map(row=>row.key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(tabs[0].filter(row=>row.label.endsWith(' (다음 곡)')).map(row=>row.key)).toEqual(paused?['orbSpeedMode','flightLead']:[]);
  expect(settingRows('play',{...profile,orbSpeedMode:'auto'},paused,lobby).map(row=>row.key)).not.toContain('orbSpeed');
  for(const rows of tabs){
    const count=settingRowsPage(rows,0).count;
    const pages=Array.from({length:count},(_,page)=>settingRowsPage(rows,page).rows);
    expect(pages.flat()).toEqual(rows);
    expect(pages.every(page=>page.length<=9)).toBe(true);
    for(const row of rows){
      const forward=stepSetting(profile,row.key,1),back=stepSetting(profile,row.key,-1);
      if('step' in row){
        expect([forward,back].some(patch=>Object.keys(patch).length>0),row.key).toBe(true);
        for(const patch of [forward,back])if(Object.keys(patch).length){
          expect(Object.keys(patch)).toEqual([row.key]);
          expect(patch[row.key]).not.toBe(profile[row.key]);
        }
      }else{
        expect(forward).toEqual({});
        expect(back).toEqual({});
      }
    }
  }
});

it('retains the prior setting keys once, including the separately adjustable right hand',()=>{
  const shared=[
    'triggerAlign','orbSpeedMode','orbSpeed','flightLead','duckDepth','objectScale','musicVolume','lobbyMusicEnabled','missCueEnabled',
    'coach','partnerEnabled','partnerWho','partnerPresets','partnerAngle','partnerSide','partnerSize','voiceEnabled','voiceVolume','voiceDuck','voiceLanguage','environments','mood','fx','art','offsetMs','weight',
  ];
  // The old hands page exposed these keys in both modes. They tune the boxing glove and remain
  // available in sword's calibration guide wherever they affect the blade pose.
  const oldHands=[
    'recalibrate','separateHands','editGloveHand','glovePositionX','glovePositionY','glovePositionZ',
    'gloveX','gloveY','gloveZ','rightGlovePositionX','rightGlovePositionY','rightGlovePositionZ',
    'rightGloveX','rightGloveY','rightGloveZ','gloveSize','resetGlove',
  ];
  const boxing=[...shared,...oldHands,'powerSpeed','contactMargin','orbHeightCm','hitVolume','hitSound','hitImpact','gloveShape','housing'];
  const sword=[...shared,'recalibrate','swordSpread','cutSfx','bladeLength','bladeAngleX','bladeAngleY','bladeAngleZ',
    'bladeOffsetX','bladeOffsetY','bladeOffsetZ','cutSpeed','cutJudge','swordBlade','swordBead','swordShell','swordHitVolume','resetBlade'];
  for(const [mode,wanted] of [['boxing',boxing],['sword',sword]] as const){
    const profile={...defaultSettings,mode,orbSpeedMode:'manual' as const,separateHands:true};
    const primary=settingPages.flatMap(tab=>settingRows(tab,profile).map(row=>row.key));
    const otherHand=settingRows('hands',profile,false,false,1).filter(row=>row.key.startsWith('rightGlove'));
    expect([...primary,...otherHand.map(row=>row.key)].sort()).toEqual([...wanted].sort());
    for(const row of otherHand){
      const patch=stepSetting(profile,row.key,1);
      expect(Object.keys(patch)).toEqual([row.key]);
      if('step' in row)expect(patch[row.key]).not.toBe(profile[row.key]);
    }
  }
});

it('resets just the seven blade pose settings',()=>{
  expect(resetBladeSettings()).toEqual({
    bladeLength:1,bladeAngleX:0,bladeAngleY:0,bladeAngleZ:0,bladeOffsetX:0,bladeOffsetY:0,bladeOffsetZ:0,
  });
});
