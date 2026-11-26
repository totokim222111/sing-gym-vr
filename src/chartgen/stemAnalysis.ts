import FFT from 'fft.js';
import { STEM_ORDER, type StemName, type StemPcm } from './stemTypes';

export type Voice = 'kick' | 'snare' | 'hat' | 'low' | 'mid' | 'high';
export interface StemEvent {
  t: number;
  /** Other measured attack landmarks, in seconds, on the same transient. */
  landmarks?: number[];
  /** Measured attack support, clipped at 32 ms from the onset. */
  attack?: [number, number];
  strength: number;
  voice: Voice;
}
export function lowerBound(events: readonly { t: number }[], time: number) {
  let left = 0,
    right = events.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (events[mid].t < time) left = mid + 1;
    else right = mid;
  }
  return left;
}
export interface Hold {
  start: number;
  end: number;
  stem: StemName;
}
export interface StemFeatures {
  events: Record<StemName, StemEvent[]>;
  holds: Hold[];
  /** Absolute RMS sampled every tenth of a second. Keeps edited bar grids independent of the tracker. */
  levels: Record<StemName, number[]>;
  bars: { t: number; activity: Record<StemName, number> }[];
}
const ms = (x: number) => Math.round(x * 1000) / 1000;
const quantile = (sorted: Float64Array, q: number) => sorted[Math.floor((sorted.length - 1) * q)];

export function barActivity(levels: StemFeatures['levels'], start: number, end: number) {
  const activity = {} as Record<StemName, number>;
  for (const stem of STEM_ORDER) {
    const samples = levels[stem];
    const left = Math.max(0, Math.floor(start * 10)),
      right = Math.min(samples.length, Math.ceil(end * 10));
    let power = 0,
      weight = 0;
    for (let i = left; i < right; i++) {
      const overlap = Math.min(end * 10, i + 1) - Math.max(start * 10, i);
      power += samples[i] ** 2 * overlap;
      weight += overlap;
    }
    activity[stem] = ms(Math.sqrt(power / (weight || 1)));
  }
  return activity;
}

