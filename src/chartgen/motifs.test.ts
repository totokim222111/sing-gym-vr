import { describe, expect, it } from 'vitest';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import type { Analysis } from './analysis';
import { generate, levels, type GeneratedChart } from './generate';
import { detectMotifs, motifSlots, rollHits } from './motifs';
import { regenerateRange } from './range';
import { readRhythm } from './rhythm';
import type { Settings } from './settings';

const period = 0.5, hop = 0.005, offset = 0.1;
const settings: Settings = { id: 'motifs', title: 'Motifs', audio: 'test.wav', bpm: 120, offset,
  beatsPerBar: 4, tuning: { hard: { midRest: 0, shortRest: 0 } } };

function signal(beats: number[], levels: readonly [number, number, number]): Analysis {
  const duration = 31, frames = 1 + duration / hop;
  const [low, mid, high] = levels.map((v) => {
    const band = Array<number>(frames).fill(0);
    for (const b of beats) band[Math.round((offset + b * period) / hop)] = v;
    return band;
  });
  return { duration, bpm: 120, offset, rawTrackerBPM: 120, hopSeconds: hop, onsetBands: { low, mid, high },
    energy: low.map((v, i) => v + mid[i] + high[i] > 0 ? 0.8 : 0.015),
    beats: [], trackedBeats: [], sections: [], waveform: [] };
}

const subdivisions = (n: number) => Array.from({ length: n }, (_, i) => 18 + i / 4);
const drum = [2.4, 1.8, 0.1] as const;
const vocals = [0.15, 1.8, 2.4] as const;
const rhythm = (a: Analysis) => readRhythm(a, settings.bpm, offset, 4);
const blankChart = (): GeneratedChart => ({
  format: 2, songId: settings.id, title: settings.title, audio: settings.audio, duration: 31, bpm: 120, offset,
  difficulty: { id: 'hard', avgHPM: 0, peakHPM: 0, focus: 'full' }, sections: [], cues: [], notes: [],
});

