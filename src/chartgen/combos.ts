import { directionAtHeight } from '../game/punchLayout';
import type { BodyNote, Direction, Hand, PunchNote, PunchRow } from '../game/types';
import { endOf } from './body';
import { punchKinds, type PunchKind, type Tuning } from './settings';
import type { Slot } from './timing';
import type { Difficulty } from '../songs/library';
import { motifPunch, otherHand, rollRecovery, type Motif } from './motifs';
import { handPhases } from './hands';

export interface ComboRun {
  start: number;
  length: number;
  repeats: number;
}
export const frontLimits = { easy: 0.6, normal: 0.55, hard: 0.60 } as const;

function comboRuns(
  times: Slot[],
  p: Tuning,
  period: number,
  bodies: BodyNote[],
  random: () => number,
  evenBias: number,
) {
  const count = times.length;
  if (!count) return [];
  const [min, max] = p.comboLength;
  const attempts = Math.min(
    1,
    ((count / ((min + max) / 2)) * p.comboBodyChance) / Math.max(1, bodies.length),
  );
  const attachments = bodies.filter(() => random() < attempts);
  const score = new Float64Array(count + 1).fill(-Infinity);
  const choices = new Uint8Array(count + 1);
  const boundary = times.map((c, i) => {
    const next = times[i + 1];
    if (!next) return 0;
    const breakTime = next.t - c.t;
    const body = attachments.find(
      (n) => n.t > c.t && n.t - c.t <= Math.max(1.1, 1.6 * period) && n.t < next.t,
    );
    const fraction = (next.b + 0.12) % 8;
    const phrase = fraction < 0.75 ? 0.6 : fraction < 1.5 ? 0.2 : 0;
    return (
      Math.min(3.3, Math.max(0, (breakTime - 0.48) / period)) +
      phrase +
      (body ? 1.5 + 3 * p.comboBodyChance : 0)
    );
  });
  score[count] = 0;
  for (let start = count - 1; start >= 0; start--) {
    for (let length = min; length <= max; length++) {
      const end = start + length * p.repeats;
      if (end > count || !Number.isFinite(score[end])) continue;
      let reward =
        random() * 1.9 -
        1.4 +
        (length % 2 === 0 ? evenBias : 0) -
        (choices[end] === length ? Math.max(0, 10 - evenBias) : 0);
      for (let i = start; i < end; i++) {
        if ((i - start + 1) % length === 0) reward += boundary[i];
        else reward -= Math.max(0, boundary[i] - 0.75) * 0.4;
      }
      if (reward + score[end] > score[start]) {
        score[start] = reward + score[end];
        choices[start] = length;
      }
    }
  }

  if (!choices[0]) {
    // A very short recording may have room for less than a complete set.
    const result: ComboRun[] = [];
    for (let start = 0; start < count; start += max)
      result.push({ start, length: Math.min(max, count - start), repeats: 1 });
    return result;
  }
  const result: ComboRun[] = [];
  for (let start = 0; start < count;) {
    const length = choices[start];
    result.push({ start, length, repeats: p.repeats });
    start += length * p.repeats;
  }
  return result;
}

