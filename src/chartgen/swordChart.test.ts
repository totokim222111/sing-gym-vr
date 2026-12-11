import { describe, expect, it } from 'vitest';
import { bodyEnd, createBodyPose } from '../game/bodyJudge';
import { readChart } from '../game/chart';
import { GameEngine } from '../game/engine';
import { GameEvents } from '../game/events';
import { cutAxes, SWORD_LANE, SWORD_ROW } from '../game/swordLayout';
import type { Hand, SlashNote } from '../game/types';
import { beatGrid, type Analysis } from './analysis';
import { generate } from './generate';
import { levels, minBodyRate, resolveSwordLimits, ruleDefaults } from './settings';
import { generateSwordSet, type GeneratedSword } from './swordChart';
import { flows, handRest, reachable, bladeClear } from './swordMotion';
import { burstViolation } from './ruleLimits';
import { inSpan, swordTiming } from './swordScore';

const settings = {
  ...ruleDefaults,
  id: 'sword-property',
  title: '합성 박자',
  audio: 'audio.ogg',
  bpm: 120,
  offset: 0,
};
const roll = Array.from({ length: 40 }, (_, i) => 12 + i * 0.125);
function fixture(): Analysis {
  const duration = 120,
    end = 114;
  const times = [...beatGrid(end, 120, 0).filter((t) => t < 11.75 || t >= 17.5), ...roll].sort(
    (a, b) => a - b,
  );
  const energy = Array.from({ length: duration * 10 }, (_, i) => (i < 100 || i >= end * 10 ? 0.02 : 0.8));
  return {
    duration,
    bpm: 120,
    offset: 0,
    rawTrackerBPM: 120,
    hopSeconds: 0.1,
    energy,
    sections: [],
    beats: beatGrid(duration, 120, 0),
    trackedBeats: [],
    waveform: [],
    onsetBands: { low: [], mid: [], high: [] },
    loudness: {
      db: energy.map((v) => 20 * Math.log10(v)),
      step: 0.1,
      reference: 20 * Math.log10(0.8),
      effectiveEnd: end,
    },
    stems: {
      levels: { drums: energy, other: [], vocals: [], bass: [] },
      events: {
        vocals: [],
        other: [],
        bass: [],
        drums: times.map((t) => ({ t, strength: 1, voice: 'snare' })),
      },
      bars: [],
      holds: [],
    },
  };
}
const a = fixture(),
  boxing = generate(a, settings);
function autoplay(c: GeneratedSword) {
  const engine = new GameEngine(
    c,
    { mode: 'sword', height: 170, weight: 65, maxSpeed: 5, reach: 0.7, offsetMs: 0 },
    new GameEvents(),
  );
  const pose = createBodyPose();
  for (let frame = 0; frame < (c.duration + 2) * 72; frame++) {
    const time = frame / 72;
    engine.advance(time, time, true, (i) => {
      const n = c.notes[i];
      if (n.k === 'slash') engine.syntheticCut(i, n.hand, time);
    });
    engine.advanceBodies(time, time, pose, true);
  }
  expect(engine.stats.counts.PERFECT).toBe(c.notes.length);
  expect(engine.stats.counts.MISS).toBe(0);
}

