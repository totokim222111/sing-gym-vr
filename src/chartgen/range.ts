import type { BodyNote, Hand, Note, PunchNote, SquatNote } from '../game/types';
import { LEAD_IN_SECONDS } from '../game/chart';
import { trimChartLeadIn } from './leadIn';
import { inSquatPunchWindow,isSquatPunch,SQUAT_PUNCH_MIN_HOLD } from '../game/bodyJudge';
import { directionAtHeight,squatPunchIndices } from '../game/punchLayout';
import { chartStats } from '../records/chartStats';
import { restoreAnalysis, round, type Analysis } from './analysis';
import { bodyLead, bodyRecovery, endOf } from './body';
import type { Omission } from './repeatBodies';
import type { GeneratedChart } from './generate';
import { presets, resolveTuning, seededRandom, type Settings, type Tuning } from './settings';
import type { Span } from './pacing';
import { peakLimits } from './timing';
import { gridVariants, readRhythm, type Rhythm } from './rhythm';
import { accentBodies, isRoll, motifPunch, motifSlots, rollHandGap, rollHits, rollRecovery, type Motif } from './motifs';
import { readStemPhrases, type StemPlan } from './stemPhrases';
import { arrangeStems } from './stemChart';
import { arrangeIntervals } from './intervals';
import { clearsBody, handRecovery, punchGap } from './playability';
import type { Slot } from './timing';
import { constrainEditedNotes } from './ruleLimits';

export const focusNames = {
  jab: '잽',
  straight: '스트레이트',
  hook: '훅',
  upper: '어퍼컷',
  squat: '스쿼트',
  weave: '위빙',
  step: '스텝',
  guard: '가드',
} as const;
export type Focus = keyof typeof focusNames;
export interface RangeOptions {
  applyToRepeats?: boolean;
  southpaw?: boolean;
  density?: number;
  settings?: Pick<Settings, 'preset' | 'tuning' | 'hpm' | 'maxRun' | 'limits'>;
}
const isBody = (kind: Focus) => ['squat', 'weave', 'step', 'guard'].includes(kind);
const other = (h: Hand): Hand => (h === 'L' ? 'R' : 'L');

interface History {
  punch?: PunchNote;
  body?: BodyNote;
  squat?: Extract<BodyNote, { k: 'squat' }>;
  lateral?: BodyNote;
  step?: Hand;
  weave?: string;
  left?: PunchNote;
  right?: PunchNote;
  handRun: number;
  bodyRun: number;
  rollEnd?: number;
  directionRun?: number;
}
function advance(h: History, n: Note, bodyReset: number, rolls: Map<number, Motif>): History {
  if (n.k === 'punch')
    return {
      ...h,
      punch: n,
      [n.hand === 'L' ? 'left' : 'right']: n,
      handRun: h.punch?.hand === n.hand ? h.handRun + 1 : 1,
      directionRun: h.punch?.hand === n.hand && h.punch.dir === n.dir ? (h.directionRun ?? 1) + 1 : 1,
      rollEnd: rolls.get(n.t)?.hits.at(-1) ?? h.rollEnd,
    };
  const next = {
    ...h,
    body: n,
    bodyRun: h.body?.k === n.k && n.t - h.body.t < bodyReset ? h.bodyRun + 1 : 1,
  };
  if (n.k === 'squat') next.squat = n;
  if (n.k === 'weave') {
    next.lateral = n;
    next.weave = n.dir;
  }
  if (n.k === 'step') {
    next.lateral = n;
    next.step = n.side;
  }
  return next;
}
function atEditBoundary(h: History): History {
  // A weave streak starts at the nearest preceding body move. Keep the older
  // recovery context for other constraints, including the distance to the last squat.
  return h.body?.k === 'weave' ? { ...h, bodyRun: 1 } : h;
}

