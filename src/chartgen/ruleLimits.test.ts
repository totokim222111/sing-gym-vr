import { describe, expect, it } from 'vitest';
import { bodyEnd } from '../game/bodyJudge';
import type { PunchNote } from '../game/types';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import { beatGrid, restoreAnalysis, type Analysis } from './analysis';
import { generate } from './generate';
import { loudnessScale, measureLoudness } from './loudness';
import { levels, resolveRateLimits, ruleDefaults } from './settings';
import { measuredRolls, sameRiff, workPhrases } from './musicPhrases';
import { arrangePhraseHands, planHandPhrases } from './phraseCombos';
import { realizePlan } from './realizePlan';
import { planSong } from './songPlan';
import type { StemFeatures } from './stemAnalysis';

const s = { ...ruleDefaults, id: 'chart10', title: '채보 테스트', audio: 'test.wav', bpm: 120, offset: 0 };
const sampleRate = 1000;
const duration = 122;
const series = (start: number, count: number, gap: number) =>
  Array.from({ length: count }, (_, i) => ({ t: start + i * gap, strength: i % 4 ? 0.65 : 1, voice: 'mid' as const }));
const steady = series(5, 230, 0.5);

function fixture(events = steady, loudness?: Analysis['loudness']): Analysis {
  const stems: StemFeatures = {
    events: { vocals: events, drums: [], bass: [], other: [] },
    levels: { vocals: Array(duration * 10).fill(0.5), drums: [], bass: [], other: [] }, bars: [], holds: [],
  };
  return { duration, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: 0.1,
    onsetBands: { low: [], mid: [], high: [] }, energy: Array(duration * 10).fill(0.4),
    waveform: [], beats: beatGrid(duration, 120, 0), trackedBeats: [], stems, loudness,
    sections: [{ t: 0, type: 'intro', energy: 0.3 }, { t: 48, type: 'high', energy: 0.9 },
      { t: 78, type: 'mid', energy: 0.5 }] };
}

