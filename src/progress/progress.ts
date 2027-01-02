import type { GameMode } from '../game/types';
import { bodyKinds } from '../records/chartStats';
import type { Difficulty } from '../records/difficulty';
import { validRun } from '../records/run';
import type { RunRecord } from '../records/run';
import { evaluate } from './milestones';
import type { MilestoneStage, MilestoneValues, UnlockedLevels } from './milestones';

export const RECENT_LIMIT = 200;
const DAY_MS = 86_400_000;
const ACTIVE_DAY_SECONDS = 300;

export interface WorkoutTotals {
  seconds: number;
  kcal: number;
  hits: number;
  /** PERFECT punches when available, otherwise the result's combined PERFECT judgments. */
  perfects: number;
  perfectJudgments: number;
  moves: number;
  misses: number;
  judgments: number;
  score: number;
  songs: number;
  fullCombos: number;
}

/** Legacy scores whose original run was evicted have run === null. */
export interface BestPlay {
  score: number;
  run: RunRecord | null;
}

export interface SongRecord {
  mode?: GameMode;
  songId: string;
  difficulty: Difficulty;
  best: BestPlay | null;
  plays: number;
  lastPlayedAt: string | null;
}

export interface Progress {
  /** Dedicated totals keep partner workouts out of song rankings. */
  hiit?: {sessions:number;seconds:number;workSeconds:number;kcal:number;hits:number;ids:string[]};
  readonly version: 1;
  updatedAt: number;
  lifetime: WorkoutTotals;
  /** Dual sword runs only, counted the same way as `lifetime`. Saves made before it existed are back-filled from `recent`. */
  swordLifetime?: WorkoutTotals;
  records: SongRecord[];
  recent: RunRecord[];
  /** Retained beyond the recent history to make retrying a run idempotent. */
  runIds: string[];
  /** Seconds by the device-local calendar day at the time of recording. */
  workoutSecondsByDay: Record<number, number>;
  workoutKcalByDay?: Record<number,number>;
  unlocked: UnlockedLevels;
  unlockedAt?: Record<string,string>;
}

export interface NewBest {
  run: RunRecord;
  isNewSongBest: boolean;
}

/** A workout that is not one song, such as the HIIT with a partner. It adds time, energy and touches, never a song record. */
export interface Training {
  workSeconds?:number;
  weight?:number;
  title: string;
  detail: string;
  createdAt: string;
  seconds: number;
  kcal: number;
  hits: number;
  misses: number;
  score: number;
  partial: boolean;
}

export interface Session {
  startedAt: string;
  endedAt: string | null;
  results: RunRecord[];
  trainings: Training[];
  newBests: NewBest[];
  unlocked: MilestoneStage[];
  totals: WorkoutTotals;
}

export interface SessionSummary extends Omit<Session, 'totals'> {
  totals: WorkoutTotals & {
    /** Percent of judged targets that succeeded. */
    hitRate: number | null;
    /** Percent of judged targets graded PERFECT. */
    perfectRate: number | null;
  };
}

export interface ProgressUpdate {
  accepted: boolean;
  isNewBest: boolean;
  isNewSongBest: boolean;
  unlocked: MilestoneStage[];
}

export function emptyTotals(): WorkoutTotals {
  return { seconds: 0, kcal: 0, hits: 0, perfects: 0, perfectJudgments: 0, moves: 0, misses: 0, judgments: 0, score: 0, songs: 0, fullCombos: 0 };
}

export function createProgress(): Progress {
  return {
    version: 1, updatedAt: 0, lifetime: emptyTotals(), swordLifetime: emptyTotals(), records: [], recent: [], runIds: [],
    workoutSecondsByDay: {}, unlocked: {},
  };
}

export function startSession(now = new Date()): Session {
  return { startedAt: now.toISOString(), endedAt: null, results: [], trainings: [], newBests: [], unlocked: [], totals: emptyTotals() };
}

export function getSessionSummary(session: Session): SessionSummary {
  const { totals } = session;
  const { judgments, misses, perfectJudgments } = totals;
  return {
    ...structuredClone(session),
    totals: {
      ...totals,
      hitRate: judgments ? 100 * (judgments - misses) / judgments : null,
      perfectRate: judgments ? 100 * perfectJudgments / judgments : null,
    },
  };
}

export function endSession(session: Session, now = new Date()): SessionSummary {
  session.endedAt ??= now.toISOString();
  return getSessionSummary(session);
}

export function getDifficultyRecord(progress: Progress, songId: string, difficulty: Difficulty,mode:GameMode='boxing'): SongRecord | undefined {
  return progress.records.find(record => record.songId === songId && record.difficulty === difficulty && (record.mode??'boxing')===mode);
}

