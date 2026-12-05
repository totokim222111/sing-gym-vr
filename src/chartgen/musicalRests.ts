import { bodyEnd } from '../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyKind, BodyNote, Hand, Note, PunchNote } from '../game/types';
import { chartStats } from '../records/chartStats';
import type { Difficulty } from '../songs/library';
import type { Analysis } from './analysis';
import { breathGap } from './breathers';
import type { GeneratedChart } from './generate';
import { musicalBars } from './musicPhrases';
import { otherHand } from './motifs';
import type { Span } from './pacing';
import { addRestMoves, clearsRestMove } from './restMoves';
import { constrainEditedNotes, fitsNoteWindow } from './ruleLimits';
import { powerRecovery, timeEpsilon as eps } from './playability';
import { phraseHandLimit, resolveRateLimits, resolveRestLimits, ruleDefaults, type Settings } from './settings';
import { lowerBound } from './stemAnalysis';

export type MusicalRest = Span & { kind: 'breakdown' | 'phrase' };
export const intensityThreshold = { easy: 1.2, normal: 1.8, hard: 2.5 };
const windowSeconds = 4;
const halfWindow = windowSeconds / 2;

function strikeTimes(notes: readonly Note[]) {
  return notes.flatMap((n) => n.k === 'punch' ? [{ t: n.t }] : n.k === 'guard'
    ? Array.from({ length: n.count }, (_, i) => ({ t: n.t + i * n.interval })) : []).sort((a, b) => a.t - b.t);
}

/** Exact intervals in which a centered 4-second window exceeds the threshold.
 * A brief dip between counts is part of the same effort. This is particularly
 * common on easy/normal, where one missing strike can change the classification. */
export function intenseSpans(notes: readonly Note[], d: Difficulty, end: number): Span[] {
  const hits = strikeTimes(notes);
  const needed = Math.floor(windowSeconds * intensityThreshold[d]) + 1;
  const dip = d === 'hard' ? 0.2 : d === 'normal' ? 2.5 : 3;
  const spans: Span[] = [];
  for (let i = needed - 1; i < hits.length; i++) {
    const start = Math.max(LEAD_IN_SECONDS, hits[i].t - halfWindow);
    const endTime = Math.min(end, hits[i - needed + 1].t + halfWindow);
    if (endTime - start <= eps) continue;
    const last = spans.at(-1);
    if (last && start <= last.end + dip + eps) last.end = endTime;
    else spans.push({ start, end: endTime });
  }
  return spans;
}

const overlap = (a: Span, b: Span) => a.start < b.end - eps && b.start < a.end - eps;
const contains = (span: Span, t: number) => t >= span.start - eps && t < span.end - eps;
const avg = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / Math.max(1, values.length);

interface Phrase extends Span {
  phase: number;
  energy: number;
  level: number;
  attacks: number;
  rhythm: string;
  drop: number;
  previousLevel: number;
  crossesRun: boolean;
}

function readPhrases(chart: GeneratedChart, a: Analysis, s: Settings, minimum: number, end: number) {
  const meter = chart.editGrid?.meter ?? s.beatsPerBar ?? 4;
  const { bars, time, length: bar } = musicalBars(chart, a, meter, end);
  // Preserve four bars when tempo puts an eight-second phrase slightly below eight seconds.
  const tolerance = minimum === ruleDefaults.rests[chart.difficulty.id].minSeconds ? 0.5 : 0;
  const length = [4, 8, 16, 32, 64, 128].find((n) => n * bar >= minimum - tolerance - eps)!;
  const features = bars.filter((b) => b.end - b.start >= bar - eps);
  const phrases: Phrase[] = [];
  for (let i = 0; i + length <= features.length; i++) {
    const start = time(i), stop = time(i + length);
    if (start < LEAD_IN_SECONDS - eps) continue;
    const now = features.slice(i, i + length);
    const before = features.slice(Math.max(0, i - length), i);
    const energy = avg(now.map((x) => x.energy)), level = avg(now.map((x) => x.level));
    const attacks = avg(now.map((x) => x.attacks));
    const previousLevel = avg(before.map((x) => x.level));
    const delta = previousLevel - level;
    const sparsity = attacks / Math.max(1, avg(before.map((x) => x.attacks)));
    const drop = delta >= 5.5 && (a.loudness || sparsity <= 0.7) || delta >= 3 && sparsity <= 0.65 ? delta :
      sparsity <= 0.43 && energy <= 0.85 * avg(before.map((x) => x.energy)) ? 5.5 * (1 - sparsity) : 0;
    const sectionBoundary = chart.sections.some((section) => Math.abs(section.t - start) < 0.1);
    const change = i > 0 && Math.abs(features[i].level - features[i - 1].level) >= 5;
    const phase = sectionBoundary || i % 4 === 0 ? 0 : change ? 1 : 2;
    const crossesRun = chart.difficulty.id === 'hard' && !!chart.motifs?.some((m) => m.kind !== 'accents' &&
      [start, stop].some((t) => m.hits[0] < t - eps && m.hits.at(-1)! >= t - eps));
    phrases.push({ start, end: stop, phase, energy, level, attacks, rhythm: now.map((x) => x.rhythm).join('/'),
      drop, previousLevel, crossesRun });
  }
  return phrases;
}

