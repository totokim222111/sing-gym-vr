import { relativeDb } from './loudness';
import { bodyEnd } from '../game/bodyJudge';
import type { Hand, SlashNote, SwordChart } from '../game/types';
import type { Difficulty } from '../songs/library';
import { chartStats } from '../records/chartStats';
import { at, type Analysis } from './analysis';
import { musicalChartEnd, type GeneratedChart } from './generate';
import { fitsNoteWindow } from './ruleLimits';
import { levels, minLadderRatio, resolveSwordLimits, seededRandom, type Settings, type SwordLimits } from './settings';
import { lowerBound } from './stemAnalysis';
import { planSong, type SongPlan } from './songPlan';
import { handRest, type Family, type SwordBody } from './swordMotion';
import { SwordFlow, type FlowSlot } from './swordFlow';
import { barLikeness, type Likeness } from './musicEcho';
import { EchoGuide } from './swordEcho';
import { inSpan, phraseScore, sameStrike, selectSlots, swordBodies, swordTiming, type Slot, type SwordPhrase } from './swordScore';
import { intenseSpans, scheduleMusicalRests, type MusicalRest } from './musicalRests';
import { resolveRestLimits } from './settings';

export type GeneratedSword = SwordChart & { phrases: SwordPhrase[]; musicalRests: MusicalRest[] };
export type SwordSet = Record<Difficulty, GeneratedSword>;
/** Hard adds a second target to this share of the strikes at most: towers on the biggest accents. */
const stackShare = 0.03;
/** The sword spacing rule: the per-level minimum gap between strike times
 * (both hands) and, where a level caps fast runs, the breather that follows a
 * burst. The generator and the BeatSaver importer share this one rule. */
export function swordPacer(limits: SwordLimits) {
  const fast = limits.gap * 1.25;
  let burstStart = -Infinity,
    previous = -Infinity;
  return {
    allows(t: number) {
      const delta = t - previous;
      return !(
        delta < limits.gap - 1e-6 ||
        (limits.burst &&
          previous - burstStart >= limits.burst - fast - 1e-6 &&
          (delta <= fast + 1e-6 ? t - burstStart > limits.burst + 1e-6 : delta < limits.breather - 1e-6))
      );
    },
    /** A new strike time was placed. */
    accept(t: number) {
      if (t - previous > fast + 1e-6) burstStart = t;
      previous = t;
    },
  };
}
/**
 * Big accents for both hands at once. Measured rolls and strikes on the beat always stay; a weak strike next to
 * an accent gives way when the hands would not get back in time, or when the run up to the next accent would
 * leave them swinging opposite ways: an even number of single cuts brings both back together.
 */
