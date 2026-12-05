import FFT from 'fft.js';
import { analyzeStems, type StemFeatures } from './stemAnalysis';
import type { StemPcm } from './stemTypes';
import { measureLoudness, type LoudnessCurve } from './loudness';

export const sampleRate = 22050;
const hop = 256,
  size = 2048;
export const hopSeconds = hop / sampleRate;
export interface Section {
  t: number;
  type: string;
  energy: number;
}
export interface Analysis {
  source?: 'mix' | 'stems';
  stems?: StemFeatures;
  duration: number;
  bpm: number;
  offset: number;
  rawTrackerBPM: number;
  hopSeconds: number;
  onsetBands: { low: number[]; mid: number[]; high: number[] };
  /** Twelve pitch classes per eight analysis hops, independent of later BPM edits. */
  chroma?: number[][];
  beats: number[];
  trackedBeats: number[];
  sections: Section[];
  waveform: number[];
  energy: number[];
  loudness?: LoudnessCurve;
}
export const round = (n: number, places = 6) => Number(n.toFixed(places));
export function at(values: ArrayLike<number>, frame: number) {
  const t = Math.max(0, Math.min(values.length - 1, frame));
  const i = Math.floor(t);
  return values[i] + (values[Math.min(i + 1, values.length - 1)] - values[i]) * (t - i);
}
function normalize(values: Float64Array) {
  const sorted = values.slice().sort();
  const scale = Math.max(1e-8, at(sorted, 0.95 * (sorted.length - 1)));
  return Array.from(values, (v) => round(v / scale, 4));
}

// Slaney mel bands as used by librosa.onset_strength. Each FFT bin feeds at most two filters.
function melFilters() {
  const hz = (m: number) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27));
  const top = 15 + (27 * Math.log(sampleRate / 2000)) / Math.log(6.4);
  const edges = Array.from({ length: 130 }, (_, i) => hz((i * top) / 129));
  const filters: { bin: number; band: number; weight: number }[] = [];
  for (let m = 0; m < 128; m++) {
    const [lo, center, hi] = edges.slice(m, m + 3);
    for (let bin = Math.ceil((lo * size) / sampleRate); (bin * sampleRate) / size < hi; bin++) {
      const f = (bin * sampleRate) / size;
      filters.push({
        bin,
        band: m,
        weight: (2 / (hi - lo)) * Math.min((f - lo) / (center - lo), (hi - f) / (hi - center)),
      });
    }
  }
  return filters;
}

