import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze, beatGrid, round } from '../../src/chartgen/analysis';
import { generateDetailed, levels, type GeneratedChart } from '../../src/chartgen/generate';
import { readStemPhrases, type StemPlan } from '../../src/chartgen/stemPhrases';
import { lowerBound } from '../../src/chartgen/stemAnalysis';
import { isRoll, type Motif } from '../../src/chartgen/motifs';
import { chartStats } from '../../src/records/chartStats';
import type { Note } from '../../src/game/types';
import { songId } from '../../src/songs/format';
import { decode } from './decode';
import { loadStems } from './stemInput';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    stems: { type: 'string' },
    bpm: { type: 'string' },
    'offset-ms': { type: 'string' },
    id: { type: 'string' },
    at: { type: 'string' },
    compare: { type: 'string' },
    out: { type: 'string', default: '.local/chart5' },
  },
});
const [file] = positionals;
if (positionals.length !== 1 || !values.stems)
  throw Error(
    'tsx tools/songs/chart5-report.ts <audio> --stems <dir|stems.wav> [--bpm N --offset-ms N --at t1,t2 --compare previous-hard-chart.json]',
  );
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const sibling = join(dirname(file), 'song.json'),
  meta = existsSync(sibling) ? json(sibling) : {};
const id = songId(values.id ?? (parse(file).name === 'audio' ? basename(dirname(file)) : parse(file).name));
if (!id) throw Error('A song id is required.');
const audio = decode(file);
const a = analyze(audio, undefined, loadStems(values.stems));
const s = {
  id,
  title: meta.title ?? id,
  audio: basename(file),
  bpm: Number(values.bpm ?? meta.bpm ?? a.bpm),
  offset: values['offset-ms'] === undefined ? (meta.offset ?? a.offset) : Number(values['offset-ms']) / 1000,
};
const charts = levels.map((d) => generateDetailed(a, s, d).chart);
const plan = readStemPhrases(a.stems!, a.duration, s.bpm, s.offset);
const saved = {
  ...a,
  bpm: s.bpm,
  offset: s.offset,
  beats: beatGrid(a.duration, s.bpm, s.offset),
  sections: charts[1].sections,
  stems: { ...a.stems!, bars: plan.bars.map((b) => ({ t: round(b.start), activity: b.activity })) },
};
const output = join(values.out!, id);
mkdirSync(output, { recursive: true });
const packed = JSON.stringify(saved);
writeFileSync(join(output, 'analysis.json'), packed);
for (const [i, d] of levels.entries())
  writeFileSync(join(output, 'chart.' + d + '.json'), JSON.stringify(charts[i]));
function notesByLevel<T>(select: (c: GeneratedChart) => T): Record<(typeof levels)[number], T> {
  const [easy, normal, hard] = charts.map(select);
  return { easy, normal, hard };
}
const tol = 0.035,
  strict = 0.00001;
function repeats(c: GeneratedChart, p: StemPlan) {
  let repeated = 0,
    identical = 0,
    exact = 0;
  const details = [];
  for (const b of p.bars) {
    if (b.first === b.index) continue;
    const first = p.bars[b.first];
    const slice = (bar: typeof b) => c.notes.filter((n) => n.t >= bar.start && n.t < bar.end);
    const left = slice(first),
      right = slice(b);
    const shape = ({ t, b, ...fields }: GeneratedChart['notes'][number]) => JSON.stringify(fields);
    const same = left.length === right.length && left.every((n, i) => shape(n) === shape(right[i]));
    const residual = same
      ? Math.max(0, ...left.map((n, i) => Math.abs(n.t - first.start - (right[i].t - b.start))))
      : null;
    repeated++;
    if (residual !== null && residual <= tol) identical++;
    if (residual !== null && residual <= strict) exact++;
    details.push({ bar: b.index + 1, first: first.index + 1, residualSeconds: residual });
  }
  return { repeated, identical, exact, details };
}
const allEvents = Object.values(a.stems!.events)
  .flat()
  .sort((x, y) => x.t - y.t);
