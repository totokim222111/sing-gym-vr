import { LEAD_IN_SECONDS } from '../game/chart';
import { at, type Analysis } from './analysis';
import type { Span } from './pacing';

/**
 * Which stretches of a song come back. A chorus returns with the same harmony, melody and beat but never with the
 * same recording, so bars are compared after the song's average bar is taken away: a steady accompaniment then says
 * nothing, and two bars of the same refrain still look alike.
 */
export interface Likeness {
  /** Seconds per bar and the time of bar 0. */
  length: number;
  offset: number;
  bars: number;
  /** From about 0 (unrelated bars) to 1 (the same recording). */
  of(i: number, j: number): number;
  /** A phrase at least this much like an earlier stretch repeats it. */
  cutoff: number;
}
const ticks = 4,
  tones = 12;

/** Removes the average row and scales every row to unit length. */
function centred(rows: Float64Array[]) {
  const mean = new Float64Array(rows[0]?.length ?? 0);
  for (const row of rows) for (let i = 0; i < mean.length; i++) mean[i] += row[i] / rows.length;
  for (const row of rows) {
    let size = 0;
    for (let i = 0; i < mean.length; i++) size += (row[i] -= mean[i]) ** 2;
    size = Math.sqrt(size) || 1;
    for (let i = 0; i < mean.length; i++) row[i] /= size;
  }
  return rows;
}
const dot = (a: Float64Array, b: Float64Array) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
};

export function barLikeness(a: Analysis, bpm: number, offset: number, meter: number): Likeness | undefined {
  const { low, mid, high } = a.onsetBands,
    { chroma, hopSeconds: hop } = a;
  if (!low.length || !chroma?.length) return undefined;
  const period = 60 / bpm,
    length = meter * period,
    bars = Math.max(0, Math.floor((a.duration - offset) / length));
  const loudest = (xs: number[], t: number) => {
    const from = t - 0.052,
      to = t + 0.012;
    let best = at(xs, t / hop);
    for (let i = Math.max(0, Math.ceil(from / hop)); i <= Math.min(xs.length - 1, to / hop); i++) best = Math.max(best, xs[i]);
    return best;
  };
  const beats: Float64Array[] = [],
    tunes: Float64Array[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const start = offset + bar * length,
      steps = meter * ticks,
      beat = new Float64Array(3 * steps),
      tune = new Float64Array((steps / 2) * tones);
    for (const [k, xs] of [low, mid, high].entries())
      for (let i = 0; i < steps; i++) beat[k * steps + i] = Math.log1p(loudest(xs, start + (i * period) / ticks));
    // Half beats hold the melody apart from the chord below it.
    for (let half = 0; half < steps / 2; half++) {
      const row = tune.subarray(half * tones, (half + 1) * tones);
      for (let i = 0; i < 4; i++) {
        const frame = chroma[Math.max(0, Math.min(chroma.length - 1, Math.round((start + ((half + i / 4) * period) / 2) / (8 * hop))))];
        for (let j = 0; j < tones; j++) row[j] += frame[j];
      }
      const size = Math.sqrt(row.reduce((sum, v) => sum + v * v, 0)) || 1;
      for (let j = 0; j < tones; j++) row[j] /= size;
    }
    beats.push(beat);
    tunes.push(tune);
  }
  centred(beats);
  centred(tunes);
  const table = new Float32Array(bars * bars);
  for (let i = 0; i < bars; i++)
    for (let j = 0; j <= i; j++)
      table[i * bars + j] = table[j * bars + i] = 0.45 * dot(beats[i], beats[j]) + 0.55 * dot(tunes[i], tunes[j]);
  const likeness: Likeness = { length, offset, bars, cutoff: 1, of: (i, j) => table[i * bars + j] };
  // Where most of a song sounds the same, only its closest matches count as a return.
  const all: number[] = [];
  for (let i = 4; i + 4 <= bars; i += 2) for (let j = 0; j + 4 <= i; j++) all.push(stretch(likeness, i, i - j, 4));
  all.sort((x, y) => x - y);
  likeness.cutoff = Math.min(0.7, Math.max(0.45, all[Math.floor(all.length * 0.95)] ?? 1));
  return likeness;
}
/** How much `count` bars from `bar` on are like the ones `lag` bars before them. */
function stretch(like: Likeness, bar: number, lag: number, count: number) {
  let sum = 0;
  for (let k = 0; k < count; k++) sum += like.of(bar + k, bar + k - lag);
  return sum / count;
}

export interface Return {
  /** Seconds back to the stretch this phrase repeats. */
  lag: number;
  /** An answer straight after its call comes back mirrored. */
  flip: boolean;
}
/** The same moves come back at most this often in a song. */
const maxReturns = 4;
/** Next to a phrase that returns, a slightly freer version of the refrain still counts as part of it. */
const nearby = 0.1;

/**
 * Chooses the earlier stretch every phrase repeats, if its music returns there. A chorus keeps one distance to its
 * first time, so all of its moves come back in order. The same moves never run three times in a row.
 */
export function findReturns(spans: readonly Span[], like: Likeness): (Return | undefined)[] {
  const { length, offset, bars, cutoff } = like;
  const root = Int32Array.from({ length: bars }, (_, i) => i);
  const uses = new Map<number, number>();
  const first = Math.max(0, Math.ceil((LEAD_IN_SECONDS - offset) / length - 1e-6));
  let previous: { root: number; repeat: boolean; lag: number } | undefined;
  const placed = spans.map((span) => {
    const bar = Math.max(0, Math.floor((span.start - offset) / length + 0.02));
    return { bar, count: Math.min(bars, Math.ceil((span.end - offset) / length - 0.02)) - bar };
  });
  // Only a phrase can come back: bars that rested have no moves to repeat.
  const played = Array.from({ length: bars }, (_, bar) => {
    const start = offset + bar * length;
    return spans.reduce((sum, p) => sum + Math.max(0, Math.min(p.end, start + length) - Math.max(p.start, start)), 0) > 0.6 * length;
  });
  return placed.map(({ bar, count }, i) => {
    let best: { lag: number; score: number; next: boolean } | undefined;
    const after = placed[i + 1];
    for (let lag = Math.max(2, count); count > 0 && bar - lag >= first; lag++) {
      const goesOn = previous?.lag === lag,
        likeness = stretch(like, bar, lag, count),
        source = root[bar - lag],
        used = uses.get(source) ?? 0;
      if (likeness < cutoff - nearby || used >= maxReturns || (count < 2 && !goesOn)) continue;
      if (played.slice(bar - lag, bar - lag + count).includes(false)) continue;
      const leadsIn = after && after.count > 1 && after.bar - lag >= first && stretch(like, after.bar, lag, after.count) >= cutoff;
      if (likeness < cutoff && !goesOn && !leadsIn) continue;
      const next = previous !== undefined && previous.root === source;
      if (next && previous!.repeat) continue;
      const score = likeness + (goesOn ? 0.15 : 0) - 0.08 * used - (next ? 0.1 : 0);
      if (!best || score > best.score) best = { lag, score, next };
    }
    if (best) for (let k = 0; k < count; k++) root[bar + k] = root[bar + k - best.lag];
    const source = root[bar] ?? bar;
    if (best) uses.set(source, (uses.get(source) ?? 0) + 1);
    previous = { root: source, repeat: best?.next ?? false, lag: best?.lag ?? 0 };
    return best && { lag: best.lag * length, flip: best.next };
  });
}
