import { bodyEnd, inSquatPunchWindow, SQUAT_PUNCH_ENTRY } from '../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyKind, BodyNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import { bodyLead, bodyRecovery } from './body';
import { bodyKinds, idleLimits, minBodyRate, rates, resolveTuning, usesRuleBody, type Settings } from './settings';
import { lowerBound } from './stemAnalysis';
import { between, order, type BodyCue, type LevelPlan, type PlanBeat, type PlanMusic } from './songPlan';
import type { Span } from './pacing';
import type { StemName } from './stemTypes';
import type { StemRun } from './stemPhrases';
import { maxPunchStretch, measuredStretches } from './breathers';

const eps = 1e-7;
export function fitsLegLoad(
  squats: readonly Extract<BodyNote, { k: 'squat' }>[],
  t: number,
  len: number,
  gap = 3,
) {
  const nearby = squats.filter((n) => n.t + 30 + n.len > t && n.t < t + len + 30);
  if (nearby.some((n) => t < bodyEnd(n) + gap - eps && t + len > n.t - gap + eps)) return false;
  const all = [...nearby, { t, len }];
  // The overlap of fixed intervals with a sliding window is piecewise linear.
  return all
    .flatMap((n) => [n.t, n.t + n.len - 30])
    .every(
      (start) =>
        all.reduce((sum, n) => sum + Math.max(0, Math.min(n.t + n.len, start + 30) - Math.max(n.t, start)), 0) <=
        10.5 + eps,
    );
}

const overlaps = (a: Span, b: Span) => a.start <= b.end + eps && a.end >= b.start - eps;
const runSpan = (r: StemRun) => ({ start: r.events[0].t, end: r.events.at(-1)!.t });
export function shortMeasuredRun(run: StemRun) {
  const { start, end } = runSpan(run);
  return end - start <= 6 + eps || end - start <= maxPunchStretch + eps && run.events.length <= 50;
}

export function measuredStreams(runs: StemRun[]) {
  const streams = measuredStretches(runs.map(runSpan));
  return streams.filter((stream) => stream.end - stream.start > maxPunchStretch + eps ||
    stream.end - stream.start > 6 + eps && runs.filter((r) => overlaps(runSpan(r), stream))
      .reduce((sum, r) => sum + r.events.length, 0) > 50);
}

