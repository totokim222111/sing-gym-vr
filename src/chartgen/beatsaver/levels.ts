import type { Difficulty } from '../../songs/library';
import { subdivision } from './timing';

export type ImportMode = 'sword' | 'boxing';
export type Treatment = 'as-is' | 'thinned' | 'auto';

/**
 * The boxing hard ceiling is a judgement, not a measurement: the densest chart we
 * accept as hard before thinning. Band edges are geometric means of the
 * catalogue medians (139 songs, average hits per second). Sword imports are
 * literal and never thinned, so the sword hard band has no ceiling.
 */
export const hardCeiling = { boxing: 4.2 } as const;
export const densityBands: Record<ImportMode, Record<Difficulty, { lo: number; hi: number; target: number }>> = {
  sword: {
    easy: { lo: 0, hi: 1.355, target: 1.08 },
    normal: { lo: 1.355, hi: 2.446, target: 1.7 },
    hard: { lo: 2.446, hi: Infinity, target: 3.52 },
  },
  boxing: {
    easy: { lo: 0, hi: 1.31, target: 1.08 },
    normal: { lo: 1.31, hi: 2.31, target: 1.59 },
    hard: { lo: 2.31, hi: hardCeiling.boxing, target: 3.36 },
  },
};

/** Thinned easy and normal charts end within this share of the target (a judgement). */
export const thinTolerance = 0.1;
/** Thinned hard charts end between this share of the ceiling and the ceiling. */
export const hardThinFloor = 0.9;
/** Final density a thinned chart must reach. */
export function thinWindow(mode: ImportMode, d: Difficulty): readonly [number, number] {
  const { hi, target } = densityBands[mode][d];
  return d === 'hard' ? [hardThinFloor * hi, hi] : [target * (1 - thinTolerance), target * (1 + thinTolerance)];
}

/** Removal weight: finer subdivisions go first, bar downbeats last. */
export function weakness(beat: number) {
  const rank = subdivision(beat);
  return rank ? rank + 1 : Math.abs(beat / 4 - Math.round(beat / 4)) < 1e-3 ? 0 : 1;
}

/**
 * Drop notes until `count` remain, weakest class first. Inside the class being
 * partly removed, the dropped notes are spread evenly. No note moves in time.
 */
export function thinToCount<T extends { beat: number }>(items: readonly T[], count: number): T[] {
  let excess = items.length - Math.max(0, count);
  if (excess <= 0) return items.slice();
  const classes = new Map<number, T[]>();
  for (const item of items) {
    const w = weakness(item.beat);
    const members = classes.get(w);
    if (members) members.push(item);
    else classes.set(w, [item]);
  }
  const drop = new Set<T>();
  for (const w of [...classes.keys()].sort((a, b) => b - a)) {
    if (excess <= 0) break;
    const members = classes.get(w)!;
    if (members.length <= excess) {
      members.forEach((m) => drop.add(m));
      excess -= members.length;
      continue;
    }
    for (let i = 0; i < excess; i++) drop.add(members[Math.floor(((i + 0.5) * members.length) / excess)]);
    excess = 0;
  }
  return items.filter((item) => !drop.has(item));
}

// ---- judging the level of a source (average and momentary rate) ------------------------------

/** The momentary rate is the densest window of this many seconds. */
export const momentarySeconds = 5;
/**
 * Level edges for the average rate (notes or hits per second over the chart): the
 * catalogue-derived band edges above.
 */
export const averageEdges: Record<ImportMode, { normal: number; hard: number }> = {
  sword: { normal: densityBands.sword.normal.lo, hard: densityBands.sword.hard.lo },
  boxing: { normal: densityBands.boxing.normal.lo, hard: densityBands.boxing.hard.lo },
};
/**
 * Level edges for the momentary rate (densest 5 s, notes or hits per second), derived like the
 * average edges: medians of our 140-song catalogue per mode and level (NAS snapshot of
 * 2026-12-01, `.local/nas-mirror-1201b`) — boxing 1.8 / 2.5 / 6.1, sword 2.0 / 3.0 / 6.2 — and
 * each edge at the geometric mean of the adjacent medians.
 */
export const momentaryEdges: Record<ImportMode, { normal: number; hard: number }> = {
  sword: { normal: 2.449, hard: 4.313 },
  boxing: { normal: 2.121, hard: 3.905 },
};

/** Densest `momentarySeconds` window of note times (sorted or not), in notes per second. */
export function momentaryRate(times: readonly number[]) {
  const t = [...times].sort((a, b) => a - b);
  let peak = 0;
  for (let left = 0, right = 0; left < t.length; left++) {
    while (right < t.length && t[right] < t[left] + momentarySeconds - 1e-7) right++;
    peak = Math.max(peak, right - left);
  }
  return peak / momentarySeconds;
}

const levelRank: Record<Difficulty, number> = { easy: 0, normal: 1, hard: 2 };
const byRank: Difficulty[] = ['easy', 'normal', 'hard'];
const levelFrom = (edges: { normal: number; hard: number }, v: number): Difficulty =>
  v >= edges.hard - 1e-9 ? 'hard' : v >= edges.normal - 1e-9 ? 'normal' : 'easy';
