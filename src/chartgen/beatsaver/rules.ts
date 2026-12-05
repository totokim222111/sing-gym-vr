import { bodyEnd, inSquatPunchWindow } from '../../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../../game/chart';
import type { BodyNote, PunchNote } from '../../game/types';
import type { Difficulty } from '../../songs/library';
import type { Analysis } from '../analysis';
import { bodyLead, bodyRecovery } from '../body';
import type { GeneratedChart } from '../generate';
import { loudnessScale } from '../loudness';
import { scheduleMusicalRests } from '../musicalRests';
import { arrangePhraseHands } from '../phraseCombos';
import { clearsBody, powerRecovery, punchGap, straightRecovery } from '../playability';
import { finishRuleChart, type RuleHit } from '../ruleLimits';
import { minBodyRate, type Settings } from '../settings';
import { fitsLegLoad } from '../songBodies';
import type { GeneratedSword } from '../swordChart';
import type { SwordBody } from '../swordMotion';
import { swordBodies } from '../swordScore';
import { lowerBound } from '../stemAnalysis';
import { timed, type Punch } from './map';
import { weakness } from './levels';

/** Names of the rule passes that can remove a note, in the order they run. */
export const ruleLabels = {
  'lead-in': '첫 5초 비우기',
  loudness: '음량·음악 종료',
  rest: '쉬는 구간',
  body: '몸 동작 여유',
  'body-limit': '몸 동작 간격·하체 부하',
  'hard-gap': '어려움 최소 간격·손 회복',
  caps: '복싱 간격·15초 상한·음량',
  hands: '손 패턴',
  'body-caps': '몸 동작(15초 상한·음량)',
} as const;
export type RuleName = keyof typeof ruleLabels;
export type Drops = Partial<Record<RuleName, number>>;
const count = (drops: Drops, rule: RuleName, n = 1) => {
  if (n > 0) drops[rule] = (drops[rule] ?? 0) + n;
};
const byTime = (a: { t: number }, b: { t: number }) => a.t - b.t;

export interface RuleContext {
  a: Analysis;
  s: Settings;
  d: Difficulty;
  /** Our generated boxing chart of this level: sections, grid and difficulty header. */
  base: GeneratedChart;
  end: number;
}

