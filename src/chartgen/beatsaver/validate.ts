import { bodyEnd } from '../../game/bodyJudge';
import { LEAD_IN_SECONDS, readChart, withoutSwordArcs } from '../../game/chart';
import type { Hand, SlashNote, SwordChart } from '../../game/types';
import { chartStats } from '../../records/chartStats';
import { burstViolation } from '../ruleLimits';
import { resolveSwordLimits, ruleDefaults, type Settings } from '../settings';
import type { MusicalRest } from '../musicalRests';
import { inSpan } from '../swordScore';
import {
  armsClear, armWindow, bladeClear, bodyAllows, handReaches, handRest, inSight, reachable, reversalAngle, sameSpot, sameSpotWindow, sameSwing,
  targetsApart, turnAngle, turnsBack,
} from '../swordMotion';
import { isDown } from '../swordFlow';

/**
 * The play rules our generated sword charts are tested against
 * (src/chartgen/swordChart.test.ts "손·공간·부하·회복 규칙"), as a list of
 * violations. The generator's style quotas — share of doubles, lane, row and
 * direction mix, pattern variety and alternating double angles — are not play
 * rules and are reported separately because an imported chart keeps the mapper's.
 */
export function swordRuleViolations(c: SwordChart & { musicalRests?: MusicalRest[] }, s: Pick<Settings, 'sword' | 'rests'>) {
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
  let strike: SlashNote | undefined;
  for (const [i, n] of notes.entries()) {
    const p = last[n.hand];
    if (!handReaches(n.hand, n.col)) fail('반대쪽 레인 한도', n.t);
    if (!bodyAllows(n, bodies)) fail('몸 동작 중 베기', n.t);
    // A tower is one swing through two targets.
    const tower = p && sameSwing(p, n);
    if (inSight(n) && !tower) fail('시야 가림(R4)', n.t);
    if (p && !tower) {
      if (!reachable(p, n)) fail('칼 도달 거리', n.t);
      if (n.t - p.t < limits.sameHandGap - 1e-6) fail('같은 손 간격', n.t);
      if (!turnsBack(p, n)) fail('되받아치기(R1)', n.t);
    }
    if (strike?.t === n.t) {
      if (n.hand === strike.hand ? !tower : !bladeClear(strike, n)) fail('양손 동시 칼 간격', n.t);
    } else {
      if (strike && n.t - strike.t < limits.gap - 1e-6) fail('최소 간격', n.t);
      strike = n;
    }
    for (let j = i - 1; j >= 0 && n.t - notes[j].t < sameSpotWindow - 1e-9; j--) {
      const o = notes[j];
      if (o.hand !== n.hand && sameSpot(o, n)) fail('양손 같은 자리(R4)', n.t);
      if (n.t - o.t >= armWindow - 1e-9) continue;
      if (!armsClear(o, n)) fail('팔 꼬임(R2)', n.t);
      if (!targetsApart(o, n)) fail('과녁 겹침', n.t);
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
 * The swing measures behind R1–R4 for one chart: per-hand consecutive pairs (free cuts
 * carry no direction), reversals, repeats after a rest, crossed and overlapping pairs, both hands
 * on one spot, targets in the line of sight, and where the down swings stand.
 */
export function swordMotionStats(c: SwordChart) {
  const notes = withoutSwordArcs(c).notes.filter((n): n is SlashNote => n.k === 'slash');
  const last: Partial<Record<Hand, SlashNote>> = {};
  let pairs = 0, reversals = 0, sideways = 0, restRepeats = 0, r1 = 0, free = 0, flowing = 0, flowingReversals = 0;
  let crossed = 0, overlaps = 0, sameSpots = 0, blocked = 0, towers = 0;
  let downs = 0, lowDowns = 0, doubles = 0, mirrored = 0;
  const rows = [0, 0, 0];
  for (const [i, n] of notes.entries()) {
    const p = last[n.hand];
    last[n.hand] = n;
    rows[n.row]++;
    if (isDown(n)) { downs++; if (n.row === 0) lowDowns++; }
    const tower = p && sameSwing(p, n);
    if (tower) { towers++; continue; }
    if (inSight(n)) blocked++;
    for (let j = i - 1; j >= 0 && n.t - notes[j].t < sameSpotWindow - 1e-9; j--) {
      const o = notes[j];
      if (o.hand !== n.hand) {
        if (sameSpot(o, n)) sameSpots++;
        if (!armsClear(o, n)) crossed++;
        if (o.t === n.t) { doubles++; if (isDown(o) === isDown(n)) mirrored++; }
      }
      if (n.t - o.t < armWindow - 1e-9 && !targetsApart(o, n)) overlaps++;
    }
    if (!p) continue;
    const angle = turnAngle(p.dir, n.dir);
    if (angle === undefined) { free++; continue; }
    pairs++;
    // A hand that rested longer starts again wherever the music asks, so only the turns inside the window are flow.
    if (n.t - p.t < handRest) { flowing++; if (angle >= reversalAngle - 1e-6) flowingReversals++; }
    if (angle >= reversalAngle - 1e-6) reversals++;
    else if (angle >= 90 - 1e-6) sideways++;
    else if (turnsBack(p, n)) restRepeats++;
    else r1++;
  }
  return { cuts: notes.length, pairs, reversals, flowing, flowingReversals, sideways, restRepeats, r1, free, crossed, overlaps, sameSpots, blocked, towers,
    downs, lowDowns, doubles, mirrored, rows };
}
