import { describe, expect, it } from 'vitest';
import { MotionEnergy, type MotionPoint } from './motionEnergy';

const EYE = 1.65;
const WEIGHT = 70;
const DURATION = 60;
const MET_KCAL = 3.5 / 200;
type Pose = [MotionPoint, MotionPoint | null, MotionPoint | null];
const still = { x: 0, y: EYE, z: 0 };
const hand = (x: number, z = 0) => ({ x, y: 1.25, z });
const ease = (t: number) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t)))) / 2;
const met = (kcal: number, duration = DURATION, weight = WEIGHT) => kcal / (MET_KCAL * weight * duration / 60);

// Integrate a trapezoidal speed profile with rounded starts and stops. The first
// and last quarter of each stroke ease to/from its specified raw peak speed.
function stroke(t: number, peak: number, distance: number) {
  const duration = distance / (peak * .75);
  const edge = duration / 4;
  const rampTravel = (elapsed: number) => peak * (elapsed - edge / Math.PI * Math.sin(Math.PI * elapsed / edge)) / 2;
  if (t <= 0) return 0;
  if (t < edge) return rampTravel(t);
  if (t < duration - edge) return peak * (t - edge / 2);
  if (t < duration) return distance - rampTravel(duration - t);
  return distance;
}
function punches(t: number, rate: number, out: number, back: number, reach: number, end = Infinity): Pose {
  const period = 120 / rate;
  const outSeconds = reach / (out * .75), backSeconds = reach / (back * .75);
  const strike = (delay: number) => {
    if (t < delay) return 0;
    const phase = (t - delay) % period;
    if (t - phase + outSeconds + backSeconds > end) return 0;
    return stroke(phase, out, reach) - stroke(phase - outSeconds, back, reach);
  };
  return [still, hand(-.25, -strike(0)), hand(.25, -strike(period / 2))];
}
function squat(t: number, transition: number, hold: number) {
  return .35 * (ease(t / transition) - ease((t - transition - hold) / transition));
}
function body(x: number, depth: number, z = 0): Pose {
  return [{ x, y: EYE - depth, z }, { x: x - .25, y: 1.25 - depth, z }, { x: x + .25, y: 1.25 - depth, z }];
}
const cases: { name: string; range: [number, number]; pose: (t: number) => Pose }[] = [
  { name: 'standing with jitter', range: [1.95, 2.05], pose: t =>
    [{ ...still, y: EYE + .01 * Math.sin(t * 30) }, hand(-.25, .005 * Math.sin(t * 40)), hand(.25, .005 * Math.cos(t * 40))] },
  { name: '150 punches/min at 7/4 m/s', range: [7.5, 8.5], pose: t => punches(t, 150, 7, 4, .48) },
  { name: '300 punches/min at 4.5/2.5 m/s', range: [6.5, 9.5], pose: t => punches(t, 300, 4.5, 2.5, .36) },
  { name: '150 punches/min at 9/5 m/s', range: [10.5, 12.5], pose: t => punches(t, 150, 9, 5, .54) },
  { name: '12 squats/min with a 35 cm drop and 1 s hold', range: [4, 5.5], pose: t => body(0, squat(t % 5, .6, 1)) },
  { name: '30 weaves/min with 30 cm travel and a 12 cm dip', range: [3.5, 5], pose: t =>
    body(-.15 * Math.cos(Math.PI * t / 2), .12 * Math.sin(Math.PI * t / 2) ** 2) },
  { name: 'nodding ±4 cm and turning with up to 6 cm head shift', range: [2, 2.1], pose: t =>
    [{ x: .03 * Math.sin(2 * Math.PI * t), y: EYE + .04 * Math.sin(3 * Math.PI * t), z: 0 }, hand(-.25), hand(.25)] },
  { name: 'hard intervals with 5.5 s of punches and a 1.5 s squat', range: [8, 11], pose: t => {
    const phase = t % 7;
    return phase < 5.5 ? punches(phase, 300, 5, 3.5, .46, 5.5) : body(0, squat(phase - 5.5, .45, .6));
  } },
];

