import type { BodyNote, Direction, Hand, PunchNote } from '../game/types';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { Difficulty } from '../songs/library';
import { round } from './analysis';
import { bodyLead, bodyRecovery, endOf } from './body';
import { overlaps, type Span } from './pacing';
import { barGroups, mean, nudgeLimit, type Attack, type Rhythm } from './rhythm';
import { presets, type Tuning } from './settings';
import type { Slot } from './timing';
import { handPhases } from './hands';
import { straightRecovery } from './playability';

const epsilon = 1e-6;
/** Same-hand spacing inside a fast run: 16ths stay playable up to about 187 BPM. */
export const rollHandGap = straightRecovery;
export const rollRecovery = 0.5;
export const otherHand = (hand: Hand): Hand => hand === 'L' ? 'R' : 'L';

interface Detected {
  attacks: Attack[];
  kind: 'roll' | 'accents';
  division: number;
}

export interface Motif extends Span {
  kind: 'jab' | 'drum' | 'accents';
  hits: number[];
  /** Source attack of each hit when a separated transient has multiple measured landmarks. */
  eventTimes?: number[];
  bands: readonly [number, number, number];
  division: number;
  group: number;
  body?: number;
}

export function detectMotifs(rhythm: Rhythm, period: number, fullRuns = false): Detected[] {
  const attacks = rhythm.attacks ?? [];
  const found: Detected[] = [];
  const occupied = (t: number) => found.some(({ attacks }) =>
    t >= attacks[0].t - epsilon && t <= attacks.at(-1)!.t + epsilon,
  );
  for (const division of [4, 2]) {
    const step = period / division;
    if (division === 2 && step > 0.3) continue;
    const tolerance = Math.min(0.048, step * 0.25);
    for (let i = 0; i < attacks.length; i++) {
      const first = attacks[i];
      if (occupied(first.t)) continue;
      const run = [first];
      let last = i;
      for (let j = i + 1; j < attacks.length; j++) {
        const next = attacks[j];
        const delta = next.t - run.at(-1)!.t;
        if (occupied(next.t) || delta > step + tolerance) break;
        if (delta < step - tolerance) {
          if (division === 2 || next.strength > first.strength * 0.65) break;
          continue;
        }
        if (Math.min(first.strength, next.strength) < 0.42 * Math.max(first.strength, next.strength)) break;
        run.push(next);
        last = j;
      }
      if (run.length < 5) continue;
      i = last;
      const burst = fullRuns ? run : run.filter((a) => a.t - first.t <= 2 * period + tolerance / 2);
      if ((fullRuns || run.length <= 2 * division + 2) && burst.length >= 5 &&
        Math.min(...burst.map((a) => a.strength)) >= 0.42 * Math.max(...burst.map((a) => a.strength)))
        found.push({ kind: 'roll', attacks: burst, division });
    }
  }

  // A cadence needs clear space around the attacks and a break at the phrase end.
  const accents = attacks.filter((a, i) => a.strength >= 0.55 &&
    a.strength >= 0.62 * Math.max(attacks[i - 1]?.strength ?? 0, attacks[i + 1]?.strength ?? 0));
  let phrase: Attack[] = [];
  for (const [i, attack] of accents.entries()) {
    const prev = phrase.at(-1);
    if (!prev || attack.t - prev.t > 2.2 * period || attack.t - prev.t < Math.max(0.32, period * 0.59) ||
      attack.valley > Math.min(attack.strength, prev.strength) * 0.33) phrase = [];
    if (occupied(attack.t)) {
      phrase = [];
      continue;
    }
    phrase.push(attack);
    const next = accents[i + 1]?.t ?? rhythm.duration;
    if (next - attack.t >= Math.max(0.7, period * 1.2)) {
      if (phrase.length >= 3 && !found.some((m) => m.attacks[0].t > phrase[0].t && m.attacks[0].t < attack.t))
        found.push({ kind: 'accents', attacks: phrase, division: 0 });
      phrase = [];
    }
  }
  // A bass cadence can stay sparse even with offbeat accompaniment. Inspect the
  // last three separated bass anchors before the break, using bass flux for contrast.
  const bass = attacks.map((attack, i) => ({ attack, i })).filter(({ attack: a }) =>
    a.strength >= 0.75 && a.bands[0] > 1.02 * a.bands[1] && a.bands[0] > a.bands[2]);
  for (const [i, { attack, i: attackIndex }] of bass.entries()) {
    const next = attacks[attackIndex + 1]?.t ?? rhythm.duration;
    if (i < 2 || next - attack.t < Math.max(0.7, period * 1.25)) continue;
    const cadence = bass.slice(i - 2, i + 1).map((a) => a.attack);
    if (cadence.some((a, j) => occupied(a.t) || a.valley > a.strength * 0.35 ||
      (j > 0 && Math.abs((a.t - cadence[j - 1].t) / period - 1) > 0.16))) continue;
    if (found.some((m) => m.attacks[0].t >= cadence[0].t && m.attacks[0].t <= attack.t)) continue;
    const offbeats = attacks.filter((a) => a.t > cadence[0].t && a.t < attack.t && !cadence.includes(a));
    if (offbeats.some((a) => a.bands[0] >= 0.8 * mean(cadence.map((c) => c.bands[0])))) continue;
    found.push({ kind: 'accents', attacks: cadence, division: 0 });
  }
  return found.sort((a, b) => a.attacks[0].t - b.attacks[0].t);
}

