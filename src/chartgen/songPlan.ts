import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyKind, BodyNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import { type Analysis } from './analysis';
import { type Span } from './pacing';
import { candidateSettings, levels, rates, resolveTuning, usesRuleBody, type PunchKind, type Settings } from './settings';
import { barActivity, lowerBound, type StemEvent, type StemFeatures } from './stemAnalysis';
import { detectRuns, readStemPhrases, type StemRun } from './stemPhrases';
import { STEM_ORDER, type StemName } from './stemTypes';
import { strongPeaks } from './rhythm';
import { arrangeBodyLayer } from './songBodies';
import { realizePlan } from './realizePlan';
import { squatPunchIndices } from '../game/punchLayout';

export type Style = 'auto' | 'stream' | 'accent' | 'squat-run' | 'weave-rest' | 'rest';
export type TimeRange = readonly [number, number];
export interface Directive {
  range: TimeRange | 'all';
  difficulties?: readonly Difficulty[];
  lead?: StemName | 'auto';
  support?: StemName | 'auto' | 'none';
  style?: Style;
  density?: number | { multiplier: number };
  moves?: Partial<Record<PunchKind, number>>;
  body?: { kinds?: Partial<Record<BodyKind, number>>; perMinute?: number };
  runs?: 'all' | 'thin' | 'ends';
  gridFill?: boolean;
}
export interface LimitNote {
  limit: string;
  count: number;
  range: TimeRange;
  measured?: 'short' | 'long';
}
export interface StemProfile {
  onsetRate: number;
  strongRate: number;
  hittableRate: number;
  level: number;
  heldShare: number;
  periodBeats: number;
  regularity: number;
  pulseTime?: number;
}
type Profiles = Record<StemName, StemProfile>;
export interface PlanBeat extends Span {
  beat: number;
  bar: number;
  profiles: Profiles;
  phraseLead: StemName;
  lead: StemName;
  support: StemName | 'none';
  density: number;
  targetDensity: number;
  style: Style;
  active: boolean;
  directive: Omit<Directive, 'range' | 'difficulties'>;
}
export interface BodyCue {
  note: BodyNote;
  source?: StemName;
  punches?: StemName;
  recovery?: boolean;
  inheritedTimes?: number[];
  pulseFill?: boolean;
}
export interface LevelPlan {
  beats: PlanBeat[];
  bodies: BodyCue[];
  breathers: Span[];
  work: Span[];
  handovers: number[];
  limits: LimitNote[];
  runs: StemRun[];
  longStreams: Span[];
  bodyCountTarget?: number;
}
export type PunchSource = StemName | 'grid' | 'unknown';
export const order: readonly StemName[] = ['vocals', 'other', 'drums', 'bass'];
export const between = (events: StemEvent[], start: number, end: number) =>
  events.slice(lowerBound(events, start), lowerBound(events, end));