function bestsBySong(progress: Progress): Map<string, BestPlay> {
  const bests = new Map<string, BestPlay>();
  for (const { songId, best, mode } of progress.records) {
    const id=JSON.stringify([songId,mode??'boxing']);
    const previous = bests.get(id);
    if (best && (!previous || best.score > previous.score || (best.score === previous.score && !previous.run && best.run))) {
      bests.set(id, best);
    }
  }
  return bests;
}

export function getSongBest(progress: Progress, songId: string,mode:GameMode='boxing'): BestPlay | undefined {
  return bestsBySong(progress).get(JSON.stringify([songId,mode]));
}

export function getTotalScore(progress: Progress): number {
  let total = 0;
  for (const best of bestsBySong(progress).values()) total += best.score;
  return total;
}

export function compareRuns(a: RunRecord, b: RunRecord): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id);
}

function addTotals(totals: WorkoutTotals, run: RunRecord): void {
  const { PERFECT, GREAT, GOOD, WEAK, MISS } = run.counts;
  const successes = PERFECT + GREAT + GOOD + WEAK;
  const moves = bodyKinds.reduce((sum, kind) => sum + run.body[kind].success, 0);
  totals.seconds += run.duration;
  totals.kcal += run.calories;
  totals.moves += moves;
  totals.hits += Math.max(0, successes - moves);
  totals.perfects += run.perfectPunches ?? PERFECT;
  totals.perfectJudgments += PERFECT;
  totals.misses += MISS;
  totals.judgments += successes + MISS;
  totals.score += run.score;
  if (!run.partial) {
    totals.songs++;
    if (successes > 0 && MISS === 0 && run.maxCombo === successes) totals.fullCombos++;
  }
}

/** Sword totals rebuilt from the run history, for saves made before sword totals were stored. */
export function swordTotalsFromHistory(recent: readonly RunRecord[]): WorkoutTotals {
  const totals = emptyTotals();
  for (const run of recent) if (run.mode === 'sword') addTotals(totals, run);
  return totals;
}

export function workoutDay(date:Date){
  return Math.floor((date.getTime()-date.getTimezoneOffset()*60_000)/DAY_MS);
}
export function dailyCalories(progress:Progress){
  if(progress.workoutKcalByDay)return progress.workoutKcalByDay;
  const days:Record<number,number>={};
  for(const run of progress.recent){
    addWorkoutAmount(days,Date.parse(run.createdAt),run.duration,run.calories);
  }
  return days;
}
/** Distribute a run across local calendar days in proportion to the time spent on each day. */
function addWorkoutAmount(days: Record<number, number>, end: number, seconds: number, amount: number): void {
  if (!amount) return;
  if (!seconds) {
    const day = workoutDay(new Date(end));
    days[day] = (days[day] ?? 0) + amount;
    return;
  }
  const span = seconds * 1000;
  for (let cursor = end - span; cursor < end;) {
    const date = new Date(Math.floor(cursor));
    const day = Math.floor((cursor - date.getTimezoneOffset() * 60_000) / DAY_MS);
    const midnight = date.setHours(24, 0, 0, 0);
    const next = Number.isFinite(midnight) ? Math.min(end, midnight) : end;
    days[day] = (days[day] ?? 0) + amount * ((next - cursor) / span);
    cursor = next;
  }
}

/** Counts days with five minutes of exercise and returns the longest qualifying streak. */
export function getWorkoutDays(progress: Progress): { days: number; streak: number } {
  const active = Object.entries(progress.workoutSecondsByDay)
    .filter(([, seconds]) => seconds >= ACTIVE_DAY_SECONDS)
    .map(([day]) => Number(day))
    .sort((a, b) => a - b);
  let longest = 0, streak = 0, previous = -Infinity;
  for (const day of active) {
    streak = day === previous + 1 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = day;
  }
  return { days: active.length, streak: longest };
}

export function getMilestoneValues(progress: Progress): MilestoneValues {
  const { seconds, hits, kcal, perfects, moves, songs, fullCombos, score } = progress.lifetime;
  const sword = progress.swordLifetime ?? swordTotalsFromHistory(progress.recent);
  return {
    minutes: seconds / 60, hits, kcal, perfects, moves, songs, fullCombos, score, ...getWorkoutDays(progress),
    hiitSessions: progress.hiit?.sessions ?? 0,
    hiitMinutes: (progress.hiit?.workSeconds ?? 0) / 60,
    hiitHits: progress.hiit?.hits ?? 0, hiitKcal: progress.hiit?.kcal ?? 0,
    cuts: sword.hits, perfectCuts: sword.perfects, swordSongs: sword.songs, swordFullCombos: sword.fullCombos,
  };
}