function cycles(plan: LevelPlan, m: PlanMusic, s: Settings, protectedRuns: Span[], longStreams: Span[]) {
  const unit = m.period / 4;
  const first = Math.ceil((LEAD_IN_SECONDS - s.offset) / unit - eps);
  const last = Math.floor((m.end - s.offset) / unit + eps);
  const time = (cell: number) => s.offset + cell * unit;
  const restLengths = [...new Set([0.9, 1, 1.25, 1.55, 1.85].map((seconds) => Math.ceil(seconds / unit - eps) * unit))]
    .filter((len) => len <= 2 + eps);
  const attacks = plan.runs.flatMap((r) => r.events).sort((a, b) => a.t - b.t);
  const candidates = new Map<number, { stop: number; cost: number }[]>();
  const noSplit = measuredStretches(protectedRuns);
  const onsets = order.flatMap((k) => m.features.events[k]).sort((a, b) => a.t - b.t);
  const breakdownReturns = onsets.filter((e, i, all) => i && e.t - all[i - 1].t >= 8);
  const activeOpening = plan.beats.filter((b) => b.start < 60 && b.active)
    .reduce((sum, b) => sum + b.end - b.start, 0);
  const sparseOpening = m.end >= 60 && activeOpening > 0 && activeOpening < 45;
  function candidate(start: number, stop: number) {
    if (stop > m.end + eps || stop - start < 0.9 - eps ||
        noSplit.some((r) => r.start < stop - eps && r.end >= start - eps)) return;
    const beat = (start - s.offset) / m.period;
    const wholeBeat = Math.abs(beat - Math.round(beat)) <= eps;
    const spanBeats = (stop - start) / m.period;
    const strictGrid = !noSplit.length && !longStreams.length;
    if (strictGrid && (!wholeBeat || Math.abs(spanBeats - Math.round(spanBeats)) > eps)) return;
    const bar = beat / m.meter;
    if (longStreams.some((r) => r.start < stop && r.end >= start) && Math.abs(bar - Math.round(bar)) > eps) return;
    const hitCost = lowerBound(attacks, stop) - lowerBound(attacks, start);
    const request = plan.beats.some((b) => b.start < stop && b.end > start &&
      (b.directive.density !== undefined || b.directive.style === 'squat-run' || b.directive.style === 'stream'));
    const pickup = breakdownReturns.some((e) => e.t >= start && e.t < stop);
    const nearBreakdown = sparseOpening && start < 61 || breakdownReturns.some((e) => Math.abs(e.t - start) < 34);
    const measuredCost = between(onsets, start, stop).reduce((sum, e) => sum + e.strength, 0);
    const cost = hitCost * 8 + Math.min(12, measuredCost) * (strictGrid ? 3 : 0.45) +
      (wholeBeat ? 0 : 0.6) + Number(request) * 30 + Number(pickup) * 20 +
      Math.abs(stop - start - (nearBreakdown ? 0.92 : 1.12)) * 6;
    candidates.set(start, [...(candidates.get(start) ?? []), { stop, cost }]);
  }
  for (let cell = first; cell < last; cell++) {
    const start = time(cell);
    for (const length of restLengths) candidate(start, start + length);
  }
  // A measured gap can fit a rest with neither edge on the sub-beat grid.
  for (let i = 1; i < noSplit.length; i++) {
    const start = noSplit[i - 1].end + 2e-6, stop = noSplit[i].start;
    candidate(start, Math.min(start + 1.15, stop));
    candidate(Math.max(start, stop - 1.15), stop);
  }

  const pauses = [...candidates.keys()].sort((a, b) => a - b).map((t) => ({ t }));
  const starts = [...new Set([time(first), ...[...candidates.values()].flatMap((list) => list.map((c) => c.stop))])]
    .sort((a, b) => b - a);
  const cost = new Map<number, number>(), choices = new Map<number, Span>();
  for (const start of starts) {
    const remaining = m.end - start;
    let best = remaining <= maxPunchStretch + eps ? 0 : 800 * (remaining - maxPunchStretch);
    const nearBreakdown = sparseOpening && start < 61 || breakdownReturns.some((e) => Math.abs(e.t - start) < 34);
    for (let i = lowerBound(pauses, start + 1); i < pauses.length; i++) {
      const pause = pauses[i].t, work = pause - start;
      if (work > 13 && choices.has(start)) break;
      for (const rest of candidates.get(pause)!) {
        const price = (cost.get(rest.stop) ?? Infinity) + rest.cost + 1 +
          Math.abs(work - (nearBreakdown ? 6.35 : 5.6)) * 3 + Math.max(0, 5 - work) * 10 +
          Math.max(0, work - maxPunchStretch) * 800;
        if (price < best) {
          best = price;
          choices.set(start, { start: pause, end: rest.stop });
        }
      }
      if (work > 13) break;
    }
    cost.set(start, best);
  }

  for (let start = time(first); start < m.end - eps; ) {
    const rest = choices.get(start);
    plan.work.push({ start, end: rest?.start ?? m.end });
    if (!rest) break;
    plan.breathers.push(rest);
    start = rest.end;
  }

  // Off-beat recovery around a measured pickup owns only the exact interval.
  const cuts = plan.breathers.flatMap((r) => [r.start, r.end]);
  plan.beats = plan.beats.flatMap((b) => {
    const times = [b.start, ...cuts.filter((t) => t > b.start + eps && t < b.end - eps), b.end];
    return times.slice(0, -1).map((start, i) => ({ ...b, start, end: times[i + 1] }));
  });
}