export function musicalEnd(f: StemFeatures, duration: number) {
  const last = Math.max(
    0,
    ...STEM_ORDER.map((k) => f.events[k].at(-1)?.t ?? 0),
    f.holds.reduce((end, h) => Math.max(end, h.end), 0),
  );
  return Math.min(duration, last ? last + 0.000001 : duration);
}
export function stemProfiles(f: StemFeatures, start: number, end: number, period: number): Profiles {
  const volume = barActivity(f.levels, start, end);
  return Object.fromEntries(
    order.map((stem) => {
      const all = f.events[stem],
        from = lowerBound(all, start),
        to = lowerBound(all, end);
      const notes = all.slice(from, to),
        width = end - start;
      const context = all.slice(Math.max(0, from - 4), Math.min(all.length, to + 4));
      // Kicks or chord changes can carry a slow pulse underneath a much faster line.
      let regularity = 0,
        periodBeats = 0,
        pulseTime: number | undefined;
      for (const series of [context, ...new Set(context.map((e) => e.voice))].map((key) =>
        typeof key === 'string' ? context.filter((e) => e.voice === key) : key,
      )) {
        if (series.length < 3) continue;
        const gaps = series
          .slice(1)
          .map((e, i) => (e.t - series[i].t) / period)
          .sort((a, b) => a - b);
        const median = gaps[Math.floor(gaps.length / 2)];
        const confidence =
          gaps.filter((g) => Math.abs(g - median) <= Math.max(0.08, median * 0.14)).length / gaps.length;
        if (
          confidence > regularity ||
          (confidence >= 0.7 && median >= 1.9 && median <= 8.1 && periodBeats < 1.9)
        ) {
          regularity = confidence;
          periodBeats = median;
          pulseTime = series.find((e) => e.t >= start && e.t < end)?.t;
        }
      }
      let held = 0,
        covered = start;
      for (const h of f.holds)
        if (h.stem === stem && h.end > covered && h.start < end) {
          held += Math.max(0, Math.min(end, h.end) - Math.max(covered, h.start));
          covered = Math.max(covered, h.end);
        }
      const hittable = notes.filter((e, i) =>
        [e.t - (all[from + i - 1]?.t ?? -Infinity), (all[from + i + 1]?.t ?? Infinity) - e.t].some(
          (gap) => gap >= 0.12 - 1e-6 && gap <= 1,
        ),
      ).length;
      return [
        stem,
        {
          level: volume[stem],
          onsetRate: notes.length / width,
          strongRate: notes.filter((e) => e.strength >= 0.45).length / width,
          hittableRate: hittable / width,
          heldShare: held / width,
          regularity,
          periodBeats,
          pulseTime,
        },
      ];
    }),
  ) as Profiles;
}

function mixFeatures(a: Analysis): StemFeatures {
  const events = strongPeaks(a).map((i) => ({ t: i * a.hopSeconds, strength: 1, voice: 'mid' as const }));
  return {
    events: { drums: [], bass: [], vocals: [], other: events },
    levels: {
      drums: [],
      bass: [],
      vocals: [],
      other: Array.from(
        { length: Math.ceil(a.duration * 10) },
        (_, i) => a.energy[Math.floor((i * 0.1) / a.hopSeconds)] ?? 0,
      ),
    },
    holds: [],
    bars: [],
  };
}

