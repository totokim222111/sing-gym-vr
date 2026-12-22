import type { SlashNote } from './types';
import { orbRadius, type PunchPoint } from './punchLayout';
export const SWORD_PLANE = -.95;
export const SWORD_BEAD_RATIO = .95;
export const slashRadius = (scale: number) => SWORD_BEAD_RATIO * orbRadius(scale);
/** Distance between neighbouring lanes and between rows (m) at the default target size and 100% spread. */
export const SWORD_LANE = .50, SWORD_ROW = .48;
/**
 * The middle row sits this far below the eyes. With the row distance above, the top row is over the
 * eye line and the middle row under it, so the slot at eye height stays open and the next targets
 * stay in sight. No target goes below the floor height.
 */
export const SWORD_MIDDLE_DROP = .34, SWORD_FLOOR = .45;
/** Four equal lanes: columns −2, −1, +1, +2 stand at ∓1.5 and ∓0.5 lanes. Column 0 only occurs in old charts. */
export const laneOf = (col: number) => Math.sign(col) * (Math.abs(col) - .5);
/** `spread` scales both spacings about the field's centre (between the inner lanes, middle row). */
export function slashPoint(note: Pick<SlashNote, 'col' | 'row'>, eye: number, scale: number, spread = 1): PunchPoint {
  return { x: laneOf(note.col) * SWORD_LANE * spread * scale / 1.25,
    y: Math.max(SWORD_FLOOR, eye - SWORD_MIDDLE_DROP + (note.row - 1) * SWORD_ROW * spread),
    z: SWORD_PLANE, scale };
}
export const cutAxes = {
  U:[0,1], D:[0,-1], L:[-1,0], R:[1,0], UL:[-Math.SQRT1_2,Math.SQRT1_2],
  UR:[Math.SQRT1_2,Math.SQRT1_2], DL:[-Math.SQRT1_2,-Math.SQRT1_2], DR:[Math.SQRT1_2,-Math.SQRT1_2], any:[0,0],
} as const;
