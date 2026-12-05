import { bodyEnd } from '../../game/bodyJudge';
import { LEAD_IN_SECONDS, readChart, withoutSwordArcs } from '../../game/chart';
import { cutAxes, SWORD_LANE, SWORD_ROW } from '../../game/swordLayout';
import type { Hand, SlashNote, SwordChart } from '../../game/types';
import { chartStats } from '../../records/chartStats';
import { burstViolation } from '../ruleLimits';
import { resolveSwordLimits, ruleDefaults, type Settings } from '../settings';
import type { MusicalRest } from '../musicalRests';
import { inSpan } from '../swordScore';
import { armsClear, armWindow, bladeClear, handReaches, reversalAngle, targetsApart, turnAngle, turnsBack } from '../swordMotion';

/**
 * The play rules our generated sword charts are tested against
 * (src/chartgen/swordChart.test.ts "손·공간·부하·회복 규칙"), as a list of
 * violations. The generator's style quotas — share of doubles, lane, row and
 * direction mix, pattern variety and alternating double angles — are not play
 * rules and are reported separately because an imported chart keeps the mapper's.
 */
export function swordRuleViolations(c: SwordChart & { musicalRests?: MusicalRest[] }, s: Pick<Settings, 'sword' | 'rests'>,
  crossAllowed: (t: number) => boolean = () => c.difficulty.id === 'hard') {
  const errors: string[] = [];
  const fail = (rule: string, t?: number) => errors.push(t === undefined ? rule : `${rule} @ ${t.toFixed(3)}`);
  try {
    readChart(c);
    c = withoutSwordArcs(c);
  } catch (e) {
    fail('readChart: ' + (e as Error).message);
  }
  const d = c.difficulty.id;
  const limits = resolveSwordLimits(s, d);
  const notes = c.notes.filter((n): n is SlashNote => n.k === 'slash');
  const bodies = c.notes.filter((n) => n.k !== 'slash');
  if (c.notes.length && c.notes[0].t < LEAD_IN_SECONDS) fail('첫 5초', c.notes[0].t);
  const last: Partial<Record<Hand, SlashNote>> = {};
  for (const [i, n] of notes.entries()) {
    const p = last[n.hand],
      other = notes[i - 1];
    if (!handReaches(n.hand, n.col)) fail('반대쪽 레인 한도', n.t);
    if (p) {
      const dt = n.t - p.t,
        [x, y] = cutAxes[p.dir],
        [u, v] = cutAxes[n.dir];
      if (Math.hypot(SWORD_LANE * (n.col - p.col - 0.5 * (x + u)), SWORD_ROW * (n.row - p.row - 0.5 * (y + v))) > 0.140001 + 2.8 * dt)
        fail('칼 도달 거리', n.t);
      if (dt < limits.sameHandGap - 1e-6) fail('같은 손 간격', n.t);
      if (!turnsBack(p, n)) fail('되받아치기(R1)', n.t);
    }
    if (other?.t === n.t) {
      const [l, r] = other.col <= n.col ? [other, n] : [n, other];
      if (n.hand === other.hand || !bladeClear(l, r)) fail('양손 동시 칼 간격', n.t);
    } else if (other && n.t - other.t < limits.gap - 1e-6) fail('최소 간격', n.t);
    for (let j = i - 1; j >= 0 && n.t - notes[j].t < armWindow - 1e-9; j--) {
      const o = notes[j];
      if (!armsClear(o, n, crossAllowed(n.t))) fail('팔 꼬임(R2)', n.t);
      if (!targetsApart(o, n)) fail('과녁 겹침', n.t);
    }
    for (const b of bodies) {
      if (b.k === 'squat' && n.t >= b.t && n.t <= bodyEnd(b)) {
        if (n.row >= 2 || !['L', 'R', 'any'].includes(n.dir)) fail('스쿼트 중 베기', n.t);
      } else if (b.k !== 'squat' && n.t >= b.t - 0.35 && n.t <= bodyEnd(b) + 0.35) {
        if (Math.sign(n.col) !== ((b.k === 'step' ? b.side === 'L' : b.dir === 'RL') ? -1 : 1)) fail('피하는 쪽 베기', n.t);
      }
    }
    last[n.hand] = n;
  }
  if (limits.notes15s)
    for (let i = 0; i + limits.notes15s < c.notes.length; i++)
      if (c.notes[i + limits.notes15s].t - c.notes[i].t < 15 - 1e-6) { fail('15초 노트 상한', c.notes[i].t); break; }
  if (limits.burst) {
    const times = notes.filter((n, i) => !i || notes[i - 1].t !== n.t);
    const burst = burstViolation(times, { ...limits, punchGap: limits.gap });
    if (burst) fail('연타 뒤 숨 고르기', times[burst.start].t);
  }
  const density = { ...ruleDefaults.rests[d], ...s.rests?.[d] }.density;
  for (const r of c.musicalRests ?? []) {
    if (!bodies.some((n) => inSpan(n.t, r))) fail('쉬는 구간 몸 동작', r.start);
    if (notes.filter((n) => inSpan(n.t, r)).length > Math.ceil((r.end - r.start) * density)) fail('쉬는 구간 밀도', r.start);
  }
  const stats = chartStats(c);
  if (stats.peakHPM !== c.difficulty.peakHPM || Math.abs(stats.avgHPM - c.difficulty.avgHPM) > 0.00501) fail('통계 값');
  return errors;
}

