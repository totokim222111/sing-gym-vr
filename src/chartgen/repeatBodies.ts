import type { BodyNote } from '../game/types';
import { LEAD_IN_SECONDS } from '../game/chart';
import { round } from './analysis';
import { bodyLead, bodyRecovery, endOf } from './body';
import { overlaps, type Span } from './pacing';
import { barGroups, type Rhythm } from './rhythm';
import { bodyKinds, type Tuning } from './settings';
import { isRoll, rollRecovery, type Motif } from './motifs';

export interface Omission {
  bar: number;
  b: number;
  kind: 'punch' | BodyNote['k'];
  reason: 'rest' | 'body';
}
export function repeatBodies(
  proposals: BodyNote[],
  r: Rhythm,
  p: Tuning,
  period: number,
  offset: number,
  duration: number,
  rests: Span[],
  omitted: Omission[],
  exactCopies: boolean,
  protectMelody = false,
  motifs: Motif[] = [],
  required: BodyNote[] = [],
) {
  const groups = barGroups(r);
  const copiesPerUnit = r.bars.map(() => 1);
  for (const group of groups) for (const b of group) copiesPerUnit[b.index] = group.length;
  const target = bodyKinds.map((k) => proposals.filter((n) => n.k === k).length);
  let quotas = target.slice();
  let placed: BodyNote[] = [];
  let misses: Omission[] = [];
  const oneKind = p.bodyMix.filter((x) => x > 0).length === 1;
  const firstStep = proposals.find((n) => n.k === 'step')?.side ?? 'L';
  const firstWeave = proposals.find((n) => n.k === 'weave')?.dir ?? 'LR';
  const barKey = (b: number) =>
    r.bars[Math.floor(b / r.beatsPerUnit)].first * r.beatsPerUnit + (b % r.beatsPerUnit);

  // Replaying the sparse body schedule also checks the parity of copied steps and weaves.
  function legal(notes: BodyNote[]) {
    let squat = -Infinity,
      lateral = -Infinity,
      streak = 0,
      steps = 0,
      weaves = 0;
    const directions = new Map<number, number>();
    for (const [i, n] of notes.entries()) {
      const old = notes[i - 1];
      if (old && n.t - endOf(old) < bodyLead + bodyRecovery - 1e-6) return false;
      streak = old?.k === n.k && (!oneKind || n.t - old.t < 8 * period - 1e-6) ? streak + 1 : 1;
      if (n.k === 'squat') {
        if (n.t - squat < p.squatGap - 1e-6) return false;
        squat = endOf(n);
      }
      if (n.k === 'step' || n.k === 'weave') {
        if (n.t - lateral < p.weaveMs / 1000 - 1e-6 || streak > (n.k === 'step' ? p.stepMax : p.weaveMax))
          return false;
        lateral = n.t;
        const key = barKey(n.b),
          parity = (n.k === 'step' ? steps++ : weaves++) % 2;
        if (directions.has(key) && directions.get(key) !== parity) return false;
        directions.set(key, parity);
      }
    }
    return true;
  }
  function place(proposal: BodyNote) {
    const k = bodyKinds.indexOf(proposal.k);
    if (!quotas[k]) return;
    const choices = groups
      .flatMap((group) =>
        Array.from({ length: r.beatsPerUnit }, (_, j) => {
          const beats = group.map((bar) => bar.index * r.beatsPerUnit + j);
          let proximity = Math.min(...beats.map((b) => Math.abs(proposal.b - b)));
          if (protectMelody) {
            // A hold spilling into a different refrain can suppress a playable motif in
            // every copy of that refrain. Prefer boundaries with less shared melody.
            for (const b of beats) {
              const unit = Math.floor(b / r.beatsPerUnit);
              const lo = Math.max(0, Math.floor(b - bodyLead / period));
              const hi = Math.floor(b + (endOf(proposal) - proposal.t + bodyRecovery) / period);
              for (let beat = lo; beat <= hi; beat++) {
                const other = Math.floor(beat / r.beatsPerUnit);
                if (other !== unit) proximity += (2 * (copiesPerUnit[other] ?? 1)) / beats.length;
              }
            }
          }
          return { beats, proximity };
        }),
      )
      .sort((a, b) => a.proximity - b.proximity);
    for (const { beats } of choices) {
      const copy: BodyNote[] = [],
        missing: Omission[] = [];
      for (const b of beats) {
        const n = { ...proposal, b, t: round(offset + b * period) };
        if (n.t < Math.max(LEAD_IN_SECONDS, Math.min(8 * period, duration * 0.18)) || endOf(n) + bodyRecovery >= duration) {
          copy.length = 0;
          break;
        }
        if (motifs.some((m) =>
          overlaps(m, { start: n.t - bodyLead, end: endOf(n) + bodyRecovery }) ||
          (isRoll(m) && n.t >= m.start && n.t < m.hits.at(-1)! + rollRecovery - 1e-6))) {
          copy.length = 0;
          break;
        }
        if (rests.some((rest) => overlaps({ start: n.t - bodyLead, end: endOf(n) + bodyRecovery }, rest))) {
          missing.push({ bar: Math.floor(b / r.beatsPerUnit), b, kind: n.k, reason: 'rest' });
        } else copy.push(n);
      }
      if (!copy.length || copy.length > quotas[k] || (exactCopies && missing.length)) continue;
      const merged = [...placed, ...copy].sort((a, b) => a.t - b.t);
      if (!legal(merged)) continue;
      placed.splice(0, placed.length, ...merged);
      misses.push(...missing);
      quotas[k] -= copy.length;
      return;
    }
  }
  const lateralFirst = [...proposals].sort(
    (a, b) => Number(b.k === 'step' || b.k === 'weave') - Number(a.k === 'step' || a.k === 'weave'),
  );
  let best: BodyNote[] = [],
    bestMisses: Omission[] = [];
  for (const order of [
    proposals,
    lateralFirst,
    [...proposals].reverse(),
    [...proposals].sort((a, b) => Number(b.k === 'squat') - Number(a.k === 'squat')),
    [...lateralFirst].reverse(),
  ]) {
    quotas = target.slice();
    placed = required.map((note) => ({ ...note }));
    misses = [];
    for (const n of order) place(n);
    if (placed.length > best.length || (placed.length === best.length && misses.length < bestMisses.length)) {
      best = placed;
      bestMisses = misses;
    }
    if (best.length === proposals.length + required.length && !bestMisses.length) break;
  }
  placed = best;
  omitted.push(...bestMisses);
  let steps = 0,
    weaves = 0;
  for (const n of placed) {
    if (n.k === 'step') n.side = steps++ % 2 === 0 ? firstStep : firstStep === 'L' ? 'R' : 'L';
    if (n.k === 'weave') n.dir = weaves++ % 2 === 0 ? firstWeave : firstWeave === 'LR' ? 'RL' : 'LR';
  }
  return placed;
}
