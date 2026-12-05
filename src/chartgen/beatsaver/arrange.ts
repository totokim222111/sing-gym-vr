import type { BodyNote } from '../../game/types';
import type { Difficulty } from '../../songs/library';
import { noteStats } from '../../songs/format';
import { guardTime } from '../../records/chartStats';
import { endOf, type GeneratedChart } from '../generate';
import type { SwordBody } from '../swordMotion';
import { densityBands, momentaryRate, thinMomentary, thinToCount, thinWindow } from './levels';
import type { Punch } from './map';
import { bodyMargin, boxingRules, withBodies, type RuleContext } from './rules';

/**
 * Boxing arrangement of one source at one level, shared by the BeatSaver and osu! importers:
 * the source's punches through every rule pass and body moves, thinned into the level's window
 * when the legal chart is above the level's band.
 */
export interface BoxingSource {
  punches: readonly Punch[];
  /** Body moves the source itself gives (BeatSaver walls). */
  wallBodies: readonly SwordBody[];
  /** Beat times body moves may go on. */
  beats: readonly number[];
  /** Guard sequences the source asks for (osu! spinners); they go through the rule passes like added moves. */
  guards?: readonly BodyNote[];
}

/** Hit times of a boxing chart as our statistics count them (punches and each guard hit). */
export const hitTimes = (c: GeneratedChart) => c.notes.flatMap((n) =>
  n.k === 'punch' ? [n.t] : n.k === 'guard' ? Array.from({ length: n.count }, (_, i) => guardTime(n, i)) : []);
export const boxingDensity = (c: GeneratedChart) => noteStats(c).hpm / 60;

/** Requested guards plus the planner's moves, each once (the planner sees the guards already in the chart). */
const withGuards = (guards: readonly BodyNote[], added: BodyNote[]) => {
  const seen = new Set<string>();
  return [...guards, ...added].filter((b) => {
    const key = b.k + '@' + b.t;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.t - b.t);
};

/** The legal chart of one source at this level: mapping, every rule pass and body moves, optionally thinned to `keep` punches. */
export function buildBoxing(u: BoxingSource, ctx: RuleContext, keep: number | readonly Punch[] = Infinity) {
  const thinned = typeof keep !== 'number' ? keep : Number.isFinite(keep) ? thinToCount(u.punches, keep) : u.punches;
  let guards = u.guards ?? [];
  const build = () => withBodies((added) => boxingRules(thinned, u.wallBodies, ctx, guards.length ? withGuards(guards, added) : added),
    ctx, u.beats, bodyMargin.boxing);
  let legal = build();
  // A requested guard the later passes put another body move against (a rest move inside the spinner's span) is
  // dropped and the chart rebuilt: guards go only where the rules leave room.
  for (let pass = 0; guards.length && pass < 4; pass++) {
    const bodies = legal.result.chart.notes.filter((n) => n.k !== 'punch');
    const clash = new Set<BodyNote>();
    bodies.forEach((b, i) => {
      if (!i || endOf(bodies[i - 1]) <= b.t + 1e-6) return;
      for (const n of [bodies[i - 1], b]) {
        const g = guards.find((x) => n.k === 'guard' && x.t === n.t);
        if (g) clash.add(g);
      }
    });
    if (!clash.size) break;
    guards = guards.filter((g) => !clash.has(g));
    legal = build();
  }
  return { legal, chart: legal.result.chart, thinned: thinned.length, punches: thinned };
}
/** Rates of a built chart and every hit with the source punch behind it (guard blocks have none). */
export function boxingHits(built: BuiltBoxing) {
  const origin = built.legal.result.origin;
  return { average: boxingDensity(built.chart), momentary: momentaryRate(hitTimes(built.chart)),
    hits: built.chart.notes.flatMap((n) => n.k === 'punch' ? [{ t: n.t, item: origin.get(n.t) }]
      : n.k === 'guard' ? Array.from({ length: n.count }, (_, i) => ({ t: guardTime(n, i), item: undefined })) : []) };
}
export type BuiltBoxing = ReturnType<typeof buildBoxing>;

/**
 * Arrange one source at level `d` (the BeatSaver rule): when its legal chart is above the band,
 * thin by salience and re-run every pass until the final density lands in the level's window.
 */
export function arrangeBoxing(u: BoxingSource, d: Difficulty, ctx: RuleContext) {
  const band = densityBands.boxing[d];
  let built = buildBoxing(u, ctx),
    trials = 0;
  const legalDensity = boxingDensity(built.chart);
  const thin = legalDensity > band.hi + 1e-9;
  const goal = thin ? thinWindow('boxing', d) : undefined;
  if (goal) {
    const [low, high] = goal;
    let few = 0,
      many = u.punches.length,
      best: { built: BuiltBoxing; miss: number } | undefined;
    while (many - few > 1 && trials < 14) {
      const keep = Math.round((few + many) / 2);
      const next = buildBoxing(u, ctx, keep);
      trials++;
      const f = boxingDensity(next.chart);
      const miss = f < low ? low - f : f > high ? f - high : 0;
      if (!best || miss < best.miss) best = { built: next, miss };
      if (!miss) break;
      if (f < low) few = keep;
      else many = keep;
    }
    if (best) built = best.built;
  }
  // A chart whose average fits the level but whose densest 5 s judge it above: thin those windows (shared by both importers).
  const rescue = thinMomentary('boxing', d, built.punches, built, (punches) => buildBoxing(u, ctx, punches), boxingHits);
  if (rescue) built = rescue.result;
  return { built, trials, legalDensity, thin: thin || !!rescue, goal, average: boxingDensity(built.chart), momentary: momentaryRate(hitTimes(built.chart)),
    ...(rescue && { momentaryThinning: { trials: rescue.trials, removed: rescue.removed } }) };
}
export type ArrangedBoxing = ReturnType<typeof arrangeBoxing>;
