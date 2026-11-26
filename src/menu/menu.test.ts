import { expect, it } from 'vitest';
import { resolveSelection } from './controller';
import { previewStart } from './preview';
import { speechLines } from './speech';
import { defaultSettings, settingRows, stepSetting } from './settings';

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
  expect(rows.find(row => row.key === 'environments')).toEqual({ key: 'environments', label: '배경' });
  expect(defaultSettings.mood).toBe('day');
  const mood = rows.find(row => row.key === 'mood');
  expect(mood?.label).toBe('낮밤');
  expect(mood && 'format' in mood && mood.format(defaultSettings)).toBe('원래 모습');
  expect(stepSetting(defaultSettings, 'mood', 1)).toEqual({ mood: 'night' });
  expect(stepSetting({ ...defaultSettings, mood: 'night' }, 'mood', 1)).toEqual({ mood: 'day' });
});

it('groups both volume controls with the strike and coach settings in lobby and pause', () => {
  for(const paused of [false,true]){
    const rows = settingRows('voice',defaultSettings,paused,!paused);
    expect(rows.slice(0,4).map(row=>row.key)).toEqual(['musicVolume','hitVolume','hitSound','hitImpact']);
    for(const [key,label,value] of [
      ['musicVolume','음악 음량','100%'],
      ['hitVolume','타격음 음량','100%'],
      ['voiceVolume','코치 음량','80%'],
    ]){
      const row = rows.find(row=>row.key===key);
      expect(row?.label).toBe(label);
      expect(row && 'format' in row && row.format(defaultSettings)).toBe(value);
    }
  }
  for(const key of ['musicVolume','hitVolume'] as const){
    expect(stepSetting(defaultSettings,key,1)).toEqual({});
    expect(stepSetting(defaultSettings,key,-1)).toEqual({[key]:90});
    expect(stepSetting({...defaultSettings,[key]:10},key,-1)).toEqual({[key]:0});
    expect(stepSetting({...defaultSettings,[key]:0},key,-1)).toEqual({});
  }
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
