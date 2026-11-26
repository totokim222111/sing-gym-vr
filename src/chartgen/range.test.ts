import { describe, it, expect } from 'vitest';
import { regenerateRange, focusNames, type Focus } from './range';
import type { GeneratedChart } from './generate';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import { levels } from './settings';
import { endOf } from './body';
import { readChart } from '../game/chart';
import { isSquatPunch } from '../game/bodyJudge';

describe('구간 재생성', () => {
  for (const d of levels)
    for (const focus of Object.keys(focusNames) as Focus[]) {
      it(d + ' · ' + focus + ' 집중도, 결정성, 경계와 원본 보존', () => {
        const neighbor = focus === 'jab' ? 'L' : 'R';
        const chart: GeneratedChart = {
          format: 2,
          songId: 'range',
          title: 'Range',
          audio: 'audio.wav',
          duration: 40,
          bpm: 120,
          offset: 0,
          difficulty: { id: d, avgHPM: 0, peakHPM: 0, focus: 'full' },
          sections: [],
          cues: [],
          notes: [
            { k: 'punch', b: 16, t: 8, hand: neighbor, dir: 'F', row: 'mid', col: 0 },
            { k: 'squat', b: 18, t: 9, len: 2 },
            { k: 'punch', b: 30, t: 15, hand: 'L', dir: 'F', row: 'mid', col: 0 },
            { k: 'punch', b: 64, t: 32, hand: neighbor, dir: 'F', row: 'high', col: 0 },
          ],
        };
        const original = structuredClone(chart),
          range = { start: 10, end: 32 };
        const build = (seed: number) =>
          regenerateRange(chart, chart, range, [focus], { southpaw: true }, seed);
        const result = build(42),
          inside = result.notes.filter((n) => n.t >= range.start && n.t < range.end);
        const count = inside.filter((n) =>
          n.k !== 'punch'
            ? n.k === focus
            : focus === 'jab'
              ? n.hand === 'R' && n.dir === 'F'
              : focus === 'straight'
                ? n.hand === 'L' && n.dir === 'F'
                : focus === 'hook'
                  ? ['R', 'L'].includes(n.dir)
                  : focus === 'upper' && n.dir === 'U',
        ).length;
        expect(count / inside.length).toBeGreaterThanOrEqual(0.7);
        if (['jab', 'straight', 'hook', 'upper'].includes(focus))
          expect(inside.every((n) => n.k === 'punch')).toBe(true);
        expect(inside.every((n) => n.k === 'punch' || endOf(n) <= 32)).toBe(true);
        expect(result.notes.filter((n) => n.t < range.start || n.t >= range.end)).toEqual(
          chart.notes.filter((n) => n.t < range.start || n.t >= range.end),
        );
        checkGeneratedRules(result);
        expect(result).toEqual(build(42));
        expect(chart).toEqual(original);
        expect(
          [43, 44, 45].some(
            (seed) => JSON.stringify(build(seed).notes) !== JSON.stringify(result.notes),
          ),
        ).toBe(true);
      });
    }
});

it('regenerates low punches inside a selected hold and preserves its exterior',()=>{
  const squat={k:'squat',t:8,b:16,len:2} as const;
  const chart:GeneratedChart={format:2,songId:'range',title:'Range',audio:'a.ogg',duration:12,bpm:120,offset:0,
    difficulty:{id:'hard',avgHPM:0,peakHPM:0,focus:'full'},sections:[],cues:[],notes:[squat]};
  const result=regenerateRange(chart,chart,{start:8.1,end:9.9},['hook'],{},9);
  expect(result.notes[0]).toBe(squat);
  expect(result.notes.length).toBeGreaterThan(1);
  expect(result.notes.slice(1).every(note=>note.k==='punch'&&isSquatPunch(squat,note))).toBe(true);
  expect(readChart(result)).toBe(result);
  checkGeneratedRules(result);
});
