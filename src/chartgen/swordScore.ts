import { LEAD_IN_SECONDS } from '../game/chart';
import { bodyEnd } from '../game/bodyJudge';
import type { Difficulty } from '../songs/library';
import type { Analysis } from './analysis';
import type { GeneratedChart } from './generate';
import { loudnessScale } from './loudness';
import { measuredRolls, sameRiff, workPhrases } from './musicPhrases';
import type { Span } from './pacing';
import { fitsNoteWindow } from './ruleLimits';
import {
  minBodyRate,
  resolveSwordLimits,
  resolveRestLimits,
  type Settings,
  type SwordLimits,
} from './settings';
import { between, type SongPlan } from './songPlan';
import { lowerBound } from './stemAnalysis';
import { nudgeLimit, strongPeaks } from './rhythm';
import { families, type Family, type SwordBody } from './swordMotion';

export const inSpan = (t: number, p: Span) => t >= p.start && t < p.end;
export interface SwordPhrase extends Span {
  family: Family;
  mirror: boolean;
  lead?: string;
}
export interface Slot {
  t: number;
  strength: number;
  high: number;
  roll: boolean;
}

/** Shared mix evidence. The boxing grid already reads the same spectral peaks. Keep recorded
 * stem events and rolls exact. Only nudge a synthetic subdivision, inside its own grid cell. */
export function swordTiming(a: Analysis) {
  const peaks = strongPeaks(a).map((frame) => ({ t: frame * a.hopSeconds }));
  return (t: number, period: number, gridBeat?: number) => {
    const i = lowerBound(peaks, t);
    const late = peaks[i]?.t ?? Infinity;
    const early = peaks[i - 1]?.t ?? -Infinity;
    const near = t - early < late - t ? early : late;
    const delta = near - t;
    const limit = gridBeat === undefined ? 0 : nudgeLimit(gridBeat, period);
    const shift = Math.abs(delta) <= .04 + limit ? Math.max(-limit, Math.min(limit, delta)) : 0;
    const onset = Math.abs(delta - shift);
    return { t: shift ? Number((t + shift).toFixed(6)) : t, accent: onset <= .04 ? 1.6 - 12 * onset : 0 };
  };
}

export function phraseScore(c: GeneratedChart, a: Analysis, s: Settings, end: number, random: () => number) {
  const meter = c.editGrid?.meter ?? s.beatsPerBar ?? 4;
  const bar = (meter * 60) / s.bpm;
  const phrases = workPhrases(c, a, meter, end, c.musicalRests).flatMap((p) => {
    // Long eight-bar riffs have a four-bar answer. Keep the lead and musical
    // boundaries, varying the sword pattern on the internal downbeat.
    if (c.duration <= 90 || p.end - p.start <= 4 * bar + 0.001) return [p];
    const mid = s.offset + Math.round(((p.start + p.end) / 2 - s.offset) / bar) * bar;
    return [
      { ...p, end: mid },
      { ...p, start: mid },
    ];
  });
  const { patterns } = resolveSwordLimits(s, c.difficulty.id);
  const used: SwordPhrase[] = [];
  for (const [i, p] of phrases.entries()) {
    const pool = families.filter(
      (f) =>
        f !== 'rolls' &&
        (patterns === 'full' || f !== 'arcs') &&
        (patterns !== 'cardinal' || f !== 'windmill'),
    );
    const recent = used.filter((q) => q.end > p.start - 60);
    const score = (f: Family) =>
      (p.calm && f === 'oneHand'
        ? 2
        : p.strong && (f === 'doubles' || f === 'jumps')
          ? 1.5
          : p.regular && f === 'stream'
            ? 1
            : 0) -
      recent.filter((q) => q.family === f).length * 3 -
      (used.at(-1)?.family === f ? 4 : 0) +
      random() * 2;
    const recentFamilies = used.slice(c.duration > 90 ? -3 : -1).map((p) => p.family);
    const choice = pool
      .filter((f) => !recentFamilies.includes(f))
      .map((f) => ({ f, w: score(f) }))
      .sort((x, y) => y.w - x.w)[0].f;
    let riff = i - 1;
    while (riff >= 0 && !sameRiff(phrases[riff], p)) riff--;
    used.push({
      start: p.start,
      end: p.end,
      family: choice,
      mirror: riff >= 0 ? !used[riff].mirror : random() < 0.5,
      lead: p.lead,
    });
  }
  return used;
}

