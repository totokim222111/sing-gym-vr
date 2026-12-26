import { expect, it } from 'vitest';
import { createProgress, getSessionSummary, recordTraining, startSession } from './progress';
import type { Training } from './progress';
import { readProgressJSON } from './archive';
import { sessionCount } from './sessionCount';
import { createProgressStore } from './storage';

const training = (more: Partial<Training> = {}): Training => ({
  title: 'HIIT', detail: '클로드짱 · 10라운드', createdAt: '2026-12-25T10:00:00.000Z',
  seconds: 540, kcal: 71.5, hits: 420, misses: 9, score: 51230, partial: false, ...more,
});

it('파트너 운동은 시간과 칼로리를 더하고 곡 기록은 건드리지 않는다', () => {
  const progress = createProgress(), session = startSession(new Date('2026-12-25T09:50:00Z'));
  recordTraining(progress, training(), session);
  recordTraining(progress, training({ createdAt: '2026-12-25T10:20:00.000Z', partial: true, seconds: 60 }), session);
  expect(progress.lifetime).toMatchObject({ seconds: 600, kcal: 143, hits: 840, misses: 18, songs: 0, score: 0, fullCombos: 0 });
  expect(progress.records).toEqual([]);
  expect(progress.recent).toEqual([]);
  expect(Object.values(progress.workoutSecondsByDay).reduce((a, b) => a + b, 0)).toBeCloseTo(600);
  const summary = getSessionSummary(session);
  expect(summary.trainings).toHaveLength(2);
  expect(sessionCount(summary)).toBe('HIIT 2판');
  expect(summary.totals.seconds).toBe(600);
  // The save is still accepted when it is read back.
  expect(readProgressJSON(JSON.stringify(progress))?.lifetime).toEqual(progress.lifetime);
});
it('잘못된 값은 기록하지 않는다', () => {
  for (const bad of [{ seconds: Number.NaN }, { kcal: -1 }, { hits: 1.5 }, { createdAt: '어제' }])
    expect(() => recordTraining(createProgress(), training(bad))).toThrow();
});
it('저장소에 넣은 운동은 다시 열어도 남아 있다', async () => {
  const kept = new Map<string, string>();
  const localStorage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  const open = () => createProgressStore({ localStorage, indexedDB: null, requestPersistence: null });
  await open().addTraining(training());
  expect((await open().load()).lifetime.seconds).toBe(540);
});

it('keeps separate HIIT totals and ignores a duplicate end event after a save and restore',()=>{
  const p=createProgress(),item=training({workSeconds:357,weight:73,partial:true});
  recordTraining(p,item);
  const copy=readProgressJSON(JSON.stringify(p))!;
  recordTraining(copy,item);
  expect(copy.hiit).toEqual({sessions:1,seconds:540,workSeconds:357,kcal:71.5,hits:420,ids:[item.createdAt]});
  expect(copy.lifetime.seconds).toBe(540);
  expect(copy.lifetime.songs).toBe(0);
  expect(()=>recordTraining(copy,training({workSeconds:600}))).toThrow();
  copy.hiit!.workSeconds=999;
  expect(readProgressJSON(JSON.stringify(copy))).toBeUndefined();
});
