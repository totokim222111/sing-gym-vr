import type { Hand, PunchNote } from '../game/types';
import { inSquatPunchWindow } from '../game/bodyJudge';
import type { Analysis } from './analysis';
import type { GeneratedChart } from './generate';
import { mirrorPunch, spacedHardRow } from './handPhrases';
import { otherHand, rollHits, type Motif } from './motifs';
import { measuredRolls, sameRiff, workPhrases, type WorkPhrase } from './musicPhrases';
import type { Span } from './pacing';
import { handRecovery, powerRecovery, straightRecovery, timeEpsilon as eps } from './playability';
import { phraseHandLimit, resolveRateLimits, seededRandom, type Settings } from './settings';
import { lowerBound } from './stemAnalysis';

type Stroke = 'F' | 'hook' | 'U';
const combos = [
  { family: 'double-jab', sameSide: ['F', 'F', 'hook'], open: ['F', 'F', 'F', 'hook'] },
  { family: 'double-hook', sameSide: ['hook', 'hook', 'hook'], open: ['F', 'F', 'hook'] },
  { family: 'hook-uppercut', sameSide: ['hook', 'U', 'F'], open: ['F', 'F', 'hook', 'U'] },
  { family: 'cross-hook-cross', sameSide: ['F', 'hook', 'F'], open: ['F', 'hook', 'F'] },
] as const satisfies readonly { family: string; sameSide: readonly Stroke[]; open: readonly Stroke[] }[];
type Combo = typeof combos[number];
type Choice = { phrase: WorkPhrase; combo?: Combo; stream?: object; lead: Hand };
type Hit = { note: PunchNote; measured?: object; roll?: Span; rest: boolean; fixed: boolean;
  closeGroup: boolean; choice?: Choice };
const contains = (p: Span, t: number) => t >= p.start - eps && t < p.end - eps;
const closeHardPunch = 0.22;

export function planHandPhrases(chart: GeneratedChart, a: Analysis, s: Settings, end: number) {
  const d = chart.difficulty.id;
  const gap = d === 'hard' ? straightRecovery : resolveRateLimits(s, d).sameHandGap;
  const maxSame = phraseHandLimit(s, d);
  const random = seededRandom(s.id + '/boxing-combos', d, s.seed);
  const firstLead: Hand = random() < 0.5 ? 'L' : 'R';
  const rests = chart.musicalRests ?? [];
  const measured = d === 'hard' ? rollHits(chart.motifs ?? []) : new Map<number, Motif>();
  const accents = new Set(chart.motifs?.filter((m) => m.kind === 'accents').flatMap((m) => m.hits));
  const rolls = measuredRolls(chart, a, end);
  const punches = chart.notes.filter((n) => n.k === 'punch');
  const close = new Set<number>();
  if (d === 'hard') for (let i = 2; i < punches.length; i++) {
    if (punches[i].t - punches[i - 2].t >= 0.39) continue;
    // Mix charts lay out fast interval sequences together with their
    // pickups and exits. Keep those neighbouring lanes in phase too.
    const from = a.stems ? i - 2 : lowerBound(punches, punches[i - 2].t - 0.85);
    const to = a.stems ? i + 1 : lowerBound(punches, punches[i].t + 0.85);
    for (let j = from; j < to; j++) close.add(j);
  }
  const hits: Hit[] = punches.map((note, i) => {
    const rest = rests.some((r) => contains(r, note.t));
    const closeGroup = close.has(i);
    return {
      note, rest, closeGroup, measured: measured.get(note.t), roll: rest ? undefined : rolls.find((r) => contains(r, note.t)),
      fixed: closeGroup || !!s.tuning?.[d]?.punchMix || measured.has(note.t) || accents.has(note.t),
    };
  });
  const choices: Choice[] = [];
  const phrases = workPhrases(chart, a, chart.editGrid?.meter ?? s.beatsPerBar ?? 4, end, rests);
  for (const phrase of phrases) {
    const start = lowerBound(punches, phrase.start - eps), stop = lowerBound(punches, phrase.end - eps);
    const local = hits.slice(start, stop);
    if (!local.length) continue;
    const previous = choices.at(-1);
    const riff = choices.slice().reverse().find((c) => c.phrase.full && sameRiff(c.phrase, phrase));
    const lead = otherHand(riff?.lead ?? previous?.lead ?? otherHand(firstLead));
    // A fill inside a combo phrase gets its own alternating hands. The
    // whole phrase is a run when one continuous stream carries the phrase.
    const coverage = new Map<object, number>();
    for (const hit of local) {
      const stream = hit.measured ?? hit.roll;
      if (stream) coverage.set(stream, (coverage.get(stream) ?? 0) + 1);
    }
    const stream = [...coverage].find(([, count]) => count >= Math.max(3, local.length * 0.75))?.[0];
    const continues = stream && (previous?.stream === stream || !previous?.stream || !choices.at(-2)?.stream);
    let combo: Combo | undefined;
    if (!continues) {
      const edges = local.slice(1).flatMap((hit, i) => {
        const prior = local[i], dt = hit.note.t - prior.note.t;
        return prior.measured || prior.roll || hit.measured || hit.roll || dt > 2.5 ? [] : [dt];
      });
      const room = edges.filter((dt) => dt >= Math.max(powerRecovery, gap) - eps).length /
        Math.max(1, edges.filter((dt) => dt >= gap - eps).length);
      const scores = [
        1.25 + 0.85 * (1 - room),
        1.10 + 0.45 * room,
        0.95 + 0.60 * room + 0.18 * Number(phrase.calm),
        1.10 + 0.38 * room + 0.16 * Number(phrase.strong),
      ];
      const ranked = combos.map((candidate, i) => ({ candidate,
        score: scores[i] + 0.22 * random() - 0.85 * Number(riff?.combo === candidate) -
          choices.slice(-3).reduce((cost, c) => cost + 0.6 * Number(c.combo === candidate), 0),
      })).filter(({ candidate }) => previous?.combo !== candidate || choices.at(-2)?.combo !== candidate);
      combo = ranked.reduce((best, next) => next.score > best.score ? next : best).candidate;
    }
    const choice = { phrase, combo, stream: continues ? stream : undefined, lead };
    choices.push(choice);
    local.forEach((hit) => hit.choice = choice);
  }
  return { hits, choices, gap, maxSame };
}

