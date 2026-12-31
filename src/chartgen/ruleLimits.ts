import { bodyEnd, inSquatPunchWindow } from '../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../game/chart';
import { spaceGuards } from '../game/guardSpacing';
import type { BodyNote, Note, PunchNote } from '../game/types';
import { chartStats } from '../records/chartStats';
import type { Analysis } from './analysis';
import type { GeneratedChart, GeneratedCharts } from './generate';
import { hardHandPhrases, phrasePunches, type PhraseHit } from './handPhrases';
import { workPhrases } from './musicPhrases';
import { loudnessScale } from './loudness';
import { timeEpsilon as eps } from './playability';
import { boxingSettings, phraseHandLimit, resolveRateLimits, ruleDefaults, seededRandom, type CappedDifficulty, type RateLimits,
  type Settings } from './settings';
import { lowerBound } from './stemAnalysis';
import type { PunchSource } from './songPlan';

export interface RuleHit extends PhraseHit {
  source: PunchSource;
}

type Candidate = { t: number; priority: number; hit?: RuleHit; body?: BodyNote };
const byPriority = (a: Candidate, b: Candidate) => a.priority - b.priority || b.t - a.t;
const byTime = (a: { t: number }, b: { t: number }) => a.t - b.t;

export const nearPeakGap = (limits: RateLimits) => limits.punchGap * 1.25;

/** Check a candidate against every 15-second window it would belong to. */
export function fitsNoteWindow(notes: readonly { t: number }[], t: number, cap: number) {
  const i = lowerBound(notes, t);
  for (let first = Math.max(0, i - cap); first <= i; first++) {
    const last = first + cap;
    const start = first === i ? t : notes[first].t;
    const end = last === i ? t : notes[last - 1]?.t ?? Infinity;
    if (end - start < 15 - eps) return false;
  }
  return true;
}

/** The first gap following a peak block must be a full breather once the
 * block has reached within one fastest interval of its time ceiling. */
export function burstViolation(notes: readonly { t: number }[], limits: RateLimits) {
  const fast = nearPeakGap(limits);
  let start = 0;
  for (let i = 1; i < notes.length; i++) {
    const gap = notes[i].t - notes[i - 1].t;
    const span = notes[i - 1].t - notes[start].t;
    const fastEdge = gap <= fast + eps;
    if (fastEdge && span + gap > limits.burst + eps ||
      !fastEdge && span >= limits.burst - fast - eps && gap < limits.breather - eps)
      return { start, next: i };
    if (gap > fast + eps) start = i;
  }
}

function thinByLoudness(list: Candidate[], a: Analysis) {
  if (!a.loudness) return list;
  const curve = a.loudness;
  const kept: Candidate[] = [];
  let remainder = 0, lastQuiet = -Infinity;
  for (let i = 0; i < list.length;) {
    const width = 6 * curve.step, bucket = Math.floor(list[i].t / width);
    const quiet: Candidate[] = [];
    let budget = 0;
    do {
      const n = list[i++];
      const end = n.body ? bodyEnd(n.body) : n.t;
      const scale = end > curve.effectiveEnd + 1e-8 ? 0 : loudnessScale(curve, n.t);
      if (scale >= 1) { kept.push(n); continue; }
      if (scale <= 0) continue;
      budget += scale;
      quiet.push({ ...n, priority: n.priority + 2 * scale });
    } while (i < list.length && Math.floor(list[i].t / width) === bucket);
    // Carry fractions across neighbouring dips so a loud transient does not
    // repeatedly round their density back up to the full note count.
    if (!quiet.length || quiet[0].t - lastQuiet > 3 * width) remainder = 0;
    if (!quiet.length) continue;
    lastQuiet = quiet.at(-1)!.t;
    budget += remainder;
    const count = Math.max(0, Math.round(budget));
    remainder = budget - count;
    if (count) kept.push(...quiet.sort(byPriority).slice(-count));
  }
  return kept.sort(byTime);
}