describe('음악 기반 듀얼 소드', () => {
  it('소드 설정을 바꿔도 복싱 채보 직렬화가 동일하다',()=>{
    const {sword,...legacy}=settings;
    expect(JSON.stringify(generate(a,legacy))).toEqual(JSON.stringify(boxing));
  });
  it('같은 방향 되풀이는 1.5초 쉰 뒤에만, 도달 한계, 마주 보는 검의 간격을 구분한다', () => {
    const n: SlashNote = { t: 8, b: 16, k: 'slash', hand: 'L', col: -1, row: 1, dir: 'R' };
    for (const d of levels) {
      const limits = resolveSwordLimits(settings, d);
      // The per-level same-direction reset is replaced by the back-and-forth rule (R1).
      expect(flows(n, { ...n, t: n.t + handRest - 0.001 }, limits)).toBe(false);
      expect(flows(n, { ...n, t: n.t + handRest }, limits)).toBe(true);
      expect(flows(n, { ...n, t: n.t + limits.sameHandGap, dir: 'L' }, limits)).toBe(true);
    }
    expect(reachable(n, { ...n, t: 8.1, col: 1, row: 2, dir: 'L' })).toBe(false);
    expect(bladeClear(n, { ...n, hand: 'R', col: 0, dir: 'L' })).toBe(false);
    expect(bladeClear(n, { ...n, hand: 'R', col: 1, dir: 'L' })).toBe(true);
  });
  it('스튜디오와 명령줄의 방향·동시 타격·밀도 설정을 적용한다', () => {
    const set = generateSwordSet(
      a,
      { ...settings, sword: { hard: { patterns: 'cardinal', doubles: 0, notes15s: 26 } } },
      boxing,
    );
    const chart = set.hard,
      cuts = chart.notes.filter((n) => n.k === 'slash');
    expect(cuts.every((n) => ['U', 'D', 'L', 'R', 'any'].includes(n.dir) && !n.arc)).toBe(true);
    expect(cuts.every((n, i) => !i || n.t !== cuts[i - 1].t)).toBe(true);
    expect(
      chart.notes.every((n, i) => !chart.notes[i + 26] || chart.notes[i + 26].t - n.t >= 15 - 1e-6),
    ).toBe(true);
  });
  it.each([0, 1, 17, 42, 91])('시드 %i의 손·공간·부하·회복 규칙', (seed) => {
    const s = { ...settings, seed },
      set = generateSwordSet(a, s, boxing);
    let prevCuts = 0,
      prevBodies = 0;
    for (const d of levels) {
      const c = set[d],
        limits = resolveSwordLimits(s, d),
        notes = c.notes.filter((n) => n.k === 'slash');
      const bodies = c.notes.filter((n) => n.k !== 'slash');
      expect(c.notes.some((n) => 'arc' in n)).toBe(false);
      expect(readChart(c)).toEqual(c);
      expect(c.notes[0].t).toBeGreaterThanOrEqual(5);
      expect(c.notes.every((n) => n.t >= 9.9 && (n.k === 'slash' ? n.t : bodyEnd(n)) <= 114)).toBe(true);
      expect(notes.length).toBeGreaterThanOrEqual(Math.ceil(1.35 * prevCuts));
      prevCuts = notes.length;
      expect(bodies.length).toBeGreaterThanOrEqual(Math.max(prevBodies, minBodyRate[d] * 2));
      prevBodies = bodies.length;
      const last: Partial<Record<Hand, SlashNote>> = {};
      let doubleAngle = '',
        pairs = 0;
      for (const [i, n] of notes.entries()) {
        const p = last[n.hand],
          other = notes[i - 1];
        expect(n.col * (n.hand === 'L' ? -1 : 1)).toBeGreaterThanOrEqual(-1);
        if (p) {
          const dt = n.t - p.t,
            [x, y] = cutAxes[p.dir],
            [u, v] = cutAxes[n.dir];
          expect(
            Math.hypot(SWORD_LANE * (n.col - p.col - 0.5 * (x + u)), SWORD_ROW * (n.row - p.row - 0.5 * (y + v))),
          ).toBeLessThanOrEqual(0.140001 + 2.8 * dt);
          expect(dt).toBeGreaterThanOrEqual(limits.sameHandGap - 0.000001);
          if (dt < limits.reset - 0.000001) expect(x * u + y * v).toBeLessThanOrEqual(0.000001);
        }
        if (other?.t === n.t) {
          expect(n.hand).not.toBe(other.hand);
          const [l, r] = other.col <= n.col ? [other, n] : [n, other];
          expect(r.row !== l.row || r.col - l.col >= (cutAxes[l.dir][0] > cutAxes[r.dir][0] ? 2 : 1)).toBe(
            true,
          );
          const angle = other.dir + '/' + n.dir;
          expect(angle).not.toBe(doubleAngle);
          doubleAngle = angle;
          pairs++;
        } else if (other) expect(n.t - other.t).toBeGreaterThanOrEqual(limits.gap - 1e-6);
        for (const b of bodies) {
          if (b.k === 'squat' && n.t >= b.t && n.t <= bodyEnd(b)) {
            expect(n.row).toBeLessThan(2);
            expect(['L', 'R', 'any']).toContain(n.dir);
          } else if (b.k !== 'squat' && n.t >= b.t - 0.35 && n.t <= bodyEnd(b) + 0.35) {
            expect(Math.sign(n.col)).toBe((b.k === 'step' ? b.side === 'L' : b.dir === 'RL') ? -1 : 1);
          }
        }
        last[n.hand] = n;
      }
      const share = (pairs * 2) / notes.length;
      expect(share).toBeGreaterThanOrEqual({ easy: 0.05, normal: 0.1, hard: 0.15 }[d]);
      expect(share).toBeLessThanOrEqual({ easy: 0.15, normal: 0.25, hard: 0.3 }[d]);
      expect(notes.filter((n) => Math.abs(n.col) === 2).length / notes.length).toBeGreaterThanOrEqual(0.25);
      for (const row of [0, 1, 2])
        expect(notes.filter((n) => n.row === row).length / notes.length).toBeGreaterThanOrEqual(0.2);
      if (d !== 'easy')
        for (const dir of Object.keys(cutAxes))
          expect(notes.filter((n) => n.dir === dir).length / notes.length).toBeLessThanOrEqual(0.3);
      if (limits.notes15s)
        expect(
          c.notes.every(
            (n, i) => !c.notes[i + limits.notes15s] || c.notes[i + limits.notes15s].t - n.t >= 15 - 1e-6,
          ),
        ).toBe(true);
      if (limits.burst)
        expect(
          burstViolation(
            notes.filter((n, i) => !i || notes[i - 1].t !== n.t),
            { ...limits, punchGap: limits.gap },
          ),
        ).toBeUndefined();
      for (const r of c.musicalRests) {
        expect(bodies.some((n) => inSpan(n.t, r))).toBe(true);
        expect(notes.filter((n) => inSpan(n.t, r)).length).toBeLessThanOrEqual(
          Math.ceil((r.end - r.start) * s.rests[d].density),
        );
      }
      expect(
        c.phrases.some(
          (p, i, ps) =>
            p.family !== 'rolls' && ps[i - 1]?.family === p.family && ps[i - 2]?.family === p.family,
        ),
      ).toBe(false);
      for (const t of [5, ...c.phrases.map((p) => p.end)])
        if (t + 60 <= 114)
          expect(
            new Set(c.phrases.filter((p) => p.start < t + 60 && p.end > t).map((p) => p.family)).size,
          ).toBeGreaterThanOrEqual(4);
      if (seed === 0) autoplay(c);
    }
    expect(roll.filter((t) => set.hard.notes.some((n) => n.k === 'slash' && n.t === t))).toEqual(roll);
    if (seed === 0) expect(generateSwordSet(a, s, boxing)).toEqual(set);
  });
});

describe('두 모드의 리듬 기준', () => {
  it('합성 격자만 허용 범위 안에서 음악에 맞추고 연주 시점과 먼 격자는 그대로 둔다', () => {
    const band = Array.from({ length: 800 }, (_, i) => i === 623 ? 1 : 0);
    const timing = swordTiming({ ...fixture(), onsetBands: { low: band, mid: band, high: band }, hopSeconds: .01 });
    expect(timing(6.2, .5, 12).t).toBeCloseTo(6.23, 6);
    expect(timing(6.2, .5).t).toBe(6.2);
    expect(timing(6.2, .5).accent).toBeGreaterThan(0);
    expect(timing(6.2, .5, 12.25).t).toBeLessThan(6.23);
    expect(timing(6.4, .5, 13)).toEqual({ t: 6.4, accent: 0 });
    expect(swordTiming(fixture())(6.2, .5, 12)).toEqual({ t: 6.2, accent: 0 });
  });
});
