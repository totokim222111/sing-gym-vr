import { describe, expect, it } from 'vitest';
import { FLIGHT_LEAD, flightDistance, noteApproach, RUSH_DISTANCE, swordApproach } from './trajectory';
import { swordSpeedAt } from './punchSpeed';
import type { SlashNote } from './types';

describe('듀얼 소드 비행', () => {
  it('빽빽한 채보일수록 빠르게, 정해진 범위 안에서 난다', () => {
    const speeds = [0, 60, 110, 230, 330, 900].map(swordSpeedAt);
    expect(speeds.slice(1)).toEqual([...speeds.slice(1)].sort((a, b) => a - b));
    for (const speed of speeds) { expect(speed).toBeGreaterThanOrEqual(9.5); expect(speed).toBeLessThanOrEqual(16); }
    expect(swordSpeedAt(undefined)).toBeCloseTo(11.1, 9);
  });
  it('멀리서 빠르게 다가와 마지막 구간은 일정한 속도로 온다', () => {
    for (const speed of [9.5, 11.3, 14.6, 16]) {
      const approach = swordApproach(speed, FLIGHT_LEAD)!;
      // Steady flight inside the last settle seconds: judging and dodging see a constant speed.
      for (const ahead of [-.3, 0, .2, approach.settle]) expect(flightDistance(ahead, speed, approach)).toBeCloseTo(ahead * speed, 9);
      expect(approach.settle * speed).toBeGreaterThan(9.5);
      expect(approach.settle * speed).toBeLessThan(12);
      expect(flightDistance(FLIGHT_LEAD, speed, approach)).toBeCloseTo(RUSH_DISTANCE, 9);
      // No jump in place or in speed where the rush ends, and targets never overtake one another.
      const rate = (t: number) => (flightDistance(t + 1e-4, speed, approach) - flightDistance(t, speed, approach)) / 1e-4;
      expect(rate(approach.settle)).toBeCloseTo(speed, 1);
      let previous = 0;
      for (let ahead = .02; ahead < FLIGHT_LEAD; ahead += .02) {
        const distance = flightDistance(ahead, speed, approach);
        expect(distance).toBeGreaterThan(previous);
        previous = distance;
      }
    }
  });
  it('첫 노트들은 노래가 시작할 때 이미 날아오고 있다', () => {
    const notes: SlashNote[] = [5, 5.4, 6].map((t) => ({ t, b: t, k: 'slash', hand: 'L', col: -1, row: 0, dir: 'D' }));
    const speed = 14.6, usual = swordApproach(speed, FLIGHT_LEAD);
    const far = flightDistance(5, speed, noteApproach(notes, 0, FLIGHT_LEAD, speed, usual));
    expect(far).toBeGreaterThanOrEqual(RUSH_DISTANCE);
    expect(far).toBeLessThan(80);
    expect(noteApproach(notes, 2, FLIGHT_LEAD, speed, usual)).toBe(usual);
    // The later target stays behind the opening one all the way.
    for (let t = 3; t < 5; t += .05)
      expect(flightDistance(6 - t, speed, usual)).toBeGreaterThan(flightDistance(5 - t, speed, noteApproach(notes, 0, FLIGHT_LEAD, speed, usual)));
  });
});
