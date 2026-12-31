import { Vector3 } from 'three';
import type { BladePose, TrackedBlade } from './bladeSweep';
import type { HitEvent } from './events';
import type { Point3 } from './judge';
import type { SlashNote } from './types';
import { cutAxes } from './swordLayout';

export type CutJudge = 'swing' | 'fitness';
export const SWING_POINTS = 115;
export const DIRECTION_LIMIT = 85;
export const CUT_DEPTH = .16;
export const EARLY_REACH_TIME = .105;
const RAD = 180 / Math.PI;
const BEFORE = .40, AFTER = .24;
const DEAD_BAND = .009, SAMPLE_GAP = .065, CONTACT_GAP = .10;
function continuousGrip(older: BladePose, newer: BladePose, gap = SAMPLE_GAP) {
  const dt = newer.time - older.time;
  return dt > 0 && dt <= gap && newer.base.distanceTo(older.base) <= Math.min(.46, .035 + 13 * dt);
}

// Correct approaches may catch the rim. A wrong hand or direction has to enter
// the visible bead. This makes close crossovers and neighbouring lanes playable.
// Scale the extra reach down with small targets, whose lanes also move closer.
export const SWORD_CUT_MARGIN = .11;
export const goodRadius = (radius: number, thickness: number) => radius + thickness + Math.min(SWORD_CUT_MARGIN, radius * .58);
// Keep the original entry time for centred cuts. Advancing it would take
// points away from the pre-swing and could steal the next dot in a stack.
export const entryRadius = (radius: number, thickness: number) => radius + thickness + Math.min(.055, radius * .38);
export const badRadius = (radius: number, thickness: number) => radius * .78 + thickness * .5;

export function swingPoints(before: number, after: number, offset: number, radius: number) {
  // Only confirmed hits reach this scorer. Count the initial stroke even
  // when the player translates the blade without rotating their wrist.
  const pre = Math.max(1, Math.round(70 * Math.min(1, before / 100)));
  const post = Math.round(30 * Math.min(1, Math.max(0, after / 60)));
  const center = Math.round(15 * Math.max(0, 1 - Math.abs(offset) / Math.max(.001, radius)));
  return { pre, post, center, total: pre + post + center };
}

/** Newest lateral motion at the actual contact point. A stationary tip should
 * not cut a moving target, even if there was a fast swing on the previous beat. */
export class SwingMotion {
  private readonly previousPoint = new Vector3();
  private readonly point = new Vector3();
  private readonly old = new Vector3();
  private readonly delta = new Vector3();
  dx = 0; dy = 0; dz = 0; speed = 0; angle = 0;
  /** When the wrist turns inside a note, the hilt and tip can move in
   * opposite directions. Check both ends of the actual overlap, including
   * the part of the frame after the first (often tangential) contact. */
  findStroke(blade: TrackedBlade, note: SlashNote, x: number, y: number, z0: number, travel: number,
    radius: number, contact: {t:number;u:number}, hi: number) {
    const p=blade.previous, q=blade.current, start=contact.t;
    // Short frames need just the two endpoints. Bound the extra work on a
    // dropped frame and never extrapolate past the playable interval.
    const distance=Math.max(p.base.distanceTo(q.base),p.tip.distanceTo(q.tip))+Math.abs(travel);
    const steps=Math.min(8,Math.ceil(distance*(hi-start)/radius));
    for(let i=0;i<=steps;i++){
      const t=i===steps?hi:start+(hi-start)*i/steps;
      const u=this.movingSection(blade,t,note,x,y,z0+travel*t,radius);
      if(u<0)continue;
      contact.t=t;contact.u=u;
      return true;
    }
    return false;
  }

  private movingSection(blade: TrackedBlade, t: number, note: SlashNote, x: number, y: number, z: number, radius: number) {
    const p = blade.previous, q = blade.current;
    const base = this.old.lerpVectors(p.base, q.base, t);
    const axis = this.delta.lerpVectors(p.tip, q.tip, t).sub(base);
    const center = this.point.set(x,y,z).sub(base), lengthSq = axis.lengthSq();
    if (lengthSq < 1e-6) return -1;
    const u = center.dot(axis) / lengthSq;
    const spanSq = (radius * radius - center.addScaledVector(axis, -u).lengthSq()) / lengthSq;
    if (spanSq <= 0) return -1;
    const span = Math.sqrt(spanSq), near = Math.max(0, u - span), far = Math.min(1, u + span);
    if (near >= far) return -1;
    if (this.read(blade, far, note) && this.angle <= DIRECTION_LIMIT) return far;
    if (this.read(blade, near, note) && this.angle <= DIRECTION_LIMIT) return near;
    // A wrist roll can leave both boundaries tangential while a section
    // between them moves along the arrow. Cross-axis speed is affine in u.
    if(note.dir!=='any'){
      const [ax,ay]=cutAxes[note.dir];
      const a=(q.base.y-p.base.y)*ax-(q.base.x-p.base.x)*ay;
      const b=(q.tip.y-p.tip.y)*ax-(q.tip.x-p.tip.x)*ay;
      const mid=a/(a-b);
      if(mid>near&&mid<far&&this.read(blade,mid,note)&&this.angle<=DIRECTION_LIMIT)return mid;
    }
    return -1;
  }

