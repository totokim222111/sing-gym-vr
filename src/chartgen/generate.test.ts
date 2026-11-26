import { describe, it, expect } from 'vitest';
import { fixtureCharts } from './testCharts';
import { analyze, sampleRate, type Analysis } from './analysis';
import { generate, generateDetailed, levels, presets } from './generate';
import { resolveTuning,seededRandom,type Settings } from './settings';
import { checkDetailed, checkGeneratedRules as check, checkTargets } from '../../tools/songs/checkRules';
import { chartStats } from '../records/chartStats';
import { readChart } from '../game/chart';
import { bodyEnd,isSquatPunch } from '../game/bodyJudge';
import { planSquatPunches } from './body';
import type { SquatNote } from '../game/types';

it.each(levels)('places the intended seeded squat-punch rate, count and timings on %s',d=>{
  const bodies:SquatNote[]=Array.from({length:900},(_,i)=>({k:'squat',t:6+i*6,b:12+i*12,len:i%3===0?1.9:2}));
  const settings={bpm:120,offset:0};
  const events=bodies.flatMap(body=>[body.t+.625,body.t+.98,body.t+1.31,body.t+1.55]);
  const tuning=presets[d].squatPunches;
  const make=(stems:boolean)=>planSquatPunches(bodies,[],settings,tuning,seededRandom('rate',d,71),stems?events:[]);
  for(const stems of [false,true]){
    const hits=make(stems);
    expect(hits).toEqual(make(stems));
    let count=0,measured=0;
    const lengths=new Set<number>();
    for(const body of bodies){
      const inside=hits.filter(hit=>hit.t>=body.t&&hit.t<=bodyEnd(body));
      if(!inside.length)continue;
      count++;
      lengths.add(inside.length);
      expect(body.len).toBeGreaterThanOrEqual(2);
      expect(inside.length).toBeGreaterThanOrEqual(tuning.count[0]);
      expect(inside.length).toBeLessThanOrEqual(tuning.count[1]);
      expect(inside.every((hit,i)=>isSquatPunch(body,hit)&&(!i||hit.hand!==inside[i-1].hand))).toBe(true);
      for(const hit of inside){
        if(Number.isInteger(hit.b*4))continue;
        expect(stems&&events.includes(hit.t)).toBe(true);
        measured++;
      }
    }
    {
      expect(Math.abs(count/600-tuning.chance)).toBeLessThan(.055);
      for(let length=tuning.count[0];length<=tuning.count[1];length++)expect(lengths.has(length)).toBe(true);
      if(stems)expect(measured).toBeGreaterThan(0);
    }
  }
});

function clicks(bpm: number, duration: number) {
  const pcm = new Float32Array(Math.ceil(duration * sampleRate));
  for (let t = 0.17; t < duration - 0.06; t += 60 / bpm) {
    const start = Math.round(t * sampleRate);
    for (let i = 0; i < 900; i++) pcm[start + i] = Math.cos(i * 0.06) * Math.exp(-i / 160);
  }
  return pcm;
}
describe('PCM and playable density', () => {
  let commonAnalysis: Analysis | undefined;
  it('tracks a click without metadata and produces repeatable analysis', () => {
    const pcm = clicks(123, 16),
      a = analyze(pcm);
    expect(a.bpm).toBeCloseTo(123, 0);
    expect(analyze(pcm)).toEqual(a);
    expect(() => analyze(new Float32Array(sampleRate * 3))).toThrow();
  }, 30_000);
  for (const bpm of [64, 123, 182, 240])
    it('obeys recovery at ' + bpm + ' BPM', () => {
      const a = bpm === 64 ? analyze(clicks(123, 64)) : (commonAnalysis ??= analyze(clicks(123, 55)));
      const settings = { id: 'timing', title: 'timing', audio: 'audio.wav', bpm, offset: -0.13 };
      const densities = levels.map((d) => {
        const chart = generate(a, settings, d);
        check(chart);
        expect(readChart(chart)).toBe(chart);
        expect(generate(a, settings, d)).toEqual(chart);
        expect(chart.bpm).toBe(bpm);
        return chart.difficulty.avgHPM;
      });
      expect(densities[1]).toBeGreaterThan(densities[0]);
      expect(densities[2]).toBeGreaterThan(densities[1]);
    }, 45_000);
  it('uses the seed for the arrangement and preserves the selected targets and repeats', () => {
    const a = analyze(clicks(123, 85));
    const s: Settings = { id: 'seed', title: 'seed', audio: 'audio.wav', bpm: 123, offset: 0.17, seed: 123,
      preset: 'endurance', hpm: { easy: 100 }, tuning: { easy: { mpm: 8, comboLength: [2, 5], repeats: 4 } } };
    const g = generateDetailed(a, s, 'easy');
    expect(generateDetailed(a, s, 'easy')).toEqual(g);
    expect(generate(a, { ...s, seed: 124 }, 'easy').notes).not.toEqual(g.chart.notes);
    expect(g.midRest).toBeDefined();
    expect((g.midRest!.end - g.midRest!.start) * s.bpm / 60).toBeCloseTo(8);
    checkDetailed(g, resolveTuning(s, 'easy'));
    checkTargets(g.chart, g.targets);
  }, 45_000);
  it('places the middle rest in the quieter phrase and smooths uncertain dynamics', () => {
    const a = analyze(clicks(120, 100));
    const flat = { ...a, energy: a.energy.map(() => 0.7) };
    const soft = { ...flat, energy: flat.energy.map((value, i) => i * a.hopSeconds >= 49 && i * a.hopSeconds <= 57 ? 0.02 : value) };
    const s = { id: 'quiet', title: 'quiet', audio: 'audio.wav', bpm: 120, offset: 0 };
    const g = generateDetailed(soft, s, 'normal');
    expect(g.midRest!.start).toBeGreaterThanOrEqual(49);
    expect(g.midRest!.end).toBeLessThanOrEqual(57);
    const flatRead = generateDetailed(flat, s, 'normal');
    expect(flatRead.chart.sections.filter((part) => part.type === 'high')).toHaveLength(0);
    const rate = flatRead.curve.reduce((sum, p) => sum + p.rate * (p.end - p.start), 0) / a.duration;
    expect(rate).toBeCloseTo(chartStats(flatRead.chart).avgHPM, 6);
  }, 45_000);
  for (const { id, charts } of fixtureCharts()) {
    for (const d of levels) it(`generates a legal ${d} chart for ${id}`, () => {
      const chart = charts[d];
      check(chart);
      expect(chart.notes.length * 60 / chart.duration).toBeGreaterThan(75);
      expect(chart.notes.some((note: { k: string }) => note.k !== 'punch')).toBe(true);
      expect(readChart(chart)).toBe(chart);
    });
  }
});
