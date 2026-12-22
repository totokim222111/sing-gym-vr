import type { Hand, PlayNote as Note } from './types';
import { beatZ } from './judge';

export const FLIGHT_LEAD = 3.0;
export const MIN_FLIGHT_LEAD = 1.6;
export function readFlightLead(value:unknown):number {
  return typeof value==='number' && Number.isFinite(value)
    ? Math.max(MIN_FLIGHT_LEAD,Math.min(5,Math.round(value*5)/5)) : FLIGHT_LEAD;
}
const OPENING_NOTE_LIMIT = 4;
const OPENING_WINDOW = .5;

export function noteFlightLead(notes:readonly Note[],index:number,lead:number):number {
  const note=notes[index];
  if(note&&index<OPENING_NOTE_LIMIT&&note.t<=notes[0].t+OPENING_WINDOW)return Math.max(lead,note.t);
  return lead;
}

export const BODY_PREVIEW_LEAD = 1.0;

/**
 * Dual sword: targets and gates rush in from the distance and settle into the chart's speed for their
 * last `settle` seconds. Few targets share the near field, and each one arrives at a steady pace.
 */
export interface Approach { settle: number; rush: number }
/** Where a target of the usual lead appears (m). The scenery keeps this corridor clear. */
export const RUSH_DISTANCE = 62;
const SETTLE_EASE = .12;
const easedSeconds = (s: number) => s - SETTLE_EASE * (1 - Math.exp(-s / SETTLE_EASE));
export function swordApproach(speed: number, lead: number): Approach | undefined {
  // About 11.5 m of steady flight: long enough to read an arrow, short enough to stay uncrowded.
  const settle = Math.min(1.05, Math.max(.70, 11.5 / speed));
  if (lead <= settle + .2) return undefined;
  const extra = (RUSH_DISTANCE - speed * lead) / easedSeconds(lead - settle);
  return extra > 0 ? { settle, rush: speed + extra } : undefined;
}
/** The opening targets are in the air when the song starts. They come from the same distance, more slowly. */
export function noteApproach(notes: readonly Note[], index: number, lead: number, speed: number, approach?: Approach) {
  if (!approach || index >= OPENING_NOTE_LIMIT) return approach;
  const own = noteFlightLead(notes, index, lead);
  return own > lead ? swordApproach(speed, own) : approach;
}
/** Distance still to fly, `ahead` seconds before the strike time. */
export function flightDistance(ahead: number, speed: number, approach?: Approach) {
  if (!approach || ahead <= approach.settle) return ahead * speed;
  return ahead * speed + (approach.rush - speed) * easedSeconds(ahead - approach.settle);
}
export const flightZ = (arrivalZ: number, arrivalTime: number, songTime: number, speed: number, approach?: Approach) =>
  arrivalZ - flightDistance(arrivalTime - songTime, speed, approach);

// The UI showcase still supplies normalized progress and the legacy strike-plane reference.
export const SPAWN_Z = -11.5;
const SHOWCASE_DISTANCE = 1.7 * 3.35;
export const punchX = (finalX: number, _hand: Hand, _progress: number) => finalX;
export const punchY = (finalY: number, _progress: number) => finalY;
export const punchDX = (_hand: Hand, _progress: number, _finalX: number) => 0;
export const punchDY = (_finalY: number, _progress: number) => 0;
export const punchDZ = (reach: number, radius?: number) => beatZ(reach, radius) - SPAWN_Z;
export const punchZ = (progress: number, reach: number, radius?: number) =>
  beatZ(reach, radius) + (progress - 1) * SHOWCASE_DISTANCE;