  read(blade: TrackedBlade, u: number, note: SlashNote) {
    const end = blade.current;
    this.speed = this.angle = 0;
    if (blade.pending || blade.count < 2) return false;
    // A fast tip may pivot around a steady grip. A jump of the grip itself
    // between lanes is a tracking discontinuity, not a stroke through both.
    this.point.lerpVectors(end.base, end.tip, u);
    for (let i = 1; i < blade.count; i++) {
      const p = blade.at(i), dt = end.time - p.time;
      const gap=i===1&&end.recovered ? .15 : CONTACT_GAP;
      if (dt > gap || !continuousGrip(p, blade.at(i - 1), gap)) break;
      this.old.lerpVectors(p.base, p.tip, u);
      const delta = this.delta.subVectors(this.point, this.old);
      const lateral = Math.hypot(delta.x, delta.y);
      // Accumulate a short, continuous stroke across XR frames. Contact only
      // needs a direction above tracking noise, even during a forward reach.
      if (i === 1 && lateral < .0004) return false;
      if (lateral < DEAD_BAND) {
        if(i!==1||lateral<.005||note.dir==='any'||blade.count<3)continue;
        const older=blade.at(2),[ax,ay]=cutAxes[note.dir];
        if(!continuousGrip(older,p)||dt>SAMPLE_GAP)continue;
        this.old.sub(this.previousPoint.lerpVectors(older.base,older.tip,u));
        // Keep the noise floor except on a clear change of direction.
        // The first few mm of the return must not inherit the backswing.
        if(this.old.x*ax+this.old.y*ay>-.012||delta.x*ax+delta.y*ay<.7*lateral)continue;
        // When a wrist arc stops, all points can jitter together. Require
        // angular evidence of reversal, or a translating backswing where
        // the grip itself was moving against the arrow.
        const grip=(end.base.x-p.base.x)*ax+(end.base.y-p.base.y)*ay;
        const rotation=(end.tip.x-p.tip.x)*ax+(end.tip.y-p.tip.y)*ay-grip;
        const oldGrip=(p.base.x-older.base.x)*ax+(p.base.y-older.base.y)*ay;
        const oldRotation=(p.tip.x-older.tip.x)*ax+(p.tip.y-older.tip.y)*ay-oldGrip;
        if(rotation<.003&&(grip<.004||oldGrip>-.012||Math.abs(oldRotation)>.008))continue;
      }
      this.speed = lateral / dt;
      this.dx = delta.x; this.dy = delta.y; this.dz = delta.z;
      if (note.dir !== 'any') {
        const [x, y] = cutAxes[note.dir];
        this.angle = Math.acos(Math.min(1, Math.max(-1, (delta.x * x + delta.y * y) / lateral))) * RAD;
      }
      return true;
    }
    return false;
  }
}

/** One pending cut. All samples are projected onto the plane at contact.
 * Using a signed angle from a fixed axis avoids scoring accumulated tracking
 * noise, motion out of plane, or a second stroke after a reversal. */
export class SwingCut {
  private readonly axis = new Vector3();
  private readonly tangent = new Vector3();
  private readonly scratch = new Vector3();
  private blade?: TrackedBlade;
  private generation = 0;
  private contact = 0;
  private last = 0;
  private done = false;
  private sampled = false;
  private offset = 0;
  private radius = 1;
  before = 0;
  after = 0;
  multiplier = 1;
  ordinal = 0;
  readonly hit: HitEvent = { index: -1, hand: 'L', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    grade: 'GOOD', noteKind: 'slash', points: 0, score: 0, power: 0, speed: 0, streak: 0, time: 0 };

  private angle(pose: BladePose) {
    const v = this.scratch.subVectors(pose.tip, pose.base).normalize();
    const x = v.dot(this.axis), y = v.dot(this.tangent);
    if (x * x + y * y < .5) return NaN;
    return Math.atan2(y, x) * RAD;
  }

  start(blade: TrackedBlade, t: number, axis: Point3, normal: Point3, offset: number, radius: number) {
    this.blade = blade;
    this.generation = blade.generation;
    this.axis.copy(axis).normalize();
    this.tangent.crossVectors(normal, this.axis).normalize();
    this.offset = offset;
    this.radius = radius;
    this.before = this.after = 0;
    const p = blade.previous, q = blade.current;
    this.contact = this.last = p.time + (q.time - p.time) * t;
    this.done = this.sampled = false;
    let newer = this.contact;
    for (let i = 1; i < blade.count && this.before < 100; i++) {
      const pose = blade.at(i);
      if (newer - pose.time > SAMPLE_GAP || this.contact - pose.time > BEFORE || !continuousGrip(pose, blade.at(i - 1))) break;
      const arc = -this.angle(pose);
      if (!Number.isFinite(arc) || arc < this.before - 5) break;
      this.before = Math.max(this.before, arc);
      newer = pose.time;
    }
    // The unused portion of the contact frame belongs to follow-through.
    this.observe(q.time);
    return this.points();
  }

  observe(time: number) {
    const input = this.blade;
    if (this.done || !input || !input.count || input.generation !== this.generation) return this.done = true;
    const pose = input.current;
    if (!input.pending && pose.time > this.last + 1e-9) {
      if (!continuousGrip(input.previous, pose) || pose.time - this.last > SAMPLE_GAP || pose.time - this.contact > AFTER + SAMPLE_GAP) return this.done = true;
      const arc = this.angle(pose);
      if (!Number.isFinite(arc) || arc < this.after - 5) return this.done = true;
      const fraction = Math.min(1, Math.max(0, (this.contact + AFTER - this.last) / (pose.time - this.last)));
      this.after = Math.max(this.after, this.after + (arc - this.after) * fraction);
      this.last = pose.time;
      this.sampled = true;
      if (this.after >= 60) return this.done = true;
    }
    return this.done = time >= this.contact + AFTER || (this.sampled && time - this.last > SAMPLE_GAP);
  }

  points() { return swingPoints(this.before, this.after, this.offset, this.radius); }
  release() { this.blade = undefined; }
}