describe('onset motifs', () => {
  it('recognizes six sixteenths and five eighths without labeling separated attacks a roll', () => {
    const find = (beats: number[]) => detectMotifs(rhythm(signal(beats, vocals)), period).filter((m) => m.kind === 'roll');
    expect(find(subdivisions(6)).map((m) => [m.division, m.attacks.length])).toEqual([[4, 6]]);
    expect(find([6, 6.5, 7, 7.5, 8]).map((m) => [m.division, m.attacks.length])).toEqual([[2, 5]]);
    expect(find([2, 3, 5, 7, 8, 10])).toHaveLength(0);
  });

  it('uses spectral character and thins the same attacks by difficulty', () => {
    for (const [spectrum, kind] of [[drum, 'drum'], [vocals, 'jab']] as const) {
      const r = rhythm(signal(subdivisions(8), spectrum));
      for (const [i, d] of levels.entries()) {
        const { motifs } = motifSlots(r, d, period, offset, [], 30);
        expect(motifs.map((m) => m.kind)).toEqual([kind]);
        expect(motifs[0].hits).toHaveLength([5, 8, 8][i]);
      }
    }
    const quick = readRhythm(signal(subdivisions(8).map((b) => b * 0.94), drum), 120 / 0.94, offset, 4);
    expect(motifSlots(quick, 'hard', period * 0.94, offset, [], 30).motifs[0].hits).toHaveLength(8);
  });

  it('limits the same-hand exception to the roll and converts a drum roll under jab focus', () => {
    const a = signal(subdivisions(6), drum);
    const c = regenerateRange(blankChart(), a, { start: 9, end: 10 }, ['jab']);
    expect(c.motifs?.map((m) => m.kind)).toEqual(['jab']);
    const punches = c.notes.filter((n) => n.k === 'punch');
    expect(punches.map((n) => n.hand)).toEqual(['L', 'R', 'L', 'R', 'L', 'R']);
    expect(punches.every((n) => n.dir === 'F' && n.row === 'mid' && n.col === 0)).toBe(true);
    expect(punches[2].t - punches[0].t).toBeCloseTo(0.25);
    checkGeneratedRules(c);
    checkGeneratedRules({ ...c, motifs: [] });
    const t = punches.at(-1)!.t + 0.07;
    expect(() => checkGeneratedRules({ ...c, notes: [...c.notes,
      { ...punches.at(-2)!, t, b: (t - offset) / period }] })).toThrow(/minimum spacing|same-hand recovery/);
  });

  it('copies the whole edited roll, including its lead hand and recovery exception', () => {
    const beats = subdivisions(6);
    const grid = rhythm(signal([...beats, ...beats.map((b) => b + 16)], drum));
    const source = Math.floor(beats[0] / grid.beatsPerUnit);
    grid.bars[Math.floor((beats[0] + 16) / grid.beatsPerUnit)].first = source;
    const chart = { ...blankChart(), editGrid: grid };
    const result = regenerateRange(chart, chart, { start: 9, end: 10 }, ['jab'], { applyToRepeats: true });
    expect(result.motifs?.map((m) => m.hits.length)).toEqual([6, 6]);
    const shape = (start: number) => result.notes.filter((n) => n.t >= start && n.t < start + 1)
      .map(({ t, b, ...note }) => note);
    expect(shape(17)).toEqual(shape(9));
    checkGeneratedRules(result);
  });

  it('keeps a repeated copy inside the lead-in empty when editing a later roll', () => {
    const beats = subdivisions(6);
    const grid = rhythm(signal([...beats, ...beats.map((b) => b - 16)], drum));
    const source = Math.floor(beats[0] / grid.beatsPerUnit);
    grid.bars[source].first = Math.floor((beats[0] - 16) / grid.beatsPerUnit);
    const chart = { ...blankChart(), editGrid: grid };
    const result = regenerateRange(chart, chart, { start: 9, end: 10 }, ['jab'], { applyToRepeats: true });
    expect(result.notes.map((n) => n.t)).toEqual(result.motifs?.[0].hits);
    expect(result.notes).toHaveLength(6);
    checkGeneratedRules(result);
  });

  it('keeps selected accents at their measured times and preserves the focused cadence edit', () => {
    const a = signal([2, 3, 4, 16, 17, 18, 30, 31, 32, 40, 41, 42], drum);
    const range = { start: 7, end: 12 };
    const generated = generate(a, { ...settings, tuning: { normal: { midRest: 0, shortRest: 0 } } }, 'normal');
    const edited = regenerateRange(blankChart(), a, range, ['squat']);
    const times = [8.1, 8.6, 9.1];
    const auto = generated.notes.filter((n) => n.k === 'punch' && n.t >= 8 && n.t < 9.2);
    expect(auto.length).toBeGreaterThan(0);
    expect(auto.every((n) => times.includes(n.t))).toBe(true);
    const cadence = edited.motifs?.find((m) => m.kind === 'accents' && m.start < 10);
    expect(cadence?.hits).toEqual(times);
    const notes = edited.notes.filter((n) => n.t >= 8.1 && n.t <= cadence!.body!);
    expect(notes.map((n) => n.k === 'punch' ? n.dir === 'F' ? 'straight' : 'hook' : n.k))
      .toEqual(['straight', 'hook', 'straight', 'squat']);
    for (const c of [generated, edited]) checkGeneratedRules(c);
  });

  it('includes front and hook shapes in ordinary easy and normal punches', () => {
    const beats = Array.from({ length: 59 }, (_, i) => i + 1);
    const a = signal(beats, drum);
    for (const d of ['easy', 'normal'] as const) {
      const c = generate(a, { ...settings, bodyFrequency: 0 }, d);
      const rolls = rollHits(c.motifs ?? []);
      expect(c.notes.some((n) => n.k === 'punch' && !rolls.has(n.t))).toBe(true);
      const punches = c.notes.filter((n) => n.k === 'punch');
      expect(punches.some((n) => n.dir === 'F')).toBe(true);
      expect(punches.some((n) => n.dir === 'L' || n.dir === 'R')).toBe(true);
      checkGeneratedRules(c);
    }
  });
});