function fits(h: History, n: Note, p: Tuning, gaps: { gap: number; powerGap: number }, period: number,
  rolls: Map<number, Motif>, limitDirection: boolean) {
  const eps = 1e-6;
  const intervalLevel = gaps.gap === punchGap;
  if (n.k === 'punch') {
    const same = n.hand === 'L' ? h.left : h.right;
    const roll = rolls.get(n.t);
    const continuesRoll = !!roll && !!h.punch && rolls.get(h.punch.t) === roll;
    if (same && n.t - same.t < (intervalLevel ? handRecovery(same) :
      roll && rolls.get(same.t) === roll ? rollHandGap : same.dir === 'F' ? 0.45 : gaps.powerGap) - eps) return false;
    if (h.punch && !continuesRoll && n.t - h.punch.t < gaps.gap - eps) return false;
    if (continuesRoll && h.punch?.hand === n.hand) return false;
    if (!intervalLevel && !continuesRoll && h.rollEnd !== undefined && n.t < h.rollEnd + rollRecovery - eps && n.dir !== 'F') return false;
    if (limitDirection && !continuesRoll && h.punch?.hand === n.hand && h.punch.dir === n.dir && (h.directionRun ?? 0) >= 2) return false;
    if (
      h.punch?.hand === n.hand &&
      h.handRun >= p.sameHandMax &&
      !(p.sameHandMax === 1 && h.handRun === 1 && n.dir === 'F' && h.punch.dir === 'F')
    )
      return false;
    if (intervalLevel||h.body?.k==='guard') return !h.body || clearsBody(n, h.body);
    if (h.body && n.t <= endOf(h.body) + bodyRecovery && !isSquatPunch(h.body,n)) return false;
    return !h.squat || n.row !== 'high' || n.t > endOf(h.squat) + period;
  }
  if (!intervalLevel && h.rollEnd !== undefined && n.t < h.rollEnd + rollRecovery - eps) return false;
  if (h.punch && (n.k==='guard'?!clearsBody(h.punch,n):h.punch.t >= n.t - (intervalLevel ? 1e-9 : bodyLead))) return false;
  if (h.body && n.t - endOf(h.body) < (intervalLevel ? eps : bodyLead + bodyRecovery - eps)) return false;
  if (n.k === 'squat' && h.squat && n.t - endOf(h.squat) < p.squatGap - eps) return false;
  if (n.k === 'step' || n.k === 'weave') {
    if (h.lateral && n.t - h.lateral.t < p.weaveMs / 1000 - eps) return false;
    if (
      h.body?.k === n.k &&
      (p.bodyMix.filter((x) => x > 0).length !== 1 || n.t - h.body.t < 8 * period - eps) &&
      h.bodyRun >= (n.k === 'step' ? p.stepMax : p.weaveMax)
    )
      return false;
    if (n.k === 'step' ? n.side === h.step : n.dir === h.weave) return false;
  }
  return true;
}
export { alternativesFor } from './planRange';
import { regeneratePlanRange } from './planRange';
import type { GeneratedCharts } from './generate';
import type { Directive, TimeRange } from './songPlan';

export function regenerateRange(charts:GeneratedCharts, analysis:Analysis, range:TimeRange,
  directive:Omit<Directive,'range'> & {range?:Directive['range']}):GeneratedCharts;
export function regenerateRange(chart:GeneratedChart, analysis:Pick<Analysis,'duration'> & Partial<Analysis>,
  range:Span, focus:readonly Focus[], options?:RangeOptions, seed?:number):GeneratedChart;
