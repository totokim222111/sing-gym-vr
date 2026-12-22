import { bodyEnd, dodgeSide } from '../game/bodyJudge';
import { DEFAULT_ORB_SCALE } from '../game/punchLayout';
import { cutAxes, laneOf, slashRadius, SWORD_LANE, SWORD_ROW } from '../game/swordLayout';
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
/** R2, arms never tangle: within `armWindow` the left hand's target is never right of the right hand's. */
export function armsClear(a: SlashNote, b: SlashNote) {
  if (a.hand === b.hand || Math.abs(a.t - b.t) >= armWindow - eps) return true;
  const [l, r] = a.hand === 'L' ? [a, b] : [b, a];
  return l.col <= r.col;
}
/** R4: the hands take turns in different places. This long after one hand's cut the other never gets the same spot. */
export const sameSpotWindow = 0.6;
export const sameSpot = (a: Pick<SlashNote, 'col' | 'row'>, b: Pick<SlashNote, 'col' | 'row'>) => a.col === b.col && a.row === b.row;
/** R4: the middle row of the two inner lanes is the view of the next targets. Generated charts keep it empty. */
export const inSight = (n: Pick<SlashNote, 'col' | 'row'>) => n.row === 1 && Math.abs(n.col) <= 1;
/** Cuts of one hand this close belong to one swing (a tower). */
export const stackWindow = 0.07;
export const sameSwing = (a: SlashNote, b: SlashNote) => a.hand === b.hand && a.dir === b.dir && Math.abs(a.t - b.t) < stackWindow;
/** Cuts closer than this in time are on screen together. */
export const overlapWindow = 0.12;
/** Two targets on screen together keep this much distance between centres at the default size. */
export const minTargetGap = 2 * slashRadius(DEFAULT_ORB_SCALE) + 0.02;
/** Centre distance of two targets on the play field (m). */
export const targetGap = (a: Pick<SlashNote, 'col' | 'row'>, b: Pick<SlashNote, 'col' | 'row'>) =>
  Math.hypot(SWORD_LANE * (laneOf(a.col) - laneOf(b.col)), SWORD_ROW * (a.row - b.row));
export function targetsApart(a: SlashNote, b: SlashNote) {
  return Math.abs(a.t - b.t) > overlapWindow + eps || targetGap(a, b) >= minTargetGap - eps;
}
/** R2 and the centre distance against every cut already placed near this one. */
export function spaceAllows(n: SlashNote, placed: readonly SlashNote[]) {
  return placed.every((o) => o === n || (armsClear(o, n) && targetsApart(o, n)));
}

// A half-lane follow-through places the blade tip ahead of the previous target.
// The next half-stroke starts behind its target. Distances are metres on the play field.
export function travel(a: SlashNote, b: SlashNote) {
  const [x, y] = cutAxes[a.dir],
    [u, v] = cutAxes[b.dir];
  return Math.hypot(SWORD_LANE * (laneOf(b.col) - laneOf(a.col) - 0.5 * (x + u)), SWORD_ROW * (b.row - a.row - 0.5 * (y + v)));
}
/** The blade is a metre long and turns with the wrist, so its tip covers ground faster than the hand. */
export const reachLimit = (dt: number) => 0.35 + 4 * dt;
export function reachable(a: SlashNote, b: SlashNote) {
  return travel(a, b) <= reachLimit(b.t - a.t) + eps;
}
/** Side by side in one row, two blades swinging towards each other need a free lane between them. */
export function bladeClear(a: SlashNote, b: SlashNote) {
  const [left, right] = a.col <= b.col ? [a, b] : [b, a];
  return a.row !== b.row || laneOf(right.col) - laneOf(left.col) >= (cutAxes[left.dir][0] > cutAxes[right.dir][0] ? 2 : 1);
}
/** A hand may cross the centre by at most one lane. */
export const handReaches = (hand: Hand, col: number) => col * (hand === 'L' ? -1 : 1) >= -1;
export function bodyAllows(n: SlashNote, bodies: readonly SwordBody[]) {
  return bodies.every((b) => {
    if (b.k === 'squat')
      return (
        n.t < b.t || n.t > bodyEnd(b) || (n.row === 0 && (n.dir === 'any' || n.dir === 'L' || n.dir === 'R'))
      );
    return n.t < b.t - 0.35 || n.t > bodyEnd(b) + 0.35 || (dodgeSide(b) === 'L' ? n.col < 0 : n.col > 0);
  });
}
export const opposite = (h: Hand): Hand => (h === 'L' ? 'R' : 'L');
