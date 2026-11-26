import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyNote, Hand, PunchNote } from '../game/types';
import type { Analysis, Section } from './analysis';
import { endOf, planSquatPunches } from './body';
import { breakPunchStretches, breatherBodies, breatherKinds, type Breather } from './breathers';
import { detectMotifs, otherHand, type Motif } from './motifs';
import type { Span } from './pacing';
import { clearsBody, handRecovery, powerRecovery, punchGap, timeEpsilon as eps } from './playability';
import type { Rhythm } from './rhythm';
import { presets, resolveTuning, seededRandom, type Settings, type Tuning } from './settings';
import { burstTimes } from './stemChart';
import { lowerBound } from './stemAnalysis';
import type { Pulse, StemPlan, StemRun } from './stemPhrases';

export const activeEnergyThreshold = 0.48;
export interface IntervalPlan {
  active: Span[];
  work: Span[];
  breathers: Breather[];
  extraBreathers?: Breather[];
}
type Attack = { t: number; event?: Pulse; run?: StemRun; score: number };

function measuredRuns(rhythm: Rhythm, period: number, stems?: StemPlan): StemRun[] {
  return stems?.runs ?? detectMotifs(rhythm, period, true).flatMap((m) => m.kind === 'roll' ? [{
    division: m.division, stem: 'vocals', events: m.attacks.filter((e) => e.t >= LEAD_IN_SECONDS)
      .map(({ t, strength }) => ({ t, strength, voice: 'mid' })),
  } satisfies StemRun] : []).filter((r) => r.events.length >= 2);
}

function activeSpans(a: Analysis, rhythm: Rhythm, s: Settings, stems?: StemPlan) {
  const period = 60 / s.bpm;
  const width = period * rhythm.meter;
  const energy = rhythm.bars.map(({ index }) => {
    const start = s.offset + index * width;
    if (stems) return Math.hypot(...Object.values(stems.bars[index].activity));
    // Sparse sampling can miss a steady mix-only beat at some BPM ratios.
    const first = Math.max(0, Math.ceil(start / a.hopSeconds));
    const last = Math.min(a.energy.length, Math.ceil((start + width) / a.hopSeconds));
    let sum = 0;
    for (let i = first; i < last; i++) sum += a.energy[i];
    return sum / Math.max(1, last - first);
  });
  const sorted = energy.slice().sort((a, b) => a - b);
  const threshold = Math.max(stems ? 0.006 : 0.015, activeEnergyThreshold * (sorted[Math.floor(0.85 * sorted.length)] ?? 0));
  const spans: Span[] = [];
  for (const { index } of rhythm.bars) {
    if (energy[index] < threshold) continue;
    const start = Math.max(LEAD_IN_SECONDS, s.offset + index * width);
    const end = Math.min(a.duration, s.offset + (index + 1) * width);
    if (end <= start) continue;
    const previous = spans.at(-1);
    if (previous && Math.abs(previous.end - start) <= eps) previous.end = end;
    else spans.push({ start, end });
  }
  return spans;
}

/** Fit consecutive whole-beat cycles within each active passage. Phrase starts
 * and barlines are preferred, while measured rolls reserve their whole span. */
