import { expect, it } from 'vitest';
import { adviseLevel, createProgress, randomNext, recommendNext, recommendSet, recordRun } from './index';
import { run, song } from './testFixtures';

const normal = { difficulty: 'normal' } as const;
const a = song('a', 120), b = song('b', 125), c = song('c', 150), d = song('d', 110);

it('prefers unplayed songs, then the oldest play across difficulties, then the closest tempo', () => {
  const progress = createProgress();
  const at = (date: number) => new Date(2026, 10, date, 12).toISOString();
  recordRun(progress, run('played-a', { songId: 'a', createdAt: at(23) }));
  recordRun(progress, run('played-b', { songId: 'b', createdAt: at(22), difficulty: 'hard' }));
  expect(recommendNext([a, b, c], progress, a, normal)).toEqual({ song: c, reason: '처음 하는 곡' });

  recordRun(progress, run('played-c', { songId: 'c', createdAt: at(21), partial: true }));
  expect(recommendNext([a, b, c], progress, a, normal)).toEqual({ song: c, reason: '오랜만인 곡' });
  recordRun(progress, run('played-c-again', { songId: 'c', createdAt: at(22) }));
  expect(recommendNext([a, c, b], progress, 'a', normal)).toEqual({ song: b, reason: '비슷한 빠르기' });
});

it('keeps recommendations and shuffle in the selected list across difficulty changes',()=>{
  const progress=createProgress();
  const hard=song('hard',121,['hard']);
  const library=[a,b,c,d,hard];
  const allowed=new Set([a.id,c.id,hard.id]);
  const filter={...normal,allowed};
  expect(recommendNext(library,progress,a,filter)?.song).toBe(c);
  expect(randomNext(library,progress,a,{...filter,random:()=>0})).toBe(c);
  const only=new Set([a.id,hard.id]);
  const single={...normal,allowed:only};
  expect(recommendNext(library,progress,a,single)?.song).toBe(a);
  expect(randomNext(library,progress,a,single)).toBe(a);
  expect(recommendNext(library,progress,a,{difficulty:'hard',allowed:only})?.song).toBe(hard);
  expect(randomNext(library,progress,a,{difficulty:'hard',allowed:only})).toBe(hard);
  expect(recommendNext(library,progress,a,{...normal,allowed:new Set()})).toBeUndefined();
  expect(randomNext(library,progress,a,{...normal,allowed:new Set()})).toBeUndefined();
});

it('handles small, empty, and difficulty-filtered libraries', () => {
  const progress = createProgress();
  const easy = song('easy', 105, ['easy']);
  expect(recommendNext([a], progress, a, normal)?.song).toBe(a);
  expect(recommendNext([a, b], progress, a, normal)?.song).toBe(b);
  expect(recommendNext([a, easy], progress, a, normal)?.song).toBe(a);
  expect(recommendNext([easy], progress, a, normal)).toBeUndefined();
  expect(randomNext([], progress, null, normal)).toBeUndefined();
  expect(randomNext([easy], progress, null, normal)).toBeUndefined();
  expect(randomNext([a], progress, a, normal)).toBe(a);
  expect(randomNext([a, b], progress, a, normal)).toBe(b);
});

it('excludes the latest two distinct songs when possible and falls back to an alternate', () => {
  const progress = createProgress();
  recordRun(progress, run('played-b', { songId: 'b', createdAt: new Date(2026, 10, 22).toISOString() }));
  recordRun(progress, run('played-a-1', { songId: 'a' }));
  recordRun(progress, run('played-a-2', { songId: 'a' }));
  expect(randomNext([a, b, c, d], progress, a, { ...normal, random: () => 0 })).toBe(c);
  expect(randomNext([a, b, c, d], progress, null, { ...normal, random: () => 0.999 })).toBe(d);
  expect(randomNext([a, b], progress, a, normal)).toBe(b);
  expect(randomNext([a, b], progress, b, normal)).toBe(a);
  expect(randomNext([a], progress, a, normal)).toBe(a);
});

it('limits post-game random to favorites only when two are playable at the chosen difficulty', () => {
  const progress = createProgress();
  const easy = song('easy', 105, ['easy']);
  const library = [a, b, c, d, easy];
  const ids = new Set(['b', 'c', 'easy', 'missing']);
  const favorites = { ids, only: true };
  expect(randomNext(library, progress, b, { ...normal, favorites, random: () => .999 })).toBe(c);
  expect(randomNext(library, progress, a, { ...normal, favorites, random: () => 0 })).toBe(b);
  expect(randomNext(library, progress, b, { ...normal, favorites: { ...favorites, only: false }, random: () => .999 })).toBe(d);
  ids.delete('c');
  expect(randomNext(library, progress, b, { ...normal, favorites, random: () => .999 })).toBe(d);
});

const ids = (picks: readonly { song: { id: string } }[]) => picks.map(pick => pick.song.id);
const reasons = (picks: readonly { reason: string }[]) => picks.map(pick => pick.reason);