export function planSong(
  a: Analysis,
  s: Settings,
  directives: readonly Directive[] = [],
  difficulties: readonly Difficulty[] = levels,
) {
  if (!(s.bpm >= 40 && s.bpm <= 300 && Math.abs(s.offset) <= 5)) throw Error('Invalid tempo or offset');
  for (const directive of directives) {
    if (
      directive.range !== 'all' &&
      !(
        directive.range[0] >= 0 &&
        directive.range[0] < directive.range[1] &&
        directive.range[1] <= a.duration + 1e-6
      )
    )
      throw Error('Directive range must be inside the song');
    const density = typeof directive.density === 'number' ? directive.density : directive.density?.multiplier;
    const values = [
      density,
      directive.body?.perMinute,
      ...Object.values(directive.moves ?? {}),
      ...Object.values(directive.body?.kinds ?? {}),
    ];
    if (values.some((v) => v !== undefined && !(Number.isFinite(v) && v >= 0)))
      throw Error('Weights and density must be finite and non-negative');
  }
  const features = a.stems ?? mixFeatures(a),
    period = 60 / s.bpm,
    meter = s.beatsPerBar ?? 4;
  const end = musicalEnd(features, a.duration);
  const stemGrid = readStemPhrases(features, a.duration, s.bpm, s.offset, meter);
  const bars = stemGrid.bars.map((b) => ({
    start: b.start,
    end: b.end,
    first: b.first,
    profiles: stemProfiles(features, b.start, b.end, period),
  }));
  const runs: StemRun[] = [];
  for (const stem of order) {
    const events = features.events[stem].filter((e) => e.t >= LEAD_IN_SECONDS && e.strength >= 0.14);
    const fast = detectRuns(events, stem, 4, period);
    runs.push(...fast);
    // Triplet articulations do not line up with either eighths or sixteenths.
    // Require six tightly spaced measured attacks to distinguish them from loose accompaniment.
    const triplets = detectRuns(events, stem, 3, period).filter(
      (r) =>
        r.events.length >= 6 &&
        r.events.slice(1).every((e, i) => Math.abs(e.t - r.events[i].t - period / 3) <= 0.012) &&
        !fast.some((f) => f.events[0].t <= r.events.at(-1)!.t && f.events.at(-1)!.t >= r.events[0].t),
    );
    runs.push(...triplets);
    if (stem !== 'drums' && period / 2 <= 0.29)
      runs.push(
        ...detectRuns(events, stem, 2, period).filter(
          (r) =>
            ![...fast, ...triplets].some(
              (f) => f.events[0].t <= r.events.at(-1)!.t && f.events.at(-1)!.t >= r.events[0].t,
            ),
        ),
      );
  }
  runs.sort((x, y) => x.events[0].t - y.events[0].t);
  const phraseLeads: StemName[] = [];
  for (let i = 0; i < bars.length; i += 4) {
    const score = (stem: StemName) =>
      bars.slice(i, i + 4).reduce((n, b) => {
        const p = b.profiles[stem];
        return (
          n +
          (Math.min(6, p.hittableRate) + 0.35 * Math.min(6, p.strongRate) + 0.12 * p.onsetRate) *
            (0.35 + Math.sqrt(p.level)) *
            { vocals: 1.22, other: 1.15, drums: 1, bass: 0.88 }[stem]
        );
      }, 0);
    let lead = order.reduce((x, y) => (score(x) >= score(y) ? x : y));
    const prior = phraseLeads.at(-1);
    if (prior && score(prior) >= score(lead) * 0.86) lead = prior;
    phraseLeads.push(lead, lead, lead, lead);
  }
  const shared = { features, end, bars, runs, rhythm: stemGrid.rhythm, period, meter };
  const candidates = candidateSettings(s);
  const hasMeasuredLevels = order.some((k) => features.levels[k].some((level) => level > 0));
  const arrangement = {} as Record<Difficulty, LevelPlan>;
  const requested = levels.filter((d) => difficulties.includes(d) || d === 'normal' && difficulties.includes('hard'));
  for (const d of requested) {
    const relevant = directives.filter((x) => !x.difficulties || x.difficulties.includes(d));
    const cuts = new Set([LEAD_IN_SECONDS, end]);
    for (let b = Math.ceil((LEAD_IN_SECONDS - s.offset) / period); s.offset + b * period < end; b++)
      cuts.add(s.offset + b * period);
    for (const x of relevant)
      if (x.range !== 'all') for (const t of x.range) if (t > LEAD_IN_SECONDS && t < end) cuts.add(t);
    const times = [...cuts].sort((x, y) => x - y);
    const handovers: number[] = [],
      beats: PlanBeat[] = [];
    let prev: PlanBeat | undefined;
    for (let i = 1; i < times.length; i++) {
      const start = times[i - 1],
        stop = times[i];
      if (stop - start < 1e-7 || start < LEAD_IN_SECONDS) continue;
      const beat = Math.floor((start - s.offset) / period + 1e-7),
        bar = Math.max(0, Math.floor(beat / meter));
      const profile = stemProfiles(features, start, stop, period);
      const phraseLead = phraseLeads[bar],
        data = bars[bar].profiles;
      const directive: PlanBeat['directive'] = {};
      for (const { range, difficulties: _, ...patch } of relevant)
        if (range === 'all' || (start >= range[0] && start < range[1])) {
          const body = patch.body && { ...directive.body, ...patch.body };
          Object.assign(directive, patch);
          if (body) directive.body = body;
        }
      const priority = (k: StemName) =>
        Math.min(8, profile[k].onsetRate) * 2 + Math.min(8, data[k].hittableRate) + data[k].level;
      const ranked = order.slice().sort((x, y) => priority(y) - priority(x));
      let lead = phraseLead;
      const events = features.events[lead],
        next = lowerBound(events, start);
      const gap = (events[next]?.t ?? Infinity) - (events[next - 1]?.t ?? -Infinity);
      const threshold = period * { easy: meter, normal: 2, hard: 1 }[d];
      if (!profile[lead].onsetRate && gap > threshold && ranked.some((k) => profile[k].onsetRate))
        lead = prev?.phraseLead === phraseLead && profile[prev.lead].onsetRate ? prev.lead : ranked[0];
      else if (
        prev &&
        prev.phraseLead === phraseLead &&
        prev.lead !== phraseLead &&
        beat % meter &&
        profile[prev.lead].onsetRate &&
        !profile[phraseLead].onsetRate
      )
        lead = prev.lead;
      if (directive.lead && directive.lead !== 'auto') lead = directive.lead;
      if (prev && prev.lead !== lead) handovers.push(start);
      const support =
        directive.support && directive.support !== 'auto' ? directive.support : ranked.find((k) => k !== lead)!;
      const target = rates(candidates, d, resolveTuning(s, d)).hpm / 60;
      const base = d === 'hard' ? Math.min(6, Math.max(4.6, target * 1.1)) : target;
      const targetDensity =
        typeof directive.density === 'number' ? directive.density : base * (directive.density?.multiplier ?? 1);
      const density = Math.min(8, targetDensity);
      const active = order.some((k) => data[k].onsetRate > 0) &&
        (!hasMeasuredLevels || order.some((k) => data[k].level >= 0.006));
      const style =
        directive.style && directive.style !== 'auto'
          ? directive.style
          : active && (d === 'hard' || data[lead].onsetRate >= 2.8)
            ? 'stream'
            : 'accent';
      prev = {
        start,
        end: stop,
        beat,
        bar,
        profiles: profile,
        phraseLead,
        lead,
        support,
        density,
        targetDensity,
        style,
        active,
        directive,
      };
      beats.push(prev);
    }
    const positions = beats.map((b) => ({ t: b.start }));
    const foreground = runs.filter((run) => {
      let count = 0;
      for (const e of run.events) {
        const b = beats[lowerBound(positions, e.t + 1e-8) - 1];
        if (b?.lead !== run.stem) continue;
        // A short explicit selection can borrow just the middle of a backing run.
        if (b.directive.lead === run.stem || b.directive.runs) return true;
        count++;
      }
      return count >= run.events.length * 0.5;
    });
    const level: LevelPlan = {
      beats,
      handovers,
      bodies: [],
      breathers: [],
      work: [],
      limits: [],
      runs: foreground,
      longStreams: [],
    };
    const inherited: BodyCue[] = [];
    if (d === 'hard' && arrangement.normal) {
      const normalPlan = directives.some((x) => !x.difficulties || x.difficulties.includes('normal'))
        ? planSong(a, s, [], ['normal']) : { ...shared, arrangement };
      const normal = realizePlan(normalPlan, a, s, 'normal', true);
      if (usesRuleBody(s, 'normal') && usesRuleBody(s, d) && !relevant.length) {
        level.bodyCountTarget = normal.notes.filter((n) => n.k !== 'punch').length;
      }
      const hits = new Map<number, number[]>();
      for (const [punch, squat] of squatPunchIndices(normal.notes)) {
        const times = hits.get(squat) ?? [];
        times.push(normal.notes[punch].t);
        hits.set(squat, times);
      }
      for (const [index, times] of hits) {
        const note = normal.notes[index];
        const cue = normalPlan.arrangement.normal.bodies.find((c) => c.note.t === note.t && c.punches);
        if (cue) inherited.push({ ...cue, inheritedTimes: times });
      }
    }
    arrangeBodyLayer(level, shared, s, d, inherited);
    arrangement[d] = level;
  }
  return { ...shared, arrangement };
}
export type SongPlan = ReturnType<typeof planSong>;
export type PlanMusic = Pick<SongPlan, 'features' | 'end' | 'bars' | 'runs' | 'rhythm' | 'period' | 'meter'>;