export function swordBodies(c: GeneratedChart, a: Analysis, s: Settings, end: number, minimum: number) {
  const bodies: SwordBody[] = [];
  for (const n of c.notes) {
    if (n.k === 'punch' || n.t < LEAD_IN_SECONDS || bodyEnd(n) > end || !loudnessScale(a.loudness, n.t))
      continue;
    bodies.push(
      n.k === 'guard' ? { t: n.t, b: n.b, k: 'step', side: bodies.length % 2 ? 'R' : 'L' } : { ...n },
    );
  }
  const period = 60 / s.bpm;
  const wanted = Math.max(
    minimum,
    Math.ceil((minBodyRate[c.difficulty.id] * (s.bodyFrequency ?? 1) * a.duration) / 60),
  );
  const rests = c.musicalRests ?? [];
  const beats =
    a.beats.length && a.bpm === s.bpm && a.offset === s.offset
      ? a.beats
      : Array.from({ length: Math.ceil((end - s.offset) / period) }, (_, i) => s.offset + i * period);
  function add(t: number) {
    const b = (t - s.offset) / period,
      side = bodies.length % 2 ? 'L' : 'R';
    bodies.push(
      bodies.length % 3 === 0 && t + 2 * period <= end
        ? { k: 'squat', t, b, len: 2 * period }
        : bodies.length % 3 === 1
          ? { k: 'weave', t, b, dir: side === 'L' ? 'RL' : 'LR' }
          : { k: 'step', t, b, side },
    );
  }
  const open = (t: number) =>
    t >= LEAD_IN_SECONDS &&
    t + 0.25 <= end &&
    loudnessScale(a.loudness, t) > 0.1 &&
    bodies.every((n) => t > bodyEnd(n) + 1 || t + 2 * period + 1 < n.t);
  for (const r of rests)
    if (!bodies.some((n) => inSpan(n.t, r))) {
      const t = beats.find((t) => inSpan(t, r) && open(t));
      if (t !== undefined) add(t);
    }
  while (bodies.length < wanted) {
    const options = beats.filter(open);
    if (!options.length) break;
    const distance = (t: number) =>
      Math.min(t - LEAD_IN_SECONDS, end - t, ...bodies.map((b) => Math.abs(t - b.t)));
    add(options.reduce((best, t) => (distance(t) > distance(best) ? t : best)));
  }
  return bodies.sort((x, y) => x.t - y.t);
}