const recipes: readonly (readonly BodyKind[])[] = [
  ['weave', 'weave', 'squat', 'guard', 'step', 'weave'],
  ['squat', 'step', 'weave', 'guard', 'squat', 'weave'],
  ['guard', 'step', 'weave', 'squat', 'weave', 'step'],
];

function lightPunches(candidates: PunchNote[], left: PunchNote | undefined, right: PunchNote | undefined,
  notes: Note[], rest: Span, s: Settings, d: Difficulty, count: number, warmup: boolean, pickup = false) {
  if (!count) return 0;
  const { density } = resolveRestLimits(s, d);
  const caps = d === 'hard' ? undefined : resolveRateLimits(s, d);
  const gap = caps ? Math.max(caps.punchGap, caps.sameHandGap, caps.breather) : powerRecovery;
  const spacing = Math.max(1 / density, gap);
  const bodies = notes.filter((n): n is BodyNote => n.k !== 'punch' && n.t < rest.end + 1 && bodyEnd(n) > rest.start - 1);
  const usable = candidates.filter((n) => n.t - (left?.t ?? -Infinity) >= gap - eps &&
    (right?.t ?? Infinity) - n.t >= gap - eps && bodies.every((b) => clearsRestMove(n.t, b)));
  const maxSame = phraseHandLimit(s, d);
  const pair = warmup ? Math.min(2, maxSame) : 1;
  const lead = left ? otherHand(left.hand) : right ? otherHand(right.hand) : 'L';
  let previous = -Infinity, added = 0;
  for (let slot = 0; slot < count; slot++) {
    const stop = rest.start + (slot + 1) * (rest.end - rest.start) / count;
    const middle = pickup ? rest.end - 0.5 / density : stop - (rest.end - rest.start) / (2 * count);
    let best: PunchNote | undefined;
    for (const n of usable) {
      if (n.t >= stop || n.t - previous < spacing - eps || pickup && (right?.t ?? Infinity) - n.t >= breathGap - eps ||
          caps && !fitsNoteWindow(notes, n.t, caps.notes15s)) continue;
      if (!best || Math.abs(n.t - middle) < Math.abs(best.t - middle)) best = n;
    }
    if (!best) continue;
    const hand: Hand = Math.floor(added / pair) % 2 ? otherHand(lead) : lead;
    notes.splice(lowerBound(notes, best.t), 0,
      { ...best, hand, dir: 'F', col: best.col === 0 ? 0 : hand === 'L' ? -1 : 1 });
    previous = best.t;
    added++;
  }
  return added;
}

function trimRestSeams(notes: Note[], rests: Span[], maxSame: number, protectedHits: ReadonlySet<number>) {
  // Only joins across a rest or the light punches inside it can create a
  // new same-hand streak. Prefer keeping the surrounding work and its hands.
  const punches = notes.filter((n) => n.k === 'punch');
  const removed = new Set<PunchNote>();
  for (let first = 0; first < punches.length;) {
    let end = first + 1;
    while (punches[end]?.hand === punches[first].hand) end++;
    if (end - first > maxSame) {
      const run = punches.slice(first, end);
      const distance = (n: PunchNote) => Math.min(...rests.map((r) => contains(r, n.t) ? -1 :
        Math.min(Math.abs(n.t - r.start), Math.abs(n.t - r.end))));
      run.sort((a, b) => Number(protectedHits.has(a.t)) - Number(protectedHits.has(b.t)) || distance(a) - distance(b))
        .slice(0, run.length - maxSame).forEach((n) => removed.add(n));
    }
    first = end;
  }
  return notes.filter((n) => n.k !== 'punch' || !removed.has(n));
}

