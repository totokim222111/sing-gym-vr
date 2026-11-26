import type { Difficulty } from '../songs/library';

export const levels = ['easy', 'normal', 'hard'] as const;
export const presetNames = ['balanced', 'lower-body', 'upper-body', 'endurance'] as const;
export type PresetName = (typeof presetNames)[number];
export const bodyKinds = ['squat', 'weave', 'step', 'guard'] as const;
export const punchKinds = ['straight', 'hook', 'upper', 'down'] as const;
export type PunchKind = (typeof punchKinds)[number];
type Range = readonly [number, number];

export type MaxRun = 6 | 8 | 12 | 'all';
/** Runs are played in full by default: what one instrument plays, two hands can play. */
export const defaultMaxRun: MaxRun = 'all';
export const maxHpm = 400;
export const ladderVersion = 9;
export const idleLimits = {
  easy: { target: 3, max: 4.5 }, normal: { target: 2, max: 3 }, hard: { target: 1, max: 2 },
} as const;
export const minBodyRate = { easy: 5, normal: 7, hard: 8 } as const;
export const minLadderRatio = 1.35;

export interface Tuning {
  mpm: number;
  bodyMix: readonly [number, number, number, number];
  squatBeats: Range;
  squatGap: number;
  squatPunches: { chance: number; count: Range };
  weaveMax: number;
  weaveMs: number;
  stepMax: number;
  comboLength: Range;
  repeats: number;
  comboBodyChance: number;
  sameHandMax: number;
  punchMix: readonly [number, number, number, number];
  shortRest: number;
  midRest: number;
  intensity: number;
}

export interface Settings {
  id: string;
  title: string;
  audio: string;
  bpm: number;
  offset: number;
  seed?: number;
  beatsPerBar?: 2 | 3 | 4;
  preset?: PresetName;
  hpm?: Partial<Record<Difficulty, number>>;
  maxRun?: MaxRun;
  bodyFrequency?: number;
  tuning?: Partial<Record<Difficulty, Partial<Tuning>>>;
  ladderVersion?: number;
}

const shared = { bodyMix: [28, 40, 16, 16] as const, intensity: 1 };
export const presets = {
  easy: { ...shared, hpm: 110, mpm: 8, squatBeats: [4, 6], squatGap: 4, squatPunches: { chance: .30, count: [1, 2] }, weaveMax: 3,
    weaveMs: 700, stepMax: 2, comboLength: [3, 4], repeats: 3, comboBodyChance: 0.35,
    sameHandMax: 2, punchMix: [55, 25, 15, 5], shortRest: 4, midRest: 12, gap: 0.26, powerGap: 0.6 },
  normal: { ...shared, hpm: 151.5, mpm: 10, squatBeats: [4, 8], squatGap: 3, squatPunches: { chance: .60, count: [2, 4] }, weaveMax: 4,
    weaveMs: 500, stepMax: 2, comboLength: [4, 6], repeats: 2, comboBodyChance: 0.5,
    sameHandMax: 3, punchMix: [45, 25, 20, 10], shortRest: 2, midRest: 8, gap: 0.225, powerGap: 0.55 },
  hard: { ...shared, bodyMix: [45, 45, 10, 0], hpm: 300, mpm: 9, squatBeats: [4, 8], squatGap: 3,
    squatPunches: { chance: .60, count: [2, 4] }, weaveMax: 3, weaveMs: 500, stepMax: 1,
    comboLength: [4, 6], repeats: 2, comboBodyChance: 0, sameHandMax: 3,
    punchMix: [60, 20, 12, 8], shortRest: 0, midRest: 0, gap: 0.08, powerGap: 0.30 },
} as const satisfies Record<Difficulty, Tuning & { hpm: number; gap: number; powerGap: number }>;

export const tuningLimits = {
  mpm: [0, 24], squatGap: [3, 20], weaveMax: [1, 4], weaveMs: [500, 3000],
  stepMax: [1, 2], repeats: [2, 4], comboBodyChance: [0, 1], sameHandMax: [1, 3],
  shortRest: [0, 8], midRest: [0, 32], intensity: [0, 2],
} as const;
export const tuningRanges = { squatBeats: [1, 8], comboLength: [2, 6] } as const;
export const tuningMixes = ['bodyMix', 'punchMix'] as const;

