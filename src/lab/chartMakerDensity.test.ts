import { expect, it } from 'vitest';
import type { GeneratedChart } from '../chartgen/generate';
import type { Difficulty } from '../songs/library';
import type { Note } from '../game/types';
import { chartDensitySummary } from './chartMakerDensity';

const hits = (...times: number[]): Note[] => times.map((t) => ({
  t, b: 2 * t, k: 'punch', hand: 'L', dir: 'F', row: 'mid', col: 0,
}));

function chart(id: Difficulty, notes: Note[]): GeneratedChart {
  return { format: 2, songId: 'fixture', title: 'Fixture', audio: 'fixture.mp3', duration: 9, bpm: 120, offset: 0,
    sections: [], cues: [], notes, difficulty: { id, avgHPM: 0, peakHPM: 0, focus: 'full' } };
}

it('reads the selected charts, counts guard hits, and divides only hard work hits by work time', () => {
  const rules = { easy: chart('easy', hits(4, 5, 6, 9)), normal: chart('normal', [
    { k: 'guard', t: 5, b: 10, count: 4, interval: .5 }, ...hits(8),
  ]), hard: { ...chart('hard', hits(5, 5.25, 5.5, 5.75, 6, 7, 7.5, 8, 8.5)),
    editWork: [{ start: 5, end: 6 }, { start: 8, end: 9 }] } };
  const applied = { ...rules, hard: chart('hard', hits(5, 5.5, 6, 7, 7.5, 8)) };
  expect(chartDensitySummary(rules)).toBe('밀도 · 쉬움 초당 0.5타 · 보통 1.3타 · 어려움 2.3타 (작업 구간 3.0타)');
  expect(chartDensitySummary(applied, rules.hard.editWork))
    .toBe('밀도 · 쉬움 초당 0.5타 · 보통 1.3타 · 어려움 1.5타 (작업 구간 1.5타)');
});