export function makeCombos(
  slots: Slot[],
  bodies: BodyNote[],
  p: Tuning,
  period: number,
  spacing: { powerGap: number },
  random: () => number,
  d: Difficulty,
  motifs: Motif[],
) {
  let bestScore = -Infinity;
  let bestFront = Infinity;
  let bestKinds = new Map<number, PunchKind>(),
    bestMixError = 0;
  const ordinary = slots.filter((s) => !s.motif || s.motif.kind === 'accents').length;
  const mixTotal = p.punchMix.reduce((a, b) => a + b, 0);
  const quota = p.punchMix.map((weight) => (ordinary * weight) / mixTotal);
  const maxFront = Math.floor(ordinary * frontLimits[d] + 1e-6);
  const targetPower = Math.max(ordinary - maxFront, Math.round(ordinary - quota[0]));
  const phases = (motifs.length ? handPhases(slots, spacing.powerGap, p.sameHandMax === 1) : undefined) ?? slots.map((_, i) => i % 2);
  const afterHand = new Array<number>(slots.length);
  const nextHand = [Infinity, Infinity];
  for (let i = slots.length - 1; i >= 0; i--) {
    afterHand[i] = nextHand[phases[i]];
    nextHand[phases[i]] = slots[i].t;
  }
  const afterRoll = slots.map((slot) => motifs.some((m) => m.kind !== 'accents' &&
    slot.t > m.hits.at(-1)! && slot.t < m.hits.at(-1)! + rollRecovery - 1e-6));
  const canPower = slots.map((slot, i) => !afterRoll[i] && afterHand[i] - slot.t >= spacing.powerGap - 1e-6 &&
    (p.sameHandMax !== 1 || (phases[i] !== phases[i - 1] && phases[i] !== phases[i + 1])));
  let bestRuns: ComboRun[] = [],
    bestSets = new Map<number, number[]>();
  for (let trial = 0; trial <= 16; trial++) {
    if (trial === 16 && bestFront <= maxFront) break;
    let runs = trial === 16 ? bestRuns : comboRuns(slots, p, period, bodies, random, (trial % 4) * 8)
      .filter(({ start, length, repeats }) => {
        const notes = slots.slice(start, start + length * repeats);
        return !notes.some((s, i) => s.motif ||
          (phases[start + i] ^ phases[start + i - i % length]) !== (phases[start + i % length] ^ phases[start]));
      });
    const parent = slots.map((_, i) => i);
    function root(i: number) {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    }
    const first = new Map<number, number>();
    for (const [i, slot] of slots.entries()) {
      if (slot.motif) continue;
      const old = first.get(slot.key);
      if (old === undefined) first.set(slot.key, i);
      else parent[root(i)] = root(old);
    }
    if (trial === 16) {
      // Keep exercise sets that don't spread a forced straight through the music repeats.
      const forced = new Set(slots.flatMap((slot, i) => !slot.motif && !canPower[i] ? [root(i)] : []));
      runs = runs.filter(({ start, length, repeats }) =>
        Array.from({ length: length * (repeats - 1) }, (_, i) => start + length + i).every((i) =>
          forced.has(root(i)) === forced.has(root(start + (i - start) % length)),
        ),
      );
    }
    // A slot can belong to both a musical repeat and an exercise combo.
    // Constrain the shape at every linked occurrence before choosing its height or power.
    for (const { start, length, repeats } of runs)
      for (let j = length; j < length * repeats; j++) parent[root(start + j)] = root(start + (j % length));
    const sets = new Map<number, number[]>();
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].motif) continue;
      const k = root(i);
      if (!sets.has(k)) sets.set(k, []);
      sets.get(k)!.push(i);
    }
    const classes = [...sets.entries()]
      .map(([key, indices]) => {
        const bands = [0, 1, 2].map((band) => indices.reduce((sum, i) => sum + (slots[i].bands?.[band] ?? 0), 0));
        const scale = bands.reduce((sum, v) => sum + v, 0) || 1;
        const [low, mid, high] = bands.map((v) => v / scale);
        return {
          key, size: indices.length, low, mid, high,
          power: indices.every((i) => canPower[i]),
        };
      })
      .sort((a, b) => Number(b.power) - Number(a.power) || a.high - b.high || b.size - a.size);
    const accents = slots.filter((s) => s.motif?.kind === 'accents');
    const used = [accents.filter((s) => !(s.motif!.index % 2)).length, accents.filter((s) => s.motif!.index % 2).length, 0, 0];
    const kinds = new Map<number, PunchKind>();
    for (const cls of classes) {
      let kind = 0;
      if (cls.power && used[1] + used[2] + used[3] < targetPower) {
        let deficit = -Infinity;
        const character = [0, cls.mid, cls.low, (cls.low + cls.mid) / 2 - cls.high * 0.5];
        for (let k = 1; k < punchKinds.length; k++) {
          if (!p.punchMix[k] && k !== 1) continue;
          const preference = (quota[k] - used[k]) / Math.max(1, ordinary) + character[k] * 0.6;
          if (preference > deficit) {
            deficit = preference;
            kind = k;
          }
        }
      }
      used[kind] += cls.size;
      kinds.set(cls.key, punchKinds[kind]);
    }
    const mixError = used.reduce((n, x, k) => n + Math.abs(x - quota[k]), 0) / 2;
    let identical = 0;
    for (let i = 1; i < runs.length; i++) {
      const a = runs[i - 1],
        b = runs[i];
      if (
        a.length === b.length &&
        Array.from({ length: b.length }, (_, j) => root(a.start + j) === root(b.start + j)).every(Boolean)
      )
        identical++;
    }
    const score = -mixError + Math.min(60, sets.size) * 0.08 - identical * (slots.length + 100) -
      (trial === 16 ? 12 : 0) - 50 * Math.max(0, used[0] - maxFront);
    if (score > bestScore) {
      bestScore = score;
      bestFront = used[0];
      bestRuns = runs;
      bestSets = sets;
      bestKinds = kinds;
      bestMixError = mixError;
    }
  }
  const runs = bestRuns,
    sets = bestSets;
  const punches = new Array<PunchNote>(slots.length);
  const startHand: Hand = random() < 0.5 ? 'L' : 'R';
  const handAt = (i: number) => phases[i] === 0 ? startHand : otherHand(startHand);
  for (const [i, slot] of slots.entries()) if (slot.motif) punches[i] = motifPunch(slot, handAt(i));
  for (const [key, indices] of sets) {
    const kind = bestKinds.get(key)!;
    const rising = indices.some((i) =>
      bodies.some((n) => n.k === 'squat' && slots[i].t > endOf(n) && slots[i].t <= endOf(n) + period + 1e-6),
    );
    const roll = random();
    const row: PunchRow = kind === 'upper' ? (roll < 0.75 && !rising ? 'high' : 'mid')
      : kind === 'down' ? (roll < 0.75 ? 'low' : 'mid')
      : roll < 0.23 ? 'low' : roll > 0.7 && !rising ? 'high' : 'mid';
    const center = kind === 'straight' && random() < 0.22;
    for (const i of indices) {
      const { t, b } = slots[i],
        hand = handAt(i);
      const dir: Direction =
        kind === 'straight' ? 'F' : kind === 'upper' ? 'U' : kind === 'down' ? 'D' : otherHand(hand);
      punches[i] = {
        t,
        b,
        hand,
        k: 'punch',
        dir: directionAtHeight(row, dir),
        row,
        col: center ? 0 : hand === 'L' ? -1 : 1,
      };
    }
  }
  // Centre/side is a free shape bit. Colour equal-length neighbours while changing every
  // linked occurrence together, so adjoining exercise combos remain distinguishable.
  const component = new Int32Array(slots.length);
  for (const [key, indices] of sets) for (const i of indices) component[i] = key;
  const same = (a: ComboRun, b: ComboRun) =>
    a.length === b.length &&
    Array.from({ length: a.length }, (_, j) => {
      const x = punches[a.start + j],
        y = punches[b.start + j];
      return (
        x.row === y.row &&
        Math.abs(x.col) === Math.abs(y.col) &&
        (x.dir === 'R' || x.dir === 'L' ? 'hook' : x.dir) ===
          (y.dir === 'R' || y.dir === 'L' ? 'hook' : y.dir)
      );
    }).every(Boolean);
  for (let pass = 0; pass < 4; pass++)
    for (let i = 1; i < runs.length; i++) {
      const a = runs[i - 1],
        b = runs[i];
      if (!same(a, b)) continue;
      for (let j = 0; j < b.length; j++) {
        const left = component[a.start + j],
          right = component[b.start + j];
        if (left === right) continue;
        for (const k of sets.get(right)!)
          punches[k].col = punches[k].col === 0 ? (punches[k].hand === 'L' ? -1 : 1) : 0;
        break;
      }
    }
  return {
    punches,
    runs,
    mixError: bestMixError / Math.max(1, slots.length),
    identical: runs.filter((run, i) => i > 0 && same(runs[i - 1], run)).length,
    frontExcess: Math.max(0, punches.filter((n, i) => n.dir === 'F' &&
      (!slots[i].motif || slots[i].motif?.kind === 'accents')).length - maxFront),
  };
}
