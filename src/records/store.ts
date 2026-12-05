import type { GameMode } from '../game/types';
import { integer, isDifficulty, isRank, numeric, object, ranks, string, validRun } from './run';
import type { RunRecord } from './run';
import type { Difficulty } from './difficulty';
import type { ResultRank } from '../game/results';

export const RECORDS_KEY = 'myvrgym.records.v1';
const LIMIT = 500;

export interface BestRecord {
  mode?: GameMode;
  songId: string;
  difficulty: Difficulty;
  score: number | null;
  rank: ResultRank | null;
  accuracy: number | null;
  maxCombo: number | null;
  calories: number | null;
  plays: number;
}

type Summary = Omit<BestRecord, 'plays'> & { counts: Record<string, number> };
type Archive = { version: 1; writer: string; runs: RunRecord[]; best: Summary[] };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
export type RunReceipt = { isNewBest: boolean; best: BestRecord; todayKcal: number; weekKcal: number; streakDays: number };

const key = (songId: string, difficulty: Difficulty, mode:GameMode='boxing') => JSON.stringify([songId, difficulty, mode]);
const newestFirst = (a: RunRecord, b: RunRecord) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const writerId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
const isWriter = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const max = (a: number | null, b: number | null) => a === null ? b : b === null ? a : Math.max(a, b);

function blank(songId: string, difficulty: Difficulty,mode:GameMode='boxing'): Summary {
  return { songId, difficulty, mode, score: null, rank: null, accuracy: null, maxCombo: null, calories: null, counts: {} };
}

function publicBest({ counts, ...record }: Summary): BestRecord {
  return { ...record, plays: Object.values(counts).reduce((total, count) => total + count, 0) };
}

function mergeSummary(a: Summary, b: Summary): Summary {
  const counts = { ...a.counts };
  for (const [source, count] of Object.entries(b.counts)) counts[source] = Math.max(counts[source] ?? 0, count);
  return {
    songId: a.songId, difficulty: a.difficulty, mode:a.mode??'boxing', counts,
    score: max(a.score, b.score), accuracy: max(a.accuracy, b.accuracy),
    maxCombo: max(a.maxCombo, b.maxCombo), calories: max(a.calories, b.calories),
    rank: a.rank === null || (b.rank !== null && ranks.indexOf(b.rank) < ranks.indexOf(a.rank)) ? b.rank : a.rank,
  };
}

function validSummary(value: unknown): value is Summary {
  if (!object(value) || (value.mode!==undefined&&value.mode!=='boxing'&&value.mode!=='sword') || !string(value.songId) || !isDifficulty(value.difficulty) || !object(value.counts)) return false;
  if (!Object.entries(value.counts).every(([source, count]) => isWriter(source) && integer(count))) return false;
  if (value.score === null) return [value.rank, value.accuracy, value.maxCombo, value.calories].every(item => item === null);
  return numeric(value.score) && isRank(value.rank) && numeric(value.accuracy) && value.accuracy <= 100 &&
    integer(value.maxCombo) && numeric(value.calories);
}

function decode(text: string): Archive {
  const value: unknown = JSON.parse(text);
  if (!object(value) || value.version !== 1 || !isWriter(value.writer) || !Array.isArray(value.runs) ||
      value.runs.length > LIMIT || !value.runs.every(validRun) || !Array.isArray(value.best) || !value.best.every(validSummary) ||
      new Set(value.runs.map(run => run.id)).size !== value.runs.length ||
      new Set(value.best.map(item => key(item.songId, item.difficulty, item.mode))).size !== value.best.length) {
    throw new Error('판 기록 JSON 형식이 올바르지 않습니다.');
  }
  for(const entry of [...value.runs,...value.best])entry.mode??='boxing';
  const summaries = new Map(value.best.map(item => [key(item.songId, item.difficulty, item.mode), item]));
  const recentCounts = new Map<Summary, number>();
  for (const run of value.runs) {
    const summary = summaries.get(key(run.songId, run.difficulty, run.mode));
    if (!summary || (!run.partial && (summary.score === null || summary.rank === null || run.score > summary.score ||
        run.accuracy > summary.accuracy! || run.maxCombo > summary.maxCombo! || run.calories > summary.calories! ||
        ranks.indexOf(run.rank) < ranks.indexOf(summary.rank)))) throw new Error('최고 기록이 일치하지 않습니다.');
    recentCounts.set(summary, (recentCounts.get(summary) ?? 0) + 1);
  }
  for (const [summary, count] of recentCounts) {
    if (count > publicBest(summary).plays) throw new Error('플레이 횟수가 일치하지 않습니다.');
  }
  return { version: 1, writer: value.writer, runs: value.runs, best: value.best };
}