describe('rate limits and phrasing', () => {
  for (const [period, subdivision] of [[0.65, 2], [0.49, 2], [0.38, 1], [0.85, 3]]) {
    it(`enforces lower-difficulty limits with a ${period}s beat split in ${subdivision}`, () => {
      const events = series(5, Math.floor(115 * subdivision / period), period / subdivision);
      const config = { ...s, bpm: 60 / period };
      const charts = generate(fixture(events), config);
      for (const d of ['easy', 'normal'] as const) checkGeneratedRules(charts[d]);
    });
  }

  it('fills a strong steady eighth-note phrase with combos and keeps every selected slot', () => {
    const config = { ...s, bpm: 75, beatsPerBar: 4 as const, bodyFrequency: 0 };
    const a = fixture(series(0, 305, 0.4));
    a.sections = [{ t: 0, type: 'high', energy: 0.9 }, { t: 25.6, type: 'low', energy: 0.25 }];
    a.energy = a.energy.map((_, i) => i < 256 ? 0.9 : 0.25);
    const normal = generate(a, config, 'normal');
    checkGeneratedRules(normal);
    const phrases = workPhrases(normal, a, 4, a.duration);
    expect(phrases[0]).toMatchObject({ start: 5, end: 25.6, strong: true });
    expect(phrases[1]).toMatchObject({ start: 25.6, calm: true });
    const punches = normal.notes.filter((n) => n.k === 'punch');
    const strong = punches.filter((n) => n.t < 25.6);
    expect(strong.length).toBeGreaterThan(12);
    expect(measuredRolls(normal, a, a.duration)).toEqual([]);
    expect(strong.some((n, i) => i > 0 && n.hand === strong[i - 1].hand)).toBe(true);
    const selected = realizePlan(planSong(a, config, [], ['normal']), a, config, 'normal');
    const slots = selected.notes.filter((n) => n.k === 'punch' && n.t < 25.6);
    expect(strong.map(({ t, b }) => [t, b])).toEqual(slots.map(({ t, b }) => [t, b]));
    const calm = punches.filter((n) => n.t >= 25.6 && n.t < phrases[1].end);
    expect(calm.some((n, i) => i > 0 && n.hand === calm[i - 1].hand)).toBe(true);
  });

  it('changes combo families across three consecutive phrases of the same strong riff', () => {
    const config = { ...s, bpm: 75, beatsPerBar: 4 as const, bodyFrequency: 0 };
    const a = fixture(series(0, 305, 0.4));
    a.sections = [{ t: 0, type: 'high', energy: 0.9 }];
    a.energy.fill(0.9);
    const normal = generate(a, config, 'normal');
    const { choices } = planHandPhrases(normal, a, config, a.duration);
    const firstThree = choices.slice(0, 3);
    expect(firstThree).toHaveLength(3);
    expect(firstThree.every((c) => c.combo && sameRiff(c.phrase, firstThree[0].phrase))).toBe(true);
    expect(new Set(firstThree.map((c) => c.combo?.family)).size).toBeGreaterThanOrEqual(2);
    const shapes = firstThree.map(({ phrase }) => normal.notes.flatMap((n) =>
      n.k === 'punch' && n.t >= phrase.start && n.t < phrase.end ?
        [n.dir === 'L' || n.dir === 'R' ? 'hook' : n.dir] : []).slice(0, 9).join());
    expect(new Set(shapes).size).toBeGreaterThan(1);
    checkGeneratedRules(normal);
  });

  it('alternates on a same-voice drum roll even where the normal gaps allow a repeat', () => {
    const config = { ...s, bpm: 60, bodyFrequency: 0 };
    const a = fixture([]);
    const drums = series(6, 40, 0.25).map((e) => ({ ...e, strength: 1, voice: 'snare' as const }));
    a.stems!.events.drums = drums;
    const normal = generate(a, config, 'normal');
    const roll = measuredRolls(normal, a, a.duration)[0];
    expect(roll).toMatchObject({ start: drums[0].t, end: expect.any(Number) });
    const hits = normal.notes.filter((n) => n.k === 'punch').filter((n) => n.t >= roll.start && n.t < roll.end);
    expect(hits.length).toBeGreaterThan(6);
    expect(hits.some((n, i) => i > 0 && n.t - hits[i - 1].t >= 0.5)).toBe(true);
    expect(hits.every((n, i) => n.dir === 'F' && (!i || n.hand !== hits[i - 1].hand))).toBe(true);
    checkGeneratedRules(normal);
  });

  it('uses a legal open combo when every adjacent slot is too close for the same hand', () => {
    const a = fixture(steady);
    const notes: PunchNote[] = series(6, 8, 0.4).map(({ t }, i) => {
      const hand = i % 2 === 0 ? 'L' : 'R';
      return { k: 'punch', t, b: t * 2, hand, col: hand === 'L' ? -1 : 1, row: 'mid', dir: 'F' };
    });
    const chart = { ...generate(a, s, 'normal'), notes, musicalRests: [] };
    const result = arrangePhraseHands(chart, a, s, a.duration).notes.filter((n) => n.k === 'punch');
    expect(result.map(({ t, b }) => [t, b])).toEqual(notes.map(({ t, b }) => [t, b]));
    expect(result.every((n, i) => !i || n.hand !== result[i - 1].hand)).toBe(true);
    expect(result.some((n) => n.dir !== 'F')).toBe(true);
  });

  it('builds a deterministic ladder and uses both hands in calm phrases', () => {
    const a = fixture(), charts = generate(a, s);
    expect(generate(a, s)).toEqual(charts);
    const bodyCounts = levels.map((d) => charts[d].notes.filter((n) => n.k !== 'punch').length);
    const counts = levels.map((d) => charts[d].notes.length);
    expect(counts[1]).toBeGreaterThanOrEqual(counts[0] * 1.25);
    expect(counts[2]).toBeGreaterThanOrEqual(counts[1] * 1.4);
    expect(bodyCounts[1]).toBeGreaterThan(bodyCounts[0]);
    expect(bodyCounts[2]).toBeGreaterThan(bodyCounts[1]);
    for (const d of levels) {
      const calm = charts[d].notes.filter((n) => n.k === 'punch').filter((n) => n.t < 48);
      const repeated = calm.filter((n, i) => i && calm[i - 1].hand === n.hand && n.t - calm[i - 1].t < 2.5);
      expect(new Set(repeated.map((n) => n.hand))).toEqual(new Set(['L', 'R']));
      expect(repeated.some((n) => n.dir === 'L' || n.dir === 'R')).toBe(true);
    }
  });

  it('applies gap, window and recovery overrides to the selected difficulty', () => {
    const limits = { punchGap: 0.45, sameHandGap: 0.9, notes15s: 18, burst: 2, breather: 1.7 };
    const charts = generate(fixture(), { ...s, limits: { normal: limits } });
    expect(resolveRateLimits(charts.normal.arrangement!.settings, 'normal')).toEqual(limits);
    expect(resolveRateLimits(charts.easy.arrangement!.settings, 'easy')).toEqual(ruleDefaults.limits.easy);
    for (const d of levels) checkGeneratedRules(charts[d]);
  });

  it('keeps a 40-hit measured hard roll, including its landing at the original time', () => {
    const roll = series(19, 40, 0.125);
    const a = fixture([...steady.filter((e) => e.t < 18 || e.t > 25), ...roll].sort((a, b) => a.t - b.t));
    const hard = generate(a, { ...s, maxRun: 6 }, 'hard');
    const hits = hard.notes.filter((n) => n.k === 'punch').filter((n) => n.t >= roll[0].t && n.t <= roll[39].t);
    expect(hits.map((n) => n.t)).toEqual(roll.map((e) => e.t));
    expect(hits.every((n, i) => !i || n.hand !== hits[i - 1].hand)).toBe(true);
    checkGeneratedRules(hard);
  });

  it('restores missing loudness from PCM and gates the quiet opening and faded tail', () => {
    const signal = (t: number) => Math.sin(t * 60 * Math.PI) * (t < 14 ? 0.005 :
      t < 103 ? 0.45 : t < 113 ? 0.45 * 10 ** (-(t - 103) / 9) : 0.001);
    const pcm = Float32Array.from({ length: duration * sampleRate }, (_, i) => signal(i / sampleRate));
    const curve = measureLoudness(pcm, sampleRate);
    expect(curve.effectiveEnd).toBeGreaterThan(110);
    expect(curve.effectiveEnd).toBeLessThan(114);
    expect(curve.fadeStart).toBeDefined();
    expect(loudnessScale(curve, 9)).toBe(0);
    const a = fixture(steady, curve), charts = generate(a, s);
    for (const d of levels) {
      expect(charts[d].notes[0].t).toBeGreaterThan(13.8);
      expect(charts[d].notes.every((n) => loudnessScale(curve, n.t) > 0 &&
        (n.k === 'punch' ? n.t : bodyEnd(n)) <= curve.effectiveEnd + 1e-6)).toBe(true);
      expect(checkGeneratedRules(charts[d])).toBeUndefined();
    }
    const legacy = { ...a, loudness: undefined, chroma: [[1]] };
    expect(restoreAnalysis(legacy, new Float32Array(22050 * 2).fill(0.2)).loudness?.db).toHaveLength(20);
  });
});
