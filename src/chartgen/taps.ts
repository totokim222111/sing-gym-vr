import { LEAD_IN_SECONDS } from '../game/chart';
import { trimChartLeadIn } from './leadIn';
import { directionAtHeight } from '../game/punchLayout';
import type { BodyNote, Chart, Hand, Note, PunchNote, PunchRow } from '../game/types';
import { chartStats } from '../records/chartStats';
import { round, type Analysis } from './analysis';
import { bodyLead, bodyRecovery, endOf } from './body';
import { inSquatPunchWindow,SQUAT_PUNCH_MIN_HOLD } from '../game/bodyJudge';
import { otherHand, rollHandGap, rollRecovery } from './motifs';
import type { Focus } from './range';
import { presets, seededRandom } from './settings';

export type Tap = { t: number; hand?: Hand };
type Difficulty = Chart['difficulty']['id'];
type Range = { start: number; end: number };
const mergeGap = 0.06;
const epsilon = 1e-6;

export function shiftTaps(taps: Tap[], delta: number): Tap[] {
  return taps.map((tap) => ({ ...tap, t: round(tap.t + delta) }));
}

function onsetEnvelope(analysis: Analysis) {
  const { low = [], mid = [], high = [] } = analysis.onsetBands ?? {};
  return {
    hop: analysis.hopSeconds,
    length: Math.max(low.length, mid.length, high.length),
    strength: (i: number) => Math.log1p((low[i] ?? 0) + (mid[i] ?? 0) + (high[i] ?? 0)),
  };
}

export function suggestTapOffset(analysis: Analysis, taps: Tap[], range: Range): number {
  const { hop, length, strength } = onsetEnvelope(analysis);
  if (!(hop > 0) || !length) return 0;
  const start = Math.max(LEAD_IN_SECONDS, range.start);
  const end = Math.min(range.end, analysis.duration);
  const times = mergeTaps(taps.filter((tap) => tap.t >= start && tap.t < end)).map((tap) => tap.t);
  if (!times.length) return 0;
  const envelope = Array.from({ length }, (_, i) => strength(i));
  function score(delta: number) {
    return times.reduce((sum, time) => {
      const t = time + delta;
      if (t < start || t >= end) return sum;
      const frame = t / hop;
      const index = Math.floor(frame);
      const fraction = frame - index;
      return sum + (envelope[index] ?? 0) * (1 - fraction) + (envelope[index + 1] ?? 0) * fraction;
    }, 0);
  }
  let best = 0;
  let high = score(0);
  for (let ms = 1; ms <= 200; ms++) {
    for (const delta of [ms / 1000, -ms / 1000]) {
      const value = score(delta);
      if (value > high + epsilon) {
        best = delta;
        high = value;
      }
    }
  }
  return best;
}

function mergeTaps(taps: Tap[]) {
  const merged: Tap[] = [];
  for (const tap of taps.slice().sort((a, b) => a.t - b.t)) {
    const prev = merged.at(-1);
    if (!prev || tap.t - prev.t >= mergeGap - epsilon) merged.push({ ...tap });
    else prev.hand ??= tap.hand;
  }
  return merged;
}

export function snapTaps(analysis: Analysis, taps: Tap[], range: Range): Tap[] {
  const { hop, length, strength } = onsetEnvelope(analysis);
  if (!(hop > 0) || !length) return taps.slice();
  return taps.map((tap) => {
    let best = tap.t;
    let high = 0;
    const start = Math.max(LEAD_IN_SECONDS, range.start, tap.t - 0.06);
    const end = Math.min(range.end, analysis.duration);
    for (let i = Math.ceil(start / hop - epsilon); i < length; i++) {
      const t = i * hop;
      if (t >= end || t > tap.t + 0.06 + epsilon) break;
      const value = strength(i);
      if (value > high || (value === high && Math.abs(t - tap.t) < Math.abs(best - tap.t))) {
        best = t;
        high = value;
      }
    }
    return { ...tap, t: round(best) };
  });
}

function fastRuns(taps: Tap[], period: number) {
  const runs: { start: number; end: number }[] = [];
  for (let start = 0; start < taps.length;) {
    let end = start + 1;
    while (end < taps.length && taps[end].t - taps[end - 1].t <= period / 4 + epsilon) end++;
    if (end - start >= 4) runs.push({ start, end });
    start = end;
  }
  return runs;
}

