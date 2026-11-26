import { beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, restoreAnalysis, sampleRate, type Analysis } from './analysis';
import { generate, generateDetailed, levels } from './generate';
import { checkDetailed } from '../../tools/songs/checkRules';
import { resolveTuning } from './settings';
import { regenerateRange } from './range';
import { rollHandGap } from './motifs';
import { readStemPhrases } from './stemPhrases';
import type { StemFeatures } from './stemAnalysis';
import { STEM_ORDER, type StemName, type StemPcm } from './stemTypes';
import { LEAD_IN_SECONDS, readChart } from '../game/chart';
import { squatPunchIndices } from '../game/punchLayout';
import { punchStretches } from './breathers';

const settings = { id: 'synthetic', title: 'synthetic', audio: 'test.wav', bpm: 120, offset: 0 };
const length = 30;
const stems = Object.fromEntries(STEM_ORDER.map((k) => [k, new Float32Array(length * sampleRate)])) as Record<
  StemName,
  Float32Array
>;
const input: StemPcm = { ...stems, sampleRate };
function tone(stem: StemName, t: number, hz: number, seconds: number, gain = 0.5) {
  const start = Math.round(t * sampleRate),
    count = Math.round(seconds * sampleRate);
  for (let i = 0; i < count; i++) {
    const envelope = Math.min(1, i / 80, (count - i) / 160);
    stems[stem][start + i] += gain * envelope * Math.sin((2 * Math.PI * hz * i) / sampleRate);
  }
}
let analysis: Analysis, mix: Float32Array;
beforeAll(() => {
  // Four identical off-grid accent bars, followed by a cadence, six syllables,
  // a sustained vowel over kick pulses, and an isolated six-stroke snare roll.
  for (const t of [0.16, 1.16, 6.16, 6.66, 7.16, 8.16, 8.66, 9.16, 10.16, 10.66, 11.16, 12.16, 12.66, 13.16])
    tone('other', t, 760, 0.1);
  for (let i = 0; i < 6; i++) tone('vocals', 18.12 + i * 0.125, 440, i === 5 ? 1.4 : 0.065);
  for (const t of [19.05, 19.55, 20.05]) tone('drums', t, 78, 0.07, 0.16);
  for (let i = 0; i < 6; i++) tone('drums', 24.12 + i * 0.125, 800, 0.045);
  tone('drums', 26.2, 75, 0.09);
  tone('drums', 26.8, 6800, 0.04);
  tone('bass', 28.1, 98, 0.16);
  tone('bass', 28.6, 123, 0.16);
  mix = new Float32Array(length * sampleRate);
  for (const k of STEM_ORDER) for (let i = 0; i < mix.length; i++) mix[i] += stems[k][i];
  analysis = analyze(mix, undefined, input);
});