export function planIntervals(a: Analysis, rhythm: Rhythm, s: Settings, sections: Section[], stems?: StemPlan): IntervalPlan {
  const period = 60 / s.bpm;
  const time = (b: number) => s.offset + b * period;
  const beat = (t: number) => (t - s.offset) / period;
  const workBeats = Math.round(5.5 / period);
  const workLengths = [workBeats - 1, workBeats, workBeats + 1].filter((n) => n * period >= 5 - eps && n * period <= 6 + eps);
  if (!workLengths.length) workLengths.push(workBeats);
  const restLengths = Array.from({ length: Math.floor((2 + eps) / period) }, (_, i) => i + 1)
    .filter((n) => n * period >= 1 - eps);
  const active = activeSpans(a, rhythm, s, stems);
  const result: IntervalPlan = { active, work: [], breathers: [] };
  const mix = resolveTuning(s, 'hard').bodyMix.slice(0, 3);
  const restTarget = s.preset === 'endurance' ? 1.2 : s.preset === 'lower-body' ? 1.7 : 1.5;
  function breatherKind() {
    const previous = result.breathers.at(-1)?.kind;
    const avoid = previous === result.breathers.at(-2)?.kind ? previous : undefined;
    return breatherKinds(mix, result.breathers).find((kind) => kind !== avoid)!;
  }
  const starts = new Set(sections.map(({ t }) => Math.round(beat(t) / rhythm.meter) * rhythm.meter));
  const rolls = measuredRuns(rhythm, period, stems).map((r) => ({ start: r.events[0].t, end: r.events.at(-1)!.t }));
  const repeated = new Set(rhythm.bars.filter((b) => b.first !== b.index).flatMap((b) => [b.first, b.index]));
  for (const passage of active) {
    const first = Math.ceil(beat(passage.start) - eps);
    const last = Math.floor(beat(passage.end) + eps);
    const paths = new Map<number, { score: number; work?: number; rest?: number }>();
    for (let b = last; b >= first; b--) {
      const t = time(b);
      let best: { score: number; work?: number; rest?: number } = { score: -(last - b) * period };
      for (const work of workLengths) for (const rest of restLengths) {
        const next = b + work + rest;
        if (next > last) continue;
        const pause = time(b + work), end = time(next);
        if (rolls.some((r) => r.start <= end + eps && r.end >= pause - eps)) continue;
        const hold = stems?.holds.some((h) => h.start <= pause + period && h.end >= pause + period * 0.6);
        const bar = stems?.bars[Math.floor((b + work) / rhythm.meter)];
        const gap = bar && !bar.pulses.some((e) => e.t >= pause && e.t < pause + period);
        const splitsRepeat = Array.from({ length: rest }, (_, i) =>
          repeated.has(Math.floor((b + work + i) / rhythm.meter))).some(Boolean);
        const score = paths.get(next)!.score + 6 +
          (b % rhythm.meter === 0 ? 0.5 : 0) + (starts.has(b) ? 0.7 : 0) +
          (hold || gap ? 0.55 : 0) - (splitsRepeat ? 7 : 0) -
          Math.abs(work * period - 5.5) - Math.abs(rest * period - restTarget) * 0.5;
        if (score > best.score) best = { score, work, rest };
      }
      // If a measured run occupies the entire rest search, resume after its landing.
      const later = paths.get(b + 1);
      if (later && later.score - 1.15 > best.score) best = { score: later.score - 1.15 };
      paths.set(b, best);
    }
    for (let b = first; b < last;) {
      const choice = paths.get(b)!;
      if (!choice.work || !choice.rest) { b++; continue; }
      const pause = b + choice.work, next = pause + choice.rest;
      result.work.push({ start: time(b), end: time(pause) });
      result.breathers.push({ start: time(pause), end: time(next), kind: breatherKind() });
      b = next;
    }
  }
  return result;
}

/** Count-constrained weighted scheduling. Adjacent beats need 80 ms, which
 * also guarantees 160 ms for alternating hands. */
function chooseAttacks(attacks: Attack[], count: number, fixed: Attack[] = []) {
  const list = attacks.filter((e) => fixed.every((r) => Math.abs(r.t - e.t) >= punchGap - eps))
    .sort((a, b) => a.t - b.t);
  const target = Math.min(list.length, Math.max(0, count - fixed.length));
  const paths: Float64Array[] = [new Float64Array(target + 1).fill(-Infinity)];
  paths[0][0] = 0;
  const back: number[] = [];
  let prev = 0;
  for (const [i, e] of list.entries()) {
    while (prev < i && list[prev].t <= e.t - punchGap + eps) prev++;
    back.push(prev);
    const next = paths[i].slice();
    for (let k = 1; k <= target; k++) next[k] = Math.max(next[k], paths[prev][k - 1] + e.score);
    paths.push(next);
  }
  let i = list.length, k = target;
  while (paths[i][k] === -Infinity) k--;
  const selected = fixed.slice();
  while (i && k) {
    if (paths[i][k] === paths[i - 1][k]) i--;
    else {
      selected.push(list[i - 1]);
      i = back[i - 1];
      k--;
    }
  }
  return selected.sort((a, b) => a.t - b.t);
}

