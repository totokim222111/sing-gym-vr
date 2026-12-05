import { musicalEnd, planSong, type Directive } from './songPlan';
import { realizePlan, type ArrangementRecord } from './realizePlan';
export { planSong, realizePlan };
export type { Directive, SongPlan } from './songPlan';
export { alternativesFor, regeneratePlanRange as regenerateRange } from './planRange';
import type { Difficulty } from '../songs/library';
import type { MenuChart } from '../records/chartStats';
import { LEAD_IN_SECONDS } from '../game/chart';
import { at, restoreAnalysis, round, type Analysis, type Section } from './analysis';
import { bodyLead, bodyRecovery, endOf, planBodies, planSquatPunches } from './body';
import { makeCombos, type ComboRun } from './combos';
import { planPacing, type IntensityPoint, type Span } from './pacing';
import { candidateSettings, levels, presets, rates, resolveTuning, ruleDefaults, seededRandom, type Settings } from './settings';
import { densityBands, peakLimits, planPunchTimes } from './timing';
import { barGroups, nudgeLimit, readRhythm, type Rhythm } from './rhythm';
import { repeatBodies, type Omission } from './repeatBodies';
import { accentBodies, motifSlots, type Motif } from './motifs';
import { arrangeIntervals, type IntervalPlan } from './intervals';
import { balanceRuleLadder, finishRuleChart } from './ruleLimits';
import { lowerBound } from './stemAnalysis';
import { scheduleMusicalRests, type MusicalRest } from './musicalRests';
import { arrangePhraseHands } from './phraseCombos';

export { endOf } from './body';
export { levels, presets, type Settings } from './settings';
export type GeneratedChart = MenuChart & {
  arrangement?: ArrangementRecord;
  sections: Section[];
  cues: never[];
  editGrid?: Rhythm;
  editRests?: Span[];
  musicalRests?: MusicalRest[];
  editWork?: Span[];
  omissions?: Omission[];
  motifs?: Motif[];
};

interface GeneratedDetails {
  chart: GeneratedChart;
  combos: ComboRun[];
  curve: IntensityPoint[];
  rests: Span[];
  midRest?: Span;
  rhythm: Rhythm;
  omissions: Omission[];
  targets: { hpm: number; mpm: number };
  intervals?: IntervalPlan;
  measuredTimes?: Set<number>;
}

export function generateDetailed(a: Analysis, settings: Settings, d: Difficulty): GeneratedDetails {
  const details = generateBase(a, settings, d);
  const chart = addMusicalRests(details.chart, a, settings);
  updateDetails(details, arrangePhraseHands(chart, a, settings, musicalChartEnd(chart, a)));
  return details;
}

