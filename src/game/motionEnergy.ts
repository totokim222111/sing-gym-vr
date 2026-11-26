export type MotionPoint = { readonly x: number; readonly y: number; readonly z: number };
export type CalorieBreakdown = { base: number; arms: number; legs: number; move: number };

// Duration of one calorie integration bin, in seconds.
const BIN_SECONDS = 0.1;
// A longer interval can supply elapsed time but cannot supply velocity.
const MAX_FRAME_SECONDS = 0.1;
// Numerical tolerance for sample times at bin boundaries.
const TIME_EPSILON = 1e-9;
// Largest plausible displacement between consecutive tracked positions, in meters.
const TRACKING_JUMP = 1;
// Body mass used when the profile has no weight, in kilograms.
export const DEFAULT_CALORIE_WEIGHT = 65;
// Energy in one food calorie, in joules.
const JOULES_PER_KCAL = 4184;
// Oxygen-to-energy convention for one MET, in kcal per kilogram per minute.
const KCAL_PER_MET_MINUTE_KG = 3.5 / 200;
// Number of seconds per minute for the MET-to-power conversion.
const SECONDS_PER_MINUTE = 60;
// Standing and holding a guard while the song is active.
const BASE_MET = 2;
// Maximum metabolic rate per bin, including the base.
const MAX_MET = 14;
// Gravity in meters per second squared.
const GRAVITY = 9.81;
// Effective moving mass of one arm as a fraction of body mass.
const ARM_MASS_FRACTION = 0.025;
// Effective moving trunk mass as a fraction of body mass.
const TRUNK_MASS_FRACTION = 0.40;
// The one-half coefficient in kinetic energy.
const KINETIC_ENERGY_FACTOR = 0.5;
// Mechanical-to-metabolic efficiency when increasing kinetic or potential energy.
const POSITIVE_EFFICIENCY = 0.25;
// Apparent efficiency of eccentric work when slowing or lowering.
const NEGATIVE_EFFICIENCY = 1.2;
// A first-order filter settles to about 95% in three time constants (50 ms for hands).
const HAND_FILTER_SECONDS = 0.05 / 3;
// A first-order filter settles to about 95% in 80 ms for horizontal head speed.
const TRUNK_FILTER_SECONDS = 0.08 / 3;
// Maximum filtered hand speed, in meters per second.
const HAND_SPEED_LIMIT = 12;
// Minimum filtered hand peak, in meters per second.
const HAND_MIN_PEAK = 1.5;
// Minimum rise from hand trough to peak, in meters per second.
const HAND_MIN_RISE = 1;
// Speed change that confirms a local maximum or minimum, in meters per second.
const SPEED_HYSTERESIS = 0.12;
// Minimum horizontal speed rise that can contribute trunk work, in meters per second.
const TRUNK_DEADBAND = 0.25;
// Minimum displacement from the start of a trunk stroke, in meters.
const TRUNK_MIN_TRAVEL = 0.08;
// Minimum height change from a turning point for a vertical excursion, in meters.
const VERTICAL_DEADBAND = 0.06;
// Vertical center-of-mass travel per meter of head travel.
const COM_TRAVEL_RATIO = 0.8;
// The standing reference settles upward in approximately half a second.
const STANDING_UP_SECONDS = 0.5 / 3;
// Time constant for slow downward adaptation of standing height.
const STANDING_DOWN_SECONDS = 30;
// Depth above which holding a low stance starts costing extra power, in meters.
const HOLD_DEADBAND = 0.05;
// Additional depth needed to reach full holding power, in meters.
const HOLD_DEPTH_RANGE = 0.30;
// Full holding power, in watts per kilogram.
const HOLD_WATTS_PER_KG = 3.5;
// Smooth confirmed work into power so a peak's frame does not determine which bin gets its work.
const WORK_RELEASE_SECONDS = 0.20;

const response = (dt: number, seconds: number) => -Math.expm1(-dt / seconds);
const validPoint = (p: MotionPoint | null): p is MotionPoint =>
  p !== null && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

class Position {
  x = 0;
  y = 0;
  z = 0;
  tracked = false;

  set(p: MotionPoint) {
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.tracked = true;
  }

  jumped(p: MotionPoint) {
    return Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z) > TRACKING_JUMP;
  }
}

class HandMotion {
  private readonly last = new Position();
  private speed = 0;
  private min = 0;
  private peak = 0;
  private descending = false;
  private needsSpeed = true;
  pending = 0;