interface HandPath { hand: Hand; streak: number; score: number; previous?: HandPath }

function fitHands(hits: Hit[], gap: number, maxSame: number, keepInferredRolls: boolean, keepLanePhase: boolean) {
  let paths: HandPath[] = [];
  for (const [i, hit] of hits.entries()) {
    const { note } = hit, prior = hits[i - 1];
    const staysInRoll = !!hit.roll && hit.roll === prior?.roll;
    const staysInMeasured = !!hit.measured && hit.measured === prior?.measured;
    const opening = hit.choice !== prior?.choice;
    const dt = note.t - (prior?.note.t ?? -Infinity);
    const next: (HandPath | undefined)[] = [];
    for (const previous of i ? paths : [undefined]) for (const hand of ['L', 'R'] as const) {
      if ((hit.rest || hit.closeGroup) && hand !== note.hand) continue;
      const repeat = previous?.hand === hand;
      const streak = repeat ? previous.streak + 1 : 1;
      if (streak > maxSame || repeat && (staysInMeasured || keepInferredRolls && staysInRoll)) continue;
      // Last use of the opposite hand is immediately before the current
      // same-side group. The streak and the hand are enough to replay it.
      const last = previous && hits[repeat ? i - 1 : i - 1 - previous.streak];
      if (last && note.t - last.note.t < Math.max(gap, last.fixed ? handRecovery(last.note) : 0) - eps) continue;
      const combo = hit.choice?.combo;
      let score = previous?.score ?? 0;
      if (repeat) {
        if (staysInRoll) score -= 8;
        else if (hit.rest || prior?.rest || dt > 2.5) score -= 0.1;
        else {
          // Prefer doubles in a tight groove and leave room for a third
          // stroke when the same hand has recovered in a calmer phrase.
          const third = hit.choice?.phrase.calm && combo?.family === 'double-hook' ? 0.75 : 0.25;
          const preference = streak === 2 ? 1 : streak === 3 ? third : -0.25;
          const room = Math.min(1, (dt - closeHardPunch) / 0.05);
          score += room < 0 ? room : preference * room;
          if (combo?.family !== 'double-jab' && dt >= powerRecovery - eps) score += 0.12;
        }
      }
      if (keepLanePhase && last && (hand !== note.hand || hand !== last.note.hand)) {
        const overlaps = last.note.row === note.row && Math.abs(last.note.col) === Math.abs(note.col);
        score -= Math.max(0, 0.55 - (note.t - last.note.t)) * (overlaps ? 12 : 5);
      }
      if (opening && hand === hit.choice?.lead) score += 0.13;
      if (hand === note.hand) score += keepLanePhase ? 0.8 : 0.0001;
      const key = (hand === 'L' ? 0 : maxSame) + streak - 1;
      if (!next[key] || next[key]!.score < score) next[key] = { hand, streak, score, previous };
    }
    paths = next.filter((p): p is HandPath => p !== undefined);
    if (!paths.length) return;
  }
  let best: HandPath | undefined = paths.reduce((a, b) => a.score >= b.score ? a : b);
  const hands: Hand[] = [];
  for (; best; best = best.previous) hands.push(best.hand);
  return hands.reverse();
}

