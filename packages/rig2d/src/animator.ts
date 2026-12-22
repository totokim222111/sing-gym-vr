import { clips, sampleClip, speechSample, speechTrack } from './clips';
import type { AnimationProfile, Clip, Syllable } from './clips';
import { keys, limit, neutralPose, registeredEyeFrame } from './pose';
import type { Param, Pose } from './pose';

// Loudness that opens and releases each lip cel, and the time a cel must stay up.
const opens = [0.1, 0.42, 0.75], spread = 0.6, closes = [0.07, 0.35, 0.58], lipHold = 0.065;
const nominal = [1, 0.3, 0.6, 0.9];
const wideVowels = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
const armDown = 0.1;
/** Free ends overshoot and settle instead of stopping with the head. [rate, damping ratio] */
const strands: Partial<Record<Param, [number, number]>> = {
  fringe: [15, 0.42], locks: [10, 0.3], rear: [8.2, 0.26],
};

export class RigAnimator {
  private readonly rest: Pose;
  readonly pose = neutralPose();
  readonly controls: Partial<Pose> = {};
  readonly target = neutralPose();
  private velocity = neutralPose();
  private lastTime = NaN;
  protected clipAt = 0;
  private overlay: { id: string; at: number } | null = null;
  private priority = 0;
  private track: Syllable[] = [];
  private speechAt = 0;
  private blinkAt = Infinity;
  private doubleBlink = false;
  private seed = 571;
  private lookX = 0;
  private lookY = 0;
  private headX = 0;
  private headY = 0;
  private glancing = false;
  private lip = 0;
  private lipAt = -Infinity;
  private stretch = 1;
  private lids = 1;
  private wanted = 2;
  private wantedFor = 0;
  private arm = 0;
  private signature = false;
  private nextLook = 0;
  private queue: { id: string; priority: number }[] = [];
  private audio: number | null = null;
  readonly library: Record<string, Clip>;
  motion: string | null = null;
  level = 0;
  idle = true;
  constructor(readonly profile: AnimationProfile = {}) {
    this.rest = { ...neutralPose(), ...profile.parameters };
    this.library = { ...clips, ...profile.clips };
    this.reset();
  }

