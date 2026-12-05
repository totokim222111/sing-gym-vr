import { describe, expect, it } from 'vitest';
import { bodyEnd } from '../game/bodyJudge';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import { parseRestLimits } from '../../tools/songs/options';
import { beatGrid, type Analysis } from './analysis';
import { generate } from './generate';
import { intenseSpans } from './musicalRests';
import type { Span } from './pacing';
import { balanceRuleLadder } from './ruleLimits';
import { clearsRestMove } from './restMoves';
import { levels, resolveRestLimits, ruleDefaults } from './settings';
import { planSong } from './songPlan';
import { realizePlan } from './realizePlan';
import type { StemEvent } from './stemAnalysis';

const settings = {
  ...ruleDefaults, id: 'musical-rests', title: '구절 휴식 테스트', audio: 'test.wav', bpm: 120, offset: 0,
  beatsPerBar: 4 as const,
};
const inside = (t: number, r: Span) => t >= r.start - 1e-6 && t < r.end - 1e-6;

function song(duration: number, breakdown?: Span): Analysis {
  const weak = (t: number) => breakdown !== undefined && inside(t, breakdown);
  const drums: StemEvent[] = [], vocals: StemEvent[] = [];
  for (let tick = 0; tick < duration * 8; tick++) {
    const t = tick / 8;
    if (weak(t) && tick % 16 !== 0) continue;
    const riff = tick % 64;
    if (riff % 4 === 0) drums.push({ t, strength: 0.95, voice: 'kick' });
    else if (!weak(t) && riff % 4 !== 3) vocals.push({ t, strength: 0.7, voice: 'mid' });
  }
  const profile = (strong: number, quiet: number) =>
    Array.from({ length: duration * 10 }, (_, i) => weak(i / 10) ? quiet : strong);
  return {
    source: 'stems', duration, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: 0.1,
    onsetBands: { low: [], mid: [], high: [] }, beats: beatGrid(duration, 120, 0),
    trackedBeats: [], waveform: [], energy: profile(0.7, 0.17),
    sections: breakdown ? [{ t: breakdown.start, type: 'low', energy: 0.17 },
      { t: breakdown.end, type: 'high', energy: 0.7 }] : [],
    loudness: { step: 0.1, db: profile(-3, -13), reference: -3, effectiveEnd: duration },
    stems: {
      events: { drums, vocals, bass: [], other: [] }, holds: [], bars: [],
      levels: { drums: profile(0.4, 0.09), vocals: profile(0.3, 0), bass: [], other: [] },
    },
  };
}

