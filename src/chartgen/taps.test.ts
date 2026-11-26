import { describe, expect, it } from 'vitest';
import { readChart } from '../game/chart';
import type { Chart, PunchNote } from '../game/types';
import type { Analysis } from './analysis';
import { notesFromTaps, shiftTaps, suggestTapOffset } from './taps';

const range = { start: 5, end: 16 };
const chart: Chart = {
  format: 2, songId: 'tap-test', title: 'Tap test', audio: 'audio.mp3', bpm: 120, offset: 0, duration: 20,
  difficulty: { id: 'hard', avgHPM: 0, peakHPM: 0, focus: '' }, notes: [],
};
function onsetTrain(times: number[]): Analysis {
  const low = Array<number>(2000).fill(0);
  for (const t of times) low[Math.round(t * 100)] = 8;
  return { duration: 20, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: 0.01,
    onsetBands: { low, mid: [], high: [] }, beats: [], trackedBeats: [], sections: [], waveform: [], energy: [] };
}
const punch = (t: number): PunchNote => ({ k: 'punch', t, b: t * 2, hand: 'L', dir: 'F', col: 0, row: 'mid' });
const input = { analysis: onsetTrain([]), chart, range, difficulty: 'hard', seed: 8 } as const;
const tapTimes = (...times: number[]) => times.map((t) => ({ t }));

describe('notesFromTaps', () => {
  it('keeps hard taps and thins normal/easy, preserving normal run endpoints', () => {
    const taps = Array.from({ length: 8 }, (_, i) => ({ t: 9 + i / 8 }));
    for (const [difficulty, count, gap] of [['hard', 8, 0.06], ['normal', 4, 0.25], ['easy', 2, 0.5]] as const) {
      const notes = notesFromTaps({ ...input, taps, difficulty, focus: ['hook'] }).notes;
      expect(notes).toHaveLength(count);
      expect(notes.slice(1).every((note, i) => note.t - notes[i].t >= gap)).toBe(true);
      expect(notes.every((note) => note.k === 'punch' && ['F', 'D'].includes(note.dir))).toBe(true);
      expect(notes.map((note) => note.k === 'punch' && note.hand)).toEqual(Array.from({ length: count }, (_, i) => i % 2 ? 'R' : 'L'));
      if (difficulty === 'normal') expect(notes.at(-1)?.t).toBe(taps.at(-1)?.t);
    }
    const normal = notesFromTaps({ ...input, difficulty: 'normal', taps: tapTimes(10, 10.07, 10.14, 10.21) });
    expect(normal.notes.map((note) => note.t)).toEqual([10, 10.21]);
  });

  it('merges duplicates, preserves explicit hands and restarts automatic hands with the lead', () => {
    const taps = [...tapTimes(8.5, 9, 9.5, 10.1, 10.62), { t: 8.54, hand: 'R' as const }, { t: 9.5, hand: 'R' as const }];
    const notes = notesFromTaps({ ...input, taps, leadHand: 'R' }).notes;
    expect(notes.map((note) => note.k === 'punch' && [note.t, note.hand])).toEqual([
      [8.5, 'R'], [9, 'L'], [9.5, 'R'], [10.1, 'R'], [10.62, 'R'],
    ]);
  });

  it('keeps notes outside the half-open range untouched and trims only the new side at seams', () => {
    const before = punch(8.9), after = punch(11), original = { ...chart, notes: [before, punch(10.1), after] };
    const result = notesFromTaps({ ...input, chart: original, range: { start: 9, end: 11 },
      taps: tapTimes(8, 8.96, 9.2, 10.5, 10.94, 11.1) });
    expect(result.notes.map((note) => note.t)).toEqual([8.9, 9.2, 10.5, 11]);
    expect(result.notes[0]).toBe(before);
    expect(result.notes.at(-1)).toBe(after);
    expect(original.notes).toHaveLength(3);
  });

  it('drops taps before the five-second chart lead-in and preserves the chart on an empty take', () => {
    const original = { ...chart, notes: [punch(5.8)] };
    const options = { ...input, chart: original, range: { start: 3, end: 10 } };
    expect(notesFromTaps({ ...options, taps: tapTimes(4.99) })).toBe(original);
    expect(notesFromTaps({ ...options, taps: tapTimes(4.99, 5, 5.3), offset: -0.01 }).notes.map((note) => note.t)).toEqual([5.29]);
  });

  it('takes low punches inside a retained squat and clears the entry and exit',()=>{
    const squat={k:'squat',t:8,b:16,len:2} as const;
    const taps=tapTimes(8.3,8.65,9.2,9.58,9.75,10.2);
    for(const start of [8,8.5]){
      const result=notesFromTaps<Chart>({...input,chart:{...chart,notes:[squat]},range:{start,end:11},taps,focus:['upper']});
      expect(result.notes[0]).toBe(squat);
      expect(result.notes.slice(1).map(note=>note.t)).toEqual([8.65,9.2,9.58]);
      expect(result.notes.slice(1).every(note=>note.k==='punch'&&note.row==='low'&&
        (note.dir==='F'||note.dir===(note.hand==='L'?'R':'L')))).toBe(true);
      expect(readChart(result)).toBe(result);
    }
  });

  it('snaps to the strongest onset in 60 ms and moves the snapped take by the global offset', () => {
    const analysis = onsetTrain([8.24, 8.32, 9.4]);
    analysis.onsetBands.low[824] = 2;
    const taps = tapTimes(8.28, 9.3);
    const result = notesFromTaps({ ...input, analysis, taps, snap: true, offset: 0.02 });
    expect(result.notes.map((note) => note.t)).toEqual([8.34, 9.32]);
    expect(taps).toEqual(tapTimes(8.28, 9.3));
  });

  it('rerolls move shapes deterministically without moving punch or body timestamps', () => {
    const options = { ...input, taps: tapTimes(5.5, 6.25, 8.1, 9.4, 11.8, 12.5, 12.625, 12.75, 12.875),
      focus: ['squat', 'weave', 'upper'] as const };
    const result = notesFromTaps(options);
    const next = notesFromTaps({ ...options, seed: 14 });
    expect(notesFromTaps(options)).toEqual(result);
    expect(next.notes).not.toEqual(result.notes);
    expect(next.notes.map((note) => note.t)).toEqual(result.notes.map((note) => note.t));
    expect(result.notes.some((note) => note.k === 'squat' || note.k === 'weave')).toBe(true);
    expect(notesFromTaps({ ...options, focus: [] }).notes.every((note) => note.k === 'punch')).toBe(true);
    expect(readChart(result)).toBe(result);
    expect(readChart(next)).toBe(next);
  });
});

it.each([-0.08, 0.08])('recovers a known onset offset of %f seconds', (offset) => {
  const peaks = [8.4, 9.11, 10.53, 12.08, 15.54];
  const taps = shiftTaps(tapTimes(...peaks), -offset);
  expect(suggestTapOffset(onsetTrain(peaks), taps, range)).toBeCloseTo(offset, 3);
  expect(suggestTapOffset(onsetTrain([]), taps, range)).toBe(0);
});