export const isRoll = (m: Motif) => m.kind !== 'accents';
export const rollHits = (motifs: Motif[]) => new Map(motifs.filter(isRoll).flatMap((m) => m.hits.map((t) => [t, m] as const)));

export function motifPunch(slot: Slot, hand: Hand): PunchNote {
  const { t, b, motif } = slot;
  const { kind, index } = motif!;
  const dir: Direction = kind === 'drum' ? 'D' : kind === 'accents' && index % 2 ? otherHand(hand) : 'F';
  return { t, b, k: 'punch', hand, dir, row: kind === 'drum' ? 'low' : 'mid', col: 0 };
}

export function motifSlots(
  rhythm: Rhythm, d: Difficulty, period: number, offset: number, rests: Span[], wanted: number,
  focus: { jab?: boolean; range?: Span; squat?: boolean; peakCap?: number; onlyStraightDoubles?: boolean } = {},
) {
  const width = rhythm.beatsPerUnit;
  const families = new Map(barGroups(rhythm).map((group) => [group[0].index, group]));
  const motifs: Motif[] = [];
  const slots: Slot[] = [];
  const ranges = (m: Motif) => ({ start: m.start - presets[d].powerGap, end: m.end + presets[d].powerGap });
  const shape = (m: Detected) => {
    const { attacks, division } = m;
    if (m.kind === 'accents') return attacks;
    const eighths = division === 4 ? attacks.filter((_, i) => i % 2 === 0) : attacks;
    if (d === 'easy') return [...new Set([...eighths, attacks.at(-1)!])];
    return attacks;
  };
  const detected = detectMotifs(rhythm, period);
  for (const m of detected) {
    if (m.kind === 'accents' && focus.range && !focus.squat) continue;
    if (m.kind === 'roll' && focus.range && !focus.jab) continue;
    const attacks = shape(m);
    const [low, mid, high] = [0, 1, 2].map((i) => mean(m.attacks.map((a) => a.bands[i])));
    const bands = [low, mid, high] as const;
    const kind = m.kind === 'accents' ? 'accents' : focus.jab || low < high * 1.08 ? 'jab' : 'drum';
    const first = m.attacks[0].t, last = m.attacks.at(-1)!.t;
    const firstBar = Math.max(0, Math.floor((first - offset) / period / width));
    const lastBar = Math.floor((last - offset) / period / width);
    const source = rhythm.bars[firstBar];
    if (!source) continue;
    const family = families.get(source.first)!;
    if (!focus.range && source.first !== firstBar && detected.some((prior) =>
      prior.kind === m.kind && Math.abs(prior.attacks[0].t + (firstBar - source.first) * width * period - first) < 0.06))
      continue;
    if (m.kind === 'roll' && rhythm.bars.slice(firstBar, lastBar + 1).some((bar) => bar.feel !== 'straight')) continue;

    // Use the recorded attack offsets when playable. A common shift preserves the pulse
    // when onset jitter would otherwise put alternating hands below the recovery limit.
    const regular = m.kind === 'roll';
    const exact = attacks.map((a) => a.t);
    const cells = exact.map((t, i) => {
      const bar = rhythm.bars[Math.max(0, Math.floor((t - offset) / period / width))];
      const div = bar?.feel === 'ternary' ? 3 : 4;
      const b = regular ? Math.round(((exact[0] - offset) / period) * div) / div +
        Math.round((t - exact[0]) * m.division / period) / m.division
        : Math.round(((t - offset) / period) * div) / div;
      return { t: offset + b * period, limit: nudgeLimit(b, period) };
    });
    const fitCell = (t: number, i: number) => round(Math.min(cells[i].t + cells[i].limit, Math.max(cells[i].t - cells[i].limit, t)));
    const shift = mean(exact.map((t, i) => t - cells[i].t));
    const limit = Math.min(...cells.map((c) => c.limit));
    const grid = cells.map((c) => round(c.t + Math.max(-limit, Math.min(limit, shift))));
    const variants = regular ? [exact.map(fitCell), grid] : [exact.map(fitCell)];
    const safe = (times: number[], sameGap: number) => times.every((t, i) =>
      (!i || kind !== 'accents' || t - times[i - 1] >= presets[d].gap - epsilon) &&
      (i < 2 || t - times[i - 2] >= (kind === 'accents'
        ? i % 2 ? presets[d].powerGap : 0.45
        : sameGap) - epsilon),
    );
    let times: number[] | undefined;
    times = variants.find((v) => v.every((t, i) => Math.abs(t - exact[i]) <= 0.039) && safe(v, rollHandGap));
    if (!times) continue;

    const copies = focus.range ? [source] : family;
    if (!focus.range && lastBar > firstBar && Array.from({ length: lastBar - firstBar }, (_, i) => i + 1).some((i) => {
      const next = rhythm.bars[firstBar + i];
      const nextFamily = next && families.get(next.first);
      return !nextFamily || nextFamily.length !== copies.length || copies.some((bar) =>
        rhythm.bars[bar.index + i]?.first !== next.first);
    })) continue;
    const batch: { motif: Motif; slots: Slot[] }[] = [];
    for (const bar of copies) {
      const delta = (bar.index - firstBar) * width * period;
      const hits = times.map((t) => round(t + delta));
      const motif: Motif = {
        kind, bands, division: m.division, group: first, start: Math.min(round(first + delta), hits[0]),
        end: Math.max(round(last + delta), hits.at(-1)!) + epsilon, hits,
      };
      if (motif.start < Math.max(LEAD_IN_SECONDS, offset, focus.range?.start ?? 0) ||
        motif.end > Math.min(rhythm.duration, focus.range?.end ?? rhythm.duration) ||
        rests.some((r) => overlaps(r, motif)) || motifs.some((other) => overlaps(ranges(other), motif))) continue;
      if (times.some((t, i) => Math.floor(((t - offset) / period + epsilon) / width) - firstBar !==
        Math.floor(((motif.hits[i] - offset) / period + epsilon) / width) - bar.index)) continue;
      if (bar.index !== firstBar && motif.hits.some((t) => !rhythm.attacks?.some((a) => Math.abs(a.t - t) <= 0.04))) continue;
      batch.push({ motif, slots: motif.hits.map((t, i) => {
        const b = (t - offset) / period;
        return {
          t, b, gridBeat: Math.round(b * 4) / 4, peak: round(attacks[i].t + delta), strong: true, audible: true,
          strength: attacks[i].strength, melody: mean(attacks[i].bands.slice(1)), bands: attacks[i].bands,
          key: -slots.length - i - 1, motif: { kind, index: i, start: motif.start, end: motif.hits.at(-1)! },
        };
      }) });
    }
    if (!batch.length || (!focus.range && batch.length !== copies.length) ||
      slots.length + batch.length * times.length > wanted) continue;
    const cap = focus.peakCap ?? Infinity;
    const merged = [...slots, ...batch.flatMap((x) => x.slots)].sort((a, b) => a.t - b.t);
    if (merged.some((n, i) => i >= cap && n.t - merged[i - cap].t < 10 - epsilon)) continue;
    if (!handPhases(merged, presets[d].powerGap, focus.onlyStraightDoubles ?? false)) continue;
    motifs.push(...batch.map((x) => x.motif));
    slots.push(...batch.flatMap((x) => x.slots));
  }
  return { motifs: motifs.sort((a, b) => a.start - b.start), slots: slots.sort((a, b) => a.t - b.t) };
}