function capPunches(list: Candidate[], limits: RateLimits, a: Analysis, target?: number) {
  const punches: Candidate[] = [];
  for (const n of list.filter((n) => n.hit).sort(byPriority).reverse()) {
    const i = lowerBound(punches, n.t);
    if (n.t - (punches[i - 1]?.t ?? -Infinity) < limits.punchGap - eps ||
        (punches[i]?.t ?? Infinity) - n.t < limits.punchGap - eps) continue;
    // Three punches inside one hand's recovery window cannot fit on two hands.
    if ((punches[i + 1]?.t ?? Infinity) - n.t < limits.sameHandGap - eps ||
        (punches[i]?.t ?? Infinity) - (punches[i - 1]?.t ?? -Infinity) < limits.sameHandGap - eps ||
        n.t - (punches[i - 2]?.t ?? -Infinity) < limits.sameHandGap - eps) continue;
    punches.splice(i, 0, n);
  }

  let audible = thinByLoudness([...list.filter((n) => n.body), ...punches].sort(byTime), a);
  if (target && Number.isFinite(target)) {
    for (let start = LEAD_IN_SECONDS; start < a.duration; start += 15) {
      const window = audible.filter((n) => n.hit && n.t >= start && n.t < start + 15);
      const budget = Math.ceil(target * Math.min(15, a.duration - start));
      const drop = new Set(window.sort(byPriority).slice(0, Math.max(0, window.length - budget)));
      if (drop.size) audible = audible.filter((n) => !drop.has(n));
    }
  }
  const work = audible.filter((n) => n.hit);
  for (let conflict = burstViolation(work, limits); conflict; conflict = burstViolation(work, limits)) {
    let choice: Candidate[] = [];
    let cost = Infinity;
    for (let i = conflict.start; i <= conflict.next; i++) {
      const previous = work[i - 1]?.t ?? -Infinity;
      const right = previous === -Infinity ? i + 1 : Math.max(i + 1, lowerBound(work, previous + limits.breather - eps));
      const drop = work.slice(i, right);
      const value = drop.reduce((sum, n) => sum + 1 + n.priority, 0);
      if (value < cost) { choice = drop; cost = value; }
    }
    work.splice(lowerBound(work, choice[0].t), choice.length);
  }
  const combined = [...audible.filter((n) => n.body), ...work].sort(byTime);
  for (let left = 0; left + limits.notes15s < combined.length;) {
    const right = left + limits.notes15s;
    if (combined[right].t - combined[left].t >= 15 - eps) { left++; continue; }
    const weakest = combined.slice(left, right + 1).sort(byPriority)[0];
    combined.splice(combined.indexOf(weakest), 1);
  }

  const hits = combined.filter((n) => n.hit);
  for (let conflict = burstViolation(hits, limits); conflict; conflict = burstViolation(hits, limits)) {
    const weakest = hits.slice(conflict.start, conflict.next + 1).sort(byPriority)[0];
    hits.splice(hits.indexOf(weakest), 1);
    combined.splice(combined.indexOf(weakest), 1);
  }
  const kept = new Set(hits);
  const selected = combined;

  // The spacing pass may have favoured an onset that was later removed to
  // make a breather. Revisit the unused musical attacks before leaving a hole.
  for (const n of list.filter((n) => n.hit && !kept.has(n) && loudnessScale(a.loudness, n.t) >= 1)
    .sort(byPriority).reverse()) {
    const position = lowerBound(hits, n.t);
    const before = hits[position - 1]?.t ?? -Infinity, after = hits[position]?.t ?? Infinity;
    if (n.t - before < limits.punchGap - eps || after - n.t < limits.punchGap - eps) continue;
    if ((hits[position + 1]?.t ?? Infinity) - n.t < limits.sameHandGap - eps ||
        after - before < limits.sameHandGap - eps ||
        n.t - (hits[position - 2]?.t ?? -Infinity) < limits.sameHandGap - eps) continue;
    if (target) {
      const start = LEAD_IN_SECONDS + Math.floor((n.t - LEAD_IN_SECONDS) / 15) * 15;
      if (lowerBound(hits, start + 15) - lowerBound(hits, start) >= Math.ceil(target * Math.min(15, a.duration - start)))
        continue;
    }
    if (!fitsNoteWindow(selected, n.t, limits.notes15s)) continue;
    hits.splice(position, 0, n);
    if (!burstViolation(hits, limits)) {
      selected.splice(lowerBound(selected, n.t), 0, n);
      continue;
    }
    hits.splice(position, 1);
  }
  return selected;
}