/** A validated view for migrating the old archive without writing to it. */
export function readRecordsArchive(text: string): { runs: RunRecord[]; best: BestRecord[] } {
  const archive = decode(text);
  return { runs: archive.runs, best: archive.best.map(publicBest) };
}

function merge(a: Archive, b: Archive): Archive {
  const runs = new Map(b.runs.map(run => [run.id, run]));
  for (const run of a.runs) runs.set(run.id, run);
  const best = new Map(a.best.map(summary => [key(summary.songId, summary.difficulty, summary.mode), summary]));
  for (const summary of b.best) {
    const id = key(summary.songId, summary.difficulty, summary.mode);
    best.set(id, mergeSummary(best.get(id) ?? blank(summary.songId, summary.difficulty, summary.mode), summary));
  }
  return { version: 1, writer: a.writer, runs: [...runs.values()].sort(newestFirst).slice(0, LIMIT), best: [...best.values()] };
}

function localDay(date: Date, offset = 0) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offset);
  return day.getTime();
}

export function workoutTotals(runs: readonly RunRecord[], now: Date) {
  const today = localDay(now), tomorrow = localDay(now, 1);
  const week = localDay(now, -((now.getDay() + 6) % 7));
  let todayKcal = 0, weekKcal = 0, streakDays = 0;
  const active = new Set<number>();
  for (const run of runs) {
    const time = new Date(run.createdAt).getTime();
    if (time >= tomorrow) continue;
    if (time >= today) todayKcal += run.calories;
    if (time >= week) weekKcal += run.calories;
    if (run.duration > 0) active.add(localDay(new Date(time)));
  }
  let offset = active.has(today) ? 0 : -1;
  while (active.has(localDay(now, offset--))) streakDays++;
  return { todayKcal, weekKcal, streakDays };
}

function defaultStorage(): StorageAccess | null {
  try { return globalThis.localStorage ?? null; }
  catch { return null; }
}

export function createRecordsStore(storage: StorageAccess | null = defaultStorage(), clock = () => new Date()) {
  let archive: Archive = { version: 1, writer: writerId(), runs: [], best: [] };
  let lastRead: string | null = null;
  let initialized = false;

  function refresh() {
    try {
      const raw = storage?.getItem(RECORDS_KEY);
      if (raw && raw !== lastRead) {
        const saved = decode(raw);
        archive = initialized ? merge(archive, saved) : { ...saved, runs: saved.runs.sort(newestFirst) };
        lastRead = raw;
      }
    } catch { /* Existing records stay available in memory. */ }
    initialized = true;
  }

  function persist() {
    if (!storage) return;
    try {
      const raw = JSON.stringify(archive);
      storage.setItem(RECORDS_KEY, raw);
      lastRead = raw;
    } catch { /* Retain the updated archive for this session. */ }
  }

  refresh();
  return {
    addRun(run: RunRecord): RunReceipt {
      if (!validRun(run)) throw new Error('판 기록 값이 올바르지 않습니다.');
      run={...run,mode:run.mode??'boxing'};
      refresh();
      const index = archive.best.findIndex(item => item.songId === run.songId && item.difficulty === run.difficulty && (item.mode??'boxing')===(run.mode??'boxing'));
      const previous = archive.best[index] ?? blank(run.songId, run.difficulty, run.mode);
      if (archive.runs.some(item => item.id === run.id)) {
        return { isNewBest: false, best: publicBest(previous), ...workoutTotals(archive.runs, clock()) };
      }
      const isNewBest = !run.partial && (previous.score === null || run.score > previous.score);
      const full = run.partial ? blank(run.songId, run.difficulty, run.mode) : { ...run, counts: {} };
      const summary = mergeSummary(previous, full);
      summary.counts[archive.writer] = (summary.counts[archive.writer] ?? 0) + 1;
      if (index === -1) archive.best.push(summary);
      else archive.best[index] = summary;
      archive.runs = [...archive.runs, structuredClone(run)].sort(newestFirst).slice(0, LIMIT);
      persist();
      return { isNewBest, best: publicBest(summary), ...workoutTotals(archive.runs, clock()) };
    },
    best(songId: string, difficulty: Difficulty, mode:GameMode='boxing'): BestRecord | undefined {
      refresh();
      const summary = archive.best.find(item => item.songId === songId && item.difficulty === difficulty && (item.mode??'boxing')===mode);
      return summary && publicBest(summary);
    },
    runs(limit = LIMIT): RunRecord[] {
      refresh();
      return structuredClone(archive.runs.slice(0, Math.max(0, limit)));
    },
    exportJSON(): string {
      refresh();
      return JSON.stringify(archive);
    },
    importJSON(text: string): void {
      const incoming = decode(text);
      refresh();
      archive = merge(archive, incoming);
      persist();
    },
  };
}

export type RecordsStore = ReturnType<typeof createRecordsStore>;