/** Wall moves plus added moves, each move once. */
function mergeBodies(walls: readonly SwordBody[], added: readonly SwordBody[]) {
  const seen = new Set<string>();
  return [...walls, ...added].filter((b) => {
    const key = b.k + '@' + b.t;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort(byTime);
}

/** The body-move limits our generator keeps: lead-in, loudness, end, recovery between moves and leg load. */
export function limitBodies(bodies: readonly SwordBody[], ctx: RuleContext, drops: Drops): SwordBody[] {
  const { a, s, end } = ctx;
  // swordBodies copies the audible bodies after the lead-in and before the end;
  // with no body quota and no rests it adds none.
  const audible = swordBodies({ ...ctx.base, notes: [...bodies], musicalRests: [] }, a, { ...s, bodyFrequency: 0 }, end, 0);
  count(drops, 'loudness', bodies.length - audible.length);
  const kept: SwordBody[] = [];
  for (const b of audible) {
    const previous = kept.at(-1);
    const squats = kept.filter((n): n is Extract<SwordBody, { k: 'squat' }> => n.k === 'squat');
    if (
      (previous && b.t < bodyEnd(previous) + bodyLead + bodyRecovery - 1e-6) ||
      (b.k === 'squat' && !fitsLegLoad(squats, b.t, b.len))
    ) {
      count(drops, 'body-limit');
      continue;
    }
    kept.push(b);
  }
  return kept;
}

export interface BoxingResult {
  chart: GeneratedChart;
  origin: Map<number, Punch>;
  drops: Drops;
  restError?: string;
}

/**
 * Boxing: the source onsets are fed to the generator's own finishing pass as its
 * rhythm candidates (gaps, 15-second caps, loudness, burst breathers, hand
 * phrases), then the musical-rest and hand-pattern passes run as for our charts.
 */
export function boxingRules(punches: readonly Punch[], wallBodies: readonly SwordBody[], ctx: RuleContext,
  added: readonly BodyNote[] = []): BoxingResult {
  const { a, s, d, end } = ctx;
  const drops: Drops = {};
  const period = 60 / s.bpm;
  const guards = added.filter((b) => b.k === 'guard');
  const bodies: BodyNote[] = [...limitBodies(mergeBodies(wallBodies, added.filter((b): b is SwordBody => b.k !== 'guard')), ctx, drops),
    ...guards].sort(byTime);
  const origin = new Map<number, Punch>();
  let notes: PunchNote[] = [];
  for (const p of punches) {
    if (p.t < LEAD_IN_SECONDS) { count(drops, 'lead-in'); continue; }
    if (p.t >= end || !loudnessScale(a.loudness, p.t)) { count(drops, 'loudness'); continue; }
    let note: PunchNote = {
      t: p.t, b: timed((p.t - s.offset) / period), k: 'punch', hand: p.hand,
      row: p.kind === 'upper' ? 'high' : 'mid', col: p.hand === 'L' ? -1 : 1,
      dir: p.kind === 'hook' ? (p.hand === 'L' ? 'R' : 'L') : p.kind === 'upper' ? 'U' : 'F',
    };
    // Inside a long squat's hold only a low straight or hook fits.
    const squat = bodies.find((b) => inSquatPunchWindow(b, p.t));
    if (squat) note = { ...note, row: 'low', dir: note.dir === 'U' ? 'F' : note.dir };
    if (!bodies.every((b) => clearsBody(note, b))) { count(drops, 'body'); continue; }
    notes.push(note);
    origin.set(note.t, p);
  }
  if (d === 'hard') {
    // Hard has no rate caps, only what two hands can play: the global minimum gap and
    // a straight's recovery for the hand that struck two hits ago.
    const kept: PunchNote[] = [];
    for (const n of notes) {
      if (n.t - (kept.at(-1)?.t ?? -Infinity) < punchGap - 1e-6 || n.t - (kept.at(-2)?.t ?? -Infinity) < straightRecovery - 1e-6) {
        count(drops, 'hard-gap');
        continue;
      }
      kept.push(n);
    }
    // A hook or uppercut needs the longer power recovery before that hand strikes again
    // (two hits later when the hands alternate); otherwise the mapper's arrow yields a straight.
    notes = kept.map((n, i) => n.dir !== 'F' && (kept[i + 2]?.t ?? Infinity) - n.t < powerRecovery - 1e-6
      ? { ...n, dir: 'F', row: n.row === 'high' ? 'mid' : n.row } : n);
  }
  const sections = ctx.base.sections;
  const hits: RuleHit[] = notes.map((note) => {
    const p = origin.get(note.t)!;
    const section = sections[lowerBound(sections, note.t + 1e-8) - 1];
    return { note, source: 'unknown', strength: 12 - weakness(p.beat), intensity: section?.type === 'high' ? 1 : section?.energy ?? 0.5 };
  });
  const skeleton: GeneratedChart = {
    ...ctx.base, notes: bodies, motifs: [], musicalRests: undefined, editRests: [], editWork: undefined, omissions: [],
    arrangement: undefined,
  };
  const punchCount = (c: GeneratedChart) => c.notes.filter((n) => n.k === 'punch').length;
  const finished = finishRuleChart(skeleton, a, s, hits);
  count(drops, 'caps', notes.length - punchCount(finished));
  // The same finishing pass may also drop body moves (15-second note cap, quiet passages).
  count(drops, 'body-caps', bodies.length - bodyCount(finished));
  let rested = finished,
    restError: string | undefined;
  try {
    rested = scheduleMusicalRests(finished, a, s, end);
  } catch (e) {
    restError = (e as Error).message;
  }
  count(drops, 'rest', punchCount(finished) - punchCount(rested));
  const chart = arrangePhraseHands(rested, a, s, end);
  count(drops, 'hands', punchCount(rested) - punchCount(chart));
  return { chart, origin, drops, restError };
}

// ---- body moves (F2) ------------------------------------------------------------------------

/** Share of a chart's hits that added body moves may displace before we stop adding them (a judgement). */
export const maxDisplacedShare = 0.1;
/** Body-move candidates are tried on beats that conflict with at most this many hits, in this order. */
const conflictStages = [0, 1, 2, 4, 8, Infinity] as const;
const isBody = (n: { k: string }) => n.k !== 'punch' && n.k !== 'slash';
export const bodyCount = (c: { notes: readonly { k: string }[] }) => c.notes.filter(isBody).length;
export const hitCount = (c: { notes: readonly { k: string }[] }) => c.notes.length - bodyCount(c);
/** The generator's per-level body-move minimum for this song (the quota `swordBodies` fills). */
export const bodyQuota = (ctx: RuleContext) =>
  Math.ceil((minBodyRate[ctx.d] * (ctx.s.bodyFrequency ?? 1) * ctx.a.duration) / 60);

/**
 * Let the generator's own body planner (`swordBodies`) add moves up to the level's
 * quota, offering it only beats whose move would overlap at most `k` hits.
 * Returns the moves it added.
 */
export function placeBodies(chart: GeneratedChart | GeneratedSword, ctx: RuleContext, beats: readonly number[], k: number, margin: number) {
  const { a, s } = ctx;
  const period = 60 / s.bpm;
  const hits = chart.notes.filter((n) => !isBody(n)).map((n) => ({ t: n.t }));
  const conflicts = (t: number) => lowerBound(hits, t + 2 * period + margin + 1e-9) - lowerBound(hits, t - margin - 1e-9);
  const existing = chart.notes.filter((n): n is BodyNote => isBody(n));
  const placed = swordBodies({ ...ctx.base, notes: existing, musicalRests: chart.musicalRests ?? [] },
    { ...a, bpm: s.bpm, offset: s.offset, beats: beats.filter((t) => conflicts(t) <= k) }, s, ctx.end, 0);
  const known = new Set(existing.map((b) => b.t));
  return placed.filter((b) => !known.has(b.t));
}

export interface Legal<R> {
  result: R;
  hits: number;
  bodies: number;
  quota: number;
  /** Hits the added body moves removed. */
  displaced: number;
}

/**
 * Build a chart, then add body moves where the hits leave room, widening the room
 * stage by stage until the quota is met or the next stage would displace more
 * than `maxDisplacedShare` of the hits.
 */
export function withBodies<R extends { chart: GeneratedChart | GeneratedSword }>(build: (added: BodyNote[]) => R, ctx: RuleContext,
  beats: readonly number[], margin: number): Legal<R> {
  const base = build([]);
  const quota = bodyQuota(ctx),
    hits0 = hitCount(base.chart),
    allowed = Math.floor(maxDisplacedShare * hits0 + 1e-9);
  let best = base,
    displaced = 0;
  const period = 60 / ctx.s.bpm;
  const hits = base.chart.notes.filter((n) => !isBody(n)).map((n) => ({ t: n.t }));
  const conflicts = (t: number) => lowerBound(hits, t + 2 * period + margin + 1e-9) - lowerBound(hits, t - margin - 1e-9);
  // The base chart's own moves (walls and rest moves) stay; the planner's additions come on top.
  const kept = base.chart.notes.filter((n): n is BodyNote => isBody(n));
  const consider = (added: SwordBody[]) => {
    const next = build([...kept, ...added].sort(byTime));
    return { next, lost: Math.max(0, hits0 - hitCount(next.chart)) };
  };
  if (bodyCount(base.chart) < quota)
    for (const k of conflictStages) {
      const added = placeBodies(base.chart, ctx, beats, k, margin);
      if (!added.length) continue;
      const full = consider(added);
      if (full.lost <= allowed) {
        if (bodyCount(full.next.chart) > bodyCount(best.chart)) [best, displaced] = [full.next, full.lost];
        if (bodyCount(best.chart) >= quota) break;
        continue;
      }
      // Too many hits would go: keep the largest set of the least conflicting moves that stays within the limit.
      const order = added.slice().sort((x, y) => conflicts(x.t) - conflicts(y.t) || x.t - y.t);
      let fits = 0,
        over = order.length;
      while (over - fits > 1) {
        const m = (fits + over) >> 1;
        const trial = consider(order.slice(0, m).sort(byTime));
        if (trial.lost <= allowed) {
          fits = m;
          if (bodyCount(trial.next.chart) > bodyCount(best.chart)) [best, displaced] = [trial.next, trial.lost];
        } else over = m;
      }
      break;
    }
  return { result: best, hits: hitCount(best.chart), bodies: bodyCount(best.chart), quota, displaced };
}
/** Margins around a move in which a hit counts as overlapping it (sword dodges clear 0.35 s each side). */
export const bodyMargin = { sword: 0.35, boxing: 0.05 } as const;
