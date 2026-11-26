import { describe, expect, it } from 'vitest';
import type { BodyNote, PunchNote } from '../game/types';
import { breakPunchStretches, punchStretches } from './breathers';
import type { Rhythm } from './rhythm';
import { resolveTuning } from './settings';

const settings = { id: 'fixture', title: 'fixture', audio: 'fixture.mp3', bpm: 120, offset: 0 };
const timing = (repeats: Record<number, number> = {}): Rhythm => ({ duration: 32, meter: 4, beatsPerUnit: 4,
  feel: 'straight', peaksPerMinute: 0, bars: Array.from({ length: 16 }, (_, index) => ({
    index, first: repeats[index] ?? index, points: [], feel: 'straight',
  })) });
const punches = (times: number[]): PunchNote[] => times.map((t, i) => ({
  k: 'punch', t, b: t * 2, dir: 'F', row: 'mid', col: 0, hand: i % 2 ? 'R' : 'L',
}));

describe('whole-chart breathers', () => {
  it('places the same recovery and preserves the same punch shapes in identical bars', () => {
    const notes = punches(Array.from({ length: 44 }, (_, i) => 5.125 + i * .5));
    const bodies: BodyNote[] = [];
    const result = breakPunchStretches(notes, bodies, [], [], timing({ 11: 5 }), settings,
      resolveTuning({}, 'hard'), (s) => Math.abs(s.start - 10.5));
    expect(result.extra.map(({ start }) => start)).toEqual(expect.arrayContaining([10.5, 22.5]));
    const bar = (start: number) => [...result.punches, ...bodies].filter((n) => n.t >= start && n.t < start + 2)
      .map((n) => ({ ...n, t: n.t - start, b: n.b - 2 * start }));
    expect(bar(10)).toEqual(bar(22));
    expect(punchStretches(result.punches).every((s) => s.end - s.start <= 7)).toBe(true);
  });

  it('moves a breather before a measured run and leaves a run over seven seconds whole', () => {
    const run = Array.from({ length: 65 }, (_, i) => 10 + i * .125);
    const notes = punches([5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, ...run, 18.5, 19, 19.5, 20]);
    const roll = { start: run[0], end: run.at(-1)! };
    const result = breakPunchStretches(notes, [], [], [roll], timing(), settings,
      resolveTuning({}, 'hard'), () => 0);
    expect(result.punches.filter((n) => n.t >= roll.start && n.t <= roll.end).map((n) => n.t)).toEqual(run);
    expect(result.extra.some((s) => s.end < roll.start)).toBe(true);
    expect(result.extra.some((s) => s.start > roll.end)).toBe(true);
    const long = punchStretches(result.punches).filter((s) => s.end - s.start > 7);
    expect(long).toEqual([roll]);
  });
});