function generateBase(a: Analysis, settings: Settings, d: Difficulty): GeneratedDetails {
  const s = candidateSettings(settings);
  if (
    !Number.isFinite(s.bpm) ||
    s.bpm < 40 ||
    s.bpm > 300 ||
    !Number.isFinite(s.offset) ||
    Math.abs(s.offset) > 5
  )
    throw Error('BPM은 40~300, 첫 박은 ±5초 범위입니다.');
  if (!a.energy?.length || !a.duration) a = restoreAnalysis(a);
  const tuning = resolveTuning(s, d);
  const targets = rates(s, d, tuning);
  const seedLevel = d === 'easy' ? 'normal' : 'hard';
  const random = seededRandom(s.id, seedLevel, s.seed);
  const pace = planPacing(a, s, tuning);
  const period = 60 / s.bpm;
  if (a.stems || !a.energy.some(Boolean) && !a.onsetBands.low.some(Boolean)) {
    const plan = planSong(a,settings,[],[d]);
    const chart = realizePlan(plan,a,settings,d);
    if (!chart.notes.length) throw Error(`${LEAD_IN_SECONDS}초 이후에 배치할 노트가 없습니다.`);
    const layer=plan.arrangement[d];
    const punches=chart.notes.filter(n=>n.k==='punch');
    const curve=Array.from({length:Math.ceil(a.duration/(8*period))},(_,i)=>{
      const start=i*8*period,end=Math.min(start+8*period,a.duration);
      return {start,end,rate:punches.filter(n=>n.t>=start && n.t<end).length*60/(end-start),rest:false};
    });
    const breathers=layer.breathers.map(r=>{
      const body=chart.notes.find(n=>n.k!=='punch' && n.t>=r.start-1e-7 && n.t<r.end);
      return {...r,kind:body?.k==='squat'?'squat' as const:body?.k==='step'?'step' as const:'weave' as const};
    });
    return {chart,rhythm:plan.rhythm,combos:[],curve,rests:layer.breathers,omissions:[],targets: { ...targets,
        hpm: settings.hpm?.[d] ?? ruleDefaults.hpm[d] },
      intervals:d==='hard'?{active:layer.beats.filter(b=>b.active),work:layer.work,breathers,extraBreathers:[]}:undefined,
      measuredTimes:new Set(punches.filter((_,i)=>chart.arrangement!.sources[i]!=='grid').map(n=>n.t))};
  }
  const rhythm = readRhythm(a, s.bpm, s.offset, s.beatsPerBar);
  if (d === 'hard') {
    const arranged = arrangeIntervals(a, rhythm, s, tuning, targets, pace.sections);
    const { work, breathers, extraBreathers = [] } = arranged.intervals;
    const rests = [...breathers, ...extraBreathers].sort((a, b) => a.start - b.start);
    const editWork = extraBreathers.reduce((spans, rest) => spans.flatMap((span) => {
      if (rest.start >= span.end || rest.end <= span.start) return [span];
      return [{ start: span.start, end: rest.start }, { start: rest.end, end: span.end }].filter((w) => w.end > w.start);
    }), work);
    const finished = finish(arranged.punches, arranged.bodies, arranged.runs, arranged.motifs, [], rests, undefined, []);
    return {
      ...finished,
      chart: { ...finished.chart, editWork },
      intervals: arranged.intervals,
      measuredTimes: arranged.measuredTimes,
    };
  }
  const [min, max] = densityBands[d];
  const activity = Math.min(1, Math.max(0, (rhythm.peaksPerMinute - 85) / 350));
  const custom = targets.hpm !== presets[d].hpm;
  targets.hpm = Math.min(max, Math.max(min, targets.hpm));
  const desired = custom ? targets.hpm : min + (max - min) * activity;
  const bodyCount = Math.round((a.duration * targets.mpm) / 60);
  const availableAttacks = new Set(rhythm.bars.flatMap((bar) => bar.points.filter((c) => {
    const shift = (c.b - c.gridBeat) * period;
    return c.peak >= LEAD_IN_SECONDS && Math.abs(c.t - shift - c.peak) <= 0.04 + nudgeLimit(c.gridBeat, period) &&
      !pace.rests.some((r) => c.peak > r.start + 0.04 && c.peak < r.end - 0.04);
  }).map((c) => c.peak))).size;
  const maxGuardHits = 4 * Math.ceil(bodyCount * tuning.bodyMix[3] / tuning.bodyMix.reduce((sum, n) => sum + n, 0));
  const minimumPunches = (custom ? desired * 0.95 : min) * a.duration / 60 - maxGuardHits;
  // A manual tempo can leave too few attacks near either grid to reach the onset target.
  const retryLimit = availableAttacks < 0.85 * minimumPunches ? 8 : 24;
  const { motifs, slots } = motifSlots(rhythm, d, period, s.offset, pace.rests,
    Math.floor(desired * a.duration / 60), {
      peakCap: Math.floor(peakLimits[d] / 6), onlyStraightDoubles: tuning.sameHandMax === 1,
    });
  const accentMoves = targets.mpm ? accentBodies(motifs, tuning, period, s.offset, a.duration, pace.rests,
    tuning.bodyMix[0] > 0, tuning.bodyMix[0] === 0 && tuning.bodyMix[1] > 0) : [];
  function arrange(attempt: number, shortHolds = false, exactCopies = false) {
    const omissions: Omission[] = [];
    const proposals = planBodies(a, s, tuning, Math.max(0, bodyCount - accentMoves.length), pace, random);
    if (shortHolds)
      for (const n of proposals)
        if (n.k === 'squat')
          n.len = round(Math.min(tuning.squatBeats[0], Math.floor((4 + 1e-6) / period)) * period);
    const bodies = repeatBodies(
      proposals,
      rhythm,
      tuning,
      period,
      s.offset,
      a.duration,
      pace.rests,
      omissions,
      exactCopies,
      shortHolds,
      motifs,
      accentMoves,
    );
    const guardHits = bodies.reduce((sum, n) => sum + (n.k === 'guard' ? n.count : 0), 0);
    const wanted = Math.max(0, Math.min(Math.floor(max * a.duration / 60), Math.round((desired * a.duration) / 60)) - guardHits - slots.length);
    const selected = planPunchTimes(
      rhythm,
      d,
      tuning,
      period,
      bodies,
      pace.rests,
      pace.weight,
      wanted,
      !custom,
      random,
      omissions,
      attempt % 3 === 2 ? 4 : 2,
      attempt % 4 === 0 ? 0 : attempt % 4 === 3 ? 4 : 1,
      exactCopies || motifs.length > 0,
      slots,
      motifs,
    );
    const { punches, runs, identical, mixError, frontExcess } = makeCombos(
      selected,
      bodies,
      tuning,
      period,
      presets[d],
      random,
      d,
      motifs,
    );
    const hpm = ((selected.length + guardHits) * 60) / a.duration;
    const coverage = selected.filter((n) => n.strong).length / Math.max(1, selected.length);
    const signatures = rhythm.bars.map(() => [] as string[]);
    for (const n of [...punches, ...bodies].sort((a, b) => a.t - b.t)) {
      const bar = Math.floor((n.b + 1e-8) / rhythm.beatsPerUnit);
      const { t, b, ...shape } = n;
      signatures[bar]?.push(Math.round((b - bar * rhythm.beatsPerUnit) * 1e6) + '/' + JSON.stringify(shape));
    }
    let pairs = 0,
      different = 0;
    for (const group of barGroups(rhythm))
      for (let i = 1; i < group.length; i++)
        for (let j = 0; j < i; j++) {
          pairs++;
          if (signatures[group[i].index].join('|') !== signatures[group[j].index].join('|')) different++;
        }
    const mismatch = different / Math.max(1, pairs);
    const densityError = custom
      ? Math.max(0, Math.abs(hpm - desired) - desired * 0.049)
      : Math.max(0, min - hpm, hpm - max);
    // Keep a sparse opening from making a less dense arrangement win on onset coverage alone.
    const penalty =
      (identical +
        runs.filter(
          (r) => r.repeats !== tuning.repeats && selected.length >= tuning.repeats * tuning.comboLength[0],
        ).length) *
        100 +
      Math.max(0, bodyCount - bodies.length) * 30 +
      densityError * 11 +
      1300 * Math.max(0, 0.85 - coverage) +
      170 * Math.max(0, mismatch - 0.099) + 12 * frontExcess;
    let longest = 1,
      run = 1;
    for (let i = 1; i < selected.length; i++) {
      run = Math.abs(selected[i].gridBeat - selected[i - 1].gridBeat - 0.5) < 1e-6 ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
    const streamGoal = d === 'easy' ? 4 : 8;
    const hasMelody =
      rhythm.peaksPerMinute > s.bpm * 1.6 &&
      (streamGoal - 1) * Math.max(0, presets[d].gap - period / 2) < 0.07;
    const streamError = hasMelody ? Math.max(0, streamGoal - longest) / streamGoal : 0;
    const quality =
      penalty +
      1.1 * mixError +
      1.5 * streamError +
      0.05 * mismatch +
      (0.01 * Math.abs(hpm - desired)) / desired;
    return { punches, runs, bodies, omissions, hpm, penalty, mixError, streamError, mismatch, quality };
  }
  // Body holds change the available melody. Try another legal body arrangement only if
  // the first one compromises the requested exercise or a recurring phrase.
  let best = arrange(0);
  for (
    let attempt = 1;
    attempt < (best.penalty > 0 ? retryLimit : 6) &&
    (best.penalty > 0 || best.mixError > 0.22 || best.streamError > 0);
    attempt++
  ) {
    const next = arrange(
      attempt,
      best.hpm < min && attempt % 2 === 1,
      best.mismatch > 0.1 && attempt % 2 === 1,
    );
    if (
      (next.penalty === 0 && best.penalty > 0) ||
      ((next.penalty === 0) === (best.penalty === 0) && next.quality < best.quality)
    )
      best = next;
  }
  const { punches, runs, bodies, omissions } = best;
  if (!custom) targets.hpm = round(best.hpm, 2);
  if (accentMoves.length > bodyCount) targets.mpm = (accentMoves.length * 60) / a.duration;
  return finish(punches,bodies,runs,motifs,omissions,pace.rests,pace.midRest);

  function finish(punches: ReturnType<typeof makeCombos>['punches'], bodies: ReturnType<typeof planBodies>,
    runs: ReturnType<typeof makeCombos>['runs'], motifs: Motif[], omissions: Omission[], rests: Span[], midRest: Span | undefined,
    squatBodies = bodies, allowSquatGrid = true) {
    const stemTimes=a.stems?Object.values(a.stems.events).flatMap(events=>events.map(event=>event.t)):[];
    const squatPunches=planSquatPunches(squatBodies,punches,s,tuning.squatPunches,seededRandom(s.id+'/squat',seedLevel,s.seed),stemTimes,allowSquatGrid);
    const chart: GeneratedChart = {
      format: 2, songId: s.id, title: s.title, audio: s.audio, duration: a.duration, bpm: s.bpm, offset: s.offset,
      difficulty: { id: d, avgHPM: 0, peakHPM: 0, focus: 'full' },
      sections: pace.sections, editGrid: rhythm, editRests: rests, omissions, motifs, cues: [],
      notes: [...punches, ...bodies, ...squatPunches].sort((x, y) => x.t - y.t),
    };
    const locked = new Map(motifs.flatMap((m) => m.hits.map((t) => [t, m] as const)));
    const hitsBeforeLimits = [...punches, ...squatPunches];
    const chosen = new Set(hitsBeforeLimits.map((n) => n.t));
    if (d !== 'hard' && !motifs.length) {
      for (const { points } of rhythm.bars) for (const point of points) {
        const { t, b } = point;
        if (!point.strong || point.audible === false || chosen.has(t) || t < LEAD_IN_SECONDS || t >= a.duration ||
            rests.some((r) => t >= r.start && t < r.end) ||
            bodies.some((n) => t >= n.t - bodyLead && t <= endOf(n) + bodyRecovery)) continue;
        hitsBeforeLimits.push({ k: 'punch', t, b, hand: 'L', dir: 'F', row: 'mid', col: -1 });
        chosen.add(t);
      }
    }
    const finished = finishRuleChart(chart, a, settings, hitsBeforeLimits.map((note, i) => {
      const section = pace.sections[lowerBound(pace.sections, note.t + 1e-8) - 1];
      const onset = Math.max(0, ...Object.values(a.onsetBands).filter((band) => band.length)
        .map((band) => at(band, note.t / a.hopSeconds)));
      const motif = locked.get(note.t);
      return { note, source: 'unknown', strength: Math.min(onset, 10) + 1 - Math.abs(note.b - Math.round(note.b)) +
          (i < punches.length + squatPunches.length ? 1 : 0) + (motif?.kind === 'accents' ? 2 : 0),
        intensity: section?.type === 'high' ? 1 : section?.energy ?? 0.5,
        run: motif, cadence: motif?.kind === 'accents' ? motif : undefined,
        fixedShape: motif?.kind === 'accents' || !!settings.tuning?.[d]?.punchMix };
    }), true);
    const hits = finished.notes.flatMap((n) => n.k === 'punch' ? [n.t] : n.k === 'guard'
      ? Array.from({ length: n.count }, (_, j) => n.t + j * n.interval) : []).sort((x, y) => x - y);
    const curve = [];
    let hit = 0;
    for (let start = 0; start < a.duration; start += 8 * period) {
      const end = Math.min(a.duration, start + 8 * period),
        first = hit;
      while (hit < hits.length && hits[hit] < end) hit++;
      curve.push({
        start,
        end,
        rate: ((hit - first) * 60) / (end - start),
        rest: !!midRest && start < midRest.end && end > midRest.start,
      });
    }
    if (!finished.notes.length) throw Error(`${LEAD_IN_SECONDS}초 이후에 배치할 노트가 없습니다. 곡 길이와 첫 박을 확인해 주세요.`);
    return { chart: finished, combos: runs, curve, rests, midRest, rhythm, omissions,
      targets: { ...targets, hpm: settings.hpm?.[d] ?? ruleDefaults.hpm[d] } };
  }
}

export type GeneratedCharts = Record<Difficulty, GeneratedChart>;

export function musicalChartEnd(chart: GeneratedChart, a: Analysis) {
  return Math.min(a.loudness?.effectiveEnd ?? chart.duration,
    a.stems ? musicalEnd(a.stems, chart.duration) : chart.duration);
}

function addMusicalRests(chart: GeneratedChart, a: Analysis, s: Settings) {
  return scheduleMusicalRests(chart, a, s, musicalChartEnd(chart, a));
}

function updateDetails(details: GeneratedDetails, chart: GeneratedChart) {
  if (chart === details.chart) return;
  details.chart = chart;
  details.rests = chart.editRests ?? details.rests;
  const hits = chart.notes.flatMap((n) => n.k === 'punch' ? [n.t] : n.k === 'guard'
    ? Array.from({ length: n.count }, (_, i) => n.t + i * n.interval) : []).sort((x, y) => x - y).map((t) => ({ t }));
  details.curve = details.curve.map((p) => ({
    ...p, rate: (lowerBound(hits, p.end) - lowerBound(hits, p.start)) * 60 / (p.end - p.start),
    rest: p.rest || !!chart.musicalRests?.some((rest) => p.start < rest.end && p.end > rest.start),
  }));
}

export function generateRuleSet(a: Analysis, s: Settings, onError?: (d: Difficulty, error: unknown) => GeneratedDetails) {
  const charts: Partial<GeneratedCharts> = {};
  const versions = Object.fromEntries(levels.map((d) => {
    try {
      const details = generateBase(a, s, d);
      charts[d] = details.chart;
      return [d, details];
    }
    catch (error) {
      if (!onError) throw error;
      return [d, onError(d, error)];
    }
  })) as Record<Difficulty, GeneratedDetails>;
  scheduleRuleSet(charts, a, s);
  for (const d of levels) {
    const chart = charts[d];
    if (chart) updateDetails(versions[d], chart);
  }
  return versions;
}

function scheduleRuleSet(charts: Partial<GeneratedCharts>, a: Analysis, s: Settings) {
  balanceRuleLadder(charts, a, s);
  for (const d of levels) {
    const chart = charts[d];
    if (chart) charts[d] = addMusicalRests(chart, a, s);
  }
  balanceRuleLadder(charts, a, s);
  // Rest planning still uses the initial hands for the light punches and
  // seams. Choreograph the work once the final slots and rest hands are set.
  for (const d of levels) {
    const chart = charts[d];
    if (chart) charts[d] = arrangePhraseHands(chart, a, s, musicalChartEnd(chart, a));
  }
}

export function generate(a:Analysis,s:Settings,directives?:readonly Directive[]):GeneratedCharts;
export function generate(a:Analysis,s:Settings,d:Difficulty):GeneratedChart;
export function generate(a:Analysis,s:Settings,option:Difficulty|readonly Directive[]=[]):GeneratedCharts|GeneratedChart {
  if(typeof option==='string') return generateDetailed(a,s,option).chart;
  if (!option.length && !a.stems) {
    const versions = generateRuleSet(a, s);
    return Object.fromEntries(levels.map((d) => [d, versions[d].chart])) as GeneratedCharts;
  }
  const plan=planSong(a,s,option);
  const charts = Object.fromEntries(levels.map((d) => [d, realizePlan(plan, a, s, d)])) as GeneratedCharts;
  if (!option.length) scheduleRuleSet(charts, a, s);
  else for (const d of levels) {
    if (option.some((directive) => !directive.difficulties || directive.difficulties.includes(d))) continue;
    charts[d] = arrangePhraseHands(charts[d], a, s, musicalChartEnd(charts[d], a));
  }
  return charts;
}