  reset() {
    Object.assign(this.pose, this.rest);
    this.pose.speechLevel=0;
    for (const k of keys) this.velocity[k] = 0;
    this.motion = null;
    this.priority = 0;
    this.audio = null;
    this.queue.length = 0;
    this.track = [];
    this.level = 0;
    this.overlay = null;
    this.lastTime = NaN;
    this.blinkAt = Infinity;
    this.nextLook = 0;
    this.lookX = this.lookY = this.headX = this.headY = 0;
    this.glancing = this.signature = false;
    this.lip = this.arm = 0;
    this.lipAt = -Infinity;
    this.lids = this.pose.lip = 1;
    this.pose.eyeCel = undefined;
    this.doubleBlink = false;
    this.seed = 571;
  }
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  /** Normalized audio level, including silent frames. Null restores subtitle timing. */
  setMouthOpen(level: number | null) {
    this.audio = level !== null && Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : null;
  }
  enqueue(id: string, priority = 0) {
    if (!Object.hasOwn(this.library, id)) throw new RangeError(id);
    this.queue.push({ id, priority });
    this.queue.sort((a, b) => b.priority - a.priority);
  }
  overlayClip(id: string, time: number) {
    if (!Object.hasOwn(this.library, id)) throw new RangeError(id);
    this.overlay = { id, at: time };
  }
  play(id: string, time: number, priority = 0) {
    if (!Object.hasOwn(this.library, id)) throw new RangeError(id);
    if (
      this.motion &&
      time >= this.clipAt &&
      time < this.clipAt + this.library[this.motion].duration &&
      priority < this.priority
    )
      return;
    this.motion = id;
    this.clipAt = time;
    this.priority = priority;
    this.overlay = null;
  }
  /** Pass the length of a recording to spread the vowels over it. */
  speak(text: string, time: number, duration?: number) {
    this.track = speechTrack(text);
    this.speechAt = time;
    const end = this.track.at(-1)?.end ?? 0;
    this.stretch = duration && duration > 0.1 && end ? end / duration : 1;
    return end;
  }
  /** Lip cel for a recorded voice. The level decides how far the mouth opens,
   * the caption's vowel decides whether it spreads. A held cel with separate
   * opening and closing levels keeps the pitch of the voice out of the lips. */
  private lipCel(level: number, age: number, time: number, instant: boolean) {
    let open = instant ? 0 : this.lip;
    while (open < 3 && level >= opens[open]) open++;
    while (!instant && open > 0 && level < closes[open - 1]) open--;
    if (open >= 2 && this.track.length) {
      let vowel = -1;
      for (const s of this.track) if (age * this.stretch < s.end) { vowel = s.vowel; break; }
      if (wideVowels.has(vowel)) { if (!instant && level >= spread) open = 3; }
      else if (vowel >= 0) open = 2;
    }
    // Lips meet on a real stop, sooner than the jaw comes to rest.
    const stop = !instant && this.audio! < 0.045;
    if (stop) open = 0;
    if (open !== this.lip && (instant || time - this.lipAt >= (stop ? lipHold * 0.6 : lipHold))) {
      this.lip = open;
      this.lipAt = time;
    }
    return this.lip;
  }
  /** Mostly eye contact with small fixation shifts, then a brief glance aside.
   * Hold the viewer's eye during a reaction and look away less while talking. */
  private look(t: number) {
    const contact = !!this.motion || this.audio !== null;
    this.glancing = !this.glancing && this.random() < (contact ? 0.07 : 0.42);
    if (this.glancing) {
      this.lookX = (this.random() < 0.5 ? -1 : 1) * (0.55 + 0.4 * this.random());
      this.lookY = 0.45 * this.random() - 0.3;
      this.nextLook = t + 0.5 + 0.7 * this.random();
    } else {
      this.lookX = (this.random() - 0.5) * 0.2;
      this.lookY = (this.random() - 0.5) * 0.14;
      this.nextLook = t + 0.7 + 1.5 * this.random();
    }
  }
  private idlePose(t: number, p: Pose, dt: number) {
    if (!Number.isFinite(this.blinkAt)) this.blinkAt = t + 2 + this.random() * 4;
    let age = t - this.blinkAt;
    if (age > 0.245) {
      this.doubleBlink = !this.doubleBlink && this.random() < 0.19;
      this.blinkAt = this.doubleBlink ? t + 0.11 : Math.max(t + 0.3, this.blinkAt + 2 + this.random() * 4);
      age = -1;
    }
    if (t >= this.nextLook) this.look(t);
    // The eyes go first and the head comes after, part of the way.
    const turn = 1 - Math.exp(-dt * 5.5);
    this.headX += (this.lookX - this.headX) * turn;
    this.headY += (this.lookY - this.headY) * turn;
    p.breath = Math.sin(t * 1.86);
    p.yaw = 2.3 * Math.sin(t * 0.87);
    p.roll = 1.5 * Math.sin(t * 0.69);
    p.pitch = 1.2 * Math.sin(t * 1.04);
    const style = this.profile.idle;
    if (style) {
      if (style.breathHz !== undefined) p.breath = Math.sin(t * 2 * Math.PI * style.breathHz);
      const scale = style.headScale ?? 1;
      p.roll *= scale;
      p.pitch *= scale;
      p.yaw *= scale;
      for (const [k, value] of Object.entries(style.offsets ?? {})) p[k as keyof Pose] += value;
      for (const [key, amplitude, hz, phase] of style.oscillators ?? [])
        p[key] += amplitude * Math.sin(t * 2 * Math.PI * hz + phase);
      if (style.nodPeriod) {
        const phase = t % style.nodPeriod;
        if (phase < 0.56) p.pitch -= (style.nodDepth ?? 4) * Math.sin((Math.PI * phase) / 0.56) ** 2;
      }
    }
    p.yaw += this.headX * 5;
    p.pitch += this.headY * 3.4;
    p.roll -= this.headX * 1.3;
    p.gazeX = this.lookX;
    p.gazeY = this.lookY;
    return age >= 0 && age < 0.245
      ? Math.min(1, Math.max(0, age < 0.09 ? 1 - age / 0.09 : (age - 0.123) / 0.122))
      : 1;
  }
  /** Exchange painted eyes behind the lids. Only the widening of a surprise is immediate. */
  private changeEyes(p: Pose, dt: number, jump: boolean) {
    const next = registeredEyeFrame(p), shown = this.pose.eyeCel;
    // Neutral and soft-smile eyes differ by a line, so they need no blink.
    const alike = (next === 2 || next === 5) && (shown === 2 || shown === 5) && this.lids === 1;
    if (jump || shown === undefined || next === 4 || !next || alike) {
      this.pose.eyeCel = next || shown || 2;
      return this.lids = 1;
    }
    // A clip can pass through a neutral brow for a frame or two on its way.
    this.wantedFor = next === this.wanted ? this.wantedFor + dt : 0;
    this.wanted = next;
    if (next === shown || this.wantedFor < 0.04) this.lids = Math.min(1, this.lids + dt / 0.1);
    else {
      // A smiling eye is already shut.
      this.lids = shown === 3 ? 0 : Math.max(0, this.lids - dt / 0.055);
      if (shown === 3 || this.pose.eye < 0.28) this.pose.eyeCel = next;
    }
    return this.lids;
  }
  private swapping = false;
  /** One arm has several painted hands. Lower it out of the frame before changing the hand. */
  private changeArm(p: Pose, jump: boolean) {
    const signature = p.specialHand > 0.001, gesture = Math.round(p.gesture);
    const lift = this.signature ? this.pose.specialHand : this.pose.wave;
    const other = signature !== this.signature || !signature && gesture !== this.arm;
    this.swapping = !jump && other && lift > armDown;
    if (this.swapping) p.wave = p.specialHand = 0;
    else if (other) {
      if (!jump) {
        this.pose.wave = this.pose.specialHand = 0;
        this.velocity.wave = this.velocity.specialHand = 0;
      }
      this.signature = signature;
      this.arm = gesture;
    }
    if (!this.signature) p.gesture = this.arm;
  }
  protected sampleMotion(time: number, pose: Pose) {
    if (this.motion) sampleClip(this.motion, time - this.clipAt, pose, this.library, this.rest);
    if (this.overlay) {
      const age = time - this.overlay.at;
      if (age >= this.library[this.overlay.id].duration) this.overlay = null;
      else sampleClip(this.overlay.id, age, pose, this.library, this.rest);
    }
  }
  update(time: number) {
    const delta = time - this.lastTime;
    const jump = !Number.isFinite(delta) || delta < 0 || delta > 0.28;
    if (delta < 0) {
      this.blinkAt = Infinity;
      this.nextLook = time;
    }
    const dt = jump ? 0 : delta;
    this.lastTime = time;
    const p = this.target;
    for (const k of keys) p[k] = this.rest[k];
    const eyelid = this.idle ? this.idlePose(time, p, dt) : 1;
    if (this.motion && time - this.clipAt >= this.library[this.motion].duration) this.motion = null;
    if (!this.motion && this.queue.length) {
      const next = this.queue.shift()!;
      this.play(next.id, time, next.priority);
    }
    this.sampleMotion(time, p);
    Object.assign(p, this.controls);
    if ('eye' in this.controls) this.changeEyes(p, dt, true);
    else p.eye *= eyelid * this.changeEyes(p, dt, jump);
    this.changeArm(p, jump);
    const age = time - this.speechAt;
    this.level = 0;
    if (this.track.length && age >= 0 && age < this.track[this.track.length - 1].end) {
      const speech = speechSample(this.track, age);
      p.mouth = speech.mouth;
      this.level = speech.level;
    }
    if (this.audio !== null) this.level = this.audio;
    // The jaw follows the continuous level, with a slightly slower release
    // than attack and no lag on seek. Recorded lips are read from the jaw.
    const from=this.pose.speechLevel??0;
    const follow=jump?1:1-Math.exp(-dt*(this.level>from?38:32));
    this.pose.speechLevel=from+(this.level-from)*follow;
    this.pose.lip = 1;
    if (this.audio !== null) {
      const instant = jump || dt === 0;
      const level = instant ? this.audio : this.pose.speechLevel;
      p.specialLip = 0;
      p.mouth = this.lipCel(level, age, time, instant);
      if (p.mouth) this.pose.lip = Math.min(1.1, Math.max(0.62, 0.55 + 0.45 * level / nominal[p.mouth]));
      // Stress the loud syllables with the head, like someone on a call.
      if (this.idle) p.pitch -= 2.4 * level * level;
    } else this.lip = 0;
    // Hair hangs back from the way its root is moving.
    const pull = jump ? 0 : 0.0085 * this.velocity.roll - 0.0055 * this.velocity.yaw;
    p.fringe += pull * 0.6;
    p.locks += pull;
    p.rear += pull * 0.85;
    for (const k of keys) {
      const value = limit(k, p[k]);
      if (jump || k === 'mouth' || k === 'brow' || k === 'gesture') {
        this.pose[k] = value;
        this.velocity[k] = 0;
        continue;
      }
      const strand = strands[k];
      if (strand) {
        const [rate, damping] = strand, turn = rate * Math.sqrt(1 - damping * damping);
        const x = this.pose[k] - value, v = this.velocity[k];
        const decay = Math.exp(-rate * damping * dt), c = Math.cos(turn * dt), s = Math.sin(turn * dt) / turn;
        this.pose[k] = limit(k, value + decay * (x * c + (v + rate * damping * x) * s));
        this.velocity[k] = decay * (v * c - (rate * damping * v + rate * rate * x) * s);
        continue;
      }
      const rate = k === 'eye' ? 95 : k === 'gazeX' || k === 'gazeY' ? 55 :
        this.swapping && (k === 'wave' || k === 'specialHand') ? 44 : 27;
      // Closed-form critically damped spring, independent of refresh rate.
      const error = this.pose[k] - value,
        impulse = this.velocity[k] + rate * error,
        decay = Math.exp(-rate * dt);
      this.pose[k] = limit(k, value + (error + impulse * dt) * decay);
      this.velocity[k] = (this.velocity[k] - rate * impulse * dt) * decay;
    }
    return this.pose;
  }
}
