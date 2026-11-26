import { at, round, type Analysis } from './analysis';
import { LEAD_IN_SECONDS } from '../game/chart';

export type Feel = 'straight' | 'ternary';
export interface GridPoint {
  b: number;
  t: number;
  gridBeat: number;
  peak: number;
  strength: number;
  melody: number;
  strong: boolean;
  audible: boolean;
  bands?: readonly [number, number, number];
}
export interface MusicBar {
  index: number;
  first: number;
  feel: Feel;
  points: GridPoint[];
}
export interface Attack {
  t: number;
  bands: readonly [number, number, number];
  strength: number;
  valley: number;
}
export interface Rhythm {
  duration: number;
  bars: MusicBar[];
  feel: Feel;
  beatsPerUnit: number;
  meter: number;
  peaksPerMinute: number;
  attacks?: Attack[];
}
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** Local maxima of the mean normalized spectral flux, with a 55 ms refractory period. */
export function strongPeaks(a: Analysis) {
  const { low, mid, high } = a.onsetBands;
  const env = low.map((x, i) => (x + mid[i] + high[i]) / 3);
  const peaks: number[] = [];
  for (let i = 1; i < env.length - 1; i++)
    if (env[i] >= 0.35 && env[i] > env[i - 1] && env[i] >= env[i + 1]) peaks.push(i);
  const radius = Math.max(1, Math.round(0.055 / a.hopSeconds));
  const occupied = new Uint8Array(env.length);
  return peaks
    .sort((i, j) => env[j] - env[i])
    .filter((i) => {
      if (occupied[i]) return false;
      occupied.fill(1, Math.max(0, i - radius + 1), i + radius);
      return true;
    })
    .sort((i, j) => i - j);
}

function distance(xs: number[], ys: number[]) {
  let diff = 0,
    norm = 0;
  for (let i = 0; i < xs.length; i++) {
    diff += (xs[i] - ys[i]) ** 2;
    norm += xs[i] ** 2 + ys[i] ** 2;
  }
  return Math.sqrt(diff / Math.max(1e-6, norm));
}

export function nudgeLimit(beat: number, period: number) {
  // Keep a gap between the straight and ternary cells even at the fastest supported tempo.
  const binary = Math.abs(beat * 2 - Math.round(beat * 2)) < 1e-6;
  return Math.min(0.039, (period * (binary ? 1.9 : 0.99)) / 24);
}

export function gridVariants(point: GridPoint, period: number) {
  const limit = nudgeLimit(point.gridBeat, period);
  const measured = (point.b - point.gridBeat) * period;
  return [...new Set([-limit, -limit / 2, 0, limit / 2, limit, measured].map((v) => round(v)))];
}