/** Choreograph the selected slots after the timing, recovery and ladder passes. */
export function arrangePhraseHands(chart: GeneratedChart, a: Analysis, s: Settings, end: number): GeneratedChart {
  const { hits, gap, maxSame } = planHandPhrases(chart, a, s, end);
  if (!hits.length) return chart;
  const hard = chart.difficulty.id === 'hard';
  const keepLanePhase = hard && !a.stems;
  // At a locked recovery seam, let inferred rolls give way before any
  // measured roll or recovery punch changes.
  const hands = fitHands(hits, gap, maxSame, true, keepLanePhase) ??
    fitHands(hits, gap, maxSame, false, keepLanePhase);
  if (!hands) return chart;
  const notes = hits.map(({ note }, i) => note.hand === hands[i] ? note : mirrorPunch(note));
  const strokes: Stroke[] = [];
  const sameSide = new Set<number>();
  for (let i = 0, phase = 0; i < hits.length;) {
    const { choice, roll, fixed, rest } = hits[i], combo = choice?.combo;
    if (choice !== hits[i - 1]?.choice) phase = 0;
    if (fixed || rest || roll || !combo) {
      strokes[i++] = 'F';
      phase = 0;
      continue;
    }
    let stop = i + 1;
    while (hits[stop]?.choice === choice && !hits[stop].fixed && !hits[stop].roll &&
      hands[stop] === hands[i] && hits[stop].note.t - hits[stop - 1].note.t <= 2.5) stop++;
    if (stop - i === 1) strokes[i] = combo.open[phase++ % combo.open.length];
    else {
      for (let j = i; j < stop; j++) {
        strokes[j] = combo.sameSide[Math.min(j - i, combo.sameSide.length - 1)];
        sameSide.add(j);
      }
      // Land the same-side double with the cross when the other hand enters.
      phase = 0;
    }
    i = stop;
  }
  const nextUse: Record<Hand, number> = { L: Infinity, R: Infinity };
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const available = nextUse[n.hand] - n.t;
    const close = n.t - (notes[i - 1]?.t ?? -Infinity) < closeHardPunch ||
      (notes[i + 1]?.t ?? Infinity) - n.t < closeHardPunch;
    // Keep the height and stroke of tightly spaced hard targets when
    // their movement still fits the new hand order.
    const keepCloseShape = hard && (close || keepLanePhase && !sameSide.has(i)) &&
      !hits[i].roll && available >= handRecovery(n) - eps;
    let stroke = strokes[i];
    if (available < powerRecovery - eps || stroke === 'U' && n.row === 'low') stroke = 'F';
    if (!hits[i].fixed && !hits[i].rest && !keepCloseShape) notes[i] = {
      ...n, dir: stroke === 'hook' ? otherHand(n.hand) : stroke,
      row: stroke === 'U' && !hard ? 'high' : n.row,
    };
    nextUse[n.hand] = n.t;
  }
  if (hard && a.stems) {
    const squats = chart.notes.filter((n) => n.k === 'squat');
    for (const [i, n] of notes.entries()) {
      if (hits[i].fixed || hits[i].roll || hits[i].rest || n.dir === 'U' || n.dir === 'D' ||
          n.hand === hits[i].note.hand && n.dir === hits[i].note.dir ||
          squats.some((squat) => inSquatPunchWindow(squat, n.t))) continue;
      const row = spacedHardRow(n, notes.slice(Math.max(0, i - 3), i));
      if (row !== n.row) notes[i] = { ...n, row };
    }
  }
  let i = 0;
  return { ...chart, notes: chart.notes.map((n) => n.k === 'punch' ? notes[i++] : n) };
}