function extract(samples: Float32Array, rate: number, stem: StemName) {
  // A short centered window resolves consonants and drum transients. Widen the bass
  // window to separate a new note from individual cycles of a low fundamental.
  const n = 2 ** Math.round(Math.log2(rate * (stem === 'bass' ? 0.088 : 0.045)));
  const hop = Math.max(1, Math.round(rate * 0.0058)),
    dt = hop / rate;
  const fft = new FFT(n),
    input = new Float64Array(n),
    out = new Float64Array(2 * n);
  const window = Float64Array.from(input, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  let prev = new Float64Array(n / 2 + 1),
    curr = prev.slice();
  const frames = Math.ceil(samples.length / hop);
  const level = new Float64Array(frames),
    novelty = level.slice(),
    envelope = level.slice();
  const bands = [level.slice(), level.slice(), level.slice()];
  const pitch = level.slice(),
    bassPower = level.slice(),
    treblePower = level.slice();
  const band = Float64Array.from(prev, (_, i) => ((i * rate) / n < 190 ? 0 : (i * rate) / n < 2400 ? 1 : 2));
  for (let f = 0; f < frames; f++) {
    const start = f * hop - n / 2;
    let power = 0;
    for (let j = 0; j < n; j++) {
      input[j] = (samples[start + j] ?? 0) * window[j];
      power += input[j] ** 2;
    }
    level[f] = Math.sqrt(power / (0.375 * n));
    if (stem === 'vocals') {
      let shortPower = 0;
      for (let k = 0; k < hop; k++) shortPower += (samples[f * hop + k] ?? 0) ** 2;
      envelope[f] = Math.sqrt(shortPower / hop);
    }
    fft.realTransform(out, input);
    let strongest = 0,
      strongestBin = 0,
      total = 0;
    for (let k = 1; k < n / 2; k++) {
      const binPower = out[2 * k] ** 2 + out[2 * k + 1] ** 2,
        hz = (k * rate) / n;
      total += binPower;
      if (hz < 320) bassPower[f] += binPower;
      if (hz > 2000) treblePower[f] += binPower;
      if (hz >= 70 && hz < 1800 && binPower > strongest) {
        strongest = binPower;
        strongestBin = k;
      }
      const magnitude = (Math.sqrt(binPower) * 1024) / n;
      curr[k] = Math.log1p(2 * magnitude);
      // Local maximum filtering suppresses flux from small shifts of a sustained harmonic.
      const previous =
        stem === 'vocals' || stem === 'other'
          ? Math.max(prev[k], prev[k - 1] * 0.92, prev[k + 1] * 0.92)
          : prev[k];
      const change = Math.max(0, curr[k] - previous);
      bands[band[k]][f] += change;
      novelty[f] += change * (stem === 'bass' && band[k] > 0 ? 0.15 : 1);
    }
    if (strongest > total * 0.07 && strongestBin > 0) {
      const k = strongestBin,
        left = curr[k - 1],
        right = curr[k + 1];
      const shift = (0.5 * (left - right)) / (left + right - 2 * curr[k] || 1);
      pitch[f] = 12 * Math.log2(((k + Math.max(-0.5, Math.min(0.5, shift))) * rate) / n);
    }
    bassPower[f] /= total || 1;
    treblePower[f] /= total || 1;
    [prev, curr] = [curr, prev];
  }
  const sortedFlux = novelty.slice().sort(),
    sortedLevel = level.slice().sort();
  const ref = Math.max(1e-5, quantile(sortedFlux, 0.97), sortedFlux[frames - 1] * 0.1);
  const loud = Math.max(0.0001, quantile(sortedLevel, 0.95), sortedLevel[frames - 1] * 0.15);
  const peaks: number[] = [];
  const radius = Math.round(0.09 / dt);
  for (let i = 1; i + 1 < frames; i++) {
    if (novelty[i] <= novelty[i - 1] || novelty[i] < novelty[i + 1] || novelty[i] < ref * 0.13) continue;
    if (level[Math.min(frames - 1, i + 3)] < level[Math.max(0, i - 3)] * 0.52) continue;
    const before = level[Math.max(0, i - 2)];
    if (
      stem !== 'drums' &&
      level[Math.max(0, i - 6)] >= before * 0.85 &&
      level[Math.min(frames - 1, i + Math.ceil(n / 2 / hop))] < before * 0.78
    )
      continue;
    let mean = 0;
    const a = Math.max(0, i - radius),
      b = Math.min(frames, i + radius + 1);
    for (let j = a; j < b; j++) mean += novelty[j];
    if (
      novelty[i] < (1.6 * mean) / (b - a) ||
      level[Math.min(i + 3, frames - 1)] < Math.max(0.0004, loud * 0.038)
    )
      continue;
    peaks.push(i);
  }
  const occupied = new Uint8Array(frames);
  const refractory = Math.round((stem === 'bass' ? 0.095 : 0.078) / dt);
  const picked = peaks
    .sort((a, b) => novelty[b] - novelty[a])
    .filter((i) => {
      if (occupied[i]) return false;
      occupied.fill(1, Math.max(0, i - refractory + 1), i + refractory);
      return true;
    })
    .sort((a, b) => a - b);
  const events: StemEvent[] = [],
    holds: Hold[] = [];
  for (const [index, i] of picked.entries()) {
    let attack = i;
    if (stem === 'vocals') {
      let valley = i;
      for (let j = Math.max(0, i - Math.round(0.064 / dt)); j <= i; j++)
        if (envelope[j] <= envelope[valley]) valley = j;
      const top = Math.max(envelope[i], envelope[Math.min(i + 2, frames - 1)]);
      if (envelope[valley] < top * 0.44) {
        attack = valley;
        while (attack < i && envelope[attack] < envelope[valley] + 0.22 * (top - envelope[valley])) attack++;
      }
    }
    const t = ms(attack * dt),
      strength = ms(Math.min(12, novelty[i] / ref));
    const low = bands[0][i],
      mid = bands[1][i],
      high = bands[2][i];
    // A kick's sub attack often follows its broadband click by 10–20 ms.
    const tail = Math.min(frames - 1, i + 3);
    const voice: Voice =
      stem === 'drums'
        ? bassPower[tail] > 0.48 && treblePower[tail] < 0.08
          ? 'kick'
          : treblePower[tail] > 0.58
            ? 'hat'
            : 'snare'
        : low * 3 > mid && low * 3 > high
          ? 'low'
          : high > mid * 1.1
            ? 'high'
            : 'mid';
    const landmarks = new Set<number>();
    if (stem === 'vocals' || stem === 'drums') {
      const radius = Math.floor(0.032 / dt);
      const left = Math.max(1, attack - radius),
        right = Math.min(frames - 2, attack + radius);
      // Broadband click, lower-band body and vowel energy rise need not peak in the same frame.
      for (const flux of bands) {
        let crest = left;
        for (let j = left + 1; j <= right; j++) if (flux[j] > flux[crest]) crest = j;
        if (
          flux[crest] > novelty[i] * 0.025 &&
          flux[crest] >= flux[crest - 1] &&
          flux[crest] >= flux[crest + 1]
        )
          landmarks.add(ms(crest * dt));
      }
      const env = stem === 'vocals' ? envelope : level;
      let slope = 0;
      for (let j = left; j <= right; j++) slope = Math.max(slope, env[j] - env[j - 1]);
      for (let j = left; j <= right; j++) {
        const rise = env[j] - env[j - 1];
        if (
          rise >= Math.max(loud * 0.018, slope * 0.6) &&
          rise >= env[j - 1] - (env[j - 2] ?? 0) &&
          rise >= env[j + 1] - env[j]
        )
          landmarks.add(ms(j * dt));
      }
    }
    landmarks.delete(t);
    let lo = i,
      hi = i;
    while (lo > 0 && novelty[lo - 1] >= novelty[i] * 0.2 && (attack - lo + 1) * dt <= 0.032) lo--;
    while (hi + 1 < frames && novelty[hi + 1] >= novelty[i] * 0.2 && (hi + 1 - attack) * dt <= 0.032) hi++;
    const bounds: [number, number] = [
      ms(Math.max(t - 0.032, Math.min(t, ms(lo * dt), ...landmarks))),
      ms(Math.min(t + 0.032, Math.max(t, ms(hi * dt), ...landmarks))),
    ];
    events.push({
      t,
      attack: bounds,
      strength,
      voice,
      ...(landmarks.size ? { landmarks: [...landmarks].sort((a, b) => a - b) } : {}),
    });
    if (stem === 'drums' && voice === 'hat') continue;
    const stop = picked[index + 1] ?? frames;
    if ((stop - i) * dt < 0.25) continue;
    let end = i + 2,
      quiet = 0;
    const floor = Math.max(0.001, loud * 0.07, level[Math.min(frames - 1, i + 4)] * 0.18);
    while (end < stop && quiet < 3) {
      quiet = level[end++] < floor ? quiet + 1 : 0;
    }
    if ((end - quiet - i) * dt >= 0.25) holds.push({ stem, start: t, end: ms((end - quiet) * dt) });
  }
  if (stem === 'vocals' || stem === 'other') {
    // A consonant, breath or vibrato can trigger flux while the same pitched vowel continues.
    // Follow a stable spectral ridge through short dropouts, stopping at rearticulation valleys.
    let first = 0,
      last = 0,
      key = 0,
      peak = 0;
    for (let f = 0; f <= frames; f++) {
      const voiced = f < frames && pitch[f] && level[f] >= Math.max(0.001, loud * 0.075, peak * 0.2);
      if (voiced && Math.abs(pitch[f] - key) < 0.72) {
        last = f;
        peak = Math.max(peak, level[f]);
        continue;
      }
      if (f - last <= 2 && f < frames) continue;
      if ((last - first) * dt >= 0.23) {
        const attack = events[lowerBound(events, first * dt + 0.015) - 1];
        const start = attack && first * dt - attack.t < 0.065 ? attack.t : ms(first * dt);
        const end = ms((last + 1) * dt);
        holds.push({ stem, start, end });
      }
      first = last = f;
      key = voiced ? pitch[f] : 0;
      peak = voiced ? level[f] : 0;
    }
  }
  const merged: Hold[] = [];
  for (const h of holds.sort((a, b) => a.start - b.start)) {
    const prev = merged.at(-1);
    if (prev && prev.end > h.start + 0.008) prev.end = Math.max(prev.end, h.end);
    else merged.push(h);
  }
  const levels: number[] = [];
  for (let start = 0; start * 0.1 < samples.length / rate; start++) {
    const first = Math.floor((start * 0.1) / dt),
      last = Math.min(frames, Math.floor(((start + 1) * 0.1) / dt));
    let sum = 0;
    for (let i = first; i < last; i++) sum += level[i] ** 2;
    levels.push(ms(Math.sqrt(sum / Math.max(1, last - first))));
  }
  const spans: Hold[] = [];
  for (const h of merged) {
    let start = h.start;
    for (let j = lowerBound(events, h.start + 0.045); j < events.length && events[j].t < h.end - 0.02; j++) {
      const e = events[j];
      if (e.strength < 0.34) continue;
      const f = Math.round(e.t / dt);
      const trough = Math.min(...level.subarray(Math.max(0, f - 5), f + 1));
      if (trough > level[Math.min(frames - 1, f + 4)] * 0.72 && e.strength < 0.85) continue;
      if (e.t - start >= 0.225) spans.push({ ...h, start, end: e.t });
      start = e.t;
    }
    if (h.end - start >= 0.225) spans.push({ ...h, start });
  }
  return { events, levels, holds: spans };
}

export function analyzeStems(
  pcm: StemPcm,
  duration: number,
  bpm: number,
  offset: number,
  progress = (_: number) => {},
) {
  if (
    !Number.isFinite(pcm.sampleRate) ||
    pcm.sampleRate < 8000 ||
    pcm.sampleRate > 192000 ||
    STEM_ORDER.some(
      (k) =>
        pcm[k]?.length !== pcm.drums?.length ||
        !pcm[k]?.length ||
        Math.abs(pcm[k].length / pcm.sampleRate - duration) > 0.075,
    )
  )
    throw Error('Stem lengths must match the mix.');
  const features: StemFeatures = {
    events: { drums: [], bass: [], vocals: [], other: [] },
    levels: { drums: [], bass: [], vocals: [], other: [] },
    holds: [],
    bars: [],
  };
  for (const [i, k] of STEM_ORDER.entries()) {
    const result = extract(pcm[k], pcm.sampleRate, k);
    features.events[k] = result.events;
    features.levels[k] = result.levels;
    features.holds.push(...result.holds);
    progress((i + 1) / 4);
  }
  features.holds.sort((a, b) => a.start - b.start);
  features.bars = stemActivityBars(features.levels, duration, bpm, offset);
  return features;
}

export function stemActivityBars(
  levels: StemFeatures['levels'],
  duration: number,
  bpm: number,
  offset: number,
) {
  const bars: StemFeatures['bars'] = [],
    width = 240 / bpm;
  for (let index = 0; offset + index * width < duration; index++) {
    const t = index ? offset + index * width : Math.min(0, offset);
    bars.push({ t: ms(t), activity: barActivity(levels, t, Math.min(duration, offset + (index + 1) * width)) });
  }
  return bars;
}
