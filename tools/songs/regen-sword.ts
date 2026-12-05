import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { restoreAnalysis } from '../../src/chartgen/analysis';
import { loudnessFromSavedRms } from '../../src/chartgen/loudness';
import { generate, musicalChartEnd } from '../../src/chartgen/generate';
import { generateSwordSet } from '../../src/chartgen/swordChart';
import { levels, savedRuleSettings } from '../../src/chartgen/settings';
import { readChart } from '../../src/game/chart';
// @ts-expect-error The NAS validator is shipped as JavaScript.
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { noteStats } from '../../src/songs/format';
import { measure, writeReport, type SongReport } from './sword-report';

export function loadSwordSong(folder: string) {
  const id = basename(resolve(folder));
  const json = (name: string) => JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
  const raw = json('analysis'),
    a = restoreAnalysis(raw);
  if (!a.loudness && raw.energy?.some((v: number) => v > 0))
    a.loudness = loudnessFromSavedRms(raw.energy, a.hopSeconds, a.duration);
  const meta = existsSync(join(folder, 'song.json')) ? json('song') : raw.studio?.settings;
  if (!meta) throw Error('곡 정보와 저장한 분석 설정이 없습니다 · ' + id);
  const s = savedRuleSettings(
    { id, title: meta.title, audio: meta.audio, bpm: a.bpm, offset: a.offset },
    raw.studio?.settings,
  );
  Object.assign(s, {
    id,
    title: meta.title,
    audio: meta.audio,
    bpm: meta.bpm ?? s.bpm,
    offset: meta.offset ?? s.offset,
  });
  const boxing = generate(a, s);
  return { s, a, boxing, set: generateSwordSet(a, s, boxing) };
}

function main() {
  const { values } = parseArgs({
    options: { in: { type: 'string' }, out: { type: 'string' }, corpus: { type: 'boolean' } },
  });
  if (!values.corpus && !values.in) throw Error('곡 폴더를 --in으로 지정하거나 --corpus를 선택하세요.');
  const output = resolve(values.out ?? '.local/sword-charts'),
    review = resolve('.local/review/sword-chart');
  const songs = new Map<string, string>();
  if (values.corpus) {
    for (const root of ['.local/cf-songs/files', '.local/nas-songs-1129/songs'])
      for (const e of readdirSync(root, { withFileTypes: true }))
        if (e.isDirectory() && !songs.has(e.name)) songs.set(e.name, join(root, e.name));
  } else songs.set(basename(resolve(values.in!)), resolve(values.in!));
  const reports: SongReport[] = [];
  for (const [id, folder] of songs) {
    const { s, a, boxing, set } = loadSwordSong(folder);
    const dest = join(output, id);
    mkdirSync(dest, { recursive: true });
    const report: SongReport = { id, title: s.title, source: folder, metrics: {}, examples: [] };
    const stats: Partial<Record<(typeof levels)[number], ReturnType<typeof noteStats>>> = {};
    for (const d of levels) {
      const c = set[d];
      readChart(c);
      readNasChart(c);
      report.metrics[d] = measure(c, a, s, musicalChartEnd(boxing[d], a));
      report.examples.push(
        '- ' +
          d +
          ' · ' +
          c.phrases
            .map((p) => p.start.toFixed(1) + '–' + p.end.toFixed(1) + ' ' + p.family + (p.mirror ? ' ↔' : ''))
            .join(', '),
      );
      stats[d] = noteStats(c);
      const path = join(dest, 'chart.sword.' + d + '.json'),
        tmp = path + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, JSON.stringify(c) + '\n');
      renameSync(tmp, path);
    }
    writeFileSync(join(dest, 'stats.json'), JSON.stringify({ stats, metrics: report.metrics }, null, 2));
    reports.push(report);
    console.log(reports.length + '/' + songs.size, id);
  }
  if (values.corpus) {
    mkdirSync(review, { recursive: true });
    writeReport(join(review, 'report.md'), reports);
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
