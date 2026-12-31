import { bodyEnd, isSquatPunch } from '../game/bodyJudge';
import { clearsGuard } from '../game/guardSpacing';
import type { BodyNote, PunchNote } from '../game/types';

export const timeEpsilon = 1e-6;
export const punchGap = 0.08;
export const straightRecovery = 0.16;
export const powerRecovery = 0.30;

export const handRecovery = (note: PunchNote) => note.dir === 'F' ? straightRecovery : powerRecovery;

export function clearsBody(punch: PunchNote, body: BodyNote) {
  if(body.k==='guard')return clearsGuard(punch.t,body);
  return punch.t < body.t - 1e-9 || punch.t > bodyEnd(body) + 1e-9 || isSquatPunch(body, punch);
}