function onEvent(t: number) {
  const i = lowerBound(allEvents, t - tol);
  return i < allEvents.length && allEvents[i].t <= t + tol;
}
const percentage = (n: number, total: number) => (total ? round((100 * n) / total, 2) : null);
const metrics = notesByLevel((c) => {
  const punches = c.notes.filter((n) => n.k === 'punch'),
    stats = chartStats(c);
  return {
    hpm: round(stats.avgHPM, 2),
    peak: stats.peakHPM,
    first: c.notes[0].t,
    punches: punches.length,
    body: stats.body,
    onEventPunchPct: percentage(punches.filter((n) => onEvent(n.t)).length, punches.length),
    onEventAllNotesPct: percentage(c.notes.filter((n) => onEvent(n.t)).length, c.notes.length),
    repeat: repeats(c, plan),
  };
});
const old: Motif[] = values.compare ? (json(values.compare).motifs ?? []) : [];
function runNotes(c: GeneratedChart, events: number[]) {
  const hitTimes = new Set(
    (c.motifs ?? []).flatMap((m) => m.hits.filter((_, i) => events.includes(m.eventTimes?.[i] ?? m.hits[i]))),
  );
  return c.notes.filter((n) => n.k === 'punch' && hitTimes.has(n.t));
}
const runs = plan.runs.map((r) => {
  const events = r.events.map((e) => e.t),
    start = events[0],
    end = events.at(-1)!;
  const oldOverlap = values.compare
    ? old.filter((m) => isRoll(m) && m.start <= end + tol && m.end >= start - tol).map((m) => m.start)
    : undefined;
  return {
    start,
    end,
    stem: r.stem,
    division: r.division,
    count: events.length,
    events,
    previousOverlaps: oldOverlap,
    notes: notesByLevel((c) => runNotes(c, events)),
  };
});
const holds = plan.holds.map((h) => ({
  ...h,
  interiorPunches: notesByLevel(
    (c) => c.notes.filter((n) => n.k === 'punch' && n.t > h.start + 0.028 && n.t < h.end - 0.014).length,
  ),
}));
const intro = plan.bars
  .filter((b) => b.start < 16)
  .map((b) => ({
    bar: b.index + 1,
    start: b.start,
    end: Math.min(b.end, 16),
    lead: b.activity[b.lead] ? b.lead : 'silence',
    activity: b.activity,
    accents: b.pulses.filter((e) => e.t < 16),
    notes: notesByLevel((c) => c.notes.filter((n) => n.t >= b.start && n.t < Math.min(b.end, 16))),
  }));
const passages = (values.at?.split(',') ?? []).map((value) => {
  const t = Number(value);
  if (!Number.isFinite(t) || t < 0 || t >= a.duration) throw Error('Invalid passage timestamp ' + value);
  const run = runs.find((r) => r.start <= t + tol && r.end >= t - tol);
  const lead = plan.bars.find((b) => b.start <= t && b.end > t)?.lead;
  // Also count a fixed two-beat observation window if there is no uniform run.
  const times = a
    .stems!.events[lead!].filter((e) => e.t >= t - tol && e.t <= t + 120 / s.bpm + tol)
    .map((e) => e.t);
  const previous = old.find((m) => isRoll(m) && Math.abs(t - m.start) <= tol);
  const oldWindow = previous && { start: previous.hits[0], end: previous.hits.at(-1)! };
  const withinPrevious = (time: number) =>
    !!oldWindow && time >= oldWindow.start - tol && time <= oldWindow.end + tol;
  return {
    requested: t,
    lead,
    runStart: run?.start ?? null,
    runEnd: run?.end ?? null,
    eventCount: run?.count ?? times.length,
    hits: notesByLevel((c) =>
      run
        ? run.notes[c.difficulty.id].length
        : c.notes.filter((n) => n.k === 'punch' && times.includes(n.t)).length,
    ),
    window: { start: t - tol, end: t + 120 / s.bpm + tol, events: times },
    previousWindow: oldWindow && {
      ...oldWindow,
      events: a.stems!.events[lead!].filter((e) => withinPrevious(e.t)).map((e) => e.t),
      hits: notesByLevel((c) => c.notes.filter((n) => n.k === 'punch' && withinPrevious(n.t)).length),
    },
  };
});
const report = {
  id,
  bpm: s.bpm,
  offset: s.offset,
  duration: a.duration,
  analysisBytes: Buffer.byteLength(packed),
  toleranceSeconds: tol,
  exactRepeatToleranceSeconds: strict,
  metrics,
  passages,
  bars: plan.bars.map((b) => ({
    bar: b.index + 1,
    start: b.start,
    end: b.end,
    lead: b.activity[b.lead] ? b.lead : 'silence',
    activity: b.activity,
    first: b.first + 1,
  })),
  runs,
  bursts: notesByLevel((c) =>
    (c.motifs ?? []).filter(isRoll).map((m) => {
      const parts = runs.filter((r) => (m.eventTimes ?? m.hits).some((t) => r.events.includes(t)));
      return {
        start: m.start,
        end: m.hits.at(-1),
        stem: parts[0]?.stem,
        eventCount: parts.reduce((n, r) => n + r.count, 0),
        runStarts: parts.map((r) => r.start),
        notes: c.notes.filter((n) => m.hits.includes(n.t)),
      };
    }),
  ),
  holds,
  intro,
};
writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
const noteLabel = (n: Note) =>
  n.t.toFixed(3) +
  ' ' +
  (n.k === 'punch'
    ? n.hand + ' ' + n.dir + ' ' + n.row
    : n.k === 'squat'
      ? 'squat ' + n.len.toFixed(2) + 's'
      : n.k);
