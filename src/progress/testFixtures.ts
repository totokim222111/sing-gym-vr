import { bodyCounts } from '../records/chartStats';
import type { RunRecord } from '../records/run';
import type { SongEntry } from '../songs/library';

export function run(id: string, overrides: Partial<RunRecord> = {}): RunRecord {
  const body = Object.fromEntries(Object.keys(bodyCounts()).map(kind => [kind, { success: 0, attempts: 0, rate: null }])) as RunRecord['body'];
  return {
    id, createdAt: new Date(2026, 10, 23, 12).toISOString(), songId: 'echo', title: 'Echo', difficulty: 'normal',
    coachId: 'chatjip', partial: false, score: 200, rank: 'B', maxCombo: 10,
    counts: { PERFECT: 10, GREAT: 5, GOOD: 3, WEAK: 2, MISS: 5 }, accuracy: 73, calories: 10,
    duration: 120, averageSpeed: 4.5, maxSpeed: 7.2, punches: 30, body, ...overrides,
  };
}

export function song(id: string, bpm: number, difficulties: SongEntry['difficulties'] = ['normal']): SongEntry {
  return {
    id, title: id, artist: '', bpm, duration: 130, audioUrl: '', source: 'bundled',
    difficulties, chartUrl: { easy: undefined, normal: undefined, hard: undefined },
  };
}
