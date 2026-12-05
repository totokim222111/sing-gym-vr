import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { generate, levels } from '../../src/chartgen/generate';
import { savedRuleSettings, type Settings } from '../../src/chartgen/settings';
import { restoreAnalysis, sampleRate, type Analysis } from '../../src/chartgen/analysis';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { readSongChart } from '../../src/game/chart';
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { checkGeneratedRules } from './checkRules';
import { headings, measure, metricRow } from './chart8-metrics';
import { decode } from './decode';
import { measureLoudness } from '../../src/chartgen/loudness';

export function regenSaved(folder: string, out: string, { useSavedSettings = true, writeReport = true } = {}) {
  const json = (name: string) => JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
  const stored = json('song'),
    raw = json('analysis') as Analysis & { studio?: { settings?: Settings } };
  const a = restoreAnalysis(raw);
  const audio = join(folder, stored.audio);
  if (!a.loudness && existsSync(audio)) a.loudness = measureLoudness(decode(audio), sampleRate);
  const saved = raw.studio?.settings;
  const s = savedRuleSettings(
    {
      id: basename(resolve(folder)),
      title: stored.title,
      audio: stored.audio,
      bpm: stored.bpm ?? a.bpm,
      offset: stored.offset ?? a.offset,
    },
    useSavedSettings ? saved : undefined,
  );
  const charts = generate(a, s);
  for (const d of levels) {
    readSongChart(charts[d]);
    readNasChart(charts[d]);
    checkGeneratedRules(charts[d]);
  }
  const meta = {
    audio: s.audio,
    title: s.title,
    artist: stored.artist ?? '',
    bpm: s.bpm,
    offset: s.offset,
    duration: a.duration,
    environment: stored.environment,
  };
  const payload = {
    meta,
    charts,
    analysis: saveStudioAnalysis(a, s, charts.normal),
    published: stored.published ?? false,
    revision: (stored.revision ?? 0) + 1,
  };
  mkdirSync(out, { recursive: true });
  if (writeReport) {
    const report = [
      '# ' + meta.title,
      '',
      headings,
      ...levels.map((d) => metricRow(d, measure(charts[d], a), d === 'hard')),
      '',
    ].join('\n');
    writeFileSync(join(out, 'report.md'), report);
  }
  writeFileSync(join(out, 'payload.json'), JSON.stringify(payload) + '\n');
  return payload;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = parseArgs({ options: { in: { type: 'string' }, out: { type: 'string' } } }).values;
  if (!args.in || !args.out) throw Error('Usage: regen-saved.ts --in <song directory> --out <directory>');
  regenSaved(args.in, args.out);
}