export function regenerateRange(input:GeneratedChart|GeneratedCharts, analysis:Pick<Analysis,'duration'> & Partial<Analysis>,
  slice:Span|TimeRange, selection:readonly Focus[] | (Omit<Directive,'range'> & {range?:Directive['range']}),
  options:RangeOptions={}, seed=0):GeneratedChart|GeneratedCharts {
  if(!('notes' in input)) return regeneratePlanRange(input,analysis as Analysis,slice as TimeRange,selection as Directive);
  let chart=input, range=slice as Span;
  const focus=selection as readonly Focus[];
  const { end } = range;
  if (
    !focus.length ||
    !focus.every((k) => Object.hasOwn(focusNames, k)) ||
    !(range.start >= 0 && end > range.start && end <= Math.min(chart.duration, analysis.duration) + 1e-6)
  )
    throw Error('곡 안의 구간과 집중 동작을 골라 주세요.');
  const start = Math.max(LEAD_IN_SECONDS, range.start);
  range = { start, end };
  chart = trimChartLeadIn(chart);
  if (start >= end) return chart;
  const d = chart.difficulty.id,
    period = 60 / chart.bpm;
  const p = resolveTuning(options.settings ?? {}, d),
    gaps = presets[d],
    random = seededRandom(chart.songId, d, seed);
  const stemPlan = analysis.stems && readStemPhrases(analysis.stems,analysis.duration,chart.bpm,chart.offset,chart.editGrid?.meter);
  const rhythm = stemPlan?.rhythm ?? (
    analysis.onsetBands && analysis.hopSeconds
      ? readRhythm(restoreAnalysis(analysis as Analysis), chart.bpm, chart.offset, chart.editGrid?.meter)
      : chart.editGrid);
  if (options.applyToRepeats && !rhythm) throw Error('반복 구간을 편집하려면 음원 분석이 필요합니다.');
  const points = rhythm?.bars.flatMap((bar) =>
    bar.points
      .filter((c) => c.audible !== false && c.t >= start - 0.08 && c.t < end + 0.08)
      .flatMap((c) => stemPlan ? (c.t >= start && c.t < end ? [c] : []) :
        gridVariants(c, period)
          .map((shift) => {
            const b = c.gridBeat + shift / period,
              t = round(chart.offset + b * period);
            return { ...c, b, t, strong: c.peak >= 0 && Math.abs(c.peak - t) <= 0.04 };
          })
          .filter((p) => p.t >= start && p.t < end && p.b >= bar.index * rhythm.beatsPerUnit),
      ),
  );
  const musical = (span: Span) => chart.musicalRests?.some((r) => r.start === span.start && r.end === span.end);
  const rests = stemPlan ? stemPlan.holds.map(h=>({start:h.start+0.028,end:h.end-0.014})) :
    (chart.editRests ?? []).filter((r) => !musical(r));
  const inRest = (n: Note) =>
    rests.some((r) =>
      n.k === 'punch'
        ? n.t >= r.start && n.t < r.end
        : n.t - bodyLead < r.end && endOf(n) + bodyRecovery > r.start,
    );
  const untouched = new Set(chart.notes);
  const originalSources = new Map(chart.notes.filter((n) => n.k === 'punch')
    .map((n, i) => [n, chart.arrangement?.sources[i]] as const));
  const before = chart.notes.filter((n) => n.t < start),
    after = chart.notes.filter((n) => n.t >= end);
  const bodyReset = p.bodyMix.filter((x) => x > 0).length === 1 ? 8 * period - 1e-6 : Infinity;
  const front: Hand = options.southpaw ? 'R' : 'L';
  const bodyOnly = focus.every(isBody),
    punchOnly = focus.every((k) => !isBody(k));
  const retainedSquats=chart.notes.filter((n):n is SquatNote=>n.k==='squat'&&n.len>=SQUAT_PUNCH_MIN_HOLD&&
    n.t>=start&&n.t<end&&((punchOnly&&focus.some(kind=>kind!=='upper'))||endOf(n)>end));
  const connectors = (Object.keys(focusNames) as Focus[]).filter(
    (k) => !focus.includes(k) && (!punchOnly || !isBody(k)) && (!bodyOnly || isBody(k)),
  );
  const rate = bodyOnly ? p.mpm : (options.settings?.hpm?.[d] ?? gaps.hpm);
  const wanted = Math.max(
    1,
    Math.round((((end - start) * rate) / 60) * (1 + Math.max(-30, Math.min(30, options.density ?? 0)) / 100)),
  );
  const settings = { id: chart.songId, title: chart.title, audio: chart.audio,
    bpm: chart.bpm, offset: chart.offset, seed, ...options.settings };
  const targets = { hpm: options.settings?.hpm?.[d] ?? gaps.hpm, mpm: p.mpm };
  const stemArrangement = stemPlan && (d === 'hard'
    ? arrangeIntervals(analysis as Analysis, stemPlan.rhythm, settings, p, targets, chart.sections, stemPlan)
    : arrangeStems(stemPlan, settings, d, p, targets));
  const { motifs, slots } = stemArrangement ? stemRangeSlots(stemArrangement.motifs,range,focus,chart.offset,period) :
  rhythm ? motifSlots(rhythm, d, period, chart.offset, rests, Infinity, {
    jab: focus.includes('jab'), squat: focus.includes('squat'), range,
    peakCap: Math.floor(Math.max(peakLimits[d], chart.difficulty.peakHPM) / 6),
  }) : { motifs: [], slots: [] };
  const accentMoves = stemArrangement ? [] : accentBodies(motifs, p, period, chart.offset, end, rests, true, focus.includes('weave'));
  const oldMotifs = (chart.motifs ?? []).filter((m) => m.hits.every((t) => t >= LEAD_IN_SECONDS));
  // Keep a roll intact if a selection boundary passes through it.
  const split = oldMotifs.filter((m) => isRoll(m) && m.hits.some((t) => t >= start && t < end) &&
    m.hits.some((t) => t < start || t >= end));
  const preserved = chart.notes.filter((n) => n.k === 'punch' && n.t >= start && n.t < end &&
    split.some((m) => m.hits.includes(n.t)));
  const active = motifs.filter((m) => !split.some((old) => m.start < old.end + gaps.gap && m.end >= old.start - gaps.gap));
  const locked = [...oldMotifs.filter((m) => m.hits.every((t) => t < start || t >= end)), ...split, ...active];
  const rolls = rollHits(locked);
  const update = (h: History, n: Note) => advance(h, n, bodyReset, rolls);
  const initial = atEditBoundary(before.reduce(update, { handRun: 0, bodyRun: 0 } as History));
  const limitDirection = !!chart.motifs || active.length > 0;
  // A two-note run needs a connector between pairs. Beyond 20 notes its share drops below 70%.
  let limit = wanted;
  if (focus.length === 1) {
    const run =
      focus[0] === 'step'
        ? p.stepMax
        : focus[0] === 'weave'
          ? p.weaveMax
          : ['jab', 'straight'].includes(focus[0])
            ? limitDirection ? 2 : Math.max(2, p.sameHandMax)
            : Infinity;
    if (run <= 2) limit = Math.min(limit, run === 1 ? 1 : 20); // 14 focus hits in seven pairs plus six connectors.
  }
  function make(kind: Focus, b: number, h: History): Note {
    const t = round(chart.offset + b * period);
    if (kind === 'squat')
      return { k: kind, t, b, len: round(Math.min(p.squatBeats[0], Math.floor(4 / period)) * period) };
    if (kind === 'guard') return { k: kind, t, b, count: 4, interval: round(period / 2) };
    if (kind === 'step') return { k: kind, t, b, side: h.step ? other(h.step) : random() < 0.5 ? 'L' : 'R' };
    if (kind === 'weave')
      return {
        k: kind,
        t,
        b,
        dir: h.weave ? (h.weave === 'LR' ? 'RL' : 'LR') : random() < 0.5 ? 'LR' : 'RL',
      };
    const hand =
      kind === 'jab'
        ? front
        : kind === 'straight'
          ? other(front)
          : h.punch
            ? other(h.punch.hand)
            : random() < 0.5
              ? 'L'
              : 'R';
    const rising = h.squat && t <= endOf(h.squat) + period;
    const row = inSquatPunchWindow(h.body,t) && kind!=='upper' ? 'low' :
      kind === 'upper' ? (random() < 0.75 && !rising ? 'high' : 'mid')
      : random() < 0.6 ? 'mid' : random() < 0.5 ? 'high' : 'low';
    const dir = directionAtHeight(
      row,
      kind === 'upper' ? 'U' : kind === 'hook' ? (hand === 'L' ? 'R' : 'L') : 'F',
    );
    return { k: 'punch', hand, row, dir, t, b, col: random() < 0.35 ? 0 : hand === 'L' ? -1 : 1 };
  }
  for (let attempt = 0; attempt < 112; attempt++) {
    const lead = attempt % 2 ? other(front) : front;
    const reserved = [
      ...preserved,
      ...retainedSquats,
      ...(stemArrangement?.bodies.filter(n => focus.includes(n.k) && n.t >= start && endOf(n) <= end &&
        !retainedSquats.some(body=>n.t<=endOf(body)+bodyRecovery&&endOf(n)>=body.t-bodyLead)) ?? []),
      ...accentMoves.filter((n) => active.some((m) => m.body === n.t)),
      ...slots.filter((s) => active.some((m) => m.hits.includes(s.t)))
        .map((slot) => motifPunch(slot, slot.motif!.index % 2 ? other(lead) : lead)),
    ].sort((a, b) => a.t - b.t);
    const count = Math.max(reserved.length ? 0 : 1,
      (attempt >= 96 ? 1 : Math.ceil(limit * (1 - Math.floor(attempt / 16) / 6))) - reserved.length);
    const width = (end - start) / count,
      inside: Note[] = [];
    let h = initial,
      hits = reserved.length,
      pending = 0,
      failed = false;
    function addReserved(through: number) {
      while (pending < reserved.length && reserved[pending].t <= through) {
        const note = reserved[pending++];
        const n: Note = note.k === 'weave' && h.weave === note.dir ? { ...note, dir: note.dir === 'LR' ? 'RL' : 'LR' } : note;
        if (!fits(h, n, p, gaps, period, rolls, limitDirection)) { failed = true; break; }
        inside.push(n);
        h = update(h, n);
      }
    }
    for (let i = 0; i < count; i++) {
      const anchor = start + (i + 0.2 + 0.6 * random()) * width;
      addReserved(anchor);
      if (failed) break;
      const shuffle = (k: readonly Focus[]) =>
        k
          .map((kind) => ({ kind, r: random() }))
          .sort((a, b) => a.r - b.r)
          .map((v) => v.kind);
      const kinds = shuffle(focus),
        extras = shuffle(connectors);
      if (attempt % 4 && hits >= 0.72 * (inside.length + 1) && random() < 0.23) kinds.unshift(...extras);
      else kinds.push(...extras);
      let chosen = false;
      for (const kind of kinds) {
        const grid = isBody(kind) ? 1 : 0.5;
        const beat = Math.round((anchor - chart.offset) / period / grid) * grid;
        const candidates = points
          ? points
              .filter((c) => !isBody(kind) || Number.isInteger(c.gridBeat))
              .map((c) => ({
                b: isBody(kind) ? c.gridBeat : c.b,
                score:
                  Math.abs(c.t - anchor) / Math.max(width, period) -
                  (c.strong ? 1 : 0) -
                  0.2 * Math.log1p(c.melody + c.strength),
              }))
              .sort((a, b) => a.score - b.score)
              .map((c) => c.b)
          : [beat, beat + grid, beat - grid];
        if(!isBody(kind)&&kind!=='upper'&&h.body?.k==='squat'){
          for(let b=Math.ceil((Math.max(start,h.body.t)-chart.offset)/period*4)/4;
            chart.offset+b*period<Math.min(end,endOf(h.body));b+=.25){
            if(inSquatPunchWindow(h.body,round(chart.offset+b*period)))candidates.push(b);
          }
        }
        for (const b of candidates) {
          const n = make(kind, b, h);
          if (
            (inRest(n) && !(n.k==='punch'&&isSquatPunch(h.body,n))) ||
            n.t < start ||
            n.t >= end ||
            (n.k !== 'punch' && endOf(n) > end) ||
            (inside.length && n.t <= inside.at(-1)!.t) ||
            (reserved[pending] && n.t >= reserved[pending].t) ||
            [...active, ...split].some((m) => n.t >= m.start && n.t < Math.max(m.end, m.body ?? 0)) ||
            !fits(h, n, p, gaps, period, rolls, limitDirection) ||
            (reserved[pending] && !fits(update(h, n), reserved[pending], p, gaps, period, rolls, limitDirection))
          )
            continue;
          inside.push(n);
          h = update(h, n);
          if (focus.includes(kind)) hits++;
          chosen = true;
          break;
        }
        if (chosen) break;
      }
    }
    addReserved(Infinity);
    if (failed || !inside.length || hits / inside.length < 0.7) continue;
    let replacement = [...before, ...inside, ...after];
    let resultingMotifs = locked;
    const editedSpans = [range];
    let omissions = (chart.omissions ?? []).filter(
      (o) => chart.offset + o.b * period < start || chart.offset + o.b * period >= end,
    );
    if (options.applyToRepeats && rhythm) {
      const copied = propagateRange(replacement, inside, range, rhythm, chart.offset, period, rests,stemPlan);
      resultingMotifs = locked.filter((m) => !copied.spans.some((s) => m.hits.some((t) => t >= s.start && t < s.end)));
      for (const delta of new Set(copied.translations.map((x) => x.delta))) {
        const sources = copied.translations.filter((x) => x.delta === delta).map((x) => x.source);
        for (const m of active) {
          if (!m.hits.every((t) => sources.some((s) => t >= s.start - 1e-7 && t < s.end - 1e-7))) continue;
          const hits = m.hits.map((t) => copied.measured.get(round(t + delta)) ?? round(t + delta));
          if (!hits.every((t) => copied.notes.some((n) => n.k === 'punch' && n.t === t))) continue;
          resultingMotifs.push({ ...m, start: stemPlan ? hits[0] : round(m.start + delta),
            end: stemPlan ? hits.at(-1)! + 0.001 : round(m.end + delta), hits,
            ...(m.eventTimes ? { eventTimes: hits.map(t => copied.origins.get(t) ?? t) } : {}),
            body: m.body === undefined || !copied.notes.some((n) => (n.k === 'squat' || n.k === 'weave') && n.t === round(m.body! + delta))
              ? undefined : round(m.body + delta) });
        }
      }
      const matchesFocus = (n: Note) => {
        if (active.some((m) => m.hits.includes(n.t) || m.body === n.t) ||
          resultingMotifs.some((m) => m.hits.includes(n.t) || m.body === n.t)) return true;
        if (n.k !== 'punch') return focus.includes(n.k);
        if (n.dir === 'F') return focus.includes(n.hand === front ? 'jab' : 'straight');
        if (n.dir === 'U') return focus.includes('upper');
        return (n.dir === 'R' || n.dir === 'L') && focus.includes('hook');
      };
      if (
        copied.spans.some((span) => {
          const notes = copied.notes.filter((n) => n.t >= span.start && n.t < span.end);
          return notes.length && notes.filter(matchesFocus).length / notes.length < 0.7;
        })
      )
        continue;
      replacement = copied.notes;
      editedSpans.push(...copied.spans);
      omissions = omissions.filter(
        (o) =>
          !copied.spans.some(
            (s) => chart.offset + o.b * period >= s.start && chart.offset + o.b * period < s.end,
          ),
      );
      omissions.push(...copied.omissions);
    }
    editedSpans.sort((a, b) => a.start - b.start);
    let ok = true;
    let spanIndex = 0;
    const neighbours = new Set<Hand | 'body'>();
    h = { handRun: 0, bodyRun: 0 };
    const editedRolls = rollHits(resultingMotifs);
    for (const n of replacement) {
      // Replay untouched notes as context. Validate each edited slice and the
      // first body move and punch from each hand after it.
      while (editedSpans[spanIndex] && n.t >= editedSpans[spanIndex].start) {
        if (!spanIndex || editedSpans[spanIndex - 1].end < editedSpans[spanIndex].start)
          h = atEditBoundary(h);
        spanIndex++;
        neighbours.add('body').add('L').add('R');
      }
      const inEdit = spanIndex > 0 && n.t < editedSpans[spanIndex - 1].end;
      const neighbour = !inEdit && neighbours.delete(n.k === 'punch' ? n.hand : 'body');
      if ((inEdit || neighbour) && !fits(h, n, p, gaps, period, editedRolls, limitDirection)) {
        ok = false;
        break;
      }
      h = advance(h, n, bodyReset, editedRolls);
    }
    if (!ok || (rhythm && !stemPlan && !legalEditedStreams(replacement, untouched, rhythm, d, editedRolls))) continue;
    const matches = (n: Note) => n.k !== 'punch' ? focus.includes(n.k) :
      n.dir === 'F' ? focus.includes(n.hand === front ? 'jab' : 'straight') :
      n.dir === 'U' ? focus.includes('upper') : focus.includes('hook');
    const focusedPriority = (n: Note) => matches(n) || resultingMotifs.some((m) => m.hits.includes(n.t) || m.body === n.t);
    const limits = { ...chart.arrangement?.settings, ...options.settings };
    const uncapped = replacement;
    replacement = constrainEditedNotes(replacement, untouched, limits, d, analysis.loudness,
      focusedPriority, chart.arrangement ? undefined : p.sameHandMax);
    const fresh = replacement.filter((n) => !untouched.has(n));
    if (uncapped.length !== replacement.length && fresh.length &&
      fresh.filter(focusedPriority).length < 0.7 * fresh.length && !resultingMotifs.length) continue;
    const kept = new Set(replacement.filter((n) => n.k === 'punch').map((n) => n.t));
    resultingMotifs = resultingMotifs.filter((m) => m.hits.every((t) => kept.has(t))).map((m) => m.body !== undefined &&
      !replacement.some((n) => n.t === m.body && (n.k === 'squat' || n.k === 'weave')) ? { ...m, body: undefined } : m);
    const result = {
      ...chart,
      notes: replacement,
      ...(chart.musicalRests?.length && {
        musicalRests: chart.musicalRests.filter((r) => editedSpans.every((s) => r.end <= s.start || r.start >= s.end)),
        editRests: chart.editRests?.filter((r) => !musical(r) || editedSpans.every((s) => r.end <= s.start || r.start >= s.end)),
      }),
      ...(rhythm ? { omissions } : {}),
      ...(chart.motifs || resultingMotifs.length ? { motifs: resultingMotifs.sort((a, b) => a.start - b.start) } : {}),
      ...(chart.arrangement && { arrangement: {
        ...chart.arrangement,
        sources: replacement.filter((n) => n.k === 'punch').map((n) => originalSources.get(n) ?? 'unknown'),
      } }),
      difficulty: { ...chart.difficulty },
    };
    const stats = chartStats(result);
    if (rhythm && stats.peakHPM > Math.max(peakLimits[d], chart.difficulty.peakHPM)) continue;
    result.difficulty.avgHPM = round(stats.avgHPM, 2);
    result.difficulty.peakHPM = stats.peakHPM;
    return result;
  }
  throw Error(
    '앞뒤 동작과 회복 간격을 함께 지키기 어려워요. 구간 경계를 옮기거나 집중 동작을 더 골라 주세요.',
  );
}