function fitTempo(env: Float64Array, duration: number) {
  let bestLag = Math.round(0.5 / hopSeconds),
    best = -Infinity;
  // Local pulse repetition supplies the tempo octave even for tracks with a drifting phase.
  for (let lag = Math.floor(60 / 190 / hopSeconds); lag <= Math.ceil(60 / 70 / hopSeconds); lag++) {
    let score = 0;
    for (let i = lag; i < env.length; i++) score += env[i] * env[i - lag];
    const bpm = 60 / (lag * hopSeconds);
    score *= Math.exp(-0.5 * Math.log2(bpm / 120) ** 2);
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  const rawTrackerBPM = 60 / (bestLag * hopSeconds);
  const options = [rawTrackerBPM / 2, rawTrackerBPM, rawTrackerBPM * 2].filter((v) => v >= 70 && v <= 190);
  const distance = (v: number) => Math.max(0, 100 - v, v - 150);
  const base = options.sort((a, b) => distance(a) - distance(b))[0] ?? 120;
  let bpm = base,
    offset = 0;
  best = -Infinity;
  function score(tempo: number, phase: number) {
    const period = 60 / tempo / hopSeconds;
    let sum = 0,
      count = 0;
    for (let x = phase / hopSeconds; x < env.length - 1; x += period) {
      if (x < 0) continue;
      const i = Math.floor(x);
      sum += env[i] + (env[i + 1] - env[i]) * (x - i);
      count++;
    }
    if (count && sum / count > best) {
      best = sum / count;
      bpm = tempo;
      offset = phase;
    }
  }
  // Keep drift across a long song below one phase bin during coarse grid search.
  const increment = Math.min(0.025, (base * hopSeconds) / Math.max(1, duration));
  for (let t = base * 0.97; t <= base * 1.03; t += increment)
    for (let p = 0; p < 40; p++) score(t, (p * 60) / t / 40);
  for (const delta of [0.005, 0.001, 0.0002]) {
    const initial = bpm,
      phase = offset;
    for (let i = -5; i <= 5; i++) for (let j = -8; j <= 8; j++) score(initial + i * delta, phase + j * delta);
  }
  const period = 60 / bpm;
  return { rawTrackerBPM, bpm: round(bpm, 5), offset: round(((offset % period) + period) % period) };
}

export function beatGrid(duration: number, bpm: number, offset: number) {
  const step = 60 / bpm;
  const beats: number[] = [];
  for (let b = Math.max(0, Math.ceil(-offset / step)); offset + b * step < duration; b++)
    beats.push(round(offset + b * step));
  return beats;
}
export function makeSections(beats: number[], energy: number[], duration: number, bpm: number): Section[] {
  const sections: Section[] = [];
  for (let b = 0; b < beats.length; b += 16) {
    const t = beats[b],
      end = Math.min(duration, t + (16 * 60) / bpm);
    const start = Math.floor(t / hopSeconds),
      stop = Math.min(energy.length, Math.max(start + 1, Math.floor(end / hopSeconds)));
    let sum = 0;
    for (let i = start; i < stop; i++) sum += energy[i];
    const level = round(sum / Math.max(1, stop - start), 4);
    sections.push({
      t,
      energy: level,
      type:
        b === 0 ? 'intro' : end >= duration ? 'outro' : level > 0.8 ? 'high' : level > 0.45 ? 'mid' : 'low',
    });
  }
  return sections;
}

/** Mono PCM at sampleRate. Both decoders resample before entering this function. */
export function analyze(pcm: Float32Array, notify: (fraction: number) => void = () => {}, stems?: StemPcm): Analysis {
  const progress = (p: number) => notify(stems ? p * 0.4 : p);
  const duration = round(pcm.length / sampleRate);
  if (duration < 2 || duration > 900) throw Error('2초에서 15분 사이의 오디오를 선택하세요.');
  const frames = 1 + Math.floor(pcm.length / hop),
    fft = new FFT(size);
  const win = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const input = new Float64Array(size),
    spec = new Float64Array(size * 2),
    mag = new Float64Array(size / 2 + 1);
  const previous = new Float64Array(mag.length),
    filters = melFilters(),
    mel = new Float64Array(128),
    lastMel = new Float64Array(128);
  const bands = [0, 1, 2].map(() => new Float64Array(frames)),
    env = new Float64Array(frames),
    rms = new Float64Array(frames);
  const bandCounts = [0, 0, 0];
  const bandIndex = Array.from(mag, (_, i) => {
    const hz = (i * sampleRate) / size;
    return hz < 20 ? -1 : hz < 250 ? 0 : hz < 2500 ? 1 : 2;
  });
  for (const idx of bandIndex) if (idx >= 0) bandCounts[idx]++;
  const chroma: number[][] = [];
  const pitches = Array.from(mag, (_, bin) => {
    const hz = (bin * sampleRate) / size;
    return hz >= 65 && hz <= 4200 ? Math.round(69 + 12 * Math.log2(hz / 440)) % 12 : -1;
  });
  for (let f = 0; f < frames; f++) {
    const center = f * hop;
    let power = 0;
    for (let j = 0; j < size; j++) {
      const v = pcm[center - size / 2 + j] ?? 0;
      input[j] = v * win[j];
      power += v * v;
    }
    rms[f] = Math.sqrt(power / size);
    fft.realTransform(spec, input);
    mel.fill(0);
    for (let j = 0; j < mag.length; j++) {
      mag[j] = spec[j * 2] ** 2 + spec[j * 2 + 1] ** 2;
      const log = Math.log1p(Math.sqrt(mag[j])),
        band = bandIndex[j];
      if (band >= 0) bands[band][f] += Math.max(0, log - previous[j]) / bandCounts[band];
      previous[j] = log;
    }
    if (f % 8 === 0) {
      const pitchesAtFrame = new Array<number>(12).fill(0);
      for (let j = 1; j < mag.length - 1; j++) {
        if (pitches[j] >= 0 && mag[j] > mag[j - 1] && mag[j] >= mag[j + 1])
          pitchesAtFrame[pitches[j]] += Math.sqrt(mag[j]);
      }
      const total = pitchesAtFrame.reduce((sum, v) => sum + v, 0) || 1;
      chroma.push(pitchesAtFrame.map((v) => round(v / total, 4)));
    }
    for (const filter of filters) mel[filter.band] += mag[filter.bin] * filter.weight;
    let flux = 0;
    for (let j = 0; j < 128; j++) {
      const db = 10 * Math.log10(Math.max(1e-8, mel[j]));
      flux += Math.max(0, db - lastMel[j]);
      lastMel[j] = db;
    }
    if (f && f + 4 < frames) env[f + 4] = flux / 128;
    if (f % 128 === 0) progress((0.85 * f) / frames);
  }
  if (!rms.some((x) => x > 1e-5)) throw Error('분석할 소리가 없습니다.');
  progress(0.86);
  const { bpm, offset, rawTrackerBPM } = fitTempo(env, duration),
    beats = beatGrid(duration, bpm, offset);
  const energy = normalize(rms);
  const trackedBeats = beats.map((t) => {
    const f = Math.round(t / hopSeconds),
      radius = Math.round(((60 / bpm) * 0.22) / hopSeconds);
    let peak = Math.min(frames - 1, f);
    for (let i = Math.max(0, f - radius); i < Math.min(frames, f + radius + 1); i++)
      if (env[i] > env[peak]) peak = i;
    return round(peak * hopSeconds);
  });
  const waveform = Array.from({ length: 1536 }, (_, i) => {
    let peak = 0;
    for (let j = Math.floor((i * pcm.length) / 1536); j < ((i + 1) * pcm.length) / 1536; j++)
      peak = Math.max(peak, Math.abs(pcm[j]));
    return round(peak, 4);
  });
  progress(1);
  return {
    source: stems ? 'stems' : 'mix',
    ...(stems ? { stems: analyzeStems(stems, duration, bpm, offset, p => notify(0.4 + 0.6*p)) } : {}),
    duration,
    bpm,
    offset,
    rawTrackerBPM,
    hopSeconds,
    beats,
    trackedBeats,
    chroma,
    waveform,
    energy,
    loudness: measureLoudness(pcm, sampleRate),
    sections: makeSections(beats, energy, duration, bpm),
    onsetBands: { low: normalize(bands[0]), mid: normalize(bands[1]), high: normalize(bands[2]) },
  };
}

/** Old library exports only stored section-level loudness. Recover a usable envelope from
 * those readings. Pitch classes require PCM; the rhythm reader omits that distance otherwise. */
export function restoreAnalysis(saved: Analysis, pcm?: Float32Array): Analysis {
  const rebuild = pcm && (!saved.chroma?.length || !saved.energy?.length) ? analyze(pcm) : undefined;
  const source = { ...rebuild, ...saved };
  const frames = source.onsetBands.low.length;
  const duration = source.duration ?? (frames - 1) * source.hopSeconds;
  const sections = source.sections ?? [];
  let section = 0;
  const energy = source.energy?.length
    ? source.energy
    : Array.from({ length: frames }, (_, i) => {
        while (section + 1 < sections.length && sections[section + 1].t <= i * source.hopSeconds) section++;
        return sections[section]?.energy ?? 0;
      });
  const loudness = source.loudness?.db.length ? source.loudness : pcm && measureLoudness(pcm, sampleRate);
  return { ...source, source: source.stems ? 'stems' : 'mix', duration, energy, loudness, chroma: source.chroma ?? rebuild?.chroma };
}
