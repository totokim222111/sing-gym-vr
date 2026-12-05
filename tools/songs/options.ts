import { parseArgs } from 'node:util';
import { levels, swordBounds, swordPatterns, maxHpm, presetNames, rateLimitBounds, restLimitBounds, tuningLimits, tuningRanges,
  type RateLimits, type RestLimits, type Settings, type Tuning } from '../../src/chartgen/settings';

const swordFlags = {
  'sword-gap':'gap', 'sword-same-gap':'sameHandGap', 'sword-reset':'reset', 'sword-notes-15s':'notes15s',
  'sword-burst':'burst','sword-breather':'breather','sword-doubles':'doubles',
} as const;
export const swordOptions = Object.fromEntries([...Object.keys(swordFlags),'sword-patterns'].map(k=>[k,{type:'string' as const}]));
export const swordHelp = '소드 한도 (공통 또는 쉬움/보통/어려움)\n'+
  '  --sword-gap 0.33/0.20/0.125  --sword-same-gap 0.60/0.36/0.22  --sword-reset 0.60/0.45/0.35\n'+
  '  --sword-notes-15s 30/48/0  --sword-burst 3/4/0  --sword-breather 1.5/1.2/1.2  --sword-doubles 0.10/0.18/0.23\n  --sword-patterns cardinal/diagonal/full';
export function parseSwordLimits(values:Partial<Record<string,unknown>>):Settings['sword'] {
  const sword:NonNullable<Settings['sword']>={};
  const patterns=values['sword-patterns'];
  if(typeof patterns==='string'){
    const parts=patterns.split('/');
    if(parts.length!==1 && parts.length!==3)throw Error('베기 방향은 하나 또는 세 개를 입력하세요.');
    levels.forEach((d,i)=>{
      const value=swordPatterns.find(p=>p===(parts[i]??parts[0]));
      if(!value)throw Error('베기 방향은 cardinal, diagonal, full 중에서 선택하세요.');
      sword[d]={patterns:value};
    });
  }
  for(const [flag,key] of Object.entries(swordFlags)){
    const raw=values[flag];if(typeof raw!=='string')continue;
    const parts=raw.split('/'), [min,max]=swordBounds[key];
    if(parts.length!==1 && parts.length!==3)throw Error('--'+flag+' 값은 하나 또는 세 개를 입력하세요.');
    levels.forEach((d,i)=>{
      const part=parts[i]??parts[0], value=Number(part);
      if(!part.trim()||!Number.isFinite(value)||value<min||value>max||key==='notes15s'&&!Number.isInteger(value))
        throw Error('--'+flag+' 값은 '+min+'~'+max+' 범위로 입력하세요.');
      (sword[d]??={})[key]=value;
    });
  }
  return sword;
}

const rateFlags = {
  'punch-gap': 'punchGap', 'same-hand-gap': 'sameHandGap', 'notes-15s': 'notes15s',
  'burst-seconds': 'burst', 'breather-seconds': 'breather',
} as const;
export const rateOptions = Object.fromEntries(Object.keys(rateFlags).map((flag) => [flag, { type: 'string' as const }]));
export const rateHelp = '  --punch-gap 0.45/0.31  --same-hand-gap 0.71/0.50  --notes-15s 24/36\n' +
  '  --burst-seconds 3/4  --breather-seconds 1.5/1.2\n' +
  '속도 한도는 공통 값 또는 쉬움/보통 순서로 입력합니다.';

export function parseRateLimits(values: Partial<Record<string, unknown>>): Settings['limits'] {
  const limits = { easy: {} as Partial<RateLimits>, normal: {} as Partial<RateLimits> };
  for (const [flag, key] of Object.entries(rateFlags)) {
    const raw = values[flag];
    if (typeof raw !== 'string') continue;
    const parts = raw.split('/');
    if (parts.length > 2) throw Error(`--${flag}: 공통 값 또는 쉬움/보통 순서로 입력하세요.`);
    const [min, max] = rateLimitBounds[key], integer = key === 'notes15s';
    for (const [i, d] of (['easy', 'normal'] as const).entries()) {
      const part = parts[i] ?? parts[0];
      const value = Number(part);
      if (!part.trim() || !Number.isFinite(value) ||
          value < min || value > max || integer && !Number.isInteger(value))
        throw Error(`--${flag}: ${min}~${max} 범위의 ${integer ? '정수' : '수'}를 입력하세요.`);
      limits[d][key] = value;
    }
  }
  return limits;
}

const restFlags = {
  'intense-target-seconds': 'targetSeconds', 'intense-max-seconds': 'maxSeconds',
  'rest-min-seconds': 'minSeconds', 'rest-density': 'density',
} as const;
export const restOptions = Object.fromEntries(Object.keys(restFlags).map((flag) => [flag, { type: 'string' as const }]));
export const restHelp = '  --intense-target-seconds 30  --intense-max-seconds 60  --rest-min-seconds 8\n' +
  '  --rest-density 0.5/0.6/0.8\n' +
  '구절 휴식은 공통 값 또는 쉬움/보통/어려움 순서로 입력합니다.';

export function parseRestLimits(values: Partial<Record<string, unknown>>): NonNullable<Settings['rests']> {
  const rests: NonNullable<Settings['rests']> = {};
  for (const [flag, key] of Object.entries(restFlags)) {
    const raw = values[flag];
    if (typeof raw !== 'string') continue;
    const parts = raw.split('/');
    if (parts.length !== 1 && parts.length !== levels.length)
      throw Error(`--${flag}: 공통 값 또는 쉬움/보통/어려움 순서로 입력하세요.`);
    const [min, max] = restLimitBounds[key];
    for (const [i, d] of levels.entries()) {
      const part = parts[i] ?? parts[0];
      const value = Number(part);
      if (!part.trim() || !Number.isFinite(value) || value < min || value > max)
        throw Error(`--${flag}: ${min}~${max} 범위의 수를 입력하세요.`);
      const patch: Partial<RestLimits> = (rests[d] ??= {});
      patch[key] = value;
    }
  }
  return rests;
}