export function arrangeIntervals(a: Analysis, rhythm: Rhythm, s: Settings, p: Tuning,
  targets: { hpm: number; mpm: number }, sections: Section[], stems?: StemPlan) {
  const plan = planIntervals(a, rhythm, s, sections, stems);
  const period = 60 / s.bpm;
  const beat = (t: number) => (t - s.offset) / period;
  const time = (b: number) => s.offset + b * period;
  const contains = (span: Span, t: number) => t >= span.start - eps && t < span.end - eps;
  const restAt = (t: number) => plan.breathers.some((b) => contains(b, t));
  const workAt = (t: number) => plan.work.find((b) => contains(b, t));
  const playable = (t: number) => t >= LEAD_IN_SECONDS && t < a.duration;
  const bodies: BodyNote[] = [];
  let weave = 0, step = 0;
  for (const rest of plan.breathers) {
    const moves = breatherBodies(rest, s, weave, step);
    bodies.push(...moves);
    if (rest.kind === 'weave') weave += moves.length;
    if (rest.kind === 'step') step++;
  }
  const held = (t: number) => stems?.holds.some((h) => t > h.start + 0.028 && t < h.end - 0.014);
  const longSquats: BodyNote[] = [];
  for (const hold of stems?.holds ?? []) {
    const b = Math.ceil(beat(Math.max(hold.start + .10, LEAD_IN_SECONDS)) - eps);
    const t = time(b), end = time(Math.floor(beat(hold.end - .10) + eps));
    const len = Math.min(end - t, Math.floor(4 / period) * period);
    if (len < 2 || !targets.mpm || !p.bodyMix[0] ||
      plan.active.some((span) => t < span.end && t + len > span.start) ||
      longSquats.some((n) => t - endOf(n) < p.squatGap)) continue;
    longSquats.push({ k: 'squat', t, b, len });
  }
  bodies.push(...longSquats);
  bodies.sort((a, b) => a.t - b.t);
  const open = (t: number) => playable(t) && !restAt(t) &&
    bodies.every((b) => t < b.t - 1e-9 || t > endOf(b) + 1e-9);
  const rolls: Attack[] = [];
  const runSpans: Span[] = [];
  const measuredRolls = measuredRuns(rhythm, period, stems);
  for (const run of measuredRolls) {
    const valid = (t: number) => open(t) && (!rolls.length || t - rolls.at(-1)!.t >= punchGap - eps);
    const { events } = run;
    const times = burstTimes(events, valid) ?? events.map((e) => e.t);
    for (const [i, t] of times.entries()) if (valid(t)) {
      rolls.push({ t, run, score: 0, event: { ...events[i], stem: run.stem, accent: false, support: false } });
    }
    runSpans.push({ start: run.events[0].t, end: run.events.at(-1)!.t + eps * 2 });
  }
  const measured: Attack[] = stems
    ? stems.bars.flatMap((b) => stems.attacks[b.index].filter((e) => workAt(e.t) || !e.support || b.pulses.some((p) => p.t === e.t && p.stem === e.stem))
      .map((e) => ({ t: e.t, event: e, score: (e.support ? 12 : 32) + Math.min(6, 6 * e.strength) })))
    : [...new Set(rhythm.bars.flatMap((b) => b.points.filter((p) => p.strong && p.audible !== false).map((p) => p.peak)))]
      .map((t) => ({ t, score: 32, event: { t, strength: .5, voice: 'mid', stem: 'other', accent: false, support: false } }));
  const attacks = measured.filter((e) => open(e.t) && !held(e.t) && !runSpans.some((r) => contains(r, e.t))).sort((a, b) => a.t - b.t);
  const quiet = attacks.filter((e) => !workAt(e.t));
  const selected = chooseAttacks(quiet, quiet.length, rolls.filter((r) => !workAt(r.t)));
  const desired = targets.hpm / 60;
  for (const work of plan.work) {
    const length = work.end - work.start;
    // At ordinary dance tempos the eighth-note backbone already falls in the workout range.
    const eighthRate = 2 / period;
    const defaultRate = eighthRate >= 4 && eighthRate <= 6 ? eighthRate : 5;
    const rate = targets.hpm === presets.hard.hpm ? defaultRate : desired;
    const fill: Attack[] = [];
    for (let slot = Math.round(beat(work.start) * 4); time(slot / 4) < work.end - eps; slot++) {
      const t = time(slot / 4);
      if (!open(t) || runSpans.some((r) => contains(r, t))) continue;
      const bar = stems?.bars[Math.floor(beat(t) / rhythm.meter + eps)];
      const drums = bar?.lead === 'drums';
      fill.push({ t, score: slot % 4 === 0 ? 7 : slot % 2 === 0 ? 5 : drums ? 2 : 1 });
    }
    const first = lowerBound(attacks, work.start - eps);
    const last = lowerBound(attacks, work.end - eps);
    const fixed = rolls.filter((r) => contains(work, r.t));
    const neighbours = [...selected, ...rolls].filter((e) =>
      !contains(work, e.t) && (Math.abs(e.t - work.start) < punchGap || Math.abs(e.t - work.end) < punchGap));
    const options = [...attacks.slice(first, last), ...fill].filter((e) =>
      neighbours.every((other) => Math.abs(e.t - other.t) >= punchGap - eps));
    selected.push(...chooseAttacks(options, Math.round(rate * length), fixed));
  }
  selected.sort((a, b) => a.t - b.t);

  const mix = p.punchMix, total = mix.reduce((sum, x) => sum + x, 0);
  const quotas = mix.map((x) => Math.round(selected.length * x / total));
  const kinds = [1, 2, 3] as const;
  const powerSlots = selected.flatMap((h, i) => {
    if (h.run || (selected[i + 2]?.t ?? Infinity) - h.t < powerRecovery - eps) return [];
    const voice = h.event?.voice;
    const falling = voice === 'low' && selected[i - 1]?.event?.voice === 'high';
    const family = voice === 'snare' ? 1 : voice === 'high' ? 2 : voice === 'kick' || falling ? 3 : 0;
    const weight = h.event ? 3 + Math.min(4, h.event.strength * 4) : 0;
    const phase = Math.abs(beat(h.t) - Math.round(beat(h.t)));
    return [{ i, family, weight: weight + (1 - 2 * phase), upper: (selected[i + 2]?.t ?? Infinity) - h.t >= .40 }];
  });
  const directions = new Map<number, number>();
  // Assign accent families first, and distribute secondary power strokes by meter.
  for (const kind of kinds) {
    const pool = powerSlots.filter((h) => h.family === kind && (kind !== 2 || h.upper)).sort((a, b) => b.weight - a.weight);
    for (const { i } of pool.slice(0, quotas[kind])) {
      directions.set(i, kind);
      quotas[kind]--;
    }
  }
  for (const slot of powerSlots.sort((a, b) => b.weight - a.weight)) {
    if (directions.has(slot.i)) continue;
    const allowed = slot.upper ? kinds : [1, 3] as const;
    const kind = allowed.reduce<number>((a, b) => quotas[a] >= quotas[b] ? a : b, 1);
    if (quotas[kind] <= 0) continue;
    directions.set(slot.i, kind);
    quotas[kind]--;
  }
  let punches = selected.map((h, i): PunchNote => {
    const hand: Hand = i % 2 ? 'R' : 'L';
    const kind = directions.get(i);
    const dir = kind === 1 ? otherHand(hand) : kind === 2 ? 'U' : kind === 3 ? 'D' : 'F';
    const phase = Math.floor(i / 2) % 3;
    const row = dir === 'U' ? 'high' : dir === 'D' || phase === 0 ? 'low' : phase === 2 ? 'high' : 'mid';
    return { k: 'punch', t: h.t, b: beat(h.t), hand, dir, row, col: phase === 1 ? (hand === 'L' ? -1 : 1) : 0 };
  });
  const measuredTimes = new Set(selected.filter((e) => e.event).map((e) => e.t));
  if (stems) {
    const phase = (span: Pick<Span, 'start' | 'end'>, bar: Pick<Span, 'start' | 'end'>) =>
      [Math.round((Math.max(bar.start, span.start) - bar.start) / period),
        Math.round((Math.min(bar.end, span.end) - bar.start) / period)].join('/');
    const copies = new Map<string, typeof stems.bars>();
    for (const bar of stems.bars) {
      const roles = plan.breathers.filter((span) => span.start < bar.end - eps && span.end > bar.start + eps)
        .map((span) => span.kind + phase(span, bar));
      const key = [bar.first, ...roles].join('|');
      const family = copies.get(key) ?? [];
      family.push(bar);
      copies.set(key, family);
    }
    for (const family of copies.values()) {
      if (family.length < 2) continue;
      const pulses = (bar: Span) => punches.filter((n) => contains(bar, n.t) && !measuredTimes.has(n.t)).length;
      const [first, ...others] = family.sort((a, b) => pulses(a) - pulses(b));
      const template = punches.filter((n) => contains(first, n.t));
      const replaced = punches.filter((n) => others.some((b) => contains(b, n.t)));
      const proposed = others.flatMap((bar) => template.flatMap((note) => {
        const t = note.t + bar.start - first.start;
        if (!measuredTimes.has(note.t) && workAt(t) && open(t)) return [{ note: { ...note, t, b: beat(t) }, measured: false }];
        const matching = [...rolls, ...attacks].filter((e) => contains(bar, e.t) && e.event && Math.abs(e.t - t) <= .035)
          .sort((a, b) => Number(!!b.run) - Number(!!a.run) || Math.abs(a.t - t) - Math.abs(b.t - t))[0];
        if (!matching) return [];
        const [start, end] = matching.event!.attack ?? [matching.t, matching.t];
        const measured = !matching.run && t >= start && t <= end && open(t) ? t : matching.t;
        return [{ note: { ...note, t: measured, b: beat(measured) }, measured: true }];
      }));
      if (proposed.length !== template.length * others.length ||
        rolls.some((r) => others.some((bar) => contains(bar, r.t)) && !proposed.some(({ note }) => note.t === r.t))) continue;
      const pattern = [...template, ...proposed.map((p) => p.note)];
      const untouched = punches.filter((n) => !template.includes(n) && !replaced.includes(n));
      const legal = (notes: PunchNote[]) => {
        const last: Partial<Record<Hand, PunchNote>> = {};
        let streak = 1;
        return notes.every((note, i) => {
          const previous = notes[i - 1], same = last[note.hand];
          streak = previous?.hand === note.hand ? streak + 1 : 1;
          last[note.hand] = note;
          return streak <= p.sameHandMax && (!previous || note.t - previous.t >= punchGap - eps) &&
            (!same || note.t - same.t >= handRecovery(same) - eps);
        });
      };
      const reversedPhase = pattern.map((n): PunchNote => ({
        ...n, hand: otherHand(n.hand), col: -n.col, dir: n.dir === 'L' || n.dir === 'R' ? otherHand(n.dir) : n.dir,
      }));
      const trial = [pattern, reversedPhase, pattern.map((n): PunchNote => ({ ...n, dir: 'F' })),
        reversedPhase.map((n): PunchNote => ({ ...n, dir: 'F' }))]
        .map((ns) => [...untouched, ...ns].sort((a, b) => a.t - b.t)).find(legal);
      if (!trial || plan.work.some((w) => {
        const size = w.end - w.start;
        const rate = trial.filter((n) => contains(w, n.t)).length / size;
        const old = punches.filter((n) => contains(w, n.t)).length / size;
        return old >= 4 - eps && old <= 6 + eps && (rate < 4 - eps || rate > 6 + eps);
      })) continue;
      replaced.forEach((n) => measuredTimes.delete(n.t));
      proposed.forEach(({ note, measured }) => { if (measured) measuredTimes.add(note.t); });
      punches = trial;
    }
  }
  const motifs: Motif[] = [];
  for (const run of measuredRolls) {
    const hits = rolls.filter((e) => e.run === run);
    if (hits.length < 2) continue;
    motifs.push({ kind: 'jab', start: hits[0].t, end: hits.at(-1)!.t + .001,
      hits: hits.map((e) => e.t), eventTimes: hits.map((e) => e.event!.t), bands: [0, 1, 1], division: run.division,
      group: Math.floor(beat(hits[0].t) / rhythm.meter) });
  }
  punches = punches.filter((n) => bodies.every((body) => clearsBody(n, body)));
  const stemTimes = a.stems ? Object.values(a.stems.events).flatMap((events) => events.map((event) => event.t)) : [];
  const squatPunches = planSquatPunches(longSquats, punches, s, p.squatPunches,
    seededRandom(s.id + '/squat', 'hard', s.seed), stemTimes, false);
  punches = [...punches, ...squatPunches].sort((a, b) => a.t - b.t);
  const lead = stems ? stems.bars.flatMap((bar) => bar.pulses.filter((e) => e.stem === bar.lead)) :
    rhythm.bars.flatMap((bar) => bar.points.filter((e) => e.strong && e.audible).map((e) => ({ t: e.peak, strength: e.strength })));
  lead.sort((a, b) => a.t - b.t);
  const weakness = (span: Span) => {
    const events = lead.slice(lowerBound(lead, span.start - eps), lowerBound(lead, span.end - eps));
    const hold = stems?.holds.some((h) => h.start <= span.start + period && h.end >= span.start + period * .6);
    const gap = !events.some((e) => e.t < span.start + period - eps);
    return (hold ? -2 : gap ? -1 : 0) + events.reduce((sum, e) => sum + e.strength, 0) / (span.end - span.start);
  };
  const protectedRuns = runSpans.map((span, i) => {
    const hits = rolls.filter((e) => e.run === measuredRolls[i]);
    return { start: Math.min(span.start, hits[0]?.t ?? Infinity), end: Math.max(span.end, hits.at(-1)?.t ?? -Infinity) };
  });
  const broken = breakPunchStretches(punches, bodies, plan.breathers, protectedRuns, rhythm, s, p, weakness);
  plan.extraBreathers = broken.extra;
  return { punches: broken.punches, bodies, motifs, intervals: plan, runs: [],
    measuredTimes: new Set(broken.punches.filter((n) => measuredTimes.has(n.t)).map((n) => n.t)) };
}
