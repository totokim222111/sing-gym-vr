import { expect, it } from 'vitest';
import { createProgress, randomNext, recommendNext, recordRun } from './index';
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