export function scheduleMusicalRests(chart: GeneratedChart, a: Analysis, s: Settings, end = a.loudness?.effectiveEnd ?? a.duration) {
  const d = chart.difficulty.id;
  const limits = resolveRestLimits(s, d);
  const phrases = readPhrases(chart, a, s, limits.minSeconds, end);
  const original = strikeTimes(chart.notes);
  const originalSpans = intenseSpans(chart.notes, d, end);
  const rests: MusicalRest[] = [];
  let notes = chart.notes;
  const source = new Map(chart.notes.filter((n) => n.k === 'punch').map((n, i) => [n.t, chart.arrangement?.sources[i] ?? 'unknown']));
  const count = (start: number, end: number) => lowerBound(original, end - eps) - lowerBound(original, start - eps);
  const free = (p: Span) => !rests.some((r) => overlap(r, p));
  function place(phrase: Phrase, kind: MusicalRest['kind']) {
    const { start, end } = phrase;
    const rest = { start, end, kind };
    const punches = notes.filter((n) => n.k === 'punch');
    const first = lowerBound(punches, start - eps), stop = lowerBound(punches, end - eps);
    notes = notes.filter((n) => n.k === 'punch' ? !contains(rest, n.t) :
      n.k !== 'guard' || n.t >= end - eps || bodyEnd(n) < start - eps);
    const variation = rests.length;
    // Sustained breakdowns favour holds, while a clear pulse favours
    // lateral moves. Repeats cycle through body-only, warm-up and slow one-two.
    const sustained = kind === 'breakdown' && (phrase.level < -8 || phrase.attacks <= 2);
    const style = (variation + (sustained ? 2 : 0)) % recipes.length;
    const budget = Math.floor((end - start) * limits.density + eps);
    const candidates = punches.slice(first, stop), left = punches[first - 1], right = punches[stop];
    // If the exit splits a measured hard riff, a single pickup can connect
    // the return to its original timing while the rest stays body-led.
    const pickup = style === 0 && d === 'hard' && !!chart.motifs?.some((m) => m.kind !== 'accents' &&
      m.hits[0] < end - eps && m.hits.includes(right?.t));
    const keep = pickup ? lightPunches(candidates, left, right, notes, rest, s, d, Math.min(1, budget), false, true) : 0;
    const remaining = addRestMoves(notes, rest, chart, a, s, recipes[style], budget - keep, variation);
    const hasBody = notes.some((n) => n.k !== 'punch' && n.t < end && bodyEnd(n) >= start);
    if (!keep) {
      const hits = hasBody ? Math.min([0, 3, 2][style], remaining) : remaining;
      lightPunches(candidates, left, right, notes, rest, s, d, hits, style !== 2);
    }
    rests.push(rest);
  }

  const drops = phrases.filter((p) => {
    if (p.phase >= 2 || p.drop <= 0) return false;
    const width = p.end - p.start;
    const before = count(p.start - width, p.start);
    if (count(p.start, p.end) > 0.82 * before) return false;
    const effort = originalSpans.reduce((sum, span) => sum + Math.max(0, Math.min(p.start, span.end) -
      Math.max(p.start - 24, span.start)), 0);
    // A clear musical drop can arrive after a steady, nearly intense groove.
    return effort >= 12 || !!a.loudness && d !== 'hard' && p.start >= LEAD_IN_SECONDS + 20 &&
      p.drop >= 5.5 && p.previousLevel >= -7 && before / width >= 0.8 * intensityThreshold[d];
  })
    .sort((x, y) => y.drop - y.phase - 2 * Number(y.crossesRun) -
      (x.drop - x.phase - 2 * Number(x.crossesRun)) || x.start - y.start);
  for (const p of drops) if (free(p)) place(p, 'breakdown');

  // Prefer the first suitable phrase at the target. If the song supplies a
  // breakdown nearby, it has already ended the span and needs no extra rest.
  const preferredMax = Math.min(limits.maxSeconds, limits.targetSeconds + 10);
  for (;;) {
    const spans = intenseSpans(notes, d, end);
    const forced = spans.find((r) => r.end - r.start > limits.maxSeconds + eps);
    const candidates = forced ? [forced] :
      spans.filter((r) => r.end - r.start > preferredMax + eps &&
        !(rests.length >= 2 && r.end >= end - 2 * halfWindow && r.end - r.start <= limits.targetSeconds + 24) &&
        !rests.some((p) => p.start >= r.end - halfWindow && p.start <= r.start + limits.maxSeconds));
    const choices = candidates.map((span) => ({
      span, available: phrases.filter((p) => free(p) && p.end > span.start + halfWindow &&
        p.start <= span.start + limits.maxSeconds - halfWindow + eps && p.start < span.end - halfWindow),
    })).find(({ available }) => available.length > 0);
    if (!choices) {
      if (forced) throw Error('연타 상한을 지킬 구절이 부족해요. 휴식 최소 길이와 연타 상한을 확인해 주세요.');
      break;
    }
    const { span, available } = choices;
    const timing = span.start + limits.targetSeconds;
    const musical = available.filter((p) => p.phase < 2);
    const options = musical.length ? musical : available;
    const afterTarget = options.filter((p) => p.start >= timing && p.start <= timing + 8);
    const nearTarget = options.filter((p) => p.start >= timing - 6 && p.start < timing);
    const pool = afterTarget.length ? afterTarget : nearTarget.length ? nearTarget : options;
    const previous = (p: Phrase) => phrases.some((q) => q.rhythm === p.rhythm && Math.abs(q.end - p.start) < eps);
    const cost = (p: Phrase) => 0.7 * Math.abs(p.start - timing) + p.phase * 2 +
      Math.max(-12, Math.min(6, p.level)) * 0.45 + p.energy * 1.5 + 3 * count(p.start, p.end) / (p.end - p.start) -
      Number(previous(p)) * 2 + 4 * Number(p.crossesRun);
    pool.sort((x, y) => cost(x) - cost(y) || x.start - y.start);
    place(pool[0], 'phrase');
  }
  if (!rests.length) return chart;
  const maxSame = phraseHandLimit(s, d);
  const protectedHits = new Set(chart.motifs?.filter((m) => m.kind !== 'accents').flatMap((m) => m.hits));
  notes = trimRestSeams(notes, rests, maxSame, protectedHits);
  if (d !== 'hard') notes = constrainEditedNotes(notes, new Set(), s, d, undefined,
    (n) => n.k !== 'punch' || free({ start: n.t, end: n.t + 2 * eps }), maxSame);
  rests.sort((x, y) => x.start - y.start);
  const editWork = chart.editWork && rests.reduce((spans, rest) => spans.flatMap((span) => overlap(span, rest) ?
    [{ start: span.start, end: rest.start }, { start: rest.end, end: span.end }].filter((r) => r.end - r.start > eps) :
    [span]), chart.editWork);
  const editRests = [...(chart.editRests ?? []).filter((p) => free(p)), ...rests].sort((x, y) => x.start - y.start);
  const keptPunches = new Set(notes.flatMap((n) => n.k === 'punch' ? [n.t] : []));
  const motifs = chart.motifs?.flatMap((m) => {
    if (free(m)) return m.hits.every((t) => keptPunches.has(t)) ? [m] : [];
    if (m.kind === 'accents') return [];
    // A long riff can cross a downbeat. Split its metadata at the phrase
    // boundaries and keep all of its original strikes on both sides.
    const kept = rests.reduce((spans, rest) => spans.flatMap((span) => overlap(span, rest) ?
      [{ start: span.start, end: rest.start }, { start: rest.end, end: span.end }].filter((p) => p.end - p.start > eps) :
      [span]), [m as Span]);
    return kept.flatMap((span) => {
      const hits = m.hits.filter((t) => contains(span, t) && keptPunches.has(t));
      const eventTimes = m.eventTimes?.filter((t) => contains(span, t));
      return hits.length < 2 ? [] : [{ ...m, ...span, hits, eventTimes }];
    });
  });
  const result: GeneratedChart = {
    ...chart, notes, editRests, editWork, musicalRests: rests,
    motifs,
    arrangement: chart.arrangement && {
      ...chart.arrangement, sources: notes.flatMap((n) => n.k === 'punch' ? [source.get(n.t) ?? 'unknown'] : []),
    },
  };
  const stats = chartStats(result);
  result.difficulty = { ...result.difficulty, avgHPM: Number(stats.avgHPM.toFixed(2)), peakHPM: stats.peakHPM };
  return result;
}
