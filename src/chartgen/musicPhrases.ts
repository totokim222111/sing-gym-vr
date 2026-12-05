import { LEAD_IN_SECONDS } from '../game/chart';
import { at, type Analysis } from './analysis';
import type { GeneratedChart } from './generate';
import { relativeDb } from './loudness';
import { detectMotifs } from './motifs';
import type { Span } from './pacing';
import { timeEpsilon as eps } from './playability';
import { mean } from './rhythm';
import { lowerBound } from './stemAnalysis';
import { detectRuns } from './stemPhrases';

type PhraseChart = Pick<GeneratedChart, 'bpm' | 'offset' | 'editGrid' | 'sections'>;
export interface WorkPhrase extends Span {
  strong: boolean;
  calm: boolean;
  regular: boolean;
  accent: number[];
  attacks: number;
  lead?: string;
  full: boolean;
}

const accentDistance = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / 2;
const normalize = (pulse: number[]) => {
  const total = pulse.reduce((sum, v) => sum + v, 0) || 1;
  return pulse.map((v) => v / total);
};

export function measuredRolls(chart: PhraseChart, a: Analysis, end: number): Span[] {
  const period = 60 / chart.bpm;
  const rolls: Span[] = [];
  if (a.stems) {
    const { drums, vocals, bass, other } = a.stems.events;
    const drumsByVoice = new Map<string, typeof drums>();
    for (const event of drums) {
      const events = drumsByVoice.get(event.voice) ?? [];
      events.push(event);
      drumsByVoice.set(event.voice, events);
    }
    for (const [stem, events] of [
      ...Array.from(drumsByVoice.values(), (events) => ['drums', events] as const),
      ['vocals', vocals], ['bass', bass], ['other', other],
    ] as const) {
      const salient = events.filter((e) => e.strength >= 0.14);
      const fast = detectRuns(salient, stem, 4, period).filter((r) => r.events.length >= 5);
      // An isolated articulated vocal figure can drive eighths as well. A
      // steady eighth-note accompaniment keeps its ordinary combo phrasing.
      const syllables = stem === 'vocals' && period / 2 <= 0.29 ?
        detectRuns(salient, stem, 2, period).filter((r) => {
          const i = lowerBound(salient, r.events[0].t), j = i + r.events.length;
          return r.events.length >= 6 &&
            r.events[0].t - (salient[i - 1]?.t ?? -Infinity) >= period &&
            (salient[j]?.t ?? Infinity) - r.events.at(-1)!.t >= period;
        }) : [];
      for (const { events } of [...fast, ...syllables])
        rolls.push({ start: events[0].t, end: events.at(-1)!.t + eps * 2 });
    }
  } else if (chart.editGrid) {
    for (const m of detectMotifs(chart.editGrid, period, true)) {
      if (m.kind !== 'roll' || m.division !== 4) continue;
      const bands = m.attacks.map(({ bands }) => bands.indexOf(Math.max(...bands)));
      if (bands.every((band) => band === bands[0]))
        rolls.push({ start: m.attacks[0].t, end: m.attacks.at(-1)!.t + eps * 2 });
    }
  }
  for (const [i, section] of chart.sections.entries())
    if (/^build(?:[ _-]?up)?$/i.test(section.type))
      rolls.push({ start: section.t, end: chart.sections[i + 1]?.t ?? end });
  return rolls.sort((x, y) => x.start - y.start);
}

export function sameRiff(a: WorkPhrase, b: WorkPhrase) {
  return a.strong === b.strong && a.calm === b.calm && a.lead === b.lead &&
    Math.abs(a.attacks - b.attacks) <= Math.max(2, 0.25 * Math.max(a.attacks, b.attacks)) &&
    accentDistance(a.accent, b.accent) <= 0.20;
}

