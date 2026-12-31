import type { Difficulty } from '../songs/library';
import { judgeLevel, type ImportMode, type JudgedSource, type RatedSource } from './beatsaver/levels';

/** The original author's order is independent of our fitness density bands. */
export type ImportOrder = 'rank' | 'density';
export const descending = ['hard', 'normal', 'easy'] as const;

/** Apply to the playable source before deduplicating ranks or filling slots.
 * Short bursts are allowed. Do not round the average shown in the menu. */
export const importHpmLimit=300;
export function withinImportLimit(hits:number,duration:number){
  return duration>0&&hits*60<=duration*importHpmLimit;
}

export interface RankedSource extends RatedSource {
  /** BeatSaver's declared difficulty. osu! has free-form names, so it uses playable density. */
  rank?: number;
  family?: number;
}

/** Prefer the Standard set at each rank. Alternate characteristics at the same rank are not easier charts. */
export function rankedSources(sources: readonly RankedSource[]) {
  const order = sources.filter((s) => s.average > 0).sort((a, b) =>
    (b.rank ?? 0) - (a.rank ?? 0) || Number(b.standard) - Number(a.standard) ||
    (a.family ?? 0) - (b.family ?? 0) || b.average - a.average || b.momentary - a.momentary ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const seen = new Set<number>();
  return order.filter((s) => {
    if (s.rank === undefined) return true;
    if (seen.has(s.rank)) return false;
    seen.add(s.rank);
    return true;
  });
}

/** Missing slots can reuse only the nearest easier end of the source list, and must be re-arranged. */
export function rankTarget<T>(ordered: readonly T[], d: Difficulty, fill: boolean) {
  const index = descending.indexOf(d);
  const derived = index >= ordered.length;
  return { source: ordered[index] ?? (fill ? ordered.at(-1) : undefined), derived };
}

/** Keep measured intensity for diagnostics. It must never veto an author's rank. */
export function rankedPick(mode: ImportMode, d: Difficulty, sources: readonly RatedSource[], name?: string) {
  const judged: JudgedSource[] = sources.map((s) => ({ ...s, level: judgeLevel(mode, s.average, s.momentary) }));
  const pick = judged.find((s) => s.name === name && s.average > 0);
  if (pick) { pick.used = d; pick.usedAt = [d]; }
  return { pick, judged };
}
