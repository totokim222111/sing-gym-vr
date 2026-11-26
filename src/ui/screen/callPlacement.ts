import type { Frame } from './graphics';

/** Frame-local coordinates for the coach and its speech, shared with screen transitions. */
export const coachCallLayout = {
  lobby: { x: -1.81, narrowX: -.31, y: -1.42, size: 1.10 },
  menuResult: { x: .75, narrowX: -.06, y: -.70, size: 1.65, speechY: .85 },
  result: { x: -2.99, y: -.17, size: 1.90, speechY: 1.46 },
  sideSpeech: { x: 1.24, y: .17, width: 1.44 },
  distance: .60,
} as const;

export const callWidth = .86, callHeight = 1.21, videoHeight = .96;
export const scoreColumn={x:.04,width:1.75,eyeOffset:.37,caloriesY:-.23,callTop:-.40} as const;
export const playCall={header:.21,video:.62,captionHeight:.245,textHeight:.15,padding:.12} as const;
// Give the caption rows room without lowering the bottom edge of the call.
export const playCallVideoHeight=(lines:number)=>playCall.video-lines*.06;
export const playCallHeight=(lines:number)=>playCall.header+playCallVideoHeight(lines)+playCall.padding/2+
  (lines?playCall.captionHeight*lines+playCall.padding/2:0);

/** Follow the calibrated eye and the board's fixed anchor, independently of score animations. */
export function setCallFrame(target: Frame, board: Frame, eye: number, d:number=coachCallLayout.distance) {
  target.x = board.x * d;
  target.y = eye + .2 * d;
  target.z = board.z * d;
  target.ry = board.ry;
  target.radius = board.radius;
  target.scale = d;
  target.open = 1;
}