const lines = [
  '# ' + s.title,
  '',
  `${s.bpm} BPM · offset ${s.offset} s · ${packed.length.toLocaleString('en-US')} JSON bytes`,
  '',
  '| Difficulty | HPM | Peak (10 s) | First (s) | Punches on event | All notes on event | Repeated bars within 35 ms | Within 10 µs |',
  '|---|---:|---:|---:|---:|---:|---:|---:|',
  ...levels.map((d) => {
    const m = metrics[d],
      r = m.repeat;
    return `| ${d} | ${m.hpm} | ${m.peak} | ${m.first.toFixed(3)} | ${m.onEventPunchPct}% | ${m.onEventAllNotesPct}% | ${r.identical}/${r.repeated} | ${r.exact}/${r.repeated} |`;
  }),
  '',
  'On-event counts use a ±35 ms window around any extracted stem attack. Repeat comparisons include every punch and body move, hand, direction, height and lane.',
  ...(passages.length
    ? [
        '',
        '## Requested passages',
        '',
        '| Reference (s) | Lead | Complete run (s) | Events | Hits H/N/E | Prior window (s) | Raw lead attacks | Hits H/N/E |',
        '|---:|---|---|---:|---|---|---:|---|',
        ...passages.map((p) => {
          const w = p.previousWindow,
            counts = (v: typeof p.hits) => [v.hard, v.normal, v.easy].join('/');
          return `| ${p.requested} | ${p.lead} | ${p.runStart ?? '—'}–${p.runEnd ?? '—'} | ${p.eventCount} | ${counts(p.hits)} | ${w ? w.start.toFixed(3) + '–' + w.end.toFixed(3) : '—'} | ${w?.events.length ?? '—'} | ${w ? counts(w.hits) : '—'} |`;
        }),
      ]
    : []),
  '',
  '## Measured runs',
  '',
  '| Start–end (s) | Stem | Spacing | Events | Easy | Normal | Hard | Overlapping previous bursts (s) |',
  '|---|---|---|---:|---|---|---|---|',
  ...runs.map(
    (r) =>
      `| ${r.start}–${r.end} | ${r.stem} | 1/${r.division * 4} | ${r.count} | ${levels.map((d) => r.notes[d].length + ' · ' + r.notes[d].map((n) => (n.k === 'punch' ? n.hand + n.dir : n.k)).join(' ')).join(' | ')} | ${r.previousOverlaps?.join(', ') ?? 'uncompared'} |`,
  ),
  '',
  '## Intro through 16 s',
  '',
  ...intro.map(
    (b) =>
      `- ${b.start.toFixed(2)}–${b.end.toFixed(2)} s · ${b.lead}. Measured attacks ${b.accents.map((e) => e.t).join(', ') || 'none'}. ${levels.map((d) => d + ' ' + (b.notes[d].map(noteLabel).join(', ') || 'rest')).join(' / ')}.`,
  ),
  '',
  '## Lead by bar',
  '',
  ...report.bars.map(
    (b) =>
      `- Bar ${b.bar}, ${b.start.toFixed(2)}–${b.end.toFixed(2)} s · ${b.lead}${b.first === b.bar ? '' : ' · repeats bar ' + b.first}`,
  ),
  '',
  '## Held lead notes',
  '',
  ...holds.map(
    (h) =>
      `- ${h.start}–${h.end} s · ${h.stem} · interior punches E/N/H ${levels.map((d) => h.interiorPunches[d]).join('/')}`,
  ),
];
const printed = lines.join('\n') + '\n';
writeFileSync(join(output, 'report.md'), printed);
process.stdout.write(printed);