function stemRangeSlots(all: Motif[], range: Span, focus: readonly Focus[], offset: number, period: number) {
  const motifs = focus.includes('jab') ? all.filter(m=>m.start >= range.start && m.hits.at(-1)! < range.end)
    .map(m=>({...m,kind:'jab' as const})) : [];
  const slots: Slot[] = motifs.flatMap(m=>m.hits.map((t,index)=>{
    const b = (t-offset)/period;
    return {key:index,b,t,gridBeat:b,peak:t,strong:true,audible:true,strength:1,melody:1,
      motif:{kind:m.kind,index,start:m.start,end:m.end}};
  }));
  return {motifs,slots};
}

function legalEditedStreams(
  notes: Note[],
  old: Set<Note>,
  rhythm: Rhythm,
  d: GeneratedChart['difficulty']['id'],
  rolls: Map<number, Motif>,
) {
  const punches = notes.filter((n) => n.k === 'punch');
  let run = 1,
    step = 0,
    first = 0;
  const nominal = (b: number) => {
    const unit = rhythm.bars[Math.floor(b / rhythm.beatsPerUnit)];
    const division = unit?.feel === 'ternary' ? 3 : 4;
    return (Math.round(b * division) * 12) / division;
  };
  for (let i = 1; i < punches.length; i++) {
    const last = punches[i - 1],
      n = punches[i],
      delta = nominal(n.b) - nominal(last.b);
    if (rolls.has(n.t) || rolls.has(last.t)) { run = 1; step = 0; first = i; continue; }
    if (delta === step) run++;
    else {
      run = 2;
      step = delta;
      first = i - 1;
    }
    if (delta !== 6 && delta !== 3) continue;
    if (n.hand === last.hand && (!old.has(n) || !old.has(last))) return false;
    const max = delta === 6 ? (d === 'hard' ? 8 : 4) : d === 'hard' ? 4 : 1;
    if (run > max && punches.slice(first, i + 1).some((n) => !old.has(n))) return false;
  }
  return true;
}

