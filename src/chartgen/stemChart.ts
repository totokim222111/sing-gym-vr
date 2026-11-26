import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyNote, Hand, PunchNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import { bodyLead, bodyRecovery, endOf } from './body';
import { handRecovery, powerRecovery, punchGap } from './playability';
import { frontLimits, type ComboRun } from './combos';
import { handPhases } from './hands';
import { otherHand, rollHandGap, rollRecovery, type Motif } from './motifs';
import { type Pulse, type StemPlan, type StemRun } from './stemPhrases';
import { defaultMaxRun, presets, seededRandom, type Settings, type Tuning } from './settings';
import { peakLimits } from './timing';
import type { StemEvent } from './stemAnalysis';

type Hit = { t: number; key: number; event: StemEvent; note: PunchNote; run?: StemRun };
const epsilon = 1e-6;
const byTime = (a: { t: number }, b: { t: number }) => a.t - b.t;

function peakCount(hits: Hit[]) {
  let left = 0,
    peak = 0;
  for (const [i, h] of hits.entries()) {
    while (h.t - hits[left].t >= 10 - epsilon) left++;
    peak = Math.max(peak, i - left + 1);
  }
  return peak;
}

/** Choose measured crests jointly so adjacent strokes keep both hands reachable. */
export function burstTimes(events: StemEvent[], eligible: (t: number) => boolean) {
  const times = events.map((e) => e.t);
  const spaced = (t: number, i: number) => eligible(t) && (!i || t - times[i - 1] >= punchGap - epsilon);
  if (times.every(spaced)) return times;
  interface Choice {
    t: number;
    cost: number;
    prev?: Choice;
  }
  let path: Choice[] = [{ t: -Infinity, cost: 0 }];
  for (const e of events) {
    const next: Choice[] = [];
    for (const t of new Set([e.t, ...(e.landmarks ?? []), ...(e.attack ?? [])])) {
      if (!eligible(t)) continue;
      const prev = path.find((p) => t - p.t >= punchGap - epsilon);
      if (prev) next.push({ t, cost: prev.cost + Math.abs(t - e.t), prev });
    }
    if (!next.length) return;
    path = next.sort((a, b) => a.cost - b.cost);
  }
  let best: Choice | undefined = path[0];
  for (let i = events.length - 1; i >= 0 && best; i--) {
    times[i] = best.t;
    best = best.prev;
  }
  return times;
}

/** Recheck both neighbours on insertion. The fast same-hand recovery belongs
 * exclusively to two articulations in the same measured burst. */
function playable(notes: Hit[], d: Difficulty, p: Tuning, added: Set<Hit>, allowRunPeak: boolean) {
  const last: Partial<Record<Hand, Hit>> = {};
  let left = 0,
    newCount = 0,
    streak = 0,
    direction = 0,
    rollEnd = -Infinity;
  for (const [i, h] of notes.entries()) {
    const prev = notes[i - 1],
      n = h.note,
      same = last[n.hand];
    const roll = h.run && h.run === prev?.run;
    if (prev && h.t - prev.t < (roll ? punchGap : presets[d].gap) - epsilon) return false;
    if (
      same &&
      h.t - same.t <
        (h.run && h.run === same.run ? handRecovery(same.note) : same.note.dir === 'F' ? 0.45 : presets[d].powerGap) -
          epsilon
    )
      return false;
    streak = n.hand === prev?.note.hand ? streak + 1 : 1;
    direction = streak > 1 && n.dir === prev.note.dir ? direction + 1 : 1;
    if (
      direction > 2 ||
      (streak > p.sameHandMax &&
        !(p.sameHandMax === 1 && streak === 2 && n.dir === 'F' && prev.note.dir === 'F'))
    )
      return false;
    if (!roll && h.t < rollEnd + rollRecovery - epsilon && n.dir !== 'F') return false;
    if (h.run) rollEnd = h.t;
    last[n.hand] = h;
    if (added.has(h)) newCount++;
    while (h.t - notes[left].t >= 10 - epsilon) {
      if (added.has(notes[left])) newCount--;
      left++;
    }
    if (!allowRunPeak && newCount && i - left + 1 > Math.floor(peakLimits[d] / 6)) return false;
  }
  return true;
}

