import { describe, expect, it } from 'vitest';
import {
  createProgress, endSession, evaluate, getDifficultyRecord, getMilestoneValues, getSessionSummary,
  getSongBest, getTotalScore, getWorkoutDays, milestoneIds, milestones, recordRun, startSession,
} from './index';
import { readProgressJSON } from './archive';
import { run } from './testFixtures';

describe('personal progress', () => {
  it('keeps the stats from the top-scoring performance and sums one best per song', () => {
    const progress = createProgress(), session = startSession(new Date(2026, 10, 23, 11));
    const best = run('top', { score: 600, accuracy: 70, calories: 9 });
    expect(recordRun(progress, best, session)).toMatchObject({ accepted: true, isNewBest: true, isNewSongBest: true });
    const later = new Date(2026, 10, 23, 12, 10).toISOString();
    expect(recordRun(progress, run('later', { score: 550, accuracy: 99, calories: 15, createdAt: later }), session))
      .toMatchObject({ isNewBest: false, isNewSongBest: false });
    expect(recordRun(progress, run('easy', { difficulty: 'easy', score: 400 }), session))
      .toMatchObject({ isNewBest: true, isNewSongBest: false });
    recordRun(progress, run('hard', { difficulty: 'hard', score: 610 }), session);
    recordRun(progress, run('second-song', { songId: 'pulse', score: 120 }), session);
    recordRun(progress, run('tied', { score: 600 }), session);

    expect(getDifficultyRecord(progress, 'echo', 'normal')).toMatchObject({ plays: 3, lastPlayedAt: later, best: { score: 600, run: best } });
    expect(getDifficultyRecord(progress, 'echo', 'easy')?.best?.score).toBe(400);
    expect(getSongBest(progress, 'echo')?.run?.difficulty).toBe('hard');
    expect(getTotalScore(progress)).toBe(730);
    expect(progress.lifetime).toMatchObject({ seconds: 720, kcal: 64, hits: 120, score: 2880, songs: 6 });
    expect(getSessionSummary(session).newBests.map(item => [item.run.id, item.isNewSongBest]))
      .toEqual([['top', true], ['easy', false], ['hard', true], ['second-song', true]]);
    expect(endSession(session, new Date(2026, 10, 23, 13)).totals).toMatchObject({ hitRate: 80, perfectRate: 40, score: 2880 });
    expect(session.results).toHaveLength(6);
    expect(() => recordRun(progress, run('after-exit'), session)).toThrow('종료된 세션');
    expect(getSessionSummary(startSession()).totals).toMatchObject({ hitRate: null, perfectRate: null });
  });

  it('credits partial effort and score while counting only complete full combos', () => {
    const progress = createProgress(), session = startSession();
    const clean = { PERFECT: 5, GREAT: 1, GOOD: 1, WEAK: 1, MISS: 0 };
    const body = run('base').body;
    body.guard = { success: 2, attempts: 2, rate: 1 };
    const partial = run('quit', { partial: true, duration: 30, calories: 4, score: 900, counts: clean, maxCombo: 8, body, perfectPunches: 3 });
    expect(recordRun(progress, partial, session)).toMatchObject({ isNewBest: false, isNewSongBest: false });
    expect(getDifficultyRecord(progress, 'echo', 'normal')).toMatchObject({ plays: 1, best: null });
    expect(getTotalScore(progress)).toBe(0);
    expect(progress.lifetime).toMatchObject({ seconds: 30, kcal: 4, hits: 6, moves: 2, perfects: 3, perfectJudgments: 5, songs: 0, fullCombos: 0 });
    recordRun(progress, run('empty', { counts: { PERFECT: 0, GREAT: 0, GOOD: 0, WEAK: 0, MISS: 0 }, maxCombo: 0 }), session);
    recordRun(progress, run('complete', { counts: clean, maxCombo: 8 }), session);
    expect(getSessionSummary(session).totals)
      .toMatchObject({ seconds: 270, kcal: 24, hits: 14, score: 1300, songs: 2, fullCombos: 1, hitRate: 100, perfectRate: 62.5 });
  });

  it('caps history at 200 and keeps the old best and idempotency', () => {
    const progress = createProgress();
    const best = run('original', { score: 800, createdAt: new Date(2026, 10, 22).toISOString() });
    recordRun(progress, best);
    for (let i = 0; i < 205; i++) recordRun(progress, run(`recent-${i}`));
    expect(progress.recent).toHaveLength(200);
    expect(progress.recent.some(run => run.id === best.id)).toBe(false);
    expect(getSongBest(progress, 'echo')?.run).toEqual(best);
    expect(recordRun(progress, best).accepted).toBe(false);
    expect(getDifficultyRecord(progress, 'echo', 'normal')?.plays).toBe(206);
  });

  it('splits midnights in local time and keeps the longest streak across gaps and out-of-order results', () => {
    const progress = createProgress();
    const at = (day: number, hour: number, minute: number) => new Date(2026, 2, day, hour, minute).toISOString();
    recordRun(progress, run('later-gap', { createdAt: at(12, 12, 0), duration: 300 }));
    recordRun(progress, run('before-midnight', { createdAt: at(7, 23, 55), duration: 120 }));
    recordRun(progress, run('cross-midnight', { createdAt: at(8, 0, 3), duration: 360, partial: true }));
    expect(getWorkoutDays(progress)).toEqual({ days: 2, streak: 1 });
    recordRun(progress, run('below', { createdAt: at(8, 13, 0), duration: 119 }));
    expect(getWorkoutDays(progress)).toEqual({ days: 2, streak: 1 });
    recordRun(progress, run('enough', { createdAt: at(8, 14, 0), duration: 1 }));
    expect(getWorkoutDays(progress)).toEqual({ days: 3, streak: 2 });
    recordRun(progress, run('end-at-midnight', { createdAt: at(10, 0, 0), duration: 300 }));
    expect(getWorkoutDays(progress)).toEqual({ days: 4, streak: 3 });
    expect(Object.keys(progress.workoutSecondsByDay)).toHaveLength(4);
  });

  it('unlocks all crossed stages once and carries them in the current session', () => {
    const progress = createProgress(), session = startSession();
    const receipt = recordRun(progress, run('long', { duration: 30 * 60, calories: 250 }), session);
    expect(receipt.unlocked.filter(stage => stage.id === 'minutes').map(stage => stage.level)).toEqual([1, 2, 3]);
    expect(receipt.unlocked.filter(stage => stage.id === 'kcal').map(stage => stage.level)).toEqual([1, 2, 3]);
    expect(session.unlocked).toEqual(receipt.unlocked);
    expect(evaluate(getMilestoneValues(progress), progress.unlocked)).toEqual([]);
    expect(recordRun(progress, run('another', { duration: 1, calories: 0 })).unlocked).toEqual([]);
    // Ten general ladders plus four sword and four HIIT ladders.
    expect(milestoneIds).toHaveLength(18);
    expect(milestones).toHaveLength(360);
    expect(new Set(milestones.map(stage => stage.imagePath)).size).toBe(90);
    expect(milestones.find(stage => stage.id === 'hits' && stage.level === 10)).toMatchObject({
      title: '타깃 파괴 · 골드 II', description: '누적 60,000개', character: 'deepseek', imagePath: 'assets/milestones/hits-3.webp',
    });
  });

  it('preserves an archived stage awarded under an earlier threshold', () => {
    const previous = createProgress();
    previous.lifetime.moves = 90_000;
    previous.lifetime.judgments = 90_000;
    previous.unlocked.moves = 20;
    previous.unlockedAt = { 'moves/20': '2026-11-23T12:00:00.000Z' };
    const restored = readProgressJSON(JSON.stringify(previous))!;

    expect(restored.lifetime.moves).toBeLessThan(milestones.find(stage => stage.id === 'moves' && stage.level === 20)!.threshold);
    expect(recordRun(restored, run('after-recalibration')).unlocked.some(stage => stage.id === 'moves')).toBe(false);
    expect(restored.unlocked.moves).toBe(20);
    expect(restored.unlockedAt).toMatchObject(previous.unlockedAt);
  });
});
