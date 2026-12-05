import { describe, expect, it } from 'vitest';
import { restoreAnalysis, type Analysis } from './analysis';
import { generateDetailed, levels } from './generate';
import { regenerateRange } from './range';
import { barGroups, readRhythm, strongPeaks } from './rhythm';
import { repeatBodies } from './repeatBodies';
import { resolveTuning, ruleDefaults, type Settings } from './settings';
import { checkDetailed, checkGeneratedRules } from '../../tools/songs/checkRules';

const period = 0.55,
  hop = 0.01;
const settings: Settings = {
  id: 'music',
  title: 'Music',
  audio: 'audio.wav',
  bpm: 60 / period,
  offset: 0.1,
  beatsPerBar: 4,
  tuning: { normal: { mpm: 0, shortRest: 0, midRest: 0 } },
};

function signal(feel: 'straight' | 'ternary' | 'change', beats = 144, beatPeriod = period): Analysis {
  const duration = beats * beatPeriod + settings.offset;
  const blank = () => Array<number>(Math.ceil(duration / hop) + 1).fill(0);
  const low = blank(),
    mid = blank(),
    high = blank();
  for (let b = 0; b < beats; b++) {
    const ternary = feel === 'ternary' || (feel === 'change' && b >= 64);
    const phases = ternary ? [0, 1 / 3, 2 / 3] : [0, 0.25, 0.5, 0.75];
    for (const ph of phases) {
      const i = Math.round((settings.offset + (b + ph) * beatPeriod - 0.014) / hop);
      const band = ph === 0 ? low : ph === 0.5 ? mid : high;
      band[i] = ph === 0 ? 3.5 : 2.4;
    }
  }
  return {
    duration,
    bpm: settings.bpm,
    offset: settings.offset,
    rawTrackerBPM: settings.bpm,
    hopSeconds: hop,
    onsetBands: { low, mid, high },
    energy: blank().fill(0.6),
    beats: [],
    trackedBeats: [],
    sections: [],
    waveform: [],
  };
}
describe('musical placement', () => {
  it('distinguishes straight, ternary and a change after sixteen bars', () => {
    expect(readRhythm(signal('straight'), settings.bpm, settings.offset, 4).feel).toBe('straight');
    const triplets = readRhythm(signal('ternary'), settings.bpm, settings.offset, 4);
    expect(triplets.feel).toBe('ternary');
    expect(triplets.bars[2].points.some((c) => Math.abs((c.gridBeat % 1) - 2 / 3) < 1e-6)).toBe(true);
    const mixed = readRhythm(signal('change'), settings.bpm, settings.offset, 4);
    expect(mixed.bars[7].feel).toBe('straight');
    expect(mixed.bars[8].feel).toBe('ternary');
  });
  it('snaps to independently timed attacks and follows density bounds', () => {
    const a = signal('straight');
    const timings = strongPeaks(a).map((i) => i * hop);
    for (const d of levels) {
      const g = generateDetailed(
        a,
        { ...settings, bodyFrequency: 0, tuning: { [d]: { midRest: 0, shortRest: 0 } } },
        d,
      );
      checkGeneratedRules(g.chart);
      const notes = g.chart.notes.filter((n) => n.k === 'punch');
      expect(
        notes.filter((n) => timings.some((t) => Math.abs(n.t - t) <= 0.04)).length / notes.length,
      ).toBeGreaterThan(0.85);
      if (d !== 'hard') {
        expect(g.chart.difficulty.avgHPM).toBeGreaterThan(45);
        expect(g.chart.difficulty.avgHPM).toBeLessThanOrEqual(ruleDefaults.hpm[d]);
      }
      expect(notes.some((n) => Math.abs(n.b * 4 - Math.round(n.b * 4)) > 0.01)).toBe(true);
    }
  });
  it('allows alternating sixteenths when the tempo leaves enough recovery', () => {
    const slow = 1.04,
      a = signal('straight', 64, slow);
    // Four accented subdivisions and the following downbeat can now form a five-hit roll.
    for (let b = 1; b < 64; b += 2)
      for (const phase of [0.25, 0.5, 0.75]) {
        const i = Math.round((settings.offset + (b + phase) * slow - 0.014) / hop);
        a.onsetBands.mid[i] = 0;
        a.onsetBands.high[i] = 0;
      }
    const config = {
      ...settings,
      bpm: 60 / slow,
      bodyFrequency: 0,
      tuning: { hard: { midRest: 0, shortRest: 0 } },
    };
    const g = generateDetailed(a, config, 'hard');
    const notes = g.chart.notes.filter((n) => n.k === 'punch');
    let longest = 1,
      run = 1;
    for (let i = 1; i < notes.length; i++) {
      const prev = notes[i - 1],
        n = notes[i];
      run = Math.round(n.b * 4) - Math.round(prev.b * 4) === 1 && n.hand !== prev.hand ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
    expect(longest).toBeGreaterThanOrEqual(3);
    expect(g.chart.motifs?.some((m) => m.kind !== 'accents' && m.hits.length >= 5)).toBe(true);
    checkGeneratedRules(g.chart);
  });
  it('keeps related attacks in repeated units and varies the hand phrase deterministically', () => {
    const a = signal('straight'),
      g = generateDetailed(a, settings, 'normal');
    const group = barGroups(g.rhythm).find((bars) => bars.length > 1)!;
    const width = g.rhythm.beatsPerUnit;
    const times = (i: number) =>
      g.chart.notes
        .filter((n) => Math.floor(n.b / width) === i)
        .map(({ b }) => Math.round((b - i * width) * 1e5));
    expect(times(group[0].index).length).toBeGreaterThan(0);
    expect(group.slice(1).some((b) => times(b.index).some((t) => times(group[0].index).includes(t)))).toBe(true);
    expect(generateDetailed(a, settings, 'normal')).toEqual(g);
    checkDetailed(g, resolveTuning(settings, 'normal'));
  });
  it('copies a held body move at the same beat and records a rested copy', () => {
    const a = signal('straight');
    const r = readRhythm(a, settings.bpm, settings.offset, 4);
    // Three nonadjacent phrases leave enough squat recovery between the copies.
    for (const bar of r.bars) bar.first = bar.index === 6 || bar.index === 9 ? 3 : bar.index;
    const group = barGroups(r).find((group) => group.length === 3)!;
    const beats = group.map((bar) => bar.index * r.beatsPerUnit + 1);
    const body = (b: number) => ({
      k: 'squat' as const,
      b,
      t: settings.offset + b * period,
      len: 4 * period,
    });
    const proposals = beats.slice(0, -1).map(body);
    const last = body(beats.at(-1)!);
    const omissions: Parameters<typeof repeatBodies>[7] = [];
    const result = repeatBodies(
      proposals,
      r,
      resolveTuning(settings, 'normal'),
      period,
      settings.offset,
      a.duration,
      [{ start: last.t - 0.1, end: last.t + last.len }],
      omissions,
      false,
    );
    expect(result.map((n) => n.b)).toEqual(proposals.map((n) => n.b));
    expect(result.every((n) => n.k === 'squat' && n.len === 4 * period)).toBe(true);
    expect(omissions).toContainEqual({ bar: group.at(-1)!.index, b: last.b, kind: 'squat', reason: 'rest' });
  });
  it('recovers section energy and duration from a legacy analysis without PCM', () => {
    const source = signal('straight');
    const { energy, duration, ...legacy } = source;
    const restored = restoreAnalysis({
      ...legacy,
      sections: [{ t: 0, type: 'intro', energy: 0.65 }],
    } as Analysis);
    expect(Math.abs(restored.duration - duration)).toBeLessThanOrEqual(hop);
    expect(restored.energy.every((v) => v === 0.65)).toBe(true);
    expect(readRhythm(restored, settings.bpm, settings.offset).bars.length).toBeGreaterThan(1);
  });
  it('uses ternary onset candidates for range edits and propagates only on request', () => {
    const a = signal('ternary'),
      g = generateDetailed(a, settings, 'normal');
    const source = barGroups(g.rhythm).find((bars) => bars.length > 1)!;
    const width = g.rhythm.beatsPerUnit,
      start = settings.offset + source[0].index * width * period;
    const range = { start, end: start + width * period };
    const local = regenerateRange(g.chart, a, range, ['hook'], {}, 42);
    expect(local.notes.filter((n) => n.t < range.start || n.t >= range.end)).toEqual(
      g.chart.notes.filter((n) => n.t < range.start || n.t >= range.end),
    );
    const edited = local.notes.filter((n) => n.t >= range.start && n.t < range.end);
    expect(edited.some((n) => Math.abs((n.b % 1) - 2 / 3) < 0.09 || Math.abs((n.b % 1) - 1 / 3) < 0.09)).toBe(
      true,
    );
    const broadcast = regenerateRange(g.chart, g.chart, range, ['hook'], { applyToRepeats: true }, 42);
    const signature = (i: number) =>
      broadcast.notes
        .filter((n) => Math.floor((n.b + 1e-8) / width) === i)
        .map(({ b, t, ...move }) => [Math.round((b - i * width) * 1e5), move]);
    const signatures = source.map((bar) => signature(bar.index).map((note) => JSON.stringify(note)));
    const fullest = signatures.slice().sort((a, b) => b.length - a.length)[0];
    for (const copy of signatures) {
      expect(copy.length).toBeGreaterThan(0);
      expect(copy.every((note) => fullest.includes(note))).toBe(true);
    }
    checkGeneratedRules(broadcast);
  });
});
