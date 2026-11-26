import { describe, expect, it } from 'vitest';
import { bodyCounts } from './chartStats';
import { createRecordsStore, RECORDS_KEY } from './store';
import type { RunRecord } from './run';

const monday = new Date(2026, 10, 16, 12);
const sunday = new Date(2026, 10, 15, 23, 59);
const saturday = new Date(2026, 10, 14, 0, 1);

function run(id: string, fields: Partial<RunRecord> = {}): RunRecord {
  const body = Object.fromEntries(Object.keys(bodyCounts()).map(kind => [kind, { success: 0, attempts: 0, rate: null }])) as RunRecord['body'];
  return {
    id, createdAt: monday.toISOString(), songId: 'echoes', title: 'Echoes', difficulty: 'normal', coachId: 'chatjip',
    partial: false, score: 200, rank: 'B', maxCombo: 10, counts: { PERFECT: 10, GREAT: 0, GOOD: 0, WEAK: 0, MISS: 0 },
    accuracy: 73, calories: 9.5, duration: 120, averageSpeed: 4.5, maxSpeed: 7.2, punches: 12, body, ...fields,
  };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

describe('records archive', () => {
  it('keeps independent bests, counts distinct runs, and ignores duplicate submissions', () => {
    const db = createRecordsStore(null, () => monday);
    expect(db.best('echoes', 'normal')).toBeUndefined();
    expect(db.addRun(run('1')).isNewBest).toBe(true);
    const second = db.addRun(run('2', { rank: 'A', score: 100, calories: 11, accuracy: 84, maxCombo: 20 }));
    expect(second).toMatchObject({ isNewBest: false, todayKcal: 20.5, best: { score: 200, rank: 'A', calories: 11, accuracy: 84, maxCombo: 20, plays: 2 } });
    expect(db.addRun(run('2')).best.plays).toBe(2);
    expect(db.addRun(run('3', { score: 350 })).isNewBest).toBe(true);
    expect(db.addRun(run('trial', { score: 1000, partial: true })).best).toMatchObject({ score: 350, plays: 4 });
    expect(db.addRun(run('easy', { difficulty: 'easy' })).best.plays).toBe(1);
  });

  it('uses local day boundaries, Monday weeks, and a streak anchored on today or yesterday', () => {
    let now = monday;
    const db = createRecordsStore(null, () => now);
    db.addRun(run('sat', { createdAt: saturday.toISOString() }));
    const two = db.addRun(run('sun', { createdAt: sunday.toISOString() }));
    expect(two).toMatchObject({ todayKcal: 0, weekKcal: 0, streakDays: 2 });
    const last = db.addRun(run('mon'));
    expect(last).toMatchObject({ todayKcal: 9.5, weekKcal: 9.5, streakDays: 3 });
    now = new Date(2026, 10, 21, 12);
    expect(db.addRun(run('mon')).streakDays).toBe(0);
  });

  it('persists 500 recent runs plus bests from evicted runs', () => {
    const disk = memoryStorage();
    const db = createRecordsStore(disk);
    db.addRun(run('best', { score: 9000, createdAt: saturday.toISOString() }));
    for (let i = 0; i < 501; i++) db.addRun(run('run-' + i));
    const restored = createRecordsStore(disk);
    expect(JSON.parse(disk.getItem(RECORDS_KEY)!).version).toBe(1);
    expect(restored.runs()).toHaveLength(500);
    expect(restored.runs(1)).toHaveLength(1);
    expect(restored.best('echoes', 'normal')).toMatchObject({ score: 9000, plays: 502 });
    expect(restored.runs().some(record => record.id === 'best')).toBe(false);
  });

  it('merges backups and preserves lifetime counts on repeated imports', () => {
    const a = createRecordsStore(null), b = createRecordsStore(null);
    a.addRun(run('a')); b.addRun(run('b', { score: 920 }));
    b.importJSON(a.exportJSON());
    a.addRun(run('c'));
    b.importJSON(a.exportJSON());
    b.importJSON(b.exportJSON());
    expect(b.runs().map(record => record.id)).toEqual(['a', 'b', 'c']);
    expect(b.best('echoes', 'normal')).toMatchObject({ score: 920, plays: 3 });
    const invalid = JSON.parse(a.exportJSON());
    invalid.runs[0].accuracy = -1;
    const before = b.exportJSON();
    expect(() => b.importJSON(JSON.stringify(invalid))).toThrow();
    expect(b.exportJSON()).toBe(before);
  });

  it('keeps session records if storage is blocked or malformed', () => {
    const disk = memoryStorage();
    disk.setItem(RECORDS_KEY, 'corrupt');
    const blocked = createRecordsStore({ getItem: disk.getItem, setItem: () => { throw new Error('full'); } });
    blocked.addRun(run('a'));
    blocked.addRun(run('b'));
    expect(blocked.runs()).toHaveLength(2);
    expect(blocked.best('echoes', 'normal')?.plays).toBe(2);
  });
});
