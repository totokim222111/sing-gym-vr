import { bodyEnd, dodgeSide } from '../game/bodyJudge';
import { DEFAULT_ORB_SCALE } from '../game/punchLayout';
import { cutAxes, slashRadius, SWORD_LANE, SWORD_ROW } from '../game/swordLayout';
import type { CutDirection, Hand, SlashNote, SwordChart } from '../game/types';
import type { SwordLimits } from './settings';

export type SwordBody = Exclude<SwordChart['notes'][number], SlashNote>;
export const compass: CutDirection[] = ['U', 'UR', 'R', 'DR', 'D', 'DL', 'L', 'UL'];
export const families = [
  'stream',
  'doubles',
  'arcs',
  'windmill',
  'jumps',
  'sweeps',
  'crossovers',
  'rolls',
  'oneHand',
] as const;
export type Family = (typeof families)[number];
const rows = [0, 1, 2] as const;
const lanes = [-2, -1, 0, 1, 2] as const;
const eps = 1e-6;

/** Angle in degrees between two cut directions; undefined when either is a free ('any') cut. */
export function turnAngle(a: CutDirection, b: CutDirection) {
  if (a === 'any' || b === 'any') return undefined;
  const [x, y] = cutAxes[a],
    [u, v] = cutAxes[b];
  return (Math.acos(Math.max(-1, Math.min(1, x * u + y * v))) * 180) / Math.PI;
}
/** R1: after this long without cutting, a hand may repeat a direction. */
export const handRest = 1.5;
/** R1: a true back-and-forth reversal. */
export const reversalAngle = 135;
/**
 * R1, back-and-forth: a hand's next cut turns at least 90° from its last one unless the
 * hand has rested `handRest`. Free 'any' cuts carry no direction.
 */
export function turnsBack(a: SlashNote, b: SlashNote) {
  const angle = turnAngle(a.dir, b.dir);
  return angle === undefined || angle >= 90 - eps || b.t - a.t >= handRest - eps;
}
export function flows(a: SlashNote, b: SlashNote, limits: SwordLimits) {
  return b.t - a.t >= limits.sameHandGap - eps && turnsBack(a, b);
}

/** R2: cuts of different hands closer than this must not cross the arms. */
export const armWindow = 0.35;
/**
 * R2, arms never tangle: within `armWindow` the left hand's target is never right of the
 * right hand's. The hard crossover pattern may cross by at most two lanes, never both in the top row.
 */
export function armsClear(a: SlashNote, b: SlashNote, allowCross = false) {
  if (a.hand === b.hand || Math.abs(a.t - b.t) >= armWindow - eps) return true;
  const [l, r] = a.hand === 'L' ? [a, b] : [b, a];
  return l.col <= r.col || (allowCross && l.col - r.col <= 2 && !(l.row === 2 && r.row === 2));
}
/** Cuts closer than this in time are on screen together. */
export const overlapWindow = 0.12;
/** Two targets on screen together keep this much distance between centres at the default size. */
export const minTargetGap = 2 * slashRadius(DEFAULT_ORB_SCALE) + 0.02;
/** Centre distance of two targets on the chart-generation lattice (m). */
export const targetGap = (a: Pick<SlashNote, 'col' | 'row'>, b: Pick<SlashNote, 'col' | 'row'>) =>
  Math.hypot(SWORD_LANE * (a.col - b.col), SWORD_ROW * (a.row - b.row));
export function targetsApart(a: SlashNote, b: SlashNote) {
  return Math.abs(a.t - b.t) > overlapWindow + eps || targetGap(a, b) >= minTargetGap - eps;
}
/** R2 and the centre distance against every cut already placed near this one. */
export function spaceAllows(n: SlashNote, placed: readonly SlashNote[], allowCross: boolean) {
  return placed.every((o) => o === n || (armsClear(o, n, allowCross) && targetsApart(o, n)));
}