export function accentBodies(motifs: Motif[], p: Tuning, period: number, offset: number, limit: number, rests: Span[],
  squat: boolean, weave: boolean) {
  const bodies: BodyNote[] = [];
  const len = round(Math.min(p.squatBeats[0], Math.floor((4 + epsilon) / period)) * period);
  const groups = new Map<number, Motif[]>();
  for (const m of motifs) {
    if (m.kind !== 'accents') continue;
    const group = groups.get(m.group) ?? [];
    group.push(m);
    groups.set(m.group, group);
  }
  for (const group of groups.values()) {
    for (const k of ['squat', 'weave'] as const) {
      if (k === 'squat' ? !squat : !weave || group.length > 1) continue;
      const proposals: BodyNote[] = group.map((m) => {
        const b = Math.ceil((m.hits.at(-1)! + bodyLead + epsilon - offset) / period);
        const t = round(offset + b * period);
        return k === 'squat' ? { k, b, t, len } : { k, b, t, dir: 'LR' };
      });
      if (proposals.some((n, i) => {
        const window = { start: n.t - bodyLead, end: endOf(n) + bodyRecovery };
        return window.end >= limit || rests.some((r) => overlaps(r, window)) ||
          motifs.some((m) => m !== group[i] && (overlaps(m, window) ||
            (isRoll(m) && n.t >= m.start && n.t < m.hits.at(-1)! + rollRecovery - epsilon)));
      })) continue;
      const merged = [...bodies, ...proposals].sort((a, b) => a.t - b.t);
      let squatEnd = -Infinity, lateral = -Infinity, weaves = 0;
      if (merged.some((n, i) => {
        if (i && n.t - endOf(merged[i - 1]) < bodyLead + bodyRecovery - epsilon) return true;
        if (n.k === 'weave') {
          if (n.t - lateral < p.weaveMs / 1000 - epsilon) return true;
          lateral = n.t;
          weaves = merged[i - 1]?.k === 'weave' ? weaves + 1 : 1;
          return weaves > p.weaveMax;
        }
        if (n.t - squatEnd < p.squatGap - epsilon) return true;
        squatEnd = endOf(n);
        return false;
      })) continue;
      for (const [i, m] of group.entries()) m.body = proposals[i].t;
      bodies.splice(0, bodies.length, ...merged);
      break;
    }
  }
  return bodies;
}
