import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyNote, PunchNote } from '../game/types';
import { endOf } from './body';
import type { Span } from './pacing';
import { timeEpsilon as eps } from './playability';
import type { Rhythm } from './rhythm';
import { presets, type Settings, type Tuning } from './settings';

export type Breather = Span & { kind: 'squat' | 'weave' | 'step' };
export const maxPunchStretch = 7;
export const breathGap = .9;
const kinds = ['squat', 'weave', 'squat', 'weave', 'step', 'weave'] as const;
const movements = ['squat', 'weave', 'step'] as const;

export function breatherKinds(mix: readonly number[], previous: Breather[]) {
  const total = mix[0] + mix[1] + mix[2];
  if (!total || movements.every((_, i) => mix[i] === presets.hard.bodyMix[i])) {
    const preferred = kinds[previous.length % kinds.length];
    return [preferred, ...movements.filter((kind) => kind !== preferred)];
  }
  const deficit = (kind: Breather['kind']) => (previous.length + 1) * mix[movements.indexOf(kind)] / total -
    previous.filter((b) => b.kind === kind).length;
  return [...movements].sort((a, b) => deficit(b) - deficit(a));
}

export function breatherBodies(rest: Breather, settings: Settings, weave: number, step: number): BodyNote[] {
  const period = 60 / settings.bpm;
  const beat = (t: number) => (t - settings.offset) / period;
  if (rest.kind === 'squat') {
    const b = beat(rest.start);
    return [{ k: 'squat', t: rest.start, b: Math.abs(b - Math.round(b)) < eps ? Math.round(b) : b,
      len: Math.round((rest.end - rest.start) / period) * period }];
  }
  if (rest.kind === 'step') {
    const t = (rest.start + rest.end) / 2;
    return [{ k: 'step', t, b: beat(t), side: step % 2 ? 'R' : 'L' }];
  }
  const count = rest.end - rest.start >= 1.65 ? 3 : 2;
  return Array.from({ length: count }, (_, i) => {
    const t = rest.start + i * (rest.end - rest.start - .32) / (count - 1);
    return { k: 'weave', t, b: beat(t), dir: (weave + i) % 2 ? 'RL' : 'LR' };
  });
}

export function punchStretches(punches: readonly { t: number }[]) {
  const stretches: Span[] = [];
  for (const { t } of punches) {
    const previous = stretches.at(-1);
    if (previous && t - previous.end < breathGap - eps) previous.end = t;
    else stretches.push({ start: t, end: t });
  }
  return stretches;
}

export function measuredStretches(runs: Span[]) {
  const stretches: Span[] = [];
  for (const span of runs.slice().sort((a, b) => a.start - b.start)) {
    const previous = stretches.at(-1);
    if (previous && span.start - previous.end < breathGap - eps) previous.end = Math.max(previous.end, span.end);
    else stretches.push({ ...span });
  }
  return stretches;
}

function legalHands(punches: PunchNote[], sameHandMax: number) {
  let streak = 0;
  return punches.every((note, i) => {
    streak = punches[i - 1]?.hand === note.hand ? streak + 1 : 1;
    return streak <= sameHandMax;
  });
}

/** The interval grid covers active music. Check the finished punches too,
 * including quieter material, squat hits and the seams between them. */