export function readRhythm(
  a: Analysis,
  bpm: number,
  offset: number,
  meter?: number,
  barsPerUnit = 2,
): Rhythm {
  const period = 60 / bpm,
    hop = a.hopSeconds;
  const bands = [a.onsetBands.low, a.onsetBands.mid, a.onsetBands.high];
  const peaks = strongPeaks(a);
  const sample = (xs: number[], t: number, radius: number) => {
    let best = at(xs, t / hop);
    for (
      let i = Math.max(0, Math.ceil((t - radius) / hop));
      i <= Math.min(xs.length - 1, (t + radius) / hop);
      i++
    )
      best = Math.max(best, xs[i]);
    return best;
  };
  // A distinct alternating bass accent with matching first/third and second/fourth beats
  // supports two-beat grouping. Ambiguous common time keeps four beats per bar.
  if (!meter) {
    const accents = [0, 0, 0, 0],
      counts = [0, 0, 0, 0];
    for (let b = 0; offset + b * period < a.duration; b++) {
      const t = offset + b * period;
      if (t < 0) continue;
      accents[b % 4] += sample(a.onsetBands.low, t - 2 * hop, 3 * hop);
      counts[b % 4]++;
    }
    const [a0, a1, a2, a3] = accents.map((x, i) => x / Math.max(1, counts[i]));
    const contrast = Math.abs((a0 + a2 - a1 - a3) / 2);
    meter =
      contrast > mean([a0, a1, a2, a3]) * 0.17 && contrast > Math.abs(a0 - a2) + Math.abs(a1 - a3) ? 2 : 4;
  }
  const beatsPerUnit = barsPerUnit * meter;
  const count = Math.max(0, Math.ceil((a.duration - offset) / period / beatsPerUnit));
  const bars: MusicBar[] = [];
  const fingerprints: { bands: number[][]; chroma: number[]; level: number }[] = [];
  const votes: number[][] = [];
  const all = [0, 0];
  // Only offbeats discriminate the two hypotheses. Allow the late offbeat alone to vote for swing.
  for (let b = 0; offset + b * period < a.duration; b++) {
    const pulse = (phase: number) =>
      mean(
        bands.map((xs) =>
          Math.min(
            2,
            sample(
              xs,
              offset + (b + phase) * period - Math.min(0.018, 1.5 * hop),
              Math.min(0.026, period / 18),
            ),
          ),
        ),
      );
    const straight = Math.max(pulse(0.5), (pulse(0.25) + pulse(0.75)) / 2);
    const ternary = Math.max(pulse(2 / 3), (pulse(1 / 3) + pulse(2 / 3)) / 2);
    const block = (votes[Math.floor(b / (16 * meter))] ??= [0, 0]);
    block[0] += straight;
    block[1] += ternary;
    all[0] += straight;
    all[1] += ternary;
  }
  const feel: Feel = all[1] > 1.18 * all[0] + 0.1 ? 'ternary' : 'straight';
  let peakIndex = 0;
  for (let i = 0; i < count; i++) {
    const b0 = i * beatsPerUnit,
      start = offset + b0 * period;
    const vote = votes[Math.floor((i * barsPerUnit) / 16)];
    const local =
      vote[1] > 1.3 * vote[0] + 0.2 ? 'ternary' : vote[0] > 1.25 * vote[1] + 0.2 ? 'straight' : feel;
    const points: GridPoint[] = [];
    const div = local === 'ternary' ? 3 : 4;
    for (let j = 0; j < div * beatsPerUnit; j++) {
      const gridBeat = b0 + j / div,
        t = round(offset + gridBeat * period);
      if (t < 0 || t >= a.duration) continue;
      while (
        peakIndex + 1 < peaks.length &&
        Math.abs(peaks[peakIndex + 1] * hop - t) < Math.abs(peaks[peakIndex] * hop - t)
      )
        peakIndex++;
      const delta = peaks[peakIndex] * hop - t;
      // Stay in the nominal grid cell even when a spectral attack leads the beat.
      const maxShift = nudgeLimit(gridBeat, period);
      const shift = Math.abs(delta) <= 0.04 + maxShift ? Math.max(-maxShift, Math.min(maxShift, delta)) : 0;
      const b = gridBeat + (t + shift < 0 || t + shift >= a.duration ? 0 : shift / period);
      const hit = round(offset + b * period);
      const radius = Math.min(0.039, period / div / 2);
      const [low, mid, high] = bands.map((xs) => sample(xs, hit, radius));
      points.push({
        b,
        t: hit,
        gridBeat,
        audible: sample(a.energy, hit, Math.max(0.28, period * 0.6)) > 0.025 || low + mid + high > 0.12,
        peak: peaks.length ? round(peaks[peakIndex] * hop) : -1,
        strong: Math.abs(peaks[peakIndex] * hop - hit) <= 0.04,
        melody: round(0.55 * mid + 0.45 * high, 3),
        strength: round((low + mid + high) / 3, 3),
        bands: [low, mid, high],
      });
    }
    const times = Array.from({ length: 4 * beatsPerUnit }, (_, j) => start + (j * period) / 4);
    const chroma = new Array<number>(a.chroma ? 12 * beatsPerUnit : 0).fill(0);
    for (const [tick, t] of times.entries()) {
      const frame = a.chroma?.[Math.max(0, Math.min(a.chroma.length - 1, Math.round(t / (8 * hop))))];
      if (frame) for (let j = 0; j < 12; j++) chroma[Math.floor(tick / 4) * 12 + j] += frame[j];
    }
    const profile = {
      bands: bands.map((xs) => times.map((t) => Math.log1p(sample(xs, t - Math.min(0.028, 2 * hop), 0.032)))),
      chroma,
      level: mean(times.map((t) => at(a.energy, t / hop))),
    };
    fingerprints.push(profile);
    bars.push({ index: i, first: i, feel: local, points });
  }
  const similarityDistance = (i: number, j: number) => {
    const old = fingerprints[j],
      profile = fingerprints[i];
    const level = Math.abs(old.level - profile.level) / Math.max(old.level, profile.level, 0.05);
    return (
      mean(profile.bands.map((xs, k) => distance(xs, old.bands[k]))) +
      0.55 * distance(profile.chroma, old.chroma) +
      level * 0.5
    );
  };
  // In a uniform accompaniment, only especially close matches identify a recurring phrase.
  const background: number[] = [];
  for (let i = 2; i < count - 2; i += 2)
    for (let j = 2; j < i; j += 3) background.push(similarityDistance(i, j));
  background.sort((a, b) => a - b);
  const cutoff = Math.min(
    a.chroma ? 0.3 : 0.15,
    Math.max(0.135, (background[Math.floor(background.length / 2)] ?? 0.4) * 0.6),
  );
  // A unit cut short by the lead-in cannot supply a template for complete repeats.
  const firstFullUnit = Math.max(2, Math.ceil((LEAD_IN_SECONDS - offset) / (beatsPerUnit * period)));
  for (let i = firstFullUnit; i < count - 2; i++) {
    if (fingerprints[i].level < 0.04) continue;
    let best = cutoff;
    for (let j = firstFullUnit; j < i; j++) {
      if (bars[j].first !== j || bars[i].feel !== bars[j].feel) continue;
      const score = similarityDistance(i, j);
      if (score < best) {
        best = score;
        bars[i].first = j;
      }
    }
  }
  if (barsPerUnit === 2 && count >= 6 && bars.every((bar) => bar.first === bar.index))
    return readRhythm(a, bpm, offset, meter, 1);
  return {
    duration: a.duration,
    bars,
    feel,
    beatsPerUnit,
    meter,
    peaksPerMinute: (peaks.length * 60) / a.duration,
    attacks: peaks.map((frame, i) => {
      const levels = bands.map((xs) => xs[frame]) as [number, number, number];
      const from = (peaks[i - 1] ?? 0) + Math.ceil(0.04 / hop);
      const to = frame - Math.ceil(0.03 / hop);
      const valley = [];
      for (let j = from; j < to; j++) valley.push(mean(bands.map((xs) => xs[j])));
      return {
        t: round(frame * hop), bands: levels, strength: mean(levels),
        valley: valley.length ? mean(valley) : mean(levels),
      };
    }),
  };
}

export function barGroups(rhythm: Rhythm) {
  const groups = new Map<number, MusicBar[]>();
  for (const bar of rhythm.bars) {
    if (!groups.has(bar.first)) groups.set(bar.first, []);
    groups.get(bar.first)!.push(bar);
  }
  return [...groups.values()];
}