function thin(taps: Tap[], gap: number, keep: Set<Tap>) {
  const result: Tap[] = [];
  const reserved = taps.filter((tap) => keep.has(tap));
  let next = 0;
  for (const tap of taps) {
    if (tap === reserved[next]) {
      result.push(tap);
      next++;
    } else if (tap.t - (result.at(-1)?.t ?? -Infinity) >= gap - epsilon &&
      (reserved[next]?.t ?? Infinity) - tap.t >= gap - epsilon) result.push(tap);
  }
  return result;
}

export function notesFromTaps<T extends Chart>({ analysis, chart, range, taps, difficulty, seed, focus = [],
  snap = false, leadHand = 'L', offset = 0 }: {
    analysis: Analysis;
    chart: T;
    range: Range;
    taps: Tap[];
    difficulty: Difficulty;
    seed: number;
    focus?: readonly Focus[];
    snap?: boolean;
    leadHand?: Hand;
    offset?: number;
  }): T {
  const original = chart;
  chart = trimChartLeadIn(chart);
  const start = Math.max(LEAD_IN_SECONDS, range.start);
  const end = Math.min(chart.duration, analysis.duration, range.end);
  const inside = (t: number) => t >= start && t < end;
  const before = chart.notes.filter((note) => note.t < start);
  const after = chart.notes.filter((note) => note.t >= end);
  const retainedSquats=chart.notes.filter((note):note is Extract<BodyNote,{k:'squat'}>=>
    note.k==='squat'&&note.len>=SQUAT_PUNCH_MIN_HOLD&&inside(note.t));
  const existingBodies=[...before.filter(note=>note.k!=='punch'),...retainedSquats];
  const period = 60 / chart.bpm;
  const gap = difficulty === 'easy' ? period : difficulty === 'normal' ? period / 2 : mergeGap;
  const seamGap = Math.max(gap, presets[difficulty].gap);
  const previousNote=before.at(-1);
  const left = previousNote?.t ?? -Infinity;
  const right = after[0]?.t ?? Infinity;
  const clearSeams = (t: number) =>
    (t>=left+seamGap-epsilon||(previousNote?.k==='squat'&&inSquatPunchWindow(previousNote,t)))&&
    t <= right - seamGap + epsilon &&
    existingBodies.every(body=>t<body.t-bodyLead||t>endOf(body)+bodyRecovery||inSquatPunchWindow(body,t))&&
    (after[0]?.k === 'punch' || t < right - bodyLead);
  const raw = mergeTaps(taps.filter((tap) => inside(tap.t)));
  // Keep the onset target fixed while the user nudges the entire take.
  const placed = mergeTaps(shiftTaps(snap ? snapTaps(analysis, raw, { start, end }) : raw, offset)
    .filter((tap) => inside(tap.t) && clearSeams(tap.t)));
  if (!placed.length) return original;

  const runs = fastRuns(placed, period);
  const endpoints = new Set<Tap>();
  if (difficulty === 'normal') {
    for (const { start, end } of runs) {
      // At very high tap rates, an entire run can be shorter than an eighth.
      // Keep the run's endpoints even in that case.
      endpoints.add(placed[start]);
      endpoints.add(placed[end - 1]);
    }
  }
  const selected = thin(placed, gap, endpoints);
  const random = seededRandom(chart.songId, difficulty, seed);
  const fast = new Map<Tap, { drum: boolean }>();
  for (const { start, end } of runs) {
    const run = { drum: random() < 0.3 };
    for (let i = start; i < end; i++) fast.set(placed[i], run);
  }
  let hand = leadHand;
  const hits = selected.map((tap, i) => {
    if (tap.t - (selected[i - 1]?.t ?? -Infinity) > period + epsilon) hand = leadHand;
    const used = tap.hand ?? hand;
    hand = otherHand(used);
    return { ...tap, hand: used, run: fast.get(tap) };
  });

  const bodies: BodyNote[] = [];
  let weave: 'LR' | 'RL' = 'LR';
  const kinds = (['squat', 'weave'] as const).filter((kind) => focus.includes(kind));
  const beat = (t: number) => round((t - chart.offset) / period);
  for (const [i, tap] of placed.entries()) {
    const prev = placed[i - 1];
    if (!kinds.length || !prev || tap.t - prev.t < 2 * period - epsilon) continue;
    const t = round(Math.max(prev.t + bodyLead + epsilon, (prev.t + tap.t) / 2 - 0.15));
    const len = round(Math.min(period, 0.55));
    if(existingBodies.some(body=>t<=endOf(body)+bodyRecovery&&t+Math.max(len,.25)>=body.t-bodyLead))continue;
    const feasible = kinds.filter((kind) => t + (kind === 'squat' ? len : 0.25) + bodyRecovery < tap.t &&
      (!fast.has(prev) || t - prev.t >= rollRecovery));
    if (!feasible.length) continue;
    const kind = feasible[Math.floor(random() * feasible.length)];
    bodies.push(kind === 'squat' ? { k: kind, t, b: beat(t), len } : { k: kind, t, b: beat(t), dir: weave });
    if (kind === 'weave') weave = weave === 'LR' ? 'RL' : 'LR';
  }

  const previous: Partial<Record<Hand, { t: number; run?: { drum: boolean } }>> = {};
  let squatEnd = -Infinity;
  for (const note of before) {
    if (note.k === 'punch') previous[note.hand] = note;
    else if (note.k === 'squat') squatEnd = endOf(note);
  }
  const next: Partial<Record<Hand, number>> = {};
  for (const note of after) if (note.k === 'punch') next[note.hand] ??= note.t;
  const nextTimes = hits.map(() => Infinity);
  for (let i = hits.length - 1; i >= 0; i--) {
    nextTimes[i] = next[hits[i].hand] ?? Infinity;
    next[hits[i].hand] = hits[i].t;
  }
  let lastRoll = -Infinity;
  let bodyIndex = 0;
  const punches = hits.map(({ t, hand, run }, i): PunchNote => {
    while (bodyIndex < bodies.length && bodies[bodyIndex].t < t) {
      const body = bodies[bodyIndex++];
      if (body.k === 'squat') squatEnd = endOf(body);
    }
    const prior = previous[hand];
    const powerGap = presets[difficulty].powerGap;
    const spaceBefore = t - (prior?.t ?? -Infinity);
    const spaceAfter = nextTimes[i] - t;
    const weight = (kind: Focus) => focus.includes(kind) ? 5 : 1;
    const straight = 2 * weight(hand === leadHand ? 'jab' : 'straight');
    const hook = weight('hook');
    const upper = weight('upper');
    const pick = random() * (straight + hook + upper);
    let dir: PunchNote['dir'] = 'F';
    if (run) {
      // A repeated explicit hand still keeps its timestamp and falls back to a straight.
      if (run.drum && spaceBefore >= (prior?.run === run ? rollHandGap : powerGap) - epsilon &&
        spaceAfter >= (hits[i + 2]?.run === run && hits[i + 2].hand === hand ? rollHandGap : powerGap) - epsilon)
        dir = 'D';
      lastRoll = t;
    } else if (spaceBefore >= powerGap - epsilon && spaceAfter >= powerGap - epsilon && t >= lastRoll + rollRecovery) {
      dir = pick < straight ? 'F' : pick < straight + hook ? otherHand(hand) : 'U';
    }
    const rising = t <= squatEnd + period;
    const height = random();
    const squatting=existingBodies.some(body=>inSquatPunchWindow(body,t));
    if(squatting)dir=dir===otherHand(hand)?dir:'F';
    const row: PunchRow = squatting?'low':dir === 'D' ? (height < 0.75 ? 'low' : 'mid')
      : dir === 'U' ? (height < 0.75 && !rising ? 'high' : 'mid')
      : run ? 'mid' : height < 0.23 ? 'low' : height > 0.7 && !rising ? 'high' : 'mid';
    previous[hand] = { t, run };
    return { k: 'punch', t, b: beat(t), hand, row, dir: directionAtHeight(row, dir),
      col: random() < 0.35 ? 0 : hand === 'L' ? -1 : 1 };
  });
  const replacement: Note[] = [...punches, ...bodies, ...retainedSquats].sort((a, b) => a.t - b.t);
  const result = { ...chart, notes: [...before, ...replacement, ...after] };
  const stats = chartStats(result);
  return { ...result, difficulty: { ...chart.difficulty, avgHPM: round(stats.avgHPM, 2), peakHPM: stats.peakHPM } };
}