export function selectSlots(
  a: Analysis,
  s: Settings,
  c: GeneratedChart,
  plan: SongPlan,
  end: number,
  bodies: SwordBody[],
  limits: SwordLimits,
  random: () => number,
  maxSlots: number,
  timing: ReturnType<typeof swordTiming>,
  foundation: readonly { t: number }[],
) {
  const d = c.difficulty.id,
    layer = plan.arrangement[d],
    rests = c.musicalRests ?? [];
  const candidates: Slot[] = [];
  const period = plan.period;
  const restRate = resolveRestLimits(s, d).density;
  const anchor = (time: number, strength: number, high: number, roll = false, gridBeat?: number) => {
    const { t, accent } = timing(time, period, gridBeat);
    if (t < LEAD_IN_SECONDS || t >= end || !loudnessScale(a.loudness, t)) return;
    // Prefer a familiar accent from the preceding difficulty without inserting extra strikes.
    const previous = foundation[lowerBound(foundation, t - .035)];
    const shared = previous && previous.t <= t + .035 ? 1.45 : 0;
    candidates.push({ t, strength: strength + accent + shared + random() * 0.08, high, roll });
  };
  for (const beat of layer.beats) {
    if (!beat.active) continue;
    for (const k of [beat.lead, beat.support] as const) {
      if (k === 'none') continue;
      for (const e of between(plan.features.events[k], beat.start, beat.end))
        anchor(
          e.t,
          (k === beat.lead ? 5 : 2) + Math.min(3, e.strength),
          e.voice === 'high' || e.voice === 'hat' ? 2 : e.voice === 'kick' || e.voice === 'low' ? 0 : 1,
        );
    }
    const grid = c.editGrid;
    const bar = grid?.bars[Math.floor(beat.beat / grid.beatsPerUnit)];
    const division = (bar?.feel ?? grid?.feel) === 'ternary' ? 3 : 4;
    for (let j = 0; j < division; j++) {
      const b = beat.beat + j / division;
      const t = s.offset + b * period;
      if (t >= beat.start - 1e-8 && t < beat.end) anchor(t, j === 0 ? 2 : j === 2 ? 1 : 0, 1, false, b);
    }
  }
  // Fast passages have much more competition from stem runs. Keep the same lead accents audible
  // across modes, below a measured roll but above an unaccented accompaniment.
  const sharedWeight = d === 'hard' ? 7.35 : 6.55;
  for (const n of c.notes)
    if (n.k === 'punch') anchor(n.t, sharedWeight, n.row === 'high' ? 2 : n.row === 'low' ? 0 : 1);
  const rolls = measuredRolls(c, a, end);
  for (const run of layer.runs) {
    const first = run.events[0].t,
      last = run.events.at(-1)!.t;
    // A sustained eighth-note backing is accompaniment. Keep phrase choreography
    // for long grooves; a bounded foreground figure gets the wrist-roll treatment.
    if (run.division === 2 && (run.stem !== 'vocals' || last - first > 4)) continue;
    const figure =
      run.events.length >= 5 &&
      (run.stem !== 'drums' || rolls.some((r) => r.start <= first + 1e-6 && r.end >= last));
    for (const e of run.events) anchor(e.t, figure ? 20 + Math.min(3, e.strength) : 6, 1, figure);
  }
  const chosen: Slot[] = [],
    occupied: { t: number }[] = [...bodies];
  const buckets = new Map<number, number>();
  const width = (c.editGrid?.meter ?? plan.meter) * period;
  for (const hit of candidates.sort((x, y) => y.strength - x.strength || x.t - y.t)) {
    if (chosen.length >= maxSlots) break;
    const { t } = hit,
      rest = rests.find((r) => inSpan(t, r));
    // A rest stays light, not empty: its strongest accents carry one hand at the rest's own pace.
    if (rest && !restRate) continue;
    const i = lowerBound(chosen, t),
      gap = rest ? Math.max(limits.gap, 1 / restRate) : limits.gap;
    if (t - (chosen[i - 1]?.t ?? -Infinity) < gap - 1e-6 || (chosen[i]?.t ?? Infinity) - t < gap - 1e-6)
      continue;
    const bucket = Math.floor((t - s.offset) / width);
    const rate = ({ easy: 1.45, normal: 2.05, hard: 4.65 } satisfies Record<Difficulty, number>)[d];
    const scale = loudnessScale(a.loudness, t);
    // Fractional bar budgets carry across bar lines, including quiet fades.
    const budget =
      Math.floor((bucket + 1) * width * rate * scale) - Math.floor(bucket * width * rate * scale);
    if ((!hit.roll || d !== 'hard') && (buckets.get(bucket) ?? 0) >= budget) continue;
    if (limits.notes15s && !fitsNoteWindow(occupied, t, limits.notes15s)) continue;
    chosen.splice(i, 0, hit);
    occupied.splice(lowerBound(occupied, t), 0, hit);
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1);
  }
  return { chosen, occupied };
}