export const levelByAverage = (mode: ImportMode, v: number) => levelFrom(averageEdges[mode], v);
export const levelByMomentary = (mode: ImportMode, v: number) => levelFrom(momentaryEdges[mode], v);
/** A source's level: the higher of its average and momentary levels. */
export function judgeLevel(mode: ImportMode, average: number, momentary: number): Difficulty {
  return byRank[Math.max(levelRank[levelByAverage(mode, average)], levelRank[levelByMomentary(mode, momentary)])];
}

export interface RatedSource {
  /** Unique label: the difficulty name, prefixed by the characteristic when not Standard. */
  name: string;
  /** Standard sources win their level over other characteristics. */
  standard: boolean;
  average: number;
  momentary: number;
}
export interface JudgedSource extends RatedSource {
  level: Difficulty;
  /** The (highest) level this source serves, or undefined when it serves none. */
  used?: Difficulty;
  /** Every level this source serves (boxing: one source may serve several). */
  usedAt?: Difficulty[];
}
/** Within one level: Standard before other characteristics, then the harder (higher average rate, ties by momentary rate). */
export function harder(pool: readonly JudgedSource[]) {
  const standard = pool.some((s) => s.standard) ? pool.filter((s) => s.standard) : pool;
  return standard.reduce<JudgedSource | undefined>((a, b) =>
    !a || b.average > a.average + 1e-12 || (Math.abs(b.average - a.average) <= 1e-12 && b.momentary > a.momentary + 1e-12) ? b : a, undefined);
}
/**
 * Sword: each source lands on one level (the higher of its average and momentary levels) and the
 * harder wins a shared level (Standard first). A level no source lands on is missing.
 */
export function assignLevels(mode: ImportMode, sources: readonly RatedSource[]) {
  const judged: JudgedSource[] = sources.map((s) => ({ ...s, level: judgeLevel(mode, s.average, s.momentary) }));
  const picks: Partial<Record<Difficulty, JudgedSource>> = {};
  for (const d of byRank) {
    const best = harder(judged.filter((s) => s.level === d));
    if (best) {
      best.used = d;
      best.usedAt = [d];
      picks[d] = best;
    }
  }
  return { picks, judged };
}
/**
 * Boxing: every source arranged with one level's rules (thinned into the level's window when its
 * legal chart is above the band). An arrangement is a candidate when its own average and momentary
 * rates judge it at that level; the harder candidate wins (Standard first). None → the level is missing.
 */
export function pickArranged(mode: ImportMode, d: Difficulty, arranged: readonly RatedSource[]) {
  const judged: JudgedSource[] = arranged.map((s) => ({ ...s, level: judgeLevel(mode, s.average, s.momentary) }));
  const pick = harder(judged.filter((s) => s.level === d));
  if (pick) {
    pick.used = d;
    pick.usedAt = [d];
  }
  return { pick, judged };
}

// ---- a level lost only to the momentary boundary ----------------------------------------------

/** Most rebuilds `thinMomentary` tries before giving up. */
export const momentaryTrials = 24;
/**
 * A chart arranged with level `d`'s rules whose average rate is not above `d`'s band but whose
 * densest 5 s judge it above `d`: drop the weakest beats among the source items behind that densest
 * window (as `thinToCount` weighs them), rebuild with every rule pass, and repeat until the two-number
 * judgement lands on `d`. `measure` gives the chart's rates and every hit with the source item behind
 * it (hits with no item, such as guard blocks, count but cannot be removed). Undefined when the chart
 * does not qualify or cannot be brought onto `d`.
 */
export function thinMomentary<T extends { beat: number }, R>(mode: ImportMode, d: Difficulty, items: readonly T[], first: R,
  build: (items: readonly T[]) => R, measure: (r: R) => { average: number; momentary: number; hits: readonly { t: number; item?: T }[] }) {
  if (d === 'hard') return undefined;
  const edge = d === 'easy' ? momentaryEdges[mode].normal : momentaryEdges[mode].hard;
  // The most hits a window may hold and still judge at or below `d`.
  const allowed = Math.ceil(edge * momentarySeconds - 1e-9) - 1;
  let current = first,
    kept = items.slice(),
    trials = 0;
  for (;;) {
    const m = measure(current);
    const level = judgeLevel(mode, m.average, m.momentary);
    if (levelRank[levelByAverage(mode, m.average)] > levelRank[d] || levelRank[level] < levelRank[d]) return undefined;
    if (level === d) return trials ? { result: current, items: kept, trials, removed: items.length - kept.length } : undefined;
    if (trials >= momentaryTrials) return undefined;
    // The densest window, as `momentaryRate` finds it.
    const hits = m.hits.slice().sort((a, b) => a.t - b.t);
    let best = { left: 0, count: 0 };
    for (let left = 0, right = 0; left < hits.length; left++) {
      while (right < hits.length && hits[right].t < hits[left].t + momentarySeconds - 1e-7) right++;
      if (right - left > best.count) best = { left, count: right - left };
    }
    const members = [...new Set(hits.slice(best.left, best.left + best.count).flatMap((h) => (h.item ? [h.item] : [])))];
    const excess = best.count - allowed;
    if (!members.length || excess <= 0) return undefined;
    const stay = new Set(thinToCount(members, members.length - Math.min(excess, members.length)));
    kept = kept.filter((item) => !members.includes(item) || stay.has(item));
    current = build(kept);
    trials++;
  }
}
