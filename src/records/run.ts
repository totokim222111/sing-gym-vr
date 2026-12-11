import type { GameMode } from '../game/types';
import { GRADES } from '../game/judge';
import type { Grade } from '../game/judge';
import type { BodyKind } from '../game/types';
import type { LastResult, ResultRank } from '../game/results';
import type { CalorieBreakdown } from '../game/motionEnergy';
import type { PowerCounts } from '../game/punchPower';
import { bodyKinds } from './chartStats';
import { difficulties } from './difficulty';
import type { Difficulty } from './difficulty';

export const ranks = ['S', 'A', 'B', 'C', 'D'] as const;
export type BodyRate = { success: number; attempts: number; rate: number | null };

export interface RunRecord {
  mode?: GameMode;
  id: string;
  createdAt: string;
  songId: string;
  title: string;
  difficulty: Difficulty;
  coachId: string;
  partial: boolean;
  score: number;
  rank: ResultRank;
  maxCombo: number;
  counts: Record<Grade, number>;
  /** When the caller tracks hit events, the PERFECT count for punch targets alone. */
  perfectPunches?: number;
  accuracy: number;
  calories: number;
  calorieModel?: 2;
  calorieBreakdown?: CalorieBreakdown;
  duration: number;
  averageSpeed: number;
  maxSpeed: number;
  punches: number;
  averagePower?: number;
  powerCounts?: PowerCounts;
  cutStats?: LastResult['cutStats'];
  body: Record<BodyKind, BodyRate>;
}

export function runFromResult(result: LastResult, songId = result.songId, difficulty: Difficulty = result.difficulty, coachId = 'chatjip'): RunRecord {
  const body = {} as RunRecord['body'];
  for (const kind of bodyKinds) {
    const success = result.bodySuccess[kind], attempts = result.bodyAttempts[kind];
    body[kind] = { success, attempts, rate: attempts ? success / attempts : null };
  }
  return {
    id: JSON.stringify([result.createdAt, songId, difficulty, coachId, result.score, result.duration, result.punches,...(result.mode==='sword'?['sword']:[])]),
    mode:result.mode??'boxing', createdAt: result.createdAt, songId, title: result.title, difficulty, coachId, partial: result.partial,
    score: result.score, rank: result.rank, maxCombo: result.maxCombo, counts: { ...result.counts },
    accuracy: Math.min(100, result.accuracy), calories: result.calories, duration: result.duration,
    ...(result.calorieModel === 2 && result.calorieBreakdown && {
      calorieModel: result.calorieModel, calorieBreakdown: { ...result.calorieBreakdown },
    }),
    averageSpeed: result.averageSpeed, maxSpeed: result.maxSpeed, punches: result.punches, body,
    ...(result.cutStats && {cutStats:{...result.cutStats}}),
    averagePower:result.averagePower,powerCounts:[...result.powerCounts],
  };
}

export const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const integer = (value: unknown): value is number => numeric(value) && Number.isSafeInteger(value);
export const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export const string = (value: unknown, max = 256): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
export const isRank = (value: unknown): value is ResultRank => ranks.includes(value as ResultRank);
export const isDifficulty = (value: unknown): value is Difficulty => difficulties.includes(value as Difficulty);

export function validRun(value: unknown): value is RunRecord {
  if (!object(value) || (value.mode!==undefined && value.mode!=='boxing' && value.mode!=='sword') || !string(value.id, 2048) || !string(value.createdAt, 27) || !string(value.songId) ||
      !string(value.title) || !string(value.coachId) || !isDifficulty(value.difficulty) || !isRank(value.rank) ||
      typeof value.partial !== 'boolean' || !integer(value.maxCombo) || !integer(value.punches) ||
      !numeric(value.accuracy) || value.accuracy > 100 ||
      ![value.score, value.calories, value.duration, value.averageSpeed, value.maxSpeed].every(numeric)) return false;
  const date = new Date(value.createdAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value.createdAt) return false;
  const { counts, body, perfectPunches } = value;
  if (value.calorieModel !== undefined || value.calorieBreakdown !== undefined) {
    const breakdown = value.calorieBreakdown;
    if (value.calorieModel !== 2 || !object(breakdown) ||
        ![breakdown.base, breakdown.arms, breakdown.legs, breakdown.move].every(numeric)) return false;
  }
  if(value.cutStats!==undefined){
    const v=value.cutStats;
    if(value.mode!=='sword'||!object(v)||!integer(v.count)||!v.count||!numeric(v.before)||v.before>70||
      !numeric(v.center)||v.center>15||!numeric(v.after)||v.after>30)return false;
  }
  if(value.averagePower!==undefined&&(!numeric(value.averagePower)||value.averagePower>100))return false;
  if(value.powerCounts!==undefined&&(!Array.isArray(value.powerCounts)||value.powerCounts.length!==6||!value.powerCounts.every(integer)))return false;
  if (!object(counts) || !GRADES.every(grade => integer(counts[grade]))) return false;
  if (perfectPunches !== undefined && (!integer(perfectPunches) || !integer(counts.PERFECT) || perfectPunches > counts.PERFECT)) return false;
  return object(body) && bodyKinds.every(kind => {
    const item = body[kind];
    return object(item) && integer(item.success) && integer(item.attempts) && item.success <= item.attempts &&
      item.rate === (item.attempts ? item.success / item.attempts : null);
  });
}