// A half-lane follow-through places the blade tip ahead of the previous target.
// The next half-stroke starts behind its target. Distances use the chart-generation lattice.
export function travel(a: SlashNote, b: SlashNote) {
  const [x, y] = cutAxes[a.dir],
    [u, v] = cutAxes[b.dir];
  return Math.hypot(SWORD_LANE * (b.col - a.col - 0.5 * (x + u)), SWORD_ROW * (b.row - a.row - 0.5 * (y + v)));
}
export function reachable(a: SlashNote, b: SlashNote) {
  return travel(a, b) <= 0.14 + (b.t - a.t) * 2.8 + eps;
}
export function bladeClear(a: SlashNote, b: SlashNote) {
  const [left, right] = a.col <= b.col ? [a, b] : [b, a];
  return a.row !== b.row || right.col - left.col >= (cutAxes[left.dir][0] > cutAxes[right.dir][0] ? 2 : 1);
}
/** A hand may cross the centre by at most one lane. */
export const handReaches = (hand: Hand, col: number) => col * (hand === 'L' ? -1 : 1) >= -1;
export function bodyAllows(n: SlashNote, bodies: readonly SwordBody[]) {
  return bodies.every((b) => {
    if (b.k === 'squat')
      return (
        n.t < b.t || n.t > bodyEnd(b) || (n.row <= 1 && (n.dir === 'any' || n.dir === 'L' || n.dir === 'R'))
      );
    return n.t < b.t - 0.35 || n.t > bodyEnd(b) + 0.35 || (dodgeSide(b) === 'L' ? n.col < 0 : n.col > 0);
  });
}
export interface Counts {
  row: number[];
  col: number[];
  dir: Partial<Record<CutDirection, number>>;
  total: number;
}
export function chooseCut(
  base: Pick<SlashNote, 't' | 'b' | 'hand'>,
  prior: SlashNote | undefined,
  limits: SwordLimits,
  counts: Counts,
  dirs: CutDirection[],
  preferred: CutDirection,
  lane: number,
  height: number,
  bodies: SwordBody[],
  partner?: SlashNote,
  forbid?: CutDirection,
  recent: readonly SlashNote[] = [],
  allowCross = false,
) {
  let best: SlashNote | undefined,
    score = -Infinity;
  const sign = base.hand === 'L' ? -1 : 1;
  if (prior && base.t - prior.t < limits.sameHandGap - eps) return;
  for (const dir of dirs) {
    if (dir === forbid) continue;
    const dirShare = (counts.dir[dir] ?? 0) / Math.max(1, counts.total);
    // R1 prefers true reversals; a sideways turn (90–135°) is the minority.
    const angle = prior && base.t - prior.t < handRest - eps ? turnAngle(prior.dir, dir) : undefined;
    const turnCost = angle !== undefined && angle < reversalAngle - eps ? 1.6 : 0;
    for (const col of lanes) {
      if (!handReaches(base.hand, col) || (col * sign < 0 && partner && partner.col * sign > 0)) continue;
      for (const row of rows) {
        const n: SlashNote = { ...base, k: 'slash', col, row, dir };
        if (
          (prior && (!flows(prior, n, limits) || !reachable(prior, n))) ||
          (partner && !bladeClear(partner, n)) ||
          !bodyAllows(n, bodies) ||
          !spaceAllows(n, partner ? [...recent, partner] : recent, allowCross)
        )
          continue;
        const rowShare = counts.row[row] / Math.max(1, counts.total);
        const outer = (counts.col[0] + counts.col[4]) / Math.max(1, counts.total);
        const cost =
          turnCost +
          (dir === preferred ? 0 : dir === 'any' ? 2 : 1.25) +
          Math.abs(lane - col) * 0.6 +
          Math.abs(height - row) * 0.45 +
          (prior ? 0.5 * travel(prior, n) : 0) +
          28 * Math.max(0, dirShare - 0.205) +
          16 * Math.max(0, rowShare - 0.3) +
          (Math.abs(col) === 2 ? -12 * Math.max(0, 0.35 - outer) : 0);
        if (-cost > score) {
          best = n;
          score = -cost;
        }
      }
    }
  }
  return best;
}
export const opposite = (h: Hand): Hand => (h === 'L' ? 'R' : 'L');
