import { beatGrid, type Analysis } from './analysis';
import { generateDetailed, levels, type GeneratedChart } from './generate';
import { ruleDefaults } from './settings';
import type { Difficulty } from '../songs/library';

// These patterns are generated from mathematical pulses. No recordings or song data are needed.
export function fixtureCharts() {
  return [116, 130, 144].map((bpm, variant) => {
    const id = `synthetic-${variant + 1}`, duration = 140, offset = .18;
    const hopSeconds = .01, period = 60 / bpm;
    const blank = () => Array<number>(Math.ceil(duration / hopSeconds) + 1).fill(0);
    const low = blank(), mid = blank(), high = blank();
    for (let beat = 0; offset + (beat + 1) * period < duration; beat++) {
      const phases = beat % (16 + 4 * variant) < 12 ? [0, 1 / 3, 2 / 3] : [0];
      for (const phase of phases) {
        const sample = Math.round((offset + (beat + phase) * period - .014) / hopSeconds);
        const band = phase === 0 ? low : phase === .5 ? mid : high;
        band[sample] = phase === 0 ? 3.5 : 2.4;
      }
    }
    const analysis: Analysis = {
      duration, offset, bpm, hopSeconds, rawTrackerBPM: bpm, source: 'mix',
      onsetBands: { low, mid, high }, beats: beatGrid(duration, bpm, offset),
      trackedBeats: [], sections: [], waveform: [],
      energy: blank().map((_, frame) => .55 + .25 * Math.sin(frame / 900)),
    };
    const meta = { title: `Synthetic ${variant + 1}`, artist: '', bpm, offset, duration, audio: 'audio.mp3' };
    const settings = { ...ruleDefaults, ...meta, id, hpm: { ...ruleDefaults.hpm, normal: 125, hard: 190 },
      bodyFrequency: 1.23 };
    const charts = Object.fromEntries(levels.map((difficulty) => [difficulty,
      generateDetailed(analysis, settings, difficulty).chart,
    ])) as Record<Difficulty, GeneratedChart>;
    return { id, meta, charts };
  });
}
