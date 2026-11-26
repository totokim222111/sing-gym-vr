import { describe, expect, it } from 'vitest';
import { fixtureCharts } from '../chartgen/testCharts';
import { levels } from '../chartgen/settings';
import { readChart } from '../game/chart';
import { bodyUnits } from '../game/bodyJudge';
import { RunStats } from '../game/results';
import type { Chart, Profile } from '../game/types';
import { chartStats, guardTime, type MenuChart } from './chartStats';
import { estimateKcal } from './estimate';
import { runFromResult } from './run';

const charts = fixtureCharts().flatMap(({id,charts}) => levels.map(d => [`${id}/${d}`, charts[d]] as const));
const profile: Profile = { height: 171, reach: .68, offsetMs: 0, maxSpeed: 4.5, weight: 78 };

function perfect(chart: Chart) {
  const stats = new RunStats();
  for (const note of chart.notes) {
    if (note.k === 'punch') {
      stats.swing(note.t, profile.maxSpeed);
      stats.counts.PERFECT++;
    } else if (note.k === 'guard') {
      for (let i = 0; i < note.count; i++) {
        stats.body('guard', guardTime(note, i), bodyUnits('guard'), 100);
        stats.counts.PERFECT++;
      }
    } else {
      const len = note.k === 'squat' ? note.len : 0;
      stats.body(note.k, note.t + (note.k === 'weave' ? .25 : len), bodyUnits(note.k, len), 100, len);
      stats.counts.PERFECT++;
    }
  }
  stats.raw = stats.counts.PERFECT * 100;
  stats.score = stats.raw;
  return stats.result(chart, profile, chart.duration);
}

describe('synthetic format 2 charts', () => {
  expect(charts.length).toBeGreaterThanOrEqual(8);
  for (const [file, data] of charts) {
    it(file, () => {
      const fixture = data as MenuChart;
      const stats = chartStats(fixture);
      expect(stats.peakHPM).toBe(fixture.difficulty.peakHPM);
      expect(stats.avgHPM).toBeCloseTo(fixture.difficulty.avgHPM, 2);
      expect(estimateKcal(fixture, profile.weight)).toBeGreaterThan(0);
      const chart = readChart(data);
      const result = perfect(chart);
      expect(result.rank).toBe('S');
      expect(result.counts.MISS).toBe(0);
      expect(Math.abs(estimateKcal(chart, profile.weight) / result.calories - 1)).toBeLessThan(.05);
      expect(estimateKcal(chart, 0)).toBe(estimateKcal(chart, 65));
      const record = runFromResult(result);
      expect(record.id).toBe(runFromResult({ ...result }).id);
      expect(record.accuracy).toBe(100);
      expect(record.counts.PERFECT).toBe(result.counts.PERFECT);
      expect(record.body.guard.rate).toBe(result.bodyAttempts.guard ? 1 : null);
    });
  }
});

it('counts guard clusters once as moves and each guard beat as a hit within a half-open 10s window', () => {
  const base = readChart(charts[0][1]);
  const chart: Chart = {
    ...base, duration: 20, notes: [
      { t: 0, b: 0, k: 'punch', hand: 'L', row: 'mid', col: 0, dir: 'F' },
      { t: 8, b: 4, k: 'guard', count: 3, interval: 1 },
      { t: 14, b: 7, k: 'squat', len: 2 },
    ],
  };
  expect(chartStats(chart)).toEqual({ duration: 20, avgHPM: 12, peakHPM: 18, body: { guard: 1, squat: 1, step: 0, weave: 0 } });
});