/** Translate just the edited slice of each touched unit, including copies before the selection. */
function propagateRange(
  notes: Note[],
  edited: Note[],
  range: Span,
  rhythm: Rhythm,
  offset: number,
  period: number,
  rests: Span[],
  stems?: StemPlan,
) {
  const spans: Span[] = [],
    copies: Note[] = [],
    translations: { source: Span; delta: number }[] = [],
    omissions: Omission[] = [];
  const measured = new Map<number,number>(), origins = new Map<number,number>();
  const squatHits=new Set([...squatPunchIndices(notes).keys()].map(i=>notes[i]));
  const translatedSquatHits=new Set<Note>();
  for (const run of stems?.runs ?? []) for (const event of run.events)
    for (const t of [event.t,...(event.landmarks ?? [])]) origins.set(t,event.t);
  const runEvents = [...origins.keys()];
  for (const source of rhythm.bars) {
    const start = offset + source.index * rhythm.beatsPerUnit * period;
    const left = Math.max(start, range.start),
      right = Math.min(start + rhythm.beatsPerUnit * period, range.end);
    if (right - left < 1e-6) continue;
    for (const dest of rhythm.bars) {
      if (dest.index === source.index || dest.first !== source.first) continue;
      const beats = (dest.index - source.index) * rhythm.beatsPerUnit;
      const span = { start: Math.max(LEAD_IN_SECONDS, round(left + beats * period)), end: round(right + beats * period) };
      if (
        span.start >= span.end ||
        (span.start < range.end - 1e-6 && span.end > range.start + 1e-6) ||
        spans.some((s) => s.start < span.end - 1e-6 && s.end > span.start + 1e-6)
      )
        continue;
      spans.push(span);
      translations.push({ source: { start: left, end: right }, delta: beats * period });
      for (const n of edited)
        if (n.t >= left - 1e-7 && n.t < right - 1e-7) {
          let b = n.b + beats;
          let t = round(offset+b*period);
          if (stems && n.k === 'punch') {
            const times = [...dest.points.map(p=>p.peak),...runEvents]
              .filter(x=>x>=span.start && x<span.end && Math.abs(x-t)<=0.035);
            if(times.length){
              t = times.reduce((best,x)=>Math.abs(x-t)<Math.abs(best-t)?x:best);
              measured.set(round(n.t+beats*period),t);
              b = (t-offset)/period;
            }else if(squatHits.has(n)){
              b=Math.round(b*4)/4;
              t=round(offset+b*period);
              if(t<span.start||t>=span.end)continue;
            }else continue;
          }
          const copy = { ...n,b,t };
          if (copy.t < LEAD_IN_SECONDS) continue;
          if(squatHits.has(n))translatedSquatHits.add(copy);
          const rested = rests.some((r) =>
            copy.k === 'punch'
              ? !translatedSquatHits.has(copy) && copy.t >= r.start && copy.t < r.end
              : copy.t - bodyLead < r.end && endOf(copy) + bodyRecovery > r.start,
          );
          if (rested) omissions.push({ b, bar: dest.index, kind: copy.k, reason: 'rest' });
          else copies.push(copy);
        }
    }
  }
  const outside = notes.filter((n) => !spans.some((s) => n.t >= s.start && n.t < s.end));
  const bodies = [...outside, ...copies].filter((n) => n.k !== 'punch');
  const legal = copies.filter((n) => {
    if (n.k !== 'punch') return true;
    if (
      (!translatedSquatHits.has(n)||bodies.some(body=>isSquatPunch(body,n)))&&
      !bodies.some(
        (body) =>
          (body.k==='guard'?!clearsBody(n,body):n.t >= body.t - bodyLead && n.t <= endOf(body) + bodyRecovery && !isSquatPunch(body,n)) ||
          (body.k === 'squat' && n.row === 'high' && n.t >= endOf(body) && n.t <= endOf(body) + period),
      )
    )
      return true;
    omissions.push({ b: n.b, bar: Math.floor(n.b / rhythm.beatsPerUnit), kind: n.k, reason: 'body' });
    return false;
  });
  return { notes: [...outside, ...legal].sort((a, b) => a.t - b.t), spans, omissions, translations, measured, origins };
}