export function musicalBars(chart: PhraseChart, a: Analysis, meter: number, end: number) {
  const length = meter * 60 / chart.bpm;
  const time = (i: number) => chart.offset + i * length;
  const events = a.stems ? [...a.stems.events.drums, ...a.stems.events.vocals].sort((x, y) => x.t - y.t)
    : chart.editGrid?.attacks ?? [];
  const stems = Object.entries(a.stems?.events ?? {});
  const count = Math.max(0, Math.ceil((end - chart.offset) / length - eps));
  const bars = Array.from({ length: count }, (_, i) => {
    const start = time(i), stop = Math.min(end, time(i + 1));
    const samples = Array.from({ length: Math.ceil((stop - start) / 0.25) }, (_, j) => start + j * 0.25 + 0.1)
      .filter((t) => t < stop);
    if (!samples.length) samples.push((start + stop) / 2);
    const energy = mean(samples.map((t) => a.energy?.length ? at(a.energy, t / a.hopSeconds) : 0));
    const level = a.loudness ? mean(samples.map((t) => relativeDb(a.loudness!, t))) :
      20 * Math.log10(Math.max(1e-5, energy));
    const attacks = lowerBound(events, stop - eps) - lowerBound(events, start - eps);
    const pulse = Array.from({ length: 8 }, (_, j) => {
      const from = start + j * length / 8, to = Math.min(stop, start + (j + 1) * length / 8);
      return from < to ? Math.min(3, lowerBound(events, to - eps) - lowerBound(events, from - eps)) : 0;
    });
    const section = chart.sections[lowerBound(chart.sections, start + length / 2 + eps) - 1]?.type;
    const activity = stems.map(([stem, notes]) => ({
      stem, weight: notes.slice(lowerBound(notes, start - eps), lowerBound(notes, stop - eps))
        .reduce((sum, n) => sum + n.strength, 0),
    })).sort((x, y) => y.weight - x.weight);
    const lead = activity[0]?.weight > 1 && activity[0].weight > 1.3 * (activity[1]?.weight ?? 0) ?
      activity[0].stem : undefined;
    return { start, end: stop, energy, level, attacks, rhythm: pulse.join(''), accent: normalize(pulse), section, lead };
  });
  return { bars, time, length };
}

export function workPhrases(chart: PhraseChart, a: Analysis, meter: number, end: number, rests: Span[] = []): WorkPhrase[] {
  const { bars, time, length } = musicalBars(chart, a, meter, end);
  const result: WorkPhrase[] = [];
  for (let i = 0; i < bars.length;) {
    const change = (j: number) => {
      if (j >= bars.length) return false;
      const current = bars[j], previous = bars[j - 1];
      const stemChange = current.lead !== previous.lead && current.lead === bars[j + 1]?.lead &&
        (current.lead !== undefined || previous.lead !== undefined);
      return stemChange || current.section !== previous.section || Math.abs(current.level - previous.level) >= 5;
    };
    // Keep a steady riff together for eight bars. A musical change can
    // close the phrase sooner, but an isolated bar does not restart it.
    const steady = bars.slice(i, i + 4).every((b) => accentDistance(b.accent, bars[i].accent) <= 0.12);
    let j = Math.min(bars.length, i + (steady && !change(i + 4) ? 8 : 4));
    for (let k = i + 2; k < j; k++) if (change(k)) { j = k; break; }
    const start = Math.max(LEAD_IN_SECONDS, time(i)), stop = Math.min(end, time(j));
    const group = bars.slice(i, j);
    const energy = mean(group.map((b) => b.energy)), level = mean(group.map((b) => b.level));
    const attacks = mean(group.map((b) => b.attacks));
    const accent = group[0].accent.map((_, k) => mean(group.map((b) => b.accent[k])));
    const regular = mean(group.map((b) => accentDistance(b.accent, accent))) <= 0.15;
    const strong = (group.some((b) => b.section === 'high') || energy >= 0.58 ||
      !!a.loudness && level >= -3) && attacks >= 2;
    const calm = !strong && (level < -8 || energy < 0.36 ||
      group.every((b) => b.section === 'low' || b.section === 'intro' || b.section === 'outro'));
    const lead = group.find((bar) => bar.lead !== undefined && group.every((b) => b.lead === bar.lead))?.lead;
    const pieces = rests.reduce((spans, rest) => spans.flatMap((span) => rest.start < span.end - eps &&
      rest.end > span.start + eps ? [{ start: span.start, end: rest.start }, { start: rest.end, end: span.end }] :
      [span]), [{ start, end: stop }]);
    for (const span of pieces) if (span.end > span.start + eps)
      result.push({ ...span, strong, calm, regular, accent, attacks, lead, full: span.end - span.start >= 4 * length - eps });
    i = j;
  }
  return result;
}