export function finishRuleChart(
  chart: GeneratedChart, a: Analysis, s: Settings, hits: RuleHit[], protectMotifs = false,
  customDensity = false, alreadyScaled = false,
): GeneratedChart {
  const d = chart.difficulty.id;
  const bodies = chart.notes.filter((n) => n.k !== 'punch');
  const candidates: Candidate[] = [
    ...hits.map((hit) => ({ t: hit.note.t, priority: hit.strength, hit })),
    ...bodies.map((body) => ({ t: body.t, priority: 12, body })),
  ].filter((n) => n.t >= LEAD_IN_SECONDS).sort(byTime);
  let kept = candidates;
  const maxSame = phraseHandLimit(s, d);
  const limitsAnalysis = alreadyScaled ? { ...a, loudness: undefined } : a;
  if (d !== 'hard') {
    const limits = resolveRateLimits(s, d);
    const target = customDensity ? undefined : (s.hpm?.[d] ?? ruleDefaults.hpm[d]) / 60;
    kept = capPunches(kept.filter((n) => loudnessScale(limitsAnalysis.loudness, n.t) > 0), limits, limitsAnalysis, target);
  } else kept = thinByLoudness(kept, limitsAnalysis);
  const squats = kept.flatMap((n) => n.body?.k === 'squat' ? [n.body] : []);
  const rests = chart.musicalRests ?? [];
  const inRest = (t: number) => rests.some((r) => t >= r.start - eps && t < r.end - eps);
  const selected = kept.flatMap((n) => n.hit ? [{ ...n.hit,
    squat: squats.some((squat) => inSquatPunchWindow(squat, n.t)), recovery: inRest(n.t) }] : []);
  const random = seededRandom(s.id + '/phrases', d, s.seed);
  const end = a.loudness?.effectiveEnd ?? chart.duration;
  const punches = d === 'hard' ? hardHandPhrases(selected, random, maxSame, protectMotifs) :
    phrasePunches(selected, workPhrases(chart, a, chart.editGrid?.meter ?? s.beatsPerBar ?? 4, end, rests),
      resolveRateLimits(s, d).sameHandGap, maxSame, random);
  let notes = [...punches, ...kept.flatMap((n) => n.body ? [n.body] : [])].sort(byTime);
  if (d !== 'hard' && rests.length)
    notes = constrainEditedNotes(notes, new Set(), s, d, undefined, (n) => n.k !== 'punch' || !inRest(n.t), maxSame);
  // Resolve the transition after selecting phrases. Rejecting punch candidates
  // early can reroll the body routine and replace an otherwise playable combo.
  notes = spaceGuards(notes, chart.bpm, end, LEAD_IN_SECONDS);
  const times = new Set(notes.flatMap((n) => n.k === 'punch' ? [n.t] : []));
  const bodyTimes = new Set(notes.flatMap((n) => n.k !== 'punch' ? [n.t] : []));
  const motifs = chart.motifs?.flatMap((m) => {
    const hits = m.hits.filter((t) => times.has(t));
    if (d !== 'hard' && m.kind !== 'accents' || hits.length < 2 || protectMotifs && hits.length !== m.hits.length) return [];
    return [{ ...m, hits, ...(m.body !== undefined && !bodyTimes.has(m.body) && { body: undefined }) }];
  });
  const result: GeneratedChart = {
    ...chart,
    notes,
    motifs,
    arrangement: {
      settings: { maxRun: 'all', ...boxingSettings(s), ladderVersion: ruleDefaults.ladderVersion },
      sources: selected.filter((h) => times.has(h.note.t)).map((h) => h.source),
      handovers: chart.arrangement?.handovers ?? [],
      limits: chart.arrangement?.limits ?? [],
    },
  };
  const stats = chartStats(result);
  result.difficulty = { ...result.difficulty, avgHPM: Number(stats.avgHPM.toFixed(2)), peakHPM: stats.peakHPM };
  return result;
}