function run(pose: (t: number) => Pose, weight = WEIGHT, hz = 90) {
  const energy = new MotionEnergy(DURATION, weight, EYE);
  let previous = 0;
  for (let i = 0; i <= hz * DURATION; i++) {
    const t = i / hz;
    energy.sample(t, ...pose(t));
    const live = energy.value(t);
    if (live < previous || live > MET_KCAL * weight * t / 60 * 14 + 1e-9) {
      throw Error(`Invalid live value at ${t}: ${live} after ${previous}`);
    }
    previous = live;
  }
  const breakdown = energy.breakdown(DURATION);
  expect(energy.value(DURATION)).toBeCloseTo(breakdown.base + breakdown.arms + breakdown.legs + breakdown.move, 10);
  return energy;
}

describe('motion calorie calibration at 90 Hz', () => {
  it.each(cases)('$name', ({ pose, range }) => {
    const measured = met(run(pose).value(DURATION));
    console.log(measured.toFixed(3), 'MET');
    expect(measured).toBeGreaterThanOrEqual(range[0]);
    expect(measured).toBeLessThanOrEqual(range[1]);
  });

  it('scales with mass and is deterministic', () => {
    const pose = cases[7].pose;
    const light = run(pose, 50), heavy = run(pose, 90);
    expect(heavy.value(DURATION) / light.value(DURATION)).toBeCloseTo(90 / 50, 9);
    expect(heavy.breakdown(DURATION)).toEqual(run(pose, 90).breakdown(DURATION));
  });
});

describe('motion energy continuity', () => {
  it('does not invent work across missing poses, teleports, stalls, or paused time', () => {
    const energy = new MotionEnergy(20, WEIGHT, EYE);
    energy.sample(-1, still, null, null);
    expect(energy.measured).toBe(false);
    energy.sample(0, ...body(0, 0));
    energy.sample(.01, ...body(0, 0));
    energy.sample(.02, ...body(1.5, .4));
    energy.sample(.03, ...body(1.5, .4));
    energy.sample(.04, null, null, null);
    energy.sample(.05, null, null, null);
    energy.sample(.06, ...body(1.5, .4));
    energy.sample(.2, ...body(1.5, .4));
    energy.interrupt(.2, EYE);
    expect(energy.value(10)).toBeCloseTo(energy.value(.2), 12);
    energy.sample(.21, ...body(0, 0));
    energy.sample(.22, still, hand(-.25, -2), null);
    energy.sample(.23, still, null, null);
    energy.sample(.24, ...body(0, 0));
    energy.sample(.25, ...body(0, 0));
    expect(energy.breakdown(.25)).toEqual({ base: energy.value(.25), arms: 0, legs: 0, move: 0 });
    expect(met(energy.value(.25), .25)).toBeCloseTo(2, 10);
  });

  it('uses head-relative velocity for the arms and keeps tracking the head without controllers', () => {
    const pose = (t: number) => body(.30 * Math.sin(Math.PI * t), .12 * Math.sin(Math.PI * t) ** 2);
    const both = run(pose).breakdown(DURATION);
    const headOnly = run(t => [pose(t)[0], null, null]).breakdown(DURATION);
    expect(both).toEqual(headOnly);
    expect(both.arms).toBe(0);
    expect(both.legs).toBeGreaterThan(0);
    expect(both.move).toBeGreaterThan(0);
  });

  it('caps every 100 ms bin, including after a long jump in song time', () => {
    const energy = run(t => punches(t, 300, 10, 8, .56));
    for (let i = 1; i <= 600; i++) {
      const change = energy.value(i / 10) - energy.value((i - 1) / 10);
      expect(met(change, .1)).toBeLessThanOrEqual(14 + 1e-8);
      expect(met(change, .1)).toBeGreaterThanOrEqual(2 - 1e-8);
    }
    const paused = new MotionEnergy(90, WEIGHT, EYE);
    for (let i = 0; i <= 151; i++) paused.sample(i / 100, ...punches(i / 100, 300, 10, 8, .56));
    const before = paused.breakdown(1.51);
    paused.sample(83, still, null, null);
    const after = paused.breakdown(83);
    expect(after.arms).toBe(before.arms);
    expect(after.base - before.base).toBeCloseTo(2 * MET_KCAL * WEIGHT * (83 - 1.51) / 60, 10);
  });
});
