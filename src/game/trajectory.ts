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
export const flightZ = (arrivalZ: number, arrivalTime: number, songTime: number, speed: number) =>
  arrivalZ + (songTime - arrivalTime) * speed;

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
