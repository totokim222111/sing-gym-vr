import { LEAD_IN_SECONDS } from '../game/chart';
import { barActivity, lowerBound, type Hold, type StemEvent, type StemFeatures } from './stemAnalysis';
import { STEM_ORDER, type StemName } from './stemTypes';
import type { MusicBar, Rhythm } from './rhythm';

export interface Pulse extends StemEvent {
  stem: StemName;
  accent: boolean;
  support: boolean;
}
export interface StemBar extends MusicBar {
  start: number;
  end: number;
  lead: StemName;
  sparse: boolean;
  pulses: Pulse[];
  activity: Record<StemName, number>;
}
export interface StemRun {
  stem: StemName;
  division: number;
  events: StemEvent[];
}
export interface StemPlan {
  bars: StemBar[];
  holds: Hold[];
  runs: StemRun[];
  rhythm: Rhythm;
  cadences: { after: number; until: number }[];
  attacks: Pulse[][];
}
const inside = (t: number, h: Hold) => t > h.start + 0.028 && t < h.end - 0.014;

function salient(events: StemEvent[], stem: StemName) {
  const strengths = events.map((e) => e.strength).sort((a, b) => a - b);
  const ref = strengths[Math.floor(strengths.length * 0.85)] ?? 0;
  const threshold = stem === 'vocals' ? 0.15 : stem === 'drums' ? 0.18 : 0.38;
  return events.filter((e) => e.strength >= Math.max(0.14, ref * threshold));
}

/** A run consists of successive measured articulations, including its landing attack.
 * Compare to the first event too, so a gradually slowing figure doesn't become a roll. */
export function detectRuns(events: StemEvent[], stem: StemRun['stem'], division: number, period: number) {
  const step = period / division,
    tolerance = Math.min(0.046, step * 0.34);
  const runs: StemRun[] = [];
  for (let i = 0; i + 3 < events.length; ) {
    let j = i + 1;
    while (
      j < events.length &&
      Math.abs(events[j].t - events[j - 1].t - step) <= tolerance &&
      Math.abs(events[j].t - events[i].t - (j - i) * step) <= tolerance * 1.55
    )
      j++;
    if (j - i >= 4) {
      const attacks = events.slice(i, j);
      // A repeated accented drum groove can have an onset on every sixteenth for bars
      // at a time. Keep its backbeat skeleton when the same loud phase recurs each beat.
      let ostinato = false;
      if (stem === 'drums' && attacks.length >= 12) {
        const accents = [0, 0, 0, 0];
        const beats = Math.floor(attacks.length / 4);
        for (let k = 0; k < beats; k++) {
          const group = attacks.slice(k * 4, k * 4 + 4).map((e) => e.strength);
          if (Math.max(...group) > Math.min(...group) * 1.6) accents[group.indexOf(Math.max(...group))]++;
        }
        ostinato = Math.max(...accents) >= Math.ceil(beats * 0.7);
      }
      if (!ostinato) runs.push({ stem, division, events: attacks });
      i = j;
    } else i++;
  }
  return runs;
}

