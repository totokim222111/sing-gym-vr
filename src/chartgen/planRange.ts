import { bodyEnd } from '../game/bodyJudge';
import type { BodyKind, BodyNote, Note, PunchNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import { chartStats } from '../records/chartStats';
import type { Analysis } from './analysis';
import type { GeneratedCharts, GeneratedChart } from './generate';
import { clearsBody, handRecovery, punchGap } from './playability';
import { levels, phraseHandLimit, resolveTuning, savedRuleSettings, type Settings } from './settings';
import { lowerBound } from './stemAnalysis';
import { fitsLegLoad } from './songBodies';
import { realizePlan } from './realizePlan';
import { order, planSong, type Directive, type TimeRange, type Style, type PunchSource } from './songPlan';
import { constrainEditedNotes } from './ruleLimits';

function checkRange(a: Analysis, [start, end]: TimeRange) {
  if (!(start >= 0 && start < end && end <= a.duration + 1e-6)) throw Error('Range must be inside the song');
}
function settingsFor(a: Analysis, chart?: GeneratedChart): Settings {
  const saved = (a as Analysis & { studio?: { settings?: Settings } }).studio?.settings;
  if (chart?.arrangement) return chart.arrangement.settings;
  return savedRuleSettings(
    {
      id: chart?.songId ?? 'preview',
      title: chart?.title ?? 'Preview',
      audio: chart?.audio ?? 'audio.mp3',
      bpm: chart?.bpm ?? a.bpm,
      offset: chart?.offset ?? a.offset,
    },
    saved,
  );
}
export function regeneratePlanRange(
  charts: GeneratedCharts,
  a: Analysis,
  range: TimeRange,
  choice: Omit<Directive, 'range'> & { range?: Directive['range'] } | readonly Directive[],
  settings?: Settings,
  difficulties?: readonly Difficulty[],
) {
  checkRange(a, range);
  const choices = Array.isArray(choice) ? choice as readonly Directive[] : [{ ...choice, range } as Directive];
  const selected = difficulties ?? (Array.isArray(choice) ? levels : (choice as Directive).difficulties ?? levels);
  const result = { ...charts };
  const scoped = choices.flatMap((directive) => {
    const [start, end] = directive.range === 'all' ? range : directive.range;
    const clipped = [Math.max(range[0], start), Math.min(range[1], end)] as const;
    return clipped[0] < clipped[1] ? [{ ...directive, range: clipped }] : [];
  });
  const groups = new Map<Settings, Difficulty[]>();
  for (const d of selected) {
    const s = settings ?? settingsFor(a, charts[d]);
    groups.set(s, [...(groups.get(s) ?? []), d]);
  }
  for (const [s, group] of groups) {
    const plan = planSong(a, s, scoped, group);
    for (const d of group) result[d] = splicePreview(charts[d], realizePlan(plan, a, s, d), range, s);
  }
  return result;
}

function splicePreview(old: GeneratedChart, fresh: GeneratedChart, range: TimeRange, s: Settings) {
  const [start, end] = range;
  const inside = (t: number) => t >= start && t < end;
  const crossing = old.notes.filter((n): n is BodyNote => n.k !== 'punch' && inside(n.t) && bodyEnd(n) >= end);
  const fixed = old.notes.filter((n) => !inside(n.t) || crossing.some((body) =>
    n === body || n.k === 'punch' && n.t >= body.t && n.t < bodyEnd(body)));
  const tuning = resolveTuning(s, old.difficulty.id);
  const notes = fixed.slice(),
    sources = new Map<Note, PunchSource>();
  function provenance(chart: GeneratedChart) {
    chart.notes
      .filter((n) => n.k === 'punch')
      .forEach((n, i) => {
        const source = chart.arrangement?.sources[i];
        if (source) sources.set(n, source);
      });
  }
  provenance(old);
  provenance(fresh);
  let dropped = 0;
  for (const n of fresh.notes.filter((n) => inside(n.t))) {
    const within = n.k === 'punch' || bodyEnd(n) < end;
    const compatible = (other: Note) => {
      if (other.k === 'punch' && n.k === 'punch') {
        const first = n.t < other.t ? n : other;
        return Math.abs(other.t - n.t) >= (other.hand === n.hand ? handRecovery(first) : punchGap) - 1e-6;
      }
      if (n.k === 'punch') return clearsBody(n, other as Exclude<Note, PunchNote>);
      if (other.k === 'punch') return clearsBody(other, n);
      return bodyEnd(n) + 0.48 <= other.t || bodyEnd(other) + 0.48 <= n.t;
    };
    if (
      !within ||
      notes.some((o) => !compatible(o)) ||
      (n.k === 'squat' &&
        !fitsLegLoad(
          notes.filter((x) => x.k === 'squat'),
          n.t,
          n.len,
          Math.max(3, tuning.squatGap),
        ))
    ) {
      dropped++;
      continue;
    }
    const position = lowerBound(notes, n.t);
    if (n.k === 'punch') {
      let run = 1;
      for (const step of [-1, 1]) {
        for (let j = position + (step < 0 ? -1 : 0); notes[j]; j += step) {
          const neighbour = notes[j];
          if (neighbour.k !== 'punch') continue;
          if (neighbour.hand !== n.hand) break;
          run++;
        }
      }
      if (run > phraseHandLimit(s, old.difficulty.id)) {
        dropped++;
        continue;
      }
    }
    notes.splice(position, 0, n);
  }
  notes.sort((x, y) => x.t - y.t);
  const playable = constrainEditedNotes(notes, new Set(fixed), s, old.difficulty.id, undefined, undefined,
    phraseHandLimit(s, old.difficulty.id));
  dropped += notes.length - playable.length;
  const times = new Set(playable.filter((n) => n.k === 'punch').map((n) => n.t));
  const motifs = [
    ...(old.motifs ?? []).filter((m) => m.end <= start || m.start >= end),
    ...(fresh.motifs ?? []).filter((m) => inside(m.start) && m.end <= end && m.hits.every((t) => times.has(t))),
  ];
  const limits = fresh.arrangement!.limits.filter((l) => l.range[0] < end && l.range[1] > start);
  if (dropped) limits.push({ limit: 'range boundary, standing recovery or hand spacing', count: dropped, range });
  const replaceSpans = (original: typeof old.editWork, replacement: typeof old.editWork) =>
    [
      ...(original ?? []).flatMap((r) => [
        { start: r.start, end: Math.min(r.end, start) },
        { start: Math.max(end, r.start), end: r.end },
      ]),
      ...(replacement ?? []).map((r) => ({ start: Math.max(start, r.start), end: Math.min(end, r.end) })),
    ]
      .filter((r) => r.end > r.start)
      .sort((a, b) => a.start - b.start);
  const chart: GeneratedChart = {
    ...old,
    notes: playable,
    motifs,
    editWork: replaceSpans(old.editWork, fresh.editWork),
    editRests: replaceSpans(old.editRests, fresh.editRests),
    musicalRests: old.musicalRests?.filter((r) => r.end <= start || r.start >= end),
    arrangement: {
      settings: s,
      limits: [
        ...(old.arrangement?.limits ?? []).filter((l) => l.range[1] <= start || l.range[0] >= end),
        ...limits,
      ],
      sources: playable.filter((n) => n.k === 'punch').map((n) => sources.get(n) ?? 'unknown'),
      handovers: [
        ...(old.arrangement?.handovers ?? []).filter((t) => !inside(t)),
        ...fresh.arrangement!.handovers.filter(inside),
      ].sort((a, b) => a - b),
    },
  };
  const stats = chartStats(chart);
  chart.difficulty = { ...old.difficulty, avgHPM: Number(stats.avgHPM.toFixed(2)), peakHPM: stats.peakHPM };
  return chart;
}

export function rangeNoteKey(notes: Note[], [start, end]: TimeRange) {
  return JSON.stringify(notes.filter((n) => n.t >= start && n.t < end)
    .map((n) => Object.entries(n).sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)));
}

