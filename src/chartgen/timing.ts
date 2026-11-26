import type { BodyNote } from '../game/types';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { Difficulty } from '../songs/library';
import { bodyLead, bodyRecovery, endOf } from './body';
import type { Span } from './pacing';
import type { Omission } from './repeatBodies';
import { barGroups, mean, gridVariants, type GridPoint, type Rhythm } from './rhythm';
import { presets, type Tuning } from './settings';
import { rollHandGap, type Motif } from './motifs';
import { handPhases } from './hands';

export type Slot = GridPoint & {
  key: number;
  motif?: { kind: Motif['kind']; index: number; start: number; end: number };
};
interface Position {
  key: number;
  slots: Slot[];
  score: number;
  missed: Omission[];
  beat: number;
  t: number;
}
interface Pattern {
  positions: Position[];
  score: number;
  count: number;
}
export const densityBands = { easy: [85, 130], normal: [120, 175], hard: [240, 400] } as const;
export const peakLimits = { easy: 160, normal: 220, hard: 400 } as const;

function legalCount(n: number, p: Tuning) {
  return (
    n % p.repeats === 0 &&
    Math.ceil(n / p.repeats / p.comboLength[1]) <= Math.floor(n / p.repeats / p.comboLength[0])
  );
}

// Keep grid identity while allowing small onset and recovery corrections inside each cell.
function patterns(
  positions: Position[],
  groupSize: number,
  d: Difficulty,
  period: number,
  powerCycle: number,
) {
  const gap = presets[d].gap;
  interface Path {
    tail: Position;
    prev?: Path;
    score: number;
    step: number;
    run: number;
    count: number;
  }
  const paths: Path[][] = [];
  const best: (Path | undefined)[] = [];
  for (const [i, next] of positions.entries()) {
    const ends: Path[] = [];
    ends[1] = { tail: next, score: next.score, step: 0, run: 1, count: 1 };
    for (let j = 0; j < i; j++) {
      const prev = positions[j];
      if (next.t - prev.t < gap - 1e-6 || next.beat === prev.beat) continue;
      const step = Math.round((next.beat - prev.beat) * 12);
      for (const old of paths[j]) {
        if (!old) continue;
        if (
          powerCycle > 1 &&
          old.prev &&
          (old.count - 2) % powerCycle === 0 &&
          next.t - old.prev.tail.t < presets[d].powerGap - 1e-6
        )
          continue;
        const run = old.step === step ? old.run + 1 : 2;
        if ((step === 6 && run > (d !== 'easy' ? 8 : 4)) || (step === 3 && (d === 'easy' || run > 4)))
          continue;
        const stream = next.slots[0].strong && prev.slots[0].strong && (step === 6 || step === 3);
        const melodyAccent = step === 3 ? 1 + Math.min(2, next.slots[0].melody) : 0.55;
        const power = old.prev && next.t - old.prev.tail.t >= presets[d].powerGap - 1e-6;
        const score = old.score + next.score + (stream ? melodyAccent : 0) +
          (power ? (powerCycle === 1 ? 2.6 : 0.65) : 0);
        const n = old.count + 1;
        if (!ends[n] || score > ends[n].score)
          ends[n] = { tail: next, prev: old, score, run, step, count: n };
      }
    }
    paths.push(ends);
    for (const path of ends)
      if (path && (!best[path.count] || path.score > best[path.count]!.score)) best[path.count] = path;
  }
  const result: Pattern[] = [{ positions: [], score: 0, count: 0 }];
  for (const path of best) {
    if (!path) continue;
    const selected: Position[] = [];
    for (let node: Path | undefined = path; node; node = node.prev) selected.push(node.tail);
    result.push({
      positions: selected.reverse(),
      score: path.score * groupSize,
      count: selected.reduce((sum, p) => sum + p.slots.length, 0),
    });
  }
  return result;
}