export function readStemPhrases(
  features: StemFeatures,
  duration: number,
  bpm: number,
  offset: number,
  meter = 4,
): StemPlan {
  const period = 60 / bpm,
    width = meter * period;
  const bars: StemBar[] = [],
    fingerprints: Set<string>[] = [];
  const attacks: Pulse[][] = [];
  const leadEvents: Record<StemName, StemEvent[]> = { vocals: [], drums: [], bass: [], other: [] };
  const holds: Hold[] = [];
  const barIndex = (t: number) => Math.max(0, Math.floor((t - offset) / width));
  for (let index = 0; offset + index * width < duration; index++) {
    const start = index ? offset + index * width : Math.min(0, offset),
      end = Math.min(duration, offset + (index + 1) * width);
    const activity = barActivity(features.levels, start, end);
    const parts = {} as Record<StemName, StemEvent[]>;
    const scores = {} as Record<StemName, number>;
    for (const stem of STEM_ORDER) {
      const all = features.events[stem];
      parts[stem] = salient(all.slice(lowerBound(all, start), lowerBound(all, end)), stem);
      const count = parts[stem].length;
      const weight = { vocals: 1.55, other: 1.15, drums: 1, bass: 0.78 }[stem];
      scores[stem] = activity[stem] * weight * (0.8 + 0.2 * Math.min(1, count / meter));
      if (
        stem === 'drums' &&
        parts.drums.length &&
        detectRuns(parts.drums, 'drums', 4, period).some(
          (r) => r.events.filter((e) => e.voice !== 'hat').length >= 3,
        )
      )
        scores.drums *= 1.32;
    }
    const lead = STEM_ORDER.reduce((a, b) => (scores[a] >= scores[b] ? a : b));
    const localHolds = features.holds.filter((h) => h.stem === lead && h.start < end && h.end > start);
    // Protect the release across a barline if the next bar changes instrument.
    for (const h of localHolds) if (h.start >= start || index === 0) holds.push(h);
    const rhythmEvents = parts[lead].filter((e) => !localHolds.some((h) => inside(e.t, h)));
    leadEvents[lead].push(...rhythmEvents);
    const mainDrums = rhythmEvents.filter((e) => e.voice !== 'hat');
    const accents = lead === 'drums' && mainDrums.length >= 2 ? mainDrums : rhythmEvents;
    const sparse =
      accents.length > 0 &&
      accents.length <= meter + 1 &&
      accents.every((e, i) => !i || e.t - accents[i - 1].t >= period * 0.68);
    const pulses: Pulse[] = accents.map((e) => ({ ...e, stem: lead, support: false, accent: sparse }));
    // A separated accent owns its silence. A missing weak syllable may borrow a backbeat.
    if (
      !sparse &&
      lead !== 'drums' &&
      rhythmEvents.length <= 2 * meter &&
      activity.drums > 0.25 * activity[lead]
    ) {
      for (const e of parts.drums)
        if (
          e.voice !== 'hat' &&
          !pulses.some((p) => Math.abs(p.t - e.t) < 0.42 * period) &&
          !localHolds.some((h) => inside(e.t, h))
        )
          pulses.push({ ...e, stem: 'drums', support: true, accent: false });
    }
    pulses.sort((a, b) => a.t - b.t);
    const beat = (t: number) => (t - offset) / period;
    const points = pulses.map((e) => ({
      b: beat(e.t),
      gridBeat: Math.round(beat(e.t) * 4) / 4,
      t: e.t,
      peak: e.t,
      strength: e.strength,
      melody: e.stem === 'vocals' || e.stem === 'other' ? e.strength : 0,
      strong: true,
      audible: true,
    }));
    // Fingerprint the salient instrument patterns independently, ignoring inaudible bleed.
    // The same sixteenth cell can have a different articulation (kick, snare, or hat).
    const cell = (t: number) => Math.round((beat(t) - index * meter) * 4);
    fingerprints.push(
      new Set(
        STEM_ORDER.flatMap((stem) => {
          if (activity[stem] < 0.18 * activity[lead]) return [];
          const peak = Math.max(0, ...parts[stem].map((e) => e.strength));
          return parts[stem]
            .filter((e) => e.strength >= peak * (stem === 'vocals' ? 0.19 : 0.36))
            .map((e) => stem + cell(e.t) + (stem === 'drums' ? e.voice[0] : ''));
        }),
      ),
    );
    attacks.push(STEM_ORDER.flatMap((stem) => parts[stem].map((e): Pulse => ({
      ...e, stem, support: stem !== lead, accent: stem === lead && sparse,
    }))));
    bars.push({ index, first: index, start, end, activity, lead, sparse, pulses, points, feel: 'straight' });
  }
  const runs: StemRun[] = [];
  for (const stem of STEM_ORDER) {
    const events = leadEvents[stem].filter((e) => e.t >= LEAD_IN_SECONDS && !holds.some((h) => inside(e.t, h)));
    const fast = detectRuns(events, stem, 4, period);
    runs.push(...fast);
    if (stem !== 'drums' && period / 2 <= 0.29) {
      // Also retain articulated eighth-note vocal phrases. Never bridge a sixteenth run.
      for (const r of detectRuns(events, stem, 2, period))
        if (!fast.some((f) => f.events[0].t <= r.events.at(-1)!.t && f.events.at(-1)!.t >= r.events[0].t))
          runs.push(r);
    }
  }
  const cleanRuns = runs
    .filter((r) => r.events.every((e) => bars[barIndex(e.t)]?.lead === r.stem))
    .sort((a, b) => a.events[0].t - b.events[0].t);
  // Compare the full musical context at barlines: a sixteenth at the tail of a
  // long phrase has a different role from the same sixteenth starting a new phrase.
  const families = new Map<string, StemBar[]>();
  for (const bar of bars) {
    if (bar.start < LEAD_IN_SECONDS || bar.end - bar.start < width - 1e-6 || !bar.pulses.length) continue;
    const cell = (t: number) => Math.round(((t - bar.start) * 4) / period);
    const previous = bars[bar.index - 1];
    const entrance =
      previous?.sparse &&
      previous.lead !== bar.lead &&
      bar.activity[previous.lead] < previous.activity[previous.lead] * 0.72;
    const key = [
      bar.lead,
      bar.sparse,
      entrance ? previous.lead : '',
      bar.pulses.map((e) => e.stem + cell(e.t)).join(','),
      cleanRuns
        .filter((r) => r.events[0].t < bar.end && r.events.at(-1)!.t >= bar.start)
        .map((r) => [r.division, cell(r.events[0].t), r.events.length].join('/'))
        .join(','),
      holds
        .filter((h) => h.start < bar.end && h.end > bar.start && h.end - h.start > period * 0.65)
        .map((h) => cell(h.start) + '-' + cell(h.end))
        .join(','),
    ].join('|');
    const candidates = families.get(key) ?? [];
    const match = candidates.find((other) => {
      if (!bar.pulses.every((e, i) => Math.abs(e.t - bar.start - (other.pulses[i].t - other.start)) <= 0.035))
        return false;
      const a = fingerprints[bar.index],
        b = fingerprints[other.index];
      let shared = 0;
      for (const v of a) if (b.has(v)) shared++;
      return shared >= 0.78 * (a.size + b.size - shared);
    });
    if (match) bar.first = match.index;
    else {
      candidates.push(bar);
      families.set(key, candidates);
    }
  }
  const rhythm: Rhythm = {
    bars,
    meter,
    beatsPerUnit: meter,
    feel: 'straight',
    duration,
    peaksPerMinute: (bars.reduce((s, b) => s + b.pulses.length, 0) * 60) / duration,
  };
  const cadences: StemPlan['cadences'] = [];
  const pulses = bars.flatMap((b) => b.pulses);
  for (const [i, p] of pulses.entries()) {
    if (!p.accent || p.t < LEAD_IN_SECONDS) continue;
    const bar = bars[barIndex(p.t)],
      next = bars[bar.index + 1];
    let until = pulses[i + 1]?.t ?? duration;
    // A formerly dominant melody can recede to accompaniment while the groove continues.
    // Its phrase gap can carry a squat until the next strong attack or featured phrase.
    if (
      next &&
      next.lead !== p.stem &&
      p === bar.pulses.at(-1) &&
      next.activity[p.stem] < bar.activity[p.stem] * 0.72
    ) {
      const parts = features.events[p.stem];
      until = Math.max(until, Math.min(duration, next.end + width));
      for (let j = lowerBound(parts, p.t + 0.05); j < parts.length && parts[j].t < next.end + width; j++) {
        if (parts[j].strength >= p.strength * 0.55) {
          until = parts[j].t;
          break;
        }
      }
    }
    if (until - p.t >= 0.95) cadences.push({ after: p.t, until });
  }
  return { bars, rhythm, holds, runs: cleanRuns, cadences, attacks };
}