export function arrangeBodyLayer(plan: LevelPlan, m: PlanMusic, s: Settings, d: Difficulty, inherited: BodyCue[] = []) {
  const { features, period, end } = m,
    { bodies } = plan;
  let { beats } = plan;
  if (!beats.length) return;
  const tune = resolveTuning(s, d);
  const minRate = minBodyRate[d], idle = idleLimits[d].target;
  const baseRate = Math.max(minRate + 1, rates(s, d, tune).mpm);
  const trimNormal = d === 'normal' && usesRuleBody(s, d) && !beats.some((b) => Object.keys(b.directive).length);
  // Search for musical squat cues at the original cadence, then thin only the filler layer.
  const searchRate = trimNormal ? 12 : baseRate;
  const onsets = order.flatMap((k) => features.events[k]).sort((x, y) => x.t - y.t);
  const breakdowns = onsets.flatMap((e, i) =>
    i && e.t - onsets[i - 1].t >= 8 ? [{ start: onsets[i - 1].t, end: e.t }] : [],
  );
  const protectedRuns = plan.runs.map(runSpan);
  const longStreams = measuredStreams(plan.runs);
  plan.longStreams = longStreams;
  // A chain separated by less than a breather counts as one passage. Only a
  // chain past the workout limit may yield to a recovery on a bar line.
  const uncut = plan.runs.filter((r) => shortMeasuredRun(r) && !longStreams.some((span) => overlaps(runSpan(r), span)));
  const squats: Extract<BodyNote, { k: 'squat' }>[] = [];
  let weave = 0,
    step = 0;
  let beatStarts = beats.map((b) => ({ t: b.start }));
  function add(
    k: BodyKind,
    t: number,
    len: number,
    beat: PlanBeat,
    source?: StemName,
    punches?: StemName,
    recovery = false,
    inheritedTimes?: number[],
    pulseFill = false,
  ) {
    const b = (t - s.offset) / period;
    const note: BodyNote =
      k === 'squat'
        ? { k, t, b, len }
        : k === 'weave'
          ? { k, t, b, dir: weave % 2 ? 'RL' : 'LR' }
          : k === 'step'
            ? { k, t, b, side: step % 2 ? 'R' : 'L' }
            : { k, t, b, count: 2, interval: Math.min(0.45, period) };
    const stop = bodyEnd(note);
    const actualBeat = beats[lowerBound(beatStarts, t + eps) - 1];
    if (actualBeat?.directive.style === 'rest' ||
        JSON.stringify(actualBeat?.directive) !== JSON.stringify(beat.directive)) return false;
    const clearance = d === 'hard' ? 0.081 : Math.max(bodyLead, bodyRecovery);
    const blocked = { start: t - clearance, end: stop + clearance };
    if (uncut.some((run) => overlaps(runSpan(run), blocked) &&
      !run.events.every((e, i) => !!punches && inSquatPunchWindow(note, e.t) &&
        (!i || e.t - run.events[i - 1].t >= 1 / 6 - 0.001)))) return false;
    if (d === 'hard' && !recovery &&
        longStreams.some((span) => overlaps(span, blocked)) &&
        plan.runs.some((run) => overlaps(runSpan(run), blocked) && run.events.some((e) =>
          e.t >= blocked.start && e.t <= blocked.end && (!punches || !inSquatPunchWindow(note, e.t))))) return false;
    if (stop > end + eps || bodies.some((c) => t < bodyEnd(c.note) + 0.7 - eps && stop > c.note.t - 0.7 + eps))
      return false;
    if (k === 'squat' && !fitsLegLoad(squats, t, len, Math.max(3, tune.squatGap))) return false;
    if (!recovery && plan.breathers.some((rest) => overlaps({ start: t - 0.7, end: stop + 0.7 }, rest)))
      return false;
    // A directive boundary owns only its half-open slice.
    if (
      beats.some(
        (x) =>
          x.start > t + eps && x.start <= stop && JSON.stringify(x.directive) !== JSON.stringify(beat.directive),
      )
    )
      return false;
    const prior = bodies.filter((c) => c.note.t < t).sort((x, y) => y.note.t - x.note.t);
    if (
      prior[0]?.note.k === k &&
      prior[1]?.note.k === k &&
      !inheritedTimes && !beat.directive.body?.kinds &&
      beat.directive.style !== 'weave-rest'
    )
      return false;
    if (note.k === 'squat') squats.push(note);
    if (k === 'weave') weave++;
    if (k === 'step') step++;
    bodies.push({ note, source, punches, recovery, inheritedTimes, pulseFill });
    return true;
  }
  if (d === 'hard') {
    for (const cue of inherited) {
      const { note, inheritedTimes } = cue;
      const b = beats.find((b) => b.start <= note.t + eps && b.end > note.t + eps);
      if (note.k !== 'squat' || !b || b.directive.body || b.directive.lead || b.directive.style) continue;
      add('squat', note.t, note.len, b, cue.source, cue.punches, false, inheritedTimes);
    }
    cycles(plan, m, s, [
      ...uncut.map(runSpan),
      ...bodies.flatMap(({ inheritedTimes }) => inheritedTimes?.length
        ? [{ start: inheritedTimes[0], end: inheritedTimes.at(-1)! }] : []),
    ], longStreams);
    beats = plan.beats;
    beatStarts = beats.map((b) => ({ t: b.start }));
  }
  const repeated = new Set(m.bars.flatMap((bar, i) => (bar.first !== i ? [bar.first] : [])));
  let lastDue = LEAD_IN_SECONDS;

  const weights = (b: PlanBeat, k: BodyKind) => {
    const custom = b.directive.body?.kinds;
    return custom
      ? (custom[k] ?? 0)
      : tune.bodyMix[bodyKinds.indexOf(k)] * (k === 'step' || k === 'guard' ? 0.35 : 1);
  };
  function preferred(b: PlanBeat) {
    const count = (k: BodyKind) => bodies.filter((x) => x.note.k === k).length;
    return bodyKinds
      .filter((k) => weights(b, k) > 0)
      .sort((x, y) => weights(b, y) / (1 + count(y)) - weights(b, x) / (1 + count(x)));
  }
  // Schedule in time order so standing recovery and direction alternation include the breathers.
  let requestedRate: number | undefined,
    rateStart = 0,
    rateCount = 0;
  for (const b of beats) {
    const { start, end: stop, directive } = b;
    const explicit = directive.style;
    if (directive.body?.perMinute !== requestedRate) {
      requestedRate = directive.body?.perMinute;
      rateStart = start;
      rateCount = bodies.length;
    }
    if (
      requestedRate !== undefined &&
      bodies.length - rateCount >= Math.round(((stop - rateStart) * requestedRate) / 60)
    )
      continue;
    const rest = plan.breathers.find((r) => start >= r.start - eps && start < r.end - eps);
    const rate = directive.body?.perMinute ?? searchRate;
    if (rest) {
      if (start > rest.start + eps || explicit === 'rest' || rate <= 0) continue;
      const kinds = explicit === 'weave-rest' ? ['weave' as const] : preferred(b);
      for (const k of kinds) {
        const len = rest.end - rest.start;
        const margin = 0.081;
        const t = k === 'squat' ? start + margin :
          start + Math.max(0, (len - (k === 'weave' ? 0.25 : k === 'guard' ? Math.min(0.45, period) : 0)) / 2);
        if (add(k, t, k === 'squat' ? len - 2 * margin : len, b, undefined, undefined, true)) {
          lastDue = t;
          break;
        }
      }
      if (lastDue < start)
        for (const t of [start + (rest.end - start) / 2, rest.end - 0.1, start + 0.1])
          if (add('step', t, 0, b, undefined, undefined, true)) { lastDue = t; break; }
      continue;
    }
    if (explicit === 'rest' || rate <= 0) continue;
    const hold = features.holds
      .filter((h) => h.end - h.start >= 2 * period - eps && h.start < stop && h.end > start + 0.1)
      .sort((x, y) => y.end - y.start - (x.end - x.start))[0];
    const slow = order.find(
      (k) =>
        b.profiles[k].regularity >= 0.65 &&
        b.profiles[k].periodBeats >= 1.9 &&
        b.profiles[k].periodBeats <= 8.1 &&
        b.profiles[k].pulseTime !== undefined,
    );
    const forced = explicit === 'squat-run';
    const restStyle = explicit === 'weave-rest';
    const pulse = slow ? (b.profiles[slow].pulseTime ?? start) : start;
    const t = forced ? start : hold ? Math.max(start, hold.start) : pulse;
    const nearPickup = hold && !forced && uncut.find((r) =>
      r.events[0].t >= t + SQUAT_PUNCH_ENTRY - period / 2 && r.events[0].t < t + SQUAT_PUNCH_ENTRY);
    const entry = nearPickup ? Math.max(start, nearPickup.events[0].t - SQUAT_PUNCH_ENTRY) : t;
    const total = Math.min(
      4,
      Math.max(2, hold ? hold.end - entry : b.profiles[slow ?? b.lead].periodBeats * period || 2.5),
    );
    const nextRest = plan.breathers.find((r) => r.start >= entry - eps);
    const len = Math.min(total, end - entry, nextRest ? nextRest.start - 0.701 - entry : Infinity);
    const busiest = order
      .filter((k) => k !== hold?.stem)
      .sort(
        (x, y) =>
          between(features.events[y], entry, entry + total).length - between(features.events[x], entry, entry + total).length,
      )[0];
    const busy = busiest && between(features.events[busiest], entry, entry + total).length >= 3 * total - eps;
    const selfPulse =
      hold && between(features.events[hold.stem], entry + 0.6, entry + Math.min(2.5, total) - 0.4).length >= 3;
    const wantsRun = forced || selfPulse || (busy && (hold || slow));
    const nextBeat = Object.keys(directive).length
      ? beats.find((x) => x.start > entry + eps && JSON.stringify(x.directive) !== JSON.stringify(directive))
      : undefined;
    const length = Math.min(len, nextBeat ? nextBeat.start - entry : Infinity);
    const nearBreakdown = breakdowns.some((r) => r.end > entry - 50 && r.start < entry + 50);
    const sparseHold =
      d === 'hard' &&
      b.active &&
      !forced &&
      ((!busy && !selfPulse && total > 2.2) || (nearBreakdown && (!hold || hold.end < entry + 2 - eps)));
    const inRun = protectedRuns.some((r) =>
      overlaps(r, { start: entry - bodyLead, end: entry + length + bodyRecovery }),
    );
    if (
      !restStyle &&
      !sparseHold &&
      (forced || hold || (slow && busy)) &&
      weights(b, 'squat') > 0 &&
      length >= 2 - eps &&
      (forced || !inRun || (!!hold && wantsRun) || !!directive.body?.kinds) &&
      (forced || hold || entry - lastDue >= 60 / rate) &&
      add(
        'squat',
        entry,
        length,
        b,
        hold?.stem ?? slow,
        directive.lead && directive.lead !== 'auto' ? directive.lead : forced || busy ? busiest : hold?.stem,
      )
    ) {
      lastDue = entry;
      continue;
    }
    const quiet = !order.some((k) => between(features.events[k], start - idle * 0.5, stop + idle * 0.5).length);
    const soonRun = protectedRuns.some((r) => r.start >= start + 1 && r.start < start + 2.5);
    const due =
      start - lastDue >= 60 / rate - (soonRun ? 1.5 : 0) ||
      (quiet && start - lastDue >= idle) ||
      (restStyle && start - lastDue >= Math.max(0.75, period * 2));
    const bodyCollides = protectedRuns.some((r) => overlaps(r, { start: start - 0.38, end: start + 0.56 }));
    if (
      (!due && requestedRate === undefined) ||
      (forced && !quiet) ||
      (!restStyle && bodyCollides && start - lastDue < 60 / minRate - 0.8)
    )
      continue;
    // Hard work already has a recovery each cycle. Only spend another body slot on musical evidence or silence.
    if (
      d === 'hard' &&
      !quiet &&
      !slow &&
      !hold &&
      !explicit &&
      plan.breathers.length &&
      bodies.length * 60 >= baseRate * (start - LEAD_IN_SECONDS + 4)
    )
      continue;
    if (
      !explicit &&
      !quiet &&
      d !== 'hard' &&
      repeated.has(m.bars[b.bar].first) &&
      m.bars[b.bar].profiles[b.lead].onsetRate <= 2 &&
      start - lastDue < Math.max(10, 60 / minRate)
    )
      continue;
    const cadence = !order.some((k) => between(features.events[k], start - 0.38, start + 1.5).length);
    const kinds =
      (quiet || cadence) && !explicit && weights(b, 'squat') > 0
        ? ['squat' as const, ...preferred(b)]
        : restStyle
          ? ['weave' as const]
          : preferred(b);
    for (const k of kinds) {
      const len = Math.min(quiet ? 2 : 1, Math.max(0.5, period * 2), end - start);
      if (
        !quiet &&
        !cadence &&
        k === 'squat' &&
        !directive.body?.kinds &&
        (d === 'hard' ||
          features.holds.some((h) => h.end - h.start >= 2 * period && h.start >= start && h.start < start + 4))
      )
        continue;
      if (
        !explicit &&
        protectedRuns.some((r) =>
          overlaps(r, {
            start: pulse - bodyLead,
            end:
              pulse +
              (k === 'squat' ? len : k === 'guard' ? Math.min(0.45, period) : k === 'weave' ? 0.25 : 0) +
              bodyRecovery,
          }),
        )
      )
        continue;
      if (add(k, pulse, Math.min(len, end - pulse), b, slow)) {
        lastDue = pulse;
        break;
      }
    }
  }
  if (d === 'hard' && !bodies.some(({ note, punches }) => punches && note.k === 'squat' &&
      between(features.events[punches], note.t, bodyEnd(note)).some((e) => inSquatPunchWindow(note, e.t)))) {
    // When the sustain detector has no usable hold, anchor the stance to a regular pulse.
    const pulses = beats.flatMap((b) => b.active && !Object.keys(b.directive).length && weights(b, 'squat') > 0
      ? order.map((stem) => ({ b, stem, profile: b.profiles[stem] })).filter(({ profile }) => profile.onsetRate > 0)
      : []);
    pulses.sort((x, y) => (y.profile.regularity - x.profile.regularity) ||
      y.profile.level * y.profile.strongRate - x.profile.level * x.profile.strongRate);
    for (const { b, stem, profile } of pulses) {
      const t = profile.pulseTime ?? b.start;
      const len = Math.max(2, Math.ceil(2 / period - eps) * period);
      if (add('squat', t, len, b, stem, stem, false, undefined, true)) break;
    }
  }
  // A local deficit can disappear in a song-wide average. Inspect every distinct
  // 60-second window and prefer an unoccupied beat away from a measured run.
  if (!beats.some((b) => b.directive.body || b.directive.style === 'rest' || b.directive.style === 'weave-rest')) {
    let previous = -Infinity;
    for (;;) {
      const sorted = bodies.map((c) => c.note).sort((x, y) => x.t - y.t);
      const windows = [LEAD_IN_SECONDS, ...sorted.map((n) => n.t + 1e-6), end - 60].sort((x, y) => x - y);
      const rollingTarget = d === 'hard' ? minRate : Math.max(minRate, Math.floor(0.95 * searchRate));
      const start = windows.find(
        (t) =>
          t >= LEAD_IN_SECONDS &&
          t > previous &&
          t + 60 <= end + eps &&
          lowerBound(sorted, t + 60) - lowerBound(sorted, t) < rollingTarget,
      );
      if (start === undefined) break;
      const options = beats
        .filter((b) => b.start >= start && b.start + 0.3 < start + 60)
        .map((b) => {
          const centre = b.start + 0.125;
          const distance = sorted.reduce(
            (n, c) => Math.min(n, Math.abs(c.t - centre), Math.abs(bodyEnd(c) - centre)),
            60,
          );
          const inRun = protectedRuns.some((r) =>
            overlaps(r, { start: b.start - bodyLead, end: b.start + 0.25 + bodyRecovery }),
          );
          return { b, score: distance - (inRun ? 100 : 0) };
        })
        .sort((x, y) => y.score - x.score);
      let placed = false;
      for (const { b } of options) {
        const nearby = sorted
          .filter((n) => n.t < b.start)
          .slice(-2)
          .concat(sorted.filter((n) => n.t >= b.start).slice(0, 2));
        for (const k of ['weave', 'step', 'guard'] as const) {
          if (!weights(b, k) || nearby.filter((n) => n.k === k).length >= 2) continue;
          if (add(k, b.start, 0, b)) {
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) previous = start;
    }
  }
  if (trimNormal) {
    bodies.sort((x, y) => x.note.t - y.note.t);
    const target = Math.ceil(baseRate * end / 60);
    while (bodies.length > target) {
      const times = bodies.map(({ note }) => note);
      const candidates = bodies.flatMap((cue, i) => {
        const { note } = cue;
        if (cue.punches || !beats[lowerBound(beatStarts, note.t + eps) - 1]?.active) return [];
        const previous = bodies[i - 1]?.note, next = bodies[i + 1]?.note;
        if (previous?.k === next?.k && (bodies[i - 2]?.note.k === next?.k || bodies[i + 2]?.note.k === next?.k)) return [];
        const windows = [Math.max(LEAD_IN_SECONDS, note.t - 60 + eps), ...bodies.slice(0, i).map(({ note }) => note.t + eps)];
        if (windows.some((t) => t <= note.t && t + 60 <= end + eps && t + 60 > note.t &&
            lowerBound(times, t + 60) - lowerBound(times, t) <= minRate)) return [];
        const distance = Math.min(note.t - (previous ? bodyEnd(previous) : LEAD_IN_SECONDS), (next?.t ?? end) - bodyEnd(note));
        return [{ i, distance }];
      });
      const first = candidates.reduce<typeof candidates[number] | undefined>((best, item) =>
        !best || item.distance < best.distance ? item : best, undefined);
      if (!first) break;
      bodies.splice(first.i, 1);
    }
  }
  // Project planned layers back onto beats for the editor.
  for (const cue of bodies)
    if (cue.punches)
      for (const b of beats)
        if (b.start < bodyEnd(cue.note) && b.end > cue.note.t && !b.directive.style) b.style = 'squat-run';
  for (const rest of plan.breathers)
    for (const b of beats)
      if (b.start >= rest.start - eps && b.start < rest.end - eps && !b.directive.style) b.style = 'weave-rest';
  for (let i = 0; i < beats.length; ) {
    const b = beats[i];
    let j = i + 1;
    while (j < beats.length && JSON.stringify(beats[j].directive) === JSON.stringify(b.directive)) j++;
    const stop = beats[j - 1].end,
      range = [b.start, stop] as const;
    const cues = bodies.filter((c) => c.note.t >= b.start - eps && c.note.t < stop - eps);
    if (b.directive.style === 'squat-run' && !cues.some((c) => c.punches))
      plan.limits.push({ limit: 'squat entry, standing recovery or available hold', count: 1, range });
    if (b.directive.body?.perMinute !== undefined) {
      const missing = Math.round(((stop - b.start) * b.directive.body.perMinute) / 60) - cues.length;
      if (missing > 0)
        plan.limits.push({ limit: 'body recovery, range length or rolling squat load', count: missing, range });
    }
    i = j;
  }
  bodies.sort((x, y) => x.note.t - y.note.t);
}