function planDoubles(slots: readonly Slot[], phrases: readonly SwordPhrase[], bodies: readonly SwordBody[],
  beatOf: (t: number) => number, period: number, limits: SwordLimits) {
  const accents = new Set<number>(), dropped = new Set<number>();
  const target = Math.round((slots.length * limits.doubles) / 2);
  const onBeat = (t: number) => Math.abs(beatOf(t) - Math.round(beatOf(t))) < 0.06;
  const weak = (i: number) => !!slots[i] && !slots[i].roll && !onBeat(slots[i].t);
  // A dodge or a squat keeps both hands on one side or down low: no room for a pair.
  const open = (t: number) => bodies.every((n) => t < n.t - 0.36 || t > bodyEnd(n) + 0.36);
  const strides: [Family[], number][] = [
    [['doubles'], period < 0.42 ? 2 : 1], [['jumps', 'windmill', 'sweeps', 'arcs'], 2],
    [['stream', 'crossovers'], 4], [['jumps', 'sweeps', 'arcs'], 1], [['stream', 'windmill', 'crossovers'], 2],
    [['windmill', 'crossovers', 'stream'], 1],
  ];
  for (const [kinds, stride] of strides) for (const p of phrases) {
    if (!kinds.includes(p.family)) continue;
    for (let i = lowerBound(slots, p.start); i < slots.length && slots[i].t < p.end && accents.size < target; i++) {
      const { t } = slots[i];
      // Inside a fast roll the hands only take turns. A slower figure has room for an accent.
      const roll = slots[i].roll && Math.min(t - (slots[i - 1]?.t ?? -Infinity), (slots[i + 1]?.t ?? Infinity) - t) < 0.24;
      if (roll || accents.has(i) || dropped.has(i) || !onBeat(t) || Math.round(beatOf(t)) % stride || !open(t)) continue;
      const crowd: number[] = [];
      let fits = true;
      for (const step of [-1, 1]) for (let j = i + step; slots[j] && Math.abs(slots[j].t - t) < limits.sameHandGap - 1e-6; j += step) {
        if (dropped.has(j)) continue;
        if (weak(j) && !accents.has(j)) crowd.push(j);
        else fits = false;
      }
      if (!fits || crowd.length > 2) continue;
      accents.add(i);
      for (const j of crowd) dropped.add(j);
    }
  }
  let singles = 0, before = -Infinity;
  for (let i = 0, last = -1; i < slots.length; i++) {
    if (dropped.has(i)) continue;
    if (slots[i].t - before >= handRest) { singles = 0; last = -1; }
    before = slots[i].t;
    if (!accents.has(i)) { singles++; continue; }
    if (singles % 2) {
      const spare = [last + 1, i - 1].find((j) => j > last && j < i && !dropped.has(j) && weak(j));
      if (spare !== undefined) dropped.add(spare);
    }
    singles = 0;
    last = i;
  }
  // Where the music returns, the first time decides which strikes both hands take and which give way.
  for (const p of phrases) {
    if (!p.back) continue;
    for (let j = lowerBound(slots, p.start - sameStrike); j < slots.length && slots[j].t < p.end - sameStrike; j++) {
      const then = slots[j].t - p.back.lag,
        i = lowerBound(slots, then - sameStrike),
        found = i < j && slots[i].t <= then + sameStrike;
      if (found && dropped.has(i) && weak(j)) dropped.add(j);
      else if (found) dropped.delete(j);
      if (found && accents.has(i)) accents.add(j);
      else if (found || dropped.has(j)) accents.delete(j);
    }
  }
  /** The strike after `i` when it can take the accent over, or has one already: on the beat, with room around it. */
  const heir = (i: number) => {
    let j = i + 1;
    while (dropped.has(j)) j++;
    let k = j + 1;
    while (dropped.has(k)) k++;
    const gap = limits.sameHandGap - 1e-6, after = slots[k]?.t ?? Infinity;
    return slots[j] && (accents.has(j) || !accents.has(k)) && onBeat(slots[j].t) && open(slots[j].t) &&
      slots[j].t - slots[i].t >= gap && slots[j].t - slots[i].t < 1.2 && after - slots[j].t >= gap ? j : undefined;
  };
  return { accents, dropped, heir };
}
function realize(
  a: Analysis,
  s: Settings,
  c: GeneratedChart,
  plan: SongPlan,
  timing: ReturnType<typeof swordTiming>,
  likeness: (meter: number) => Likeness | undefined,
  foundation: readonly SlashNote[],
  minimumBodies: number,
  maxCuts = Infinity,
): GeneratedSword {
  const d = c.difficulty.id,
    limits = resolveSwordLimits(s, d),
    end = musicalChartEnd(c, a);
  const random = seededRandom(s.id, d, s.seed),
    period = plan.period;
  const bodies = swordBodies(c, a, s, end, minimumBodies);
  const phrases = phraseScore(c, a, s, end, random, likeness(c.editGrid?.meter ?? s.beatsPerBar ?? 4));
  const { chosen, occupied } = selectSlots(
    a,
    s,
    c,
    plan,
    end,
    bodies,
    limits,
    random,
    Math.max(1, Math.floor(maxCuts * (1 - limits.doubles / 2))),
    timing,
    foundation,
    phrases,
  );
  const flow = new SwordFlow(d, limits, limits.patterns, random);
  const beatOf = (t: number) => (t - s.offset) / period;
  const { accents, dropped, heir } = planDoubles(chosen, phrases, bodies, beatOf, period, limits);
  /** How many single strikes run into the next accent, this one included. A long pause ends the count. */
  const untilPair = (i: number) => {
    let count = 0;
    for (let j = i, before = chosen[i].t; j < chosen.length && chosen[j].t - before < handRest; j++) {
      if (dropped.has(j)) continue;
      if (accents.has(j)) return count || undefined;
      before = chosen[j].t;
      if (++count > 24) break;
    }
    return undefined;
  };
  const pace = swordPacer(limits);
  let phraseIndex = 0,
    guide: EchoGuide | undefined,
    guided = -1;
  const usedFamilies: { t: number; family: Family }[] = [];
  for (const [i, hit] of chosen.entries()) {
    const t = hit.t;
    // An attack just ahead of the bar line opens the new phrase.
    while (phraseIndex < phrases.length && phrases[phraseIndex].end <= t + sameStrike) phraseIndex++;
    const p = phrases[phraseIndex],
      work = !!p && inSpan(t + sameStrike, p);
    const family = work
      ? hit.roll && (d === 'hard' || (phraseIndex % 3 === 0 && p.family === 'stream'))
        ? 'rolls'
        : p.family
      : 'oneHand';
    const mirror = p?.mirror ?? false;
    if (dropped.has(i) || !pace.allows(t)) continue;
    const active = bodies.filter((b) => b.t <= t + 0.48 && bodyEnd(b) >= t - 0.48);
    const energy = a.loudness ? (relativeDb(a.loudness, t) + 8) / 8 : at(a.energy, t / a.hopSeconds);
    const beat = beatOf(t);
    let following = i + 1;
    while (dropped.has(following)) following++;
    const next = chosen[following]?.t;
    const onBeat = Math.abs(beat - Math.round(beat)) < 0.06;
    const slot: FlowSlot = { t, b: beat, high: hit.high, energy, family, mirror, next, untilPair: untilPair(i),
      strong: family !== 'oneHand' && onBeat && Math.round(beat) % (c.editGrid?.meter ?? plan.meter) === 0 };
    if (work && guided !== phraseIndex) {
      guided = phraseIndex;
      guide = p.back && new EchoGuide(flow, p, p.back);
    }
    const step = work ? guide?.step(t, onBeat && !hit.roll, !onBeat && !hit.roll) : undefined;
    if (step?.skip) continue;
    slot.echo = step?.moves;
    // Hands that would meet swinging opposite ways hand the accent on by one beat, where they are in step.
    if (step?.both === undefined && accents.has(i) && !flow.inStep(t)) {
      const j = heir(i);
      if (j !== undefined) {
        accents.delete(i);
        accents.add(j);
      }
    }
    const wantDouble =
      (step?.both ?? accents.has(i)) &&
      flow.doubles + chosen.length < maxCuts &&
      (!limits.notes15s || fitsNoteWindow(occupied, t, limits.notes15s));
    // Quiet one-hand phrases stay on one side. Everything else alternates.
    const lead: Hand | undefined = step?.lead ?? (family === 'oneHand' ? (mirror ? 'R' : 'L') : undefined);
    const notes = flow.place(slot, active, wantDouble, lead);
    if (!notes.length) continue;
    if (notes.length === 2) occupied.splice(lowerBound(occupied, t), 0, { t });
    if (d === 'hard' && !limits.notes15s && work && onBeat && energy > 0.72 && (family === 'jumps' || family === 'doubles' || family === 'stream') &&
      flow.stacks < stackShare * flow.cuts.length)
      for (const n of notes) if (flow.stack(n, slot, active) && notes.length === 1) break;
    pace.accept(t);
    if (work) usedFamilies.push({ t, family: notes.length === 2 ? 'doubles' : family });
  }
  const cuts = flow.cuts;
  // Store the actual roll boundaries so the report and editor describe audible changes.
  const realized: SwordPhrase[] = [];
  for (const p of phrases) {
    const rows = usedFamilies.slice(lowerBound(usedFamilies, p.start), lowerBound(usedFamilies, p.end));
    if (!rows.length) continue;
    let start = p.start,
      family = rows[0].family === 'rolls' ? 'rolls' : p.family;
    for (const row of rows) {
      const f = row.family === 'rolls' ? 'rolls' : p.family;
      if (f !== family) {
        realized.push({ ...p, start, end: row.t, family });
        start = row.t;
        family = f;
      }
    }
    realized.push({ ...p, start, family });
  }
  const chart: GeneratedSword = {
    format: 2,
    mode: 'sword',
    songId: s.id,
    title: s.title,
    audio: s.audio,
    duration: c.duration,
    bpm: s.bpm,
    offset: s.offset,
    difficulty: { ...c.difficulty, focus: '듀얼 소드' },
    notes: [...bodies, ...cuts].sort((x, y) => x.t - y.t),
    phrases: realized,
    musicalRests: c.musicalRests ?? [],
  };
  const stats = chartStats(chart);
  chart.difficulty.avgHPM = Number(stats.avgHPM.toFixed(2));
  chart.difficulty.peakHPM = stats.peakHPM;
  return chart;
}
export function generateSwordSet(
  a: Analysis,
  s: Settings,
  boxing: Record<Difficulty, GeneratedChart>,
): SwordSet {
  const plan = planSong(a, s),
    timing = swordTiming(a),
    charts = {} as SwordSet,
    known = new Map<number, Likeness | undefined>();
  const likeness = (meter: number) => {
    if (!known.has(meter)) known.set(meter, barLikeness(a, s.bpm, s.offset, meter));
    return known.get(meter);
  };
  function levelChart(d: Difficulty, bodyMinimum: number, maxCuts = Infinity) {
    let c = boxing[d];
    const end = musicalChartEnd(c, a);
    const lower = d === 'hard' ? charts.normal : d === 'normal' ? charts.easy : undefined;
    const foundation = lower?.notes.filter((n): n is SlashNote => n.k === 'slash') ?? [];
    let sword = realize(a, s, c, plan, timing, likeness, foundation, bodyMinimum, maxCuts);
    // Re-evaluate effort after adding doubles and measured rolls. Reuse the boxing
    // rest planner on strike times when this realization creates a longer work span.
    const rest = resolveRestLimits(s, d);
    for (let pass = 0; ; pass++) {
      const probe: GeneratedChart = {
        ...c,
        notes: sword.notes.map((n) =>
          n.k === 'slash' ? { k: 'punch', t: n.t, b: n.b, dir: 'F', row: 'mid', hand: n.hand, col: 0 } : n,
        ),
      };
      const spans = intenseSpans(probe.notes, d, end);
      const forced = spans.find((p) => p.end - p.start > rest.maxSeconds + 1e-6);
      if (!forced && (pass || !spans.some((p) => p.end - p.start > rest.targetSeconds + 10))) break;
      const scheduled = scheduleMusicalRests(probe, a, s, end);
      const added = (scheduled.musicalRests ?? []).filter(
        (p) => !(c.musicalRests ?? []).some((q) => q.start < p.end && p.start < q.end),
      );
      if (!added.length && forced) {
        const bar = plan.period * plan.meter;
        const start = s.offset + Math.ceil((forced.start + rest.targetSeconds - s.offset) / bar) * bar;
        const from = Math.min(start, forced.end - rest.minSeconds);
        added.push({
          start: from,
          end: Math.min(end, from + bar * Math.ceil(rest.minSeconds / bar)),
          kind: 'phrase',
        });
      }
      if (!added.length) break;
      const rests = [...(c.musicalRests ?? []), ...added].sort((x, y) => x.start - y.start);
      const notes = [
        ...c.notes.filter((n) => !added.some((p) => inSpan(n.t, p))),
        ...scheduled.notes.filter((n) => added.some((p) => inSpan(n.t, p)) && (n.k !== 'punch' || !forced)),
      ].sort((x, y) => x.t - y.t);
      c = { ...c, notes, musicalRests: rests };
      sword = realize(a, s, c, plan, timing, likeness, foundation, bodyMinimum, maxCuts);
    }
    return sword;
  }
  const cutCount = (c: SwordChart) => c.notes.filter((n) => n.k === 'slash').length;
  let bodyMinimum = 0;
  for (const d of levels) {
    charts[d] = levelChart(d, bodyMinimum);
    bodyMinimum = charts[d].notes.length - cutCount(charts[d]);
  }
  for (const [lower, upper] of [
    ['normal', 'hard'],
    ['easy', 'normal'],
  ] as const) {
    const cap = Math.max(1, Math.floor(cutCount(charts[upper]) / minLadderRatio));
    if (cutCount(charts[lower]) > cap) {
      const bodies = charts[lower].notes.length - cutCount(charts[lower]);
      charts[lower] = levelChart(lower, bodies, cap);
    }
  }
  return charts;
}
