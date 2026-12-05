import { bodyUnits } from '../game/bodyJudge';
import { guardTime } from './chartStats';
import type { PlayChart as MenuChart } from '../game/types';

/** Same 10 s load/MET model as RunStats, with chart contacts and fixed effort 1. */
export function estimateKcal(chart: MenuChart, weight = 0): number {
  const contacts: { time: number; units: number }[] = [];
  for (const note of chart.notes) {
    if (note.k === 'punch' || note.k === 'slash') {
      // RunStats counts each actual swing as one unit in format 2.
      contacts.push({ time: note.t, units: 1 });
    } else if (note.k === 'guard') {
      for (let i = 0; i < note.count; i++) contacts.push({ time: guardTime(note, i), units: bodyUnits(note.k) });
    } else {
      const len = note.k === 'squat' ? note.len : 0;
      const time = note.t + (note.k === 'weave' ? .25 : len);
      contacts.push({ time, units: bodyUnits(note.k, len) });
    }
  }
  contacts.sort((a, b) => a.time - b.time);
  const kg = Number.isFinite(weight) && weight > 0 ? weight : 65;
  let kcal = 0;
  let load = 0;
  let first = 0;
  let end = 0;
  for (let t = 0; t < chart.duration; t += .1) {
    while (end < contacts.length && contacts[end].time <= t) load += contacts[end++].units;
    while (first < end && contacts[first].time <= t - 10) load -= contacts[first++].units;
    const met = Math.min(11, 2.5 + 2.05 * Math.max(0, load) / 10);
    kcal += met * 3.5 * kg / 200 * (Math.min(.1, chart.duration - t) / 60);
  }
  return kcal;
}