it('offers three different songs, each for its own reason, and never the one just played', () => {
  const progress = createProgress();
  const near = song('near', 122), fast = song('fast', 160), far = song('far', 158);
  const library = [a, near, b, fast, far];
  const picks = recommendSet(library, progress, a, normal);
  expect(ids(picks)).toEqual(['near', 'b', 'far']);
  expect(reasons(picks)).toEqual(['처음 하는 곡', '비슷한 빠르기', '분위기 바꾸기']);

  const at = (date: number) => new Date(2026, 10, date, 12).toISOString();
  recordRun(progress, run('close', { songId: 'far', createdAt: at(1), rank: 'A', accuracy: 88 }));
  recordRun(progress, run('low', { songId: 'b', createdAt: at(2), rank: 'C', accuracy: 55 }));
  recordRun(progress, run('done', { songId: 'fast', createdAt: at(3), rank: 'S', accuracy: 97 }));
  for (let i = 0; i < 5; i++) recordRun(progress, run('a' + i, { songId: 'a', createdAt: at(10 + i) }));
  const goal = recommendSet(library, progress, a, { ...normal, favorites: new Set(['fast', 'a']) });
  expect(ids(goal)).toEqual(['near', 'fast', 'far']);
  expect(reasons(goal)).toEqual(['처음 하는 곡', '즐겨찾기', '기록 갱신 도전']);
});

it('ends a long session with the lightest song and moves on to unseen songs', () => {
  const progress = createProgress();
  const stats = (hpm: number) => ({ normal: { notes: 1, hpm } });
  const library = [a, { ...b, stats: stats(120) }, { ...c, stats: stats(70) }, { ...d, stats: stats(95) }];
  const picks = recommendSet(library, progress, a, { ...normal, windDown: true });
  expect(picks).toHaveLength(3);
  expect(picks.find(pick => pick.reason === '가볍게 마무리')?.song.id).toBe('c');

  const many = [a, ...Array.from({ length: 7 }, (_, i) => song('s' + i, 121 + i))];
  const seen = new Set<string>();
  const pages: string[][] = [];
  for (let page = 0; page < 3; page++) {
    const next = ids(recommendSet(many, progress, a, { ...normal, skip: seen }));
    expect(new Set(next).size).toBe(3);
    expect(next).not.toContain('a');
    next.forEach(id => seen.add(id));
    pages.push(next);
  }
  expect(new Set([...pages[0], ...pages[1]]).size).toBe(6);
  expect(seen.size).toBe(7);
});

it('stays inside the chosen list and level when offering a set', () => {
  const progress = createProgress();
  const hard = song('hard', 121, ['hard']);
  const library = [a, b, c, d, hard];
  expect(ids(recommendSet(library, progress, a, { ...normal, allowed: new Set(['a', 'c', 'hard']) }))).toEqual(['c']);
  expect(ids(recommendSet(library, progress, a, { difficulty: 'hard' }))).toEqual(['hard']);
  expect(recommendSet([a], progress, a, normal)).toEqual([]);
  expect(recommendSet([], progress, null, normal)).toEqual([]);
  expect(ids(recommendSet(library, progress, 'gone', normal))).toHaveLength(3);
});

it('advises one level at a time from the run just finished', () => {
  const all = () => true;
  const clean = { PERFECT: 80, GREAT: 18, GOOD: 1, WEAK: 0, MISS: 1 };
  const last = (overrides: Parameters<typeof run>[1]) => run('last', { counts: clean, ...overrides });
  expect(adviseLevel(last({ difficulty: 'easy', rank: 'S', accuracy: 91 }), all)).toMatchObject({ difficulty: 'normal', step: 1 });
  expect(adviseLevel(last({ difficulty: 'normal', rank: 'S', accuracy: 91 }), all)).toMatchObject({ difficulty: 'normal', step: 0 });
  expect(adviseLevel(last({ difficulty: 'normal', rank: 'S', accuracy: 96 }), all)).toMatchObject({ difficulty: 'hard', step: 1 });
  expect(adviseLevel(last({ difficulty: 'hard', rank: 'S', accuracy: 99 }), all)).toMatchObject({ difficulty: 'hard', step: 0 });
  expect(adviseLevel(last({ difficulty: 'hard', rank: 'D', accuracy: 30 }), all)).toMatchObject({ difficulty: 'normal', step: -1 });
  expect(adviseLevel(last({ difficulty: 'easy', rank: 'D', accuracy: 30 }), all)).toMatchObject({ difficulty: 'easy', step: 0 });
  expect(adviseLevel(last({ difficulty: 'hard', rank: 'C', accuracy: 55 }), all)).toMatchObject({ step: 0 });
  expect(adviseLevel(last({ difficulty: 'hard', rank: 'C', accuracy: 55, counts: { ...clean, MISS: 60 } }), all)).toMatchObject({ step: -1 });
  expect(adviseLevel(last({ difficulty: 'normal', rank: 'S', accuracy: 99 }), level => level !== 'hard')).toMatchObject({ difficulty: 'normal', step: 0 });
  expect(adviseLevel(last({ rank: 'S', partial: true }), all)).toBeUndefined();
  expect(adviseLevel(undefined, all)).toBeUndefined();
});
