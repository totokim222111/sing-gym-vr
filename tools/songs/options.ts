import { parseArgs } from 'node:util';
import { levels, maxHpm, presetNames, tuningLimits, tuningRanges, type Settings, type Tuning } from '../../src/chartgen/settings';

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
  --hpm 110/151.5/300  --mpm 8/10/9  --body-frequency 1
  --body-mix 28,40,16,16  --punch-mix 55,25,15,5
  --squat-beats 4:6  --squat-gap 4  --weave-max 3  --weave-ms 700  --step-max 2
  --combo-length 3:4  --combo-repeats 3  --combo-body-chance 0.35  --same-hand-max 2
  --short-rest 4  --mid-rest 12  --intensity 1
타격·몸 동작·세부 조절 값은 하나를 공통 적용하거나 쉬움/보통/어려움 순서로 입력합니다.`;

export function songOptions() {
  const args = parseArgs({ allowPositionals: true, options: {
    ...Object.fromEntries(['title', 'artist', 'stems', 'bpm', 'offset-ms', 'preset', 'seed', 'hpm', 'body-frequency',
      ...Object.keys(scalars), ...Object.keys(ranges), ...Object.keys(mixes)].map((key) => [key, { type: 'string' }])),
    help: { type: 'boolean' },
  } });
  const val = (name: string) => args.values[name] as string | undefined;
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
    settings: { preset, seed: optional('seed', 0, Number.MAX_SAFE_INTEGER, true), hpm, tuning,
      bodyFrequency: optional('body-frequency', 0, 2) } };
}