/** Its id is not kept: a save counts one song record for every kept id. */
export function recordTraining(progress: Progress, training: Training, session?: Session): MilestoneStage[] {
  const { seconds, kcal, hits, misses } = training, end = Date.parse(training.createdAt);
  const work=training.workSeconds??seconds;
  if (![end, seconds, kcal, work].every(Number.isFinite) || work<0 || work>seconds || seconds < 0 || kcal < 0 || ![hits, misses].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new Error('운동 기록 값이 올바르지 않습니다.');
  if (session && session.endedAt !== null) throw new Error('이미 종료된 세션입니다.');
  const add = (totals: WorkoutTotals) => {
    totals.seconds += seconds;
    totals.kcal += kcal;
    totals.hits += hits;
    totals.misses += misses;
    totals.judgments += hits + misses;
  };
  // An interrupted write may be replayed from localStorage after the IndexedDB commit.
  const hiit=progress.hiit??={sessions:0,seconds:0,workSeconds:0,kcal:0,hits:0,ids:[]};
  if(hiit.ids.includes(training.createdAt))return [];
  hiit.ids.push(training.createdAt);hiit.sessions++;hiit.seconds+=seconds;hiit.workSeconds+=work;hiit.kcal+=kcal;hiit.hits+=hits;
  progress.workoutKcalByDay ??= dailyCalories(progress);
  add(progress.lifetime);
  addWorkoutAmount(progress.workoutKcalByDay, end, seconds, kcal);
  addWorkoutAmount(progress.workoutSecondsByDay, end, seconds, seconds);
  const unlocked = unlock(progress, training.createdAt);
  if (session) {
    session.trainings.push({ ...training });
    add(session.totals);
    session.unlocked.push(...unlocked);
  }
  return unlocked;
}

function unlock(progress: Progress, at: string): MilestoneStage[] {
  const unlocked = evaluate(getMilestoneValues(progress), progress.unlocked);
  for (const stage of unlocked) {
    progress.unlocked[stage.id] = stage.level;
    (progress.unlockedAt ??= {})[`${stage.id}/${stage.level}`] = at;
  }
  return unlocked;
}

export function recordRun(progress: Progress, input: RunRecord, session?: Session): ProgressUpdate {
  if (!validRun(input)) throw new Error('판 기록 값이 올바르지 않습니다.');
  if (session && session.endedAt !== null) throw new Error('이미 종료된 세션입니다.');
  if (progress.runIds.includes(input.id)) {
    return { accepted: false, isNewBest: false, isNewSongBest: false, unlocked: [] };
  }
  const run = structuredClone(input);
  const end = Date.parse(run.createdAt);
  const start = end - run.duration * 1000;
  if (!Number.isFinite(new Date(start).getTime())) throw new Error('운동 시간 범위가 올바르지 않습니다.');

  const existing = getDifficultyRecord(progress, run.songId, run.difficulty, run.mode);
  const record = existing ?? { mode: run.mode??'boxing', songId: run.songId, difficulty: run.difficulty, best: null, plays: 0, lastPlayedAt: null };
  const songBest = getSongBest(progress, run.songId,run.mode);
  const isNewBest = !run.partial && (!record.best || run.score > record.best.score);
  const isNewSongBest = isNewBest && (!songBest || run.score > songBest.score);
  if (isNewBest || (!run.partial && record.best?.score === run.score && !record.best.run)) {
    record.best = { score: run.score, run };
  }
  if (!record.lastPlayedAt || end > Date.parse(record.lastPlayedAt)) record.lastPlayedAt = run.createdAt;
  record.plays++;
  if (!existing) progress.records.push(record);
  progress.workoutKcalByDay??=dailyCalories(progress);
  progress.swordLifetime??=swordTotalsFromHistory(progress.recent);
  addWorkoutAmount(progress.workoutKcalByDay, end, run.duration, run.calories);
  progress.runIds.push(run.id);
  progress.recent.push(run);
  progress.recent.sort(compareRuns);
  if (progress.recent.length > RECENT_LIMIT) progress.recent.pop();
  addTotals(progress.lifetime, run);
  if (run.mode === 'sword') addTotals(progress.swordLifetime, run);
  addWorkoutAmount(progress.workoutSecondsByDay, end, run.duration, run.duration);
  const unlocked = unlock(progress, run.createdAt);

  if (session) {
    const result = structuredClone(run);
    session.results.push(result);
    addTotals(session.totals, run);
    if (isNewBest) session.newBests.push({ run: result, isNewSongBest });
    session.unlocked.push(...unlocked);
  }
  return { accepted: true, isNewBest, isNewSongBest, unlocked };
}