describe('whole-phrase recovery', () => {
  it('splits a ten-minute repeated riff into roughly 30-second efforts with a 60-second ceiling', () => {
    const a = song(600), charts = generate(a, settings);
    for (const d of levels) {
      const chart = charts[d];
      checkGeneratedRules(chart);
      const rests = chart.musicalRests ?? [];
      const spans = intenseSpans(chart.notes, d, a.duration);
      const recipes = new Set<string>();
      expect(spans.every(({ start, end }) => end - start <= 60)).toBe(true);
      for (const r of rests) {
        expect(r.kind).toBe('phrase');
        expect(r.start % 8).toBe(0);
        expect(r.end % 8).toBe(0);
        expect(r.end - r.start).toBeGreaterThanOrEqual(8);
        const notes = chart.notes.filter((n) => inside(n.t, r));
        const hits = notes.filter((n) => n.k === 'punch');
        const bodies = notes.filter((n) => n.k !== 'punch');
        const guarded = bodies.reduce((sum, n) => sum + (n.k === 'guard' ? n.count : 0), 0);
        recipes.add(bodies.map((n) => n.k).join(' '));
        expect(notes.length).toBeGreaterThan(0);
        expect(hits.length + guarded).toBeLessThanOrEqual((r.end - r.start) * resolveRestLimits(settings, d).density);
        expect(hits.every((n, i) => n.dir === 'F' && (!i || n.t - hits[i - 1].t >= 1))).toBe(true);
        expect(hits.every((n) => bodies.every((b) => clearsRestMove(n.t, b)))).toBe(true);
      }
      if (rests.length > 2) expect(recipes.size).toBeGreaterThan(1);
    }
    const recovery = charts.hard.musicalRests!.map((r) => charts.hard.notes.filter((n) => inside(n.t, r)));
    expect(recovery.some((notes) => notes.length > 1 && notes.every((n) => n.k !== 'punch'))).toBe(true);
    expect(recovery.some((notes) => notes.some((n) => n.k === 'punch') &&
      notes.some((n) => n.k === 'squat' || n.k === 'weave' || n.k === 'step'))).toBe(true);
    expect(recovery.flat().some((n) => n.k === 'guard' && bodyEnd(n) - n.t >= 1)).toBe(true);
    const hardSpans = intenseSpans(charts.hard.notes, 'hard', a.duration);
    expect(charts.hard.musicalRests!.length).toBeGreaterThan(10);
    expect(hardSpans.filter((p) => p.end - p.start >= 24 && p.end - p.start <= 37).length)
      .toBeGreaterThan(hardSpans.length / 2);
  }, 30_000);

  it('uses the breakdown at its musical boundary before inserting another rest', () => {
    const breakdown = { start: 32, end: 48 };
    const a = song(100, breakdown);
    const hard = generate(a, settings, 'hard');
    expect(hard.musicalRests?.[0]).toEqual({ start: 32, end: 40, kind: 'breakdown' });
    expect(hard.notes.some((n) => inside(n.t, hard.musicalRests![0]))).toBe(true);
  });

  it('applies the same per-difficulty overrides as the song CLI', () => {
    const rests = parseRestLimits({ 'intense-target-seconds': '18', 'intense-max-seconds': '24',
      'rest-min-seconds': '9', 'rest-density': '0.3/0.4/0.5' });
    const a = song(150);
    const hard = generate(a, { ...settings, rests }, 'hard');
    expect(resolveRestLimits({ rests }, 'hard')).toEqual({ targetSeconds: 18, maxSeconds: 24, minSeconds: 9, density: 0.5 });
    expect(intenseSpans(hard.notes, 'hard', a.duration).every((r) => r.end - r.start <= 24)).toBe(true);
    expect(hard.musicalRests!.every((r) => r.end - r.start === 16)).toBe(true);
    expect(() => parseRestLimits({ 'intense-max-seconds': '70' })).toThrow();
    expect(() => parseRestLimits({ 'rest-density': '0.3/0.4' })).toThrow();
    checkGeneratedRules(hard);
  });

  it('retains 131-second work phrases, a monotonic ladder and deterministic output', () => {
    const a = song(131);
    const plan = planSong(a, settings);
    const base = { easy: realizePlan(plan, a, settings, 'easy'), normal: realizePlan(plan, a, settings, 'normal'),
      hard: realizePlan(plan, a, settings, 'hard') };
    balanceRuleLadder(base, a, settings);
    const charts = generate(a, settings);
    const seed = { ...settings, seed: 17 };
    expect(generate(a, seed)).toEqual(generate(a, seed));
    for (const [i, d] of levels.entries()) {
      const c = charts[d], rests = c.musicalRests ?? [];
      expect(rests.length).toBeLessThanOrEqual(2);
      const away = (t: number) => !rests.some((r) => inside(t, r));
      const workTimes = (notes: typeof c.notes) => notes.flatMap((n) => n.k === 'punch' && away(n.t) ? [n.t] : []);
      expect(workTimes(c.notes)).toEqual(workTimes(base[d].notes));
      if (i) {
        const prior = charts[levels[i - 1]];
        expect(c.notes.length).toBeGreaterThan(prior.notes.length);
        expect(c.notes.filter((n) => n.k === 'punch').length)
          .toBeGreaterThan(prior.notes.filter((n) => n.k === 'punch').length);
      }
    }
    expect(charts.hard.musicalRests?.length).toBe(2);
  });
});
