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
export const scoreColumn={x:.04,width:1.75,eyeOffset:1.03,caloriesY:-.24,callTop:-.49} as const;
export const playCall={header:.25,video:.46,captionHeight:.209,textHeight:.225,padding:.09,captionX:.27,captionWidth:1.10} as const;
export const playCallHeight=(lines:number)=>Math.max(.56,playCall.header+playCall.captionHeight*lines+playCall.padding);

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
