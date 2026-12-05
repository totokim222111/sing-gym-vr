export interface LoudnessCurve {
  step: number;
  db: number[];
  reference: number;
  effectiveEnd: number;
  fadeStart?: number;
  fromSavedRms?: boolean;
}

const step = 0.1;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function measureLoudness(pcm: Float32Array, sampleRate: number): LoudnessCurve {
  return rmsCurve(pcm, sampleRate, pcm.length / sampleRate);
}

/** Old full-mix analysis stored normalized ~93 ms RMS frames. Their
 * normalization cancels against the song-relative reference. */
export function loudnessFromSavedRms(energy: number[], hopSeconds: number, duration: number): LoudnessCurve {
  return { ...rmsCurve(energy, 1 / hopSeconds, duration), fromSavedRms: true };
}

function rmsCurve(samples: ArrayLike<number>, sampleRate: number, duration: number): LoudnessCurve {
  const db: number[] = [];
  let start = 0, end = 0, sum = 0;
  for (let frame = 0; frame * step < duration; frame++) {
    const from = Math.max(0, Math.round((frame * step - 0.2) * sampleRate));
    const to = Math.min(samples.length, Math.round((frame * step + 0.2) * sampleRate));
    while (end < to) { const sample = samples[end++]; sum += sample * sample; }
    while (start < Math.min(from, to)) { const sample = samples[start++]; sum -= sample * sample; }
    db.push(Math.round(100 * 10 * Math.log10(Math.max(1e-10, sum / Math.max(1, to - from)))) / 100);
  }
  const sorted = db.slice().sort((a, b) => a - b);
  const reference = sorted[Math.floor(sorted.length * 0.75)] ?? -100;
  const threshold = Math.max(-99, reference - 20);
  let last = db.length - 1;
  while (last >= 0 && db[last] < threshold) last--;
  const fraction = last >= 0 && last + 1 < db.length ? (db[last] - threshold) / (db[last] - db[last + 1]) : 0;
  const effectiveEnd = last < 0 ? 0 : last === db.length - 1 ? duration : (last + fraction) * step;

  // Inspect consecutive one-second medians. A sharp cut or a short release
  // needs only the level gate. A sustained slope also gets a density taper.
  let fadeStart: number | undefined;
  let next: number | undefined;
  let declines = 0, decline = 0;
  for (let stop = last + 1; stop >= 10 && stop > last - 300; stop -= 10) {
    const median = db.slice(stop - 10, stop).sort((a, b) => a - b)[5];
    if (next !== undefined) {
      const drop = median - next;
      if (drop < -0.5 || drop > 8) break;
      if (drop >= 0.8) declines++;
      decline += drop;
      if (declines >= 3 && decline >= 6) fadeStart = (stop - 10) * step;
    }
    next = median;
  }
  return { step, db, reference, effectiveEnd, ...(fadeStart !== undefined && { fadeStart }) };
}

export function relativeDb(curve: LoudnessCurve, t: number) {
  const sample = Math.max(0, Math.min(curve.db.length - 1, t / curve.step));
  const i = Math.floor(sample);
  const db = curve.db[i] ?? -100;
  return db + ((curve.db[i + 1] ?? db) - db) * (sample - i) - curve.reference;
}

export function loudnessScale(curve: LoudnessCurve | undefined, t: number) {
  if (!curve) return 1;
  if (t > curve.effectiveEnd + 1e-8) return 0;
  const level = clamp((relativeDb(curve, t) + 18) / 10);
  if (curve.fadeStart === undefined || t <= curve.fadeStart) return level;
  return Math.min(level, clamp((curve.effectiveEnd - t) / (curve.effectiveEnd - curve.fadeStart)));
}