const scalars = {
  mpm: 'mpm', 'squat-gap': 'squatGap', 'weave-max': 'weaveMax', 'weave-ms': 'weaveMs',
  'step-max': 'stepMax', 'combo-repeats': 'repeats', 'combo-body-chance': 'comboBodyChance',
  'same-hand-max': 'sameHandMax', 'short-rest': 'shortRest', 'mid-rest': 'midRest', intensity: 'intensity',
} as const;
const ranges = { 'squat-beats': 'squatBeats', 'combo-length': 'comboLength' } as const;
const mixes = { 'body-mix': 'bodyMix', 'punch-mix': 'punchMix' } as const;

export const help = `npm run songs:add -- <mp3|ogg|m4a|wav|flac> [옵션]
  --title --artist --bpm --offset-ms --stems <directory|stems.wav>
  --preset balanced|lower-body|upper-body|endurance  --seed 정수
  --hpm 96/126/300  --mpm 8/10/9  --body-frequency 1
  --body-mix 28,40,16,16  --punch-mix 55,25,15,5
  --squat-beats 4:6  --squat-gap 4  --weave-max 3  --weave-ms 700  --step-max 2
  --combo-length 3:4  --combo-repeats 3  --combo-body-chance 0.35  --same-hand-max 2
  --short-rest 4  --mid-rest 12  --intensity 1
타격·몸 동작·세부 조절 값은 하나를 공통 적용하거나 쉬움/보통/어려움 순서로 입력합니다.
${rateHelp}
${restHelp}\n${swordHelp}`;

export function songOptions() {
  const args = parseArgs({ allowPositionals: true, options: {
    ...Object.fromEntries(['title', 'artist', 'stems', 'bpm', 'offset-ms', 'preset', 'seed', 'hpm', 'body-frequency',
      ...Object.keys(scalars), ...Object.keys(ranges), ...Object.keys(mixes)].map((key) => [key, { type: 'string' }])),
    ...rateOptions, ...restOptions, ...swordOptions,
    help: { type: 'boolean' },
  } });
  const values: Partial<Record<string, unknown>> = args.values;
  const val = (name: string) => typeof values[name] === 'string' ? values[name] : undefined;
  const preset = presetNames.find((name) => name === val('preset'));
  if (val('preset') !== undefined && !preset) throw Error('--preset: ' + presetNames.join(', '));
  function numeric(flag: string, raw: string, min: number, max: number, integer = false) {
    const value = Number(raw);
    if (!raw.trim() || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
      throw Error(`--${flag}: ${min}~${max} 범위의 ${integer ? '정수' : '수'}를 입력하세요.`);
    return value;
  }
  function optional(flag: string, min: number, max: number, integer = false) {
    const raw = val(flag);
    return raw === undefined ? undefined : numeric(flag, raw, min, max, integer);
  }
  function forLevels(flag: string, apply: (raw: string, level: (typeof levels)[number]) => void) {
    const parts = val(flag)?.split('/');
    if (!parts) return;
    if (parts.length !== 1 && parts.length !== 3) throw Error(`--${flag}: 공통 값 또는 쉬움/보통/어려움 순서로 입력하세요.`);
    levels.forEach((d, i) => apply(parts.length === 1 ? parts[0] : parts[i], d));
  }
  const hpm: NonNullable<Settings['hpm']> = {};
  const tuning = { easy: {} as Partial<Tuning>, normal: {} as Partial<Tuning>, hard: {} as Partial<Tuning> };
  forLevels('hpm', (raw, d) => { hpm[d] = numeric('hpm', raw, 1, maxHpm); });
  for (const [flag, key] of Object.entries(scalars)) {
    const [min, max] = tuningLimits[key];
    const integer = key !== 'mpm' && key !== 'intensity' && key !== 'comboBodyChance';
    forLevels(flag, (raw, d) => { tuning[d][key] = numeric(flag, raw, min, max, integer); });
  }
  for (const [flag, key] of Object.entries(ranges)) {
    const [min, max] = tuningRanges[key];
    forLevels(flag, (raw, d) => {
      const parts = raw.split(':');
      if (parts.length !== 2) throw Error(`--${flag}: 최소:최대 순서로 입력하세요.`);
      const a = numeric(flag, parts[0], min, max, true), b = numeric(flag, parts[1], a, max, true);
      tuning[d][key] = [a, b];
    });
  }
  for (const [flag, key] of Object.entries(mixes)) {
    forLevels(flag, (raw, d) => {
      const parts = raw.split(',');
      if (parts.length !== 4) throw Error(`--${flag}: 쉼표로 나눈 비율 4개를 입력하세요.`);
      const [a, b, c, e] = parts.map((part) => numeric(flag, part, 0, 100));
      if (a + b + c + e === 0) throw Error(`--${flag}: 한 종류 이상의 비율을 입력하세요.`);
      tuning[d][key] = [a, b, c, e];
    });
  }
  return { args, stems: val('stems'), title: val('title'), artist: val('artist'), bpm: optional('bpm', 40, 300),
    offsetMs: optional('offset-ms', -5000, 5000, true),
    settings: { sword:parseSwordLimits(values), preset, seed: optional('seed', 0, Number.MAX_SAFE_INTEGER, true), hpm, tuning, limits: parseRateLimits(args.values),
      rests: parseRestLimits(args.values), bodyFrequency: optional('body-frequency', 0, 2) } };
}