/** Style measures our generator targets but an imported chart is not held to. */
export function swordStyle(c: SwordChart) {
  const notes = withoutSwordArcs(c).notes.filter((n): n is SlashNote => n.k === 'slash');
  let pairs = 0,
    repeatedAngles = 0,
    previous = '';
  for (const [i, n] of notes.entries())
    if (notes[i - 1]?.t === n.t) {
      pairs++;
      const angle = notes[i - 1].dir + '/' + n.dir;
      if (angle === previous) repeatedAngles++;
      previous = angle;
    }
  return { doubles: (pairs * 2) / Math.max(1, notes.length), repeatedAngles };
}

/**
 * The swing measures behind R1–R3 for one chart: per-hand consecutive pairs (free cuts
 * carry no direction), reversals, repeats after a rest, crossed
 * and overlapping pairs.
 */
export function swordMotionStats(c: SwordChart, crossAllowed: (t: number) => boolean = () => false) {
  const notes = withoutSwordArcs(c).notes.filter((n): n is SlashNote => n.k === 'slash');
  const last: Partial<Record<Hand, SlashNote>> = {};
  let pairs = 0, reversals = 0, sideways = 0, restRepeats = 0, r1 = 0, free = 0;
  let crossed = 0, crossedOutside = 0, overlaps = 0;
  for (const [i, n] of notes.entries()) {
    const p = last[n.hand];
    last[n.hand] = n;
    for (let j = i - 1; j >= 0 && n.t - notes[j].t < armWindow - 1e-9; j--) {
      const o = notes[j];
      if (o.hand !== n.hand) {
        const [l, r] = o.hand === 'L' ? [o, n] : [n, o];
        if (l.col > r.col) {
          crossed++;
          if (!crossAllowed(n.t) || !armsClear(o, n, true)) crossedOutside++;
        }
      }
      if (!targetsApart(o, n)) overlaps++;
    }
    if (!p) continue;
    const angle = turnAngle(p.dir, n.dir);
    if (angle === undefined) { free++; continue; }
    pairs++;
    if (angle >= reversalAngle - 1e-6) reversals++;
    else if (angle >= 90 - 1e-6) sideways++;
    else if (turnsBack(p, n)) restRepeats++;
    else r1++;
  }
  return { cuts: notes.length, pairs, reversals, sideways, restRepeats, r1, free, crossed, crossedOutside, overlaps };
}