export function planPunchTimes(
  r: Rhythm,
  d: Difficulty,
  p: Tuning,
  period: number,
  bodies: BodyNote[],
  rests: Span[],
  weight: (t: number) => number,
  wanted: number,
  automatic: boolean,
  random: () => number,
  omitted: Omission[],
  alignment: number,
  powerCycle: number,
  exactCopies: boolean,
  fixed: Slot[] = [],
  motifs: Motif[] = [],
) {
  const width = r.beatsPerUnit,
    units = barGroups(r);
  const groups: typeof units = [];
  const widths: number[] = [];
  // Two adjacent unrelated units can share the parity budget across their boundary.
  for (let i = 0; i < units.length; i++) {
    const group = units[i],
      next = units[i + 1];
    if (
      group.length === 1 &&
      next?.length === 1 &&
      next[0].index === group[0].index + 1 &&
      next[0].feel === group[0].feel
    ) {
      groups.push([{ ...group[0], points: [...group[0].points, ...next[0].points] }]);
      widths.push(2 * width);
      i++;
    } else {
      groups.push(group);
      widths.push(width);
    }
  }
  const guardHits = bodies.flatMap((n) =>
    n.k === 'guard' ? Array.from({ length: n.count }, (_, j) => n.t + j * n.interval) : [],
  );
  let key = 0;

  const alternatives: Position[][] = [];
  const menus = groups.map((bars, groupIndex) => {
    const positions: Position[] = [];
    const groupStart = bars[0].index * width;
    for (const [j, point] of bars[0].points.entries()) {
      const id = key++,
        metric = point.gridBeat % 1 === 0 ? 1 : (point.gridBeat * 2) % 1 === 0 ? 0.5 : 0;
      const phase = point.gridBeat - groupStart;
      const nominal = point.t - (point.b - point.gridBeat) * period;
      const jitter = random() * 0.06;
      if (!point.audible || bars.some((bar) => bar.points[j]?.audible === false)) continue;
      const shifts = gridVariants(point, period);
      for (const shift of shifts) {
        if (
          phase + shift / period < 0 ||
          phase * period + shift > widths[groupIndex] * period - presets[d].gap + 1e-6
        )
          continue;
        const slots: Slot[] = [],
          missed: Omission[] = [];
        if (bars.some((bar) => {
          const c = bar.points[j];
          if (!c) return false;
          const t = nominal + (c.gridBeat - point.gridBeat) * period + shift;
          return motifs.some((m) => t >= m.start - presets[d].gap + 1e-6 &&
            t < Math.max(m.body ?? 0, m.end + presets[d].gap - 1e-6));
        })) continue;
        for (const bar of bars) {
          const c = bar.points[j];
          if (!c) continue;
          const b = c.gridBeat + shift / period,
            t = Math.round((nominal + (c.gridBeat - point.gridBeat) * period + shift) * 1e6) / 1e6;
          if (t < LEAD_IN_SECONDS || b < 0 || t >= r.duration) continue;
          const reason = rests.some((x) => t >= x.start - 1e-7 && t < x.end + 1e-7)
            ? 'rest'
            : bodies.some((n) => t >= n.t - bodyLead - 1e-7 && t <= endOf(n) + bodyRecovery + 1e-7)
              ? 'body'
              : undefined;
          if (reason) missed.push({ bar: bar.index, b, kind: 'punch', reason });
          else slots.push({ ...c, b, t, strong: Math.abs(c.peak - t) <= 0.04, key: id });
        }
        if (!slots.length || (exactCopies && missed.length)) continue;
        const evidence = mean(
          slots.map(
            (c) =>
              (c.strong ? 10 : 0) +
              Math.log1p(c.strength) +
              Math.log1p(c.melody) * 0.65 +
              weight(c.t) * 0.6 -
              Math.min(0.12, Math.abs(c.t - c.peak)) * 5,
          ),
        );
        const score =
          evidence +
          metric * 0.2 +
          jitter -
          Math.abs(shift) * 1.5 -
          (missed.length ? 12 + (12 * missed.length) / bars.length : 0);
        positions.push({ key: id, slots, missed, beat: point.gridBeat, t: nominal + shift, score });
      }
    }
    // Partial clearance within a repeated unit can change the alternating hand at later slots.
    // Prefer a common playable template; wholly rested copies can safely omit the complete unit.
    alternatives.push(positions);
    const byMask = new Map<string, Position[]>();
    for (const x of positions) {
      const mask = x.missed.map((o) => o.bar).join(',');
      if (!byMask.has(mask)) byMask.set(mask, []);
      byMask.get(mask)!.push(x);
    }
    const menu: Pattern[] = [{ positions: [], score: 0, count: 0 }];
    for (const xs of byMask.values()) {
      const options = patterns(xs, bars.length, d, period, powerCycle);
      for (const opt of options) if (opt.count) menu.push(opt);
    }
    if (byMask.size > 1) {
      for (const option of patterns(positions, bars.length, d, period, powerCycle)) {
        if (!option.count) continue;
        const parity = new Map<number, number>();
        const compatible = bars.every((bar) => {
          let index = 0;
          for (const pos of option.positions) {
            if (pos.missed.some((n) => n.bar === bar.index)) continue;
            const expected = parity.get(pos.key);
            if (expected !== undefined && expected !== index % 2) return false;
            parity.set(pos.key, index++ % 2);
          }
          return index % alignment === 0;
        });
        if (compatible) menu.push(option);
      }
    }
    return menu.sort((a, b) => a.count - b.count);
  });

  // Even-sized motifs keep the leading hand identical regardless of the intervening music.
  // Singletons at the end can complete a combo when its repeat count is odd.
  const repeated = groups.filter((group) => group.length > 1).flat();
  const firstRepeat = Math.min(...repeated.map((b) => b.index)),
    lastRepeat = Math.max(...repeated.map((b) => b.index));
  const freeParity = (i: number) => groups[i][0].index < firstRepeat || groups[i][0].index > lastRepeat;
  let active = menus.map((menu) => menu[0]);
  let total = 0;
  const cap = Math.floor(peakLimits[d] / 6);
  let checkPhase = fixed.length > 0;
  function legalReplacement(g: number, opt: Pattern) {
    const notes = [...fixed, ...active.flatMap((pat, i) => (i === g ? opt : pat).positions.flatMap((p) => p.slots))]
      .sort((a, b) => a.t - b.t);
    if (fixed.length) {
      if (!handPhases(notes, presets[d].powerGap, p.sameHandMax === 1)) return false;
    } else if (checkPhase) {
      const phase = new Map<number, number>();
      for (const [index, n] of notes.entries()) {
        if (phase.has(n.key) && phase.get(n.key) !== index % 2) return false;
        phase.set(n.key, index % 2);
      }
    }
    const times = [...guardHits, ...notes.map((n) => n.t)].sort((a, b) => a - b);
    for (let i = cap; i < times.length; i++) if (times[i] - times[i - cap] < 10 - 1e-7) return false;
    let step = 0,
      run = 1;
    for (let i = 1; i < notes.length; i++) {
      const n = notes[i], prev = notes[i - 1], same = notes[i - 2];
      if (n.motif && n.motif.kind !== 'accents' && prev.motif?.start === n.motif.start) {
        if (same?.motif?.start === n.motif.start && n.t - same.t < rollHandGap - 1e-6) return false;
        step = 0;
        run = 1;
        if (same?.motif?.start === n.motif.start || !same) continue;
        if (n.t - same.t < (same.motif?.kind === 'drum' ||
          (same.motif?.kind === 'accents' && same.motif.index % 2) ? presets[d].powerGap : 0.45) - 1e-6) return false;
        continue;
      }
      if (n.t - prev.t < presets[d].gap - 1e-6) return false;
      if (same && n.t - same.t < (same.motif?.kind === 'drum' ||
        (same.motif?.kind === 'accents' && same.motif.index % 2) ? presets[d].powerGap : 0.45) - 1e-6)
        return false;
      if (
        powerCycle > 1 &&
        i >= 2 &&
        (i - 2) % powerCycle === 0 &&
        notes[i].t - notes[i - 2].t < presets[d].powerGap - 1e-6
      )
        return false;
      if (n.motif || prev.motif) {
        step = 0;
        run = 1;
        continue;
      }
      const delta = Math.round((notes[i].gridBeat - notes[i - 1].gridBeat) * 12);
      run = delta === step ? run + 1 : 2;
      step = delta;
      if ((step === 6 && run > (d !== 'easy' ? 8 : 4)) || (step === 3 && (d === 'easy' || run > 4)))
        return false;
    }
    return true;
  }
  let complete = active.slice(),
    bestQuality = -Infinity;
  let reachedMinimum = false;
  const minimum = (densityBands[d][0] * r.duration) / 60 - guardHits.length - fixed.length;
  function consider(plan: Pattern[], count: number) {
    if ((!fixed.length && !legalCount(count, p)) || !count) return;
    if (
      powerCycle > 1 && !fixed.length &&
      !Array.from({ length: p.comboLength[1] - p.comboLength[0] + 1 }, (_, j) => p.comboLength[0] + j).some(
        (length) => length % 2 === 0 && count % (p.repeats * length) === 0,
      )
    )
      return;
    const strong = plan.reduce(
      (n, pat) => n + pat.positions.reduce((a, pos) => a + pos.slots.filter((s) => s.strong).length, 0),
      0,
    );
    const misses = plan.reduce((n, pat) => n + pat.positions.reduce((a, pos) => a + pos.missed.length, 0), 0);
    const targetCoverage = 0.875;
    const shortfall = Math.max(0, (count + fixed.length) * targetCoverage - strong - fixed.length);
    const quality = automatic
      ? count - 15 * shortfall - Math.max(0, minimum - count) * 30 - Math.min(20, misses) * 0.4
      : count;
    const inRange = !automatic || count >= minimum;
    if ((inRange && !reachedMinimum) || (inRange === reachedMinimum && quality > bestQuality)) {
      reachedMinimum = inRange;
      bestQuality = quality;
      complete = plan.slice();
    }
  }
  for (;;) {
    const choices = menus.flatMap((menu, i) =>
      menu
        .filter(
          (opt) =>
            opt.count > active[i].count &&
            total + opt.count - active[i].count <= wanted &&
            (opt.positions.length % alignment === 0 || freeParity(i) || checkPhase),
        )
        .map((opt) => ({ i, opt, gain: (opt.score - active[i].score) / (opt.count - active[i].count) })),
    );
    choices.sort((a, b) => b.gain - a.gain);
    const next = choices.find((c) => legalReplacement(c.i, c.opt));
    if (!next && !checkPhase && total < minimum) {
      checkPhase = true;
      continue;
    }
    if (!next) break;
    total += next.opt.count - active[next.i].count;
    active[next.i] = next.opt;
    consider(active, total);
  }
  for (const [i, menu] of menus.entries())
    for (const opt of menu) {
      const n = total - active[i].count + opt.count;
      if (
        n <= 0 ||
        n > wanted ||
        (!fixed.length && !legalCount(n, p)) ||
        opt.count >= active[i].count ||
        (opt.positions.length % alignment && !freeParity(i) && !checkPhase)
      )
        continue;
      if (!legalReplacement(i, opt)) continue;
      const plan = active.slice();
      plan[i] = opt;
      consider(plan, n);
    }
  if (bestQuality === -Infinity) complete = active;
  // A loudest fixed-cardinality path can be blocked by a neighbouring ten-second window.
  // Fill individual unused onsets in the retained path before declaring the lower bound infeasible.
  active = complete.slice();
  total = active.reduce((n, pat) => n + pat.count, 0);
  if (total < minimum && total < wanted) {
    checkPhase = true;
    const ranked = alternatives
      .flatMap((xs, i) => xs.map((pos) => ({ i, pos })))
      .sort((a, b) => b.pos.score - a.pos.score);
    for (const { i, pos } of ranked) {
      if (total + pos.slots.length > wanted || active[i].positions.some((other) => other.key === pos.key))
        continue;
      const prev = active[i];
      const opt = {
        positions: [...prev.positions, pos],
        count: prev.count + pos.slots.length,
        score: prev.score + pos.score,
      };
      if (!legalReplacement(i, opt)) continue;
      active[i] = opt;
      total += pos.slots.length;
      consider(active, total);
      if (total >= minimum && legalCount(total, p)) break;
    }
  }
  const chosen = complete.flatMap((m) => m.positions);
  omitted.push(...chosen.flatMap((p) => p.missed));
  return [...fixed, ...chosen.flatMap((p) => p.slots)].sort((a, b) => a.t - b.t);
}
