import type { Chart, PlayChart, BodyKind, Note } from '../game/types';
import type { Difficulty } from './difficulty';

/** Format 2 as used by the game, with room for charts supplied by a future hard mode. */
export type MenuChart = Omit<Chart, 'difficulty'> & { difficulty: Omit<Chart['difficulty'], 'id'> & { id: Difficulty } };

export const bodyKinds = ['squat', 'weave', 'step', 'guard'] as const satisfies readonly BodyKind[];
export const bodyCounts = (): Record<BodyKind, number> => ({ squat: 0, weave: 0, step: 0, guard: 0 });

export function guardTime(note: Extract<Note, { k: 'guard' }>, index: number) {
  return note.t + index * note.interval;
}

export function chartStats(chart: PlayChart) {
  const body = bodyCounts();
  const hits: number[] = [];
  for (const note of chart.notes) {
    if (note.k === 'punch' || note.k === 'slash') hits.push(note.t);
    else {
      body[note.k]++;
      if (note.k === 'guard') {
        for (let i = 0; i < note.count; i++) hits.push(guardTime(note, i));
      }
    }
  }
  hits.sort((a, b) => a - b);
  let peak = 0;
  for (let left = 0, right = 0; left < hits.length; left++) {
    while (right < hits.length && hits[right] < hits[left] + 10 - 1e-7) right++;
    peak = Math.max(peak, right - left);
  }
  return { duration: chart.duration, avgHPM: chart.duration > 0 ? hits.length * 60 / chart.duration : 0, peakHPM: peak * 6, body };
}