  reset() {
    this.last.tracked = false;
    this.needsSpeed = true;
    this.pending = 0;
  }

  sample(p: MotionPoint | null, dt: number, hx: number, hy: number, hz: number, joulesPerSpeedSquared: number) {
    if (!validPoint(p)) {
      this.reset();
      return 0;
    }
    if (!this.last.tracked || this.last.jumped(p)) {
      this.reset();
      this.last.set(p);
      return 0;
    }
    const raw = Math.hypot(p.x - this.last.x - hx, p.y - this.last.y - hy, p.z - this.last.z - hz) / dt;
    this.last.set(p);
    if (this.needsSpeed) {
      this.min = this.peak = this.speed = Math.min(HAND_SPEED_LIMIT, raw);
      this.descending = false;
      this.needsSpeed = false;
      return 0;
    }
    const release = this.pending * response(dt, WORK_RELEASE_SECONDS);
    this.pending -= release;
    const speed = this.speed = Math.min(HAND_SPEED_LIMIT, this.speed + (raw - this.speed) * response(dt, HAND_FILTER_SECONDS));
    if (this.descending) {
      this.min = Math.min(this.min, speed);
      if (speed - this.min >= SPEED_HYSTERESIS) {
        this.peak = speed;
        this.descending = false;
      }
    } else {
      this.peak = Math.max(this.peak, speed);
      if (this.peak - speed >= SPEED_HYSTERESIS) {
        if (this.peak >= HAND_MIN_PEAK && this.peak - this.min >= HAND_MIN_RISE) {
          this.pending += joulesPerSpeedSquared * (this.peak ** 2 - this.min ** 2);
        }
        this.min = speed;
        this.descending = true;
      }
    }
    return release;
  }
}

class TrunkMotion {
  private speed = 0;
  private min = 0;
  private peak = 0;
  private end = 0;
  private startX = 0;
  private startZ = 0;
  private endX = 0;
  private endZ = 0;
  private travel = 0;
  private descending = false;
  private seeded = false;
  private pending = 0;

  reset() {
    this.seeded = false;
    this.pending = 0;
  }

  private start(speed: number, x: number, z: number) {
    this.min = this.peak = speed;
    this.startX = x;
    this.startZ = z;
    this.travel = 0;
    this.descending = false;
  }

  sample(x: number, z: number, dx: number, dz: number, dt: number, mechanicalFactor: number) {
    const raw = Math.hypot(dx, dz) / dt;
    if (!this.seeded) {
      this.start(this.speed = raw, x, z);
      this.seeded = true;
      return 0;
    }
    const release = this.pending * response(dt, WORK_RELEASE_SECONDS);
    this.pending -= release;
    const speed = this.speed += (raw - this.speed) * response(dt, TRUNK_FILTER_SECONDS);
    if (this.descending) {
      if (speed <= this.end) {
        this.end = speed;
        this.endX = x;
        this.endZ = z;
        this.travel = Math.max(this.travel, Math.hypot(x - this.startX, z - this.startZ));
      }
      if (speed - this.end >= SPEED_HYSTERESIS || speed <= SPEED_HYSTERESIS) {
        if (this.peak - this.min >= TRUNK_DEADBAND && this.travel >= TRUNK_MIN_TRAVEL) {
          this.pending += mechanicalFactor * (
            (this.peak ** 2 - this.min ** 2) / POSITIVE_EFFICIENCY +
            (this.peak ** 2 - this.end ** 2) / NEGATIVE_EFFICIENCY
          );
        }
        this.start(this.end, this.endX, this.endZ);
      }
    } else {
      if (speed <= this.min) this.start(speed, x, z);
      this.travel = Math.max(this.travel, Math.hypot(x - this.startX, z - this.startZ));
      this.peak = Math.max(this.peak, speed);
      if (this.peak - speed >= SPEED_HYSTERESIS) {
        this.end = speed;
        this.endX = x;
        this.endZ = z;
        this.descending = true;
      }
    }
    return release;
  }
}