export function breakPunchStretches(punches: PunchNote[], bodies: BodyNote[], breathers: Breather[],
  rolls: Span[], rhythm: Rhythm, settings: Settings, tuning: Tuning, weakness: (span: Span) => number) {
  const period = 60 / settings.bpm;
  const beat = (t: number) => (t - settings.offset) / period;
  const time = (b: number) => settings.offset + b * period;
  const meter = rhythm.meter;
  const minBeats = Math.ceil((1 - eps) / period), maxBeats = Math.floor((2 + eps) / period);
  const families = new Map<number, number[]>();
  for (const bar of rhythm.bars) {
    const family = families.get(bar.first) ?? [];
    family.push(bar.index);
    families.set(bar.first, family);
  }
  const byBar: PunchNote[][] = Array.from({ length: rhythm.bars.length }, () => []);
  for (const n of punches) byBar[Math.floor((n.b + eps) / meter)]?.push(n);
  const samePunches: [PunchNote, PunchNote][] = [];
  for (const [first, ...copies] of families.values()) {
    const template = byBar[first];
    for (const index of copies) {
      const copy = byBar[index];
      const shift = (index - first) * meter * period;
      if (copy.length === template.length && copy.every((n, i) => {
        const old = template[i];
        return n.hand === old.hand && n.dir === old.dir && n.row === old.row && n.col === old.col &&
          Math.abs(n.t - old.t - shift) <= .035;
      })) copy.forEach((n, i) => samePunches.push([n, template[i]]));
    }
  }
  const extra: Breather[] = [];
  // Consecutive runs with no punching break form one protected passage.
  const protectedStretches = measuredStretches(rolls);
  const exempt = (s: Span) => protectedStretches.some((r) => s.start >= r.start - eps && s.end <= r.end + eps);
  const overlong = (s: Span) => s.end - s.start > maxPunchStretch + eps && !exempt(s);
  // Translate the whole rest wherever it intersects a repeated bar, so every
  // copy loses the same beats and receives the same motion.
  function copies(start: number, length: number) {
    const shifts = new Set([0]);
    for (const shift of shifts) {
      const b = start + shift;
      if (time(b) < LEAD_IN_SECONDS - eps || time(b + length) > rhythm.duration) return [];
      for (let i = Math.floor((b + eps) / meter); i <= Math.floor((b + length - eps) / meter); i++) {
        const bar = rhythm.bars[i];
        for (const sibling of (bar && families.get(bar.first)) ?? []) shifts.add(shift + (sibling - i) * meter);
      }
    }
    const spans = [...shifts].sort((a, b) => a - b).map((shift) => ({ start: time(start + shift), end: time(start + shift + length) }));
    if (spans.some((s, i) => i > 0 && s.start < spans[i - 1].end - eps)) return [];
    return spans;
  }
  for (;;) {
    const rests = [...breathers, ...extra].sort((a, b) => a.start - b.start);
    const blocked = [...rolls, ...rests, ...bodies.map((n) => ({ start: n.t, end: endOf(n) }))];
    const stretches = punchStretches(punches).filter(overlong);
    let placed = false;
    for (const stretch of stretches) {
      const options = [];
      for (let length = minBeats; length <= maxBeats; length++) {
        const starts = [];
        for (let b = Math.ceil(beat(stretch.start) - eps); time(b) <= stretch.end + eps; b++) starts.push({ b, offGrid: false });
        // A measured gap can fit the full beat count while straddling the grid.
        // Anchor to its edge if the whole-beat rest cannot start on a beat.
        for (const run of rolls) {
          for (const start of [run.end + 4 * eps, run.start - length * period - 4 * eps]) {
            if (start + length * period > stretch.start && start < stretch.end) starts.push({ b: beat(start), offGrid: true });
          }
        }
        for (const { b, offGrid } of starts) {
          const start = time(b);
          const spans = copies(b, length);
          if (!spans.length || spans.some((s) => blocked.some((r) => s.start <= r.end + eps && s.end >= r.start - eps))) continue;
          const into = start - stretch.start;
          const distance = Math.max(0, 4.5 - into, into - 6.5);
          options.push({ spans, offGrid, distance, score: weakness({ start, end: time(b + length) }) + Math.abs(length * period - 1.5) * .1 });
        }
      }
      options.sort((a, b) => Number(a.offGrid) - Number(b.offGrid) || a.distance - b.distance || a.score - b.score);
      for (const { spans } of options) {
        const prior = rests.filter((r) => r.start < spans[0].start);
        for (const kind of breatherKinds(tuning.bodyMix, prior)) {
          const added = spans.map((s) => ({ ...s, kind }));
          const ordered = [...rests, ...added].sort((a, b) => a.start - b.start);
          if (ordered.some((r, i) => r.kind === ordered[i - 1]?.kind && r.kind === ordered[i - 2]?.kind)) continue;
          const remove = (t: number) => spans.some((s) => t >= s.start - eps &&
            (t < s.end - eps || kind === 'squat' && t <= s.end + eps));
          if (samePunches.some(([a, b]) => remove(a.t) !== remove(b.t))) continue;
          const remaining = punches.filter((n) => !remove(n.t));
          const pieces = punchStretches(remaining.filter((n) => n.t >= stretch.start && n.t <= stretch.end));
          if (pieces.some((s) => s.end - s.start >= stretch.end - stretch.start - eps) ||
            overlong(pieces[0] ?? { start: 0, end: 0 }) || !legalHands(remaining, tuning.sameHandMax)) continue;
          const previousBodies = bodies.filter((n) => n.t < spans[0].start).reverse();
          const lastWeave = previousBodies.find((n) => n.k === 'weave');
          const lastStep = previousBodies.find((n) => n.k === 'step');
          const moves = added.flatMap((rest) => breatherBodies(rest, settings,
            Number(lastWeave?.dir === 'LR'), Number(lastStep?.side === 'L')));
          const orderedBodies = [...bodies, ...moves].sort((a, b) => a.t - b.t);
          const steps = orderedBodies.filter((n) => n.k === 'step');
          const weaves = orderedBodies.filter((n) => n.k === 'weave');
          if (steps.some((n, i) => n.side === steps[i - 1]?.side) || weaves.some((n, i) => n.dir === weaves[i - 1]?.dir)) continue;
          bodies.splice(0, bodies.length, ...orderedBodies);
          punches = remaining;
          extra.push(...added);
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
    if (!placed) return { punches, extra: extra.sort((a, b) => a.start - b.start) };
  }
}