export function alternativesFor(a: Analysis, range: TimeRange, d: Difficulty, s = settingsFor(a), current?: GeneratedChart) {
  checkRange(a, range);
  const [start, end] = range;
  const directives: Directive[] = [
    ...order.map((lead) => ({ range, lead, support: 'none' as const, gridFill: false, style: 'stream' as const })),
    { range, style: 'squat-run' },
    { range, style: 'weave-rest' },
  ];
  const base = current ?? realizePlan(planSong(a, s, [], [d]), a, s, d);
  const candidates = directives.flatMap((choice) => {
    const directive = { ...choice, difficulties: [d] };
    const plan = planSong(a, s, [directive], [d]);
    const chart = splicePreview(base, realizePlan(plan, a, s, d), range, s);
    const notes = chart.notes.filter((n) => n.t >= start && n.t < end && (n.k === 'punch' || bodyEnd(n) < end));
    const hits = notes.filter((n) => n.k === 'punch');
    const hasLead = chart.notes.filter((n) => n.k === 'punch').some((n, i) =>
      n.t >= start && n.t < end && chart.arrangement?.sources[i] === directive.lead);
    if (
      !notes.length ||
      (directive.lead && !hasLead) ||
      (directive.style === 'squat-run' &&
        !notes.some((n) => n.k === 'squat' && hits.some((h) => h.t > n.t && h.t < bodyEnd(n))))
    )
      return [];
    const body: Record<BodyKind, number> = { squat: 0, weave: 0, step: 0, guard: 0 };
    for (const n of notes) if (n.k !== 'punch') body[n.k]++;
    const squatSource = plan.arrangement[d].bodies.find(
      (c) => c.punches && c.note.t >= start && c.note.t < end,
    )?.punches;
    const lead =
      directive.lead ??
      (directive.style === 'squat-run' ? squatSource : undefined) ??
      plan.arrangement[d].beats.find((b) => b.end > start)?.lead;
    return [
      {
        lead,
        style: directive.style as Style,
        hitsPerSecond: hits.length / (end - start),
        body,
        notes,
        chart,
        directive,
        equivalent: [directive],
        limits: chart.arrangement!.limits,
      },
    ];
  });
  const distinct = new Map<string, typeof candidates[number]>();
  for (const candidate of candidates) {
    const key = rangeNoteKey(candidate.chart.notes, range);
    const match = distinct.get(key);
    if (match) match.equivalent.push(candidate.directive);
    else distinct.set(key, candidate);
  }
  return [...distinct.values()];
}