/** Song-clock motion estimator. Pose samples are read synchronously and never retained. */
export class MotionEnergy {
  private readonly head = new Position();
  private readonly left = new HandMotion();
  private readonly right = new HandMotion();
  private readonly trunk = new TrunkMotion();
  private readonly baseWatts: number;
  private readonly maxExtraWatts: number;
  private readonly armFactor: number;
  private readonly trunkFactor: number;
  private readonly verticalFactor: number;
  private readonly holdWatts: number;
  private standing: number;
  private standingRising = false;
  private extreme = 0;
  private verticalDirection = 0;
  private pendingVertical = 0;
  private lastTime = 0;
  private lastFrameTime = 0;
  private hasPose = false;
  private knowsHeadReference = false;
  private bin = -1;
  private binSeconds = 0;
  private binEnd = 0;
  private arms = 0;
  private legs = 0;
  private move = 0;
  private readonly bins: Int32Array;
  private readonly armTotals: Float64Array;
  private readonly legTotals: Float64Array;
  private readonly moveTotals: Float64Array;
  private closed = 0;

  constructor(private readonly duration: number, weight: number, eyeHeight: number) {
    const mass = weight || DEFAULT_CALORIE_WEIGHT;
    const wattsPerMet = KCAL_PER_MET_MINUTE_KG * mass * JOULES_PER_KCAL / SECONDS_PER_MINUTE;
    this.baseWatts = BASE_MET * wattsPerMet;
    this.maxExtraWatts = (MAX_MET - BASE_MET) * wattsPerMet;
    this.armFactor = KINETIC_ENERGY_FACTOR * ARM_MASS_FRACTION * mass / POSITIVE_EFFICIENCY;
    this.trunkFactor = KINETIC_ENERGY_FACTOR * TRUNK_MASS_FRACTION * mass;
    this.verticalFactor = mass * GRAVITY * COM_TRAVEL_RATIO;
    this.holdWatts = HOLD_WATTS_PER_KG * mass;
    this.standing = eyeHeight;
    const size = Math.ceil(duration / BIN_SECONDS) + 1;
    this.bins = new Int32Array(size);
    this.armTotals = new Float64Array(size);
    this.legTotals = new Float64Array(size);
    this.moveTotals = new Float64Array(size);
  }

  get measured() { return this.hasPose; }
  get elapsed() { return this.lastTime; }

  /** Break continuity across a pause, tracking gap or reference-space reset. */
  interrupt(t: number, eyeHeight?: number) {
    this.lastTime = Math.max(this.lastTime, Math.min(t, this.duration));
    this.head.tracked = false;
    this.left.reset();
    this.right.reset();
    this.trunk.reset();
    this.verticalDirection = this.pendingVertical = 0;
    this.standingRising = false;
    if (eyeHeight !== undefined) {
      this.standing = eyeHeight;
      this.knowsHeadReference = false;
    }
  }

  // XR frame time gives sub-audio-block velocity timing while t stays on the paused song clock.
  sample(t: number, head: MotionPoint | null, left: MotionPoint | null, right: MotionPoint | null, frameTime = t) {
    if (t < 0 || !Number.isFinite(t) || this.lastTime >= this.duration || t < this.lastTime) return;
    const from = this.lastTime, end = Math.min(t, this.duration), songDt = t - from;
    const dt = frameTime - this.lastFrameTime;
    if (!validPoint(head)) {
      this.interrupt(end);
      return;
    }
    this.hasPose = true;
    const jumped = this.knowsHeadReference && this.head.jumped(head);
    if (!this.head.tracked || dt > MAX_FRAME_SECONDS + TIME_EPSILON ||
        songDt > MAX_FRAME_SECONDS + TIME_EPSILON || jumped) {
      // A vertical reference-space jump must not turn standing into a sustained squat.
      const eye = jumped ? this.standing + head.y - this.head.y : undefined;
      this.interrupt(end, eye);
      this.head.set(head);
      this.knowsHeadReference = true;
      this.extreme = head.y;
      this.lastFrameTime = frameTime;
      return;
    }
    if (dt <= TIME_EPSILON || songDt <= TIME_EPSILON) return;
    this.lastTime = end;
    this.lastFrameTime = frameTime;
    const dx = head.x - this.head.x, dy = head.y - this.head.y, dz = head.z - this.head.z;
    this.head.set(head);

    const arms = this.left.sample(left, dt, dx, dy, dz, this.armFactor) +
      this.right.sample(right, dt, dx, dy, dz, this.armFactor);
    const move = this.trunk.sample(head.x, head.z, dx, dz, dt, this.trunkFactor);
    const release = this.pendingVertical * response(dt, WORK_RELEASE_SECONDS);
    this.pendingVertical -= release;
    const travel = this.verticalTravel(head.y);
    this.pendingVertical += this.verticalFactor * Math.abs(travel) /
      (travel > 0 ? POSITIVE_EFFICIENCY : NEGATIVE_EFFICIENCY);
    const depth = this.standing - head.y;
    const hold = this.holdWatts * Math.max(0, Math.min(1, (depth - HOLD_DEADBAND) / HOLD_DEPTH_RANGE));
    if (depth < -VERTICAL_DEADBAND) this.standingRising = true;
    if (depth >= 0) this.standingRising = false;
    if (this.standingRising || depth > 0) {
      this.standing -= depth * response(dt, this.standingRising ? STANDING_UP_SECONDS : STANDING_DOWN_SECONDS);
    }
    this.add(from, end, songDt, arms, release + hold * songDt, move);
  }