describe('separated instrument charts', () => {
  it('breaks continuous measured punching in quiet bars at a weak whole-beat spot', () => {
    const times = Array.from({ length: 36 }, (_, i) => 5.1 + i * .39);
    const stems: StemFeatures = {
      events: { drums: [], bass: [], vocals: [], other: times.map((t) => ({ t, strength: t >= 11 && t < 12.5 ? .35 : .9, voice: 'mid' })) },
      holds: [], bars: [], levels: { drums: [], bass: [], vocals: [], other: Array(length * 10).fill(.002) },
    };
    const result = generateDetailed({ ...analysis, stems }, settings, 'hard');
    const { start, end } = result.intervals!.breathers[0];
    expect(start).toBe(11);
    expect((end - start) * 2).toBe(Math.round((end - start) * 2));
    const punches = result.chart.notes.filter((n) => n.k === 'punch');
    expect(punches.every((n) => n.t < start || n.t >= end)).toBe(true);
    expect(punchStretches(punches).every((s) => s.end - s.start <= 7)).toBe(true);
    checkDetailed(result, resolveTuning({}, 'hard'));
  });
  it('fills only active work and leaves short, punch-free body breathers', () => {
    const times = [5.24, 6.71, 8.17, 13.21, 22.16, 26.26, 28.63];
    const stems: StemFeatures = {
      events: { drums: [], bass: [], vocals: [], other: times.map((t) => ({ t, strength: .9, voice: 'mid' })) },
      holds: [], bars: [], levels: { drums: [], bass: [], vocals: [],
        other: Array.from({ length: length * 10 }, (_, i) => i >= 80 && i < 260 ? .2 : .002) },
    };
    const detailed = generateDetailed({ ...analysis, stems }, settings, 'hard');
    const punches = detailed.chart.notes.filter((n) => n.k === 'punch');
    expect(detailed.intervals!.work.length).toBeGreaterThan(1);
    expect(punches.filter((n) => n.t < 8).map((n) => n.t)).toEqual(times.slice(0, 2));
    expect(punches.filter((n) => n.t >= 26).map((n) => n.t)).toEqual(times.slice(-2));
    expect(punches.some((n) => !detailed.measuredTimes!.has(n.t))).toBe(true);
    checkDetailed(detailed, resolveTuning({}, 'hard'));
  });
  it('can put measured low punches inside a stem hold that calls for a squat',()=>{
    const times=[5.2,6.1,7.2,8.64,8.93,9.14,9.36,9.54,9.62,9.93,12.7,13.4,14.1];
    const stems:StemFeatures={events:{drums:[],bass:[],vocals:[],other:times.map(t=>({t,strength:.8,voice:'mid'}))},
      holds:[{stem:'other',start:8.1,end:12.4}],
      levels:{drums:[],bass:[],vocals:[],other:Array.from({length:length*10},(_,i)=>i>=80&&i<125?.01:.3)},bars:[]};
    for(const d of levels){
      const charts=Array.from({length:20},(_,seed)=>generate({...analysis,stems},{
        ...settings,seed,tuning:{[d]:{squatBeats:[4,4]}},
      },d));
      const hits=charts.flatMap(c=>{
        expect(readChart(c)).toBe(c);
        expect(c.notes.some(n=>n.k==='squat'&&n.t>=8&&n.t<=8.5&&n.len>=2)).toBe(true);
        return [...squatPunchIndices(c.notes).keys()].map(i=>c.notes[i]);
      });
      expect(hits.some(hit=>times.includes(hit.t))).toBe(true);
    }
  });
  it('extracts four aligned sources, per-bar RMS, drum classes and a pitched hold from PCM', () => {
    const f = analysis.stems!;
    expect(analysis.source).toBe('stems');
    expect(new Set(f.events.drums.map((e) => e.voice))).toEqual(new Set(['kick', 'snare', 'hat']));
    expect(f.events.bass).toHaveLength(2);
    expect(f.events.vocals).toHaveLength(6);
    expect(f.events.other.filter((e) => e.t > 6 && e.t < 14)).toHaveLength(12);
    expect(f.bars.some((b) => b.activity.other > b.activity.vocals)).toBe(true);
    expect(f.holds.some((h) => h.stem === 'vocals' && h.start < 18.8 && h.end > 20)).toBe(true);
    expect(JSON.stringify(analysis).length).toBeLessThan(1_500_000);
  });
  for (const [i, d] of levels.entries())
    it(d + ' preserves measured endpoints, shapes and silence', () => {
      const c = generate(analysis, settings, d),
        expected = [4, 6, 6][i];
      expect(readChart(c)).toEqual(c);
      expect(c.notes[0].t).toBeGreaterThanOrEqual(LEAD_IN_SECONDS);
      expect(c.notes[0].t).toBeLessThan(8);
      const plan = readStemPhrases(analysis.stems!, length, 120, 0);
      for (const stem of ['vocals', 'drums'] as const) {
        const r = plan.runs.find((r) => r.stem === stem)!;
        expect(r.events).toHaveLength(6);
        const notes = c.notes.filter((n) => n.k === 'punch' && n.t >= r.events[0].t && n.t <= r.events[5].t);
        expect(notes).toHaveLength(expected);
        expect(notes.map((n) => n.t)).toEqual(expect.arrayContaining([r.events[0].t, r.events[5].t]));
        expect(
          notes.every(
            (n, i) =>
              n.k === 'punch' &&
              (n.dir === 'F' || (stem === 'drums' && d !== 'hard' && n.dir === 'D')) &&
              (!i || n.hand !== (notes[i - 1] as typeof n).hand),
          ),
        ).toBe(true);
      }
      if (d === 'hard') {
        expect(generate(restoreAnalysis(JSON.parse(JSON.stringify(analysis))), settings, d)).toEqual(c);
        return;
      }
      // The vowel sustains while the kick continues. Any standing hits follow the kick.
      const backing = c.notes.filter(n => n.k==='punch' && n.t>18.82 && n.t<20.1);
      expect(backing.every(n=>analysis.stems!.events.drums.some(e=>Math.abs(n.t-e.t)<.035))).toBe(true);
      const accents = analysis.stems!.events.other.filter((e) => e.t >= 8 && e.t < 14);
      const opening = c.notes.filter((n) => n.k === 'punch' && n.t >= 8 && n.t < 14);
      expect(opening).toHaveLength(accents.length);
      for (const [i, n] of opening.entries()) {
        expect(n.t).toBeGreaterThanOrEqual(accents[i].attack![0] - 1e-6);
        expect(n.t).toBeLessThanOrEqual(accents[i].attack![1] + 1e-6);
      }
      expect(c.notes.some((n) => n.k === 'squat' && n.t > 13.16 && n.t + n.len < 18.12)).toBe(true);
      const shape = (start: number) =>
        c.notes
          .filter((n) => n.t >= start && n.t < start + 2)
          .map(({ t, b, ...note }) => ({ ...note, relativeTime: Number((t - start).toFixed(6)) }));
      expect(shape(12)).toEqual(shape(8));
      expect(shape(10)).toEqual(shape(8));
      expect(generate(restoreAnalysis(JSON.parse(JSON.stringify(analysis))), settings, d)).toEqual(c);
    });
  it('regenerates a restored off-grid range on the isolated attacks', () => {
    const restored = restoreAnalysis(JSON.parse(JSON.stringify(analysis)));
    const c = generate(analysis, settings, 'hard');
    const edited = regenerateRange(c, restored, { start: 6, end: 8 }, ['hook'], { applyToRepeats: true });
    const punches = edited.notes.filter((n) => n.k === 'punch' && n.t >= 6 && n.t < 10);
    expect(punches.length).toBeGreaterThan(1);
    const attacks = restored.stems!.events.other.map((e) => e.t);
    expect(punches.every((n) => attacks.includes(n.t))).toBe(true);
  });
  it('ignores untouched weave streaks beyond the neighbours of a stem range edit', () => {
    const base = generate(analysis, settings, 'hard');
    const before = [8, 9, 10, 11, 12];
    const after = [16, 17, 18, 19, 20];
    const notes = [...before, ...after].map((t, i) => ({
      k: 'weave' as const, t, b: t * 2, dir: i % 2 ? 'RL' as const : 'LR' as const,
    }));
    const range = { start: 13, end: 15 };
    const edited = regenerateRange({ ...base, notes, motifs: [] }, analysis, range, ['hook']);
    const inside = edited.notes.filter((n) => n.t >= range.start && n.t < range.end);
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.every((n) => n.k === 'punch')).toBe(true);
    expect(edited.notes.filter((n) => n.t < range.start || n.t >= range.end)).toEqual(notes);
  });
  it('limits a new weave streak at the edge of the edited range', () => {
    const features: StemFeatures = {
      events: { vocals: [], drums: [], bass: [], other: [{ t: 10, strength: 1, voice: 'mid' }] },
      levels: { vocals: [], drums: [], bass: [], other: Array(length * 10).fill(1) },
      holds: [], bars: [],
    };
    const a = { ...analysis, stems: features };
    const base = generate(a, settings, 'hard');
    const notes = [
      { k: 'weave' as const, dir: 'LR' as const, t: 9, b: 18 },
      { k: 'weave' as const, dir: 'LR' as const, t: 11, b: 22 },
    ];
    const chart = { ...base, notes, motifs: [] };
    const range = { start: 9.9, end: 10.5 };
    expect(regenerateRange(chart, a, range, ['weave'], { settings: { tuning: { hard: { weaveMax: 3 } } } })
      .notes.map((n) => n.t)).toEqual([9, 10, 11]);
    expect(() => regenerateRange(chart, a, range,
      ['weave'], { settings: { tuning: { hard: { weaveMax: 2 } } } })).toThrow();
  });
  it('keeps landing attacks in capped lower levels and plays measured hard runs in full', () => {
    const times = [15, 12, 9].map((count, i) => Array.from({ length: count }, (_, j) => 8.125 + i * 5 + j * 0.125));
    const features: StemFeatures = {
      events: {
        vocals: times.flat().map((t) => ({ t, strength: 1, voice: 'mid' })),
        drums: [], bass: [], other: [],
      },
      levels: { vocals: Array(length * 10).fill(1), drums: [], bass: [], other: [] },
      holds: [], bars: [],
    };
    const a = { ...analysis, stems: features };
    const punches = (chart: ReturnType<typeof generate>, run: number[]) =>
      chart.notes.filter((n) => n.k === 'punch' && n.t >= run[0] && n.t <= run.at(-1)!).map((n) => n.t);
    const uncapped = generate(a, { ...settings, maxRun: 'all' }, 'hard');
    const fallback = generate(a, settings, 'hard');
    expect(fallback).toEqual(uncapped);
    for (const run of times) {
      expect(punches(uncapped, run)).toEqual(run);
      for (const cap of [6, 8, 12] as const) {
        const c = generate(a, { ...settings, maxRun: cap }, 'hard');
        expect(punches(c, run)).toEqual(run);
      }
      for (const d of ['easy', 'normal'] as const) {
        const hits = punches(generate(a, { ...settings, maxRun: 6 }, d), run);
        if (d === 'easy') expect(hits.length).toBeLessThanOrEqual(6);
        else expect(hits.length).toBeLessThan(run.length);
        expect(hits.at(-1)).toBe(run.at(-1));
      }
    }
    const afterEdit = regenerateRange(uncapped, a, { start: 8, end: 10.1 }, ['jab'],
      { settings: { maxRun: 6 } });
    expect(punches(afterEdit, times[0])).toEqual(punches(generate(a, { ...settings, maxRun: 6 }, 'hard'), times[0]));
  });
  // 0.216 s between same-hand hits used to be too tight (limit .22) and moved the hit to the
  // transient's crest. The in-run limit is now rollHandGap (.16), so the hit stays on its attack.
  it('keeps a slightly early attack on its measured time when the hands still have room', () => {
    const a = restoreAnalysis(JSON.parse(JSON.stringify(analysis)));
    const events = a.stems!.events.vocals;
    events[0].landmarks = [];
    events[0].attack = [events[0].t, events[0].t];
    const crest = events[2].t;
    events[2].t = events[0].t + 0.216;
    expect(0.216).toBeGreaterThanOrEqual(rollHandGap);
    events[2].landmarks = [crest];
    events[2].attack = [events[2].t, crest];
    const chart = generate(a, settings, 'hard');
    const roll = chart.motifs!.find((m) => m.kind === 'jab')!;
    expect(roll.hits).toHaveLength(6);
    expect(roll.eventTimes).toEqual(events.map((e) => e.t));
    expect(roll.hits[2]).toBe(events[2].t);
  });
  it('runs the worker load, restore and settings messages without reloading PCM', async () => {
    const postMessage = vi.fn();
    const worker = { postMessage, onmessage: undefined as undefined | ((e: { data: unknown }) => void) };
    vi.stubGlobal('self', worker);
    try {
      await import('./worker');
      worker.onmessage!({ data: { channels: [mix.slice()], stems: input, revision: 1 } });
      const saved = postMessage.mock.calls.at(-1)![0].analysis;
      expect(saved.stems).toEqual(analysis.stems);
      worker.onmessage!({ data: { restored: JSON.parse(JSON.stringify(saved)), revision: 2 } });
      worker.onmessage!({ data: { settings, revision: 3 } });
      const reply = postMessage.mock.calls.at(-1)![0];
      expect(reply.revision).toBe(3);
      expect(reply.charts.hard).toEqual(generate(analysis, settings, 'hard'));
      const legacy = { ...reply.charts.normal, duration: 4.75,
        notes: [{ k: 'punch', t: 4, b: 8, hand: 'L', dir: 'F', row: 'mid', col: 0 }] };
      worker.onmessage!({ data: { restored: { ...saved, duration: legacy.duration }, revision: 4 } });
      worker.onmessage!({ data: { settings, storedCharts: { normal: legacy }, revision: 5 } });
      expect(postMessage.mock.calls.at(-1)![0].charts.normal).toBe(legacy);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('gives the same mix chart for legacy, restored and fresh no-stems analyses', () => {
    const fresh = analyze(mix);
    const { source, ...legacy } = fresh;
    expect(source).toBe('mix');
    expect(restoreAnalysis(legacy).source).toBe('mix');
    // Legacy, restored and fresh analyses all use the current ladder.
    for (const d of levels) {
      const baseline = generate(legacy, settings, d);
      expect(generate(fresh, settings, d)).toEqual(baseline);
      expect(generate(restoreAnalysis(legacy), settings, d)).toEqual(baseline);
    }
  });
});
