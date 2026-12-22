import { describe, expect, it } from 'vitest';
import { bodyEnd, createBodyPose } from '../game/bodyJudge';
import { readChart } from '../game/chart';
import { GameEngine } from '../game/engine';
import { GameEvents } from '../game/events';
import { cutAxes } from '../game/swordLayout';
import type { Hand, SlashNote } from '../game/types';
import { beatGrid, type Analysis } from './analysis';
import { generate } from './generate';
import { levels, minBodyRate, resolveSwordLimits, ruleDefaults } from './settings';
import { generateSwordSet, type GeneratedSword } from './swordChart';
import { bladeClear, bodyAllows, flows, handRest, inSight, reachable, sameSpot, sameSpotWindow, sameSwing } from './swordMotion';
import { isDown } from './swordFlow';
import { swordRuleViolations } from './beatsaver/validate';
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
    // From the outer left lane to the outer right one, against the swing: no blade gets there in 0.1 s.
    expect(reachable({ ...n, col: -2, dir: 'L' }, { ...n, t: 8.1, col: 2, row: 2, dir: 'R' })).toBe(false);
    expect(reachable({ ...n, row: 0, dir: 'D' }, { ...n, t: 8.25, row: 2, dir: 'U' })).toBe(true);
    // Neighbouring lanes, blades swinging towards each other. One free lane between them is enough.
    expect(bladeClear(n, { ...n, hand: 'R', col: 1, dir: 'L' })).toBe(false);
    expect(bladeClear(n, { ...n, hand: 'R', col: 2, dir: 'L' })).toBe(true);
    expect(bladeClear({ ...n, dir: 'L' }, { ...n, hand: 'R', col: 1, dir: 'R' })).toBe(true);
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
    expect(cuts.every((n, i) => !i || n.t !== cuts[i - 1].t || sameSwing(cuts[i - 1], n))).toBe(true);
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
      expect(notes.length).toBeGreaterThanOrEqual(Math.ceil(1.3 * prevCuts));
      prevCuts = notes.length;
      expect(bodies.length).toBeGreaterThanOrEqual(Math.max(prevBodies, minBodyRate[d] * 2));
      prevBodies = bodies.length;
      // Hands, reach, dodges, spacing, line of sight: the rules the importer is held to as well.
      expect(swordRuleViolations(c, s)).toEqual([]);
      const last: Partial<Record<Hand, SlashNote>> = {};
      let pairs = 0, same = 0, downs = 0, low = 0, strikes = 0;
      for (const [i, n] of notes.entries()) {
        const p = last[n.hand];
        last[n.hand] = n;
        expect(bodyAllows(n, bodies)).toBe(true);
        if (p && sameSwing(p, n)) {
          // A tower stands in the outer lane, one cell further along the swing.
          expect(d).toBe('hard');
          expect([Math.abs(n.col), n.col, Math.abs(n.row - p.row)]).toEqual([2, p.col, 1]);
          continue;
        }
        if (notes[i - 1]?.t !== n.t) strikes++;
        expect(inSight(n)).toBe(false);
        for (const o of notes) if (o.hand !== n.hand && o.t <= n.t && n.t - o.t < sameSpotWindow - 1e-6) expect(sameSpot(o, n)).toBe(false);
        const other = notes.find((o) => o.t === n.t && o.hand === 'L');
        if (n.hand === 'R' && other) {
          pairs++;
          if (isDown(other) === isDown(n)) same++;
        }
        if (isDown(n)) { downs++; if (n.row === 0) low++; }
      }
      // Both hands on one beat stay the accent, and mostly swing the same way.
      expect(pairs / strikes).toBeGreaterThanOrEqual({ easy: 0.01, normal: 0.02, hard: 0.03 }[d]);
      expect(pairs / strikes).toBeLessThanOrEqual({ easy: 0.09, normal: 0.14, hard: 0.18 }[d]);
      if (pairs > 7) expect(same / pairs).toBeGreaterThanOrEqual(0.45);
      // Down swings end low: their targets stand in the bottom row. Up swings reach over and beside them.
      expect(low / downs).toBeGreaterThanOrEqual(0.75);
      const share = (row: number) => notes.filter((n) => n.row === row).length / notes.length;
      expect(share(0)).toBeGreaterThanOrEqual(0.45);
      expect(share(0)).toBeLessThanOrEqual(0.8);
      expect(share(2)).toBeGreaterThanOrEqual(0.08);
      expect(notes.filter((n) => Math.abs(n.col) === 2).length / notes.length).toBeGreaterThanOrEqual(0.25);
      if (d !== 'easy')
        for (const dir of Object.keys(cutAxes))
          expect(notes.filter((n) => n.dir === dir).length / notes.length).toBeLessThanOrEqual(0.42);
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