  private verticalTravel(y: number) {
    const delta = y - this.extreme;
    if (delta * this.verticalDirection <= 0) {
      if (Math.abs(delta) <= VERTICAL_DEADBAND) return 0;
      // A nod can cross an 8 cm peak-to-peak range while staying in the standing band.
      if (Math.abs(y - this.standing) <= VERTICAL_DEADBAND &&
          Math.abs(this.extreme - this.standing) <= VERTICAL_DEADBAND) return 0;
      this.verticalDirection = Math.sign(delta);
    }
    this.extreme = y;
    return delta;
  }

  private add(from: number, end: number, dt: number, arms: number, legs: number, move: number) {
    while (from < end - TIME_EPSILON) {
      const bin = Math.floor((from + TIME_EPSILON) / BIN_SECONDS);
      const until = Math.min(end, (bin + 1) * BIN_SECONDS);
      if (bin !== this.bin) {
        if (this.bin >= 0) this.closeBin();
        this.bin = bin;
        this.binSeconds = 0;
      }
      const fraction = (until - from) / dt;
      this.binSeconds += until - from;
      this.binEnd = until;
      this.arms += arms * fraction;
      this.legs += legs * fraction;
      this.move += move * fraction;
      from = until;
    }
  }

  private closeBin() {
    const joules = this.arms + this.legs + this.move;
    if (joules === 0) return;
    const scale = this.binScale(joules, this.binSeconds);
    const i = ++this.closed;
    this.bins[i] = this.bin;
    this.armTotals[i] = this.armTotals[i - 1] + this.arms * scale;
    this.legTotals[i] = this.legTotals[i - 1] + this.legs * scale;
    this.moveTotals[i] = this.moveTotals[i - 1] + this.move * scale;
    this.arms = this.legs = this.move = 0;
  }

  private binScale(joules: number, seconds: number) {
    // Base is already above the 1 MET floor, so only the upper bound can trim work.
    return joules > 0 ? Math.min(1, this.maxExtraWatts * seconds / joules) : 1;
  }

  private channel(t: number, totals: Float64Array, open: number) {
    if (t >= this.bin * BIN_SECONDS) {
      const start = this.bin * BIN_SECONDS;
      const elapsed = t - start;
      const measured = this.binEnd - start;
      const slice = measured > 0 ? Math.min(1, elapsed / measured) : 0;
      const scale = this.binScale(this.arms + this.legs + this.move, this.binSeconds);
      return totals[this.closed] + open * slice * scale;
    }
    // Historical queries use sparse closed bins; the live path above is constant-time even after long gaps.
    let lo = 1, hi = this.closed + 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((this.bins[mid] + 1) * BIN_SECONDS <= t) lo = mid + 1;
      else hi = mid;
    }
    const before = totals[lo - 1];
    if (lo > this.closed) return before;
    const fraction = Math.max(0, t / BIN_SECONDS - this.bins[lo]);
    return before + (totals[lo] - before) * fraction;
  }

  value(duration: number) {
    const t = Math.max(0, Math.min(duration, this.lastTime));
    return (this.baseWatts * t + this.channel(t, this.armTotals, this.arms) +
      this.channel(t, this.legTotals, this.legs) + this.channel(t, this.moveTotals, this.move)) / JOULES_PER_KCAL;
  }

  breakdown(duration: number): CalorieBreakdown {
    const t = Math.max(0, Math.min(duration, this.lastTime));
    return {
      base: this.baseWatts * t / JOULES_PER_KCAL,
      arms: this.channel(t, this.armTotals, this.arms) / JOULES_PER_KCAL,
      legs: this.channel(t, this.legTotals, this.legs) / JOULES_PER_KCAL,
      move: this.channel(t, this.moveTotals, this.move) / JOULES_PER_KCAL,
    };
  }
}