export function arrangeStems(
  plan: StemPlan,
  s: Settings,
  d: Difficulty,
  p: Tuning,
  targets: { hpm: number; mpm: number },
) {
  const { bars, runs, holds, rhythm } = plan,
    duration = rhythm.duration,
    period = 60 / s.bpm;
  const beat = (t: number) => (t - s.offset) / period;
  const barAt = (t: number) => bars[Math.max(0, Math.floor(beat(t) / rhythm.meter))];
  const random = seededRandom(s.id, d, s.seed);
  const budget = Math.round((targets.hpm * (duration - LEAD_IN_SECONDS)) / 60);
  const maxRun = s.maxRun ?? defaultMaxRun;
  let selected: Hit[] = [];
  let nextKey = 0;
  const rollMotifs = new Map<StemRun, Motif>();
  function insert(batch: Hit[], allowPeak = false, replace?: Set<StemRun>) {
    const kept = replace ? selected.filter((h) => !h.run || !replace.has(h.run)) : selected;
    const merged = [...kept, ...batch].sort(byTime);
    const assigned = handPhases(
      merged.map((h) => ({
        t: h.t,
        key: h.key,
        motif: h.run
          ? {
              kind: h.run.stem === 'vocals' ? 'jab' : 'drum',
              start: h.run.events[0].t,
              end: h.run.events.at(-1)!.t,
              index: 0,
            }
          : h.note.dir !== 'F'
            ? { kind: 'accents', start: h.t, end: h.t, index: 1 }
            : undefined,
      })),
      presets[d].powerGap,
      p.sameHandMax === 1,
    );
    if (!assigned) return false;
    const added = new Set(batch),
      changed = new Set<Hit>();
    const phased = merged.map((h, i) => {
      const hand: Hand = assigned[i] === assigned[0] ? 'L' : 'R';
      const dir = h.note.dir === 'L' || h.note.dir === 'R' ? otherHand(hand) : h.note.dir;
      const hit = { ...h, note: { ...h.note, hand, dir, col: Math.abs(h.note.col) * (hand === 'L' ? -1 : 1) } };
      if (added.has(h)) changed.add(hit);
      return hit;
    });
    if (!playable(phased, d, p, changed, allowPeak)) return false;
    selected = phased;
    return true;
  }
  // Apply identical hand phases to like runs. Prefer sixteenths when two
  // neighbouring phrases compete for the same recovery interval.
  const blocks: StemRun[][] = [];
  const joinGap = Math.min(0.29, period * 0.56);
  for (const r of runs) {
    const block = blocks.at(-1),
      prev = block?.at(-1);
    if (block && prev && prev.stem === r.stem && r.events[0].t - prev.events.at(-1)!.t <= joinGap)
      block.push(r);
    else blocks.push([r]);
  }
  const runGroups = new Map<string, StemRun[][]>();
  const repeated = new Set(bars.filter((b) => b.index !== b.first).map((b) => b.first));
  for (const block of blocks) {
    const r = block[0],
      t = r.events[0].t;
    const bar =
      block
        .flatMap((part) => part.events.map((e) => barAt(e.t)))
        .filter((b) => repeated.has(b.first))
        .sort((a, b) => a.first - b.first)[0] ?? barAt(t);
    const key = [
      bar.first,
      Math.round(((t - bar.start) / period) * 4),
      r.stem,
      ...block.map((x) => x.division + 'x' + x.events.length),
    ].join('/');
    const group = runGroups.get(key) ?? [];
    group.push(block);
    runGroups.set(key, group);
  }
  const runKeys = new Map<number, number>(),
    sharedKeys = new Map<string, number>();
  const ordinal = new Map<number, number>();
  for (const r of runs)
    for (const e of r.events) {
      const bar = barAt(e.t);
      const index = ordinal.get(bar.index) ?? 0;
      ordinal.set(bar.index, index + 1);
      const position = bar.first + '/' + index;
      if (!sharedKeys.has(position)) sharedKeys.set(position, nextKey++);
      runKeys.set(e.t, sharedKeys.get(position)!);
    }
  function commit(copies: StemRun[][], stride: number) {
    const batch: Hit[] = [],
      proposed: Motif[] = [];
    for (const block of copies) {
      const r = block[0];
      const hits = block.flatMap(({ division, events }) => {
        const last = events.length - 1;
        if (maxRun === 'all' || events.length <= maxRun || !Number.isFinite(stride) || (d !== 'easy' && division === 2))
          return events.filter((_, i) => i === 0 || i === last || i % (division === 2 && d === 'easy' && Number.isFinite(stride) ? 1 : stride) === 0);
        if (d !== 'easy') {
          // Count eighths back from the landing so the tail never ends with an
          // extra sixteenth. Leave room for that last gap even on a short tail.
          const fullSpeed = Math.min(maxRun, last - 1);
          return events.filter((_, i) => i < fullSpeed || (i > fullSpeed && (last - i) % 2 === 0));
        }
        const spacing = stride * Math.ceil(last / ((maxRun - 1) * stride));
        return events.filter((_, i) => i === last || i % spacing === 0);
      });
      const eligible = (t: number) =>
        t >= LEAD_IN_SECONDS && t < duration && !holds.some((h) => t > h.start + 0.028 && t < h.end - 0.014);
      let times = burstTimes(hits, eligible);
      while (!times) {
        const tight = hits.findIndex((e, i) => i > 0 && e.t - hits[i - 1].t < punchGap - epsilon);
        if (tight < 1 || hits.length <= 2) return false;
        hits.splice(Math.max(1, tight - 1), 1);
        times = burstTimes(hits, eligible);
      }
      const drum = r.stem === 'drums';
      proposed.push({
        kind: drum ? 'drum' : 'jab',
        start: times[0],
        end: times.at(-1)! + 0.001,
        hits: times,
        eventTimes: hits.map((e) => e.t),
        bands: drum ? [1, 1, 0] : [0, 1, 1],
        division: r.division,
        group: barAt(times[0]).first,
      });
      hits.forEach((e, i) =>
        batch.push({
          t: times[i],
          event: e,
          key: runKeys.get(e.t)!,
          run: r,
          note: {
            k: 'punch',
            t: times[i],
            b: beat(times[i]),
            hand: i % 2 ? 'R' : 'L',
            dir: drum && (times[i + 2] ?? Infinity) - times[i] >= powerRecovery - epsilon ? 'D' : 'F',
            col: 0,
            row: drum ? 'low' : 'mid',
          },
        }),
      );
    }
    if (
      !insert(batch, d !== 'easy' && copies[0].some((r) => r.division === 4), new Set(copies.map((b) => b[0])))
    )
      return false;
    copies.forEach((b, i) => rollMotifs.set(b[0], proposed[i]));
    return true;
  }
  // Reserve the two endpoints of every phrase before spending its neighbours' density budget.
  const groups = [...runGroups.values()].sort(
    (a, b) =>
      b.length - a.length ||
      Math.max(...a[0].map((r) => r.division)) - Math.max(...b[0].map((r) => r.division)),
  );
  for (const stride of d === 'easy' ? [Infinity, 2] : [Infinity, 1]) {
    for (const group of groups) {
      if (!commit(group, stride) && group.length > 1) for (const b of group) commit([b], stride);
    }
  }

  const bodies: BodyNote[] = [];
  const len = Math.min(p.squatBeats[0], Math.floor((4 + epsilon) / period)) * period;
  const gaps = [...plan.cadences, ...holds.map((h) => ({ after: h.start, until: h.end }))].sort(
    (a, b) => a.after - b.after,
  );
  const accents = bars.flatMap((b) => b.pulses.filter((p) => p.accent));
  let squatEnd = -Infinity,
    weaveTime = -Infinity,
    weaveLeft = true,
    weaveStreak = 0;
  for (const gap of gaps) {
    if (
      !targets.mpm ||
      gap.after < LEAD_IN_SECONDS ||
      gap.until - gap.after < bodyLead + bodyRecovery + 0.25 ||
      bodies.length >= Math.ceil((targets.mpm * duration) / 60)
    )
      continue;
    const b = Math.ceil(beat(gap.after + bodyLead + 0.001)),
      t = s.offset + b * period;
    const clear = (end: number) =>
      end + bodyRecovery < gap.until &&
      !accents.some((e) => e.t >= t - bodyLead && e.t <= end + bodyRecovery) &&
      !selected.some((h) => h.t >= t - rollRecovery && h.t <= end + bodyRecovery);
    if (bodies.length && t - endOf(bodies.at(-1)!) < bodyLead + bodyRecovery) continue;
    if (p.bodyMix[0] && t - squatEnd >= p.squatGap && clear(t + len)) {
      bodies.push({ k: 'squat', t, b, len });
      squatEnd = t + len;
      weaveStreak = 0;
    } else if (p.bodyMix[1] && weaveStreak < p.weaveMax && t - weaveTime >= p.weaveMs / 1000 && clear(t + 0.25)) {
      bodies.push({ k: 'weave', t, b, dir: weaveLeft ? 'LR' : 'RL' });
      weaveLeft = !weaveLeft;
      weaveTime = t;
      weaveStreak++;
    }
  }
  // Cadences come first. For continuous grooves, replace a light piece of
  // the phrase with a body cue rather than dropping the level's movement mix.
  const wantedMoves = Math.round(targets.mpm * duration / 60);
  const mixTotal = p.bodyMix.reduce((sum, x) => sum + x, 0);
  const kinds = ['squat', 'weave', 'step', 'guard'] as const;
  const kindCount = kinds.map((kind) => bodies.filter((b) => b.k === kind).length);
  const validBody = (note: BodyNote) => endOf(note) + bodyRecovery < duration &&
    !bars.some((bar) => repeated.has(bar.first) && bar.start < endOf(note) + bodyRecovery && bar.end > note.t - bodyLead) &&
    bodies.every((b) => endOf(note) + bodyRecovery + bodyLead <= b.t || endOf(b) + bodyRecovery + bodyLead <= note.t) &&
    !selected.some((h) => h.t >= note.t - Math.max(bodyLead, rollRecovery) && h.t <= endOf(note) + bodyRecovery);
  for (let slot = 0; bodies.length < wantedMoves && slot < wantedMoves; slot++) {
    const center = LEAD_IN_SECONDS + (slot + 0.5) * (duration - LEAD_IN_SECONDS) / wantedMoves;
    let best: { note: BodyNote; score: number; kind: number } | undefined;
    const start = Math.ceil(beat(Math.max(LEAD_IN_SECONDS, center - 4 * period)));
    const last = Math.floor(beat(Math.min(duration, center + 4 * period)));
    for (let b = start; b <= last; b++) {
      const t = s.offset + b * period;
      for (const [i, kind] of kinds.entries()) {
        if (!p.bodyMix[i]) continue;
        if (kind === 'guard' && kindCount[i] >= Math.floor(wantedMoves * p.bodyMix[i] / mixTotal)) continue;
        const note: BodyNote = kind === 'squat' ? { k: kind, b, t, len } :
          kind === 'weave' ? { k: kind, b, t, dir: 'LR' } :
          kind === 'step' ? { k: kind, b, t, side: 'L' } : { k: kind, b, t, count: 3, interval: period / 2 };
        if (!validBody(note)) continue;
        const before = bodies.filter((n) => n.t < t).at(-1);
        const after = bodies.find((n) => n.t > t);
        if (kind === 'squat' && bodies.some((n) => n.k === 'squat' &&
          (n.t < t ? t - endOf(n) : n.t - endOf(note)) < p.squatGap)) continue;
        if ((kind === 'weave' || kind === 'step') && [before, after].some((n) =>
          (n?.k === 'weave' || n?.k === 'step') && Math.abs(n.t - t) < p.weaveMs / 1000)) continue;
        const impact = barAt(t).pulses.filter((e) => e.t >= t - bodyLead && e.t <= endOf(note) + bodyRecovery)
          .reduce((sum, e) => sum + (e.accent ? 2 : .55) + Math.min(1, e.strength), 0);
        const quota = wantedMoves * p.bodyMix[i] / mixTotal;
        const score = 5 * (quota - kindCount[i]) / Math.max(1, quota) - impact - .4 * Math.abs(t - center) + (b % rhythm.meter === 0 ? .4 : 0);
        if (!best || score > best.score) best = { note, score, kind: i };
      }
    }
    if (!best) continue;
    bodies.push(best.note);
    bodies.sort((a, b) => a.t - b.t);
    kindCount[best.kind]++;
  }
  let weaveStreakAfterFill = 0, stepStreak = 0;
  weaveLeft = true;
  let stepLeft = true;
  for (let i = 0; i < bodies.length; i++) {
    const n = bodies[i];
    const previous = bodies[i - 1];
    weaveStreakAfterFill = n.k === 'weave' ? (previous?.k === 'weave' ? weaveStreakAfterFill + 1 : 1) : 0;
    stepStreak = n.k === 'step' ? (previous?.k === 'step' ? stepStreak + 1 : 1) : 0;
    if (weaveStreakAfterFill > p.weaveMax || stepStreak > p.stepMax) {
      bodies.splice(i--, 1);
      continue;
    }
    if (n.k === 'weave') { n.dir = weaveLeft ? 'LR' : 'RL'; weaveLeft = !weaveLeft; }
    if (n.k === 'step') { n.side = stepLeft ? 'L' : 'R'; stepLeft = !stepLeft; }
  }
  const punchBudget = budget - bodies.reduce((sum, n) => sum + (n.k === 'guard' ? n.count : 0), 0);
  const bodyBlocks = (time: number) =>
    bodies.some((n) => time >= n.t - bodyLead && time <= endOf(n) + bodyRecovery);
  const ordinary = new Map<string, { pulses: Pulse[]; score: number; tie: number }>();
  for (const bar of bars) {
    for (const e of bar.pulses) {
      if (
        e.t < LEAD_IN_SECONDS ||
        e.t < s.offset ||
        bodyBlocks(e.t) ||
        holds.some((h) => e.t > h.start + 0.028 && e.t < h.end - 0.014) ||
        runs.some((r) => e.t >= r.events[0].t - 0.03 && e.t <= r.events.at(-1)!.t + 0.03)
      )
        continue;
      const phase = beat(e.t) - bar.index * rhythm.meter;
      const cell = Math.round(phase * 4);
      const key = [bar.first, e.stem, cell].join('/');
      const family = ordinary.get(key);
      if (family) family.pulses.push(e);
      else
        ordinary.set(key, {
          pulses: [e],
          tie: random(),
          score:
            (e.accent ? 12 : 0) +
            (e.support ? -1 : 0) +
            Math.log1p(e.strength) * 1.6 +
            (cell % 4 === 0 ? 0.85 : cell % 2 === 0 ? 0.4 : 0),
        });
    }
  }
  let ordinaryCount = 0,
    fronts = 0;
  type Family = { pulses: Pulse[]; score: number; tie: number };
  function makeHits(family: Family, straight: boolean): Hit[] {
    const { pulses } = family,
      e = pulses[0];
    const isLow = e.voice === 'kick' || e.voice === 'low' || e.stem === 'bass';
    const upper = !straight && (e.voice === 'high' || (isLow && family.tie > 0.45));
    const key = nextKey++;
    const high =
      upper &&
      !pulses.some((e) => bodies.some((n) => n.k === 'squat' && e.t > endOf(n) && e.t <= endOf(n) + period));
    return pulses.map((pulse) => ({
      t: pulse.t,
      event: pulse,
      key,
      note: {
        k: 'punch',
        hand: 'L',
        b: beat(pulse.t),
        t: pulse.t,
        dir: straight ? 'F' : upper ? 'U' : 'R',
        row: straight && isLow ? 'low' : high ? 'high' : 'mid',
        col: straight ? 0 : -1,
      },
    }));
  }
  const ranked = [...ordinary.values()].sort((a, b) => b.score - a.score || a.tie - b.tie);
  const used = new Set<Family>();
  for (const source of bars) {
    const copies = bars.filter((b) => b.first === source.index);
    if (copies.length < 2) continue;
    const common = ranked.filter(
      (f) =>
        barAt(f.pulses[0].t).first === source.index &&
        f.pulses.length === copies.length &&
        new Set(f.pulses.map((e) => barAt(e.t).index)).size === copies.length,
    );
    // Insert a whole repeating bar together. Trying its first hand in isolation would
    // create an illegal string of left punches before the answering right hands exist.
    const wanted = source.sparse
      ? common.length
      : Math.max(2, Math.round((targets.hpm * (source.end - source.start)) / 60));
    for (let count = Math.min(common.length, wanted); count >= 2; count--) {
      const portion = common.slice(0, count).sort((a, b) => a.pulses[0].t - b.pulses[0].t);
      const allowance = Math.floor(count * frontLimits[d]);
      const batch = portion.flatMap((f, i) => makeHits(f, i === 0 || i > count - allowance));
      if (!insert(batch)) continue;
      portion.forEach((f) => used.add(f));
      ordinaryCount += batch.length;
      fronts += batch.filter((h) => h.note.dir === 'F').length;
      break;
    }
  }
  for (const family of ranked) {
    const { pulses } = family,
      e = pulses[0];
    if (used.has(family) || (!e.accent && selected.length + pulses.length > punchBudget)) continue;
    const front = fronts + pulses.length <= (ordinaryCount + pulses.length) * frontLimits[d];
    const wantsFront =
      e.voice === 'kick' ||
      e.voice === 'low' ||
      e.stem === 'bass' ||
      (e.voice !== 'snare' && family.tie < p.punchMix[0] / 100);
    const straight = front && wantsFront;
    const batch = makeHits(family, straight);
    if (insert(batch)) {
      ordinaryCount += batch.length;
      if (straight) fronts += batch.length;
    }
  }
  // A busy accompaniment can supply missing subdivisions when the lead alone
  // cannot reach the normal target. Sparse lead phrases still own their rests.
  if (d === 'normal' && selected.length < punchBudget * 0.97) {
    const support = new Map<string, Pulse[]>();
    for (const bar of bars) {
      if (bar.sparse && bar.activity.drums < .06) continue;
      for (const e of plan.attacks[bar.index]) {
        if (!e.support || e.voice === 'hat' || bar.activity[e.stem] < 0.15 * bar.activity[bar.lead] ||
          e.t < LEAD_IN_SECONDS || bodyBlocks(e.t) ||
          holds.some((h) => e.t > h.start + 0.028 && e.t < h.end - 0.014) ||
          runs.some((r) => e.t >= r.events[0].t - 0.03 && e.t <= r.events.at(-1)!.t + 0.03)) continue;
        const cell = Math.round((beat(e.t) - bar.index * rhythm.meter) * 4);
        const key = [bar.first, e.stem, cell].join('/');
        const family = support.get(key) ?? [];
        if (!family.some((other) => barAt(other.t) === bar)) family.push(e);
        support.set(key, family);
      }
    }
    const choices = [...support.values()].filter((e) => e.length === bars.filter((b) => b.first === barAt(e[0].t).first).length)
      .sort((a, b) => b[0].strength - a[0].strength);
    for (const pulses of choices) {
      if (selected.length + pulses.length > punchBudget) continue;
      insert(makeHits({ pulses, score: 0, tie: 0 }, true));
    }
  }

  // A copied beat can have exactly the same relative time when both measured
  // attacks cover that phase. Keep the performance timing wherever they do not overlap.
  const aligned = new Map<number, number>();
  for (const first of repeated) {
    const members = bars.filter((b) => b.first === first);
    const slices = members.map((b) => selected.filter((h) => h.t >= b.start && h.t < b.end));
    if (!slices.every((xs) => xs.length === slices[0].length)) continue;
    const changes = new Map<number, number>();
    for (let j = 0; j < slices[0].length; j++) {
      const hits = slices.map((xs) => xs[j]);
      if (!hits.every((h) => h.key === hits[0].key)) continue;
      const left = Math.max(...hits.map((h, i) => (h.event.attack?.[0] ?? h.event.t) - members[i].start));
      const right = Math.min(...hits.map((h, i) => (h.event.attack?.[1] ?? h.event.t) - members[i].start));
      if (right < left) continue;
      const phase = Math.min(right, Math.max(left, hits[0].t - members[0].start));
      const times = members.map((b) => b.start + phase);
      if (
        times.some(
          (t, i) =>
            t < Math.max(LEAD_IN_SECONDS, members[i].start) ||
            t >= members[i].end ||
            bodyBlocks(t) ||
            holds.some((h) => t > h.start + 0.028 && t < h.end - 0.014) ||
            bodies.some(
              (n) => n.k === 'squat' && hits[i].note.row === 'high' && t > endOf(n) && t <= endOf(n) + period,
            ),
        )
      )
        continue;
      hits.forEach((h, i) => changes.set(h.t, times[i]));
    }
    if (!changes.size) continue;
    const trial = selected.map((h) => {
      const t = changes.get(h.t);
      return t === undefined ? h : { ...h, t, note: { ...h.note, t, b: beat(t) } };
    });
    // Changes remain in their own event, so ordering and run membership must survive.
    if (
      trial.some((h, i) => i > 0 && h.t <= trial[i - 1].t) ||
      peakCount(trial) > Math.max(Math.floor(peakLimits[d] / 6), peakCount(selected)) ||
      !playable(trial, d, p, new Set(), false)
    )
      continue;
    selected = trial;
    for (const [from, to] of changes) aligned.set(from, to);
  }
  for (const m of rollMotifs.values()) {
    m.hits = m.hits.map((t) => aligned.get(t) ?? t);
    m.start = m.hits[0];
    m.end = m.hits.at(-1)! + 0.001;
  }
  const result = {
    punches: selected.map((h) => h.note),
    bodies,
    motifs: [...rollMotifs.values()].sort((a, b) => a.start - b.start),
    runs: [] as ComboRun[],
  };
  return result;
}
