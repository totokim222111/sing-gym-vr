import { integer, isDifficulty, numeric, object, string, validRun } from '../records/run';
import { readRecordsArchive } from '../records/store';
import { milestoneIds, milestones } from './milestones';
import type { MilestoneId } from './milestones';
import { compareRuns, createProgress, emptyTotals, getDifficultyRecord, RECENT_LIMIT, recordRun, swordTotalsFromHistory } from './progress';
import type { Progress, SongRecord, WorkoutTotals } from './progress';

const totalFields = Object.keys(emptyTotals()) as (keyof WorkoutTotals)[];
const key = (songId: string, difficulty: string, mode='boxing') => JSON.stringify([songId, difficulty, mode]);

function timestamp(value: unknown): value is string {
  if (!string(value, 27)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && value === date.toISOString();
}

function validTotals(value: unknown): value is WorkoutTotals {
  if (!object(value)) return false;
  if (!totalFields.every(field => (field === 'seconds' || field === 'kcal' || field === 'score' ? numeric : integer)(value[field]))) return false;
  const totals = value as unknown as WorkoutTotals;
  return totals.misses <= totals.judgments && totals.perfects <= totals.perfectJudgments &&
    totals.perfectJudgments <= totals.judgments - totals.misses &&
    totals.hits <= totals.judgments - totals.misses && totals.fullCombos <= totals.songs;
}

function validRecord(value: unknown): value is SongRecord {
  if (!object(value) || (value.mode!==undefined&&value.mode!=='boxing'&&value.mode!=='sword') || !string(value.songId) || !isDifficulty(value.difficulty) || !integer(value.plays) ||
    (value.lastPlayedAt !== null && !timestamp(value.lastPlayedAt))) return false;
  if (value.best === null) return true;
  if (!object(value.best) || !numeric(value.best.score) || !value.plays) return false;
  const { run, score } = value.best;
  return run === null || (validRun(run) && !run.partial && run.score === score &&
    run.songId === value.songId && run.difficulty === value.difficulty && (run.mode??'boxing')===(value.mode??'boxing') &&
    typeof value.lastPlayedAt === 'string' && Date.parse(run.createdAt) <= Date.parse(value.lastPlayedAt));
}

function validArchive(value: unknown): value is Progress {
  if(object(value)&&value.hiit!==undefined){
    const h=value.hiit;
    if(!object(h)||!integer(h.sessions)||!integer(h.hits)||!numeric(h.seconds)||!numeric(h.kcal)||
      !numeric(h.workSeconds)||h.workSeconds>h.seconds+1e-6||!Array.isArray(h.ids)||h.ids.length!==h.sessions||
      h.ids.some(id=>!string(id,27)||!Number.isFinite(Date.parse(id)))||new Set(h.ids).size!==h.ids.length)return false;
  }
  if (!object(value) || value.version !== 1 || !integer(value.updatedAt) || !validTotals(value.lifetime) ||
    (value.swordLifetime !== undefined && !validTotals(value.swordLifetime)) ||
    !Array.isArray(value.records) || !value.records.every(validRecord) ||
    !Array.isArray(value.recent) || value.recent.length > RECENT_LIMIT || !value.recent.every(validRun) ||
    !Array.isArray(value.runIds) || !value.runIds.every(id => string(id, 2048)) ||
    !object(value.workoutSecondsByDay) || !Object.entries(value.workoutSecondsByDay).every(([day, seconds]) =>
      String(Number(day)) === day && Number.isSafeInteger(Number(day)) && numeric(seconds)) ||
    (value.workoutKcalByDay!==undefined && (!object(value.workoutKcalByDay) || !Object.entries(value.workoutKcalByDay).every(([day,kcal]) =>
      String(Number(day))===day && Number.isSafeInteger(Number(day)) && numeric(kcal)))) ||
    (value.unlockedAt !== undefined && (!object(value.unlockedAt) || !Object.entries(value.unlockedAt).every(([key,date]) =>
      timestamp(date) && milestones.some(stage => key === stage.id+'/'+stage.level)))) ||
    !object(value.unlocked) || !Object.entries(value.unlocked).every(([id, level]) =>
      milestoneIds.includes(id as MilestoneId) && integer(level) && milestones.some(stage => stage.id === id && stage.level === level))) {
    return false;
  }
  const ids = new Set(value.runIds);
  const records = new Map(value.records.map(record => [key(record.songId, record.difficulty, record.mode), record]));
  if (ids.size !== value.runIds.length || records.size !== value.records.length ||
    value.lifetime.songs > ids.size || value.records.reduce((sum, record) => sum + record.plays, 0) < ids.size ||
    value.records.some(record => record.best?.run && !ids.has(record.best.run.id))) return false;
  if (new Set(value.recent.map(run => run.id)).size !== value.recent.length) return false;
  const recentCounts = new Map<SongRecord, number>();
  return value.recent.every((run, index, recent) => {
    const record = records.get(key(run.songId, run.difficulty, run.mode));
    if (!record || !ids.has(run.id) || !record.lastPlayedAt || Date.parse(record.lastPlayedAt) < Date.parse(run.createdAt) ||
      (!run.partial && (!record.best || record.best.score < run.score)) ||
      (index > 0 && compareRuns(recent[index - 1], run) > 0)) return false;
    const count = (recentCounts.get(record) ?? 0) + 1;
    recentCounts.set(record, count);
    return count <= record.plays;
  });
}

export function readProgressJSON(raw: string): Progress | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    if(!validArchive(value))return undefined;
    for(const record of value.records){
      record.mode??='boxing';
      if(record.best?.run)record.best.run.mode??='boxing';
    }
    for(const run of value.recent)run.mode??='boxing';
    // Older saves have no sword totals: rebuild them once from the runs still in the history.
    value.swordLifetime??=swordTotalsFromHistory(value.recent);
    return value;
  } catch {
    return undefined;
  }
}

export function migrateRecords(raw: string): Progress | undefined {
  try {
    const legacy = readRecordsArchive(raw);
    const progress = createProgress();
    for (const run of legacy.runs.sort((a, b) => compareRuns(b, a))) recordRun(progress, run);
    for (const previous of legacy.best) {
      const existing = getDifficultyRecord(progress, previous.songId, previous.difficulty,previous.mode);
      const record = existing ?? {
        mode:previous.mode??'boxing', songId: previous.songId, difficulty: previous.difficulty, plays: 0, lastPlayedAt: null, best: null,
      };
      record.plays = Math.max(record.plays, previous.plays);
      if (previous.score !== null && (!record.best || previous.score > record.best.score)) {
        record.best = { score: previous.score, run: null };
      }
      if (!existing) progress.records.push(record);
    }
    return progress;
  } catch {
    return undefined;
  }
}
