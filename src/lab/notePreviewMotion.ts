import { MathUtils, Vector3 } from 'three';
import { bodyEnd, clamp01, createBodyPose, dodgeSign, virtualBodyPose } from '../game/bodyJudge';
import { KNUCKLE_DEPTH } from '../game/gloveCalibration';
import { coreFaceDepth, DIRECTIONS, openingAxis } from '../game/judge';
import { fallbackEye } from '../game/playerHeight';
import { orbRadius, type PunchPoint } from '../game/punchLayout';
import type { BodyNote, Chart, Hand, PunchNote } from '../game/types';

/** The eye height the game itself uses until a headset measures it: from the height saved in this browser's
 * game profile (170 cm when none is saved), so the studio's VR view and the game line up. */
function profileEye() {
  let height = 170;
  try {
    const saved = Number(JSON.parse(localStorage.getItem('vrgym.profile') || '{}').height);
    if (saved >= 100 && saved <= 230) height = saved;
  } catch { /* no storage, or nothing saved */ }
  return fallbackEye(height / 100);
}
export const previewEye = profileEye();
const smooth = (value: number) => {
  const p = clamp01(value);
  return p * p * (3 - 2 * p);
};

export function firstAt<T extends { t: number }>(items: readonly T[], time: number) {
  let start = 0, end = items.length;
  while (start < end) {
    const middle = (start + end) >>> 1;
    if (items[middle].t < time) start = middle + 1;
    else end = middle;
  }
  return start;
}

interface Stroke {
  t: number;
  contact: Vector3;
  windup: Vector3;
  travel: Vector3;
  before: number;
  after: number;
}

export function punchStrokes(chart: Chart, points: (PunchPoint | undefined)[], leadHands: Hand[]) {
  const hands: [Stroke[], Stroke[]] = [[], []];
  chart.notes.forEach((note, index) => {
    if (note.k !== 'punch') return;
    const point = points[index]!;
    const axis = new Vector3();
    openingAxis(note.dir, -point.x, (point.squatEye ?? previewEye) - point.y, -point.z, axis);
    const contact = new Vector3(point.x, point.y, point.z)
      .addScaledVector(axis, coreFaceDepth(orbRadius(point.scale)));
    const travel = new Vector3(...DIRECTIONS[note.dir]);
    const windup = contact.clone().addScaledVector(travel, -strokeLength(note, leadHands[index]));
    hands[note.hand === 'L' ? 0 : 1].push({ t: note.t, contact, windup, travel, before: .36, after: .24 });
  });
  for (const strokes of hands) {
    for (let i = 1; i < strokes.length; i++) {
      const gap = strokes[i].t - strokes[i - 1].t;
      strokes[i].before = Math.min(.36, gap * .55);
      strokes[i - 1].after = Math.min(.24, gap * .45);
    }
  }
  return hands;
}

function strokeLength(note: PunchNote, leadHand: Hand) {
  if (note.dir === 'F') return note.hand === leadHand ? .24 : .32;
  return note.dir === 'L' || note.dir === 'R' ? .25 : .26;
}

export class PreviewMotion {
  readonly head = new Vector3(0, previewEye, 0);
  readonly glove = new Vector3();
  readonly forward = new Vector3();
  roll = 0;
  private guard = 0;
  private readonly body = createBodyPose();
  private readonly stance = new Vector3();
  private readonly guardFacing = new Vector3();

  begin() {
    this.head.set(0, previewEye, 0);
    this.roll = this.guard = 0;
  }
  dodge(note: BodyNote, time: number, level: Chart['difficulty']['id']) {
    const since = time - note.t;
    const untilEnd = bodyEnd(note) - time;
    const weight = smooth((since + .41) / .31) * smooth((untilEnd + .29) / .20);
    if (!weight) return;
    if (note.k === 'guard') {
      this.guard = Math.max(this.guard, weight);
      return;
    }
    virtualBodyPose(note, time, previewEye, this.body, level);
    if (note.k === 'weave') {
      const across = smooth((since + .30) / .52);
      this.body.hx = dodgeSign(note) * MathUtils.lerp(-.31, .31, across);
      this.roll += -this.body.hx * .26 * weight;
    }
    this.head.x += this.body.hx * weight;
    this.head.y = Math.min(this.head.y, MathUtils.lerp(previewEye, this.body.hy, weight));
  }

  hand(strokes: Stroke[], index: number, time: number) {
    const side = index === 0 ? -1 : 1;
    this.stance.set(this.head.x + side * MathUtils.lerp(.185, .115, this.guard),
      this.head.y - MathUtils.lerp(.24, .045, this.guard), MathUtils.lerp(-.37, -.25, this.guard));
    this.guardFacing.set(side * .09, this.guard * .84, -1).normalize();
    this.glove.copy(this.stance);
    this.forward.copy(this.guardFacing);
    const next = firstAt(strokes, time);
    const incoming = strokes[next];
    const stroke = incoming && time >= incoming.t - incoming.before ? incoming : strokes[next - 1];
    if (!stroke || time > stroke.t + stroke.after) {
      this.glove.addScaledVector(this.forward, -KNUCKLE_DEPTH);
      return -Infinity;
    }
    const age = time - stroke.t;
    if (age <= 0) {
      const progress = 1 + age / (stroke.before || 1);
      if (progress < .48) {
        const p = smooth(progress / .48);
        this.glove.lerp(stroke.windup, p);
        this.forward.lerp(stroke.travel, p);
      } else {
        const p = (progress - .48) / .52;
        this.glove.copy(stroke.windup).lerp(stroke.contact, p * p);
        this.forward.copy(stroke.travel);
      }
    } else {
      const p = clamp01(age / (stroke.after || 1));
      this.glove.copy(stroke.contact).lerp(this.stance, smooth(p))
        .addScaledVector(stroke.travel, .058 * Math.sin(Math.PI * p) * (1 - p));
      this.forward.copy(stroke.travel).lerp(this.guardFacing, smooth(p));
    }
    this.forward.normalize();
    // The path tracks the knuckles. Offset the glove root back toward its wrist.
    this.glove.addScaledVector(this.forward, -KNUCKLE_DEPTH);
    return stroke.t;
  }
}