function bound(value: number | undefined, fallback: number, [min, max]: Range) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value!)) : fallback;
}

export function resolveTuning(settings: Pick<Settings, 'preset' | 'tuning'>, difficulty: Difficulty): Tuning {
  const defaults: Tuning = { ...presets[difficulty] };
  if (settings.preset === 'lower-body') defaults.bodyMix = [36, 36, 14, 14];
  if (settings.preset === 'upper-body') {
    defaults.mpm *= 0.6;
    defaults.bodyMix = [12, 42, 16, 30];
  }
  if (settings.preset === 'endurance') {
    defaults.repeats = Math.min(4, defaults.repeats + 1);
    defaults.shortRest = Math.max(0, defaults.shortRest - 2);
    defaults.midRest = Math.max(0, defaults.midRest - 4);
  }
  const patch = settings.tuning?.[difficulty];
  if (!patch) return defaults;
  for (const key of Object.keys(tuningLimits) as (keyof typeof tuningLimits)[]) {
    defaults[key] = bound(patch[key], defaults[key], tuningLimits[key]);
    if (key !== 'mpm' && key !== 'intensity' && key !== 'comboBodyChance') defaults[key] = Math.round(defaults[key]);
  }
  for (const key of Object.keys(tuningRanges) as (keyof typeof tuningRanges)[]) {
    const limits = tuningRanges[key];
    const low = Math.round(bound(patch[key]?.[0], defaults[key][0], limits));
    defaults[key] = [low, Math.max(low, Math.round(bound(patch[key]?.[1], defaults[key][1], limits)))];
  }
  for (const key of tuningMixes) {
    const mix = patch[key]?.map((value, i) => bound(value, defaults[key][i], [0, 100]));
    if (mix?.length === 4 && mix.some(Boolean)) defaults[key] = [mix[0], mix[1], mix[2], mix[3]];
  }
  return defaults;
}

export function rates(settings: Settings, difficulty: Difficulty, tuning: Tuning) {
  return {
    hpm: bound(settings.hpm?.[difficulty], presets[difficulty].hpm, [1, maxHpm]),
    mpm: tuning.mpm * bound(settings.bodyFrequency, 1, [0, 2]),
  };
}

export function seededRandom(id: string, difficulty: Difficulty, seed = 0) {
  let state = 2166136261;
  for (const char of `${id}/${difficulty}/${seed}`) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const ruleDefaults = {
  preset: 'balanced', seed: 0, bodyFrequency: 1, maxRun: defaultMaxRun,
  hpm: { easy: presets.easy.hpm, normal: presets.normal.hpm, hard: presets.hard.hpm }, ladderVersion,
} as const;

export function usesRuleDensity(settings: Settings, d: Difficulty) {
  return (settings.preset ?? ruleDefaults.preset) === ruleDefaults.preset &&
    (settings.hpm?.[d] ?? presets[d].hpm) === presets[d].hpm;
}

export function usesRuleBody(settings: Settings, d: Difficulty) {
  return (settings.preset ?? ruleDefaults.preset) === ruleDefaults.preset &&
    (settings.bodyFrequency ?? ruleDefaults.bodyFrequency) === ruleDefaults.bodyFrequency && !settings.tuning?.[d];
}

/** Upgrade stock sliders while retaining the owner's custom controls. */
export function savedRuleSettings(defaults: Settings, saved?: Partial<Settings>): Settings {
  const previous = saved?.ladderVersion === 6 || saved?.ladderVersion === undefined && saved?.hpm?.hard === 300
    ? { easy: 110, normal: 148.5, hard: 300 } : { easy: 70, normal: 110, hard: 148.5 };
  const hpm = { ...ruleDefaults.hpm } as Record<Difficulty, number>;
  for (const d of levels) {
    const value = saved?.hpm?.[d];
    if (value !== undefined && (saved?.ladderVersion === ladderVersion || value !== previous[d])) hpm[d] = value;
  }
  return { ...ruleDefaults, ...defaults, ...saved, hpm, ladderVersion };
}