/** Smooth the edit seams while leaving original notes outside the edit intact. */
export function constrainEditedNotes(notes: Note[], unchanged: ReadonlySet<Note>, s: Pick<Settings, 'limits'>,
  d: GeneratedChart['difficulty']['id'], loudness?: Analysis['loudness'], priority = (_: Note) => false, maxSame = 4) {
  const result = notes.filter((n) => unchanged.has(n) || loudnessScale(loudness, n.t) > 0 &&
    (!loudness || n.k === 'punch' || bodyEnd(n) <= loudness.effectiveEnd + eps));
  if (d === 'hard') return result;
  const limits = resolveRateLimits(s, d);
  function drop(conflict: Note[]) {
    const candidate = conflict.filter((n) => !unchanged.has(n)).sort((a, b) =>
      Number(priority(a)) - Number(priority(b)) || Number(a.k !== 'punch') - Number(b.k !== 'punch') ||
      Math.abs(b.b - Math.round(b.b)) - Math.abs(a.b - Math.round(a.b)))[0];
    if (!candidate) return false;
    result.splice(result.indexOf(candidate), 1);
    return true;
  }
  for (;;) {
    let violation = false;
    const punches = result.filter((n) => n.k === 'punch');
    const same: Partial<Record<PunchNote['hand'], PunchNote>> = {};
    let streak = 1;
    for (const [i, n] of punches.entries()) {
      const prev = punches[i - 1], hand = same[n.hand];
      streak = n.hand === prev?.hand ? streak + 1 : 1;
      if (prev && n.t - prev.t < limits.punchGap - eps && drop([prev, n]) ||
          hand && n.t - hand.t < limits.sameHandGap - eps && drop([hand, n]) ||
          streak > maxSame && drop(punches.slice(i - streak + 1, i + 1))) { violation = true; break; }
      same[n.hand] = n;
    }
    if (violation) continue;
    const burst = burstViolation(punches, limits);
    if (burst && drop(punches.slice(burst.start, burst.next + 1))) continue;
    for (let i = limits.notes15s; i < result.length; i++)
      if (result[i].t - result[i - limits.notes15s].t < 15 - eps &&
        drop(result.slice(i - limits.notes15s, i + 1))) { violation = true; break; }
    if (!violation) return result;
  }
}

/** Preserve the hard chart and prefer thinning the easier chart when a song
 * has too few attacks for the nominal density targets to form a ladder. */
export function balanceRuleLadder(charts: Partial<GeneratedCharts>, a: Analysis, s: Settings) {
  const pair = (d: CappedDifficulty, upper: GeneratedChart | undefined, ratio: number) => {
    const chart = charts[d];
    if (!chart || !upper) return;
    const oldPunches = chart.notes.filter((n) => n.k === 'punch');
    const oldBodies = chart.notes.filter((n) => n.k !== 'punch');
    const upperPunches = upper.notes.filter((n) => n.k === 'punch').length;
    const bodyCap = Math.max(0, upper.notes.length - upperPunches - 1);
    const bodyCount = Math.min(oldBodies.length, bodyCap);
    const noteCap = Math.floor(upper.notes.length / ratio);
    const maxPunches = Math.max(1, Math.min(Math.floor(upperPunches / ratio), noteCap - bodyCount));
    if (oldPunches.length <= maxPunches && oldBodies.length === bodyCount) return;
    const sample = (t: number) => a.energy?.[Math.round(t / a.hopSeconds)] ?? 0;
    // Keep recovery cues first, then sample the work cues in musical order.
    const recovery = oldBodies.filter((n) => chart.musicalRests?.some((r) => n.t >= r.start - eps && n.t < r.end - eps));
    const work = oldBodies.filter((n) => !recovery.includes(n));
    const sampleBodies = (pool: typeof oldBodies, count: number) => Array.from({ length: count },
      (_, i) => pool[Math.floor((i + 0.5) * pool.length / count)]);
    const keepRecovery = Math.min(bodyCount, recovery.length);
    const bodies = [...sampleBodies(recovery, keepRecovery), ...sampleBodies(work, bodyCount - keepRecovery)];
    let hits: RuleHit[] = oldPunches.map((note, i) => {
      const source = chart.arrangement?.sources[i] ?? 'unknown';
      const events = source === 'grid' || source === 'unknown' ? [] : a.stems?.events[source] ?? [];
      const j = lowerBound(events, note.t);
      const onset = [events[j - 1], events[j]].reduce((strength, e) =>
        e && Math.abs(e.t - note.t) < 0.04 ? Math.max(strength, e.strength) : strength, 0);
      const beat = 1 - 2 * Math.abs(note.b - Math.round(note.b));
      return { note, source, intensity: sample(note.t), strength: 3 * onset + beat + Number(source !== 'grid') * 2,
        fixedShape: !!s.tuning?.[d]?.punchMix };
    });
    const drop = new Set(hits.slice().sort((x, y) => x.strength - y.strength || y.note.t - x.note.t)
      .slice(0, Math.max(0, hits.length - maxPunches)));
    hits = hits.filter((h) => !drop.has(h));
    if (!hits.length && !bodies.length) return;
    // The original chart already paid the loudness scaling budget.
    const balanced = finishRuleChart({ ...chart, notes: bodies }, a, s, hits, false, true, true);
    if (balanced.notes.length) charts[d] = balanced;
  };
  pair('normal', charts.hard, 1.4);
  pair('easy', charts.normal, 1.25);
}
