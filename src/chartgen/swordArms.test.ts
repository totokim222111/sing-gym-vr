import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readChart } from '../game/chart';
import { slashPoint, slashRadius, SWORD_LANE, SWORD_ROW } from '../game/swordLayout';
import { DEFAULT_ORB_SCALE } from '../game/punchLayout';
import type { SlashNote } from '../game/types';
import { beatGrid, type Analysis } from './analysis';
import { generate } from './generate';
import { levels, ruleDefaults } from './settings';
import { generateSwordSet, type GeneratedSword } from './swordChart';
import { minTargetGap, targetGap, targetsApart } from './swordMotion';
import { swordMotionStats, swordRuleViolations } from './beatsaver/validate';

type Events = NonNullable<Analysis['stems']>['events'];
/** A synthetic song: a loud body from 3 s to `end`, stem events from `events`. */
function song(bpm: number, events: (beats: number[], period: number) => Partial<Events>, duration = 120): Analysis {
  const end = duration - 6;
  const energy = Array.from({ length: duration * 10 }, (_, i) => (i < 30 || i >= end * 10 ? 0.02 : 0.8));
  const beats = beatGrid(end, bpm, 0);
  const e = events(beats, 60 / bpm);
  return {
    duration, bpm, offset: 0, rawTrackerBPM: bpm, hopSeconds: 0.1, energy, sections: [], beats: beatGrid(duration, bpm, 0),
    trackedBeats: [], waveform: [], onsetBands: { low: [], mid: [], high: [] },
    loudness: { db: energy.map((v) => 20 * Math.log10(v)), step: 0.1, reference: 20 * Math.log10(0.8), effectiveEnd: end },
    stems: {
      levels: { drums: energy, other: energy, vocals: energy, bass: energy },
      events: { vocals: [], other: [], bass: [], drums: [], ...e },
      bars: [], holds: [],
    },
  };
}
const hits = (times: number[], voice: Events['drums'][number]['voice'] = 'snare') => times.map((t) => ({ t, strength: 1, voice }));
const songs: [string, Analysis][] = [
  ['120 BPM 박 + 8분 롤', song(120, (b) => ({ drums: hits([...b.filter((t) => t < 11.75 || t >= 17.5),
    ...Array.from({ length: 40 }, (_, i) => 12 + i * 0.125)].sort((x, y) => x - y)) }))],
  ['96 BPM 보컬 엇박', song(96, (b, p) => ({ drums: hits(b, 'kick'), vocals: hits(b.map((t) => t + p / 2).filter((_, i) => i % 4 !== 3)) }))],
  ['140 BPM 16분 하이햇', song(140, (b, p) => ({ drums: hits(b.flatMap((t, i) => (i % 8 < 4 ? [t, t + p / 4, t + p / 2, t + (3 * p) / 4] : [t])), 'hat') }))],
  ['174 BPM 하프타임', song(174, (b) => ({ drums: hits(b.filter((_, i) => i % 2 === 0)), other: hits(b) }))],
];

function check(name: string, set: Record<(typeof levels)[number], GeneratedSword>) {
  for (const d of levels) {
    const c = set[d];
    readChart(c);
    expect(c.notes.some((note) => 'arc' in note), `${name} ${d}`).toBe(false);
    const stats = swordMotionStats(c);
    const where = `${name} ${d}`;
    // R1: no hand repeats a direction within 1.5 s; of its turns inside that window nearly all are reversals
    // (≥ 135°). Easy has only the four straight cuts, so each side cut there makes two slow 90° turns.
    expect(stats.r1, where).toBe(0);
    expect(stats.flowingReversals / Math.max(1, stats.flowing), where).toBeGreaterThanOrEqual(d === 'easy' ? 0.75 : 0.85);
    // R2: arms never cross. R3: targets on screen together keep their distance.
    expect(stats.crossed, where).toBe(0);
    expect(stats.overlaps, where).toBe(0);
    // R4: the hands never share a spot, and nothing stands in the line of sight.
    expect(stats.sameSpots, where).toBe(0);
    expect(stats.blocked, where).toBe(0);
    expect(stats.lowDowns / Math.max(1, stats.downs), where).toBeGreaterThanOrEqual(0.75);
    expect(swordRuleViolations(c, { ...ruleDefaults }), where).toEqual([]);
  }
}

describe('되받아치기·팔 안전·과녁 간격 (R1–R3)', () => {
  it('R3: 같은 너비의 네 레인, 눈높이를 비운 세 줄, 펼침 배율, 바닥 한계', () => {
    const eye = 1.6, at = (col: SlashNote['col'], row: SlashNote['row'], spread?: number) =>
      slashPoint({ col, row }, eye, DEFAULT_ORB_SCALE, spread);
    for (const spread of [.7, 1, 1.3]) {
      const lanes = ([-2, -1, 1, 2] as const).map((col) => at(col, 1, spread).x);
      for (const i of [1, 2, 3]) expect(lanes[i] - lanes[i - 1]).toBeCloseTo(SWORD_LANE * spread, 9);
      expect(lanes[0] + lanes[3]).toBeCloseTo(0, 9);
      expect(at(1, 2, spread).y - at(1, 1, spread).y).toBeCloseTo(SWORD_ROW * spread, 9);
    }
    expect(at(1, 1, 1.5).y).toBeCloseTo(at(1, 1).y, 9);
    expect(slashPoint({ col: 1, row: 0 }, 1, DEFAULT_ORB_SCALE).y).toBe(0.45);
    // The slot at eye height stays open between the middle and the top row: the next targets come through it.
    const radius = slashRadius(DEFAULT_ORB_SCALE);
    expect(at(1, 1).y + radius).toBeLessThan(eye - 0.1);
    expect(at(1, 2).y).toBeGreaterThan(eye + 0.1);
    // Any two cells keep their targets apart at the default size.
    expect(minTargetGap).toBeCloseTo(2 * radius + 0.02, 9);
    const cells = ([-2, -1, 1, 2] as const).flatMap((col) => ([0, 1, 2] as const).map((row) => ({ col, row })));
    for (const a of cells) for (const b of cells) {
      if (a === b) continue;
      expect(targetGap(a, b)).toBeGreaterThanOrEqual(minTargetGap);
      expect(targetsApart({ ...a, t: 5, b: 10, k: 'slash', hand: 'L', dir: 'D' }, { ...b, t: 5, b: 10, k: 'slash', hand: 'R', dir: 'D' })).toBe(true);
    }
  });
  it.each(songs)('생성 채보: %s', (name, a) => {
    const s = { ...ruleDefaults, id: 'arms-' + a.bpm, title: name, audio: 'audio.ogg', bpm: a.bpm, offset: 0 };
    check(name, generateSwordSet(a, s, generate(a, s)));
  });
  // The local song set (gitignored) when it is present.
  const root = resolve('public/songs');
  const local = existsSync(root) ? readdirSync(root).filter((id) => existsSync(join(root, id, 'analysis.json'))).slice(0, 4) : [];
  it.runIf(local.length >= 4).each(local)('로컬 곡: %s', async (id) => {
    const { loadSwordSong } = await import('../../tools/songs/regen-sword');
    check(id, loadSwordSong(join(root, id)).set);
  });
});
