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
import { inSpan } from './swordScore';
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
    const cross = (t: number) => d === 'hard' && c.phrases.some((p) => p.family === 'crossovers' && inSpan(t, p));
    const stats = swordMotionStats(c, cross);
    const where = `${name} ${d}`;
    // R1: no hand repeats a direction within 1.5 s; at least 70 % of its turns are reversals (≥ 135°).
    expect(stats.r1, where).toBe(0);
    expect(stats.reversals / Math.max(1, stats.pairs), where).toBeGreaterThanOrEqual(0.7);
    // R2: crossed arms only inside the hard crossover pattern, within two lanes and not both on top.
    expect(stats.crossedOutside, where).toBe(0);
    if (d !== 'hard') expect(stats.crossed, where).toBe(0);
    // Centre distance for targets on screen together.
    expect(stats.overlaps, where).toBe(0);
    expect(swordRuleViolations(c, { ...ruleDefaults }, cross), where).toEqual([]);
  }
}

describe('되받아치기·팔 안전·과녁 간격 (R1–R3)', () => {
  it('R3: 플레이 레인·높이 36 cm, 가운데 높이, 펼침 배율, 바닥 한계', () => {
    const n: SlashNote = { t: 5, b: 10, k: 'slash', hand: 'L', col: 0, row: 1, dir: 'D' };
    const eye = 1.6, at = (col: SlashNote['col'], row: SlashNote['row'], spread?: number) =>
      slashPoint({ ...n, col, row }, eye, DEFAULT_ORB_SCALE, spread);
    expect(SWORD_LANE).toBe(0.3);
    expect(SWORD_ROW).toBe(0.3);
    for (const spread of [.7, 1, 1.3]) {
      expect(at(1, 1, spread).x - at(0, 1, spread).x).toBeCloseTo(0.36 * spread, 9);
      expect(at(0, 2, spread).y - at(0, 1, spread).y).toBeCloseTo(0.36 * spread, 9);
    }
    expect(at(0, 1).y).toBeCloseTo(eye - 0.45, 9);
    expect(at(0, 0).y).toBeCloseTo(eye - 0.81, 9);
    expect(at(2, 2, 1.5).x).toBeCloseTo(2 * 0.54, 9);
    expect(at(2, 2, 1.5).y - at(0, 1, 1.5).y).toBeCloseTo(0.54, 9);
    expect(at(0, 1, 1.5)).toEqual(at(0, 1));
    expect(slashPoint({ ...n, row: 0 }, 1, DEFAULT_ORB_SCALE).y).toBe(0.45);
    // Two targets on screen together: centres at least 2 × radius + 2 cm apart at the default size.
    expect(minTargetGap).toBeCloseTo(2 * slashRadius(DEFAULT_ORB_SCALE) + 0.02, 9);
    expect(minTargetGap).toBeCloseTo(.40, 9);
    expect(targetGap({ col: 0, row: 1 }, { col: 1, row: 1 })).toBeLessThan(minTargetGap);
    expect(targetGap({ col: 0, row: 1 }, { col: 1, row: 2 })).toBeGreaterThanOrEqual(minTargetGap);
  });
  it('R3: 15칸에서 함께 놓을 수 있는 쌍이 이전 42 cm 기준과 같다', () => {
    const cells = ([-2, -1, 0, 1, 2] as const).flatMap(col => ([0, 1, 2] as const).map(row =>
      ({t: 5, b: 10, k: 'slash', hand: 'L', col, row, dir: 'D'} as const)));
    for (const a of cells) for (const b of cells) {
      const oldDistance = Math.hypot(.30 * (a.col - b.col), .30 * (a.row - b.row));
      expect(targetsApart(a, b)).toBe(oldDistance >= .42 - 1e-6);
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
